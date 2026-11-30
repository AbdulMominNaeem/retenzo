process.env.JWT_SECRET = 'test-secret';
jest.setTimeout(60000);
jest.mock('../src/channels', () => ({ send: jest.fn().mockResolvedValue() }));
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const app = require('../src/app');
const channels = require('../src/channels');
const MessageLog = require('../src/models/MessageLog');
const Restaurant = require('../src/models/Restaurant');
const { processDue } = require('../src/services/automationEngine');
const { runAsSystem } = require('../src/plugins/tenantScope');

let mongod, token, rid, apiKey;
const auth = () => ({ Authorization: `Bearer ${token}` });
const logs = () => runAsSystem(() => MessageLog.find());
const order = (externalId, email, consent = true) => request(app).post('/api/ingest/orders').set('x-api-key', apiKey)
  .send({ externalId, total: 20, customer: { name: 'Ann', email, consent: { email: consent, whatsapp: consent } } });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await mongoose.syncIndexes();
  const r = await request(app).post('/api/auth/register-restaurant').send({ restaurantName: 'Cafe', email: 'o@x.com', password: 'password123', mode: 'external_pos' });
  token = r.body.token; rid = r.body.restaurant.id;
  apiKey = (await request(app).post('/api/integrations/keys').set(auth()).send({})).body.apiKey;
  const mk = (channel, name) => request(app).post('/api/automations').set(auth())
    .send({ name, trigger: { type: 'first_visit' }, channel, template: { subject: 'Hi', body: 'Hi {{name}} from {{restaurant}}' } });
  await mk('email', 'welcome'); await mk('whatsapp', 'wa');
});
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });

test('ingest creates customer, schedules, and sends email', async () => {
  expect((await order('A1', 'ann@x.com')).body.results[0].duplicate).toBe(false);
  await processDue();
  expect(channels.send).toHaveBeenCalledTimes(1);
  expect(channels.send.mock.calls[0][1].text).toBe('Hi Ann from Cafe');
});
test('retrying the same externalId is idempotent', async () => {
  expect((await order('A1', 'ann@x.com')).body.results[0].duplicate).toBe(true);
  await processDue();
  expect(channels.send).toHaveBeenCalledTimes(1);
});
test('WhatsApp stays disabled until Super Admin enables it', async () => {
  const wa = (await logs()).find((l) => l.channel === 'whatsapp');
  expect(wa.status).toBe('skipped');
  expect(wa.error).toBe('channel_disabled');
});
test('owner cannot enable channels (admin only)', async () => {
  const r = await request(app).patch(`/api/admin/restaurants/${rid}`).set(auth()).send({ channels: { sms: { enabled: true } } });
  expect(r.status).toBe(403);
  expect((await Restaurant.findById(rid)).channels.sms.enabled).toBe(false);
});
test('customers without consent get nothing', async () => {
  const before = (await logs()).length;
  await order('B1', 'bob@x.com', false);
  await processDue();
  expect((await logs()).length).toBe(before);
});
test('bad API key and bad signature are rejected', async () => {
  expect((await request(app).post('/api/ingest/orders').set('x-api-key', 'nope').send({})).status).toBe(401);
  expect((await request(app).post('/api/ingest/orders').set('x-api-key', apiKey).set('x-retenzo-signature', 'abc').send({ total: 1 })).status).toBe(401);
});
test('built-in POS routes are blocked in external_pos mode', async () => {
  expect((await request(app).get('/api/pos/orders').set(auth())).status).toBe(409);
});
