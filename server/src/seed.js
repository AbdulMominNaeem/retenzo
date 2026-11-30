// Creates the Super Admin and a complete, reproducible demo environment: npm run seed
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const Restaurant = require('./models/Restaurant');
const Customer = require('./models/Customer');
const MenuItem = require('./models/MenuItem');
const Order = require('./models/Order');
const Automation = require('./models/Automation');
const MessageLog = require('./models/MessageLog');
const AuditLog = require('./models/AuditLog');
const Deal = require('./models/Deal');
const { runWithTenant, runAsSystem } = require('./plugins/tenantScope');

const DEMO_RESTAURANTS = [
  { name: 'Ash & Oak', slug: 'ash-and-oak', mode: 'builtin_pos', status: 'active', email: 'owner@ashandoak.demo', password: 'AshAndOak123!' },
  { name: 'Harbor & Hearth', slug: 'harbor-hearth', mode: 'builtin_pos', status: 'active', email: 'owner@harbor.demo', password: 'Harbor123!' },
  { name: 'Saffron Table', slug: 'saffron-table', mode: 'external_pos', status: 'active', email: 'owner@saffron.demo', password: 'Saffron123!' },
  { name: 'North Pier Cafe', slug: 'north-pier-cafe', mode: 'automation_only', status: 'active', email: 'owner@northpier.demo', password: 'NorthPier123!' },
  { name: 'Demo Suspended Bistro', slug: 'demo-suspended-bistro', mode: 'builtin_pos', status: 'suspended', email: 'owner@suspended.demo', password: 'Suspended123!' },
];

const menus = {
  'Harbor & Hearth': [
    ['Harbor Burger', 'Aged cheddar, caramelized onion, house sauce', 14.5, 'Mains', 'HH-101'],
    ['Atlantic Fish & Chips', 'Beer-battered cod, fries, lemon tartar', 18, 'Mains', 'HH-102'],
    ['Cedar Caesar', 'Romaine, parmesan, sourdough crumb', 11, 'Starters', 'HH-201'],
    ['Lemon Cheesecake', 'Vanilla cream, citrus curd', 8.5, 'Desserts', 'HH-301'],
    ['Sparkling Lavender', 'House soda, lemon, lavender', 5, 'Drinks', 'HH-401'],
  ],
  'Saffron Table': [
    ['Saffron Chicken', 'Turmeric rice, roasted tomato, yogurt', 21, 'Mains', 'ST-101'],
    ['Spiced Lamb Bowl', 'Lamb, hummus, cucumber, herbs', 19.5, 'Mains', 'ST-102'],
    ['Mezze Board', 'Hummus, labneh, olives, warm pita', 16, 'Starters', 'ST-201'],
    ['Pistachio Baklava', 'Honey, walnut, orange blossom', 9, 'Desserts', 'ST-301'],
    ['Mint Lemonade', 'Fresh mint, lemon, sparkling water', 6, 'Drinks', 'ST-401'],
  ],
  'North Pier Cafe': [
    ['North Pier Breakfast', 'Eggs, sourdough, greens, potato', 15, 'Breakfast', 'NP-101'],
    ['Market Avocado Toast', 'Avocado, radish, herbs, seeds', 13, 'Breakfast', 'NP-102'],
    ['Tomato Soup', 'Roasted tomato, basil cream', 9, 'Starters', 'NP-201'],
    ['Cloud Pancakes', 'Maple, berries, whipped butter', 12, 'Desserts', 'NP-301'],
    ['Cold Brew', 'Slow steeped, orange zest', 5.5, 'Drinks', 'NP-401'],
  ],
  'Demo Suspended Bistro': [
    ['Suspended Steak', 'Herb butter and seasonal vegetables', 24, 'Mains', 'SB-101'],
    ['Garden Pasta', 'Tomato, basil, parmesan', 17, 'Mains', 'SB-102'],
    ['House Salad', 'Greens, pear, walnuts', 12, 'Starters', 'SB-201'],
  ],
  'Ash & Oak': [
    ['Ember-Grilled Ribeye', 'Charred shallot, smoked jus, rosemary potato', 32, 'Mains', 'AO-101'],
    ['Truffle Forest Pasta', 'Wild mushroom, pecorino, black truffle', 26, 'Mains', 'AO-102'],
    ['Oak-Smoked Salmon', 'Cucumber, dill, crème fraîche, rye crisp', 24, 'Mains', 'AO-103'],
    ['Burrata & Roasted Peach', 'Basil oil, aged balsamic, hazelnut', 18, 'Starters', 'AO-201'],
    ['Fire-Roasted Carrots', 'Whipped feta, pistachio, orange', 15, 'Starters', 'AO-202'],
    ['Dark Chocolate Tart', 'Salted caramel, cocoa nib, cream', 12, 'Desserts', 'AO-301'],
    ['Vanilla Bean Panna Cotta', 'Seasonal berries, almond crunch', 11, 'Desserts', 'AO-302'],
    ['Smoked Old Fashioned', 'Bourbon, bitters, maple, orange', 16, 'Drinks', 'AO-401'],
    ['Sparkling Rose Spritz', 'Rose, aperitif, soda, citrus', 10, 'Drinks', 'AO-402'],
  ],
};

(async () => {
  try {
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
    if (!mongoUri) throw new Error('MONGODB_URI is required');
    await mongoose.connect(mongoUri);

    const email = (process.env.SUPERADMIN_EMAIL || 'admin@retenzo.local').trim().toLowerCase();
    const pw = process.env.SUPERADMIN_PASSWORD || 'change-this-password';
    if (pw.length < 10) throw new Error('SUPERADMIN_PASSWORD must be at least 10 characters');
    const passwordHash = await bcrypt.hash(pw, 12);
    const superAdmin = await User.findOne({ role: 'superadmin' });
    if (superAdmin) {
      superAdmin.email = email;
      superAdmin.passwordHash = passwordHash;
      await superAdmin.save();
      console.log('Super Admin updated:', email);
    } else {
      await User.create({ email, role: 'superadmin', passwordHash });
      console.log('Super Admin created:', email);
    }

    for (const seed of DEMO_RESTAURANTS) {
      let restaurant = await Restaurant.findOne({ slug: seed.slug });
      if (!restaurant) {
        restaurant = await Restaurant.create({ name: seed.name, slug: seed.slug, mode: seed.mode, status: seed.status, channels: { email: { enabled: true }, whatsapp: { enabled: seed.mode !== 'automation_only' }, sms: { enabled: false } } });
      } else {
        restaurant.name = seed.name; restaurant.mode = seed.mode; restaurant.status = seed.status; await restaurant.save();
      }

      let owner = await User.findOne({ restaurantId: restaurant._id, role: 'owner' });
      if (!owner) {
        owner = await User.create({ email: seed.email, role: 'owner', restaurantId: restaurant._id, passwordHash: await bcrypt.hash(seed.password, 12) });
      } else {
        owner.email = seed.email; owner.passwordHash = await bcrypt.hash(seed.password, 12); await owner.save();
      }
      await User.updateOne({ email: `staff@${seed.slug}.demo`, role: 'staff' }, { $setOnInsert: { passwordHash: await bcrypt.hash('Staff123!', 12), restaurantId: restaurant._id } }, { upsert: true });

      await runWithTenant(restaurant._id, async () => {
        await Promise.all([Customer.deleteMany({}), MenuItem.deleteMany({}), Order.deleteMany({}), Automation.deleteMany({}), MessageLog.deleteMany({})]);

        const menuRows = menus[seed.name].map(([name, description, price, category, sku], index) => ({
          name, description, price, category, sku, barcode: `DEMO${sku}`, taxRate: 8,
          trackStock: true, stock: 60 - index * 7, lowStockAlert: 8,
          modifiers: seed.name === 'Ash & Oak'
            ? (name.includes('Pasta') ? [{ name: 'Extra truffle', price: 6 }, { name: 'Add chicken', price: 8 }] : name.includes('Ribeye') ? [{ name: 'Pepper sauce', price: 4 }, { name: 'Bone marrow butter', price: 5 }] : name.includes('Rose') || name.includes('Old Fashioned') ? [{ name: 'Double pour', price: 6 }] : [])
            : (name.includes('Burger') ? [{ name: 'Extra cheese', price: 1.5 }, { name: 'Bacon', price: 2.5 }] : []),
          available: true, active: true, sortOrder: index,
        }));
        const menu = await MenuItem.insertMany(menuRows);

        const customerCount = seed.name === 'Ash & Oak' ? 25 : 10;
        const ashFirstNames = ['Olivia', 'William', 'Emma', 'James', 'Amelia', 'Henry', 'Isabella', 'Lucas', 'Mia', 'Benjamin', 'Charlotte', 'Ethan', 'Harper', 'Alexander', 'Evelyn', 'Daniel', 'Sofia', 'Matthew', 'Camila', 'Leo', 'Luna', 'Jack', 'Aria', 'Samuel', 'Nora'];
        const ashLastNames = ['Anderson', 'Bennett', 'Carter', 'Davis', 'Edwards', 'Foster', 'Gray', 'Harris', 'Irwin', 'Johnson', 'Kim', 'Lewis', 'Miller', 'Nelson', 'Owens', 'Parker', 'Quinn', 'Reed', 'Stone', 'Taylor', 'Underwood', 'Vega', 'White', 'Young', 'Zimmer'];
        const baseFirstNames = ['Avery', 'Noah', 'Mia', 'Ethan', 'Sophia', 'Leo', 'Chloe', 'Mateo', 'Layla', 'Jack'];
        const baseLastNames = ['Chen', 'Williams', 'Garcia', 'Patel', 'Morgan', 'Brown', 'Khan', 'Nguyen', 'Martin', 'Rivera'];
        const customers = await Customer.insertMany(Array.from({ length: customerCount }, (_, i) => {
          const firstNames = seed.name === 'Ash & Oak' ? ashFirstNames : baseFirstNames;
          const lastNames = seed.name === 'Ash & Oak' ? ashLastNames : baseLastNames;
          const visits = i === 0 ? 12 : i < 5 ? 5 + i : i < 14 ? 3 : i < 21 ? 2 : 1;
          const totalSpend = Math.round(visits * (seed.name === 'Ash & Oak' ? 28 + i * 2.5 : 18 + i * 3.25));
          const lastVisit = new Date(); lastVisit.setDate(lastVisit.getDate() - i * (seed.name === 'Ash & Oak' ? 2 : 3));
          const firstVisit = new Date(lastVisit); firstVisit.setDate(firstVisit.getDate() - visits * 11);
          return {
            name: `${firstNames[i % firstNames.length]} ${lastNames[i % lastNames.length]}`,
            email: `${firstNames[i % firstNames.length].toLowerCase()}.${lastNames[i % lastNames.length].toLowerCase()}@${seed.slug}.demo`,
            phone: `+1555${String(100100 + i).padStart(6, '0')}`,
            birthday: new Date(1990 + (i % 12), i % 12, 5 + i),
            consent: { email: i !== 9 && i !== 24, whatsapp: i % 3 !== 1, sms: i % 2 === 0 },
            tags: i < 6 ? ['vip', 'loyal'] : i < 18 ? ['repeat'] : ['new'],
            source: seed.mode === 'automation_only' ? 'manual' : (seed.mode === 'external_pos' ? 'external_pos' : 'builtin_pos'),
            stats: { visits, totalSpend, firstVisitAt: firstVisit, lastVisitAt: lastVisit },
            loyalty: { points: i === 0 ? 45 : i < 6 ? 20 + i * 5 : 5 + i * 2, lifetimeEarned: visits * 5, lifetimeRedeemed: i < 6 ? i * 10 : 0 },
          };
        }));

        const paymentMethods = ['card', 'cash', 'mobile'];
        const orderCount = seed.name === 'Ash & Oak' ? 90 : 24;
        const orders = [];
        for (let i = 0; i < orderCount; i++) {
          const customer = customers[i % customers.length];
          const itemA = menu[i % menu.length];
          const itemB = menu[(i + 2) % menu.length];
          const qtyA = 1 + (i % 2);
          const qtyB = i % 3 === 0 ? 1 : 0;
          const lines = [{ menuItemId: itemA._id, name: itemA.name, qty: qtyA, price: itemA.price, taxRate: itemA.taxRate }, ...(qtyB ? [{ menuItemId: itemB._id, name: itemB.name, qty: qtyB, price: itemB.price, taxRate: itemB.taxRate }] : [])];
          const subtotal = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
          const discount = i % 7 === 0 ? 3 : 0;
          const tax = (subtotal - discount) * 0.08;
          const placedAt = new Date(); placedAt.setDate(placedAt.getDate() - (i % 30)); placedAt.setHours(11 + (i % 10), (i * 7) % 60);
          orders.push({
            customerId: customer._id,
            source: seed.mode === 'automation_only' ? 'manual' : (seed.mode === 'external_pos' ? 'external_pos' : 'builtin_pos'),
            code: `R${String(i + 1001).padStart(4, '0')}`,
            externalId: seed.mode === 'external_pos' ? `POS-${seed.slug}-${i + 1}` : undefined,
            items: lines, subtotal, discount, tax, total: subtotal - discount + tax,
            status: i % 11 === 0 ? 'cancelled' : 'completed', paymentMethod: paymentMethods[i % paymentMethods.length], placedAt,
          });
        }
        await Order.insertMany(orders);

        await Automation.insertMany([
          { name: 'Welcome new customer', trigger: { type: 'first_visit', days: 0 }, channel: 'email', delayMinutes: 60, capHours: 24, template: { subject: 'Welcome to ' + seed.name, body: 'Hi {{name}}, thanks for visiting {{restaurant}}!' }, active: true },
          { name: 'Bring back lapsed guests', trigger: { type: 'inactive', days: 30 }, channel: 'sms', delayMinutes: 0, capHours: 72, template: { subject: '', body: 'We miss you at ' + seed.name + '! Come back soon.' }, active: true },
          { name: 'VIP spend reward', trigger: { type: 'spend_threshold', amount: 250 }, channel: 'email', delayMinutes: 0, capHours: 168, template: { subject: 'A special thank-you', body: 'Thanks for being a valued guest at ' + seed.name + '.' }, active: true },
        ]);

        const messageCount = seed.name === 'Ash & Oak' ? 18 : 7;
        await MessageLog.insertMany(customers.slice(0, messageCount).map((customer, i) => ({
          customerId: customer._id,
          channel: i % 3 === 0 ? 'email' : i % 3 === 1 ? 'sms' : 'whatsapp',
          status: i === 6 ? 'failed' : i === 5 ? 'skipped' : 'sent',
          runAt: new Date(Date.now() - i * 86400000),
          sentAt: i >= 5 ? undefined : new Date(Date.now() - i * 86400000),
          dedupeKey: `demo:${seed.slug}:${customer._id}:${i}`,
          error: i === 6 ? 'Demo delivery failure' : undefined,
        })));

        if (seed.name === 'Ash & Oak') {
          await Deal.deleteMany({});
          await Deal.insertMany([
            { name: 'Ash Date Night', description: 'Two signature mains and a shared dessert.', dealType: 'party', value: 15, minPartySize: 2, maxPartySize: 2, minSpend: 0, active: true },
            { name: 'Four Guest Feast', description: 'Four mains, two sides and a shared starter.', dealType: 'party', value: 25, minPartySize: 4, maxPartySize: 6, minSpend: 80, active: true },
            { name: 'Sunday Loyalty Table', description: 'A 20 percent reward for loyal Sunday diners.', dealType: 'percentage', value: 20, minPartySize: 2, maxPartySize: 8, minSpend: 50, active: true },
          ]);
        }

        console.log(`Auditing seeded data for ${seed.name}:`);
        console.log(` - Restaurants: ${await Restaurant.countDocuments({})}`);
        console.log(` - Users: ${await User.countDocuments({})}`);
        console.log(` - Customers: ${await Customer.countDocuments({})}`);
        console.log(` - Menu Items: ${await MenuItem.countDocuments({})}`);
        console.log(` - Orders: ${await Order.countDocuments({})}`);
        console.log(` - Automations: ${await Automation.countDocuments({})}`);
        console.log(` - Message Logs: ${await MessageLog.countDocuments({})}`);
      });

      await AuditLog.create({ restaurantId: restaurant._id, userId: owner._id, action: 'demo.seed', meta: { demo: true, products: menus[seed.name].length, customers: seed.name === 'Ash & Oak' ? 25 : 10, orders: seed.name === 'Ash & Oak' ? 90 : 24, messages: seed.name === 'Ash & Oak' ? 18 : 7 } });
      console.log(`Demo restaurant ready: ${seed.name} (${seed.email})`);
    }

    console.log('Demo seed complete');
  } catch (error) {
    console.error('Failed to seed Retenzo:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();
