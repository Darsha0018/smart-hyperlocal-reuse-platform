// routes/matches.js — Match Trigger Controller (calls RMI-equivalent Matching Service)

const express = require('express');
const router = express.Router();
const axios = require('axios');
const { run, get, all } = require('../db/database');
const { authenticateToken } = require('./auth');

const MATCHING_SERVICE_URL = process.env.MATCHING_SERVICE_URL || 'http://localhost:3001';

// POST /api/matches/execute
router.post('/execute', authenticateToken, async (req, res) => {
  const { itemId } = req.body;
  if (!itemId) return res.status(400).json({ error: 'Item ID required.' });

  try {
    const item = await get('SELECT * FROM items WHERE id = ? AND donor_id = ?', [itemId, req.userId]);
    if (!item) return res.status(403).json({ error: 'Item not found or access denied.' });
    if (item.status !== 'available') return res.status(400).json({ error: 'Item is no longer available.' });

    const requesters = await all(
      `SELECT r.id as request_id, r.requester_id, r.urgency_level, r.created_at,
              u.lat, u.lng, u.reputation_score, u.name
       FROM requests r JOIN users u ON r.requester_id = u.id
       WHERE r.item_id = ? AND r.status = 'pending'`,
      [itemId]
    );

    if (requesters.length === 0) return res.status(404).json({ error: 'No pending requests to match.' });

    // 🔁 RMI EQUIVALENT: Call the isolated Matching Microservice
    const matchResponse = await axios.post(`${MATCHING_SERVICE_URL}/match`, {
      item: { id: item.id, lat: item.lat, lng: item.lng, max_radius_km: item.max_radius_km },
      requesters
    });

    const { winner, scores, filtered_count } = matchResponse.data;

    if (!winner) return res.status(404).json({ error: 'No eligible matches within radius.' });

    // Finalize match in database
    await run('UPDATE items SET status = ? WHERE id = ?', ['claimed', itemId]);
    await run('UPDATE requests SET status = ? WHERE item_id = ? AND requester_id != ?', ['rejected', itemId, winner.requester_id]);
    await run('UPDATE requests SET status = ? WHERE item_id = ? AND requester_id = ?', ['accepted', itemId, winner.requester_id]);

    const matchRecord = await run(
      'INSERT INTO matches (item_id, winner_id, donor_id, match_score, distance_km) VALUES (?,?,?,?,?)',
      [itemId, winner.requester_id, req.userId, winner.score, winner.distance_km]
    );

    // Notify winner
    const io = req.app.get('io');

    await run(
      'INSERT INTO notifications (user_id, type, title, message, meta) VALUES (?,?,?,?,?)',
      [winner.requester_id, 'match_won', '🎉 You Won the Match!',
       `Great news! You've been selected to receive: "${item.title}". Contact the donor to arrange pickup.`,
       JSON.stringify({ itemId: item.id, matchId: matchRecord.lastID })]
    );

    if (io) {
      io.to(`user_${winner.requester_id}`).emit('match_won', {
        type: 'match_won',
        title: '🎉 You Won the Match!',
        message: `You've been selected to receive: "${item.title}"!`,
        itemId: item.id,
        score: winner.score
      });

      // Notify all rejected requesters
      const rejected = requesters.filter(r => r.requester_id !== winner.requester_id);
      for (const r of rejected) {
        await run(
          'INSERT INTO notifications (user_id, type, title, message, meta) VALUES (?,?,?,?,?)',
          [r.requester_id, 'match_lost', 'Item Has Been Claimed',
           `Unfortunately, "${item.title}" has been claimed by another user. Keep checking for more items!`,
           JSON.stringify({ itemId: item.id })]
        );
        io.to(`user_${r.requester_id}`).emit('match_lost', {
          type: 'match_lost',
          title: 'Item Claimed',
          message: `"${item.title}" was awarded to another user.`,
          itemId: item.id
        });
      }
    }

    return res.json({
      success: true,
      winner: { name: winner.name, id: winner.requester_id },
      match_id: matchRecord.lastID,
      scores,
      total_requesters: requesters.length,
      filtered_count
    });

  } catch (err) {
    console.error('Matching error:', err.message);
    if (err.code === 'ECONNREFUSED') {
      return res.status(503).json({ error: 'Matching service is offline. Please start matching-service first (cd matching-service && npm start).' });
    }
    return res.status(500).json({ error: err.message || 'Matching failed.' });
  }
});

// GET /api/matches/history
router.get('/history', authenticateToken, async (req, res) => {
  try {
    const matches = await all(
      `SELECT m.*, i.title as item_title, i.category,
              w.name as winner_name, w.avatar_color as winner_avatar_color,
              d.name as donor_name
       FROM matches m
       JOIN items i ON m.item_id = i.id
       JOIN users w ON m.winner_id = w.id
       JOIN users d ON m.donor_id = d.id
       WHERE m.winner_id = ? OR m.donor_id = ?
       ORDER BY m.created_at DESC`,
      [req.userId, req.userId]
    );
    return res.json({ matches });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load match history.' });
  }
});

module.exports = router;
