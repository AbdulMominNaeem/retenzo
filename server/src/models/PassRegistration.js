const mongoose = require('mongoose');

// iPhones that hold an Apple Wallet card. Not tenant-plugged: Apple's callbacks only know the serial number.
const schema = new mongoose.Schema({
  deviceId: { type: String, required: true },
  pushToken: { type: String, required: true },
  serial: { type: String, required: true, index: true },
}, { timestamps: true });
schema.index({ deviceId: 1, serial: 1 }, { unique: true });
module.exports = mongoose.model('PassRegistration', schema);
