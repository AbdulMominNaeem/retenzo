const mongoose = require('mongoose');
const { tenantScope } = require('../plugins/tenantScope');

const schema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
  endpoint: { type: String, required: true },
  keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
}, { timestamps: true });

schema.plugin(tenantScope);
schema.index({ restaurantId: 1, customerId: 1, endpoint: 1 }, { unique: true });
module.exports = mongoose.model('PushSubscription', schema);
