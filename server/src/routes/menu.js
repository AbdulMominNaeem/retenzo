const router = require('express').Router();
const MenuItem = require('../models/MenuItem');
const { requireRole } = require('../middleware/auth');

router.get('/', async (req, res) => {
  const filter = { active: true };
  if (req.query.category) filter.category = String(req.query.category);
  if (req.query.available === 'true') filter.available = true;
  if (req.query.q) {
    const q = String(req.query.q).trim();
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const r = new RegExp(escaped, 'i');
    filter.$or = [{ name: r }, { description: r }, { sku: r }, { barcode: r }, { category: r }];
  }
  res.json(await MenuItem.find(filter).sort({ category: 1, sortOrder: 1, name: 1 }));
});

router.get('/categories', async (_req, res) => {
  res.json(await MenuItem.distinct('category', { active: true }));
});

router.get('/lookup', async (req, res) => {
  const code = String(req.query.barcode || req.query.sku || '').trim();
  if (!code) return res.status(400).json({ error: 'barcode or sku required' });
  const item = await MenuItem.findOne({ active: true, available: true, $or: [{ barcode: code }, { sku: code }] });
  item ? res.json(item) : res.status(404).json({ error: 'Menu item not found' });
});

router.post('/', requireRole('owner'), async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.name || !(Number(b.price) >= 0)) return res.status(400).json({ error: 'name and price required' });
    res.status(201).json(await MenuItem.create({
      name: b.name, description: b.description, price: Number(b.price), category: b.category,
      sku: b.sku, barcode: b.barcode, imageUrl: b.imageUrl, taxRate: b.taxRate,
      trackStock: b.trackStock, stock: b.stock, lowStockAlert: b.lowStockAlert,
      modifiers: b.modifiers, available: b.available, sortOrder: b.sortOrder,
    }));
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'SKU or barcode already exists' });
    res.status(400).json({ error: e.message });
  }
});

router.patch('/:id', requireRole('owner'), async (req, res) => {
  try {
    const allowed = ['name', 'description', 'price', 'category', 'sku', 'barcode', 'imageUrl', 'taxRate', 'trackStock', 'stock', 'lowStockAlert', 'modifiers', 'available', 'sortOrder', 'active'];
    const update = {};
    allowed.forEach((key) => { if (req.body?.[key] !== undefined) update[key] = req.body[key]; });
    if (update.price !== undefined) update.price = Number(update.price);
    const m = await MenuItem.findOneAndUpdate({ _id: req.params.id }, update, { new: true, runValidators: true }).catch(() => null);
    m ? res.json(m) : res.status(404).json({ error: 'Not found' });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'SKU or barcode already exists' });
    res.status(400).json({ error: e.message });
  }
});

router.delete('/:id', requireRole('owner'), async (req, res) => {
  const r = await MenuItem.updateOne({ _id: req.params.id }, { active: false, available: false }).catch(() => ({ matchedCount: 0 }));
  res.status(r.matchedCount ? 204 : 404).end();
});

module.exports = router;
