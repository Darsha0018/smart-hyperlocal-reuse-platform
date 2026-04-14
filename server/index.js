// index.js — Main Application Server

const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

const { initDb, all: dbAll } = require('./db/database');
const authRoutes = require('./routes/auth');
const itemRoutes = require('./routes/items');
const requestRoutes = require('./routes/requests');
const matchRoutes = require('./routes/matches');
const notificationRoutes = require('./routes/notifications');

const app = express();
const server = http.createServer(app);

const JWT_SECRET = process.env.JWT_SECRET || 'hyperlocal_reuse_secret_2024';
const PORT = process.env.PORT || 3000;

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(cors({ origin: '*', credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '../public')));

// ─── Socket.io (WebSocket Layer — Java Socket Equivalent) ─────────────────────
const io = new Server(server, { cors: { origin: '*', methods: ['GET', 'POST'] } });

app.set('io', io);

const connectedUsers = new Map();

io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) return next(new Error('Authentication required'));
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return next(new Error('Invalid token'));
    socket.userId = decoded.userId;
    next();
  });
});

io.on('connection', (socket) => {
  const userId = socket.userId;
  connectedUsers.set(userId, socket.id);
  socket.join(`user_${userId}`);
  console.log(`🔌 User ${userId} connected (socket: ${socket.id})`);
  io.emit('users_online', { count: connectedUsers.size });

  socket.on('disconnect', () => {
    connectedUsers.delete(userId);
    io.emit('users_online', { count: connectedUsers.size });
  });

  socket.on('ping', () => socket.emit('pong', { timestamp: Date.now() }));
});

// ─── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/notifications', notificationRoutes);

app.get('/api/stats', async (req, res) => {
  try {
    const [total, avail, users, matches] = await Promise.all([
      dbAll("SELECT COUNT(*) as c FROM items").then(r => r[0].c),
      dbAll("SELECT COUNT(*) as c FROM items WHERE status='available'").then(r => r[0].c),
      dbAll("SELECT COUNT(*) as c FROM users").then(r => r[0].c),
      dbAll("SELECT COUNT(*) as c FROM matches").then(r => r[0].c),
    ]);
    res.json({ total_items: total, available_items: avail, total_users: users, total_matches: matches, online_users: connectedUsers.size });
  } catch (err) {
    res.status(500).json({ error: 'Stats unavailable.' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// ─── Start ─────────────────────────────────────────────────────────────────────
async function start() {
  await initDb();  // Initialize schema + seed data

  server.listen(PORT, () => {
    console.log('');
    console.log('╔══════════════════════════════════════════════════════╗');
    console.log('║  🌿 Smart Hyperlocal Reuse Platform                  ║');
    console.log(`║  🚀 Server running at http://localhost:${PORT}          ║`);
    console.log('║  🔌 WebSocket server active                          ║');
    console.log('║  📦 Matching Service: http://localhost:3001           ║');
    console.log('╚══════════════════════════════════════════════════════╝');
  });
}

start().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
