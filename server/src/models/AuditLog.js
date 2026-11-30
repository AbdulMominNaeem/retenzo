const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  restaurantId: { type: mongoose.Schema.Types.ObjectId, index: true },
  userId: mongoose.Schema.Types.ObjectId,
  action: { type: String, required: true },
  meta: mongoose.Schema.Types.Mixed,
}, { timestamps: true });

module.exports = mongoose.model('AuditLog', schema);
