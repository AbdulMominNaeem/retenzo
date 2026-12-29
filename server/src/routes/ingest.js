// External POS / automation-only mode. Auth: x-api-key (+ optional HMAC-SHA256 hex of the raw body in x-retenzo-signature).
const router = require('express').Router();
const crypto = require('crypto');
const ApiKey = require('../models/ApiKey');
const Restaurant = require('../models/Restaurant');
const { runWithTenant } = require('../plugins/tenantScope');
const { ingestOrder, findOrCreateCustomer } = require('../services/ingest');
const { phoneFromChatId, sendText } = require('../services/whatsappStack');
const { botReply } = require('../services/whatsappBot');
const Customer = require('../models/Customer');
const { has } = require('../services/plans');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

router.use(async (req, res, next) => {
  try {
    const key = req.headers['x-api-key'];
    if (!key) return res.status(401).json({ error: 'Missing API key' });
    const k = await ApiKey.findOne({ keyHash: sha(String(key)), revokedAt: null });
    if (!k) return res.status(401).json({ error: 'Invalid API key' });

    const sig = req.headers['x-retenzo-signature'];
    if (sig || k.requireSignature) {
      const expected = crypto.createHmac('sha256', k.secret).update(req.rawBody || '').digest('hex');
      const ok = typeof sig === 'string' && sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
      if (!ok) return res.status(401).json({ error: 'Bad signature' });
    }
    const r = await Restaurant.findById(k.restaurantId);
    if (!r || r.status !== 'active') return res.status(403).json({ error: 'Account suspended' });
    if (!has(r, 'integrations')) return res.status(403).json({ error: 'Integrations are not part of this plan' });
    k.lastUsedAt = new Date(); k.save().catch(() => {});
    req.restaurantId = r._id;
    runWithTenant(r._id, next);
  } catch (e) { next(e); }
});

// Body: one order, or { orders: [...] } (max 100). Safe to retry: externalId makes it idempotent.
router.post('/orders', async (req, res) => {
  const list = Array.isArray(req.body?.orders) ? req.body.orders : [req.body];
  if (list.length > 100) return res.status(413).json({ error: 'Max 100 orders per request' });
  const results = [];
  for (const o of list) {
    try {
      const { order, duplicate } = await ingestOrder(o, 'external_pos');
      results.push({ externalId: o?.externalId, id: order._id, duplicate });
    } catch (e) { results.push({ externalId: o?.externalId, error: e.message }); }
  }
  res.json({ results });
});

// Message ids already handled, so an n8n retry never produces a second reply.
const seen = new Set();
const isRepeat = (id) => {
  if (!id) return false;
  if (seen.has(id)) return true;
  seen.add(id);
  if (seen.size > 5000) seen.delete(seen.values().next().value);
  return false;
};

// Incoming WhatsApp messages: WAHA -> n8n -> here. Adds the sender to the CRM (without marketing consent) and honours STOP.
router.post('/whatsapp', async (req, res) => {
  const { event, payload } = req.body || {};
  if (event !== 'message' || !payload || payload.fromMe) return res.json({ ignored: true });
  try {
    const phone = await phoneFromChatId(payload.from);
    if (!phone) return res.json({ ignored: true });
    let customer = await Customer.findOne({ phone: { $in: [phone, phone.slice(1)] } });
    const created = !customer;
    if (!customer) {
      const name = payload._data?.notifyName;
      ({ customer } = await findOrCreateCustomer({ phone, name: typeof name === 'string' ? name.slice(0, 100) : undefined }, 'whatsapp'));
    }
    const unsubscribed = /^\s*(stop|unsubscribe)[\s.!]*$/i.test(String(payload.body || ''));
    if (unsubscribed) await Customer.updateOne({ _id: customer._id }, { unsubscribedAt: new Date() });
    // Old messages replayed after a reconnect are recorded but not answered.
    const stale = payload.timestamp && Date.now() / 1000 - payload.timestamp > 120;
    let replied = false;
    if (!stale && !isRepeat(payload.id)) {
      try {
        const text = await botReply({ customer, body: payload.body, restaurantId: req.restaurantId, unsubscribed });
        if (text) { await sendText(payload.from, text); replied = true; }
      } catch (e) { console.error('whatsapp bot', e.message); }
    }
    res.json({ customerId: customer._id, created, unsubscribed, replied });
  } catch (e) {
    console.error('whatsapp ingest', e.message);
    res.status(e.status || 500).json({ error: 'Could not process WhatsApp message' });
  }
});

module.exports = router;
