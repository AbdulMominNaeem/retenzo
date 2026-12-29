const router = require('express').Router();
const Automation = require('../models/Automation');
const MessageLog = require('../models/MessageLog');
const { requireRole } = require('../middleware/auth');
const { runAutomationNow, sendNow } = require('../services/automationEngine');
const { withSources } = require('../services/logSource');

const pick = (b = {}) => ({ name: b.name, trigger: b.trigger, channel: b.channel, delayMinutes: b.delayMinutes, capHours: b.capHours, template: b.template, active: b.active });
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

const PRESETS = {
  welcome: { name: 'Welcome email', trigger: { type: 'first_visit' }, channel: 'email', delayMinutes: 0, capHours: 168, template: { subject: 'Welcome to {{restaurant}}', body: 'Hi {{name}}, thanks for visiting {{restaurant}}!' } },
  inactive: { name: 'We miss you', trigger: { type: 'inactive', days: 30 }, channel: 'email', delayMinutes: 60, capHours: 168, template: { subject: 'We miss you', body: 'Hi {{name}}, come back and visit {{restaurant}} soon.' } },
  birthday: { name: 'Birthday message', trigger: { type: 'birthday' }, channel: 'email', delayMinutes: 0, capHours: 168, template: { subject: 'Happy birthday!', body: 'Happy birthday {{name}}! Enjoy something special at {{restaurant}}.' } },
  vip: { name: 'VIP reward', trigger: { type: 'spend_threshold', amount: 500 }, channel: 'email', delayMinutes: 0, capHours: 168, template: { subject: 'You are a VIP', body: 'Hi {{name}}, thank you for spending with {{restaurant}}. You have unlocked a special reward.' } },
};

router.get('/presets', async (_req, res) => res.json(Object.entries(PRESETS).map(([id, preset]) => ({ id, ...preset }))));
router.get('/templates', async (_req, res) => res.json(Object.entries(PRESETS).map(([id, preset]) => ({ id, ...preset }))));

router.post('/quick-create', requireRole('owner'), async (req, res) => {
  try {
    const { preset, name, trigger, channel, delayMinutes, capHours, template, active } = req.body || {};
    const base = PRESETS[preset];
    if (!base) return res.status(400).json({ error: 'Unknown automation preset' });
    const body = clean({
      name: name || base.name,
      trigger: trigger || base.trigger,
      channel: channel || base.channel,
      delayMinutes: delayMinutes ?? base.delayMinutes,
      capHours: capHours ?? base.capHours,
      template: template || base.template,
      active: active ?? true,
    });
    res.status(201).json(await Automation.create(body));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.get('/', async (_req, res) => res.json(await Automation.find().sort({ createdAt: -1 })));

// What the Logs page can narrow by. Queued covers messages waiting and being sent right now.
const STATUSES = { sent: 'sent', failed: 'failed', skipped: 'skipped', queued: { $in: ['pending', 'sending'] }, pending: 'pending', sending: 'sending' };
const TYPES = {
  automation: { automationId: { $ne: null } },
  deal: { dedupeKey: /^deal-recommendation:/ },
  location: { dedupeKey: /^nearby:/ },
  followup: { dedupeKey: /^manual-followup:/ },
  reward: { dedupeKey: /^reward:/ },
};
const own = (map, key) => (Object.hasOwn(map, key) ? map[key] : undefined);

router.get('/logs', async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const status = own(STATUSES, req.query.status);
  const logs = await MessageLog.find({ ...own(TYPES, req.query.type), ...(status && { status }) })
    .sort({ createdAt: -1 }).limit(limit).populate('customerId', 'name email phone').lean();
  res.json(await withSources(logs));
});

router.get('/logs/counts', async (req, res) => {
  const type = own(TYPES, req.query.type) || {};
  const names = ['sent', 'queued', 'failed', 'skipped'];
  const totals = await Promise.all([MessageLog.countDocuments(type), ...names.map((n) => MessageLog.countDocuments({ ...type, status: STATUSES[n] }))]);
  res.json(Object.fromEntries(['all', ...names].map((n, i) => [n, totals[i]])));
});

router.post('/logs/send-queued', requireRole('owner'), async (_req, res) => {
  const waiting = await MessageLog.find({ status: 'pending', automationId: { $ne: null } }).sort({ runAt: 1 }).limit(50).select('_id');
  const done = { sent: 0, failed: 0, skipped: 0 };
  for (const { _id } of waiting) {
    const log = await sendNow(_id);
    if (log) done[log.status]++;
  }
  res.json(done);
});

router.post('/logs/:id/send', requireRole('owner'), async (req, res) => {
  const log = await sendNow(req.params.id).catch((e) => { if (e.name === 'CastError') return null; throw e; });
  log ? res.json({ status: log.status, error: log.error }) : res.status(404).json({ error: 'This message cannot be sent from here' });
});

router.patch('/:id/active', requireRole('owner'), async (req, res) => {
  if (typeof req.body?.active !== 'boolean') return res.status(400).json({ error: 'active must be a boolean' });
  const a = await Automation.findOneAndUpdate({ _id: req.params.id }, { active: req.body.active }, { new: true, runValidators: true });
  a ? res.json(a) : res.status(404).json({ error: 'Not found' });
});

router.post('/', requireRole('owner'), async (req, res) => {
  try { res.status(201).json(await Automation.create(clean(pick(req.body)))); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

router.patch('/:id', requireRole('owner'), async (req, res) => {
  try {
    const a = await Automation.findOneAndUpdate({ _id: req.params.id }, clean(pick(req.body)), { new: true, runValidators: true });
    a ? res.json(a) : res.status(404).json({ error: 'Not found' });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.delete('/:id', requireRole('owner'), async (req, res) => {
  const r = await Automation.deleteOne({ _id: req.params.id }).catch(() => ({ deletedCount: 0 }));
  res.status(r.deletedCount ? 204 : 404).end();
});

router.post('/:id/run-now', requireRole('owner'), async (req, res) => {
  try {
    const automation = await Automation.findById(req.params.id);
    if (!automation) return res.status(404).json({ error: 'Automation not found' });
    if (!automation.active) return res.status(409).json({ error: 'Activate the automation before running it' });
    res.json(await runAutomationNow(automation));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
