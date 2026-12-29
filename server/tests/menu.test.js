process.env.JWT_SECRET = 'test';
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const { PICTURES } = require('../src/services/starterMenu');

let mongod, owner, staff;
const as = (token) => (method, url, body) => request(app)[method](url).set({ Authorization: `Bearer ${token}` }).send(body);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await mongoose.syncIndexes();
  owner = as((await request(app).post('/api/auth/register-restaurant').send({ restaurantName: 'Bean', email: 'bean@x.com', password: 'password123', mode: 'builtin_pos' })).body.token);
  await owner('post', '/api/staff', { email: 'till@x.com', password: 'password123' });
  staff = as((await request(app).post('/api/auth/login').send({ email: 'till@x.com', password: 'password123' })).body.token);
});
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });

test('a new till starts with a pictured menu, and removed items stay removed', async () => {
  const menu = (await staff('get', '/api/menu')).body;
  expect(menu).toHaveLength(PICTURES.length);
  expect(new Set(menu.map((m) => m.barcode)).size).toBe(menu.length);
  for (const p of PICTURES) expect(fs.existsSync(path.join(__dirname, '../../client/public/menu', `${p}.png`))).toBe(true);
  expect((await staff('get', `/api/pos/barcode/${menu[0].barcode}`)).body.name).toBe(menu[0].name);

  await owner('delete', `/api/menu/${menu[0]._id}`);
  expect((await staff('get', '/api/menu')).body).toHaveLength(PICTURES.length - 1);
  expect((await owner('post', '/api/menu/starter')).body.added).toBe(1);
});

test('items without a barcode can be added one after another', async () => {
  for (const name of ['Waffle', 'Crepe']) expect((await owner('post', '/api/menu', { name, price: 500 })).status).toBe(201);
  expect((await owner('post', '/api/menu', { name: 'Bad', price: 1, imageUrl: 'javascript:alert(1)' })).status).toBe(400);
});

test('owners manage categories; staff only use them', async () => {
  expect((await staff('post', '/api/menu/categories', { name: 'Specials' })).status).toBe(403);
  expect((await owner('post', '/api/menu/categories', { name: 'Specials' })).body).toContain('Specials');
  expect((await owner('post', '/api/menu/categories', { name: 'specials' })).status).toBe(409);
  expect((await staff('get', '/api/menu/categories')).body).toContain('Specials');
  expect((await owner('delete', '/api/menu/categories/Coffee')).status).toBe(409);
  expect((await owner('delete', '/api/menu/categories/Specials')).body).not.toContain('Specials');
});

test('POS orders earn points that show in the customer list, and cancelling takes them back', async () => {
  const item = (await staff('get', '/api/menu')).body[0];
  const order = (await staff('post', '/api/pos/orders', { items: [{ menuItemId: item._id, qty: 1 }], customer: { phone: '03004445555' } })).body;
  const points = async () => (await owner('get', '/api/customers?q=03004445555')).body.items[0].loyalty.points;
  expect(await points()).toBe(5);
  const customer = (await owner('get', '/api/customers?q=03004445555')).body.items[0];
  const second = (await staff('post', '/api/pos/orders', { items: [{ menuItemId: item._id, qty: 1 }], customer: { phone: '03004445555' } })).body;
  const log = async () => (await staff('get', `/api/customers/${customer._id}/points`)).body;
  expect((await log()).map((e) => [e.code, e.earned, e.balance])).toEqual([[second.code, 5, 10], [order.code, 5, 5]]);

  const active = async () => (await staff('get', '/api/orders?status=active')).body.items.map((o) => o.code);
  expect(await active()).toEqual([second.code, order.code]);
  await staff('patch', `/api/pos/orders/${order._id}/status`, { status: 'cancelled' });
  expect(await active()).toEqual([second.code]);
  expect(await points()).toBe(5);
  expect((await log())[1]).toMatchObject({ cancelled: true, earned: 0, balance: 0 });
});

test('a confirmed order comes with the loyalty card to show, or the QR to get one', async () => {
  const item = (await staff('get', '/api/menu')).body[0];
  const place = async (customer) => (await staff('post', '/api/pos/orders', { items: [{ menuItemId: item._id, qty: 1 }], customer })).body.card;
  expect(await place({ phone: '03006667777' })).toBeNull(); // the stamp card is off
  await owner('put', '/api/loyalty/settings', { loyalty: { enabled: true } });
  expect(await place({ email: 'card@guest.com' })).toMatchObject({ path: expect.stringMatching(/^\/card\/[^/]+\/.{20,}$/), stamps: 1 });
  expect(await place()).toEqual({ joinPath: expect.stringMatching(/^\/join\//) });
});

