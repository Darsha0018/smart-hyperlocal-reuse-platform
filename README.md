# 🌿 Smart Hyperlocal Reuse & Redistribution Platform

> **ReuseHub** — Connect with neighbors to give and receive unused items. Reduce waste, build community, make a difference.

---

## 🏗️ Architecture Overview

This is a **multi-tier distributed web application** with the following layers:

```
┌─────────────────────────────────────────────────────────────────────┐
│  CLIENT TIER (Presentation Layer)                                   │
│  HTML + CSS + JavaScript (SPA) — Vanilla, no frameworks            │
└────────────────────────────┬────────────────────────────────────────┘
                             │ HTTP REST + WebSocket (Socket.io)
┌────────────────────────────▼────────────────────────────────────────┐
│  APPLICATION TIER (Business Logic Layer)                            │
│  Node.js + Express — REST API Server (Port 3000)                   │
│  Socket.io — Real-time notification relay (Java Socket equivalent) │
└────────────────────────────┬────────────────────────────────────────┘
                             │ HTTP (internal service call)
┌────────────────────────────▼────────────────────────────────────────┐
│  DISTRIBUTED MATCHING TIER (Computation Layer — RMI Equivalent)    │
│  Node.js Microservice — Matching Engine (Port 3001)               │
│  Haversine distance computation + Priority scoring algorithm       │
└────────────────────────────┬────────────────────────────────────────┘
                             │ SQLite via better-sqlite3
┌────────────────────────────▼────────────────────────────────────────┐
│  DATA TIER (Persistence Layer — JPA Equivalent)                    │
│  SQLite database — users, items, requests, matches, notifications  │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 🔧 Technology Stack

| Original Java Design | Modern Implementation | Rationale |
|---|---|---|
| Java Servlets + JSP | Node.js + Express REST | Zero JVM setup, 10x faster dev cycle |
| JPA + MySQL | SQLite + better-sqlite3 | Zero-config, same relational schema |
| Java Sockets | Socket.io (WebSockets) | Native browser support, real-time bi-directional |
| Java RMI | Node.js Microservice | Same SOA concept, isolated process |
| JSP Views | Vanilla HTML/CSS/JS | Modern SPA, no server-side templating |

---

## 📁 Project Structure

```
Smart Hyperlocal Reuse Platform/
│
├── server/                          # Main Application Server (Port 3000)
│   ├── index.js                     # Entry point — Express + Socket.io
│   ├── package.json
│   ├── db/
│   │   └── database.js              # SQLite schema + seed data (JPA equivalent)
│   └── routes/
│       ├── auth.js                  # Auth controller (register, login, me)
│       ├── items.js                 # Items CRUD + geo-distance
│       ├── requests.js              # Request management + socket trigger
│       ├── matches.js               # Match execution (calls matching service)
│       └── notifications.js        # Notification CRUD
│
├── matching-service/               # Distributed Matching Engine (RMI equivalent, Port 3001)
│   ├── index.js                    # Haversine + Priority scoring algorithm
│   └── package.json
│
└── public/                         # Frontend (served by main server)
    ├── index.html                  # SPA shell
    ├── css/
    │   └── styles.css              # Complete design system
    └── js/
        └── app.js                  # Full SPA logic
```

---

## 🚀 Running the Project

### Prerequisites
- Node.js v18+ installed

### Step 1: Install dependencies

```bash
# Install main server dependencies
cd server
npm install

# Install matching service dependencies
cd ../matching-service
npm install
```

### Step 2: Start the Matching Service (Terminal 1)
```bash
cd matching-service
npm start
```
> Runs on http://localhost:3001

### Step 3: Start the Main Server (Terminal 2)
```bash
cd server
npm start
```
> Runs on http://localhost:3000

### Step 4: Open Browser
Navigate to **http://localhost:3000**

---

## 🔐 Demo Accounts

| Name | Email | Password |
|---|---|---|
| Aryan Sharma | aryan@demo.com | password123 |
| Priya Patel | priya@demo.com | password123 |
| Rahul Gupta | rahul@demo.com | password123 |
| Sunita Rao | sunita@demo.com | password123 |
| Dev Kumar | dev@demo.com | password123 |

---

## 🎯 Feature Walkthrough

### 1. Browse the Feed
- Login and see available items near you, with real km distances
- Filter by category and radius

### 2. Request an Item
- Click any item card → see donor info, condition, distance
- Set urgency level (Low / Medium / High) — **this affects your match score!**
- Submit a request → donor gets instant notification

### 3. Donate an Item
- Click "Give Item" → fill in details, category, pickup radius
- Your item is instantly visible to nearby users

### 4. Run the Matching Algorithm
- Login as a donor who has items with requests (e.g., `aryan@demo.com`)
- Go to "My Items" → click the "🎯 Match" button
- **This calls the distributed Matching Microservice** which:
  - Filters by geo-radius using Haversine formula
  - Scores each requester: Distance (40%) + Urgency (35%) + Reputation (15%) + Wait time (10%)
  - Returns the winner with a full score breakdown
- Winner and all losers are notified via Socket.io in real-time

### 5. Real-time Notifications
- Open two browser tabs logged in as different users
- When a match is executed, the winner sees an instant 🎉 toast notification

---

## 🧮 Matching Algorithm

```
Score = Distance Score (0-40) + Urgency Score (0-35) + Reputation Score (0-15) + Wait Bonus (0-10)

1. DISTANCE (40pts max):
   score = 40 × (1 - distance/max_radius)
   → Closer users score higher

2. URGENCY (35pts max):
   score = (urgency_level/3) × 35
   → High urgency (level 3) = 35pts, Low (level 1) = 11.67pts

3. REPUTATION (15pts max):
   score = (reputation_score/100) × 15
   → Trust score built over platform interactions

4. WAIT BONUS (10pts max):
   score = min(10, request_age_in_hours × 2)
   → Prevents brand-new requesters from always winning
```

---

## 📡 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | /api/auth/register | Create new account |
| POST | /api/auth/login | Login |
| GET | /api/auth/me | Get current user |
| GET | /api/items | Get all available items with distances |
| GET | /api/items/my | Get my donated items |
| GET | /api/items/:id | Get item detail with requests |
| POST | /api/items | Post a new item |
| DELETE | /api/items/:id | Remove an item |
| POST | /api/requests | Submit a request |
| GET | /api/requests/my | My submitted requests |
| POST | /api/matches/execute | Trigger matching algorithm |
| GET | /api/matches/history | Match history |
| GET | /api/notifications | Get notifications |
| PATCH | /api/notifications/read-all | Mark all notifications read |
| GET | /api/stats | Platform statistics |

---

## 🗄️ Database Schema

```sql
users         (id, name, email, password_hash, lat, lng, address, search_radius_km, reputation_score, avatar_color)
items         (id, title, description, category, condition, status, donor_id, lat, lng, address, max_radius_km)
requests      (id, item_id, requester_id, status, urgency_level, message, created_at)
matches       (id, item_id, winner_id, donor_id, match_score, distance_km, created_at)
notifications (id, user_id, type, title, message, is_read, meta, created_at)
```
