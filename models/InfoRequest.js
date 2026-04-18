const mongoose = require('mongoose');

const applicationSchema = new mongoose.Schema({
  applicant:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  message:    { type: String, default: '' },
  status:     { type: String, enum: ['pending','approved','rejected'], default: 'pending' },
  appliedAt:  { type: Date, default: Date.now }
});

const infoRequestSchema = new mongoose.Schema({
  requester:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title:        { type: String, required: true },
  description:  { type: String, required: true },
  category:     { type: String, default: 'General' },
  amount:       { type: Number, default: 0 },
  status:       { type: String, enum: ['open','matched','closed'], default: 'open' },
  applications: [applicationSchema],
  createdAt:    { type: Date, default: Date.now }
});

module.exports = mongoose.model('InfoRequest', infoRequestSchema);
