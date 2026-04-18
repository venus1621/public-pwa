require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');

const Chat = require('./models/Chat');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const SECRET = process.env.JWT_SECRET || 'linkup_secret_2024';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/linkup';
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/requests', require('./routes/requests'));
app.use('/api/chats', require('./routes/chats'));

// Serve frontend for all non-API routes (SPA)
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api'))
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ──────────────── Socket.IO ────────────────
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Authentication error'));
  try {
    const decoded = jwt.verify(token, SECRET);
    socket.userId = decoded.id;
    next();
  } catch {
    next(new Error('Invalid token'));
  }
});

io.on('connection', (socket) => {
  console.log('User connected:', socket.userId);

  socket.on('join_chat', (chatId) => {
    socket.join(chatId);
  });

  socket.on('send_message', async ({ chatId, text }) => {
    try {
      const chat = await Chat.findById(chatId);
      if (!chat) return;

      const isParticipant =
        chat.requester.toString() === socket.userId ||
        chat.giver.toString() === socket.userId;
      if (!isParticipant) return;

      const msg = { sender: socket.userId, text, sentAt: new Date(), read: false };
      chat.messages.push(msg);
      await chat.save();

      const saved = chat.messages[chat.messages.length - 1];
      io.to(chatId).emit('new_message', {
        _id: saved._id,
        sender: socket.userId,
        text: saved.text,
        sentAt: saved.sentAt
      });
    } catch (e) {
      console.error('Message error:', e.message);
    }
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.userId);
  });
});

// Connect DB & start
mongoose.connect(MONGO_URI)
  .then(() => {
    console.log('✅ MongoDB connected');
    server.listen(PORT, () => console.log(`🚀 LinkUp running on http://localhost:${PORT}`));
  })
  .catch(err => console.error('MongoDB error:', err));
