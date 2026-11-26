const mongoose = require('mongoose');

const inquiryRoutingRuleSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  rule_type: { 
    type: String, 
    enum: ['stone_gallery', 'category', 'service', 'general_rfq', 'banner'], 
    required: true 
  },
  // If rule_type === 'stone_gallery', reference to GraniteColor
  stone_color_id: { type: mongoose.Schema.Types.ObjectId, ref: 'GraniteColor' },
  stone_color_name: { type: String },

  // If rule_type === 'category', target category name or slug
  category_name: { type: String },

  // If rule_type === 'service', target service name (e.g. Transport, Brazing, Wire Sawing)
  service_name: { type: String },

  // Pre-selected vendors assigned by Admin
  assigned_vendors: [{
    vendor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true },
    regions: [{ type: String }], // e.g. ["Rajasthan", "Gujarat", "Delhi NCR", "All India"]
    districts: [{ type: String }],
    priority: { type: Number, default: 0 },
    max_leads_per_day: { type: Number, default: 50 },
    is_active: { type: Boolean, default: true }
  }],

  // Requirement filters that must match
  requirement_filters: {
    min_quantity: { type: Number },
    unit: { type: String },
    allowed_materials: [{ type: String }],
    allowed_finishes: [{ type: String }],
    allowed_thicknesses: [{ type: String }]
  },

  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  notes: { type: String }
}, { timestamps: true });

module.exports = mongoose.model('InquiryRoutingRule', inquiryRoutingRuleSchema);
