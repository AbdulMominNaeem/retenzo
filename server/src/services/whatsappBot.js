// Instant keyword replies on WhatsApp, answered from the restaurant's own data. Set WHATSAPP_BOT=off to disable.
const Restaurant = require('../models/Restaurant');
const MenuItem = require('../models/MenuItem');
const Deal = require('../models/Deal');
const Customer = require('../models/Customer');

const HOUR = 3600000;
const OPTIONS = 'Reply with:\n1 - Menu\n2 - Deals\n3 - My points\n4 - Talk to our team';

const intent = (body) => {
  const t = String(body || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  if (!t || t.length > 40) return null; // long messages are real questions, not commands
  if (/^(1|menu)$|\bmenu\b/.test(t)) return 'menu';
  if (/^2$|\b(deal|deals|offer|offers|discount)\b/.test(t)) return 'deals';
  if (/^3$|\b(points|loyalty|rewards?)\b/.test(t)) return 'points';
  if (/^4$|\b(agent|human|staff|team)\b/.test(t)) return 'human';
  if (/^(bot|hi|hii+|hello|hey|salam|aoa|assalam ?o? ?alaikum|start)$/.test(t)) return 'greet';
  return null;
};

async function menuText() {
  const items = await MenuItem.find({ active: true, available: true }).sort({ category: 1, sortOrder: 1, name: 1 }).limit(40);
  if (!items.length) return 'Our menu is not online yet. Reply 4 to ask our team.';
  let category;
  return ['*Our menu*', ...items.map((i) => {
    const heading = i.category !== category ? `\n_${(category = i.category)}_\n` : '';
    return `${heading}${i.name} - ${i.price}`;
  })].join('\n');
}

async function dealsText() {
  const now = new Date();
  const deals = (await Deal.find({ active: true }).limit(20))
    .filter((d) => (!d.startAt || d.startAt <= now) && (!d.endAt || d.endAt >= now));
  if (!deals.length) return 'There are no deals running right now.';
  return ['*Current deals*', ...deals.map((d) => `• ${d.name}${d.description ? `: ${d.description}` : ''}`)].join('\n');
}

// Returns the text to send back, or null to stay quiet. Must run inside a tenant context.
async function botReply({ customer, body, restaurantId, unsubscribed }) {
  if (process.env.WHATSAPP_BOT === 'off') return null;
  if (unsubscribed) return 'You will no longer receive our offers.';

  const now = Date.now();
  let what = intent(body);
  const paused = customer.botPausedUntil && customer.botPausedUntil > now;
  if (paused && !/^\s*bot\s*$/i.test(String(body))) return null; // a person is handling this chat

  // Unrecognised messages get the options at most once every 12 hours, so the bot never talks over a conversation.
  if (!what) {
    if (customer.unsubscribedAt || (customer.botGreetedAt && now - customer.botGreetedAt < 12 * HOUR)) return null;
    what = 'greet';
  }

  const set = {};
  if (what === 'greet') set.botGreetedAt = new Date(now);
  if (what === 'human') set.botPausedUntil = new Date(now + 12 * HOUR);
  else if (paused) set.botPausedUntil = null;
  if (Object.keys(set).length) await Customer.updateOne({ _id: customer._id }, set);

  if (what === 'menu') return menuText();
  if (what === 'deals') return dealsText();
  if (what === 'points') return `You have ${customer.stats?.loyalty?.points ?? customer.loyalty?.points ?? 0} loyalty points.`;
  if (what === 'human') return 'Sure, someone from our team will reply here shortly. Send "bot" to use the automatic menu again.';
  const restaurant = await Restaurant.findById(restaurantId);
  return `Hi${customer.name ? ` ${customer.name}` : ''}! Welcome to ${restaurant?.name || 'our restaurant'}.\n\n${OPTIONS}`;
}

module.exports = { botReply, intent };
