const mongoose = require('mongoose');

const restaurantSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true },
  mode: { type: String, enum: ['builtin_pos', 'external_pos', 'automation_only'], default: 'automation_only' },
  // Only the Super Admin may change these (Phase 7 endpoint).
  channels: {
    email: { enabled: { type: Boolean, default: true } },
    whatsapp: { enabled: { type: Boolean, default: false } },
    sms: { enabled: { type: Boolean, default: false } },
  },
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
}, { timestamps: true });

module.exports = mongoose.model('Restaurant', restaurantSchema);
