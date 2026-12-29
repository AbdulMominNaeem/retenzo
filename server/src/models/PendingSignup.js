const mongoose = require('mongoose');

// A sign-up waiting for its payment. The account is created once Safepay confirms it.
const schema = new mongoose.Schema({
  email: { type: String, required: true, index: true },
  restaurantName: { type: String, required: true },
  mode: { type: String, enum: ['builtin_pos', 'external_pos', 'automation_only'], default: 'automation_only' },
  passwordHash: { type: String, required: true },
  plan: { type: String, enum: ['basic', 'standard', 'pro'], required: true },
  amount: { type: Number, required: true },
  tracker: { type: String, required: true, unique: true },
  claimHash: { type: String, required: true, index: true }, // lets the paying browser sign in
  claimedAt: Date,
}, { timestamps: true });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 86400 });

module.exports = mongoose.model('PendingSignup', schema);
