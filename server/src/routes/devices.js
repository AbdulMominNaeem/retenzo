// Stores device tokens so mobile push can be added later without a schema change.
const router = require('express').Router();
const DeviceToken = require('../models/DeviceToken');

router.post('/', async (req, res) => {
  const { token, platform, customerId } = req.body || {};
  if (!token || !platform) return res.status(400).json({ error: 'token and platform required' });
  const d = await DeviceToken.findOneAndUpdate({ token }, { token, platform, customerId }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
  res.status(201).json(d);
});

module.exports = router;
