const router = require('express').Router();
const InfoRequest = require('../models/InfoRequest');
const Chat = require('../models/Chat');
const auth = require('./middleware');

// Get all open requests (feed)
router.get('/', auth, async (req, res) => {
  try {
    const requests = await InfoRequest.find({ status: 'open' })
      .populate('requester', 'username')
      .sort('-createdAt');
    res.json(requests);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Get my requests
router.get('/mine', auth, async (req, res) => {
  try {
    const requests = await InfoRequest.find({ requester: req.userId })
      .populate('applications.applicant', 'username')
      .sort('-createdAt');
    res.json(requests);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Create request
router.post('/', auth, async (req, res) => {
  try {
    const { title, description, category, amount } = req.body;
    if (!title || !description) return res.status(400).json({ error: 'Title and description required' });
    const request = await new InfoRequest({
      requester: req.userId, title, description, category, amount: amount || 0
    }).save();
    res.json(request);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Apply to a request (info giver)
router.post('/:id/apply', auth, async (req, res) => {
  try {
    const request = await InfoRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (request.requester.toString() === req.userId)
      return res.status(400).json({ error: 'Cannot apply to your own request' });

    const already = request.applications.find(a => a.applicant.toString() === req.userId);
    if (already) return res.status(409).json({ error: 'Already applied' });

    request.applications.push({ applicant: req.userId, message: req.body.message || '' });
    await request.save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Approve application (requester)
router.post('/:id/approve/:appId', auth, async (req, res) => {
  try {
    const request = await InfoRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ error: 'Not found' });
    if (request.requester.toString() !== req.userId)
      return res.status(403).json({ error: 'Not authorized' });

    const app = request.applications.id(req.params.appId);
    if (!app) return res.status(404).json({ error: 'Application not found' });

    app.status = 'approved';
    request.status = 'matched';

    // Reject all others
    request.applications.forEach(a => {
      if (a._id.toString() !== req.params.appId) a.status = 'rejected';
    });

    await request.save();

    // Create chat
    const chat = await new Chat({
      infoRequest: request._id,
      requester: request.requester,
      giver: app.applicant
    }).save();

    res.json({ success: true, chatId: chat._id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
