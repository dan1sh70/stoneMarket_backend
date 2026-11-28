const mongoose = require('mongoose');

const areaSchema = new mongoose.Schema({
  name: { type: String, required: true },
  pincode: { type: String },
  image: { type: String }
});

const districtSchema = new mongoose.Schema({
  name: { type: String, required: true },
  image: { type: String },
  areas: [areaSchema]
});

const stateSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  image: { type: String },
  districts: [districtSchema],
  is_mock: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.model('Location', stateSchema);
