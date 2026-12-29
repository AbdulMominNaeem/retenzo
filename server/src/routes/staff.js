const router = require('express').Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { requireRole } = require('../middleware/auth');

router.use(requireRole('owner'));

router.get('/', async (req, res) => res.json(await User.find({ restaurantId: req.user.restaurantId }).select('email role name createdAt')));

router.post('/', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password || password.length < 8) return res.status(400).json({ error: 'email and password (8+ chars) required' });
  if (await User.exists({ email: email.toLowerCase() })) return res.status(409).json({ error: 'Email in use' });
  const u = await User.create({ email, role: 'staff', restaurantId: req.user.restaurantId, passwordHash: await bcrypt.hash(password, 12) });
  res.status(201).json({ id: u._id, email: u.email, role: u.role });
});

// For a staff member who forgot their password. Also signs them out everywhere.
router.post('/:id/password', async (req, res) => {
  const password = String(req.body?.password || '');
  if (password.length < 8) return res.status(400).json({ error: 'The password needs 8 characters or more' });
  const r = await User.updateOne({ _id: req.params.id, restaurantId: req.user.restaurantId, role: 'staff' },
    { $set: { passwordHash: await bcrypt.hash(password, 12), passwordChangedAt: new Date() } }).catch(() => ({ matchedCount: 0 }));
  res.status(r.matchedCount ? 204 : 404).end();
});

router.delete('/:id', async (req, res) => {
  const r = await User.deleteOne({ _id: req.params.id, restaurantId: req.user.restaurantId, role: 'staff' }).catch(() => ({ deletedCount: 0 }));
  res.status(r.deletedCount ? 204 : 404).end();
});

module.exports = router;
