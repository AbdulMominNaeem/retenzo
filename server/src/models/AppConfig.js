const mongoose = require('mongoose');

// Platform-wide settings (not tenant data).
module.exports = mongoose.model('AppConfig', new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: mongoose.Schema.Types.Mixed,
}));
