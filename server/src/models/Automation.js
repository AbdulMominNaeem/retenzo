const mongoose = require('mongoose');
const { tenantScope } = require('../plugins/tenantScope');

const automationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  trigger: {
    type: { type: String, enum: ['first_visit', 'inactive', 'spend_threshold', 'birthday'], required: true },
    days: Number,    // inactive: days since last visit
    amount: Number,  // spend_threshold: lifetime spend
  },
  channel: { type: String, enum: ['email', 'whatsapp', 'sms', 'push'], default: 'email' },
  delayMinutes: { type: Number, default: 0, min: 0 },
  capHours: { type: Number, default: 24, min: 0 }, // min gap between any two messages to one customer
  template: { subject: { type: String, default: '' }, body: { type: String, required: true } },
  active: { type: Boolean, default: true },
}, { timestamps: true });

automationSchema.plugin(tenantScope);
module.exports = mongoose.model('Automation', automationSchema);
