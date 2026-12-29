process.env.JWT_SECRET = 'test';
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');

let mongod, token, fetchSpy;
let state = 'TRACKER_STARTED';
let paisa = 250000;
const reply = (data) => ({ ok: true, json: async () => ({ data }) });
const owner = (method, url, body) => request(app)[method](url).set({ Authorization: `Bearer ${token}` }).send(body);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await mongoose.syncIndexes();
  token = (await request(app).post('/api/auth/register-restaurant').send({ restaurantName: 'Pay Cafe', email: 'pay@x.com', password: 'password123' })).body.token;
  fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
    if (url.includes('/order/payments/v3/')) return reply({ tracker: { token: 'track_1' } });
    if (url.includes('/passport/')) return reply('passport-token');
    return reply({ state, purchase_totals: { quote_amount: { currency: 'PKR', amount: paisa } } });
  });
});
afterAll(async () => { fetchSpy.mockRestore(); await mongoose.disconnect(); await mongod.stop(); });

test('nothing is for sale until keys and a price are set', async () => {
  expect((await owner('get', '/api/billing')).body.enabled).toBe(false);
  expect((await owner('post', '/api/billing/checkout', { plan: 'basic' })).status).toBe(400);
});

test('the plan changes only when Safepay confirms the full amount, and only once', async () => {
  Object.assign(process.env, { SAFEPAY_API_KEY: 'sec_public', SAFEPAY_SECRET_KEY: 'secret', PLAN_PRICE_BASIC: '2500', BASE_URL: 'https://app.test' });

  const checkout = await owner('post', '/api/billing/checkout', { plan: 'basic' });
  const url = new URL(checkout.body.url);
  expect(url.host).toBe('sandbox.api.getsafepay.com');
  expect(url.searchParams.get('tracker')).toBe('track_1');
  expect(url.searchParams.get('redirect_url')).toBe('https://app.test/api/pay/return');
  expect(JSON.parse(fetchSpy.mock.calls[0][1].body)).toMatchObject({ amount: 250000, currency: 'PKR', merchant_api_key: 'sec_public' });
  expect(checkout.body.url).not.toContain('secret');

  expect((await owner('get', '/api/billing')).body.paidUntil).toBeNull(); // not paid yet
  state = 'TRACKER_ENDED'; paisa = 100;
  expect((await owner('get', '/api/billing')).body.paidUntil).toBeNull(); // wrong amount
  paisa = 250000;
  const paid = (await owner('get', '/api/billing')).body;
  expect(paid.plan).toBe('basic');
  expect(paid.payments).toHaveLength(1);
  expect((await owner('get', '/api/billing')).body.paidUntil).toBe(paid.paidUntil);
  expect((await owner('get', '/api/automations')).status).toBe(403); // not part of Basic

  const back = await request(app).post('/api/pay/return');
  expect([back.status, back.headers.location]).toEqual([303, 'https://app.test/dashboard/billing']);
});

test('staff cannot see or make payments', async () => {
  await owner('post', '/api/staff', { email: 'till@x.com', password: 'password123' });
  const staff = (await request(app).post('/api/auth/login').send({ email: 'till@x.com', password: 'password123' })).body.token;
  expect((await request(app).get('/api/billing').set({ Authorization: `Bearer ${staff}` })).status).toBe(403);
});
