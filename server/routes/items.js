// routes/items.js — Item Management Controller

const express = require('express');
const router = express.Router();
const { run, get, all } = require('../db/database');
const { authenticateToken } = require('./auth');

// GET /api/items
router.get('/', authenticateToken, async (req, res) => {
  try {
    const user = await get('SELECT lat, lng, search_radius_km FROM users WHERE id = ?', [req.userId]);
    const items = await all(
      `SELECT i.*, u.name as donor_name, u.avatar_color as donor_avatar_color, u.reputation_score as donor_reputation
       FROM items i JOIN users u ON i.donor_id = u.id
       WHERE i.status = 'available' AND i.donor_id != ?
       ORDER BY i.created_at DESC`,
      [req.userId]
    );

    const withDistance = items.map(item => ({
      ...item,
      distance_km: haversine(user.lat, user.lng, item.lat, item.lng).toFixed(2),
      within_radius: haversine(user.lat, user.lng, item.lat, item.lng) <= user.search_radius_km
    }));

    return res.json({ items: withDistance });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to load items.' });
  }
});

// GET /api/items/my
router.get('/my', authenticateToken, async (req, res) => {
  try {
    const items = await all(
      `SELECT i.*,
        (SELECT COUNT(*) FROM requests r WHERE r.item_id = i.id AND r.status = 'pending') as request_count
       FROM items i WHERE i.donor_id = ? ORDER BY i.created_at DESC`,
      [req.userId]
    );
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load items.' });
  }
});

// GET /api/items/:id
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const item = await get(
      `SELECT i.*, u.name as donor_name, u.email as donor_email, u.avatar_color as donor_avatar_color,
              u.reputation_score as donor_reputation, u.lat as donor_lat, u.lng as donor_lng
       FROM items i JOIN users u ON i.donor_id = u.id WHERE i.id = ?`,
      [req.params.id]
    );
    if (!item) return res.status(404).json({ error: 'Item not found.' });

    const requests = await all(
      `SELECT r.*, u.name as requester_name, u.avatar_color as requester_avatar_color, u.reputation_score
       FROM requests r JOIN users u ON r.requester_id = u.id
       WHERE r.item_id = ? ORDER BY r.urgency_level DESC, r.created_at ASC`,
      [req.params.id]
    );

    const user = await get('SELECT lat, lng FROM users WHERE id = ?', [req.userId]);
    const myRequest = requests.find(r => r.requester_id === req.userId);

    return res.json({
      item: { ...item, distance_km: haversine(user.lat, user.lng, item.lat, item.lng).toFixed(2) },
      requests: item.donor_id === req.userId ? requests : [],
      my_request: myRequest || null,
      request_count: requests.length
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to load item.' });
  }
});

// POST /api/items
router.post('/', authenticateToken, async (req, res) => {
  const { title, description, category, condition, lat, lng, address, maxRadius } = req.body;
  if (!title || !description || !category)
    return res.status(400).json({ error: 'Title, description, and category are required.' });

  try {
    const user = await get('SELECT lat, lng FROM users WHERE id = ?', [req.userId]);
    const result = await run(
      'INSERT INTO items (title, description, category, condition, donor_id, lat, lng, address, max_radius_km) VALUES (?,?,?,?,?,?,?,?,?)',
      [title, description, category, condition || 'Good', req.userId, lat || user.lat, lng || user.lng, address || '', maxRadius || 10]
    );

    const item = await get('SELECT * FROM items WHERE id = ?', [result.lastID]);
    return res.status(201).json({ success: true, item });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to create item.' });
  }
});

// PATCH /api/items/:id/status
router.patch('/:id/status', authenticateToken, async (req, res) => {
  try {
    const item = await get('SELECT * FROM items WHERE id = ? AND donor_id = ?', [req.params.id, req.userId]);
    if (!item) return res.status(403).json({ error: 'Item not found or access denied.' });

    await run('UPDATE items SET status = ? WHERE id = ?', [req.body.status, req.params.id]);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update status.' });
  }
});

// DELETE /api/items/:id
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const item = await get('SELECT * FROM items WHERE id = ? AND donor_id = ?', [req.params.id, req.userId]);
    if (!item) return res.status(403).json({ error: 'Item not found or access denied.' });

    await run('DELETE FROM requests WHERE item_id = ?', [req.params.id]);
    await run('DELETE FROM items WHERE id = ?', [req.params.id]);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete item.' });
  }
});

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}
function toRad(d) { return d * Math.PI / 180; }

module.exports = router;
