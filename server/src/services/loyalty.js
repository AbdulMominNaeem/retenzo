// Stamp card rules. Every function must run inside a tenant context.
const crypto = require('node:crypto');
const Customer = require('../models/Customer');
const StampEvent = require('../models/StampEvent');
const MessageLog = require('../models/MessageLog');
const PushSubscription = require('../models/PushSubscription');
const push = require('./push');
const wallet = require('./wallet');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
const shortCode = () => Array.from({ length: 6 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

// Gives a customer a card if they do not have one yet. Safe to call repeatedly.
async function issueCard(customerId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await Customer.updateOne(
        { _id: customerId, 'card.token': null },
        { $set: { 'card.token': crypto.randomBytes(24).toString('base64url'), 'card.code': shortCode() } });
      break;
    } catch (e) { if (e.code !== 11000) throw e; }
  }
  return Customer.findById(customerId);
}

// Atomic, so two scans at once cannot lose or double a stamp.
// Visit stamps ('scanner', 'order') obey the cooldown; bonus stamps do not. Returns null if refused.
async function addStamps(restaurant, customerId, { n = 1, via, userId, respectCooldown = false, countVisit = false, filter = {}, set = {} }) {
  const need = restaurant.loyalty.stampsRequired;
  const visit = via === 'scanner' || via === 'order';
  const now = new Date();
  const total = { $add: [{ $ifNull: ['$card.stamps', 0] }, n] };
  const query = { _id: customerId, ...filter };
  if (respectCooldown) {
    const cutoff = new Date(now - restaurant.loyalty.cooldownMinutes * 60000);
    query.$or = [{ 'card.lastStampAt': null }, { 'card.lastStampAt': { $lte: cutoff } }];
  }
  const $set = {
    'card.stamps': { $mod: [total, need] },
    'card.rewards': { $add: [{ $ifNull: ['$card.rewards', 0] }, { $floor: { $divide: [total, need] } }] },
    ...set,
  };
  if (visit) Object.assign($set, { 'card.lastStampAt': now, 'card.lastStampVia': via });
  if (countVisit) Object.assign($set, {
    'stats.visits': { $add: [{ $ifNull: ['$stats.visits', 0] }, 1] },
    'stats.lastVisitAt': now,
    'stats.firstVisitAt': { $ifNull: ['$stats.firstVisitAt', now] },
  });
  const updated = await Customer.findOneAndUpdate(query, [{ $set }], { new: true });
  if (!updated) return null;
  await StampEvent.create({ customerId, userId, type: via, count: n });
  wallet.sync(restaurant, updated);
  return updated;
}

async function reverseStamp(restaurant, customerId, userId) {
  const need = restaurant.loyalty.stampsRequired;
  const stamps = { $ifNull: ['$card.stamps', 0] };
  const rewards = { $ifNull: ['$card.rewards', 0] };
  const rollBack = { $and: [{ $eq: [stamps, 0] }, { $gt: [rewards, 0] }] };
  const updated = await Customer.findOneAndUpdate({ _id: customerId }, [{ $set: {
    'card.stamps': { $cond: [rollBack, need - 1, { $max: [0, { $subtract: [stamps, 1] }] }] },
    'card.rewards': { $cond: [rollBack, { $subtract: [rewards, 1] }, rewards] },
    'card.lastStampAt': null,
  } }], { new: true });
  if (!updated) return null;
  await StampEvent.create({ customerId, userId, type: 'reversal', count: -1 });
  wallet.sync(restaurant, updated);
  return updated;
}

async function redeemReward(restaurant, customerId, userId) {
  const updated = await Customer.findOneAndUpdate(
    { _id: customerId, 'card.rewards': { $gt: 0 } }, { $inc: { 'card.rewards': -1 } }, { new: true });
  if (!updated) return null;
  await StampEvent.create({ customerId, userId, type: 'redeem', count: 1 });
  wallet.sync(restaurant, updated);
  return updated;
}

// A one-off reward notice. The 'reward:' key keeps it from using up the weekly marketing cap.
async function notify(restaurant, customer, key, subject, text) {
  if (!restaurant.channels?.push?.enabled || customer.unsubscribedAt || !customer.consent?.push) return;
  if (!await PushSubscription.exists({ customerId: customer._id })) return;
  let log;
  try {
    log = await MessageLog.create({ customerId: customer._id, channel: 'push', status: 'sending', runAt: new Date(), dedupeKey: `reward:${key}` });
  } catch (e) { if (e.code === 11000) return; throw e; }
  try {
    await push.send({ to: customer._id, fromName: restaurant.name, subject, text, url: `/card/${restaurant.slug}/${customer.card.token}` });
    Object.assign(log, { status: 'sent', sentAt: new Date() });
  } catch (e) { Object.assign(log, { status: 'failed', error: String(e.message).slice(0, 300) }); }
  await log.save();
}

// Pays the referrer once, on the friend's first order or counter stamp. Joining alone earns nothing.
async function applyReferral(restaurant, friendId) {
  const bonus = restaurant.loyalty.referralBonus;
  if (!bonus) return;
  const friend = await Customer.findOneAndUpdate(
    { _id: friendId, 'card.referredBy': { $ne: null }, 'card.referralRewarded': { $ne: true } },
    { $set: { 'card.referralRewarded': true } }, { new: true });
  if (!friend) return;
  const referrer = await addStamps(restaurant, friend.card.referredBy, { n: bonus, via: 'referral' });
  if (referrer) await notify(restaurant, referrer, `referral:${friend._id}`, restaurant.name, `${friend.name || 'Your friend'} made their first visit. You earned ${bonus} bonus stamp(s).`);
}

// Adds birthday stamps once a year, using the shop's local date. Needs one real visit first.
async function birthdayRewards(restaurant, now = new Date()) {
  const { enabled, birthdayBonus, utcOffsetMinutes } = restaurant.loyalty || {};
  if (!enabled || !birthdayBonus) return 0;
  const local = new Date(now.getTime() + utcOffsetMinutes * 60000);
  const year = local.getUTCFullYear(), month = local.getUTCMonth() + 1, day = local.getUTCDate();
  const days = [day];
  if (month === 2 && day === 28 && new Date(Date.UTC(year, 1, 29)).getUTCMonth() !== 1) days.push(29);
  const due = await Customer.find({
    birthday: { $ne: null }, 'card.token': { $ne: null }, 'card.birthdayRewardYear': { $ne: year }, 'stats.visits': { $gte: 1 },
    $expr: { $and: [{ $eq: [{ $month: '$birthday' }, month] }, { $in: [{ $dayOfMonth: '$birthday' }, days] }] },
  }).limit(1000);
  let given = 0;
  for (const c of due) {
    const updated = await addStamps(restaurant, c._id, {
      n: birthdayBonus, via: 'birthday',
      filter: { 'card.birthdayRewardYear': { $ne: year } }, set: { 'card.birthdayRewardYear': year },
    });
    if (!updated) continue;
    given++;
    await notify(restaurant, updated, `birthday:${c._id}:${year}`, `Happy birthday${c.name ? `, ${c.name}` : ''}!`, `We added ${birthdayBonus} bonus stamp(s) to your card.`);
  }
  return given;
}

module.exports = { issueCard, addStamps, reverseStamp, redeemReward, applyReferral, birthdayRewards };
