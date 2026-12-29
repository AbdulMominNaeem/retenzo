// Customer-facing digital card. No login: the card token in the URL is the key.
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const Restaurant = require('../models/Restaurant');
const Customer = require('../models/Customer');
const PushSubscription = require('../models/PushSubscription');
const loyalty = require('../services/loyalty');
const push = require('../services/push');
const wallet = require('../services/wallet');
const cardLink = require('../services/cardLink');
const nearby = require('../services/nearby');
const { loyaltyOn } = require('../services/plans');
const { normPhone, findByPhone } = require('../services/ingest');
const { runWithTenant } = require('../plugins/tenantScope');

const emailOf = (value) => {
  const email = String(value || '').trim().toLowerCase();
  return email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
};

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.use('/:slug', wrap(async (req, res, next) => {
  const restaurant = await Restaurant.findOne({ slug: String(req.params.slug) }).select('+logo');
  if (!restaurant || restaurant.status !== 'active' || !loyaltyOn(restaurant)) {
    return res.status(404).json({ error: 'This loyalty card is not available' });
  }
  req.restaurant = restaurant;
  req.slug = restaurant.slug;
  runWithTenant(restaurant._id, next);
}));

const shop = (r) => ({
  name: r.name, slug: r.slug, logo: r.logo || null, color: r.loyalty.color,
  reward: r.loyalty.reward, stampsRequired: r.loyalty.stampsRequired,
  referralBonus: r.loyalty.referralBonus, birthdayBonus: r.loyalty.birthdayBonus,
  canSendLink: cardLink.usable(r).length > 0,
});

router.get('/:slug', (req, res) => res.json(shop(req.restaurant)));

router.get('/:slug/logo.png', (req, res) => {
  const data = req.restaurant.logo?.split(',')[1];
  data ? res.type('png').send(Buffer.from(data, 'base64')) : res.status(404).end();
});

// Generous limit: every customer in the shop shares the same wifi address.
const joinLimit = rateLimit({ windowMs: 15 * 60_000, limit: 60 });

router.post('/:slug/join', joinLimit, wrap(async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const phone = normPhone(req.body?.phone);
  const email = emailOf(req.body?.email);
  if (!name || !phone || phone.replace(/\D/g, '').length < 7 || !email) return res.status(400).json({ error: 'Your name, phone number and email are required' });
  const offers = !!req.body?.emailOffers;
  const birthday = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.birthday) && !Number.isNaN(Date.parse(req.body.birthday))
    ? new Date(req.body.birthday) : undefined;

  const taken = () => res.status(409).json({ error: 'This number or email already has a card. Ask at the counter to open it again.' });
  const byPhone = await findByPhone(phone);
  const byEmail = await Customer.findOne({ email });
  // Without a code sent to the customer, knowing a number or email must not open someone else's card.
  if (byPhone?.card?.token || byEmail?.card?.token) return taken();
  if (byPhone && byEmail && String(byPhone._id) !== String(byEmail._id)) return taken();
  let customer = byPhone || byEmail;
  const isNew = !customer;
  try {
    if (isNew) {
      customer = await Customer.create({ name, phone, email, birthday, source: 'card', consent: { whatsapp: !!req.body?.whatsapp, email: offers } });
    } else {
      // Someone the till already knows: fill in what is missing, never replace what is there.
      if (!customer.email) customer.email = email;
      if (!customer.phone) customer.phone = phone;
      if (offers && customer.email === email) customer.consent.email = true;
      await customer.save();
    }
  } catch (e) { if (e.code === 11000) return taken(); throw e; }
  customer = await loyalty.issueCard(customer._id);

  const ref = String(req.body?.ref || '').toUpperCase();
  if (isNew && ref) {
    const referrer = await Customer.findOne({ 'card.code': ref });
    if (referrer) {
      await Customer.updateOne({ _id: customer._id }, { $set: { 'card.referredBy': referrer._id } });
      if (req.restaurant.loyalty.referralOn === 'join') await loyalty.applyReferral(req.restaurant, customer._id);
    }
  }
  // They ticked WhatsApp, so put the link in their chat where they can find it again.
  if (req.body?.whatsapp && cardLink.usable(req.restaurant).includes('whatsapp')) {
    cardLink.sendCardLink(req.restaurant, customer).catch((e) => console.error(e.message));
  }
  if (offers && customer.email === email && cardLink.usable(req.restaurant).includes('email')) {
    cardLink.sendCardLink(req.restaurant, customer, ['email']).catch((e) => console.error(e.message));
  }
  res.status(201).json({ token: customer.card.token });
}));

const recoverLimit = rateLimit({ windowMs: 15 * 60_000, limit: 20 });

// Answers the same way whether or not the number has a card, so it cannot be used to look people up.
router.post('/:slug/recover', recoverLimit, wrap(async (req, res) => {
  // One box takes either; an email address only ever gets the link by email.
  const value = String(req.body?.email || req.body?.phone || '');
  const byMail = value.includes('@');
  const phone = byMail ? '' : normPhone(value);
  const email = byMail ? emailOf(value) : '';
  if (!email && (!phone || phone.replace(/\D/g, '').length < 7)) return res.status(400).json({ error: 'Enter your phone number or email' });
  const customer = byMail ? await Customer.findOne({ email }) : await findByPhone(phone);
  if (customer?.card?.token) {
    // One message per card every 10 minutes, so nobody can flood someone else's phone.
    const claimed = await Customer.updateOne(
      { _id: customer._id, 'card.linkSentAt': { $not: { $gt: new Date(Date.now() - 10 * 60_000) } } },
      { $set: { 'card.linkSentAt': new Date() } });
    // Not awaited: the response time must not reveal whether a message went out.
    if (claimed.modifiedCount) cardLink.sendCardLink(req.restaurant, customer, byMail ? ['email'] : undefined).catch((e) => console.error(e.message));
  }
  res.status(202).json({ ok: true });
}));

router.param('token', (req, res, next, token) => {
  runWithTenant(req.restaurant._id, () => Customer.findOne({ 'card.token': String(token) }))
    .then((customer) => {
      if (!customer) return res.status(404).json({ error: 'Card not found' });
      req.customer = customer;
      runWithTenant(req.restaurant._id, next);
    }).catch(next);
});

router.get('/:slug/card/:token', wrap(async (req, res) => {
  const { customer: c, restaurant: r } = req;
  res.set('Cache-Control', 'no-store').json({
    shop: shop(r),
    name: c.name, hasBirthday: !!c.birthday, whatsapp: !!c.consent?.whatsapp, hasEmail: !!c.email, emailOffers: !!c.consent?.email, code: c.card.code, stamps: c.card.stamps, rewards: c.card.rewards,
    barcode: `RZ:${req.params.token}`,
    pushEnabled: r.channels?.push?.enabled !== false,
    nearbyEnabled: nearby.enabled(r),
    vapidKey: (await push.vapidKeys()).publicKey,
    appleWallet: wallet.appleEnabled(),
    googleWalletUrl: wallet.googleSaveUrl(r, c),
  });
}));

router.patch('/:slug/card/:token', wrap(async (req, res) => {
  const c = req.customer;
  const set = {};
  const name = String(req.body?.name || '').trim().slice(0, 80);
  if (name) set.name = name;
  if (typeof req.body?.whatsapp === 'boolean') set['consent.whatsapp'] = req.body.whatsapp;
  // A birthday can be added once; changing it at will would hand out bonus stamps on demand.
  const birthday = req.body?.birthday;
  if (!c.birthday && /^\d{4}-\d{2}-\d{2}$/.test(birthday) && !Number.isNaN(Date.parse(birthday))) set.birthday = new Date(birthday);
  if (typeof req.body?.emailOffers === 'boolean') set['consent.email'] = req.body.emailOffers;
  // An email can be added once; after that only the business changes it.
  if (!c.email && req.body?.email) {
    const email = emailOf(req.body.email);
    if (!email) return res.status(400).json({ error: 'That email address does not look right' });
    if (await Customer.exists({ email })) return res.status(409).json({ error: 'That email is already used on another card' });
    set.email = email;
  }
  if (Object.keys(set).length) await Customer.updateOne({ _id: c._id }, { $set: set });
  res.status(204).end();
}));

router.get('/:slug/card/:token/manifest.webmanifest', (req, res) => {
  const start = `/card/${req.restaurant.slug}/${encodeURIComponent(req.params.token)}`;
  res.type('application/manifest+json').send(JSON.stringify({
    name: `${req.restaurant.name} card`, short_name: req.restaurant.name, start_url: start, scope: '/', display: 'standalone',
    background_color: req.restaurant.loyalty.color, theme_color: req.restaurant.loyalty.color,
    icons: req.restaurant.logo ? [{ src: `/api/public/${req.restaurant.slug}/logo.png`, sizes: '512x512', type: 'image/png' }] : [],
  }));
});

router.get('/:slug/card/:token/wallet/apple', wrap(async (req, res) => {
  if (!wallet.appleEnabled()) return res.status(404).json({ error: 'Apple Wallet is not set up' });
  res.type('application/vnd.apple.pkpass').attachment('card.pkpass').send(await wallet.applePass(req.restaurant, req.customer));
}));

router.post('/:slug/card/:token/push', wrap(async (req, res) => {
  const { endpoint, keys } = req.body?.subscription || {};
  if (typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string' || !push.isPushEndpoint(endpoint)) {
    return res.status(400).json({ error: 'Invalid push subscription' });
  }
  if (await PushSubscription.countDocuments({ customerId: req.customer._id }) >= 5) {
    await PushSubscription.deleteMany({ customerId: req.customer._id });
  }
  await PushSubscription.updateOne(
    { customerId: req.customer._id, endpoint }, { $set: { keys: { p256dh: keys.p256dh, auth: keys.auth } } }, { upsert: true });
  await Customer.updateOne({ _id: req.customer._id }, { $set: { 'consent.push': true } });
  res.status(204).end();
}));

router.post('/:slug/card/:token/nearby', wrap(async (req, res) => {
  const { lat, lng, accuracy } = req.body || {};
  if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return res.status(400).json({ error: 'Invalid location' });
  }
  res.json(await nearby.remind(req.restaurant, req.customer, { lat, lng, accuracy }));
}));

router.delete('/:slug/card/:token/push', wrap(async (req, res) => {
  await PushSubscription.deleteMany({ customerId: req.customer._id });
  await Customer.updateOne({ _id: req.customer._id }, { $set: { 'consent.push': false } });
  res.status(204).end();
}));

module.exports = router;
