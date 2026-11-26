const mongoose = require('mongoose');

const graniteColorSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  color_group: { type: String, trim: true }, // e.g. Black, White, Brown, Red, Grey, Green, Gold
  origin: { type: String, trim: true }, // e.g. Andhra Pradesh, Rajasthan, Karnataka
  description: { type: String, trim: true },
  image: { type: String, required: true }, // Image URL or Base64 data URL
  sort_order: { type: Number, default: 0 },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  is_mock: { type: Boolean, default: false },

  // Pre-selected vendors designated by Super Admin for targeted inquiry routing
  assigned_vendors: [{
    vendor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true },
    regions: [{ type: String }], // Array of states/regions e.g. ["Rajasthan", "Gujarat", "Delhi NCR", "All India"]
    priority: { type: Number, default: 0 }, // Higher priority vendors matched first
    is_active: { type: Boolean, default: true }
  }],

  // Allowed categories that qualify to sell this stone variety
  default_categories: [{ type: String, default: 'manufacturer' }]
}, { timestamps: true });

module.exports = mongoose.model('GraniteColor', graniteColorSchema);
