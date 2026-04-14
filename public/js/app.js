// public/js/app.js — Frontend Application Logic
// ═══════════════════════════════════════════════════════════════════
// Connects to the server via REST APIs and Socket.io (real-time).
// Manages all UI state and user interactions.
// ═══════════════════════════════════════════════════════════════════

const API_BASE = '/api';
let token = localStorage.getItem('rh_token');
let currentUser = null;
let socket = null;
let allItems = [];
let selectedUrgency = 2;

// ─────────────────────────────────────────────────────────────────────────────
// INITIALIZATION
// ─────────────────────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  if (token) {
    const ok = await fetchCurrentUser();
    if (ok) {
      initApp();
    } else {
      showAuthOverlay();
    }
  } else {
    showAuthOverlay();
  }
});

function showAuthOverlay() {
  document.getElementById('auth-overlay').style.display = 'flex';
  document.getElementById('app').classList.add('hidden');
}

function initApp() {
  document.getElementById('auth-overlay').style.display = 'none';
  document.getElementById('app').classList.remove('hidden');

  updateNavUser();
  connectSocket();
  loadStats();
  loadFeed();
  loadNotifications();
}

// ─────────────────────────────────────────────────────────────────────────────
// SOCKET.IO — Real-time Connection (Java Socket Equivalent)
// ─────────────────────────────────────────────────────────────────────────────
function connectSocket() {
  socket = io({ auth: { token } });

  socket.on('connect', () => {
    console.log('🔌 Socket connected:', socket.id);
  });

  socket.on('users_online', (data) => {
    document.getElementById('stat-online').textContent = data.count;
  });

  socket.on('notification', (data) => {
    showToast(data.title, data.message, 'info');
    loadNotifications();
  });

  socket.on('match_won', (data) => {
    showToast('🎉 ' + data.title, data.message, 'success', 8000);
    loadNotifications();
    loadStats();
    // Reload relevant pages
    if (document.getElementById('page-my-requests').classList.contains('active')) loadMyRequests();
    if (document.getElementById('page-feed').classList.contains('active')) loadFeed();
  });

  socket.on('match_lost', (data) => {
    showToast(data.title, data.message, 'warning', 5000);
    loadNotifications();
    if (document.getElementById('page-my-requests').classList.contains('active')) loadMyRequests();
  });

  socket.on('disconnect', () => {
    console.log('🔌 Socket disconnected');
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// AUTH FUNCTIONS
// ─────────────────────────────────────────────────────────────────────────────
async function handleLogin() {
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  const btn = document.getElementById('login-btn');

  errEl.textContent = '';
  if (!email || !password) { errEl.textContent = 'Please fill in all fields.'; return; }

  setLoading(btn, true);
  try {
    const data = await post('/auth/login', { email, password });
    token = data.token;
    localStorage.setItem('rh_token', token);
    currentUser = data.user;
    initApp();
  } catch (err) {
    errEl.textContent = err.message || 'Login failed.';
  } finally {
    setLoading(btn, false);
  }
}

async function handleRegister() {
  const name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const address = document.getElementById('reg-address').value.trim();
  const lat = parseFloat(document.getElementById('reg-lat').value) || 19.0760;
  const lng = parseFloat(document.getElementById('reg-lng').value) || 72.8777;
  const errEl = document.getElementById('reg-error');
  const btn = document.getElementById('reg-btn');

  errEl.textContent = '';
  if (!name || !email || !password) { errEl.textContent = 'Please fill in all required fields.'; return; }
  if (password.length < 6) { errEl.textContent = 'Password must be at least 6 characters.'; return; }

  setLoading(btn, true);
  try {
    const data = await post('/auth/register', { name, email, password, lat, lng, address, searchRadius: 10 });
    token = data.token;
    localStorage.setItem('rh_token', token);
    currentUser = data.user;
    initApp();
  } catch (err) {
    errEl.textContent = err.message || 'Registration failed.';
  } finally {
    setLoading(btn, false);
  }
}

function handleLogout() {
  localStorage.removeItem('rh_token');
  token = null;
  currentUser = null;
  if (socket) socket.disconnect();
  socket = null;
  showAuthOverlay();
  document.getElementById('user-dropdown').classList.add('hidden');
}

function detectLocation() {
  if (!navigator.geolocation) { showToast('Error', 'Geolocation not supported.', 'error'); return; }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      document.getElementById('reg-lat').value = pos.coords.latitude.toFixed(4);
      document.getElementById('reg-lng').value = pos.coords.longitude.toFixed(4);
      showToast('Location Detected', 'Your coordinates have been filled in.', 'success');
    },
    () => showToast('Location Error', 'Could not get your location.', 'error')
  );
}

async function fetchCurrentUser() {
  try {
    const data = await get('/auth/me');
    currentUser = data.user;
    return true;
  } catch {
    localStorage.removeItem('rh_token');
    token = null;
    return false;
  }
}

function updateNavUser() {
  if (!currentUser) return;
  document.getElementById('nav-avatar').textContent = currentUser.name[0].toUpperCase();
  document.getElementById('nav-avatar').style.backgroundColor = currentUser.avatar_color;
  document.getElementById('nav-username').textContent = currentUser.name.split(' ')[0];

  document.getElementById('dd-avatar').textContent = currentUser.name[0].toUpperCase();
  document.getElementById('dd-avatar').style.backgroundColor = currentUser.avatar_color;
  document.getElementById('dd-name').textContent = currentUser.name;
  document.getElementById('dd-email').textContent = currentUser.email;
  document.getElementById('dd-rep').textContent = currentUser.reputation_score;
}

function showLogin() {
  document.getElementById('register-form').classList.remove('active');
  document.getElementById('login-form').classList.add('active');
}
function showRegister() {
  document.getElementById('login-form').classList.remove('active');
  document.getElementById('register-form').classList.add('active');
}

// ─────────────────────────────────────────────────────────────────────────────
// PAGE NAVIGATION
// ─────────────────────────────────────────────────────────────────────────────
function showPage(pageKey) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));

  document.getElementById(`page-${pageKey}`).classList.add('active');
  const tab = document.getElementById(`tab-${pageKey}`);
  if (tab) tab.classList.add('active');

  // Load page data
  const loaders = {
    'feed': loadFeed,
    'my-items': loadMyItems,
    'my-requests': loadMyRequests,
    'match-history': loadMatchHistory,
  };
  if (loaders[pageKey]) loaders[pageKey]();

  // Close dropdowns
  document.getElementById('user-dropdown').classList.add('hidden');
  document.getElementById('notif-panel').classList.add('hidden');
}

// ─────────────────────────────────────────────────────────────────────────────
// STATS
// ─────────────────────────────────────────────────────────────────────────────
async function loadStats() {
  try {
    const data = await fetch(`${API_BASE}/stats`).then(r => r.json());
    document.getElementById('stat-items').textContent = data.available_items;
    document.getElementById('stat-users').textContent = data.total_users;
    document.getElementById('stat-matches').textContent = data.total_matches;
    document.getElementById('stat-online').textContent = data.online_users;
  } catch (e) { console.warn('Stats load failed:', e); }
}

// ─────────────────────────────────────────────────────────────────────────────
// FEED — Browse Available Items
// ─────────────────────────────────────────────────────────────────────────────
async function loadFeed() {
  const grid = document.getElementById('items-grid');
  grid.innerHTML = '<div class="loading-spinner"><div class="spinner"></div><p>Loading items near you...</p></div>';

  try {
    const data = await get('/items');
    allItems = data.items || [];
    renderFeed(allItems);
  } catch (err) {
    grid.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Error loading items</h3><p>${err.message}</p></div>`;
  }
}

function filterItems() {
  const category = document.getElementById('filter-category').value;
  const radius = parseFloat(document.getElementById('filter-radius').value) || Infinity;

  const filtered = allItems.filter(item => {
    const catMatch = !category || item.category === category;
    const radMatch = parseFloat(item.distance_km) <= radius;
    return catMatch && radMatch;
  });
  renderFeed(filtered);
}

function renderFeed(items) {
  const grid = document.getElementById('items-grid');
  if (!items.length) {
    grid.innerHTML = `<div class="empty-state">
      <div class="empty-icon">📭</div>
      <h3>No items found nearby</h3>
      <p>Try expanding your search radius or check back later. Be the first to donate!</p>
    </div>`;
    return;
  }

  grid.innerHTML = items.map(item => `
    <div class="item-card" onclick="openItemModal(${item.id})" id="item-card-${item.id}">
      <div class="item-card-image">
        <span>${getCategoryEmoji(item.category)}</span>
        <span class="item-distance-badge">📍 ${item.distance_km}km</span>
        <span class="item-status-badge status-${item.status}">${item.status}</span>
      </div>
      <div class="item-card-body">
        <div class="item-card-title">${escHtml(item.title)}</div>
        <div class="item-card-desc">${escHtml(item.description)}</div>
        <span class="item-condition-tag">📊 ${item.condition}</span>
        <div class="item-card-footer" style="margin-top:12px">
          <div class="item-donor">
            <div class="user-avatar" style="width:22px;height:22px;font-size:0.65rem;background:${item.donor_avatar_color}">${item.donor_name[0]}</div>
            ${escHtml(item.donor_name)}
          </div>
          <span class="item-category-tag">${item.category}</span>
        </div>
      </div>
    </div>
  `).join('');
}

// ─────────────────────────────────────────────────────────────────────────────
// ITEM DETAIL MODAL
// ─────────────────────────────────────────────────────────────────────────────
async function openItemModal(itemId) {
  const modal = document.getElementById('item-modal');
  const content = document.getElementById('modal-content');
  modal.classList.remove('hidden');
  content.innerHTML = '<div class="loading-spinner" style="padding:40px"><div class="spinner"></div></div>';

  try {
    const data = await get(`/items/${itemId}`);
    const { item, my_request, request_count } = data;
    const isOwner = item.donor_id === currentUser.id;

    content.innerHTML = `
      <div class="modal-item-header">
        <div class="modal-item-icon">${getCategoryEmoji(item.category)}</div>
        <div>
          <div class="modal-item-title">${escHtml(item.title)}</div>
          <div class="modal-item-tags">
            <span class="item-category-tag">${item.category}</span>
            <span class="item-condition-tag">📊 ${item.condition}</span>
            <span class="item-status-badge status-${item.status}">${item.status}</span>
          </div>
          <div style="margin-top:8px;font-size:0.8rem;color:var(--text-muted)">
            📍 ${item.address || 'Location not specified'} &nbsp;|&nbsp; 🔄 Radius: ${item.max_radius_km}km &nbsp;|&nbsp; 📏 ${item.distance_km}km from you
          </div>
        </div>
      </div>
      <div class="modal-body">
        <div class="modal-section">
          <div class="modal-section-title">Description</div>
          <div class="modal-desc">${escHtml(item.description)}</div>
        </div>
        <div class="modal-section">
          <div class="modal-section-title">Donor</div>
          <div class="donor-info-box">
            <div class="user-avatar" style="background:${item.donor_avatar_color}">${item.donor_name[0]}</div>
            <div>
              <div class="donor-info-name">${escHtml(item.donor_name)}</div>
              <div class="donor-info-rep">⭐ Reputation: ${item.donor_reputation} &nbsp;|&nbsp; 📦 ${request_count} request${request_count !== 1 ? 's' : ''} so far</div>
            </div>
          </div>
        </div>

        ${isOwner ? renderOwnerSection(data) : renderRequesterSection(item, my_request)}
      </div>
    `;
  } catch (err) {
    content.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Failed to load item</h3><p>${err.message}</p></div>`;
  }
}

function renderOwnerSection(data) {
  const { item, requests } = data;
  if (item.status !== 'available') {
    return `<div style="text-align:center;padding:16px;color:var(--text-muted)">This item is no longer available.</div>`;
  }
  const reqRows = requests.length ? requests.map(r => `
    <div class="requester-row">
      <div class="user-avatar" style="width:24px;height:24px;font-size:0.65rem;background:${r.requester_avatar_color}">${r.requester_name[0]}</div>
      <span class="requester-name">${escHtml(r.requester_name)}</span>
      <span class="urgency-badge urgency-${r.urgency_level}">${['Low','Med','High'][r.urgency_level-1]}</span>
      ${r.message ? `<span style="font-size:0.75rem;color:var(--text-muted);flex:2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">"${escHtml(r.message)}"</span>` : ''}
    </div>`).join('') : `<div style="padding:12px 14px;font-size:0.82rem;color:var(--text-muted)">No requests yet.</div>`;

  return `
    <div class="modal-section">
      <div class="modal-section-title">Requesters (${requests.length})</div>
      <div class="requesters-panel">
        <div class="requesters-panel-header">Pending Requests</div>
        ${reqRows}
      </div>
    </div>
    ${requests.length > 0 ? `
    <div class="modal-request-actions" style="justify-content:flex-end">
      <button class="btn btn-green" onclick="triggerMatch(${item.id})">
        🎯 Run Matching Algorithm
      </button>
    </div>
    ` : ''}
  `;
}

function renderRequesterSection(item, myRequest) {
  if (item.status !== 'available') {
    return `<div style="background:rgba(99,102,241,0.06);border:1px solid rgba(99,102,241,0.15);border-radius:12px;padding:18px;text-align:center;color:var(--text-muted)">
      <div style="font-size:2rem;margin-bottom:8px">🔒</div>
      <div style="font-weight:600;color:var(--text-primary)">This item has been claimed</div>
    </div>`;
  }

  if (myRequest) {
    const statusColors = { pending: 'amber', accepted: 'green', rejected: 'red' };
    const color = statusColors[myRequest.status] || 'amber';
    return `<div style="background:rgba(34,197,94,0.06);border:1px solid rgba(34,197,94,0.2);border-radius:12px;padding:18px;text-align:center">
      <div style="font-size:2rem;margin-bottom:8px">✅</div>
      <div style="font-weight:700;color:var(--text-primary);margin-bottom:4px">Request Submitted</div>
      <div style="font-size:0.85rem;color:var(--text-muted)">Status: <strong style="color:var(--accent-${color})">${myRequest.status.toUpperCase()}</strong></div>
      <div style="font-size:0.78rem;color:var(--text-muted);margin-top:8px">Urgency: ${['Low 🟢','Medium 🟡','High 🔴'][myRequest.urgency_level-1]}</div>
      ${myRequest.message ? `<div style="font-size:0.78rem;color:var(--text-muted);margin-top:8px;font-style:italic">"${escHtml(myRequest.message)}"</div>` : ''}
    </div>`;
  }

  return `
    <div class="request-form-section" id="req-form-${item.id}">
      <h4>Request this Item</h4>
      <div class="form-group" style="margin-bottom:14px">
        <label>Urgency Level</label>
        <div class="urgency-selector">
          <button class="urgency-option" onclick="setUrgency(1,this)">🟢 Low</button>
          <button class="urgency-option selected" onclick="setUrgency(2,this)">🟡 Medium</button>
          <button class="urgency-option" onclick="setUrgency(3,this)">🔴 High</button>
        </div>
      </div>
      <div class="form-group">
        <label>Message to Donor (optional)</label>
        <textarea id="req-message-${item.id}" rows="2" placeholder="Why do you need this item?"></textarea>
      </div>
      <div class="modal-request-actions">
        <button class="btn btn-ghost" onclick="closeItemModal()">Cancel</button>
        <button class="btn btn-primary" onclick="submitRequest(${item.id})">
          📨 Submit Request
        </button>
      </div>
    </div>
  `;
}

function setUrgency(level, btn) {
  selectedUrgency = level;
  btn.parentElement.querySelectorAll('.urgency-option').forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');
}

async function submitRequest(itemId) {
  const message = document.getElementById(`req-message-${itemId}`)?.value.trim() || '';
  try {
    await post('/requests', { itemId, urgencyLevel: selectedUrgency, message });
    showToast('Request Submitted!', 'Your request has been sent to the donor.', 'success');
    closeItemModal();
    loadFeed();
  } catch (err) {
    showToast('Request Failed', err.message, 'error');
  }
}

function closeItemModal() {
  document.getElementById('item-modal').classList.add('hidden');
}
function closeModalOnOverlay(e) {
  if (e.target === document.getElementById('item-modal')) closeItemModal();
}

// ─────────────────────────────────────────────────────────────────────────────
// MY ITEMS
// ─────────────────────────────────────────────────────────────────────────────
async function loadMyItems() {
  const list = document.getElementById('my-items-list');
  list.innerHTML = '<div class="loading-spinner"><div class="spinner"></div><p>Loading your items...</p></div>';

  try {
    const data = await get('/items/my');
    const items = data.items || [];

    if (!items.length) {
      list.innerHTML = `<div class="empty-state">
        <div class="empty-icon">📦</div>
        <h3>You haven't donated anything yet</h3>
        <p>Click "Give Item" to post your first item and help someone in your community!</p>
      </div>`;
      list.style.display = 'block';
      return;
    }

    list.style.display = 'grid';
    list.innerHTML = items.map(item => `
      <div class="my-item-card" id="my-item-${item.id}">
        <div class="my-item-icon">${getCategoryEmoji(item.category)}</div>
        <div class="my-item-info">
          <div class="my-item-title">${escHtml(item.title)}</div>
          <div class="my-item-meta">
            <span class="item-status-badge status-${item.status}">${item.status}</span>
            <span>📂 ${item.category}</span>
            <span class="request-count-chip">📋 ${item.request_count} request${item.request_count !== 1 ? 's' : ''}</span>
            <span>📅 ${formatDate(item.created_at)}</span>
          </div>
        </div>
        <div class="my-item-actions">
          ${item.status === 'available' && item.request_count > 0 ? `
            <button class="btn btn-green" onclick="openItemModal(${item.id}); event.stopPropagation()">
              🎯 Match
            </button>` : ''}
          <button class="btn btn-danger" onclick="deleteItem(${item.id}); event.stopPropagation()">
            🗑 Remove
          </button>
        </div>
      </div>
    `).join('');
  } catch (err) {
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Error loading items</h3><p>${err.message}</p></div>`;
  }
}

async function deleteItem(itemId) {
  if (!confirm('Are you sure you want to remove this item?')) return;
  try {
    await del(`/items/${itemId}`);
    showToast('Item Removed', 'Your item has been removed from the platform.', 'info');
    loadMyItems();
    loadStats();
  } catch (err) {
    showToast('Error', err.message, 'error');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// ADD ITEM
// ─────────────────────────────────────────────────────────────────────────────
async function handleAddItem() {
  const title = document.getElementById('item-title').value.trim();
  const description = document.getElementById('item-desc').value.trim();
  const category = document.getElementById('item-category').value;
  const condition = document.getElementById('item-condition').value;
  const address = document.getElementById('item-address').value.trim();
  const maxRadius = parseFloat(document.getElementById('item-radius').value) || 10;
  const errEl = document.getElementById('item-error');

  errEl.textContent = '';
  if (!title || !description || !category) {
    errEl.textContent = 'Please fill in title, description, and category.';
    return;
  }

  try {
    await post('/items', { title, description, category, condition, address, maxRadius });
    showToast('Item Posted!', `"${title}" is now live and visible to your community.`, 'success');

    // Reset form
    ['item-title', 'item-desc', 'item-address'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('item-category').value = '';
    document.getElementById('item-condition').value = 'Good';
    document.getElementById('item-radius').value = '10';

    showPage('my-items');
    loadStats();
  } catch (err) {
    errEl.textContent = err.message || 'Failed to post item.';
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MY REQUESTS
// ─────────────────────────────────────────────────────────────────────────────
async function loadMyRequests() {
  const list = document.getElementById('my-requests-list');
  list.innerHTML = '<div class="loading-spinner"><div class="spinner"></div><p>Loading your requests...</p></div>';

  try {
    const data = await get('/requests/my');
    const requests = data.requests || [];

    if (!requests.length) {
      list.innerHTML = `<div class="empty-state">
        <div class="empty-icon">📋</div>
        <h3>No requests yet</h3>
        <p>Browse available items in the Feed and request the ones you need!</p>
      </div>`;
      return;
    }

    list.innerHTML = requests.map(r => `
      <div class="request-card" id="req-${r.id}">
        <div class="req-left">
          <div class="req-icon">${getCategoryEmoji(r.category)}</div>
          <div class="req-info">
            <div class="req-title">${escHtml(r.item_title)}</div>
            <div class="req-meta">
              Donor: ${escHtml(r.donor_name)} &nbsp;|&nbsp;
              Requested: ${formatDate(r.created_at)} &nbsp;|&nbsp;
              Item: <span class="item-status-badge status-${r.item_status}" style="position:static;margin:0 4px">${r.item_status}</span>
            </div>
            ${r.message ? `<div style="font-size:0.78rem;color:var(--text-muted);margin-top:4px;font-style:italic">"${escHtml(r.message)}"</div>` : ''}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-shrink:0">
          <span class="urgency-badge urgency-${r.urgency_level}">${['Low','Medium','High'][r.urgency_level-1]} Priority</span>
          <span class="item-status-badge status-${r.status === 'accepted' ? 'available' : r.status === 'rejected' ? 'claimed' : 'pending'}">${r.status}</span>
        </div>
      </div>
    `).join('');
  } catch (err) {
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Error</h3><p>${err.message}</p></div>`;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MATCH HISTORY
// ─────────────────────────────────────────────────────────────────────────────
async function loadMatchHistory() {
  const list = document.getElementById('match-history-list');
  list.innerHTML = '<div class="loading-spinner"><div class="spinner"></div><p>Loading match history...</p></div>';

  try {
    const data = await get('/matches/history');
    const matches = data.matches || [];

    if (!matches.length) {
      list.innerHTML = `<div class="empty-state">
        <div class="empty-icon">🏆</div>
        <h3>No matches yet</h3>
        <p>Participate in requesting items or donate to see your match history here!</p>
      </div>`;
      return;
    }

    list.innerHTML = matches.map(m => {
      const isWinner = m.winner_id === currentUser.id;
      const isDonor  = m.donor_id  === currentUser.id;
      return `
        <div class="match-card">
          <div class="match-trophy">${isWinner ? '🏆' : isDonor ? '🎁' : '📦'}</div>
          <div class="match-info">
            <div class="match-title">${escHtml(m.item_title)}</div>
            <div class="match-meta">
              <span>${isWinner ? '✅ You received this item' : isDonor ? `🎁 Donated to ${escHtml(m.winner_name)}` : ''}</span>
              <span>📏 ${m.distance_km}km distance</span>
              <span>📅 ${formatDate(m.created_at)}</span>
              <span>📂 ${m.category}</span>
            </div>
          </div>
          <div class="score-badge">
            <span class="score-value">${m.match_score}</span>
            <span class="score-label">Match Score</span>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Error</h3><p>${err.message}</p></div>`;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MATCHING ENGINE TRIGGER (Calls RMI-equivalent microservice via main server)
// ─────────────────────────────────────────────────────────────────────────────
async function triggerMatch(itemId) {
  closeItemModal();

  const matchModal = document.getElementById('match-modal');
  const matchContent = document.getElementById('match-modal-content');
  matchModal.classList.remove('hidden');
  matchContent.innerHTML = `
    <div class="match-result-header">
      <div class="match-result-icon">🧮</div>
      <div class="match-result-title">Running Matching Algorithm</div>
      <div class="match-result-sub">Calculating distances & priority scores...</div>
    </div>
    <div style="display:flex;align-items:center;justify-content:center;padding:40px">
      <div class="spinner"></div>
    </div>
  `;

  try {
    const data = await post('/matches/execute', { itemId });
    renderMatchResult(data);
    loadStats();
    loadMyItems();
  } catch (err) {
    matchContent.innerHTML = `
      <div class="match-result-header" style="background:rgba(239,68,68,0.05)">
        <div class="match-result-icon">❌</div>
        <div class="match-result-title">Matching Failed</div>
        <div class="match-result-sub">${err.message}</div>
      </div>
      <div style="padding:20px;text-align:center">
        <button class="btn btn-ghost" onclick="closeMatchModal()">Close</button>
      </div>
    `;
  }
}

function renderMatchResult(data) {
  const { winner, scores, total_requesters, filtered_count } = data;
  const content = document.getElementById('match-modal-content');

  // Find full winner data from scores array (which has score, distance_km, breakdown)
  const winnerFull = scores.find(s => s.requester_id === winner.id) || {};
  const breakdown = winnerFull.breakdown || {};

  const scoreRows = [
    { label: '📍 Distance Score (40%)', value: breakdown.distance_score || 0, max: 40 },
    { label: '🚨 Urgency Score (35%)',  value: breakdown.urgency_score || 0,  max: 35 },
    { label: '⭐ Reputation (15%)',     value: breakdown.reputation_score || 0, max: 15 },
    { label: '⏰ Wait Bonus (10%)',     value: breakdown.wait_score || 0,      max: 10 },
  ];

  const allRows = (scores || []).map(s => `
    <tr class="${s.requester_id === winner.id ? 'winner-row' : ''} ${s.disqualified ? 'disq-row' : ''}">
      <td>${s.disqualified ? '❌' : s.requester_id === winner.id ? '🏆' : '•'} ${escHtml(s.name)}</td>
      <td>${s.distance_km}km</td>
      <td>${s.disqualified ? 'Out of radius' : s.score}</td>
    </tr>
  `).join('');

  content.innerHTML = `
    <div class="match-result-header">
      <div class="match-result-icon">🎉</div>
      <div class="match-result-title">Match Complete!</div>
      <div class="match-result-sub">Winner selected from ${total_requesters} requesters (${filtered_count} out of radius)</div>
    </div>
    <div class="match-result-body">
      <div class="match-winner-card">
        <div class="user-avatar large" style="background:var(--accent-green);color:#fff">${winner.name[0]}</div>
        <div>
          <div class="match-winner-label">🏆 Winner</div>
          <div class="match-winner-name">${escHtml(winner.name)}</div>
          <div class="match-winner-score">Total Score: ${winnerFull.score || 'N/A'} pts &nbsp;|&nbsp; Distance: ${winnerFull.distance_km || 'N/A'}km</div>
        </div>
      </div>

      <div class="score-breakdown">
        <div class="score-breakdown-title">Score Breakdown</div>
        ${scoreRows.map(r => `
          <div class="score-row">
            <div class="score-row-label">${r.label}</div>
            <div class="score-row-bar-track">
              <div class="score-row-bar-fill" style="width:${(r.value / r.max * 100).toFixed(0)}%"></div>
            </div>
            <div class="score-row-value">${r.value}</div>
          </div>
        `).join('')}
      </div>

      ${scores && scores.length > 1 ? `
      <div>
        <div class="score-breakdown-title">All Requesters</div>
        <table class="all-scores-table">
          <thead><tr><th>Requester</th><th>Distance</th><th>Score</th></tr></thead>
          <tbody>${allRows}</tbody>
        </table>
      </div>` : ''}

      <div style="display:flex;justify-content:flex-end;margin-top:20px">
        <button class="btn btn-ghost" onclick="closeMatchModal()">Close</button>
      </div>
    </div>
  `;
}

function closeMatchModal() {
  document.getElementById('match-modal').classList.add('hidden');
}

// ─────────────────────────────────────────────────────────────────────────────
// NOTIFICATIONS
// ─────────────────────────────────────────────────────────────────────────────
async function loadNotifications() {
  try {
    const data = await get('/notifications');
    const notifs = data.notifications || [];
    const unread = notifs.filter(n => !n.is_read).length;

    const badge = document.getElementById('notif-badge');
    if (unread > 0) {
      badge.textContent = unread > 9 ? '9+' : unread;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }

    const list = document.getElementById('notif-list');
    if (!notifs.length) {
      list.innerHTML = '<div class="notif-empty">No notifications yet</div>';
      return;
    }

    list.innerHTML = notifs.map(n => `
      <div class="notif-item ${n.is_read ? '' : 'unread'}" onclick="markRead(${n.id})">
        <div class="notif-item-title">${escHtml(n.title)}</div>
        <div class="notif-item-msg">${escHtml(n.message)}</div>
        <div class="notif-item-time">${formatDate(n.created_at)}</div>
      </div>
    `).join('');
  } catch (e) { console.warn('Notifications load failed:', e); }
}

function toggleNotifications() {
  const panel = document.getElementById('notif-panel');
  const dd = document.getElementById('user-dropdown');
  dd.classList.add('hidden');
  panel.classList.toggle('hidden');
  if (!panel.classList.contains('hidden')) loadNotifications();
}

async function markRead(id) {
  try {
    await fetch(`${API_BASE}/notifications/${id}/read`, { method: 'PATCH', headers: authHeaders() });
    loadNotifications();
  } catch (e) {}
}

async function markAllRead() {
  try {
    await fetch(`${API_BASE}/notifications/read-all`, { method: 'PATCH', headers: authHeaders() });
    loadNotifications();
  } catch (e) {}
}

function toggleUserMenu() {
  const dd = document.getElementById('user-dropdown');
  const notif = document.getElementById('notif-panel');
  notif.classList.add('hidden');
  dd.classList.toggle('hidden');
}

// Hide dropdowns on outside click
document.addEventListener('click', (e) => {
  const bell = document.getElementById('notif-bell');
  const panel = document.getElementById('notif-panel');
  const menu = document.getElementById('user-menu-btn');
  const dd = document.getElementById('user-dropdown');

  if (!bell?.contains(e.target) && !panel?.contains(e.target)) panel?.classList.add('hidden');
  if (!menu?.contains(e.target) && !dd?.contains(e.target)) dd?.classList.add('hidden');
});

// ─────────────────────────────────────────────────────────────────────────────
// TOAST NOTIFICATION SYSTEM
// ─────────────────────────────────────────────────────────────────────────────
function showToast(title, message, type = 'info', duration = 4000) {
  const icons = { success: '✅', error: '❌', info: '💡', warning: '⚠️' };
  const container = document.getElementById('toast-container');

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <div class="toast-icon">${icons[type]}</div>
    <div class="toast-body">
      <div class="toast-title">${escHtml(title)}</div>
      <div class="toast-msg">${escHtml(message)}</div>
    </div>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('exiting');
    toast.addEventListener('animationend', () => toast.remove());
  }, duration);
}

// ─────────────────────────────────────────────────────────────────────────────
// API HELPERS
// ─────────────────────────────────────────────────────────────────────────────
function authHeaders() {
  return { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` };
}

async function get(path) {
  const res = await fetch(`${API_BASE}${path}`, { headers: authHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function post(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function del(path) {
  const res = await fetch(`${API_BASE}${path}`, { method: 'DELETE', headers: authHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// ─────────────────────────────────────────────────────────────────────────────
// UTILITY HELPERS
// ─────────────────────────────────────────────────────────────────────────────
function setLoading(btn, loading) {
  if (loading) {
    btn.dataset.originalText = btn.innerHTML;
    btn.innerHTML = '<div class="spinner" style="width:18px;height:18px;border-width:2px"></div>';
    btn.disabled = true;
  } else {
    btn.innerHTML = btn.dataset.originalText;
    btn.disabled = false;
  }
}

function getCategoryEmoji(category) {
  const map = {
    Electronics: '💻', Furniture: '🪑', Clothing: '👕', Books: '📚',
    Sports: '⚽', Toys: '🧸', Kitchen: '🍳', Other: '📦'
  };
  return map[category] || '📦';
}

function escHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const now = new Date();
  const diffMs = now - d;
  const diffHrs = diffMs / 3600000;
  if (diffHrs < 1) return `${Math.floor(diffMs/60000)}m ago`;
  if (diffHrs < 24) return `${Math.floor(diffHrs)}h ago`;
  if (diffHrs < 168) return `${Math.floor(diffHrs/24)}d ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
