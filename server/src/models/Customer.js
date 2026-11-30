const mongoose = require('mongoose');
const { tenantScope } = require('../plugins/tenantScope');

const customerSchema = new mongoose.Schema({
  name: { type: String, trim: true },
  email: { type: String, lowercase: true, trim: true },
  phone: { type: String, trim: true },
  birthday: Date,
  consent: { email: { type: Boolean, default: false }, whatsapp: { type: Boolean, default: false }, sms: { type: Boolean, default: false } },
  unsubscribedAt: Date,
  tags: [String],
  source: { type: String, enum: ['builtin_pos', 'external_pos', 'import', 'manual'], default: 'manual' },
  stats: {
    visits: { type: Number, default: 0 },
    totalSpend: { type: Number, default: 0 },
    firstVisitAt: Date,
    lastVisitAt: Date,
    loyalty: {
      points: { type: Number, default: 0, min: 0 },
      lifetimeEarned: { type: Number, default: 0, min: 0 },
      lifetimeRedeemed: { type: Number, default: 0, min: 0 },
    },
  },
}, { timestamps: true });

customerSchema.plugin(tenantScope);
customerSchema.index({ restaurantId: 1, email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
customerSchema.index({ restaurantId: 1, phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: 'string' } } });

module.exports = mongoose.model('Customer', customerSchema);
