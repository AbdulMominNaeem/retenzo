// External POS / automation-only mode. Auth: x-api-key (+ optional HMAC-SHA256 hex of the raw body in x-retenzo-signature).
const router = require('express').Router();
const crypto = require('crypto');
const ApiKey = require('../models/ApiKey');
const Restaurant = require('../models/Restaurant');
const { runWithTenant } = require('../plugins/tenantScope');
const { ingestOrder } = require('../services/ingest');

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
    k.lastUsedAt = new Date(); k.save().catch(() => {});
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

module.exports = router;
