process.env.JWT_SECRET = 'test-secret';
jest.setTimeout(60000);
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const app = require('../src/app');
const Customer = require('../src/models/Customer');
const { runWithTenant, runAsSystem } = require('../src/plugins/tenantScope');

let mongod, A, B, custA;
const reg = (name) => request(app).post('/api/auth/register-restaurant')
  .send({ restaurantName: name, email: `${name}@x.com`, password: 'password123' });
const auth = (t) => ({ Authorization: `Bearer ${t}` });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Customer.init();
  A = (await reg('alpha')).body;
  B = (await reg('bravo')).body;
  custA = (await request(app).post('/api/customers').set(auth(A.token))
    .send({ name: 'Ann', email: 'ann@x.com' })).body;
});
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });

test('owner sees own customers', async () => {
  const r = await request(app).get('/api/customers').set(auth(A.token));
  expect(r.body.total).toBe(1);
});
test('other restaurant lists nothing', async () => {
  const r = await request(app).get('/api/customers').set(auth(B.token));
  expect(r.body.total).toBe(0);
});
test("other restaurant can't read by id", async () => {
  const r = await request(app).get(`/api/customers/${custA._id}`).set(auth(B.token));
  expect(r.status).toBe(404);
});
test("other restaurant can't update or delete", async () => {
  const u = await request(app).patch(`/api/customers/${custA._id}`).set(auth(B.token)).send({ name: 'Hacked' });
  const d = await request(app).delete(`/api/customers/${custA._id}`).set(auth(B.token));
  expect([u.status, d.status]).toEqual([404, 404]);
  const still = await request(app).get(`/api/customers/${custA._id}`).set(auth(A.token));
  expect(still.body.name).toBe('Ann');
});
test("a forged restaurantId in the query can't escape the scope", async () => {
  const rows = await runWithTenant(B.restaurant.id, () => Customer.find({ restaurantId: A.restaurant.id }));
  expect(rows).toHaveLength(0);
});
test('cross-tenant write is blocked', async () => {
  await expect(runWithTenant(B.restaurant.id, () =>
    Customer.create({ email: 'z@x.com', restaurantId: A.restaurant.id }))).rejects.toThrow(/Cross-tenant/);
});
test('queries without tenant context throw', async () => {
  await expect(Customer.find()).rejects.toThrow(/Tenant context missing/);
});
test('explicit system bypass works', async () => {
  expect(await runAsSystem(() => Customer.countDocuments())).toBe(1);
});
test('requests without a token are rejected', async () => {
  expect((await request(app).get('/api/customers')).status).toBe(401);
});
