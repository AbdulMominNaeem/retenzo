const router = require('express').Router();
const Order = require('../models/Order');

router.get('/', async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const skip = Number(req.query.skip) || 0;
  const filter = {};
  // 'active' is everything still being made.
  if (req.query.status) filter.status = req.query.status === 'active' ? { $in: ['open', 'preparing', 'ready'] } : String(req.query.status);
  if (req.query.source) filter.source = String(req.query.source);
  if (req.query.q) {
    const escaped = String(req.query.q).replace(/[.*+?^${}()|[\\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ code: regex }, { externalId: regex }, { 'items.name': regex }];
  }
  if (req.query.from || req.query.to) {
    filter.placedAt = {};
    if (req.query.from) filter.placedAt.$gte = new Date(req.query.from);
    if (req.query.to) filter.placedAt.$lte = new Date(req.query.to);
  }
  const [items, total] = await Promise.all([
    Order.find(filter).sort({ placedAt: -1 }).skip(skip).limit(limit).populate('customerId', 'name email phone loyalty'),
    Order.countDocuments(filter),
  ]);
  res.json({ items, total });
});

router.get('/summary', async (_req, res) => {
  const [statusRows, sourceRows, recent] = await Promise.all([
    Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 }, revenue: { $sum: '$total' } } }]),
    Order.aggregate([{ $group: { _id: '$source', count: { $sum: 1 }, revenue: { $sum: '$total' } } }]),
    Order.find().sort({ placedAt: -1 }).limit(10).populate('customerId', 'name email'),
  ]);
  res.json({ statusRows, sourceRows, recent });
});

router.get('/:id', async (req, res) => {
  const order = await Order.findById(req.params.id).populate('customerId', 'name email phone loyalty stats');
  order ? res.json(order) : res.status(404).json({ error: 'Order not found' });
});

module.exports = router;
