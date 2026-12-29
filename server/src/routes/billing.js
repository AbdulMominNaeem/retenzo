// The owner buys 30 days of a plan. Tenant context is already bound.
const router = require('express').Router();
const Restaurant = require('../models/Restaurant');
const Payment = require('../models/Payment');
const safepay = require('../services/safepay');
const { PLANS } = require('../services/plans');
const { applyPlan, DAYS } = require('../services/billing');
const { requireRole } = require('../middleware/auth');

const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

// Applies a payment once, however many times it is checked.
async function settle(payment, userId) {
  if (!await safepay.isPaid(payment.tracker, payment.amount)) return;
  const claimed = await Payment.updateOne({ _id: payment._id, status: 'pending' }, { $set: { status: 'paid', paidAt: new Date() } });
  if (claimed.modifiedCount) await applyPlan(payment.restaurantId, payment, userId);
}

router.use(requireRole('owner'));

router.get('/', wrap(async (req, res) => {
  const restaurantId = req.restaurant._id;
  // Catches people who paid and closed the page before coming back.
  if (safepay.enabled()) {
    const open = await Payment.find({ restaurantId, status: 'pending', createdAt: { $gt: new Date(Date.now() - 86400000) } }).sort({ createdAt: -1 }).limit(3);
    for (const p of open) await settle(p, req.user._id).catch((e) => console.error(e.message));
  }
  const [r, payments] = await Promise.all([
    Restaurant.findById(restaurantId),
    Payment.find({ restaurantId, status: 'paid' }).sort({ paidAt: -1 }).limit(12),
  ]);
  res.set('Cache-Control', 'no-store').json({
    enabled: safepay.enabled(), test: safepay.environment() !== 'production', days: DAYS,
    plan: r.plan, paidUntil: r.paidUntil || null,
    plans: Object.entries(safepay.prices()).map(([id, price]) => ({ id, price, services: PLANS[id] })),
    payments: payments.map((p) => ({ id: p._id, plan: p.plan, amount: p.amount, paidAt: p.paidAt })),
  });
}));

router.post('/checkout', wrap(async (req, res) => {
  const plan = String(req.body?.plan || '');
  const amount = safepay.enabled() ? safepay.prices()[plan] : undefined;
  if (!amount) return res.status(400).json({ error: 'That plan is not available to buy' });
  const base = (process.env.BASE_URL || '').replace(/\/$/, '');
  if (!base) return res.status(503).json({ error: 'Payments are not fully set up yet' });
  try {
    const checkout = await safepay.startCheckout({
      amount, reference: `${req.restaurant._id}-${Date.now()}`,
      returnUrl: `${base}/api/pay/return`, cancelUrl: `${base}/api/pay/return`,
    });
    await Payment.create({ restaurantId: req.restaurant._id, plan, amount, tracker: checkout.tracker });
    res.json({ url: checkout.url });
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: 'Safepay did not answer. You have not been charged. Try again.' });
  }
}));

module.exports = router;
