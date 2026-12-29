// "You are near us" reminders. The card page reports where the phone is while it is open;
// the position is compared with the shop and then thrown away.
const MessageLog = require('../models/MessageLog');
const PushSubscription = require('../models/PushSubscription');
const push = require('./push');

const hasLocation = (r) => Number.isFinite(r.location?.lat) && Number.isFinite(r.location?.lng);
const enabled = (r) => hasLocation(r) && r.channels?.push?.enabled !== false;

function metres(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

// Tenant context required. At most one reminder per customer per day (shop time).
async function remind(restaurant, customer, { lat, lng, accuracy }) {
  if (!enabled(restaurant) || customer.unsubscribedAt) return { status: 'off' };
  // Phones are often some tens of metres out, so allow for it, within limits.
  const slack = Math.min(Math.max(Number(accuracy) || 0, 0), 100);
  if (metres({ lat, lng }, restaurant.location) > restaurant.location.radiusM + slack) return { status: 'far' };
  if (!await PushSubscription.exists({ customerId: customer._id })) return { status: 'off' };

  const day = new Date(Date.now() + (restaurant.loyalty.utcOffsetMinutes || 0) * 60000).toISOString().slice(0, 10);
  const message = restaurant.location.message || `You are near ${restaurant.name}. Your card is ready.`;
  let log;
  try {
    // The unique key is the once-a-day guard, also when two requests arrive together.
    log = await MessageLog.create({
      customerId: customer._id, channel: 'push', status: 'sent', runAt: new Date(), sentAt: new Date(),
      dedupeKey: `nearby:${customer._id}:${day}`,
    });
  } catch (e) {
    if (e.code === 11000) return { status: 'already' };
    throw e;
  }
  try {
    await push.send({ to: customer._id, fromName: restaurant.name, subject: restaurant.name, text: message, url: `/card/${restaurant.slug}/${customer.card.token}` });
  } catch (e) {
    await MessageLog.deleteOne({ _id: log._id }); // nothing arrived, so a later visit may try again
    console.error(`Nearby reminder failed: ${e.message}`);
    return { status: 'failed' };
  }
  return { status: 'sent', message };
}

// What the owner sees: who was reminded in the last 30 days.
async function recent() {
  const filter = { dedupeKey: /^nearby:/, sentAt: { $gt: new Date(Date.now() - 30 * 86400000) } };
  const [count, logs] = await Promise.all([
    MessageLog.countDocuments(filter),
    MessageLog.find(filter).sort({ sentAt: -1 }).limit(10).populate('customerId', 'name'),
  ]);
  return { count, latest: logs.map((l) => ({ id: l._id, name: l.customerId?.name || 'Customer', at: l.sentAt })) };
}

module.exports = { remind, recent, enabled };
