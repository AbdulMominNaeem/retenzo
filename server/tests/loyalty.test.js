process.env.JWT_SECRET = 'test-secret';
jest.setTimeout(60000);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const webpush = require('web-push');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const app = require('../src/app');
const Restaurant = require('../src/models/Restaurant');
const Customer = require('../src/models/Customer');
const { runWithTenant, runAsSystem } = require('../src/plugins/tenantScope');
const { sweepTenant, processDue } = require('../src/services/automationEngine');
const { birthdayRewards } = require('../src/services/loyalty');

let mongod, token, shopId, sent;
const auth = () => ({ Authorization: `Bearer ${token}` });
const api = () => request(app);
const shop = () => Restaurant.findById(shopId);
const inShop = (fn) => runWithTenant(shopId, fn);
const settings = (body) => api().put('/api/loyalty/settings').set(auth()).send(body);
const scan = (code) => api().post('/api/loyalty/scan').set(auth()).send({ code });
const stamp = (id, force) => api().post(`/api/loyalty/customers/${id}/stamp`).set(auth()).send({ force });
const join = (body) => api().post('/api/public/pluto/join').send({ email: `${body.phone?.replace(/\D/g, '')}@guest.com`, ...body });
const card = async (t) => (await api().get(`/api/public/pluto/card/${t}`)).body;
const customer = (phone) => inShop(() => Customer.findOne({ phone }));
const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } };

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await mongoose.syncIndexes();
  const r = await api().post('/api/auth/register-restaurant').send({ restaurantName: 'Pluto', email: 'iqra@x.com', password: 'password123', mode: 'builtin_pos' });
  token = r.body.token;
  shopId = r.body.restaurant.id;
  sent = jest.spyOn(webpush, 'sendNotification').mockResolvedValue({});
});
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });

test('card is unavailable until the owner turns it on, then a win-back automation appears', async () => {
  expect((await join({ name: 'Shoaib', phone: '03001234567' })).status).toBe(404);
  const logo = 'data:image/png;base64,iVBORw0KGgo=';
  expect((await settings({ logo: 'data:image/svg+xml;base64,AA==' })).status).toBe(400);
  expect((await settings({ logo, loyalty: { enabled: true, reward: 'Free coffee', stampsRequired: 3 }, location: { lat: 31.52, lng: 74.35 } })).status).toBe(200);
  const autos = (await api().get('/api/automations').set(auth())).body;
  expect(autos).toHaveLength(1);
  expect(autos[0]).toMatchObject({ channel: 'push', capHours: 168, trigger: { type: 'inactive', days: 21 } });
});

let shoaib;
test('joining creates a card; a known number cannot open it again', async () => {
  const res = await join({ name: 'Shoaib', phone: '0300 1234567', birthday: '2000-03-10' });
  expect(res.status).toBe(201);
  shoaib = res.body.token;
  expect(await card(shoaib)).toMatchObject({ name: 'Shoaib', stamps: 0, rewards: 0, shop: { reward: 'Free coffee', stampsRequired: 3 } });
  expect((await join({ name: 'Intruder', phone: '03001234567' })).status).toBe(409);
  expect((await api().get('/api/public/pluto/card/wrong')).status).toBe(404);
});

test('scanner stamps, blocks double scans, fills the card and redeems', async () => {
  const found = (await scan(`RZ:${shoaib}`)).body;
  expect(found.name).toBe('Shoaib');
  expect((await scan(found.code.toLowerCase())).body.id).toBe(found.id);
  expect((await scan('03001234567')).body.id).toBe(found.id);

  expect((await stamp(found.id)).body).toMatchObject({ stamps: 1, visits: 1 });
  const again = await stamp(found.id);
  expect(again.status).toBe(409);
  expect(again.body.canForce).toBe(true);
  expect((await stamp(found.id, true)).body).toMatchObject({ stamps: 2, visits: 1 });
  expect((await stamp(found.id, true)).body).toMatchObject({ stamps: 0, rewards: 1 });
  expect(await card(shoaib)).toMatchObject({ stamps: 0, rewards: 1 });

  expect((await api().post(`/api/loyalty/customers/${found.id}/redeem`).set(auth())).body.rewards).toBe(0);
  expect((await api().post(`/api/loyalty/customers/${found.id}/redeem`).set(auth())).status).toBe(409);
});

test('a POS order stamps once, is not counted twice after a scan, and cancelling removes the stamp', async () => {
  const item = (await api().post('/api/menu').set(auth()).send({ name: 'Iced Latte', price: 4 })).body;
  const order = (phone) => api().post('/api/pos/orders').set(auth()).send({ items: [{ menuItemId: item._id, qty: 1 }], customer: { phone } });

  await order('03001234567'); // Shoaib was just scanned
  let c = await customer('03001234567');
  expect([c.card.stamps, c.stats.visits]).toEqual([0, 1]);

  const o = await order('03110000000');
  c = await customer('03110000000');
  expect([c.card.stamps, c.stats.visits]).toEqual([1, 1]);
  await api().patch(`/api/pos/orders/${o.body._id}/status`).set(auth()).send({ status: 'cancelled' });
  expect((await customer('03110000000')).card.stamps).toBe(0);
});

test('the scanner knows the usual order', async () => {
  const item = (await api().get('/api/menu').set(auth())).body[0];
  await api().post('/api/pos/orders').set(auth()).send({ items: [{ menuItemId: item._id, qty: 2 }], customer: { phone: '03110000000' } });
  expect((await scan('03110000000')).body.usual).toBe('Iced Latte');
});

test('referral pays the friend\'s inviter once, and only for new customers', async () => {
  const me = (await scan(`RZ:${shoaib}`)).body;
  const before = (await card(shoaib)).stamps;
  await join({ name: 'Zain', phone: '03220000000', ref: me.code });
  expect((await card(shoaib)).stamps).toBe(before); // joining alone earns nothing

  const [item] = (await api().get('/api/menu').set(auth())).body;
  const order = (phone) => api().post('/api/pos/orders').set(auth()).send({ items: [{ menuItemId: item._id, qty: 1 }], customer: { phone } });
  expect((await order('03220000000')).status).toBe(201);
  expect((await card(shoaib)).stamps).toBe(before + 1);
  await order('03220000000');
  expect((await card(shoaib)).stamps).toBe(before + 1); // only the first one

  await join({ name: 'Old', phone: '03110000000', ref: me.code }); // already a customer
  await order('03110000000');
  expect((await card(shoaib)).stamps).toBe(before + 1);
  // The friend's orders must not count as a returning customer in the retention test below.
  await inShop(() => Customer.updateOne({ phone: '03220000000' }, { $set: { 'stats.visits': 0 }, $unset: { 'stats.lastVisitAt': 1 } }));
});

test('birthday stamps are added once, using the shop date', async () => {
  const r = await shop();
  const birthday = new Date(Date.UTC(2027, 2, 10, 12));
  expect(await inShop(() => birthdayRewards(r, birthday))).toBe(1);
  expect(await inShop(() => birthdayRewards(r, birthday))).toBe(0);
  expect((await card(shoaib))).toMatchObject({ stamps: 0, rewards: 1 }); // 1 + 2 bonus fills a 3 stamp card
});

test('only real push services can be registered', async () => {
  for (const endpoint of ['http://localhost:27017/', 'https://evil.com/x', 'https://fcm.googleapis.com.evil.com/x']) {
    const res = await api().post(`/api/public/pluto/card/${shoaib}/push`).send({ subscription: { ...subscription, endpoint } });
    expect(res.status).toBe(400);
  }
  expect((await api().post(`/api/public/pluto/card/${shoaib}/push`).send({ subscription })).status).toBe(204);
});

test('win-back notification reaches a customer away for three weeks, once', async () => {
  await runAsSystem(() => Customer.updateOne({ 'card.token': shoaib }, { 'stats.lastVisitAt': new Date(Date.now() - 22 * 86400000) }));
  sent.mockClear();
  await inShop(() => sweepTenant());
  await processDue();
  await inShop(() => sweepTenant());
  await processDue();
  expect(sent).toHaveBeenCalledTimes(1);
  const payload = JSON.parse(sent.mock.calls[0][1]);
  expect(payload.title).toBe('We miss you, Shoaib');
  expect(payload.body).toBe('3 stamps to go for your reward: Free coffee.');
  expect(payload.url).toBe(`/card/pluto/${shoaib}`);
});

test('retention separates who is coming back from who stopped', async () => {
  const regular = (await scan('03110000000')).body;
  await stamp(regular.id, true);
  await runAsSystem(() => Customer.updateOne({ phone: '03110000000' }, { 'stats.visits': 2 }));
  const res = (await api().get('/api/loyalty/retention').set(auth())).body;
  expect(res.stopped.map((c) => c.name)).toEqual(['Shoaib']);
  expect(res.comingBack.map((c) => c.phone)).toEqual(['03110000000']);
});

test('wallet passes are off without credentials', async () => {
  expect(await card(shoaib)).toMatchObject({ appleWallet: false, googleWalletUrl: null });
  expect((await api().get(`/api/public/pluto/card/${shoaib}/wallet/apple`)).status).toBe(404);
});

test('with credentials: signed Apple pass and Google link both carry the shop location', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rz-'));
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=test'], { stdio: 'ignore' });
  const google = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const serviceFile = path.join(dir, 'google.json');
  fs.writeFileSync(serviceFile, JSON.stringify({ client_email: 'svc@test.iam', private_key: google.privateKey }));
  Object.assign(process.env, {
    BASE_URL: 'https://shop.example', APPLE_PASS_TYPE_ID: 'pass.test', APPLE_TEAM_ID: 'TEAM123456',
    APPLE_WWDR_PATH: cert, APPLE_SIGNER_CERT_PATH: cert, APPLE_SIGNER_KEY_PATH: key,
    GOOGLE_WALLET_ISSUER_ID: '3388', GOOGLE_WALLET_KEY_PATH: serviceFile,
  });
  const view = await card(shoaib);
  const claims = jwt.verify(view.googleWalletUrl.split('/save/')[1], google.publicKey, { algorithms: ['RS256'] });
  expect(claims.payload.loyaltyObjects[0].merchantLocations).toEqual([{ latitude: 31.52, longitude: 74.35 }]);

  const res = await api().get(`/api/public/pluto/card/${shoaib}/wallet/apple`).buffer(true)
    .parse((r, done) => { const chunks = []; r.on('data', (d) => chunks.push(d)); r.on('end', () => done(null, Buffer.concat(chunks))); });
  expect(res.status).toBe(200);
  expect(res.body.subarray(0, 2).toString()).toBe('PK');
  const zip = res.body.toString('latin1');
  for (const name of ['pass.json', 'manifest.json', 'signature', 'icon.png']) expect(zip).toContain(name);

  const { applePassJson, appleAuthToken, serialFor } = require('../src/services/wallet');
  const r = await shop();
  const c = await runAsSystem(() => Customer.findOne({ 'card.token': shoaib }));
  expect(applePassJson(r, c).locations[0]).toMatchObject({ latitude: 31.52, longitude: 74.35 });

  // Apple callbacks: registration needs the pass's own token.
  const serial = serialFor(r, c);
  const url = `/api/wallet/apple/v1/devices/dev1/registrations/pass.test/${serial}`;
  expect((await api().post(url).send({ pushToken: 't' })).status).toBe(401);
  expect((await api().post(url).set('Authorization', `ApplePass ${appleAuthToken(serial)}`).send({ pushToken: 't' })).status).toBe(201);
  expect((await api().get('/api/wallet/apple/v1/devices/dev1/registrations/pass.test')).body.serialNumbers).toEqual([serial]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a lost card link goes only to the number on record, once per ten minutes', async () => {
  const channels = require('../src/channels');
  const Restaurant = require('../src/models/Restaurant');
  const send = jest.spyOn(channels, 'send').mockResolvedValue();
  Object.assign(process.env, { TWILIO_SID: 'x', TWILIO_TOKEN: 'x', TWILIO_SMS_FROM: '+1', DEFAULT_COUNTRY_CODE: '92' });
  try {
    const owner = await request(app).post('/api/auth/register-restaurant').send({ restaurantName: 'Lost Cafe', email: 'lost@x.com', password: 'password123' });
    await Restaurant.updateOne({ _id: owner.body.restaurant.id }, { $set: { 'loyalty.enabled': true, 'channels.sms.enabled': true } });
    const joined = await request(app).post('/api/public/lost-cafe/join').send({ name: 'Sana', phone: '03009998887', email: 'sana@guest.com' });

    const ask = (phone) => request(app).post('/api/public/lost-cafe/recover').send({ phone });
    const known = await ask('03009998887');
    const unknown = await ask('03000000000');
    expect([known.status, unknown.status]).toEqual([202, 202]);
    expect(known.body).toEqual(unknown.body);
    await ask('03009998887');
    await new Promise((r) => setTimeout(r, 100));

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBe('sms');
    expect(send.mock.calls[0][1].to).toBe('+923009998887');
    expect(send.mock.calls[0][1].text).toContain(`/card/lost-cafe/${joined.body.token}`);
  } finally {
    send.mockRestore();
    for (const k of ['TWILIO_SID', 'TWILIO_TOKEN', 'TWILIO_SMS_FROM', 'DEFAULT_COUNTRY_CODE']) delete process.env[k];
  }
});

test('a nearby customer gets one reminder a day, and the owner sees it', async () => {
  const t = (await join({ name: 'Near', phone: '03007778888' })).body.token;
  const here = { lat: 31.5204, lng: 74.3587 };
  await settings({ location: { ...here, radiusM: 100 } });
  const at = (body) => api().post(`/api/public/pluto/card/${t}/nearby`).send(body);

  expect((await at({ lat: 'x', lng: 1 })).status).toBe(400);
  expect((await at(here)).body.status).toBe('off'); // notifications not turned on
  await api().post(`/api/public/pluto/card/${t}/push`).send({ subscription: { ...subscription, endpoint: `${subscription.endpoint}-near` } });
  sent.mockClear();
  expect((await at({ lat: 31.53, lng: 74.3587 })).body.status).toBe('far');
  expect((await at(here)).body.status).toBe('sent');
  expect((await at(here)).body.status).toBe('already');
  expect(sent).toHaveBeenCalledTimes(1);

  const report = (await api().get('/api/loyalty/nearby').set(auth())).body;
  expect(report.count).toBe(1);
  expect(report.latest[0].name).toBe('Near');
});

test('the shop address is looked up on the map', async () => {
  const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => [{ lat: '31.5', lon: '74.3', display_name: 'Mall Road, Lahore' }] });
  const res = await api().get('/api/loyalty/geocode?q=Mall%20Road').set(auth());
  expect(res.body).toEqual({ lat: 31.5, lng: 74.3, address: 'Mall Road, Lahore' });
  fetchSpy.mockResolvedValue({ ok: true, json: async () => [] });
  expect((await api().get('/api/loyalty/geocode?q=nowhere').set(auth())).status).toBe(404);
  expect((await api().get('/api/loyalty/geocode').set(auth())).status).toBe(400);
  fetchSpy.mockRestore();
});

test('a card is tied to an email: joining needs one, the counter finds it, and a lost card can be sent to it', async () => {
  delete process.env.GOOGLE_WALLET_KEY_PATH; // the wallet test removed its temporary key file
  delete process.env.APPLE_PASS_TYPE_ID;
  expect((await join({ name: 'No Mail', phone: '03330000001', email: '' })).status).toBe(400);
  const res = await join({ name: 'Mail', phone: '03330000002', email: 'Mail@Guest.com', emailOffers: true });
  expect(res.status).toBe(201);
  const saved = await customer('03330000002');
  expect([saved.email, saved.consent.email]).toEqual(['mail@guest.com', true]);
  expect((await join({ name: 'Intruder', phone: '03330000003', email: 'mail@guest.com' })).status).toBe(409);
  expect((await scan('mail@guest.com')).body).toMatchObject({ name: 'Mail', email: 'mail@guest.com' });
  expect((await api().post('/api/public/pluto/recover').send({ phone: 'mail@guest.com' })).status).toBe(202);

  // A card holder without an email can add one, but not one that belongs to someone else.
  await inShop(() => Customer.updateOne({ _id: saved._id }, { $unset: { email: 1 } }));
  await inShop(() => Customer.create({ name: 'Other', email: 'other@guest.com' }));
  const add = (email) => api().patch(`/api/public/pluto/card/${res.body.token}`).send({ email });
  expect((await add('other@guest.com')).status).toBe(409);
  expect((await add('new@guest.com')).status).toBe(204);
  expect((await card(res.body.token)).hasEmail).toBe(true);
});
