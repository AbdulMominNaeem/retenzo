process.env.JWT_SECRET = 'test';
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const Restaurant = require('../src/models/Restaurant');
const MessageLog = require('../src/models/MessageLog');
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
