const mongoose = require('mongoose');

const homeBannerSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  subtitle: { type: String, trim: true },
  description: { type: String, trim: true },
  image: { type: String, required: true }, // Image URL or Base64 data URL
  mobile_image: { type: String }, // Optional mobile variant
  button_text: { type: String, trim: true },
  button_url: { type: String, trim: true },
  target_type: { 
    type: String, 
    enum: ['category', 'service', 'product', 'external', 'none'], 
    default: 'none' 
  },
  target_id: { type: mongoose.Schema.Types.ObjectId },
  sort_order: { type: Number, default: 0 },
  status: { 
    type: String, 
    enum: ['active', 'inactive', 'scheduled'], 
    default: 'active' 
  },
  start_date: { type: Date },
  end_date: { type: Date },
  priority: { type: Number, default: 0 },
  impressions_count: { type: Number, default: 0 },
  clicks_count: { type: Number, default: 0 },
  is_mock: { type: Boolean, default: false }
}, { timestamps: true });

homeBannerSchema.index({ status: 1, sort_order: 1 });

module.exports = mongoose.model('HomeBanner', homeBannerSchema);
