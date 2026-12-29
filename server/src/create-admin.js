// Creates a Super Admin, or resets that admin's password: npm run create-admin
// There is no public sign-up for this role. Set SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD first.
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');

(async () => {
  try {
    const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
    const email = (process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase();
    const password = process.env.SUPERADMIN_PASSWORD || '';
    if (!uri) throw new Error('MONGODB_URI is required');
    if (!email || password.length < 10) throw new Error('SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD (10+ characters) are required');
    await mongoose.connect(uri);

    const user = (await User.findOne({ email })) || new User({ email, role: 'superadmin' });
    if (user.role !== 'superadmin') throw new Error(`${email} is already a restaurant account. Use another email.`);
    user.passwordHash = await bcrypt.hash(password, 12);
    user.passwordChangedAt = new Date();
    await user.save();
    console.log('Super Admin ready:', email);
  } catch (error) {
    console.error('Could not create the Super Admin:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();
