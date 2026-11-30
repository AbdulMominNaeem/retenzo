process.env.JWT_SECRET = 'test-secret';
jest.setTimeout(60000);
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const app = require('../src/app');

let mongod;
let token;
const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await mongoose.syncIndexes();
  const registration = await request(app).post('/api/auth/register-restaurant').send({
    restaurantName: 'Scanner Cafe', email: 'scanner@x.com', password: 'password123', mode: 'builtin_pos',
  });
  token = registration.body.token;
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

test('menu supports rich fields and barcode lookup', async () => {
  const created = await request(app).post('/api/menu').set(auth()).send({
    name: 'Iced Latte', description: 'Espresso with cold milk', price: 4.5,
    category: 'Drinks', barcode: '1234567890123', sku: 'DRINK-001', taxRate: 8,
    trackStock: true, stock: 10,
  });
  expect(created.status).toBe(201);

  const lookedUp = await request(app).get('/api/menu/lookup?barcode=1234567890123').set(auth());
  expect(lookedUp.status).toBe(200);
  expect(lookedUp.body.name).toBe('Iced Latte');
});

test('POS scans a barcode and tracks stock and totals', async () => {
  const item = await request(app).get('/api/pos/barcode/1234567890123').set(auth());
  expect(item.status).toBe(200);

  const order = await request(app).post('/api/pos/orders').set(auth()).send({
    items: [{ barcode: '1234567890123', qty: 2 }],
    customer: { name: 'Mina', email: 'mina@x.com' },
    paymentMethod: 'card', discount: { type: 'percent', value: 10 },
  });
  expect(order.status).toBe(201);
  expect(order.body.subtotal).toBe(9);
  expect(order.body.discount).toBe(0.9);
  expect(order.body.total).toBeCloseTo(8.748);

  const updated = await request(app).get('/api/menu/lookup?barcode=1234567890123').set(auth());
  expect(updated.body.stock).toBe(8);
});

test('automation presets provide quick setup', async () => {
  const presets = await request(app).get('/api/automations/presets').set(auth());
  expect(presets.status).toBe(200);
  expect(presets.body.map((preset) => preset.id)).toContain('welcome');

  const created = await request(app).post('/api/automations/quick-create').set(auth()).send({
    preset: 'welcome', name: 'Easy welcome', channel: 'email',
  });
  expect(created.status).toBe(201);
  expect(created.body.trigger.type).toBe('first_visit');
});
