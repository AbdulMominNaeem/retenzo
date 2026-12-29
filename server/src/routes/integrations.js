const router = require('express').Router();
const crypto = require('crypto');
const ApiKey = require('../models/ApiKey');
const { requireRole } = require('../middleware/auth');
const stack = require('../services/whatsappStack');

router.use(requireRole('owner'));

const N8N_KEY_LABEL = 'WhatsApp events (n8n)';
const wahaRoute = (fn) => async (req, res) => {
  try { res.json(await fn(req)); }
  catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : 'Server error' }); if (!error.status) console.error(error); }
};
const sessionPath = () => encodeURIComponent(stack.config().session);

router.get('/waha', wahaRoute(() => stack.status()));

router.post('/waha/session/start', wahaRoute(async () => { await stack.startSession(); return { ok: true }; }));

router.post('/waha/session/stop', wahaRoute(async () => {
  await stack.waha(`/api/sessions/${sessionPath()}/stop`, { method: 'POST', timeout: 30000 });
  return { ok: true };
}));

router.get('/waha/session/qr', wahaRoute(async () => {
  const response = await stack.waha(`/api/${sessionPath()}/auth/qr`);
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) return { contentType, data: await response.json() };
  return { contentType, image: Buffer.from(await response.arrayBuffer()).toString('base64') };
}));

// Links WAHA, Chatwoot and n8n. The Chatwoot token is handed to WAHA and never stored by Retenzo.
router.post('/waha/connect', wahaRoute(async (req) => {
  const chatwootToken = typeof req.body?.chatwootToken === 'string' ? req.body.chatwootToken.trim() : '';
  if (!/^[\w-]{10,200}$/.test(chatwootToken)) throw Object.assign(new Error('Enter your Chatwoot access token'), { status: 400 });
  const { key, doc } = await issueKey(req.user.restaurantId, N8N_KEY_LABEL);
  const mine = { restaurantId: req.user.restaurantId, label: N8N_KEY_LABEL, revokedAt: null };
  try {
    await stack.connect({ chatwootToken, retenzoApiKey: key });
  } catch (e) {
    await ApiKey.updateOne({ _id: doc._id }, { revokedAt: new Date() });
    throw e;
  }
  await ApiKey.updateMany({ ...mine, _id: { $ne: doc._id } }, { revokedAt: new Date() });
  return { ok: true };
}));

async function issueKey(restaurantId, label, requireSignature = false) {
  const key = 'rtz_' + crypto.randomBytes(24).toString('hex');
  const secret = crypto.randomBytes(24).toString('hex');
  const doc = await ApiKey.create({
    restaurantId, label, prefix: key.slice(0, 8), keyHash: crypto.createHash('sha256').update(key).digest('hex'),
    secret, requireSignature,
  });
  return { key, secret, doc };
}

router.get('/keys', async (req, res) => {
  const keys = await ApiKey.find({ restaurantId: req.user.restaurantId, revokedAt: null }).select('-keyHash -secret');
  res.json(keys);
});

// The plaintext key and signing secret are shown only once.
router.post('/keys', async (req, res) => {
  const { key, secret, doc } = await issueKey(req.user.restaurantId, req.body?.label || 'POS integration', !!req.body?.requireSignature);
  res.status(201).json({ id: doc._id, apiKey: key, signingSecret: secret });
});

router.delete('/keys/:id', async (req, res) => {
  const r = await ApiKey.updateOne({ _id: req.params.id, restaurantId: req.user.restaurantId }, { revokedAt: new Date() }).catch(() => ({ matchedCount: 0 }));
  res.status(r.matchedCount ? 204 : 404).end();
});

module.exports = router;
