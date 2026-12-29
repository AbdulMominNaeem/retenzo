const nodemailer = require('nodemailer');
const push = require('../services/push');

let transport;
const mailer = () => (transport ||= process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true }));

async function sendEmail({ to, subject, text, unsubscribeUrl, fromName }) {
  const info = await mailer().sendMail({
    from: `"${fromName}" <${process.env.MAIL_FROM || 'no-reply@retenzo.local'}>`,
    to, subject: subject || `A message from ${fromName}`,
    // Messages the person just asked for (their card link) have no unsubscribe footer.
    ...(unsubscribeUrl
      ? { text: `${text}\n\n--\nUnsubscribe: ${unsubscribeUrl}`, headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>` } }
      : { text }),
  });
  if (!process.env.SMTP_HOST) console.log('[dev email]', info.message);
}

async function twilio({ to, text, unsubscribeUrl }, whatsapp) {
  const { TWILIO_SID: sid, TWILIO_TOKEN: tok } = process.env;
  const from = whatsapp ? process.env.TWILIO_WHATSAPP_FROM : process.env.TWILIO_SMS_FROM;
  if (!sid || !tok || !from) throw new Error('Twilio not configured');
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      To: whatsapp ? `whatsapp:${to}` : to, From: whatsapp ? `whatsapp:${from}` : from,
      Body: unsubscribeUrl ? `${text}\n\nOpt out: ${unsubscribeUrl}` : text,
    }),
  });
  if (!res.ok) throw new Error(`Twilio ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

async function waha({ to, text, unsubscribeUrl }) {
  const baseUrl = (process.env.WAHA_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
  const apiKey = process.env.WAHA_API_KEY;
  if (!apiKey) throw new Error('WAHA_API_KEY is required');

  const phone = String(to || '').replace(/\D/g, '');
  if (!phone) throw new Error('A WhatsApp phone number is required');
  const chatId = `${phone}@c.us`;
  const res = await fetch(`${baseUrl}/api/sendText`, {
    method: 'POST',
    headers: { 'X-Api-Key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      session: process.env.WAHA_SESSION || 'default',
      chatId,
      text: unsubscribeUrl ? `${text}\n\nOpt out: ${unsubscribeUrl}` : text,
    }),
  });
  if (!res.ok) throw new Error(`WAHA ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

const send = (channel, msg) => {
  if (channel === 'push') return push.send(msg);
  if (channel === 'email') return sendEmail(msg);
  if (channel === 'sms') return twilio(msg, false);
  if (channel === 'whatsapp') return process.env.WHATSAPP_PROVIDER === 'waha' ? waha(msg) : twilio(msg, true);
  throw new Error(`Unknown channel ${channel}`);
};

module.exports = { send };
