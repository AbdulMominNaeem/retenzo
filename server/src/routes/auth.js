const router = require('express').Router();
const bcrypt = require('bcryptjs');
const Restaurant = require('../models/Restaurant');
const User = require('../models/User');
const { sign } = require('../middleware/auth');
const rateLimit = require('express-rate-limit');
const emailCode = require('../services/emailCode');

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const codeLimit = rateLimit({ windowMs: 15 * 60_000, limit: 10 });

router.post('/send-code', codeLimit, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
    if (!emailCode.required()) return res.json({ required: false });
    if (await User.exists({ email })) return res.status(409).json({ error: 'Email in use' });
    const result = await emailCode.send(email);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json({ required: true });
  } catch (e) { next(e); }
});

router.post('/register-restaurant', async (req, res) => {
  const { restaurantName, email, password, mode } = req.body || {};
  if (!restaurantName || !email || !password || password.length < 8) {
    return res.status(400).json({ error: 'Business name, email and password (8+ characters) required' });
  }
  if (await User.exists({ email: email.toLowerCase() })) return res.status(409).json({ error: 'Email in use' });
  const wrongCode = await emailCode.check(email.toLowerCase(), req.body.code);
  if (wrongCode) return res.status(400).json({ error: wrongCode });

  const base = slugify(restaurantName);
  const slug = (await Restaurant.exists({ slug: base })) ? `${base}-${Date.now().toString(36)}` : base;
  const restaurant = await Restaurant.create({ name: restaurantName, slug, mode });
  const user = await User.create({
    email, role: 'owner', restaurantId: restaurant._id,
    passwordHash: await bcrypt.hash(password, 12),
  });
  res.status(201).json({ token: sign(user), restaurant: { id: restaurant._id, name: restaurant.name, mode: restaurant.mode } });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  const user = await User.findOne({ email: String(email || '').toLowerCase() });
  if (!user || !(await bcrypt.compare(String(password || ''), user.passwordHash))) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  res.json({ token: sign(user) });
});


const { requireAuth } = require('../middleware/auth');
router.get('/me', requireAuth, async (req, res) => {
  const restaurant = req.user.restaurantId ? await Restaurant.findById(req.user.restaurantId).select('+logo') : null;
  res.json({
    user: { id: req.user._id, email: req.user.email, role: req.user.role, name: req.user.name },
    restaurant: restaurant && { id: restaurant._id, name: restaurant.name, logo: restaurant.logo || null, mode: restaurant.mode, channels: restaurant.channels, status: restaurant.status, plan: restaurant.plan, services: restaurant.services },
  });
});

module.exports = router;
