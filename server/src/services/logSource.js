const Automation = require('../models/Automation');
const Deal = require('../models/Deal');
const MenuItem = require('../models/MenuItem');

const TRIGGERS = {
  first_visit: () => 'After first visit',
  inactive: (t) => `Not visited for ${t.days || 30} days`,
  spend_threshold: (t) => `Spent Rs ${(t.amount || 0).toLocaleString('en-PK')} or more`,
  birthday: () => 'On birthday',
};
const REWARDS = { referral: 'Referral bonus', birthday: 'Birthday stamps' };
const dealOf = (log) => /^deal-recommendation:([a-f0-9]{24}):/.exec(log.dedupeKey || '')?.[1];

// "2× Latte, Brownie": a deal stores one id per unit.
function products(deal, names) {
  const count = new Map();
  for (const id of deal.menuItemIds || []) count.set(String(id), (count.get(String(id)) || 0) + 1);
  return [...count].filter(([id]) => names.has(id)).map(([id, n]) => (n > 1 ? `${n}× ${names.get(id)}` : names.get(id))).join(', ');
}

// Every writer of the send log marks its dedupeKey, so the source also shows for older messages.
async function withSources(logs) {
  const automations = new Map((await Automation.find({ _id: { $in: logs.map((l) => l.automationId).filter(Boolean) } }).lean()).map((a) => [String(a._id), a]));
  const deals = await Deal.find({ _id: { $in: logs.map(dealOf).filter(Boolean) } }).lean();
  const items = await MenuItem.find({ _id: { $in: deals.flatMap((d) => d.menuItemIds || []) } }).select('name').lean();
  const names = new Map(items.map((i) => [String(i._id), i.name]));
  const dealById = new Map(deals.map((d) => [String(d._id), d]));

  const source = (log) => {
    const key = log.dedupeKey || '';
    if (log.automationId) {
      const a = automations.get(String(log.automationId));
      const run = { manual: 'Sent with Run now', again: 'Sent from Logs' }[key.split(':')[2]] || '';
      return {
        type: 'automation',
        label: a ? `Automation: ${a.name}` : 'Automation (since deleted)',
        detail: [a && TRIGGERS[a.trigger.type]?.(a.trigger), run].filter(Boolean).join(' · '),
      };
    }
    if (key.startsWith('deal-recommendation:')) {
      const d = dealById.get(dealOf(log));
      if (!d) return { type: 'deal', label: 'Deal (since deleted)', detail: '' };
      const list = products(d, names);
      return { type: 'deal', label: `Deal: ${d.name}`, detail: list ? `Products: ${list}` : '' };
    }
    if (key.startsWith('nearby:')) return { type: 'location', label: 'Location reminder', detail: 'Customer was near your business' };
    if (key.startsWith('reward:')) return { type: 'reward', label: 'Loyalty reward', detail: REWARDS[key.split(':')[1]] || '' };
    if (key.startsWith('manual-followup:')) return { type: 'followup', label: 'Regular follow-up', detail: 'Sent by you to your email list' };
    return { type: 'other', label: key.startsWith('demo:') ? 'Demo data' : 'Other message', detail: '' };
  };

  return logs.map((l) => ({ ...l, source: source(l) }));
}

module.exports = { withSources };
