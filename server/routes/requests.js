// routes/requests.js — Request Management Controller

const express = require('express');
const router = express.Router();
const { run, get, all } = require('../db/database');
const { authenticateToken } = require('./auth');

// POST /api/requests
router.post('/', authenticateToken, async (req, res) => {
  const { itemId, urgencyLevel, message } = req.body;
  if (!itemId) return res.status(400).json({ error: 'Item ID is required.' });

  try {
    const item = await get("SELECT * FROM items WHERE id = ? AND status = 'available'", [itemId]);
    if (!item) return res.status(404).json({ error: 'Item not available.' });
    if (item.donor_id === req.userId) return res.status(400).json({ error: 'You cannot request your own item.' });

    const existing = await get('SELECT id FROM requests WHERE item_id = ? AND requester_id = ?', [itemId, req.userId]);
    if (existing) return res.status(409).json({ error: 'You have already requested this item.' });

    const result = await run(
      'INSERT INTO requests (item_id, requester_id, urgency_level, message) VALUES (?,?,?,?)',
      [itemId, req.userId, urgencyLevel || 1, message || '']
    );

    await run(
      'INSERT INTO notifications (user_id, type, title, message, meta) VALUES (?,?,?,?,?)',
      [item.donor_id, 'new_request', 'New Request for Your Item',
       `Someone has requested your item: "${item.title}"`,
       JSON.stringify({ itemId: item.id, requestId: result.lastID })]
    );

    const io = req.app.get('io');
    if (io) {
      io.to(`user_${item.donor_id}`).emit('notification', {
        type: 'new_request',
        title: 'New Request!',
        message: `Someone wants your item: "${item.title}"`,
        itemId: item.id
      });
    }

    return res.status(201).json({ success: true, requestId: result.lastID });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to submit request.' });
  }
});

// GET /api/requests/my
router.get('/my', authenticateToken, async (req, res) => {
  try {
    const requests = await all(
      `SELECT r.*, i.title as item_title, i.category, i.status as item_status, u.name as donor_name
       FROM requests r
       JOIN items i ON r.item_id = i.id
       JOIN users u ON i.donor_id = u.id
       WHERE r.requester_id = ? ORDER BY r.created_at DESC`,
      [req.userId]
    );
    return res.json({ requests });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load requests.' });
  }
});

// DELETE /api/requests/:id
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const request = await get('SELECT * FROM requests WHERE id = ? AND requester_id = ?', [req.params.id, req.userId]);
    if (!request) return res.status(403).json({ error: 'Request not found or access denied.' });

    await run('DELETE FROM requests WHERE id = ?', [req.params.id]);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to cancel request.' });
  }
});

module.exports = router;
