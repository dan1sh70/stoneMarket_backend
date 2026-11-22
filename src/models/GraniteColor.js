const mongoose = require('mongoose');

const graniteColorSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  color_group: { type: String, trim: true }, // e.g. Black, White, Brown, Red, Grey, Green, Gold
  origin: { type: String, trim: true }, // e.g. Andhra Pradesh, Rajasthan, Karnataka
  description: { type: String, trim: true },
  image: { type: String, required: true }, // Image URL or Base64 data URL
  sort_order: { type: Number, default: 0 },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  is_mock: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.model('GraniteColor', graniteColorSchema);
