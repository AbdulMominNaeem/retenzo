const mongoose = require('mongoose');

// Looked up by key hash before a tenant is known, so not tenant-plugged.
const schema = new mongoose.Schema({
  restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
  label: { type: String, default: 'POS integration' },
  prefix: String,
  keyHash: { type: String, required: true, unique: true },
  secret: { type: String, required: true }, // HMAC signing secret for webhooks
  requireSignature: { type: Boolean, default: false },
  lastUsedAt: Date,
  revokedAt: { type: Date, default: null },
}, { timestamps: true });

module.exports = mongoose.model('ApiKey', schema);
