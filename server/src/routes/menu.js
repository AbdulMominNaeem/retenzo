const router = require('express').Router();
const MenuItem = require('../models/MenuItem');
const Restaurant = require('../models/Restaurant');
const { addStarter, newBarcode } = require('../services/starterMenu');
const { requireRole } = require('../middleware/auth');

// Pictures: a built-in drawing, a small uploaded photo, or a web address.
const badImage = (url) => url && !/^(\/menu\/[a-z0-9-]+\.png|https?:\/\/\S+|data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+)$/.test(url)
  ? 'That picture cannot be used' : String(url || '').length > 150_000 ? 'That picture is too large' : null;

// A shop with an empty till gets the starter menu the first time it looks. Deleted items stay deleted.
async function seedOnce(restaurant) {
  if (restaurant.mode !== 'builtin_pos' || restaurant.menuSeeded) return;
  const first = await Restaurant.updateOne({ _id: restaurant._id, menuSeeded: { $ne: true } }, { $set: { menuSeeded: true } });
  if (first.modifiedCount && !await MenuItem.countDocuments({})) await addStarter();
}

router.get('/', async (req, res) => {
  await seedOnce(req.restaurant);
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

const categories = async (restaurantId) => {
  const [r, used] = await Promise.all([Restaurant.findById(restaurantId).select('menuCategories'), MenuItem.distinct('category', { active: true })]);
  return [...new Set([...r.menuCategories, ...used].filter(Boolean))].sort();
};

router.get('/categories', async (req, res) => res.json(await categories(req.restaurant._id)));

router.post('/categories', requireRole('owner'), async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 40);
  if (!name) return res.status(400).json({ error: 'Type a category name' });
  if ((await categories(req.restaurant._id)).some((c) => c.toLowerCase() === name.toLowerCase())) {
    return res.status(409).json({ error: 'That category already exists' });
  }
  await Restaurant.updateOne({ _id: req.restaurant._id }, { $addToSet: { menuCategories: name } });
  res.status(201).json(await categories(req.restaurant._id));
});

router.delete('/categories/:name', requireRole('owner'), async (req, res) => {
  const name = String(req.params.name);
  if (await MenuItem.exists({ category: name, active: true })) return res.status(409).json({ error: 'Move or remove its items first' });
  await Restaurant.updateOne({ _id: req.restaurant._id }, { $pull: { menuCategories: name } });
  res.json(await categories(req.restaurant._id));
});

router.post('/starter', requireRole('owner'), async (_req, res) => res.status(201).json({ added: await addStarter() }));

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
    if (badImage(b.imageUrl)) return res.status(400).json({ error: badImage(b.imageUrl) });
    // Every item gets a code: it can be scanned, and blank codes would clash with each other.
    const barcode = String(b.barcode || '').trim() || newBarcode();
    res.status(201).json(await MenuItem.create({
      name: b.name, description: b.description, price: Number(b.price), category: b.category || undefined,
      sku: String(b.sku || '').trim() || barcode, barcode, imageUrl: b.imageUrl, taxRate: b.taxRate,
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
    if (badImage(update.imageUrl)) return res.status(400).json({ error: badImage(update.imageUrl) });
    if (update.barcode === '') update.barcode = newBarcode();
    if (update.sku === '') delete update.sku;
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
