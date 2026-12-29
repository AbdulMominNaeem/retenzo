process.env.JWT_SECRET = 'test-secret';
jest.setTimeout(60000);
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Restaurant = require('../src/models/Restaurant');
const Order = require('../src/models/Order');
const { runAsSystem, runWithTenant } = require('../src/plugins/tenantScope');

let mongod, superToken;
const auth = () => ({ Authorization: `Bearer ${superToken}` });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await mongoose.syncIndexes();
  await User.create({
    email: 'super@retenzo.local',
    role: 'superadmin',
    passwordHash: await bcrypt.hash('superpassword', 12),
  });
  const login = await request(app).post('/api/auth/login').send({ email: 'super@retenzo.local', password: 'superpassword' });
  superToken = login.body.token;
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

test('super admin creates and lists restaurants', async () => {
  const created = await request(app).post('/api/admin/restaurants').set(auth()).send({
    name: 'Central Bistro', slug: 'central-bistro', mode: 'builtin_pos',
    owner: { email: 'owner@central.com', password: 'ownerpassword' },
  });
  expect(created.status).toBe(201);
  expect(created.body.owner.email).toBe('owner@central.com');

  const detail = await request(app).get(`/api/admin/restaurants/${created.body._id}`).set(auth());
  expect(detail.status).toBe(200);
  expect(detail.body.users).toHaveLength(1);
  expect(detail.body.usage).toBeDefined();

  const list = await request(app).get('/api/admin/restaurants?q=Central').set(auth());
  expect(list.status).toBe(200);
  expect(list.body).toHaveLength(1);
});

test('super admin manages users and restaurant status', async () => {
  const created = await request(app).post('/api/admin/restaurants').set(auth()).send({ name: 'Harbor Cafe' });
  expect(created.status).toBe(201);

  const user = await request(app).post(`/api/admin/restaurants/${created.body._id}/users`).set(auth()).send({
    email: 'staff@harbor.com', password: 'staffpassword', role: 'staff',
  });
  expect(user.status).toBe(201);

  const updatedUser = await request(app).patch(`/api/admin/users/${user.body.id}`).set(auth()).send({ role: 'owner' });
  expect(updatedUser.status).toBe(200);
  expect(updatedUser.body.role).toBe('owner');

  const suspended = await request(app).delete(`/api/admin/restaurants/${created.body._id}`).set(auth()).send({ reason: 'Payment overdue' });
  expect(suspended.status).toBe(200);
  expect(suspended.body.status).toBe('suspended');

  const reactivated = await request(app).post(`/api/admin/restaurants/${created.body._id}/reactivate`).set(auth());
  expect(reactivated.status).toBe(200);
  expect(reactivated.body.status).toBe('active');
});

test('admin dashboard revenue rollup and details', async () => {
  const report = await request(app).get('/api/admin/dashboard/revenue').set(auth());
  expect(report.status).toBe(200);
  expect(report.body.totalRevenue).toBeDefined();
  expect(report.body.restaurants).toBeInstanceOf(Array);
  expect(report.body.restaurants[0]).toHaveProperty('name');
  expect(report.body.restaurants[0]).toHaveProperty('revenue');
});

test('admin dashboard shows all restaurant revenue and stats', async () => {
  const first = await runAsSystem(() => Restaurant.findOne({ name: 'Central Bistro' }));
  const second = await runAsSystem(() => Restaurant.findOne({ name: 'Harbor Cafe' }));
  await runWithTenant(first._id, () => Order.create({ source: 'builtin_pos', total: 125, status: 'completed', placedAt: new Date() }));
  await runWithTenant(second._id, () => Order.create({ source: 'builtin_pos', total: 75, status: 'completed', placedAt: new Date() }));

  const dashboard = await request(app).get('/api/dashboard?period=30d').set(auth());
  expect(dashboard.status).toBe(200);
  expect(dashboard.body.admin).toBe(true);
  expect(dashboard.body.revenue).toBe(200);
  expect(dashboard.body.orders).toBe(2);
  expect(dashboard.body.restaurantRows).toHaveLength(2);

  const owner = await runAsSystem(() => User.findOne({ email: 'owner@central.com' }));
  const ownerLogin = await request(app).post('/api/auth/login').send({ email: 'owner@central.com', password: 'ownerpassword' });
  const ownerDashboard = await request(app).get('/api/dashboard?period=30d').set({ Authorization: `Bearer ${ownerLogin.body.token}` });
  expect(ownerDashboard.status).toBe(200);
  expect(ownerDashboard.body.restaurant.name).toBe('Central Bistro');
  expect(ownerDashboard.body.revenue).toBe(125);
  expect(ownerDashboard.body.orders).toBe(1);
});

test('built-in dashboard is available in browser', async () => {
  const dashboard = await request(app).get('/dashboard');
  expect(dashboard.status).toBe(200);
  expect(dashboard.text).toContain('Retenzo Dashboard');
});

test('super admin deletes a business with everything in it, only when the name is typed', async () => {
  const made = await request(app).post('/api/admin/restaurants').set(auth()).send({ name: 'Gone Cafe', owner: { email: 'gone@x.com', password: 'ownerpassword' } });
  const login = () => request(app).post('/api/auth/login').send({ email: 'gone@x.com', password: 'ownerpassword' });
  const owner = (await login()).body.token;
  await request(app).post('/api/customers').set({ Authorization: `Bearer ${owner}` }).send({ name: 'Sam', phone: '03001112222' });
  const url = `/api/admin/restaurants/${made.body._id}/delete`;

  expect((await request(app).post(url).set(auth()).send({ confirmName: 'wrong' })).status).toBe(400);
  expect((await request(app).post(url).set(auth()).send({ confirmName: 'gone cafe' })).status).toBe(204);
  expect((await login()).status).toBe(401);
  const Customer = require('../src/models/Customer');
  const { runAsSystem } = require('../src/plugins/tenantScope');
  expect(await runAsSystem(() => Customer.countDocuments({ restaurantId: made.body._id }))).toBe(0);
});

test('a Super Admin can delete other Super Admins, never themselves', async () => {
  const other = await request(app).post('/api/admin/admins').set(auth()).send({ email: 'second@x.com', password: 'password12345' });
  const me = (await request(app).get('/api/auth/me').set(auth())).body.user.id;
  expect((await request(app).delete(`/api/admin/users/${me}`).set(auth())).status).toBe(400);
  expect((await request(app).delete(`/api/admin/users/${other.body.id}`).set(auth())).status).toBe(204);
});

