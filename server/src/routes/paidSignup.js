// Public: see the plans, pay for one, and get an account once the payment is confirmed.
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const PendingSignup = require('../models/PendingSignup');
const safepay = require('../services/safepay');
const emailCode = require('../services/emailCode');
const { finish } = require('../services/paidSignup');
const { PLANS } = require('../services/plans');
const { DAYS } = require('../services/billing');
const { sign } = require('../middleware/auth');

const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
const hash = (claim) => crypto.createHash('sha256').update(String(claim)).digest('hex');

router.get('/plans', (_req, res) => res.json({
  enabled: safepay.enabled(), test: safepay.environment() !== 'production', days: DAYS,
  plans: safepay.enabled() ? Object.entries(safepay.prices()).map(([id, price]) => ({ id, price, services: PLANS[id] })) : [],
}));

router.post('/checkout', rateLimit({ windowMs: 15 * 60_000, limit: 15 }), wrap(async (req, res) => {
  const { restaurantName, password, mode, plan, code } = req.body || {};
  const email = String(req.body?.email || '').trim().toLowerCase();
  const name = String(restaurantName || '').trim().slice(0, 100);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || String(password || '').length < 8) {
    return res.status(400).json({ error: 'Business name, email and password (8+ characters) required' });
  }
  const amount = safepay.enabled() ? safepay.prices()[plan] : undefined;
  if (!amount) return res.status(400).json({ error: 'That plan is not available to buy' });
  const base = (process.env.BASE_URL || '').replace(/\/$/, '');
  if (!base) return res.status(503).json({ error: 'Payments are not fully set up yet' });
  if (await User.exists({ email })) return res.status(409).json({ error: 'Email in use. Log in and pay under Plan and payment.' });

  let checkout;
  try {
    checkout = await safepay.startCheckout({
      amount, reference: `signup-${Date.now()}`,
      returnUrl: `${base}/api/pay/return/signup`, cancelUrl: `${base}/api/pay/return/signup`,
    });
  } catch (e) {
    console.error(e.message);
    return res.status(502).json({ error: 'Safepay did not answer. You have not been charged. Try again.' });
  }
  // Checked after Safepay answers, so a failure there does not use up the emailed code.
  const wrongCode = await emailCode.check(email, code);
  if (wrongCode) return res.status(400).json({ error: wrongCode });

  const claim = crypto.randomBytes(32).toString('hex');
  await PendingSignup.create({
    email, restaurantName: name, mode, plan, amount, tracker: checkout.tracker,
    passwordHash: await bcrypt.hash(password, 12), claimHash: hash(claim),
  });
  res.json({ url: checkout.url, claim });
}));

router.post('/confirm', wrap(async (req, res) => {
  const pending = await PendingSignup.findOne({ claimHash: hash(req.body?.claim) });
  if (!pending) return res.status(404).json({ error: 'Nothing is waiting for payment. If you have paid, log in.' });
  const user = await finish(pending);
  res.status(user ? 200 : 202).json(user ? { token: sign(user) } : { waiting: true });
}));

module.exports = router;
