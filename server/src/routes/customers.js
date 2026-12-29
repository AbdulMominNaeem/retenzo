const router = require('express').Router();
const Customer = require('../models/Customer');
const Order = require('../models/Order');
const MessageLog = require('../models/MessageLog');
const DeviceToken = require('../models/DeviceToken');
const PushSubscription = require('../models/PushSubscription');
const StampEvent = require('../models/StampEvent');
const { findOrCreateCustomer } = require('../services/ingest');
const { syncPoints, history } = require('../services/points');
const jwt = require('jsonwebtoken');
const channels = require('../channels');
const { requireRole } = require('../middleware/auth');

// No restaurantId anywhere below: the tenantScope plugin injects it on every query.
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildFilter(q) {
  const f = {};
  const day = 86400000;
  if (q.segment === 'new') f['stats.visits'] = { $lte: 1 };
  if (q.segment === 'loyal') f['stats.visits'] = { $gte: 3 };
  if (q.segment === 'lapsed') f['stats.lastVisitAt'] = { $lte: new Date(Date.now() - 30 * day) };
  if (q.segment === 'vip') f['stats.totalSpend'] = { $gte: Number(q.vipSpend) || 500 };
  if (q.q) {
    const r = new RegExp(esc(q.q), 'i');
    f.$or = [{ name: r }, { email: r }, { phone: r }];
  }
  return f;
}

router.get('/', async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const skip = Number(req.query.skip) || 0;
  const filter = buildFilter(req.query);
  const [items, total] = await Promise.all([
    Customer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Customer.countDocuments(filter),
  ]);
  // Also fills in points for orders placed before they were saved.
  const balances = await syncPoints(items.map((c) => c._id));
  for (const c of items) if (balances.has(String(c._id))) c.loyalty = balances.get(String(c._id));
  res.json({ items, total });
});

function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  const push = () => { row.push(f); f = ''; };
  const endRow = () => { push(); if (row.some((x) => x.trim())) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') push();
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; endRow(); }
    else f += ch;
  }
  endRow();
  return rows;
}

// CSV columns: name,email,phone,birthday,consent_email,consent_sms,consent_whatsapp
router.post('/import', async (req, res) => {
  if (typeof req.body !== 'string') return res.status(400).json({ error: 'Send CSV with Content-Type: text/csv' });
  const rows = parseCsv(req.body);
  if (rows.length < 2) return res.status(400).json({ error: 'CSV needs a header row and at least one data row' });
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const yes = (v) => /^(1|true|yes|y)$/i.test(String(v || '').trim());
  let created = 0, updated = 0, skipped = 0;
  for (const r of rows.slice(1, 5001)) {
    const o = Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()]));
    const bday = o.birthday && !isNaN(Date.parse(o.birthday)) ? new Date(o.birthday) : undefined;
    try {
      const { customer, created: c } = await findOrCreateCustomer({
        name: o.name, email: o.email, phone: o.phone, birthday: bday,
        consent: { email: yes(o.consent_email), sms: yes(o.consent_sms), whatsapp: yes(o.consent_whatsapp) },
      }, 'import');
      if (!customer) skipped++; else if (c) created++; else updated++;
    } catch { skipped++; }
  }
  res.json({ created, updated, skipped });
});

router.get('/:id', async (req, res) => {
  const c = await Customer.findById(req.params.id).catch(() => null);
  if (!c) return res.status(404).json({ error: 'Not found' });
  res.json(c);
});

// GDPR-style data export
router.get('/:id/points', async (req, res) => {
  const customer = await Customer.findById(req.params.id).catch(() => null);
  if (!customer) return res.status(404).json({ error: 'Not found' });
  res.json(await history(customer._id));
});

router.get('/:id/export', async (req, res) => {
  const c = await Customer.findById(req.params.id).catch(() => null);
  if (!c) return res.status(404).json({ error: 'Not found' });
  const [orders, messages] = await Promise.all([Order.find({ customerId: c._id }), MessageLog.find({ customerId: c._id })]);
  res.json({ customer: c, orders, messages });
});

router.post('/', async (req, res) => {
  const { name, email, phone, birthday, consent, tags } = req.body || {};
  if (!email && !phone) return res.status(400).json({ error: 'email or phone required' });
  try {
    const normalizedEmail = email ? String(email).trim().toLowerCase() : undefined;
    const normalizedPhone = phone ? String(phone).trim() : undefined;
    const filters = [];
    if (normalizedEmail) filters.push({ email: normalizedEmail });
    if (normalizedPhone) filters.push({ phone: normalizedPhone });

    const existing = await Customer.findOne({ $or: filters });
    if (existing) {
      const set = {};
      if (name) set.name = name;
      if (normalizedEmail) set.email = normalizedEmail;
      if (normalizedPhone) set.phone = normalizedPhone;
      if (birthday) set.birthday = birthday;
      if (tags) set.tags = tags;
      if (consent) {
        const existingConsent = existing.consent?.toObject ? existing.consent.toObject() : (existing.consent || {});
        set.consent = { ...existingConsent, ...consent };
      }
      const updated = await Customer.findByIdAndUpdate(existing._id, { $set: set }, { new: true, runValidators: true });
      return res.status(200).json(updated);
    }

    const c = await Customer.create({ name, email: normalizedEmail, phone: normalizedPhone, birthday, consent, tags, source: 'manual' });
    res.status(201).json(c);
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'Customer already exists' });
    throw e;
  }
});

router.patch('/:id', async (req, res) => {
  const { name, email, phone, birthday, consent, tags } = req.body || {};
  const c = await Customer.findOneAndUpdate({ _id: req.params.id }, { name, email, phone, birthday, consent, tags }, { new: true }).catch(() => null);
  if (!c) return res.status(404).json({ error: 'Not found' });
  res.json(c);
});

// GDPR-style erasure: remove the customer and their messages/devices, detach (anonymise) their orders.
router.delete('/:id', async (req, res) => {
  const r = await Customer.deleteOne({ _id: req.params.id }).catch(() => ({ deletedCount: 0 }));
  if (!r.deletedCount) return res.status(404).end();
  await Promise.all([
    Order.updateMany({ customerId: req.params.id }, { $unset: { customerId: 1 } }),
    MessageLog.deleteMany({ customerId: req.params.id }),
    DeviceToken.deleteMany({ customerId: req.params.id }),
    PushSubscription.deleteMany({ customerId: req.params.id }),
    StampEvent.deleteMany({ customerId: req.params.id }),
  ]);
  res.status(204).end();
});

router.post('/send-followup', requireRole('owner'), async (req, res) => {
  const subject = String(req.body?.subject || 'A special follow-up').trim();
  const text = String(req.body?.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Follow-up message is required' });

  const customers = await Customer.find({
    email: { $type: 'string', $ne: '' },
    'consent.email': true,
    unsubscribedAt: null,
  }).limit(1000);

  let sent = 0, failed = 0, skipped = 0;
  const today = new Date().toISOString().slice(0, 10);
  for (const customer of customers) {
    const key = `manual-followup:${today}:${customer._id}`;
    try {
      const existing = await MessageLog.findOne({ dedupeKey: key });
      if (existing) { skipped++; continue; }

      const token = jwt.sign(
        { cid: String(customer._id), rid: String(req.restaurant._id), p: 'unsub' },
        process.env.JWT_SECRET,
      );
      await channels.send('email', {
        to: customer.email,
        fromName: req.restaurant.name,
        subject,
        text,
        unsubscribeUrl: `${process.env.BASE_URL || 'http://localhost:4000'}/u/${token}`,
      });
      await MessageLog.create({
        customerId: customer._id,
        channel: 'email',
        status: 'sent',
        runAt: new Date(),
        sentAt: new Date(),
        dedupeKey: key,
      });
      sent++;
    } catch (e) {
      failed++;
      await MessageLog.create({
        customerId: customer._id,
        channel: 'email',
        status: 'failed',
        runAt: new Date(),
        dedupeKey: `${key}:failed:${Date.now()}:${customer._id}`,
        error: String(e.message).slice(0, 300),
      }).catch(() => {});
    }
  }

  res.json({ eligible: customers.length, sent, failed, skipped });
});

module.exports = router;
