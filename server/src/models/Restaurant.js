const mongoose = require('mongoose');

const restaurantSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true },
  mode: { type: String, enum: ['builtin_pos', 'external_pos', 'automation_only'], default: 'automation_only' },
  // Only the Super Admin may change these (Phase 7 endpoint).
  plan: { type: String, enum: ['basic', 'standard', 'pro', 'custom'], default: 'pro' },
  services: {
    loyalty: { type: Boolean, default: true },
    automations: { type: Boolean, default: true },
    deals: { type: Boolean, default: true },
    integrations: { type: Boolean, default: true },
  },
  channels: {
    email: { enabled: { type: Boolean, default: true } },
    whatsapp: { enabled: { type: Boolean, default: false } },
    sms: { enabled: { type: Boolean, default: false } },
    push: { enabled: { type: Boolean, default: true } },
  },
  loyalty: {
    enabled: { type: Boolean, default: false },
    stampsRequired: { type: Number, default: 8, min: 2, max: 20 },
    reward: { type: String, default: 'Free coffee', trim: true, maxlength: 60 },
    cooldownMinutes: { type: Number, default: 60, min: 0 }, // min gap between two visit stamps
    inactiveDays: { type: Number, default: 21, min: 1 },
    birthdayBonus: { type: Number, default: 2, min: 0, max: 10 },
    referralBonus: { type: Number, default: 1, min: 0, max: 10 },
    referralOn: { type: String, enum: ['join', 'first_visit'], default: 'join' },
    utcOffsetMinutes: { type: Number, default: 0, min: -720, max: 840 },
    color: { type: String, default: '#1f2a44', match: /^#[0-9a-fA-F]{6}$/ },
  },
  logo: { type: String, select: false }, // PNG data URL
  menuCategories: [{ type: String, trim: true, maxlength: 40 }], // added by the owner
  menuSeeded: Boolean, // the starter menu is offered automatically once
  paidUntil: Date, // set by a Safepay payment; nothing is switched off when it passes
  location: {
    lat: { type: Number, min: -90, max: 90 },
    lng: { type: Number, min: -180, max: 180 },
    radiusM: { type: Number, default: 100, min: 20, max: 1000 },
    address: { type: String, default: '', trim: true, maxlength: 300 },
    message: { type: String, default: '', trim: true, maxlength: 100 },
  },
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
}, { timestamps: true });

module.exports = mongoose.model('Restaurant', restaurantSchema);
