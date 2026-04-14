// routes/notifications.js — Notification Controller

const express = require('express');
const router = express.Router();
const { run, get, all } = require('../db/database');
const { authenticateToken } = require('./auth');

router.get('/', authenticateToken, async (req, res) => {
  try {
    const notifications = await all(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
      [req.userId]
    );
    return res.json({ notifications });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

router.patch('/read-all', authenticateToken, async (req, res) => {
  try {
    await run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.userId]);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to mark notifications.' });
  }
});

router.patch('/:id/read', authenticateToken, async (req, res) => {
  try {
    await run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to mark notification.' });
  }
});

router.get('/unread-count', authenticateToken, async (req, res) => {
  try {
    const result = await get(
      'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0',
      [req.userId]
    );
    return res.json({ count: result.count });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to get count.' });
  }
});

module.exports = router;
