process.env.JWT_SECRET = 'test';
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const channels = require('../src/channels');

let mongod, send;
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await mongoose.syncIndexes();
  process.env.SMTP_HOST = 'smtp.test';
  send = jest.spyOn(channels, 'send').mockResolvedValue();
});
afterAll(async () => { delete process.env.SMTP_HOST; send.mockRestore(); await mongoose.disconnect(); await mongod.stop(); });

const post = (path, body) => request(app).post(`/api/auth/${path}`).send(body);
const lastCode = () => send.mock.calls.at(-1)[1].text.match(/\d{6}/)[0];
const other = (code) => (code === '000000' ? '111111' : '000000');

test('an account is created only with the emailed code', async () => {
  const account = { restaurantName: 'Verify Cafe', email: 'new@x.com', password: 'password123' };
  expect((await post('register-restaurant', account)).status).toBe(400);

  expect((await post('send-code', { email: 'New@x.com' })).body).toEqual({ required: true });
  const code = lastCode();
  expect((await post('send-code', { email: 'new@x.com' })).status).toBe(429);
  expect((await post('register-restaurant', { ...account, code: other(code) })).status).toBe(400);
  expect((await post('register-restaurant', { ...account, code })).status).toBe(201);
  expect((await post('send-code', { email: 'new@x.com' })).status).toBe(409);
});

test('five wrong guesses kill the code, even for the right code', async () => {
  await post('send-code', { email: 'boss@x.com' });
  const code = lastCode();
  const account = { restaurantName: 'Guess Cafe', email: 'boss@x.com', password: 'password12345' };
  for (let i = 0; i < 5; i++) await post('register-restaurant', { ...account, code: other(code) });
  expect((await post('register-restaurant', { ...account, code })).status).toBe(400);
});

test('nobody can sign up as Super Admin over the web', async () => {
  expect((await post('register-admin', { email: 'x@x.com', password: 'password12345' })).status).toBe(404);
});
