const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { requireAuth, requireTenant, requireRole, requireMode, requireService } = require('./middleware/auth');
const { runWithTenant } = require('./plugins/tenantScope');
const Customer = require('./models/Customer');
const path = require('node:path');
const mongoose = require('mongoose');

const { normalise } = require('./baseUrl');
if (process.env.BASE_URL) process.env.BASE_URL = normalise(process.env.BASE_URL);

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.use(express.text({ type: 'text/csv', limit: '5mb' }));

app.get('/health', (_req, res) => res.json({ ok: true }));

// Serverless hosts (Vercel) load this app without server.js, so connect on the first request.
let connecting;
app.use(['/api', '/u'], async (_req, res, next) => {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (mongoose.connection.readyState === 1 || !uri) return next();
  try {
    connecting ||= mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
    await connecting;
    next();
  } catch (e) {
    connecting = undefined;
    console.error('Database connection failed:', e.message);
    res.status(503).json({ error: 'The database is not reachable' });
  }
});

app.use('/api', rateLimit({ windowMs: 60_000, limit: 300 }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60_000, limit: 50 }), require('./routes/auth'));

// Public unsubscribe link (signed token, works for all channels)
app.get('/u/:token', async (req, res) => {
  try {
    const { cid, rid, p } = jwt.verify(req.params.token, process.env.JWT_SECRET);
    if (p !== 'unsub') throw new Error('bad token');
    await runWithTenant(rid, () => Customer.updateOne({ _id: cid }, { unsubscribedAt: new Date() }));
    res.send('<h3>You have been unsubscribed.</h3>');
  } catch { res.status(400).send('Invalid or expired link.'); }
});

// External POS / automation-only ingest (API-key auth, tenant bound inside)
app.use('/api/ingest', require('./routes/ingest'));

// Safepay sends the payer's browser here. Nothing is trusted from it: the billing page asks Safepay.
const backTo = (path) => (_req, res) => res.redirect(303, `${(process.env.BASE_URL || '').replace(/\/$/, '')}${path}`);
app.all('/api/pay/return', backTo('/dashboard/billing'));
app.all('/api/pay/return/signup', backTo('/register?paid=1'));
app.use('/api/signup-pay', require('./routes/paidSignup'));

// Customer-facing digital card (no login) and Apple Wallet callbacks
app.use('/api/public', require('./routes/public'));
app.use('/api/wallet/apple', require('./routes/appleWallet'));

// Called by the host's daily scheduler
app.use('/api/cron', require('./routes/cron'));

// Super Admin (no tenant)
app.use('/api/admin', requireAuth, requireRole('superadmin'), require('./routes/admin'));

// Own account, for every signed-in role
app.use('/api/profile', requireAuth, require('./routes/profile'));

// Tenant routes: auth + tenant binding, then roles
const tenant = [requireAuth, requireTenant];
app.use('/api/customers', ...tenant, require('./routes/customers'));
app.use('/api/menu', ...tenant, require('./routes/menu'));
app.use('/api/pos', ...tenant, requireMode('builtin_pos'), require('./routes/pos'));
app.use('/api/automations', ...tenant, requireService('automations'), require('./routes/automations'));
app.use('/api/dashboard', requireAuth, require('./routes/dashboard'));
app.use('/api/integrations', ...tenant, requireService('integrations'), require('./routes/integrations'));
app.use('/api/staff', ...tenant, require('./routes/staff'));
app.use('/api/billing', ...tenant, require('./routes/billing'));
app.use('/api/devices', ...tenant, require('./routes/devices'));
app.use('/api/deals', ...tenant, requireService('deals'), require('./routes/deals'));
app.use('/api/orders', ...tenant, require('./routes/orders'));
app.use('/api/loyalty', ...tenant, requireService('loyalty'), require('./routes/loyalty'));

// Serve the React landing page and authenticated SPA build.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
app.use(express.static(clientDist));
app.use((_req, res, next) => {
  if (_req.method !== 'GET' || _req.path.startsWith('/api/') || _req.path.startsWith('/u/')) return next();
  res.sendFile(path.join(clientDist, 'index.html'), (error) => {
    if (error) next(error);
  });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

module.exports = app;
