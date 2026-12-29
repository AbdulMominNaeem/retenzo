const router = require('express').Router();
const jwt = require('jsonwebtoken');
const Deal = require('../models/Deal');
const Customer = require('../models/Customer');
const Order = require('../models/Order');
const MessageLog = require('../models/MessageLog');
const channels = require('../channels');
const { requireRole } = require('../middleware/auth');

router.use(requireRole('owner'));

router.get('/', async (_req, res) => res.json(await Deal.find().sort({ active: -1, createdAt: -1 })));

router.post('/', async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.name) return res.status(400).json({ error: 'Deal name is required' });
    if (b.startAt && b.endAt && new Date(b.endAt) < new Date(b.startAt)) return res.status(400).json({ error: 'End date cannot be before start date' });
    res.status(201).json(await Deal.create({
      name: b.name,
      description: b.description,
      dealType: b.dealType,
      value: Number(b.value) || 0,
      minPartySize: Number(b.minPartySize) || 1,
      maxPartySize: Number(b.maxPartySize) || 20,
      minSpend: Number(b.minSpend) || 0,
      startAt: b.startAt ? new Date(b.startAt) : undefined,
      endAt: b.endAt ? new Date(b.endAt) : undefined,
      active: b.active !== false,
      menuItemIds: Array.isArray(b.menuItemIds) ? b.menuItemIds : [],
    }));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.patch('/:id', async (req, res) => {
  try {
    const allowed = ['name', 'description', 'dealType', 'value', 'minPartySize', 'maxPartySize', 'minSpend', 'startAt', 'endAt', 'active', 'menuItemIds'];
    const set = {};
    allowed.forEach((key) => { if (req.body?.[key] !== undefined) set[key] = req.body[key]; });
    if (set.value !== undefined) set.value = Number(set.value);
    if (set.minPartySize !== undefined) set.minPartySize = Number(set.minPartySize);
    if (set.maxPartySize !== undefined) set.maxPartySize = Number(set.maxPartySize);
    if (set.minSpend !== undefined) set.minSpend = Number(set.minSpend);
    if (set.startAt) set.startAt = new Date(set.startAt);
    if (set.endAt) set.endAt = new Date(set.endAt);
    const deal = await Deal.findOneAndUpdate({ _id: req.params.id }, set, { new: true, runValidators: true });
    deal ? res.json(deal) : res.status(404).json({ error: 'Deal not found' });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.delete('/:id', async (req, res) => {
  const r = await Deal.deleteOne({ _id: req.params.id });
  r.deletedCount ? res.status(204).end() : res.status(404).json({ error: 'Deal not found' });
});

router.post('/send-recommendations', async (req, res) => {
  const now = new Date();
  const activeDeals = await Deal.find({ active: true });
  const deals = activeDeals.filter((deal) => {
    if (deal.startAt && deal.startAt > now) return false;
    if (deal.endAt && deal.endAt < now) return false;
    return true;
  });

  const customers = await Customer.find({ 'consent.email': true, unsubscribedAt: null, email: { $type: 'string', $ne: '' } }).limit(1000);

  let sent = 0, failed = 0, skipped = 0;
  for (const customer of customers) {
    if (!deals.length) break;
    const orders = await Order.find({ customerId: customer._id }).sort({ placedAt: -1 }).limit(20);
    const frequencies = new Map();
    for (const order of orders) for (const item of order.items || []) frequencies.set(item.name, (frequencies.get(item.name) || 0) + (item.qty || 1));
    const favorite = [...frequencies.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

    const suitable = deals.find((deal) => customer.stats?.totalSpend >= (deal.minSpend || 0)) || deals[0];
    const dealLabel = suitable.dealType === 'percentage' ? `${suitable.value}% off` : suitable.dealType === 'fixed' ? `Rs ${suitable.value.toLocaleString('en-PK')} off` : `special party offer`;
    const personalization = favorite ? `Based on your past order for ${favorite}, ` : '';
    const subject = `${personalization}${suitable.name}`;
    const text = `${personalization}we have a ${dealLabel} waiting for you at ${req.restaurant.name}. ${suitable.description || 'Valid for a limited time.'}`;

    const key = `deal-recommendation:${suitable._id}:${new Date().toISOString().slice(0, 10)}:${customer._id}`;
    if (await MessageLog.findOne({ dedupeKey: key })) { skipped++; continue; }

    try {
      const token = jwt.sign({ cid: String(customer._id), rid: String(req.restaurant._id), p: 'unsub' }, process.env.JWT_SECRET);
      await channels.send('email', {
        to: customer.email,
        fromName: req.restaurant.name,
        subject,
        text,
        unsubscribeUrl: `${process.env.BASE_URL || 'http://localhost:4000'}/u/${token}`,
      });
      await MessageLog.create({ customerId: customer._id, channel: 'email', status: 'sent', runAt: new Date(), sentAt: new Date(), dedupeKey: key });
      sent++;
    } catch (e) {
      await MessageLog.create({ customerId: customer._id, channel: 'email', status: 'failed', runAt: new Date(), dedupeKey: `${key}:failed:${Date.now()}`, error: String(e.message).slice(0, 300) }).catch(() => {});
      failed++;
    }
  }
  res.json({ deals: deals.length, eligible: customers.length, sent, failed, skipped });
});

module.exports = router;
