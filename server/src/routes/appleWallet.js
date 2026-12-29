// Apple's PassKit web service: keeps cards already saved on iPhones up to date.
const router = require('express').Router();
const Restaurant = require('../models/Restaurant');
const Customer = require('../models/Customer');
const PassRegistration = require('../models/PassRegistration');
const wallet = require('../services/wallet');
const { runWithTenant } = require('../plugins/tenantScope');

const safeEqual = (a, b) => a.length === b.length && require('node:crypto').timingSafeEqual(Buffer.from(a), Buffer.from(b));
const authorised = (req, res, next) => (
  safeEqual(req.headers.authorization || '', `ApplePass ${wallet.appleAuthToken(req.params.serial)}`) ? next() : res.status(401).end()
);
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

async function loadPass(serial) {
  const [restaurantId, customerId] = serial.split('.');
  const restaurant = await Restaurant.findById(restaurantId).catch(() => null);
  if (!restaurant || restaurant.status !== 'active') return null;
  const customer = await runWithTenant(restaurant._id, () => Customer.findById(customerId)).catch(() => null);
  return customer?.card?.token ? { restaurant, customer } : null;
}

router.post('/v1/devices/:device/registrations/:type/:serial', authorised, wrap(async (req, res) => {
  const pushToken = String(req.body?.pushToken || '');
  if (!pushToken) return res.status(400).end();
  const r = await PassRegistration.updateOne(
    { deviceId: req.params.device, serial: req.params.serial }, { pushToken }, { upsert: true });
  res.status(r.upsertedCount ? 201 : 200).end();
}));

router.delete('/v1/devices/:device/registrations/:type/:serial', authorised, wrap(async (req, res) => {
  await PassRegistration.deleteOne({ deviceId: req.params.device, serial: req.params.serial });
  res.status(200).end();
}));

router.get('/v1/devices/:device/registrations/:type', wrap(async (req, res) => {
  const serials = (await PassRegistration.find({ deviceId: req.params.device })).map((d) => d.serial);
  const since = Number(req.query.passesUpdatedSince) || 0;
  const changed = [];
  let latest = since;
  for (const serial of serials) {
    const found = await loadPass(serial);
    const at = found?.customer.updatedAt.getTime() || 0;
    if (at > since) { changed.push(serial); latest = Math.max(latest, at); }
  }
  if (!changed.length) return res.status(204).end();
  res.json({ serialNumbers: changed, lastUpdated: String(latest) });
}));

router.get('/v1/passes/:type/:serial', authorised, wrap(async (req, res) => {
  const found = await loadPass(req.params.serial);
  if (!found) return res.status(404).end();
  res.set('Last-Modified', found.customer.updatedAt.toUTCString());
  res.type('application/vnd.apple.pkpass').send(await wallet.applePass(found.restaurant, found.customer));
}));

router.post('/v1/log', (_req, res) => res.status(200).end());

module.exports = router;
