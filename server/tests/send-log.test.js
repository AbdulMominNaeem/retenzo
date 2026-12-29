process.env.JWT_SECRET = 'test';
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const Restaurant = require('../src/models/Restaurant');
const MessageLog = require('../src/models/MessageLog');
const Customer = require('../src/models/Customer');
const { runWithTenant } = require('../src/plugins/tenantScope');

let mongod, owner;
const as = (token) => (method, url, body) => request(app)[method](url).set({ Authorization: `Bearer ${token}` }).send(body);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await mongoose.syncIndexes();
  owner = as((await request(app).post('/api/auth/register-restaurant').send({ restaurantName: 'Bean', email: 'bean@x.com', password: 'password123', mode: 'builtin_pos' })).body.token);
});
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });

test('the send log names what each message came from', async () => {
  const [latte] = (await owner('get', '/api/menu')).body;
  const deal = (await owner('post', '/api/deals', { name: 'Twin cups', value: 100, menuItemIds: [latte._id, latte._id] })).body;
  const auto = (await owner('post', '/api/automations', { name: 'Come back', trigger: { type: 'inactive', days: 21 }, template: { body: 'Hi' } })).body;
  const rest = await Restaurant.findOne({ name: 'Bean' });
  const keys = [
    [`${auto._id}:c:manual:2026-01-01:10:00`, auto._id],
    [`deal-recommendation:${deal._id}:2026-01-01:c`],
    ['nearby:c:2026-01-01'],
    ['manual-followup:2026-01-01:c'],
    ['reward:birthday:c:2026'],
  ];
  await runWithTenant(rest._id, async () => {
    for (const [dedupeKey, automationId] of keys) await MessageLog.create({ dedupeKey, automationId, channel: 'email', status: 'sent', runAt: new Date() });
  });

  const logs = (await owner('get', '/api/automations/logs')).body;
  const sources = Object.fromEntries(logs.map((l) => [l.source.type, [l.source.label, l.source.detail]]));
  expect(sources).toEqual({
    automation: ['Automation: Come back', 'Not visited for 21 days · Sent with Run now'],
    deal: ['Deal: Twin cups', `Products: 2× ${latte.name}`],
    location: ['Location reminder', 'Customer was near your business'],
    followup: ['Regular follow-up', 'Sent by you to your email list'],
    reward: ['Loyalty reward', 'Birthday stamps'],
  });

  await runWithTenant(rest._id, async () => {
    await MessageLog.create({ dedupeKey: 'nearby:c:failed', channel: 'push', status: 'failed', runAt: new Date() });
    await MessageLog.create({ dedupeKey: `${auto._id}:c:spend`, automationId: auto._id, channel: 'email', status: 'pending', runAt: new Date() });
  });
  const list = async (query) => (await owner('get', `/api/automations/logs?${query}`)).body.map((l) => l.source.type);
  expect(await list('status=queued')).toEqual(['automation']);
  expect(await list('status=failed')).toEqual(['location']);
  expect(await list('type=deal')).toEqual(['deal']);
  expect((await owner('get', '/api/automations/logs/counts')).body).toEqual({ all: 7, sent: 5, queued: 1, failed: 1, skipped: 0 });
  expect((await owner('get', '/api/automations/logs/counts?type=location')).body).toEqual({ all: 2, sent: 1, queued: 0, failed: 1, skipped: 0 });
});

test('the owner can send queued, failed and skipped messages from the log', async () => {
  const rest = await Restaurant.findOne({ name: 'Bean' });
  await Restaurant.updateOne({ _id: rest._id }, { 'channels.email.enabled': true });
  await runWithTenant(rest._id, () => MessageLog.deleteMany({}));
  const auto = (await owner('post', '/api/automations', { name: 'Hello', trigger: { type: 'first_visit' }, template: { body: 'Hi' } })).body;
  const [yes, no] = await runWithTenant(rest._id, () => Customer.create([
    { name: 'Yes', email: 'yes@x.com', consent: { email: true } }, { name: 'No', email: 'no@x.com', consent: { email: false } },
  ]));
  const add = (cust, key, status) => runWithTenant(rest._id, () => MessageLog.create({ customerId: cust._id, automationId: auto._id, dedupeKey: key, channel: 'email', status, runAt: new Date(Date.now() + 86400000) }));
  const failed = await add(yes, 'f', 'failed');
  await add(yes, 'q1', 'pending');
  await add(yes, 'q2', 'pending');
  await add(no, 'q3', 'pending');

  // The second message to one customer goes too; the customer without consent is left alone.
  expect((await owner('post', '/api/automations/logs/send-queued')).body).toEqual({ sent: 2, failed: 0, skipped: 1 });
  expect((await owner('post', `/api/automations/logs/${failed._id}/send`)).body.status).toBe('sent');
  const logs = (await owner('get', '/api/automations/logs')).body;
  expect(logs).toHaveLength(5); // the failed entry stays, with a new one beside it
  expect(logs[0].source.detail).toBe('After first visit · Sent from Logs');
  expect((await owner('post', '/api/automations/logs/nonsense/send')).status).toBe(404);
});

test('the daily send needs the scheduler secret', async () => {
  const call = (auth) => request(app).get('/api/cron/send').set(auth ? { Authorization: auth } : {});
  expect((await call()).status).toBe(401);
  process.env.CRON_SECRET = 'daily';
  expect((await call('Bearer wrong')).status).toBe(401);
  expect((await call('Bearer daily')).status).toBe(200);
});
