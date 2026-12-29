const mongoose = require('mongoose');

// Not tenant-plugged: users are looked up at login, before a tenant is known.
// Always filter by restaurantId manually when listing staff.
const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  passwordChangedAt: Date,
  name: { type: String, trim: true },
  phone: { type: String, trim: true },
  role: { type: String, enum: ['superadmin', 'owner', 'staff'], required: true },
  restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', default: null },
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
