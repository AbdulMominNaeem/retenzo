const router = require('express').Router();
const Customer = require('../models/Customer');
const Order = require('../models/Order');
const MessageLog = require('../models/MessageLog');
const Restaurant = require('../models/Restaurant');
const User = require('../models/User');
const { runAsSystem, runWithTenant } = require('../plugins/tenantScope');

const periodRange = (query) => {
  const now = new Date();
  let since;
  if (query.from) {
    since = new Date(String(query.from));
  } else {
    const period = String(query.period || '30d').toLowerCase();
    const allowed = new Set(['today', '7d', '30d', '90d', '365d']);
    if (!allowed.has(period)) throw new Error('Invalid period');
    since = new Date(now);
    if (period === 'today') since.setHours(0, 0, 0, 0);
    else {
      const days = period === '7d' ? 7 : period === '90d' ? 90 : period === '365d' ? 365 : 30;
      since.setDate(since.getDate() - days);
    }
  }
  const until = query.to ? new Date(String(query.to)) : now;
  if (Number.isNaN(since.getTime()) || Number.isNaN(until.getTime()) || until < since) {
    throw new Error('Invalid date range');
  }
  return { since, until, match: { placedAt: { $gte: since, $lte: until }, status: { $ne: 'cancelled' } } };
};

router.get('/', async (req, res) => {
  let range;
  try { range = periodRange(req.query); }
  catch (e) { return res.status(400).json({ error: e.message }); }

  if (req.user.role === 'superadmin') {
    const { since, until, match } = range;
    const [restaurants, users, customers, repeat, ever, sales, messages, restaurantRevenue, customerStats, trend, restaurantMessages] = await Promise.all([
      runAsSystem(() => Restaurant.find().sort({ name: 1 })),
      runAsSystem(() => User.countDocuments()),
      runAsSystem(() => Customer.countDocuments()),
      runAsSystem(() => Customer.countDocuments({ 'stats.visits': { $gte: 2 } })),
      runAsSystem(() => Customer.countDocuments({ 'stats.visits': { $gte: 1 } })),
      runAsSystem(() => Order.aggregate([{ $match: match }, { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$total' }, tax: { $sum: '$tax' }, discount: { $sum: '$discount' } } }])),
      runAsSystem(() => MessageLog.aggregate([{ $match: { createdAt: { $gte: since, $lte: until } } }, { $group: { _id: '$status', count: { $sum: 1 } } }])),
      runAsSystem(() => Order.aggregate([
        { $match: match },
        { $group: { _id: '$restaurantId', orders: { $sum: 1 }, revenue: { $sum: '$total' }, subtotal: { $sum: '$subtotal' }, tax: { $sum: '$tax' }, discount: { $sum: '$discount' } } },
      ])),
      runAsSystem(() => Customer.aggregate([
        { $group: { _id: '$restaurantId', customers: { $sum: 1 }, repeatCustomers: { $sum: { $cond: [{ $gte: ['$stats.visits', 2] }, 1, 0] } } } },
      ])),
      runAsSystem(() => Order.aggregate([
        { $match: match },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$placedAt' } }, orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
        { $sort: { _id: 1 } },
      ])),
      runAsSystem(() => MessageLog.aggregate([
        { $match: { createdAt: { $gte: since, $lte: until } } },
        { $group: { _id: '$restaurantId', sent: { $sum: { $cond: [{ $eq: ['$status', 'sent'] }, 1, 0] } }, failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } } } },
      ])),
    ]);

    const revenueByRestaurant = new Map(restaurantRevenue.map((x) => [String(x._id), x]));
    const customerByRestaurant = new Map(customerStats.map((x) => [String(x._id), x]));
    const messageByRestaurant = new Map(restaurantMessages.map((x) => [String(x._id), x]));
    const userCounts = await runAsSystem(() => User.aggregate([{ $match: { restaurantId: { $ne: null } } }, { $group: { _id: '$restaurantId', users: { $sum: 1 } } }]));
    const userByRestaurant = new Map(userCounts.map((x) => [String(x._id), x.users]));

    const rows = restaurants.map((r) => {
      const id = String(r._id);
      const sales = revenueByRestaurant.get(id);
      const customer = customerByRestaurant.get(id);
      const messages = messageByRestaurant.get(id);
      const orders = sales?.orders || 0;
      const revenue = sales?.revenue || 0;
      return {
        id, name: r.name, slug: r.slug,
        users: userByRestaurant.get(id) || 0,
        customers: customer?.customers || 0,
        repeatCustomers: customer?.repeatCustomers || 0,
        orders, revenue,
        orders30d: orders,
        revenue30d: revenue,
        tax: sales?.tax || 0,
        discount: sales?.discount || 0,
        averageOrderValue: orders ? revenue / orders : 0,
        messagesSent: messages?.sent || 0,
        messagesFailed: messages?.failed || 0,
      };
    });

    const total = sales[0] || { orders: 0, revenue: 0 };
    return res.json({
      admin: true,
      period: { since, until },
      users,
      restaurants: restaurants.length,
      activeRestaurants: restaurants.filter((r) => r.status === 'active').length,
      suspendedRestaurants: restaurants.filter((r) => r.status === 'suspended').length,
      customers,
      repeatCustomers: repeat,
      repeatRate: ever ? Math.round((repeat / ever) * 100) : 0,
      orders: total.orders,
      revenue: total.revenue,
      orders30d: total.orders,
      revenue30d: total.revenue,
      tax: total.tax,
      discount: total.discount,
      averageOrderValue: total.orders ? total.revenue / total.orders : 0,
      messages: Object.fromEntries(messages.map((m) => [m._id || 'unknown', m.count])),
      messages30d: Object.fromEntries(messages.map((m) => [m._id || 'unknown', m.count])),
      trend,
      restaurantRows: rows,
    });
  }

  if (!req.user.restaurantId) return res.status(403).json({ error: 'No restaurant context' });
  const restaurant = await runAsSystem(() => Restaurant.findById(req.user.restaurantId));
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

  const [stats] = await runWithTenant(restaurant._id, async () => {
    const { since, until, match } = range;
    const [customers, repeat, ever, sales, messages, trend, topItems] = await Promise.all([
      Customer.countDocuments(),
      Customer.countDocuments({ 'stats.visits': { $gte: 2 } }),
      Customer.countDocuments({ 'stats.visits': { $gte: 1 } }),
      Order.aggregate([{ $match: match }, { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$total' }, tax: { $sum: '$tax' }, discount: { $sum: '$discount' } } }]),
      MessageLog.aggregate([{ $match: { createdAt: { $gte: since, $lte: until } } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      Order.aggregate([
        { $match: match },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$placedAt' } }, orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
        { $sort: { _id: 1 } },
      ]),
      Order.aggregate([
        { $match: match },
        { $unwind: '$items' },
        { $group: { _id: '$items.name', quantity: { $sum: '$items.qty' }, revenue: { $sum: { $multiply: ['$items.price', '$items.qty'] } } } },
        { $sort: { revenue: -1 } },
        { $limit: 10 },
      ]),
    ]);
    const total = sales[0] || { orders: 0, revenue: 0, tax: 0, discount: 0 };
    return [{
      customers,
      repeatCustomers: repeat,
      repeatRate: ever ? Math.round((repeat / ever) * 100) : 0,
      orders: total.orders,
      revenue: total.revenue,
      orders30d: total.orders,
      revenue30d: total.revenue,
      tax: total.tax,
      discount: total.discount,
      averageOrderValue: total.orders ? total.revenue / total.orders : 0,
      messages: Object.fromEntries(messages.map((m) => [m._id || 'unknown', m.count])),
      trend,
      topItems: topItems.map((item) => ({ name: item._id || 'Unknown item', quantity: item.quantity, revenue: item.revenue })),
    }];
  });

  res.json({
    admin: false,
    restaurant: { id: restaurant._id, name: restaurant.name, slug: restaurant.slug, mode: restaurant.mode, status: restaurant.status },
    period: range,
    ...stats,
  });
});

router.get('/restaurants/:id', async (req, res) => {
  if (req.user.role !== 'superadmin') return res.status(403).json({ error: 'Super Admin access required' });
  let range;
  try { range = periodRange(req.query); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  const restaurant = await runAsSystem(() => Restaurant.findById(req.params.id));
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

  const [stats] = await runWithTenant(restaurant._id, async () => {
    const { since, until, match } = range;
    const [customers, repeat, ever, sales, messages, trend, topItems] = await Promise.all([
      Customer.countDocuments(),
      Customer.countDocuments({ 'stats.visits': { $gte: 2 } }),
      Customer.countDocuments({ 'stats.visits': { $gte: 1 } }),
      Order.aggregate([{ $match: match }, { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$total' }, tax: { $sum: '$tax' }, discount: { $sum: '$discount' } } }]),
      MessageLog.aggregate([{ $match: { createdAt: { $gte: since, $lte: until } } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      Order.aggregate([{ $match: match }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$placedAt' } }, orders: { $sum: 1 }, revenue: { $sum: '$total' } } }, { $sort: { _id: 1 } }]),
      Order.aggregate([{ $match: match }, { $unwind: '$items' }, { $group: { _id: '$items.name', quantity: { $sum: '$items.qty' }, revenue: { $sum: { $multiply: ['$items.price', '$items.qty'] } } } }, { $sort: { revenue: -1 } }, { $limit: 10 }]),
    ]);
    const total = sales[0] || { orders: 0, revenue: 0, tax: 0, discount: 0 };
    return [{
      customers,
      repeatCustomers: repeat,
      repeatRate: ever ? Math.round((repeat / ever) * 100) : 0,
      orders: total.orders,
      revenue: total.revenue,
      orders30d: total.orders,
      revenue30d: total.revenue,
      tax: total.tax,
      discount: total.discount,
      averageOrderValue: total.orders ? total.revenue / total.orders : 0,
      messages: Object.fromEntries(messages.map((m) => [m._id || 'unknown', m.count])),
      messages30d: Object.fromEntries(messages.map((m) => [m._id || 'unknown', m.count])),
      trend,
      topItems: topItems.map((item) => ({ name: item._id || 'Unknown item', quantity: item.quantity, revenue: item.revenue })),
    }];
  });

  res.json({
    admin: true,
    restaurant: { id: restaurant._id, name: restaurant.name, slug: restaurant.slug, mode: restaurant.mode, status: restaurant.status },
    period: range,
    ...stats,
  });
});

module.exports = router;
