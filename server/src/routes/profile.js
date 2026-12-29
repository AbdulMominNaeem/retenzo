// The signed-in person's own account: details, email, password, and (owners) the restaurant name.
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const Restaurant = require('../models/Restaurant');
const emailCode = require('../services/emailCode');
const { sign, requireRole } = require('../middleware/auth');

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
// Routes that check the current password are limited, so it cannot be guessed from an open session.
const limit = rateLimit({ windowMs: 15 * 60_000, limit: 20 });
const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const view = (u) => ({ email: u.email, role: u.role, name: u.name || '', phone: u.phone || '' });
const passwordOk = (req) => bcrypt.compare(String(req.body?.current || ''), req.user.passwordHash);

router.get('/', (req, res) => res.json(view(req.user)));

router.patch('/', wrap(async (req, res) => {
  req.user.name = clean(req.body?.name, 80);
  req.user.phone = clean(req.body?.phone, 30);
  await req.user.save();
  res.json(view(req.user));
}));

// Changing the password signs out every other device; this one gets a fresh token.
router.post('/password', limit, wrap(async (req, res) => {
  const next = String(req.body?.password || '');
  const min = req.user.role === 'superadmin' ? 10 : 8;
  if (next.length < min) return res.status(400).json({ error: `The new password needs ${min} characters or more` });
  if (!await passwordOk(req)) return res.status(400).json({ error: 'Your current password is not right' });
  req.user.passwordHash = await bcrypt.hash(next, 12);
  req.user.passwordChangedAt = new Date();
  await req.user.save();
  res.json({ token: sign(req.user) });
}));

// A new email address is proven with a code sent to it, like sign-up.
async function newEmail(req, res) {
  const email = clean(req.body?.email, 200).toLowerCase();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address' }) && null;
  if (!await passwordOk(req)) return res.status(400).json({ error: 'Your current password is not right' }) && null;
  if (await User.exists({ email })) return res.status(409).json({ error: 'Email in use' }) && null;
  return email;
}

router.post('/email-code', limit, wrap(async (req, res) => {
  const email = await newEmail(req, res);
  if (!email) return;
  if (!emailCode.required()) return res.json({ required: false });
  const result = await emailCode.send(email);
  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json({ required: true });
}));

router.post('/email', limit, wrap(async (req, res) => {
  const email = await newEmail(req, res);
  if (!email) return;
  const wrong = await emailCode.check(email, req.body?.code);
  if (wrong) return res.status(400).json({ error: wrong });
  req.user.email = email;
  await req.user.save();
  res.json(view(req.user));
}));

// The name and logo staff and customers see. The web address stays, so printed posters keep working.
router.patch('/restaurant', requireRole('owner'), wrap(async (req, res) => {
  const { logo } = req.body || {};
  const update = {};
  if (req.body?.name !== undefined) {
    update.$set = { name: clean(req.body.name, 80) };
    if (!update.$set.name) return res.status(400).json({ error: 'Restaurant name is required' });
  }
  if (logo === null) update.$unset = { logo: 1 };
  else if (logo !== undefined) {
    if (typeof logo !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 500_000) {
      return res.status(400).json({ error: 'Logo must be a PNG under 350 KB' });
    }
    update.$set = { ...update.$set, logo };
  }
  await Restaurant.updateOne({ _id: req.user.restaurantId }, update);
  res.status(204).end();
}));

module.exports = router;
