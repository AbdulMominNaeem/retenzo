const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { has } = require('../services/plans');
const Restaurant = require('../models/Restaurant');
const { runWithTenant } = require('../plugins/tenantScope');

const sign = (user) =>
  jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, { expiresIn: '12h' });

async function requireAuth(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const { sub, iat } = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(sub);
    // Tokens issued before the last password change no longer count.
    const stale = req.user?.passwordChangedAt && iat < Math.floor(req.user.passwordChangedAt / 1000);
    if (!req.user || stale) return res.status(401).json({ error: 'Unauthorized' });
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized' });
  }
}

// Binds the request to the user's restaurant. Everything downstream is auto-scoped.
async function requireTenant(req, res, next) {
  try {
    if (!req.user.restaurantId) return res.status(403).json({ error: 'No restaurant context' });
    const r = await Restaurant.findById(req.user.restaurantId);
    if (!r || r.status !== 'active') return res.status(403).json({ error: 'Account suspended' });
    req.restaurant = r;
    runWithTenant(r._id, next);
  } catch (e) { next(e); }
}

const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Forbidden' });

const requireMode = (...modes) => (req, res, next) =>
  modes.includes(req.restaurant.mode) ? next() : res.status(409).json({ error: `Not available in ${req.restaurant.mode} mode` });

const requireService = (service) => (req, res, next) =>
  has(req.restaurant, service) ? next() : res.status(403).json({ error: 'This service is not part of your plan' });

module.exports = { sign, requireAuth, requireTenant, requireRole, requireMode, requireService };
