// Super Admin console. No tenant context: cross-tenant reads use the explicit system bypass.
const router = require('express').Router();
const mongoose = require('mongoose');
const PassRegistration = require('../models/PassRegistration');
const bcrypt = require('bcryptjs');
const Restaurant = require('../models/Restaurant');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const Customer = require('../models/Customer');
const Order = require('../models/Order');
const MessageLog = require('../models/MessageLog');
const { runAsSystem } = require('../plugins/tenantScope');
const { SERVICES, PLANS, has, planFor } = require('../services/plans');

const counts = (Model, match = {}) => runAsSystem(() => Model.aggregate([{ $match: match }, { $group: { _id: '$restaurantId', n: { $sum: 1 } } }]));
const slugify = (value) => String(value || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

router.get('/restaurants', async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.mode) filter.mode = req.query.mode;
  if (req.query.q) {
    const q = String(req.query.q).trim();
    const r = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: r }, { slug: r }];
  }
  const [rs, cust, ord, sent] = await Promise.all([
    Restaurant.find(filter).sort({ createdAt: -1 }), counts(Customer), counts(Order), counts(MessageLog, { status: 'sent' }),
  ]);
  const m = (arr) => new Map(arr.map((x) => [String(x._id), x.n]));
  const [c, o, s] = [m(cust), m(ord), m(sent)];
  res.json(rs.map((r) => ({ ...r.toObject(), usage: { customers: c.get(String(r._id)) || 0, orders: o.get(String(r._id)) || 0, messagesSent: s.get(String(r._id)) || 0 } })));
});

router.post('/restaurants', async (req, res) => {
  try {
    const { name, slug, mode, status, channels, owner } = req.body || {};
    if (!name) return res.status(400).json({ error: 'Business name is required' });

    const base = slugify(slug || name);
    if (!base) return res.status(400).json({ error: 'Valid slug is required' });
    let finalSlug = base;
    let suffix = 1;
    while (await Restaurant.exists({ slug: finalSlug })) finalSlug = `${base}-${suffix++}`;

    let ownerUser = null;
    let ownerEmail;
    if (owner?.email || owner?.password) {
      if (!owner.email || !owner.password) return res.status(400).json({ error: 'Owner email and password are required' });
      if (String(owner.password).length < 8) return res.status(400).json({ error: 'Owner password must be at least 8 characters' });
      ownerEmail = String(owner.email).trim().toLowerCase();
      if (await User.exists({ email: ownerEmail })) return res.status(409).json({ error: 'Owner email is already in use' });
    }

    const restaurant = await Restaurant.create({
      name: String(name).trim(), slug: finalSlug, mode,
      status: status === 'suspended' ? 'suspended' : 'active',
      channels,
    });

    if (ownerEmail) {
      ownerUser = await User.create({ email: ownerEmail, role: 'owner', restaurantId: restaurant._id, passwordHash: await bcrypt.hash(owner.password, 12) });
    }

    await AuditLog.create({ restaurantId: restaurant._id, userId: req.user._id, action: 'restaurant.create', meta: { name: restaurant.name, ownerEmail: ownerUser?.email } });
    res.status(201).json({ ...restaurant.toObject(), owner: ownerUser ? { id: ownerUser._id, email: ownerUser.email, role: ownerUser.role } : null });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'That address or user email already exists' });
    res.status(400).json({ error: e.message });
  }
});

router.get('/restaurants/:id', async (req, res) => {
  const r = await Restaurant.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Not found' });
  const [users, customers, orders, sent] = await Promise.all([
    runAsSystem(() => User.find({ restaurantId: r._id }).select('email role createdAt')),
    runAsSystem(() => Customer.countDocuments({ restaurantId: r._id })),
    runAsSystem(() => Order.countDocuments({ restaurantId: r._id })),
    runAsSystem(() => MessageLog.countDocuments({ restaurantId: r._id, status: 'sent' })),
  ]);
  res.json({ ...r.toObject(), users, usage: { customers, orders, messagesSent: sent } });
});

router.get('/restaurants/:id/users', async (req, res) => {
  const r = await Restaurant.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Not Found' });
  res.json(await runAsSystem(() => User.find({ restaurantId: r._id }).select('email role createdAt')));
});

router.post('/restaurants/:id/users', async (req, res) => {
  const r = await Restaurant.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Not found' });
  const { email, password, role } = req.body || {};
  if (!email || !password || password.length < 8) return res.status(400).json({ error: 'email and password (8+ characters) required' });
  if (!['owner', 'staff'].includes(role)) return res.status(400).json({ error: 'role must be owner or staff' });
  const normalized = String(email).trim().toLowerCase();
  if (await User.exists({ email: normalized })) return res.status(409).json({ error: 'Email is already in use' });
  const u = await User.create({ email: normalized, role, restaurantId: r._id, passwordHash: await bcrypt.hash(password, 12) });
  await AuditLog.create({ restaurantId: r._id, userId: req.user._id, action: 'restaurant.user.create', meta: { email: u.email, role } });
  res.status(201).json({ id: u._id, email: u.email, role: u.role });
});

router.patch('/users/:id', async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) return res.status(404).json({ error: 'Not found' });
  const set = {};
  if (req.body?.email) set.email = String(req.body.email).trim().toLowerCase();
  if (['owner', 'staff'].includes(req.body?.role)) set.role = req.body.role;
  if (req.body?.password) {
    if (String(req.body.password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    set.passwordHash = await bcrypt.hash(req.body.password, 12);
    set.passwordChangedAt = new Date();
  }
  if (!Object.keys(set).length) return res.status(400).json({ error: 'Nothing to update' });
  try {
    const updated = await User.findByIdAndUpdate(u._id, { $set: set }, { new: true, runValidators: true });
    await AuditLog.create({ restaurantId: u.restaurantId, userId: req.user._id, action: 'restaurant.user.update', meta: { userId: u._id, fields: Object.keys(set) } });
    res.json({ id: updated._id, email: updated.email, role: updated.role });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'Email is already in use' });
    res.status(400).json({ error: e.message });
  }
});

router.delete('/users/:id', async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) return res.status(404).end();
  // Deleting others only, so there is always at least one Super Admin left.
  if (String(u._id) === String(req.user._id)) return res.status(400).json({ error: 'You cannot delete your own account' });
  await User.deleteOne({ _id: u._id });
  await AuditLog.create({ restaurantId: u.restaurantId, userId: req.user._id, action: 'restaurant.user.delete', meta: { userId: u._id, email: u.email } });
  res.status(204).end();
});

// Only the Super Admin can switch channels or suspend accounts.
router.patch('/restaurants/:id', async (req, res) => {
  const { channels, status, mode, name, slug, plan, services } = req.body || {};
  const set = {};
  // Choosing a plan sets its services; switching one by hand renames the plan to match.
  if (PLANS[plan]) { set.plan = plan; for (const s of SERVICES) set[`services.${s}`] = PLANS[plan][s]; }
  else if (SERVICES.some((s) => typeof services?.[s] === 'boolean')) {
    const current = await Restaurant.findById(req.params.id).catch(() => null);
    if (!current) return res.status(404).json({ error: 'Not found' });
    const next = Object.fromEntries(SERVICES.map((s) => [s, typeof services[s] === 'boolean' ? services[s] : has(current, s)]));
    for (const s of SERVICES) set[`services.${s}`] = next[s];
    set.plan = planFor(next);
  }
  for (const ch of ['email', 'whatsapp', 'sms', 'push']) if (typeof channels?.[ch]?.enabled === 'boolean') set[`channels.${ch}.enabled`] = channels[ch].enabled;
  if (['active', 'suspended'].includes(status)) set.status = status;
  if (['builtin_pos', 'external_pos', 'automation_only'].includes(mode)) set.mode = mode;
  if (typeof name === 'string' && name.trim()) set.name = name.trim();
  if (typeof slug === 'string' && slugify(slug)) set.slug = slugify(slug);
  if (!Object.keys(set).length) return res.status(400).json({ error: 'Nothing to update' });
  try {
    const r = await Restaurant.findByIdAndUpdate(req.params.id, { $set: set }, { new: true, runValidators: true }).catch(() => null);
    if (!r) return res.status(404).json({ error: 'Not found' });
    await AuditLog.create({ restaurantId: r._id, userId: req.user._id, action: 'restaurant.update', meta: set });
    res.json(r);
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'That address is already in use' });
    res.status(400).json({ error: e.message });
  }
});

router.delete('/restaurants/:id', async (req, res) => {
  const r = await Restaurant.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Not found' });
  r.status = 'suspended';
  await r.save();
  await AuditLog.create({ restaurantId: r._id, userId: req.user._id, action: 'restaurant.suspend', meta: { reason: req.body?.reason || 'Admin action' } });
  res.json({ ...r.toObject(), message: 'Restaurant suspended; data was preserved' });
});

// Removes a business and everything it owns, for good. The name must be typed to confirm.
router.post('/restaurants/:id/delete', async (req, res) => {
  const r = await Restaurant.findById(req.params.id).catch(() => null);
  if (!r) return res.status(404).json({ error: 'Not found' });
  if (String(req.body?.confirmName || '').trim().toLowerCase() !== r.name.trim().toLowerCase()) {
    return res.status(400).json({ error: 'The name does not match. Nothing was deleted.' });
  }
  // Every collection that belongs to a business carries its id.
  for (const Model of Object.values(mongoose.models)) {
    if (Model.schema.path('restaurantId')) await runAsSystem(() => Model.deleteMany({ restaurantId: r._id }));
  }
  await PassRegistration.deleteMany({ serial: new RegExp(`^${r._id}\\.`) });
  await Restaurant.deleteOne({ _id: r._id });
  await AuditLog.create({ userId: req.user._id, action: 'restaurant.delete', meta: { name: r.name } });
  res.status(204).end();
});

router.post('/restaurants/:id/reactivate', async (req, res) => {
  const r = await Restaurant.findByIdAndUpdate(req.params.id, { $set: { status: 'active' } }, { new: true });
  if (!r) return res.status(404).json({ error: 'Not found' });
  await AuditLog.create({ restaurantId: r._id, userId: req.user._id, action: 'restaurant.reactivate', meta: {} });
  res.json(r);
});

router.get('/audit', async (_req, res) => res.json(await AuditLog.find().sort({ createdAt: -1 }).limit(200)));
router.get('/dashboard/revenue', async (_req, res) => {
  const since = new Date(Date.now() - 30 * 86400000);
  const [restaurants, revenue] = await Promise.all([
    runAsSystem(() => Restaurant.find().sort({ name: 1 })),
    runAsSystem(() => Order.aggregate([
      { $match: { placedAt: { $gte: since }, status: { $ne: 'cancelled' } } },
      { $group: { _id: '$restaurantId', revenue: { $sum: '$total' }, orders: { $sum: 1 } } },
    ])),
  ]);
  const sales = new Map(revenue.map((x) => [String(x._id), x]));
  const rows = restaurants.map((r) => {
    const row = sales.get(String(r._id));
    return { id: r._id, name: r.name, slug: r.slug, status: r.status, revenue: row?.revenue || 0, orders: row?.orders || 0 };
  });
  res.json({ totalRevenue: rows.reduce((sum, r) => sum + r.revenue, 0), restaurants: rows });
});

router.get('/admins', async (_req, res) => {
  res.json(await User.find({ role: 'superadmin' }).select('email createdAt').sort({ createdAt: -1 }));
});

router.post('/admins', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || password.length < 10) {
      return res.status(400).json({ error: 'Email and password (10+ characters) are required' });
    }
    if (await User.exists({ email })) {
      return res.status(409).json({ error: 'Email is already in use' });
    }
    const admin = await User.create({
      email,
      role: 'superadmin',
      passwordHash: await bcrypt.hash(password, 12),
    });
    await AuditLog.create({
      userId: req.user._id,
      action: 'admin.create',
      meta: { email: admin.email, createdBy: req.user.email },
    });
    res.status(201).json({ id: admin._id, email: admin.email, role: admin.role });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'Email is already in use' });
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
