process.env.JWT_SECRET = 'test';
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const { sign } = require('../src/middleware/auth');
const { runAsSystem } = require('../src/plugins/tenantScope');
const Restaurant = require('../src/models/Restaurant');
const User = require('../src/models/User');
const Customer = require('../src/models/Customer');
const ApiKey = require('../src/models/ApiKey');

let db, auth, calls, session, apps, chatwootStatus;
const originalFetch = global.fetch;
const originalEnv = { ...process.env };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeAll(async () => {
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  const r = await Restaurant.create({ name: 'A', slug: 'a' });
  const u = await runAsSystem(() => User.create({ name: 'O', email: 'o@a.test', passwordHash: 'x', role: 'owner', restaurantId: r._id }));
  auth = { Authorization: `Bearer ${sign(u)}` };
});
afterAll(async () => { global.fetch = originalFetch; process.env = originalEnv; await mongoose.disconnect(); await db.stop(); });

beforeEach(() => {
  Object.assign(process.env, { WAHA_API_KEY: 'k', WAHA_BASE_URL: 'http://waha.test', WAHA_SESSION: 'default',
    CHATWOOT_BASE_URL: 'http://cw.test', CHATWOOT_ACCOUNT_ID: '2', CHATWOOT_INBOX_ID: '3' });
  calls = []; apps = []; chatwootStatus = 200;
  session = { name: 'default', status: 'FAILED', config: { webhooks: [{ url: 'http://other.test', events: ['message'] }] } };
  global.fetch = jest.fn(async (url, opts = {}) => {
    const method = opts.method || 'GET';
    calls.push({ method, url, body: opts.body && JSON.parse(opts.body) });
    if (url.startsWith('http://cw.test')) return json({ channel_type: 'Channel::Api', inbox_identifier: 'ident' }, chatwootStatus);
    if (url.includes('/lids/')) return json({ pn: '923001112222@c.us' });
    if (url.includes('/api/sessions?')) return json(session ? [session] : []);
    if (url.includes('/api/apps?')) return json(apps);
    return json({});
  });
});
const did = (method, part) => calls.find((c) => c.method === method && c.url.includes(part));

test('a FAILED session is restarted, a stopped one is started', async () => {
  await request(app).post('/api/integrations/waha/session/start').set(auth).expect(200);
  expect(did('POST', '/default/restart')).toBeTruthy();
  session.status = 'STOPPED'; calls = [];
  await request(app).post('/api/integrations/waha/session/start').set(auth).expect(200);
  expect(did('POST', '/default/start')).toBeTruthy();
});

test('connect links Chatwoot and n8n, keeps other webhooks and leaks no secrets', async () => {
  await request(app).post('/api/integrations/waha/connect').set(auth).send({ chatwootToken: 'tokentokentoken' }).expect(200);
  expect(did('POST', '/api/apps').body.config).toMatchObject({ accountId: 2, inboxId: 3, inboxIdentifier: 'ident', accountToken: 'tokentokentoken' });
  expect(did('PATCH', '/inboxes/3').body.channel.webhook_url).toBe('http://waha:3000/webhooks/chatwoot/default/app_retenzo_chatwoot');
  const { webhooks } = did('PUT', '/api/sessions/default').body.config;
  expect(webhooks.map((w) => w.url)).toEqual(['http://other.test', 'http://n8n:5678/webhook/retenzo-waha']);
  expect(calls.at(-1).url).toContain('/default/restart');

  session.config.webhooks = webhooks; apps = [{ id: 'x', app: 'chatwoot', config: { accountToken: 'tokentokentoken' } }];
  const s = await request(app).get('/api/integrations/waha').set(auth).expect(200);
  expect(s.body).toMatchObject({ chatwootConnected: true, n8nConnected: true });
  expect(s.text).not.toMatch(/rtz_|tokentoken/);

  // Reconnecting updates the existing app and leaves one live key, and that key works for ingest.
  calls = [];
  await request(app).post('/api/integrations/waha/connect').set(auth).send({ chatwootToken: 'tokentokentoken' }).expect(200);
  expect(did('PUT', '/api/apps/x')).toBeTruthy();
  expect(await ApiKey.countDocuments({ revokedAt: null })).toBe(1);
  const key = did('PUT', '/api/sessions/default').body.config.webhooks.at(-1).customHeaders[0].value;
  const send = (payload) => request(app).post('/api/ingest/whatsapp').set('x-api-key', key).send({ event: 'message', payload });

  const first = await send({ from: '923001112222@c.us', body: 'hi', _data: { notifyName: 'Ann' } }).expect(200);
  expect(first.body).toMatchObject({ created: true, unsubscribed: false });
  const stop = await send({ from: '555@lid', body: 'STOP' }).expect(200);
  expect(stop.body).toMatchObject({ customerId: first.body.customerId, created: false, unsubscribed: true });
  expect((await send({ from: '1203630@g.us', body: 'x' })).body.ignored).toBe(true);
  expect((await send({ from: '923001112222@c.us', fromMe: true })).body.ignored).toBe(true);
  const c = await runAsSystem(() => Customer.findById(first.body.customerId));
  expect(c).toMatchObject({ phone: '+923001112222', name: 'Ann', source: 'whatsapp' });
  expect(c.consent.whatsapp).toBe(false);
  expect(c.unsubscribedAt).toBeTruthy();
});

test('a bad Chatwoot token changes nothing in WAHA and leaves no new key', async () => {
  const before = await ApiKey.countDocuments({ revokedAt: null });
  chatwootStatus = 401;
  const r = await request(app).post('/api/integrations/waha/connect').set(auth).send({ chatwootToken: 'wrongwrongwrong' }).expect(400);
  expect(r.body.error).toMatch(/access token/);
  expect(calls.filter((c) => c.method !== 'GET')).toHaveLength(0);
  expect(await ApiKey.countDocuments({ revokedAt: null })).toBe(before);
});

test('the bot answers commands, throttles the greeting and pauses for a person', async () => {
  await request(app).post('/api/integrations/waha/connect').set(auth).send({ chatwootToken: 'tokentokentoken' }).expect(200);
  const key = did('PUT', '/api/sessions/default').body.config.webhooks.at(-1).customHeaders[0].value;
  let n = 0;
  const say = async (body, extra = {}) => {
    calls = [];
    await request(app).post('/api/ingest/whatsapp').set('x-api-key', key)
      .send({ event: 'message', payload: { id: `m${n += 1}`, from: '923009998888@c.us', body, timestamp: Date.now() / 1000, ...extra } }).expect(200);
    return did('POST', '/api/sendText')?.body.text;
  };
  expect(await say('can you help me with something')).toMatch(/Welcome to A[\s\S]*1 - Menu/);
  expect(await say('are you there')).toBeUndefined();
  expect(await say('1')).toMatch(/menu/i);
  expect(await say('any deals?')).toMatch(/no deals/);
  expect(await say('3')).toBe('You have 0 loyalty points.');
  expect(await say('menu', { timestamp: Date.now() / 1000 - 600 })).toBeUndefined();
  expect(await say('menu', { id: 'm3' })).toBeUndefined();
  expect(await say('4')).toMatch(/team will reply/);
  expect(await say('menu')).toBeUndefined();
  expect(await say('bot')).toMatch(/Welcome/);
  expect(await say('STOP')).toMatch(/no longer/);
});

test('ingest requires an API key', () => request(app).post('/api/ingest/whatsapp').send({}).expect(401));
