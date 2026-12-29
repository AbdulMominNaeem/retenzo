const mongoose = require('mongoose');

// One plan purchase through Safepay. The tracker is Safepay's reference for it.
const schema = new mongoose.Schema({
  restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
  plan: { type: String, enum: ['basic', 'standard', 'pro'], required: true },
  amount: { type: Number, required: true }, // rupees
  tracker: { type: String, required: true, unique: true },
  status: { type: String, enum: ['pending', 'paid'], default: 'pending' },
  paidAt: Date,
}, { timestamps: true });

module.exports = mongoose.model('Payment', schema);
