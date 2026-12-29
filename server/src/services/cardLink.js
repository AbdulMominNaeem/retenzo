// "Lost your card?": sends the card link to the phone or email already on the record,
// so only the owner of that number or inbox can open the card.
const channels = require('../channels');

const env = process.env;
const ready = {
  whatsapp: () => (env.WHATSAPP_PROVIDER === 'waha' ? !!env.WAHA_API_KEY : !!(env.TWILIO_SID && env.TWILIO_TOKEN && env.TWILIO_WHATSAPP_FROM)),
  sms: () => !!(env.TWILIO_SID && env.TWILIO_TOKEN && env.TWILIO_SMS_FROM),
  email: () => !!env.SMTP_HOST,
};
const usable = (restaurant) => Object.keys(ready).filter((c) => restaurant.channels?.[c]?.enabled && ready[c]());

// Local numbers (0300...) need the country code before WhatsApp or SMS can deliver them.
const international = (phone) => {
  const code = String(env.DEFAULT_COUNTRY_CODE || '').replace(/\D/g, '');
  return code && /^0(?!0)/.test(phone) ? `+${code}${phone.slice(1)}` : phone;
};

async function sendCardLink(restaurant, customer, only) {
  const base = (env.BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
  const text = `Here is your ${restaurant.name} card: ${base}/card/${restaurant.slug}/${customer.card.token}`;
  for (const channel of usable(restaurant).filter((c) => !only || only.includes(c))) {
    const to = channel === 'email' ? customer.email : customer.phone && international(customer.phone);
    if (!to) continue;
    try {
      await channels.send(channel, { to, text, subject: `Your ${restaurant.name} card`, fromName: restaurant.name });
      return true;
    } catch (e) { console.error(`Card link by ${channel} failed: ${e.message}`); }
  }
  return false;
}

module.exports = { usable, international, sendCardLink };
