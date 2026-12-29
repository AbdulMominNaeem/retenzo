// The owner buys 30 days of a plan. Tenant context is already bound.
const router = require('express').Router();
const Restaurant = require('../models/Restaurant');
const Payment = require('../models/Payment');
const AuditLog = require('../models/AuditLog');
const safepay = require('../services/safepay');
const { PLANS, SERVICES } = require('../services/plans');
const { requireRole } = require('../middleware/auth');

const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
const DAYS = 30;

// Applies a payment once, however many times it is checked.
async function settle(payment, userId) {
  if (payment.status === 'paid' || !await safepay.isPaid(payment.tracker, payment.amount)) return payment.status === 'paid';
  const claimed = await Payment.updateOne({ _id: payment._id, status: 'pending' }, { $set: { status: 'paid', paidAt: new Date() } });
  if (!claimed.modifiedCount) return true;
  const r = await Restaurant.findById(payment.restaurantId);
  // Paying again early for the same plan adds to the time left; changing plan starts afresh.
  const from = r.plan === payment.plan && r.paidUntil > new Date() ? r.paidUntil : new Date();
  const set = { plan: payment.plan, paidUntil: new Date(from.getTime() + DAYS * 86400000) };
  for (const s of SERVICES) set[`services.${s}`] = PLANS[payment.plan][s];
  await Restaurant.updateOne({ _id: r._id }, { $set: set });
  await AuditLog.create({ restaurantId: r._id, userId, action: 'billing.paid', meta: { plan: payment.plan, amount: payment.amount, tracker: payment.tracker } });
  return true;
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
