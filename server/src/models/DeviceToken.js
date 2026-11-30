const mongoose = require('mongoose');
const { tenantScope } = require('../plugins/tenantScope');

// Ready for future mobile push notifications (not used by the MVP).
const schema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', index: true },
  token: { type: String, required: true },
  platform: { type: String, enum: ['ios', 'android', 'web'], required: true },
}, { timestamps: true });

schema.plugin(tenantScope);
schema.index({ restaurantId: 1, token: 1 }, { unique: true });
module.exports = mongoose.model('DeviceToken', schema);
