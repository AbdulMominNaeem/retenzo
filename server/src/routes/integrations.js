const router = require('express').Router();
const crypto = require('crypto');
const ApiKey = require('../models/ApiKey');
const { requireRole } = require('../middleware/auth');

router.use(requireRole('owner'));

router.get('/keys', async (req, res) => {
  const keys = await ApiKey.find({ restaurantId: req.user.restaurantId, revokedAt: null }).select('-keyHash -secret');
  res.json(keys);
});

// The plaintext key and signing secret are shown only once.
router.post('/keys', async (req, res) => {
  const key = 'rtz_' + crypto.randomBytes(24).toString('hex');
  const secret = crypto.randomBytes(24).toString('hex');
  const k = await ApiKey.create({
    restaurantId: req.user.restaurantId, label: req.body?.label || 'POS integration',
    prefix: key.slice(0, 8), keyHash: crypto.createHash('sha256').update(key).digest('hex'),
    secret, requireSignature: !!req.body?.requireSignature,
  });
  res.status(201).json({ id: k._id, apiKey: key, signingSecret: secret });
});

router.delete('/keys/:id', async (req, res) => {
  const r = await ApiKey.updateOne({ _id: req.params.id, restaurantId: req.user.restaurantId }, { revokedAt: new Date() }).catch(() => ({ matchedCount: 0 }));
  res.status(r.matchedCount ? 204 : 404).end();
});

module.exports = router;
