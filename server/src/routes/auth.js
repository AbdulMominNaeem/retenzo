const router = require('express').Router();
const bcrypt = require('bcryptjs');
const Restaurant = require('../models/Restaurant');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { sign } = require('../middleware/auth');

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

router.post('/register-restaurant', async (req, res) => {
  const { restaurantName, email, password, mode } = req.body || {};
  if (!restaurantName || !email || !password || password.length < 8) {
    return res.status(400).json({ error: 'restaurantName, email and password (8+ chars) required' });
  }
  if (await User.exists({ email: email.toLowerCase() })) return res.status(409).json({ error: 'Email in use' });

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
  const restaurant = req.user.restaurantId ? await Restaurant.findById(req.user.restaurantId) : null;
  res.json({
    user: { id: req.user._id, email: req.user.email, role: req.user.role },
    restaurant: restaurant && { id: restaurant._id, name: restaurant.name, mode: restaurant.mode, channels: restaurant.channels, status: restaurant.status },
  });
});

router.post('/register-admin', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || password.length < 10) {
      return res.status(400).json({ error: 'email and password (10+ characters) required' });
    }
    if (await User.exists({ email })) return res.status(409).json({ error: 'Email in use' });

    const user = await User.create({
      email,
      role: 'superadmin',
      passwordHash: await bcrypt.hash(password, 12),
    });
    await AuditLog.create({ userId: user._id, action: 'admin.public_signup', meta: { email } });
    res.status(201).json({ token: sign(user) });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'Email in use' });
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
