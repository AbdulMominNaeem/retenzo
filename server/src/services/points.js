// Loyalty points come from orders, so the balance and the history always agree.
// Tenant context required.
const Customer = require('../models/Customer');
const Order = require('../models/Order');

const kept = (value) => ({ $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 0, value] } });

// Recalculates and stores the balances of these customers. Returns them by id.
async function syncPoints(ids) {
  const rows = await Order.aggregate([
    { $match: { customerId: { $in: ids } } },
    { $group: { _id: '$customerId', earned: kept('$loyaltyEarned'), redeemed: kept('$loyaltyRedeemed') } },
  ]);
  const balances = new Map(rows.map((r) => [String(r._id), {
    points: Math.max(0, r.earned - r.redeemed), lifetimeEarned: r.earned, lifetimeRedeemed: r.redeemed,
  }]));
  for (const [id, loyalty] of balances) await Customer.updateOne({ _id: id }, { $set: { loyalty } });
  return balances;
}

// Newest first, with the balance after each order.
async function history(customerId) {
  const orders = await Order.find({ customerId }).sort({ placedAt: 1, _id: 1 }).select('code externalId placedAt total status loyaltyEarned loyaltyRedeemed');
  let balance = 0;
  return orders.map((o) => {
    const cancelled = o.status === 'cancelled';
    const earned = cancelled ? 0 : o.loyaltyEarned || 0;
    const redeemed = cancelled ? 0 : o.loyaltyRedeemed || 0;
    balance = Math.max(0, balance + earned - redeemed);
    return { orderId: o._id, code: o.code || o.externalId || String(o._id).slice(-6).toUpperCase(), at: o.placedAt, total: o.total, earned, redeemed, cancelled, balance };
  }).reverse();
}

module.exports = { syncPoints, history };
