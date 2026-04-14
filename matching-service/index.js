// matching-service/index.js
// ═══════════════════════════════════════════════════════════
// DISTRIBUTED MATCHING MICROSERVICE (Java RMI Equivalent)
// ═══════════════════════════════════════════════════════════
// 
// In the original Java design:
//   - ItemMatchingRemote (extends Remote) → defines the contract
//   - ItemMatchingServiceImpl → executes the algorithm
//   - rmiregistry on port 1099 → service discovery
//
// Here we implement the same pattern:
//   - This service runs as an ISOLATED process on port 3001
//   - Main server looks it up via HTTP (like rmi:// lookup)
//   - All heavy computation (Haversine math, priority scoring) 
//     happens only in this process — never blocking the web server
// ═══════════════════════════════════════════════════════════

const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.MATCHING_PORT || 3001;

// ─────────────────────────────────────────────────────────────────────────────
// HAVERSINE DISTANCE FORMULA
// Calculates the great-circle distance between two lat/lng coordinates in km.
// ─────────────────────────────────────────────────────────────────────────────
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRad(deg) { return deg * Math.PI / 180; }

// ─────────────────────────────────────────────────────────────────────────────
// PRIORITY SCORING ALGORITHM
// Computes a weighted match score for each requester. 
// Returns a sorted list — winner = highest score.
//
// Score Components:
//  1. DISTANCE SCORE (40%): Closer = higher score. Max 40 pts at 0km, 0 at radius limit.
//  2. URGENCY SCORE  (35%): User-declared urgency level (1=Low, 2=Med, 3=High)
//  3. REPUTATION     (15%): Platform reputation (0-100 scale normalized to 0-15)
//  4. WAIT BONUS     (10%): Earlier requesters get slight boost (fairness factor)
// ─────────────────────────────────────────────────────────────────────────────
function computeMatchScores(item, requesters) {
  const MAX_URGENCY = 3;
  const now = Date.now();

  return requesters.map(requester => {
    const distanceKm = haversine(item.lat, item.lng, requester.lat, requester.lng);

    // Filter: if outside item's allowed radius, score = 0 (disqualified)
    if (distanceKm > item.max_radius_km) {
      return {
        requester_id: requester.requester_id,
        name: requester.name,
        distance_km: parseFloat(distanceKm.toFixed(2)),
        score: 0,
        disqualified: true,
        reason: `Distance (${distanceKm.toFixed(1)}km) exceeds item radius (${item.max_radius_km}km)`
      };
    }

    // 1. Distance Score: Linear decay from 40 to 0 over radius
    const distanceScore = Math.max(0, 40 * (1 - distanceKm / item.max_radius_km));

    // 2. Urgency Score: 0–35 points
    const urgencyScore = ((requester.urgency_level || 1) / MAX_URGENCY) * 35;

    // 3. Reputation Score: 0–15 points
    const reputationScore = ((requester.reputation_score || 50) / 100) * 15;

    // 4. Wait Bonus: up to 10 points — earlier request = more bonus
    const requestAgeMs = now - new Date(requester.created_at).getTime();
    const requestAgeHours = requestAgeMs / (1000 * 60 * 60);
    const waitScore = Math.min(10, requestAgeHours * 2); // 2 pts per hour, max 10

    const totalScore = distanceScore + urgencyScore + reputationScore + waitScore;

    return {
      requester_id: requester.requester_id,
      name: requester.name,
      distance_km: parseFloat(distanceKm.toFixed(2)),
      score: parseFloat(totalScore.toFixed(2)),
      breakdown: {
        distance_score: parseFloat(distanceScore.toFixed(2)),
        urgency_score: parseFloat(urgencyScore.toFixed(2)),
        reputation_score: parseFloat(reputationScore.toFixed(2)),
        wait_score: parseFloat(waitScore.toFixed(2))
      },
      disqualified: false
    };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN MATCHING ENDPOINT
// Equivalent to: ItemMatchingRemote.calculateBestMatches(item, requesters)
// ─────────────────────────────────────────────────────────────────────────────
app.post('/match', (req, res) => {
  const { item, requesters } = req.body;

  if (!item || !requesters || !Array.isArray(requesters)) {
    return res.status(400).json({ error: 'Invalid payload: item and requesters array required.' });
  }

  console.log(`\n🔍 Match request for Item ID: ${item.id}`);
  console.log(`   📍 Item location: (${item.lat}, ${item.lng}), radius: ${item.max_radius_km}km`);
  console.log(`   👥 Total requesters: ${requesters.length}`);

  const scores = computeMatchScores(item, requesters);
  const eligible = scores.filter(s => !s.disqualified);
  const disqualified = scores.filter(s => s.disqualified);

  console.log(`   ✅ Eligible: ${eligible.length} | ❌ Disqualified: ${disqualified.length}`);

  if (eligible.length === 0) {
    console.log('   ⚠️  No eligible matches found.');
    return res.json({ winner: null, scores, filtered_count: disqualified.length });
  }

  // Sort by score descending — winner is index 0
  eligible.sort((a, b) => b.score - a.score);
  const winner = eligible[0];

  console.log(`   🏆 Winner: ${winner.name} (ID: ${winner.requester_id}) | Score: ${winner.score}`);

  return res.json({
    winner,
    scores: [...eligible, ...disqualified],
    filtered_count: disqualified.length
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'Matching Engine', port: PORT });
});

app.listen(PORT, () => {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║  🧮 Matching Microservice (RMI Equivalent)            ║');
  console.log(`║  🚀 Running at http://localhost:${PORT}                 ║`);
  console.log('║  📡 Awaiting match requests from main server...       ║');
  console.log('╚══════════════════════════════════════════════════════╝');
});
