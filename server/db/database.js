// db/database.js — Database Layer (JPA Equivalent)
// Uses sqlite3 with async/callback-based API (prebuilt Windows binaries)

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const DB_PATH = path.join(__dirname, 'reuse_platform.db');

let db;

function getDb() {
  if (!db) {
    db = new sqlite3.Database(DB_PATH, (err) => {
      if (err) console.error('DB open error:', err);
    });
    db.run('PRAGMA journal_mode = WAL');
    db.run('PRAGMA foreign_keys = ON');
  }
  return db;
}

// Promisified helpers
function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    getDb().run(sql, params, function(err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}
function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    getDb().get(sql, params, (err, row) => { if (err) reject(err); else resolve(row); });
  });
}
function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    getDb().all(sql, params, (err, rows) => { if (err) reject(err); else resolve(rows); });
  });
}

async function initializeSchema() {
  const schema = `
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      lat REAL NOT NULL DEFAULT 0,
      lng REAL NOT NULL DEFAULT 0,
      address TEXT DEFAULT '',
      search_radius_km REAL NOT NULL DEFAULT 10,
      reputation_score REAL NOT NULL DEFAULT 50,
      avatar_color TEXT NOT NULL DEFAULT '#6366f1',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      condition TEXT NOT NULL DEFAULT 'Good',
      image_url TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'available',
      donor_id INTEGER NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      address TEXT DEFAULT '',
      max_radius_km REAL NOT NULL DEFAULT 10,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME,
      FOREIGN KEY (donor_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      requester_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      urgency_level INTEGER NOT NULL DEFAULT 1,
      message TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (item_id) REFERENCES items(id),
      FOREIGN KEY (requester_id) REFERENCES users(id),
      UNIQUE(item_id, requester_id)
    );
    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      winner_id INTEGER NOT NULL,
      donor_id INTEGER NOT NULL,
      match_score REAL NOT NULL DEFAULT 0,
      distance_km REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'confirmed',
      pickup_arranged_at DATETIME,
      completed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (item_id) REFERENCES items(id),
      FOREIGN KEY (winner_id) REFERENCES users(id),
      FOREIGN KEY (donor_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      meta TEXT DEFAULT '{}',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `;

  // Run each statement separately
  for (const stmt of schema.split(';').map(s => s.trim()).filter(s => s)) {
    await run(stmt);
  }

  const count = await get('SELECT COUNT(*) as c FROM users');
  if (count.c === 0) await seedDemoData();
}

async function seedDemoData() {
  console.log('🌱 Seeding demo data...');
  const hash = bcrypt.hashSync('password123', 10);

  const users = [
    ['Aryan Sharma',  'aryan@demo.com',  hash, 19.0760, 72.8777, 'Bandra, Mumbai',  15, 85, '#6366f1'],
    ['Priya Patel',   'priya@demo.com',  hash, 19.0550, 72.8312, 'Andheri, Mumbai', 10, 72, '#ec4899'],
    ['Rahul Gupta',   'rahul@demo.com',  hash, 19.1136, 72.8697, 'Goregaon, Mumbai',12, 60, '#f59e0b'],
    ['Sunita Rao',    'sunita@demo.com', hash, 19.0330, 72.8650, 'Mahim, Mumbai',    8, 90, '#10b981'],
    ['Dev Kumar',     'dev@demo.com',    hash, 19.0200, 72.8560, 'Dadar, Mumbai',   10, 45, '#3b82f6'],
  ];

  const userIds = [];
  for (const u of users) {
    const r = await run(
      'INSERT INTO users (name, email, password_hash, lat, lng, address, search_radius_km, reputation_score, avatar_color) VALUES (?,?,?,?,?,?,?,?,?)',
      u
    );
    userIds.push(r.lastID);
  }

  const items = [
    ['Vintage Bicycle',      'A fully functional bicycle, lightly used. Great for commuting.',   'Sports',      'Good',      userIds[0], 19.0760, 72.8777, 'Bandra, Mumbai',  10],
    ['Study Table',          'Wooden study table in good condition, 4 drawers.',                  'Furniture',   'Fair',      userIds[1], 19.0550, 72.8312, 'Andheri, Mumbai',  8],
    ['Children Books Set',   '30+ books for ages 5-12. Perfect for donation.',                   'Books',       'Good',      userIds[2], 19.1136, 72.8697, 'Goregaon, Mumbai',15],
    ['Microwave Oven',       'Working microwave, 20L. Upgraded to new one.',                    'Electronics', 'Good',      userIds[3], 19.0330, 72.8650, 'Mahim, Mumbai',    5],
    ['Winter Clothes Bundle','Mix of warm jackets, sweaters. Various sizes.',                    'Clothing',    'Good',      userIds[0], 19.0780, 72.8790, 'Bandra, Mumbai',  12],
    ['Yoga Mat',             'Barely used yoga mat, 6mm thick.',                                'Sports',      'Excellent', userIds[4], 19.0200, 72.8560, 'Dadar, Mumbai',    8],
  ];

  const itemIds = [];
  for (const item of items) {
    const r = await run(
      'INSERT INTO items (title, description, category, condition, donor_id, lat, lng, address, max_radius_km) VALUES (?,?,?,?,?,?,?,?,?)',
      item
    );
    itemIds.push(r.lastID);
  }

  const requests = [
    [itemIds[0], userIds[1], 3, 'I really need a bike for my daily commute to work!'],
    [itemIds[0], userIds[2], 2, 'Would love to use this for evening rides.'],
    [itemIds[0], userIds[4], 1, 'Interested if still available.'],
    [itemIds[1], userIds[0], 2, 'My kid needs a study table urgently for exams.'],
    [itemIds[2], userIds[3], 3, 'Collections for neighbourhood school!'],
  ];

  for (const req of requests) {
    await run('INSERT INTO requests (item_id, requester_id, urgency_level, message) VALUES (?,?,?,?)', req);
  }

  console.log('✅ Demo data seeded successfully');
}

async function initDb() {
  getDb();
  await initializeSchema();
}

module.exports = { getDb, run, get, all, initDb };
