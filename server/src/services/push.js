// Web Push: notifications on the customer's lock screen without an app.
const webpush = require('web-push');
const AppConfig = require('../models/AppConfig');
const PushSubscription = require('../models/PushSubscription');

// Keys are generated once and kept in the database, so there is nothing to set up.
async function vapidKeys() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  if (publicKey && privateKey) return { publicKey, privateKey };
  const found = await AppConfig.findOne({ key: 'vapid' });
  if (found) return found.value;
  const doc = await AppConfig.findOneAndUpdate(
    { key: 'vapid' }, { $setOnInsert: { value: webpush.generateVAPIDKeys() } }, { upsert: true, new: true });
  return doc.value;
}

// The server POSTs to whatever endpoint a browser registers, so only real push services are accepted.
const PUSH_HOSTS = ['fcm.googleapis.com', '.push.apple.com', 'push.services.mozilla.com', '.notify.windows.com'];
function isPushEndpoint(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port
      && PUSH_HOSTS.some((h) => u.hostname === h.replace(/^\./, '') || u.hostname.endsWith(h.startsWith('.') ? h : `.${h}`));
  } catch { return false; }
}

// Tenant context required. Throws unless at least one device accepted the message.
async function send({ to, fromName, subject, text, url }) {
  const subs = await PushSubscription.find({ customerId: to });
  const { publicKey, privateKey } = await vapidKeys();
  const vapidDetails = { subject: `mailto:${process.env.MAIL_FROM || 'no-reply@retenzo.local'}`, publicKey, privateKey };
  const payload = JSON.stringify({ title: subject || fromName, body: text, url });
  let delivered = 0, lastError = 'No push subscription';
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { vapidDetails, TTL: 86400 });
      delivered++;
    } catch (e) {
      lastError = e.message;
      if (e.statusCode === 404 || e.statusCode === 410) await PushSubscription.deleteOne({ _id: s._id });
    }
  }
  if (!delivered) throw new Error(lastError);
  return delivered;
}

module.exports = { send, vapidKeys, isPushEndpoint };
