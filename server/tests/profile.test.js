process.env.JWT_SECRET = 'test';
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const bcrypt = require('bcryptjs');
const User = require('../src/models/User');

let mongod;
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await mongoose.syncIndexes();
});
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });

const as = (token) => (method, url, body) => request(app)[method](url).set('Authorization', `Bearer ${token}`).send(body);

test('people edit their own account; a password change signs out old sessions', async () => {
  const reg = await request(app).post('/api/auth/register-restaurant').send({ restaurantName: 'Prof Cafe', email: 'p@x.com', password: 'password123' });
  const owner = as(reg.body.token);
  expect((await owner('patch', '/api/profile', { name: 'Mo', phone: '123', role: 'superadmin' })).body).toEqual({ email: 'p@x.com', role: 'owner', name: 'Mo', phone: '123' });
  expect((await owner('patch', '/api/profile/restaurant', { name: 'New Name' })).status).toBe(204);
  expect((await owner('post', '/api/profile/email', { email: 'q@x.com', current: 'wrong' })).status).toBe(400);
  expect((await owner('post', '/api/profile/email', { email: 'q@x.com', current: 'password123' })).body.email).toBe('q@x.com');

  await new Promise((r) => setTimeout(r, 1100));
  const changed = await owner('post', '/api/profile/password', { current: 'password123', password: 'password456' });
  expect(changed.status).toBe(200);
  expect((await owner('get', '/api/profile')).status).toBe(401);
  expect((await as(changed.body.token)('get', '/api/profile')).status).toBe(200);
});

test('staff cannot rename the restaurant', async () => {
  const reg = await request(app).post('/api/auth/register-restaurant').send({ restaurantName: 'Two', email: 't@x.com', password: 'password123' });
  await as(reg.body.token)('post', '/api/staff', { email: 's@x.com', password: 'password123' });
  const staff = await request(app).post('/api/auth/login').send({ email: 's@x.com', password: 'password123' });
  expect((await as(staff.body.token)('patch', '/api/profile/restaurant', { name: 'Mine' })).status).toBe(403);
});

test('Super Admin plans switch services off on the server, not only in the menu', async () => {
  const reg = await request(app).post('/api/auth/register-restaurant').send({ restaurantName: 'Plan Cafe', email: 'plan@x.com', password: 'password123' });
  await User.create({ email: 'root@x.com', role: 'superadmin', passwordHash: await bcrypt.hash('password12345', 4) });
  const admin = await request(app).post('/api/auth/login').send({ email: 'root@x.com', password: 'password12345' });
  const boss = as(admin.body.token);
  const owner = as(reg.body.token);
  await owner('put', '/api/loyalty/settings', { loyalty: { enabled: true } });
  expect((await request(app).get('/api/public/plan-cafe')).status).toBe(200);

  const id = reg.body.restaurant.id;
  const basic = await boss('patch', `/api/admin/restaurants/${id}`, { plan: 'basic' });
  expect(basic.body.services.automations).toBe(false);
  expect((await owner('get', '/api/automations')).status).toBe(403);
  expect((await owner('get', '/api/loyalty/settings')).status).toBe(200);

  const off = await boss('patch', `/api/admin/restaurants/${id}`, { services: { loyalty: false } });
  expect(off.body.plan).toBe('custom');
  expect((await request(app).get('/api/public/plan-cafe')).status).toBe(404);
  expect((await owner('get', '/api/loyalty/settings')).status).toBe(403);
  expect((await owner('patch', `/api/admin/restaurants/${id}`, { plan: 'pro' })).status).toBe(403);
});
