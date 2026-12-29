const router = require('express').Router();
const MenuItem = require('../models/MenuItem');
const Order = require('../models/Order');
const Customer = require('../models/Customer');
const { ingestOrder } = require('../services/ingest');
const loyalty = require('../services/loyalty');
const { syncPoints } = require('../services/points');
const { loyaltyOn } = require('../services/plans');

// What the till shows once an order is placed: this customer's card, or the QR to get one.
async function cardFor(restaurant, customerId) {
  if (!loyaltyOn(restaurant) || !restaurant.loyalty?.enabled) return null;
  if (!customerId) return { joinPath: `/join/${restaurant.slug}` };
  const c = await loyalty.issueCard(customerId);
  if (!c?.card?.token) return null;
  return {
    path: `/card/${restaurant.slug}/${c.card.token}`,
    stamps: c.card.stamps || 0, required: restaurant.loyalty.stampsRequired, rewards: c.card.rewards || 0,
  };
}

router.get('/customers/lookup', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json([]);
  const digits = q.replace(/[^\d+]/g, '');
  const or = [{ email: q.toLowerCase() }];
  if (digits.length >= 5) or.push({ phone: digits });
  res.json(await Customer.find({ $or: or }).limit(5));
});

router.get('/barcode/:code', async (req, res) => {
  const code = String(req.params.code || '').trim();
  const item = await MenuItem.findOne({ active: true, available: true, $or: [{ barcode: code }, { sku: code }] });
  item ? res.json(item) : res.status(404).json({ error: 'Menu item not found' });
});

router.get('/menu/barcode/:code', async (req, res) => {
  const code = String(req.params.code || '').trim();
  const item = await MenuItem.findOne({ active: true, available: true, $or: [{ barcode: code }, { sku: code }] });
  item ? res.json(item) : res.status(404).json({ error: 'Menu item not found' });
});

router.get('/items/lookup', async (req, res) => {
  const code = String(req.query.barcode || req.query.sku || req.query.q || '').trim();
  if (!code) return res.status(400).json({ error: 'barcode or sku required' });
  const item = await MenuItem.findOne({ active: true, available: true, $or: [{ barcode: code }, { sku: code }] });
  item ? res.json(item) : res.status(404).json({ error: 'Menu item not found' });
});

router.get('/orders', async (req, res) => {
  const filter = req.query.status ? { status: req.query.status } : {};
  res.json(await Order.find({ source: 'builtin_pos', ...filter }).sort({ placedAt: -1 }).limit(50));
});

// Prices come from the server-side menu, never from the client.
router.post('/orders', async (req, res) => {
  const { items, customer, paymentMethod, discount, redeemPoints = 0 } = req.body || {};
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'items required' });

  const selectors = items.map((i) => i.menuItemId || i.barcode || i.sku).filter(Boolean);
  const menu = await MenuItem.find({
    active: true, available: true,
    $or: [
      { _id: { $in: selectors.filter((s) => String(s).match(/^[a-f\d]{24}$/i)) } },
      { barcode: { $in: selectors } },
      { sku: { $in: selectors } },
    ],
  });
  const byId = new Map(menu.map((m) => [String(m._id), m]));
  const byCode = new Map(menu.flatMap((m) => [m.barcode, m.sku].filter(Boolean).map((code) => [String(code), m])));

  const lines = [];
  let subtotal = 0;
  for (const i of items) {
    const selector = i.menuItemId || i.barcode || i.sku;
    const m = byId.get(String(selector)) || byCode.get(String(selector));
    const qty = Math.floor(Number(i.qty));
    if (!m || !(qty > 0)) return res.status(400).json({ error: `Invalid or unavailable item: ${selector || 'unknown'}` });

    if (m.trackStock && m.stock < qty) return res.status(409).json({ error: `Insufficient stock for ${m.name}` });

    const requestedModifiers = Array.isArray(i.modifiers) ? i.modifiers : [];
    const modifiers = requestedModifiers.map((value) => {
      const name = typeof value === 'string' ? value : value?.name;
      const found = (m.modifiers || []).find((mod) => mod.name === name);
      return found ? { name: found.name, price: found.price || 0 } : null;
    }).filter(Boolean);

    const modifierTotal = modifiers.reduce((sum, mod) => sum + Number(mod.price || 0), 0);
    const unitPrice = m.price + modifierTotal;
    subtotal += unitPrice * qty;
    lines.push({ menuItemId: m._id, name: m.name, qty, price: unitPrice, taxRate: m.taxRate || 0, modifiers });
  }

  let discountAmount = 0;
  if (typeof discount === 'number') discountAmount = discount;
  else if (discount && typeof discount === 'object') {
    const value = Number(discount.value) || 0;
    discountAmount = discount.type === 'percent' ? subtotal * value / 100 : value;
  }
  discountAmount = Math.max(0, Math.min(subtotal, discountAmount));

  let loyaltyRedeemed = 0;
  if (Number(redeemPoints) > 0) {
    const loyaltyCustomer = customer?.email
      ? await Customer.findOne({ email: String(customer.email).trim().toLowerCase() })
      : customer?.phone ? await Customer.findOne({ phone: String(customer.phone).trim() }) : null;
    if (!loyaltyCustomer) return res.status(400).json({ error: 'A registered customer is required to redeem loyalty points' });
    const requested = Math.floor(Number(redeemPoints));
    const balance = (await syncPoints([loyaltyCustomer._id])).get(String(loyaltyCustomer._id))?.points || 0;
    loyaltyRedeemed = Math.max(0, Math.min(requested, balance, subtotal - discountAmount));
  }
  discountAmount = Math.min(subtotal, discountAmount + loyaltyRedeemed);

  const taxableSubtotal = subtotal - discountAmount;
  const tax = lines.reduce((sum, line) => {
    const lineSubtotal = line.price * line.qty;
    const lineShare = subtotal ? lineSubtotal / subtotal : 0;
    return sum + (taxableSubtotal * lineShare) * (line.taxRate || 0) / 100;
  }, 0);
  const total = Math.max(0, taxableSubtotal + tax);

  const code = Date.now().toString(36).slice(-5).toUpperCase();
  const { order } = await ingestOrder({
    items: lines, customer, subtotal, discount: discountAmount, tax,
  }, 'builtin_pos', { status: 'open', paymentMethod: paymentMethod || 'cash', code, total, loyaltyEarned: 5, loyaltyRedeemed });

  for (const line of lines) {
    const m = await MenuItem.findById(line.menuItemId);
    if (m?.trackStock) await MenuItem.updateOne({ _id: m._id }, { $inc: { stock: -line.qty } });
  }
  // The order is already saved, so a card problem must not make the till think it failed.
  const card = await cardFor(req.restaurant, order.customerId).catch((e) => { console.error('order card', e.message); return null; });
  res.status(201).json({ ...order.toJSON(), card });
});

const FLOW = { open: ['preparing', 'cancelled'], preparing: ['ready', 'cancelled'], ready: ['completed', 'cancelled'] };

router.patch('/orders/:id/status', async (req, res) => {
  const { status } = req.body || {};
  const o = await Order.findById(req.params.id).catch(() => null);
  if (!o) return res.status(404).json({ error: 'Not found' });
  if (!(FLOW[o.status] || []).includes(status)) return res.status(409).json({ error: `Cannot go from ${o.status} to ${status}` });
  o.status = status;
  await o.save();
  if (status === 'cancelled') {
    if (o.stamped && o.customerId) await loyalty.reverseStamp(req.restaurant, o.customerId, req.user._id);
    for (const line of o.items) {
      const m = await MenuItem.findById(line.menuItemId);
      if (m?.trackStock) await MenuItem.updateOne({ _id: m._id }, { $inc: { stock: line.qty || 1 } });
    }
    if (o.customerId) await Customer.updateOne({ _id: o.customerId }, { $inc: {
        'stats.visits': -1,
        'stats.totalSpend': -o.total,
      } });
    if (o.customerId) await syncPoints([o.customerId]);
  }
  res.json(o);
});

module.exports = router;
