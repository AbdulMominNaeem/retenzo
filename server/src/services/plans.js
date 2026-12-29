// What a restaurant is allowed to use. Only the Super Admin changes these.
const SERVICES = ['loyalty', 'automations', 'deals', 'integrations'];
const PLANS = {
  basic: { loyalty: true, automations: false, deals: false, integrations: false },
  standard: { loyalty: true, automations: true, deals: true, integrations: false },
  pro: { loyalty: true, automations: true, deals: true, integrations: true },
};

// Restaurants from before plans existed have no value stored, which means "on".
const has = (restaurant, service) => restaurant?.services?.[service] !== false;
const loyaltyOn = (restaurant) => !!restaurant?.loyalty?.enabled && has(restaurant, 'loyalty');
const planFor = (services) => Object.keys(PLANS).find((p) => SERVICES.every((s) => PLANS[p][s] === services[s])) || 'custom';

module.exports = { SERVICES, PLANS, has, loyaltyOn, planFor };
