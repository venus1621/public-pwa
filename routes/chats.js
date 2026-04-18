const router = require('express').Router();
const Chat = require('../models/Chat');
const auth = require('./middleware');

// Get my chats
router.get('/', auth, async (req, res) => {
  try {
    const chats = await Chat.find({
      $or: [{ requester: req.userId }, { giver: req.userId }]
    })
      .populate('requester', 'username')
      .populate('giver', 'username')
      .populate('infoRequest', 'title')
      .sort('-createdAt');
    res.json(chats);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Get single chat messages
router.get('/:id', auth, async (req, res) => {
  try {
    const chat = await Chat.findById(req.params.id)
      .populate('requester', 'username')
      .populate('giver', 'username')
      .populate('infoRequest', 'title');
    if (!chat) return res.status(404).json({ error: 'Chat not found' });

    const isParticipant =
      chat.requester._id.toString() === req.userId ||
      chat.giver._id.toString() === req.userId;
    if (!isParticipant) return res.status(403).json({ error: 'Not authorized' });

    res.json(chat);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
