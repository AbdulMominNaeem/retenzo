const mongoose = require('mongoose');
const { tenantScope } = require('../plugins/tenantScope');

// Audit trail of every stamp and reward, so the owner can see who gave what.
const schema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  type: { type: String, enum: ['scanner', 'order', 'birthday', 'referral', 'redeem', 'reversal'], required: true },
  count: { type: Number, default: 1 },
}, { timestamps: true });

schema.plugin(tenantScope);
module.exports = mongoose.model('StampEvent', schema);
