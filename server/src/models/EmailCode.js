// One pending sign-up code per email address. MongoDB removes it after it expires.
const mongoose = require('mongoose');

const emailCodeSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  sentAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
});

module.exports = mongoose.model('EmailCode', emailCodeSchema);
