// Finishes a sign-up whose payment Safepay confirms.
const User = require('../models/User');
const Payment = require('../models/Payment');
const PendingSignup = require('../models/PendingSignup');
const safepay = require('./safepay');
const { createBusiness } = require('./accounts');
const { applyPlan } = require('./billing');

// Returns the owner's login, or null when the money has not arrived (or another request is on it).
async function finish(pending) {
  if (!await safepay.isPaid(pending.tracker, pending.amount)) return null;
  const claimed = await PendingSignup.findOneAndUpdate(
    { _id: pending._id, claimedAt: { $not: { $gt: new Date(Date.now() - 60_000) } } },
    { $set: { claimedAt: new Date() } });
  if (!claimed) return null;

  // The same email may have signed up for free meanwhile; the payment then goes to that business.
  let user = await User.findOne({ email: pending.email });
  if (user && !user.restaurantId) return null; // a Super Admin account: sort out by hand
  if (!user) {
    ({ user } = await createBusiness({ name: pending.restaurantName, mode: pending.mode, email: pending.email, passwordHash: pending.passwordHash }));
  }
  await Payment.create({ restaurantId: user.restaurantId, plan: pending.plan, amount: pending.amount, tracker: pending.tracker, status: 'paid', paidAt: new Date() });
  await applyPlan(user.restaurantId, pending, user._id);
  await PendingSignup.deleteOne({ _id: pending._id });
  return user;
}

// For someone who paid and closed the page: called when they try to log in.
async function finishByEmail(email) {
  if (!safepay.enabled()) return null;
  for (const pending of await PendingSignup.find({ email }).sort({ createdAt: -1 }).limit(3)) {
    const user = await finish(pending).catch((e) => { console.error(e.message); return null; });
    if (user) return user;
  }
  return null;
}

module.exports = { finish, finishByEmail };
