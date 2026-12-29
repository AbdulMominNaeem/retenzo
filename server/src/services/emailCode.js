// Sign-up codes: proves the person owns the email address before an account is created.
const crypto = require('crypto');
const EmailCode = require('../models/EmailCode');
const channels = require('../channels');

const MINUTES = 10;
const MAX_ATTEMPTS = 5;

// Without a mail server no code can arrive, so sign-up then works without one.
const required = () => !!process.env.SMTP_HOST;
const hash = (email, code) => crypto.createHmac('sha256', String(process.env.JWT_SECRET)).update(`${email}:${code}`).digest('hex');

async function send(email) {
  const now = Date.now();
  const recent = await EmailCode.exists({ email, sentAt: { $gt: new Date(now - 60_000) } });
  if (recent) return { status: 429, error: 'A code was just sent. Wait a minute before asking for another.' };
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await EmailCode.updateOne({ email },
    { $set: { codeHash: hash(email, code), attempts: 0, sentAt: new Date(now), expiresAt: new Date(now + MINUTES * 60_000) } },
    { upsert: true });
  try {
    await channels.send('email', {
      to: email, fromName: 'Retenzo', subject: `${code} is your Retenzo code`,
      text: `Your Retenzo sign-up code is ${code}. It works for ${MINUTES} minutes.\n\nIf you did not ask for it, ignore this email.`,
    });
  } catch (e) {
    console.error(`Sign-up code email failed: ${e.message}`);
    await EmailCode.deleteOne({ email });
    return { status: 502, error: 'We could not send the email. Try again later.' };
  }
  return { status: 200 };
}

// Returns an error message, or null when the code is right. A right code works once.
async function check(email, code) {
  if (!required()) return null;
  const pending = await EmailCode.findOneAndUpdate(
    { email, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } });
  if (!pending) return 'That code has expired. Ask for a new one.';
  if (pending.codeHash !== hash(email, String(code || '').trim())) return 'That code is not right.';
  const used = await EmailCode.deleteOne({ _id: pending._id, codeHash: pending.codeHash });
  return used.deletedCount ? null : 'That code has already been used.';
}

module.exports = { required, send, check };
