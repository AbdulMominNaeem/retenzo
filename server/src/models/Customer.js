const mongoose = require('mongoose');
const { tenantScope } = require('../plugins/tenantScope');

const customerSchema = new mongoose.Schema({
  name: { type: String, trim: true },
  email: { type: String, lowercase: true, trim: true },
  phone: { type: String, trim: true },
  birthday: Date,
  consent: { email: { type: Boolean, default: false }, whatsapp: { type: Boolean, default: false }, sms: { type: Boolean, default: false }, push: { type: Boolean, default: false } },
  unsubscribedAt: Date,
  botGreetedAt: Date,
  botPausedUntil: Date,
  tags: [String],
  card: {
    token: String, // secret: whoever has it sees this card
    code: String,  // short code for typing at the counter and for referrals
    stamps: { type: Number, default: 0, min: 0 },
    rewards: { type: Number, default: 0, min: 0 },
    lastStampAt: Date,
    linkSentAt: Date,
    lastStampVia: String,
    referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
    referralRewarded: { type: Boolean, default: false },
    birthdayRewardYear: Number,
  },
  source: { type: String, enum: ['builtin_pos', 'external_pos', 'import', 'manual', 'whatsapp', 'card'], default: 'manual' },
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

customerSchema.index({ restaurantId: 1, 'card.token': 1 }, { unique: true, partialFilterExpression: { 'card.token': { $type: 'string' } } });
customerSchema.index({ restaurantId: 1, 'card.code': 1 }, { unique: true, partialFilterExpression: { 'card.code': { $type: 'string' } } });

module.exports = mongoose.model('Customer', customerSchema);
