// The single entry point for orders. Built-in POS, external POS webhooks, CSV and manual entry all end up here.
const Customer = require('../models/Customer');
const { syncPoints } = require('./points');
const Order = require('../models/Order');
const Restaurant = require('../models/Restaurant');
const loyalty = require('./loyalty');
const { onOrderCreated } = require('./automationEngine');

const normEmail = (e) => (e ? String(e).trim().toLowerCase() : undefined);
const normPhone = (p) => (p ? String(p).replace(/[^\d+]/g, '') || undefined : undefined);

// The same phone typed with or without spaces. Country-code variants are not merged.
const { loyaltyOn } = require('./plans');
const findByPhone = (p) => (normPhone(p) ? Customer.findOne({ phone: { $in: [normPhone(p), String(p).trim()] } }) : null);

// Must run inside a tenant context. Returns { customer, created }.
async function findOrCreateCustomer(c = {}, source = 'manual') {
  const email = normEmail(c.email);
  const phone = normPhone(c.phone);
  if (!email && !phone) return { customer: null, created: false };
  const or = [email && { email }, phone && { phone }].filter(Boolean);
  const consent = c.consent || {};

  let cust = await Customer.findOne({ $or: or });
  if (!cust) {
    try {
      cust = await Customer.create({
        name: c.name, email, phone, birthday: c.birthday || undefined, source,
        consent: { email: !!consent.email, whatsapp: !!consent.whatsapp, sms: !!consent.sms },
      });
      return { customer: cust, created: true };
    } catch (e) {
      if (e.code !== 11000) throw e;
      cust = await Customer.findOne({ $or: or });
    }
  }
  if (!cust.name && c.name) cust.name = c.name;
  // Another record may already own this email or number; that must not stop the order.
  if (!cust.email && email && !await Customer.exists({ email })) cust.email = email;
  if (!cust.phone && phone && !await Customer.exists({ phone })) cust.phone = phone;
  if (!cust.birthday && c.birthday) cust.birthday = c.birthday;
  ['email', 'whatsapp', 'sms'].forEach((ch) => { if (consent[ch] === true) cust.consent[ch] = true; }); // consent only upgraded here
  await cust.save();
  return { customer: cust, created: false };
}

async function ingestOrder(payload, source, extra = {}) {
  const { externalId, customer, items = [], placedAt } = payload || {};
  const total = Number(payload.total ?? items.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 1), 0));
  if (!Number.isFinite(total) || total < 0) throw new Error('Invalid total');

  if (externalId) {
    const dup = await Order.findOne({ source, externalId: String(externalId) });
    if (dup) return { order: dup, duplicate: true };
  }
  const { customer: cust } = customer ? await findOrCreateCustomer(customer, source) : { customer: null };
  const when = placedAt ? new Date(placedAt) : new Date();

  let order;
  try {
    order = await Order.create({
      customerId: cust?._id, source, externalId: externalId ? String(externalId) : undefined,
      items: items.map((i) => ({
        menuItemId: i.menuItemId, name: i.name, qty: i.qty || 1, price: i.price || 0,
        taxRate: i.taxRate || 0, modifiers: i.modifiers || [],
      })),
      subtotal: payload.subtotal,
      discount: payload.discount,
      tax: payload.tax,
      total, placedAt: when, loyaltyEarned: extra.loyaltyEarned ?? 5, loyaltyRedeemed: extra.loyaltyRedeemed || 0, ...extra,
    });
  } catch (e) {
    if (e.code === 11000 && externalId) return { order: await Order.findOne({ source, externalId: String(externalId) }), duplicate: true };
    throw e;
  }

  if (cust) {
    const first = cust.stats.visits === 0;
    // The counter scanner may already have counted this same visit.
    const restaurant = await Restaurant.findById(order.restaurantId);
    const counted = loyaltyOn(restaurant) && cust.card?.lastStampVia === 'scanner'
      && Math.abs(when - cust.card.lastStampAt) < restaurant.loyalty.cooldownMinutes * 60000;
    await Customer.updateOne({ _id: cust._id }, {
      $inc: {
        'stats.visits': counted ? 0 : 1,
        'stats.totalSpend': total,
      },
      $min: { 'stats.firstVisitAt': when },
      $max: { 'stats.lastVisitAt': when },
    });
    await syncPoints([cust._id]);
    // Backfilled history (older than a day) never earns stamps.
    if (loyaltyOn(restaurant) && !counted && Date.now() - when < 86400000) {
      if (await loyalty.addStamps(restaurant, cust._id, { via: 'order', respectCooldown: true })) {
        order.stamped = true;
        await order.save();
        await loyalty.applyReferral(restaurant, cust._id);
      }
    }
    await onOrderCreated(await Customer.findById(cust._id), first);
  }
  return { order, duplicate: false };
}

module.exports = { ingestOrder, findOrCreateCustomer, findByPhone, normPhone };
