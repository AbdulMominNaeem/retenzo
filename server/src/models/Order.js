const mongoose = require('mongoose');
const { tenantScope } = require('../plugins/tenantScope');

const orderSchema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', index: true },
  source: { type: String, enum: ['builtin_pos', 'external_pos', 'manual', 'import'], required: true },
  externalId: String,
  code: String,
  items: [{ menuItemId: mongoose.Schema.Types.ObjectId, name: String, qty: { type: Number, default: 1 }, price: { type: Number, default: 0 }, taxRate: { type: Number, default: 0 }, modifiers: [{ name: String, price: Number }] }],
  subtotal: { type: Number, default: 0, min: 0 },
  discount: { type: Number, default: 0, min: 0 },
  tax: { type: Number, default: 0, min: 0 },
  total: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['open', 'preparing', 'ready', 'completed', 'cancelled'], default: 'completed' },
  paymentMethod: String,
  placedAt: { type: Date, default: Date.now },
  loyaltyEarned: { type: Number, default: 5, min: 0 },
  stamped: { type: Boolean, default: false },
  loyaltyRedeemed: { type: Number, default: 0, min: 0 },
}, { timestamps: true });

orderSchema.plugin(tenantScope);
orderSchema.index({ restaurantId: 1, source: 1, externalId: 1 }, { unique: true, partialFilterExpression: { externalId: { $type: 'string' } } });
orderSchema.index({ restaurantId: 1, placedAt: -1 });

module.exports = mongoose.model('Order', orderSchema);
