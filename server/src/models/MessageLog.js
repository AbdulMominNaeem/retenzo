const mongoose = require('mongoose');
const { tenantScope } = require('../plugins/tenantScope');

const messageLogSchema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', index: true },
  automationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Automation' },
  channel: { type: String, enum: ['email', 'whatsapp', 'sms', 'push'], required: true },
  status: { type: String, enum: ['pending', 'sending', 'sent', 'failed', 'skipped'], default: 'pending', index: true },
  runAt: { type: Date, required: true, index: true },
  sentAt: Date,
  error: String,
  dedupeKey: { type: String, required: true },
}, { timestamps: true });

messageLogSchema.plugin(tenantScope);
messageLogSchema.index({ restaurantId: 1, dedupeKey: 1 }, { unique: true });
module.exports = mongoose.model('MessageLog', messageLogSchema);
