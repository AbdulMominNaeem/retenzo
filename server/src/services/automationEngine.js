const { has } = require('./plans');
const jwt = require('jsonwebtoken');
const Automation = require('../models/Automation');
const MessageLog = require('../models/MessageLog');
const Customer = require('../models/Customer');
const Restaurant = require('../models/Restaurant');
const channels = require('../channels');
const PushSubscription = require('../models/PushSubscription');
const { birthdayRewards } = require('./loyalty');
const { runWithTenant, runAsSystem } = require('../plugins/tenantScope');

// dedupeKey makes scheduling idempotent: the same trigger can never queue the same message twice.
async function schedule(auto, cust, key) {
  try {
    await MessageLog.create({
      customerId: cust._id, automationId: auto._id, channel: auto.channel, status: 'pending',
      runAt: new Date(Date.now() + auto.delayMinutes * 60000),
      dedupeKey: `${auto._id}:${cust._id}:${key}`,
    });
  } catch (e) { if (e.code !== 11000) throw e; }
}

const eligible = (auto, c) => c.consent?.[auto.channel] && !c.unsubscribedAt;

// Event-driven triggers (tenant context required)
async function onOrderCreated(cust, isFirst) {
  const autos = await Automation.find({ active: true, 'trigger.type': { $in: ['first_visit', 'spend_threshold'] } });
  for (const a of autos) {
    if (!eligible(a, cust)) continue;
    if (a.trigger.type === 'first_visit' && isFirst) await schedule(a, cust, 'first');
    if (a.trigger.type === 'spend_threshold' && cust.stats.totalSpend >= (a.trigger.amount || 0)) await schedule(a, cust, 'spend');
  }
}

// Time-based triggers (tenant context required)
async function sweepTenant() {
  const autos = await Automation.find({ active: true, 'trigger.type': { $in: ['inactive', 'birthday'] } });
  const now = new Date();
  for (const a of autos) {
    const base = { [`consent.${a.channel}`]: true, unsubscribedAt: null };
    if (a.trigger.type === 'inactive') {
      const cutoff = new Date(now - (a.trigger.days || 30) * 86400000);
      const custs = await Customer.find({ ...base, 'stats.lastVisitAt': { $lte: cutoff } }).limit(1000);
      for (const c of custs) await schedule(a, c, `inactive:${c.stats.lastVisitAt.toISOString().slice(0, 10)}`);
    } else {
      const m = now.getUTCMonth() + 1, d = now.getUTCDate();
      const custs = await Customer.find({
        ...base, birthday: { $ne: null },
        $expr: { $and: [{ $eq: [{ $month: '$birthday' }, m] }, { $eq: [{ $dayOfMonth: '$birthday' }, d] }] },
      }).limit(1000);
      for (const c of custs) await schedule(a, c, `bday:${now.getUTCFullYear()}`);
    }
  }
}

async function sweepAll() {
  const restaurants = await Restaurant.find({ status: 'active' });
  for (const r of restaurants) await runWithTenant(r._id, async () => { if (has(r, 'automations')) await sweepTenant(); if (has(r, 'loyalty')) await birthdayRewards(r); }).catch((e) => console.error('sweep', r._id, e.message));
}

const render = (s, vars) => String(s || '').replace(/{{\s*(\w+)\s*}}/g, (_, k) => vars[k] ?? '');

// force: an owner tapped send, so the gap between messages does not apply. Consent still does.
async function deliver(log, { force = false } = {}) {
  const [cust, auto, rest] = await Promise.all([
    Customer.findById(log.customerId), Automation.findById(log.automationId), Restaurant.findById(log.restaurantId),
  ]);
  const finish = async (status, error) => {
    log.status = status; log.error = error;
    if (status === 'sent') log.sentAt = new Date();
    await log.save();
  };
  if (!cust || !auto || !auto.active) return finish('skipped', 'not_found_or_inactive');
  if (rest.status !== 'active') return finish('skipped', 'restaurant_suspended');
  // Reward notices belong to the stamp card; everything else is an automation.
  if (!has(rest, /^reward:/.test(log.dedupeKey || '') ? 'loyalty' : 'automations')) return finish('skipped', 'service_off');
  if (!rest.channels?.[log.channel]?.enabled) return finish('skipped', 'channel_disabled');
  if (cust.unsubscribedAt) return finish('skipped', 'unsubscribed');
  if (!cust.consent?.[log.channel]) return finish('skipped', 'no_consent');
  const to = log.channel === 'push'
    ? (await PushSubscription.exists({ customerId: cust._id }) ? cust._id : null)
    : log.channel === 'email' ? cust.email : cust.phone;
  if (!to) return finish('skipped', 'no_destination');
  const since = new Date(Date.now() - auto.capHours * 3600000);
  if (!force && await MessageLog.exists({ customerId: cust._id, status: 'sent', sentAt: { $gte: since }, dedupeKey: { $not: /^reward:/ } })) return finish('skipped', 'frequency_cap');

  const vars = {
    name: cust.name || 'there', restaurant: rest.name, visits: cust.stats.visits, spend: cust.stats.totalSpend.toFixed(2),
    reward: rest.loyalty?.reward, stamps: cust.card?.stamps || 0,
    stamps_left: (rest.loyalty?.stampsRequired || 8) - (cust.card?.stamps || 0),
  };
  const token = jwt.sign({ cid: String(cust._id), rid: String(rest._id), p: 'unsub' }, process.env.JWT_SECRET);
  try {
    await channels.send(log.channel, {
      to, fromName: rest.name,
      subject: render(auto.template.subject, vars), text: render(auto.template.body, vars),
      unsubscribeUrl: `${process.env.BASE_URL || 'http://localhost:4000'}/u/${token}`,
      url: cust.card?.token ? `/card/${rest.slug}/${cust.card.token}` : '/',
    });
    await finish('sent');
  } catch (e) { await finish('failed', String(e.message).slice(0, 300)); }
}

// Sends one message from the Logs page. A waiting one goes now; a finished one is copied, so the history stays.
async function sendNow(id) {
  let log = await MessageLog.findOneAndUpdate({ _id: id, status: 'pending', automationId: { $ne: null } }, { status: 'sending' }, { new: true });
  if (!log) {
    const old = await MessageLog.findOne({ _id: id, status: { $in: ['sent', 'failed', 'skipped'] }, automationId: { $ne: null } });
    if (!old) return null;
    log = await MessageLog.create({
      customerId: old.customerId, automationId: old.automationId, channel: old.channel, status: 'sending', runAt: new Date(),
      dedupeKey: `${old.automationId}:${old.customerId}:again:${Date.now()}`,
    });
  }
  await deliver(log, { force: true });
  return log;
}

// Mongo-backed queue: atomically claims due messages so multiple workers never double-send.
async function processDue() {
  const now = new Date();
  await runAsSystem(() => MessageLog.updateMany(
    { status: 'sending', updatedAt: { $lt: new Date(now - 10 * 60000) } }, { status: 'pending' })); // crash recovery
  for (let i = 0; i < 100; i++) {
    const log = await runAsSystem(() => MessageLog.findOneAndUpdate(
      { status: 'pending', runAt: { $lte: now } }, { status: 'sending' }, { sort: { runAt: 1 }, new: true }));
    if (!log) break;
    await runWithTenant(log.restaurantId, () => deliver(log)).catch((e) => console.error('deliver', e.message));
  }
}

function startWorker() {
  setInterval(() => processDue().catch((e) => console.error(e)), 30 * 1000);
  setInterval(() => sweepAll().catch((e) => console.error(e)), 6 * 3600 * 1000);
  sweepAll().catch((e) => console.error(e));
}

async function runAutomationNow(auto) {
  const now = new Date();
  const channel = auto.channel;
  const base = { [`consent.${channel}`]: true, unsubscribedAt: null };
  let customers = [];

  if (auto.trigger.type === 'first_visit') {
    customers = await Customer.find({ ...base, 'stats.visits': { $gte: 1 } }).limit(1000);
  } else if (auto.trigger.type === 'spend_threshold') {
    customers = await Customer.find({ ...base, 'stats.totalSpend': { $gte: auto.trigger.amount || 0 } }).limit(1000);
  } else if (auto.trigger.type === 'inactive') {
    const cutoff = new Date(now.getTime() - (auto.trigger.days || 30) * 86400000);
    customers = await Customer.find({ ...base, 'stats.lastVisitAt': { $lte: cutoff } }).limit(1000);
  } else if (auto.trigger.type === 'birthday') {
    const month = now.getUTCMonth() + 1;
    const day = now.getUTCDate();
    customers = await Customer.find({
      ...base,
      birthday: { $ne: null },
      $expr: { $and: [{ $eq: [{ $month: '$birthday' }, month] }, { $eq: [{ $dayOfMonth: '$birthday' }, day] }] },
    }).limit(1000);
  }

  let scheduled = 0;
  for (const customer of customers) {
    const key = `manual:${now.toISOString().slice(0, 10)}:${now.toISOString().slice(11, 16)}`;
    const before = await MessageLog.countDocuments({ automationId: auto._id, customerId: customer._id });
    await schedule(auto, customer, key);
    const after = await MessageLog.countDocuments({ automationId: auto._id, customerId: customer._id });
    if (after > before) scheduled++;
  }
  await processDue();
  return { scheduled, eligible: customers.length };
}

module.exports = { onOrderCreated, sweepTenant, sweepAll, processDue, runAutomationNow, sendNow, startWorker };
