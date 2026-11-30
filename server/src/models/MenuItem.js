const mongoose = require('mongoose');
const { tenantScope } = require('../plugins/tenantScope');

const menuItemSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, trim: true, default: '' },
  price: { type: Number, required: true, min: 0 },
  category: { type: String, default: 'General', trim: true },
  sku: { type: String, trim: true, index: true },
  barcode: { type: String, trim: true, index: true },
  imageUrl: { type: String, trim: true, default: '' },
  taxRate: { type: Number, min: 0, max: 100, default: 0 },
  trackStock: { type: Boolean, default: false },
  stock: { type: Number, min: 0, default: 0 },
  lowStockAlert: { type: Number, min: 0, default: 0 },
  modifiers: [{ name: String, price: { type: Number, min: 0, default: 0 } }],
  available: { type: Boolean, default: true },
  sortOrder: { type: Number, default: 0 },
  active: { type: Boolean, default: true },
}, { timestamps: true });

menuItemSchema.plugin(tenantScope);
menuItemSchema.index({ restaurantId: 1, barcode: 1 }, { unique: true, sparse: true });
menuItemSchema.index({ restaurantId: 1, sku: 1 }, { unique: true, sparse: true });
module.exports = mongoose.model('MenuItem', menuItemSchema);
