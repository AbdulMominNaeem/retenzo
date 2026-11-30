const mongoose = require('mongoose');
const { tenantScope } = require('../plugins/tenantScope');

const dealSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '', trim: true },
  dealType: { type: String, enum: ['percentage', 'fixed', 'party'], default: 'fixed' },
  value: { type: Number, required: true, min: 0 },
  minPartySize: { type: Number, default: 1, min: 1 },
  maxPartySize: { type: Number, default: 20, min: 1 },
  minSpend: { type: Number, default: 0, min: 0 },
  startAt: { type: Date },
  endAt: { type: Date },
  active: { type: Boolean, default: true },
  menuItemIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'MenuItem' }],
}, { timestamps: true });

dealSchema.plugin(tenantScope);
module.exports = mongoose.model('Deal', dealSchema);
