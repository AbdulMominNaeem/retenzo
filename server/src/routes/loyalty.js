// Staff counter scanner, shop setup and retention lists. Tenant context is already bound.
const router = require('express').Router();
const Restaurant = require('../models/Restaurant');
const Customer = require('../models/Customer');
const Order = require('../models/Order');
const Automation = require('../models/Automation');
const loyalty = require('../services/loyalty');
const { findByPhone } = require('../services/ingest');
const { requireRole } = require('../middleware/auth');
const wallet = require('../services/wallet');
const nearby = require('../services/nearby');
const geocode = require('../services/geocode');

const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
const DAY = 86400000;

async function counterView(restaurant, c) {
  const [usual] = await Order.aggregate([
    { $match: { customerId: c._id, status: { $ne: 'cancelled' } } },
    { $unwind: '$items' },
    { $group: { _id: '$items.name', qty: { $sum: '$items.qty' } } },
    { $sort: { qty: -1 } },
    { $limit: 1 },
  ]);
  const local = new Date(Date.now() + restaurant.loyalty.utcOffsetMinutes * 60000);
  return {
    id: c._id, name: c.name, phone: c.phone, email: c.email, code: c.card?.code,
    stamps: c.card?.stamps || 0, rewards: c.card?.rewards || 0,
    stampsRequired: restaurant.loyalty.stampsRequired, reward: restaurant.loyalty.reward,
    visits: c.stats.visits, lastVisitAt: c.stats.lastVisitAt, usual: usual?._id || null,
    birthdayToday: !!c.birthday && c.birthday.getUTCMonth() === local.getUTCMonth() && c.birthday.getUTCDate() === local.getUTCDate(),
    cardPath: c.card?.token ? `/card/${restaurant.slug}/${c.card.token}` : null,
  };
}

const requireEnabled = (req, res, next) => (
  req.restaurant.loyalty?.enabled ? next() : res.status(409).json({ error: 'Turn on the stamp card in Loyalty setup first' })
);
const findCustomer = async (id) => Customer.findById(id).catch(() => null);

router.get('/settings', wrap(async (req, res) => {
  const r = await Restaurant.findById(req.restaurant._id).select('+logo');
  res.json({
    name: r.name, slug: r.slug, loyalty: r.loyalty, location: r.location, logo: r.logo || null,
    wallets: { apple: wallet.appleEnabled(), google: wallet.googleEnabled() },
    publicUrl: (process.env.BASE_URL || '').replace(/\/$/, ''),
  });
}));

const NUMBERS = ['stampsRequired', 'cooldownMinutes', 'inactiveDays', 'birthdayBonus', 'referralBonus', 'utcOffsetMinutes'];

router.put('/settings', requireRole('owner'), wrap(async (req, res) => {
  const { loyalty: l = {}, location = {}, logo } = req.body || {};
  const r = await Restaurant.findById(req.restaurant._id).select('+logo');
  if (typeof l.enabled === 'boolean') r.loyalty.enabled = l.enabled;
  for (const k of NUMBERS) if (l[k] !== undefined && l[k] !== '') r.loyalty[k] = Math.round(Number(l[k]));
  for (const k of ['reward', 'color', 'referralOn']) if (l[k]) r.loyalty[k] = l[k];
  for (const k of ['lat', 'lng']) if (location[k] !== undefined) r.location[k] = location[k] === '' || location[k] === null ? undefined : Number(location[k]);
  if (location.radiusM) r.location.radiusM = Number(location.radiusM);
  if (typeof location.message === 'string') r.location.message = location.message;
  if (typeof location.address === 'string') r.location.address = location.address.slice(0, 300);
  if (logo === null) r.logo = undefined;
  else if (logo !== undefined) {
    if (typeof logo !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 500_000) {
      return res.status(400).json({ error: 'Logo must be a PNG under 350 KB' });
    }
    r.logo = logo;
  }
  try { await r.save(); } catch (e) { return res.status(400).json({ error: e.message }); }

  // The win-back notification is created for the owner, once a week at most.
  if (r.loyalty.enabled) {
    const existing = await Automation.findOne({ channel: 'push', 'trigger.type': 'inactive' });
    if (existing) {
      existing.trigger.days = r.loyalty.inactiveDays;
      await existing.save();
    } else {
      await Automation.create({
        name: 'Win-back notification', channel: 'push', capHours: 168, delayMinutes: 0,
        trigger: { type: 'inactive', days: r.loyalty.inactiveDays },
        template: { subject: 'We miss you, {{name}}', body: '{{stamps_left}} stamps to go for your reward: {{reward}}.' },
      });
    }
  }
  res.json({ ok: true });
}));

router.get('/nearby', wrap(async (_req, res) => res.json(await nearby.recent())));

// Address search for the shop location: ?q=street address, or ?lat=&lng= to name a position.
router.get('/geocode', requireRole('owner'), wrap(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 300);
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!q && !(req.query.lat && req.query.lng && Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) {
    return res.status(400).json({ error: 'Enter the shop address' });
  }
  try {
    if (!q) return res.json({ lat, lng, address: await geocode.describe(lat, lng) });
    const found = await geocode.find(q);
    if (!found) return res.status(404).json({ error: 'Address not found. Try adding the city, or use your current location.' });
    res.json(found);
  } catch (e) {
    console.error(`Address lookup failed: ${e.message}`);
    res.status(502).json({ error: 'The map service did not answer. Try again in a minute.' });
  }
}));

// Accepts a scanned card QR, the short code, a phone number or an email.
router.post('/scan', requireEnabled, wrap(async (req, res) => {
  const code = String(req.body?.code || '').trim();
  let c = null;
  if (code.startsWith('RZ:')) c = await Customer.findOne({ 'card.token': code.slice(3) });
  else if (/^[A-Za-z0-9]{6}$/.test(code)) c = await Customer.findOne({ 'card.code': code.toUpperCase() });
  else if (code.includes('@')) c = await Customer.findOne({ email: code.toLowerCase() });
  if (!c && !code.startsWith('RZ:') && !code.includes('@') && code.replace(/\D/g, '').length >= 7) c = await findByPhone(code);
  if (!c) return res.status(404).json({ error: 'No card found for that code, number or email' });
  res.json(await counterView(req.restaurant, c));
}));

router.post('/customers/:id/stamp', requireEnabled, wrap(async (req, res) => {
  const c = await findCustomer(req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found' });
  const force = req.body?.force === true;
  const recent = c.card?.lastStampAt && Date.now() - c.card.lastStampAt < req.restaurant.loyalty.cooldownMinutes * 60000;
  const updated = await loyalty.addStamps(req.restaurant, c._id, {
    via: 'scanner', userId: req.user._id, respectCooldown: !force, countVisit: !recent,
  });
  if (!updated) return res.status(409).json({ error: 'Already stamped a moment ago', canForce: true });
  await loyalty.applyReferral(req.restaurant, c._id);
  res.json(await counterView(req.restaurant, updated));
}));

router.post('/customers/:id/redeem', requireEnabled, wrap(async (req, res) => {
  const c = await findCustomer(req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found' });
  const updated = await loyalty.redeemReward(req.restaurant, c._id, req.user._id);
  if (!updated) return res.status(409).json({ error: 'No reward ready to claim' });
  res.json(await counterView(req.restaurant, updated));
}));

// Staff hand an existing customer their card (or reopen it on a new phone).
router.post('/customers/:id/card', requireEnabled, wrap(async (req, res) => {
  const c = await findCustomer(req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found' });
  res.json(await counterView(req.restaurant, await loyalty.issueCard(c._id)));
}));

// Who keeps coming back, and who stopped. The most frequent visitors are listed first.
router.get('/retention', wrap(async (req, res) => {
  const cutoff = new Date(Date.now() - (req.restaurant.loyalty?.inactiveDays || 21) * DAY);
  const comingFilter = { 'stats.visits': { $gte: 2 }, 'stats.lastVisitAt': { $gt: cutoff } };
  const stoppedFilter = { 'stats.lastVisitAt': { $lte: cutoff } };
  const list = (f) => Customer.find(f).sort({ 'stats.visits': -1, 'stats.lastVisitAt': -1 }).limit(10).select('name phone email stats card.stamps');
  const [comingBack, stopped, comingBackCount, stoppedCount] = await Promise.all([
    list(comingFilter), list(stoppedFilter), Customer.countDocuments(comingFilter), Customer.countDocuments(stoppedFilter),
  ]);
  res.json({ days: req.restaurant.loyalty?.inactiveDays || 21, comingBack, stopped, comingBackCount, stoppedCount });
}));

module.exports = router;
