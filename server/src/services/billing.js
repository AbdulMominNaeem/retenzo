// Turns a confirmed Safepay payment into 30 days of a plan.
const Restaurant = require('../models/Restaurant');
const AuditLog = require('../models/AuditLog');
const { PLANS, SERVICES } = require('./plans');

const DAYS = 30;

async function applyPlan(restaurantId, { plan, amount, tracker }, userId) {
  const r = await Restaurant.findById(restaurantId);
  // Paying again early for the same plan adds to the time left; changing plan starts afresh.
  const from = r.plan === plan && r.paidUntil > new Date() ? r.paidUntil : new Date();
  const set = { plan, paidUntil: new Date(from.getTime() + DAYS * 86400000) };
  for (const s of SERVICES) set[`services.${s}`] = PLANS[plan][s];
  await Restaurant.updateOne({ _id: r._id }, { $set: set });
  await AuditLog.create({ restaurantId: r._id, userId, action: 'billing.paid', meta: { plan, amount, tracker } });
}

module.exports = { applyPlan, DAYS };
