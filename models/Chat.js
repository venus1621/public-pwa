const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  sender:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  text:      { type: String, required: true },
  sentAt:    { type: Date, default: Date.now },
  read:      { type: Boolean, default: false }
});

const chatSchema = new mongoose.Schema({
  infoRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'InfoRequest', required: true },
  requester:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  giver:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  messages:    [messageSchema],
  active:      { type: Boolean, default: true },
  createdAt:   { type: Date, default: Date.now }
});

module.exports = mongoose.model('Chat', chatSchema);
