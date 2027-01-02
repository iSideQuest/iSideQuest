// friends.js — Friends system, invites, friend profiles
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { buildCollectionGameRow } from './collection-list.js?v=352';
import { resetThemeToDefault } from './theme.js?v=359';
import { get, onValue, ref, remove, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { getSavedName } from './account.js';
import { avatarHTML, updateAccountButtonUI } from './avatars-profile.js';
import { scannerAnimFrame, scannerStream, set_scannerAnimFrame, set_scannerStream } from './qr.js';
import { escapeHtml } from './game-notes.js';
import { currentUser, db, isHost, requireDb, roomCode, t } from './main.js';

// ── FRIENDS SYSTEM ────────────────────────────────────
const FRIEND_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let MAX_FRIENDS = 50; // v642: LIMITS in tier.js
const fitFriendCap = () => { MAX_FRIENDS = window.skLimitNow ? window.skLimitNow('friends') : 50; };
const friendsFull = () => t('maxFriendsReached').replace('{n}', MAX_FRIENDS);
window.addEventListener('sk-tier-changed', fitFriendCap); window.addEventListener('sk-limits-changed', fitFriendCap); setTimeout(fitFriendCap, 1500);
window.skFriendCount = () => Object.values(friendsData || {}).filter(v => v && v.status === 'accepted').length;
let friendsData = {}; // { friendUid: { status, addedAt, addedBy } }
let friendRequestUnsub = null;
// v589: what every friend and request needs for a row or a face: these small fields only. Their
// games, lists and awards are loaded when you open that friend (loadFullProfile).
const CARD = ['preferredName', 'avatar', 'color', 'title', 'gameCount'];
const friendProfiles = new Map();
const fullProfiles = new Map(); // uid -> { data, unsub, failed }
let screen = { render() {}, isOpen() { return false; }, scanned: null };
export function registerFriendsScreen(hooks) { screen = Object.assign(screen, hooks); }
export function getFriendsData() { return friendsData; }
export function getFriendProfile(uid) { const f = fullProfiles.get(uid); return (f && f.data) || friendProfiles.get(uid) || null; }
// Everything a friend shares. Stays live until sign-out, so opening them again downloads nothing.
export function fullProfileState(uid) { const f = fullProfiles.get(uid); return !f ? 'none' : f.data ? 'ready' : f.failed ? 'failed' : 'loading'; }
export function loadFullProfile(uid) {
  if (!db || !currentUser || !uid || fullProfiles.has(uid)) return;
  const f = { data: null, unsub: null, failed: false };
  fullProfiles.set(uid, f);
  const redraw = () => { if (screen.isOpen()) screen.render(); };
  f.unsub = onValue(ref(db, `users/${uid}`), snap => {
    if (fullProfiles.get(uid) !== f) return;
    f.data = snap.val() || {};
    redraw();
  }, () => { if (fullProfiles.get(uid) === f) { f.failed = true; redraw(); } });
}
export function dropFullProfile(uid) {
  const f = fullProfiles.get(uid);
  fullProfiles.delete(uid);
  if (f && f.unsub) try { f.unsub(); } catch {}
}
export function friendName(uid) {
  const p = friendProfiles.get(uid);
  return (p && p.preferredName) || localStorage.getItem('sk_preferred_name_' + uid) || 'Player';
}
export function friendAvatar(uid) {
  const p = friendProfiles.get(uid);
  return (p && p.avatar) || localStorage.getItem('sk_avatar_' + uid) || '👤';
}
export { MAX_FRIENDS };
// Wipe per-account state on sign-out so the next session (including guests)
// never sees the previous account's friends, invites, or listeners.
export function clearAccountState() {
  friendsData = {};
  friendProfiles.clear();
  [...fullProfiles.keys()].forEach(dropFullProfile);
  _inviteStatus.clear();
  stopHostInviteListener();
  stopFriendRequestListener();
  stopRoomInviteListener();
  resetThemeToDefault();
  updateAccountButtonUI();
}

function genFriendCode() {
  let code = '';
  for (let i = 0; i < 4; i++) code += FRIEND_CODE_CHARS[Math.floor(Math.random() * FRIEND_CODE_CHARS.length)];
  code += '-';
  for (let i = 0; i < 4; i++) code += FRIEND_CODE_CHARS[Math.floor(Math.random() * FRIEND_CODE_CHARS.length)];
  return code;
}

function friendCodePath() { return `users/${currentUser.uid}/friendCode`; }
function friendCodeIndexPath(code) { return `friendCodeIndex/${code}`; }
function friendsPath(uid) { return `friends/${uid || currentUser.uid}`; }
function friendPath(uid, friendUid) { return `friends/${uid || currentUser.uid}/${friendUid}`; }

export async function ensureFriendCode() {
  if (!db || !currentUser) return null;
  const uid = currentUser.uid;
  const localCode = localStorage.getItem('sk_friend_code_' + uid);
  if (localCode) return localCode;
  try {
    const snap = await get(ref(db, friendCodePath()));
    if (snap.exists()) {
      const code = snap.val();
      localStorage.setItem('sk_friend_code_' + uid, code);
      return code;
    }
  } catch (e) {}
  const code = genFriendCode();
  try {
    const existing = await get(ref(db, friendCodeIndexPath(code)));
    if (existing.exists()) return await ensureFriendCode();
    const updates = {};
    updates[friendCodePath()] = code;
    updates[friendCodeIndexPath(code)] = uid;
    await update(ref(db), updates);
    localStorage.setItem('sk_friend_code_' + uid, code);
    return code;
  } catch (e) { return code; }
}

function loadFriendsLocal() {
  if (!currentUser) return {};
  try { return JSON.parse(localStorage.getItem('sk_friends_' + currentUser.uid) || '{}'); } catch { return {}; }
}
function saveFriendsLocal(data) {
  if (!currentUser) return;
  localStorage.setItem('sk_friends_' + currentUser.uid, JSON.stringify(data));
}

window.openFriendsOverlay = async function() {
  if (!requireDb()) return;
  if (!currentUser) { if (window.showAlert) window.showAlert('Sign in to add friends.'); return; }
  if (window.openFriendsScreen) { window.openFriendsScreen(); }
  await loadFriendsData();
  screen.render();
};
export async function loadFriends() { await loadFriendsData(); }

window.closeFriendsOverlay = function() {
  if (window.closeFriendsScreen) window.closeFriendsScreen();
  closeAddFriendOverlay();
  stopFriendsListener();
};

// ── INVITE FRIENDS OVERLAY (Lobby) ──────────────────────
// v540: opens the Friends screen in its "Invite friends" view (same look as the
// Profile's Friends list). Set USE_INVITE_SCREEN = false to get the old pop-up back.
const USE_INVITE_SCREEN = true;
window.openInviteFriendsOverlay = async function() {
  if (!requireDb()) return;
  if (!currentUser) { if (window.showAlert) window.showAlert('Sign in to invite friends.'); return; }
  if (USE_INVITE_SCREEN && window.openFriendsScreen) {
    window.openFriendsScreen({ invite: true });
    await loadFriendsData();
    startFriendsListener();
    return;
  }
  document.getElementById('invite-friends-overlay').classList.add('show');
  await loadFriendsData();
  renderInviteFriendsList();
  startFriendsListener();
};

window.closeInviteFriendsOverlay = function() {
  document.getElementById('invite-friends-overlay').classList.remove('show');
  if (screen.isOpen() && window.closeFriendsScreen) window.closeFriendsScreen();
  stopFriendsListener();
};

export function renderInviteFriendsList() {
  const el = document.getElementById('invite-friends-list');
  if (!el) return;
  const accepted = Object.entries(friendsData)
    .filter(([, v]) => v && v.status === 'accepted')
    .sort((a, b) => {
      const na = localStorage.getItem('sk_preferred_name_' + a[0]) || 'Player';
      const nb = localStorage.getItem('sk_preferred_name_' + b[0]) || 'Player';
      return na.localeCompare(nb);
    });
  if (!accepted.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:0.85rem;text-align:center;padding:0.5rem;" data-i18n="noFriendsYet">No friends yet. Add someone with their code!</div>';
    return;
  }
  el.innerHTML = '';
  accepted.forEach(([uid]) => {
    const name = localStorage.getItem('sk_preferred_name_' + uid) || 'Player';
    const avatar = localStorage.getItem('sk_avatar_' + uid) || '👤';
    const st = _inviteStatus.get(uid);
    let statusText = '';
    let statusColor = '';
    if (st === 'sent') { statusText = 'Sent'; statusColor = '#4caf50'; }
    else if (st === 'joined') { statusText = 'Joined'; statusColor = '#4caf50'; }
    else if (st === 'inLobby') { statusText = 'Lobby'; statusColor = '#4caf50'; }
    else if (st === 'left') { statusText = 'Left'; statusColor = '#f44336'; }
    else if (st === 'dismissed') { statusText = 'Declined'; statusColor = '#f44336'; }
    else if (st === 'timedOut') { statusText = 'Timed'; statusColor = '#f44336'; }
    const statusHtml = `<div style="width:4.25rem; flex-shrink:0; text-align:center; font-size:0.8rem; font-weight:700; color:${statusColor}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${statusText}</div>`;
    let btnDisabled = '';
    if (st === 'joined' || st === 'inLobby') btnDisabled = ' disabled style="opacity:0.4;pointer-events:none;padding:0.3rem 0.7rem;font-size:0.8rem;flex-shrink:0;"';
    else btnDisabled = ' style="padding:0.3rem 0.7rem;font-size:0.8rem;flex-shrink:0;"';
    el.innerHTML += `<div style="display:flex;align-items:center;gap:0.6rem;padding:0.5rem 0;border-bottom:1px solid var(--border);">
      <div style="font-size:1.4rem;flex-shrink:0;width:2rem;text-align:center;">${avatarHTML(avatar, 28)}</div>
      <div style="flex:1;min-width:0;font-weight:700;font-size:0.9rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(name)}</div>
      <button class="btn-primary btn-sm"${btnDisabled} onclick="inviteFriendToRoom('${uid}')">${t('inviteToRoom')}</button>
      ${statusHtml}
    </div>`;
  });
}

window.openAddFriendOverlay = function() {
  const overlay = document.getElementById('add-friend-overlay');
  const input = document.getElementById('friends-add-input');
  const status = document.getElementById('add-friend-status');
  const section = document.getElementById('add-friend-code-section');
  if (input) input.value = '';
  if (status) { status.textContent = ''; status.style.color = ''; }
  if (section) section.style.display = 'none';
  if (overlay) overlay.classList.add('show');
};

window.closeAddFriendOverlay = function() {
  const overlay = document.getElementById('add-friend-overlay');
  const section = document.getElementById('add-friend-code-section');
  if (section) section.style.display = 'none';
  if (overlay) overlay.classList.remove('show');
};

window.showFriendCodeInput = function() {
  const section = document.getElementById('add-friend-code-section');
  const input = document.getElementById('friends-add-input');
  if (section) section.style.display = 'block';
  if (input) input.focus();
};

window.hideFriendCodeInput = function() {
  const section = document.getElementById('add-friend-code-section');
  if (section) section.style.display = 'none';
};

async function loadFriendsData() {
  if (!db || !currentUser) return;
  try {
    const snap = await get(ref(db, friendsPath()));
    if (snap.exists()) { friendsData = snap.val(); saveFriendsLocal(friendsData); }
    else { friendsData = {}; saveFriendsLocal({}); }
    startFriendProfileListeners();
  } catch { friendsData = loadFriendsLocal(); startFriendProfileListeners(); }
}

function startFriendsListener() {
  stopFriendsListener();
  if (!db || !currentUser) return;
  // The global friendRequestListener already handles data + rendering.
  // This function just ensures data is loaded and UI is refreshed when overlay opens.
  loadFriendsData().then(() => {
    renderFriendsList();
    renderPendingRequests();
    renderInviteFriendsList();
  });
}
function stopFriendsListener() {
  // No-op: the global listener handles everything. Kept for API compatibility.
}

function renderFriendsList() { if (screen.isOpen()) screen.render(); }
function renderPendingRequests() { if (screen.isOpen()) screen.render(); }

window.openFriendProfile = async function(uid) {
  if (!db || !currentUser || !uid) return;
  if (window.openFriendsScreen) { window.openFriendsScreen({ profile: uid }); return; }
  const body = document.getElementById('friend-profile-body');
  if (body) body.innerHTML = '<div style="color:var(--muted);font-size:0.85rem;padding:1rem;">Loading…</div>';
  document.getElementById('friend-profile-overlay').classList.add('show');
  const modal = document.querySelector('#friend-profile-overlay .tools-modal');
  if (modal) modal.scrollTop = 0;
  try {
    const snap = await get(ref(db, `users/${uid}`));
    if (!snap.exists()) {
      if (body) body.innerHTML = '<div style="color:var(--muted);font-size:0.85rem;padding:1rem;">Could not load this profile.</div>';
      return;
    }
    renderFriendProfile(uid, snap.val() || {});
  } catch (e) {
    if (body) body.innerHTML = '<div style="color:var(--muted);font-size:0.85rem;padding:1rem;">Could not load this profile.</div>';
  }
};
window.closeFriendProfile = function() {
  document.getElementById('friend-profile-overlay').classList.remove('show');
};
window.toggleFriendSection = function(key) {
  const sec = document.getElementById('friend-sec-' + key);
  const arrow = document.getElementById('friend-arrow-' + key);
  if (!sec) return;
  const open = sec.style.display !== 'none';
  sec.style.display = open ? 'none' : '';
  if (arrow) arrow.textContent = open ? '▸' : '▾';
};
function renderFriendProfile(uid, data) {
  const body = document.getElementById('friend-profile-body');
  if (!body) return;
  const name = data.preferredName || localStorage.getItem('sk_preferred_name_' + uid) || 'Player';
  const avatar = data.avatar || localStorage.getItem('sk_avatar_' + uid) || '👤';
  const title = data.title || '';
  let html = '<div style="font-size:3rem;line-height:1;">' + avatarHTML(avatar, 64) + '</div>';
  html += '<div style="font-size:1.2rem;font-weight:900;color:var(--text);margin-top:0.3rem;">' + escapeHtml(name) + '</div>';
  if (title) html += '<div style="display:inline-block;margin-top:0.35rem;padding:0.25rem 0.8rem;border-radius:1rem;background:rgba(var(--accent-rgb),0.25);border:1px solid var(--accent);font-size:0.8rem;font-weight:800;color:var(--text);">' + escapeHtml(title) + '</div>';
  // Awards — only when the friend leaves them visible
  if (data.showAwards !== 'no') {
    const awards = Array.isArray(data.awards) ? data.awards : [];
    html += '<div onclick="toggleFriendSection(\'awards\')" style="font-size:0.85rem;font-weight:800;color:var(--text);margin:1rem 0 0.4rem;cursor:pointer;">🏆 Awards (' + awards.length + ') <span id="friend-arrow-awards">▸</span></div><div id="friend-sec-awards" style="display:none;">';
    if (!awards.length) {
      html += '<div style="font-size:0.8rem;color:var(--muted);">No awards yet.</div>';
    } else {
      awards.slice().reverse().forEach(a => {
        const dateStr = a.date ? new Date(a.date).toLocaleDateString() : '';
        html += '<div style="display:flex;align-items:center;gap:0.6rem;padding:0.4rem 0;border-bottom:1px solid var(--border);text-align:left;">' +
          '<div style="font-size:1.5rem;flex-shrink:0;">' + (a.trophy || '🏆') + '</div>' +
          '<div style="flex:1;min-width:0;"><div style="font-weight:700;font-size:0.85rem;">' + escapeHtml(a.category || 'Award') + '</div>' +
          (a.stat ? '<div style="font-size:0.75rem;color:var(--muted);">' + escapeHtml(a.stat) + '</div>' : '') + '</div>' +
          (dateStr ? '<div style="font-size:0.72rem;color:var(--muted);flex-shrink:0;">' + escapeHtml(dateStr) + '</div>' : '') + '</div>';
      });
    }
    html += '</div>';
  }
  // Collection — text only, never photos
  const collObj = data.collection && typeof data.collection === 'object' ? data.collection : {};
  const coll = Object.keys(collObj).map(k => Object.assign({ id: k }, collObj[k]));
  html += '<div onclick="toggleFriendSection(\'collection\')" style="font-size:0.85rem;font-weight:800;color:var(--text);margin:1rem 0 0.4rem;cursor:pointer;">🎲 Collection (' + coll.length + ') <span id="friend-arrow-collection">▸</span></div><div id="friend-sec-collection" style="display:none;">';
  if (!coll.length) {
    html += '<div style="font-size:0.8rem;color:var(--muted);">No games in collection.</div>';
  } else {
    html += '<div id="friend-collection-list" style="text-align:left;"></div>';
  }
  html += '</div>';
  body.innerHTML = html;
  const listEl = document.getElementById('friend-collection-list');
  if (listEl) coll.forEach(g => listEl.appendChild(buildCollectionGameRow(g, { photos: false, readonly: true })));
}

// Returns { ok, message, tone: 'error'|'warn'|'ok', uid }
export async function sendFriendRequest(rawCode) {
  if (!db || !currentUser) return { ok: false, message: t('errorOccurred'), tone: 'error' };
  const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 8) return { ok: false, message: t('invalidFriendCode'), tone: 'error' };
  const formatted = code.slice(0, 4) + '-' + code.slice(4);
  try {
    const snap = await get(ref(db, friendCodeIndexPath(formatted)));
    if (!snap.exists()) return { ok: false, message: t('friendNotFound'), tone: 'error' };
    const targetUid = snap.val();
    if (targetUid === currentUser.uid) return { ok: false, message: t('cannotAddSelf'), tone: 'error' };
    const existing = friendsData[targetUid];
    if (existing && existing.status === 'accepted') return { ok: false, message: t('alreadyFriends'), tone: 'warn', uid: targetUid };
    if (existing && existing.status === 'pending' && existing.sentBy === currentUser.uid) return { ok: false, message: t('requestAlreadyPending'), tone: 'warn', uid: targetUid };
    // They already asked you: accepting is what they want
    if (existing && existing.status === 'pending') { if (!await window.acceptFriend(targetUid)) return { ok: false, message: t('errorOccurred'), tone: 'error' }; return { ok: true, accepted: true, message: '', tone: 'ok', uid: targetUid }; }
    const acceptedCount = Object.values(friendsData).filter(v => v && v.status === 'accepted').length;
    if ((fitFriendCap(), acceptedCount >= MAX_FRIENDS)) return { ok: false, message: friendsFull(), tone: 'error' };
    // Nobody can read another player's friends list (v562): if theirs is full, they see that when they accept
    const rec = { status: 'pending', addedAt: Date.now(), sentBy: currentUser.uid };
    const updates = {};
    updates[friendPath(currentUser.uid, targetUid)] = rec;
    updates[friendPath(targetUid, currentUser.uid)] = rec;
    await update(ref(db), updates);
    friendsData[targetUid] = Object.assign({}, rec);
    saveFriendsLocal(friendsData);
    startFriendProfileListeners();
    return { ok: true, message: t('friendRequestSent'), tone: 'ok', uid: targetUid };
  } catch (e) { return { ok: false, message: t('errorOccurred'), tone: 'error' }; }
}

window.addFriendByCode = async function() {
  if (!db || !currentUser) return;
  const input = document.getElementById('friends-add-input');
  const statusEl = document.getElementById('add-friend-status');
  const code = (input.value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 8) { statusEl.textContent = t('invalidFriendCode'); statusEl.style.color = '#ff5c5c'; return; }
  const formatted = code.slice(0, 4) + '-' + code.slice(4);
  statusEl.textContent = '';
  try {
    const snap = await get(ref(db, friendCodeIndexPath(formatted)));
    if (!snap.exists()) { statusEl.textContent = t('friendNotFound'); statusEl.style.color = '#ff5c5c'; return; }
    const targetUid = snap.val();
    if (targetUid === currentUser.uid) { statusEl.textContent = t('cannotAddSelf'); statusEl.style.color = '#ff5c5c'; return; }
    const acceptedCount = Object.values(friendsData).filter(v => v && v.status === 'accepted').length;
    if ((fitFriendCap(), acceptedCount >= MAX_FRIENDS)) { statusEl.textContent = friendsFull(); statusEl.style.color = '#ff5c5c'; return; }
    if (friendsData[targetUid] && friendsData[targetUid].status === 'accepted') { statusEl.textContent = t('alreadyFriends'); statusEl.style.color = '#f59e0b'; return; }
    if (friendsData[targetUid] && friendsData[targetUid].status === 'pending' && friendsData[targetUid].sentBy === currentUser.uid) { statusEl.textContent = t('requestAlreadyPending'); statusEl.style.color = '#f59e0b'; return; }
    const updates = {};
    updates[friendPath(currentUser.uid, targetUid)] = { status: 'pending', addedAt: Date.now(), sentBy: currentUser.uid };
    updates[friendPath(targetUid, currentUser.uid)] = { status: 'pending', addedAt: Date.now(), sentBy: currentUser.uid };
    await update(ref(db), updates);
    friendsData[targetUid] = { status: 'pending', addedAt: Date.now(), sentBy: currentUser.uid };
    saveFriendsLocal(friendsData);
    input.value = '';
    statusEl.textContent = t('friendRequestSent');
    statusEl.style.color = '#22c55e';
    renderFriendsList();
    renderPendingRequests();
  } catch (e) { statusEl.textContent = t('errorOccurred'); statusEl.style.color = '#ff5c5c'; }
};

// Only the person who was asked can accept (database rules). Returns true when it worked.
window.acceptFriend = async function(friendUid) {
  if (!db || !currentUser) return false;
  fitFriendCap();
  if (Object.values(friendsData).filter(v => v && v.status === 'accepted').length >= MAX_FRIENDS) {
    if (window.showAlert) window.showAlert(friendsFull());
    return false;
  }
  try {
    const updates = {};
    updates[friendPath(currentUser.uid, friendUid) + '/status'] = 'accepted';
    updates[friendPath(friendUid, currentUser.uid) + '/status'] = 'accepted';
    await update(ref(db), updates);
    if (friendsData[friendUid]) friendsData[friendUid].status = 'accepted';
    closeFriendRequestPopup(friendUid);
    saveFriendsLocal(friendsData);
    renderFriendsList();
    renderPendingRequests();
    return true;
  } catch (e) {
    if (window.showAlert) window.showAlert(t('errorOccurred'));
    return false;
  }
};

window.declineFriend = async function(friendUid) {
  if (!db || !currentUser) return;
  try {
    const updates = {};
    updates[friendPath(currentUser.uid, friendUid)] = null;
    updates[friendPath(friendUid, currentUser.uid)] = null;
    await update(ref(db), updates);
    delete friendsData[friendUid];
    closeFriendRequestPopup(friendUid);
    saveFriendsLocal(friendsData);
    renderFriendsList();
    renderPendingRequests();
  } catch (e) {}
};

window.confirmRemoveFriend = function(friendUid, friendName) {
  const overlay = document.getElementById('remove-friend-confirm');
  if (!overlay) return;
  document.getElementById('remove-friend-name').textContent = friendName;
  overlay.classList.add('show');
  document.getElementById('remove-friend-yes').onclick = function() {
    overlay.classList.remove('show');
    window.removeFriend(friendUid);
  };
  document.getElementById('remove-friend-no').onclick = function() {
    overlay.classList.remove('show');
  };
};

window.removeFriend = async function(friendUid) {
  if (!db || !currentUser) return;
  try {
    const updates = {};
    updates[friendPath(currentUser.uid, friendUid)] = null;
    updates[friendPath(friendUid, currentUser.uid)] = null;
    await update(ref(db), updates);
    delete friendsData[friendUid];
    saveFriendsLocal(friendsData);
    renderFriendsList();
    renderPendingRequests();
  } catch (e) {}
};

window.copyFriendCode = async function() {
  const code = document.getElementById('friends-my-code');
  if (!code) return;
  try { await navigator.clipboard.writeText(code.textContent); } catch {}
};
export { generateFriendCodeQR };

function generateFriendCodeQR() {
  const box = document.getElementById('friend-code-qr');
  const code = document.getElementById('friends-my-code');
  if (!box || !code || code.textContent === '------') return;
  box.innerHTML = '';
  new QRCode(box, {
    text: code.textContent,
    width: 100,
    height: 100,
    colorDark: '#000000',
    colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.M
  });
}

window.openFriendQRScanner = async function() {
  closeAddFriendOverlay();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { if (window.showAlert) window.showAlert('This device cannot open the camera here. Type the code instead.'); return; }
  const overlay = document.getElementById('scanner-overlay');
  const video = document.getElementById('scanner-video');
  const statusEl = document.getElementById('scanner-status');
  overlay.style.display = 'flex';
  statusEl.textContent = 'Requesting camera access...';
  try {
    set_scannerStream(await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
    }));
    video.srcObject = scannerStream;
    await video.play();
    statusEl.textContent = 'Point camera at friend QR code';
    startFriendQRDetection(video, statusEl);
  } catch (e) {
    statusEl.textContent = 'Camera access denied. Type code instead.';
    setTimeout(() => closeQRScanner(), 2000);
  }
};

function startFriendQRDetection(video, statusEl) {
  if ('BarcodeDetector' in window) {
    const detector = new BarcodeDetector({ formats: ['qr_code'] });
    const detect = async () => {
      if (!scannerStream) return;
      try {
        const codes = await detector.detect(video);
        if (codes.length > 0) {
          handleFriendQRScanned(codes[0].rawValue);
          return;
        }
      } catch (e) {}
      set_scannerAnimFrame(requestAnimationFrame(detect));
    };
    detect();
  } else if (typeof jsQR === 'function') {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const detect = () => {
      if (!scannerStream) return;
      if (video.readyState >= video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        try {
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code && code.data) {
            handleFriendQRScanned(code.data);
            return;
          }
        } catch (e) {}
      }
      set_scannerAnimFrame(requestAnimationFrame(detect));
    };
    detect();
  } else {
    statusEl.textContent = 'QR scanning not supported. Type code instead.';
  }
}

function handleFriendQRScanned(value) {
  haptic(10);
  closeQRScanner();
  const clean = value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (screen.isOpen() && screen.scanned) { screen.scanned(clean); return; }
  if (clean.length === 8) {
    openAddFriendOverlay();
    showFriendCodeInput();
    const input = document.getElementById('friends-add-input');
    if (input) input.value = clean.slice(0, 4) + '-' + clean.slice(4);
  }
}

export let _inviteStatus = new Map();
let _hostInviteUnsub = null;
export let _hostInviteTimers = new Map();
let _invitedFriendUids = _inviteStatus; // backwards compat alias
function scheduleInviteReset(uid, delayMs = 3000) {
  if (_hostInviteTimers.has(uid)) clearTimeout(_hostInviteTimers.get(uid));
  const t = setTimeout(async () => {
    _inviteStatus.delete(uid);
    renderInviteFriendsList();
    try { await remove(ref(db, `rooms/${roomCode}/invites/${uid}`)); } catch {}
    _hostInviteTimers.delete(uid);
  }, delayMs);
  _hostInviteTimers.set(uid, t);
}
function startHostInviteListener() {
  if (!db || !roomCode || !isHost) return;
  if (_hostInviteUnsub) return;
  _hostInviteUnsub = onValue(ref(db, `rooms/${roomCode}/invites`), (snap) => {
    const data = snap.val() || {};
    let changed = false;
    Object.entries(data).forEach(([uid, val]) => {
      if (val && val.status && _inviteStatus.has(uid)) {
        const s = val.status;
        if ((s === 'joined' || s === 'inLobby' || s === 'dismissed' || s === 'timedOut' || s === 'left') && _inviteStatus.get(uid) !== s) {
          _inviteStatus.set(uid, s);
          if (_hostInviteTimers.has(uid)) { clearTimeout(_hostInviteTimers.get(uid)); _hostInviteTimers.delete(uid); }
          changed = true;
          // statuses persist until game starts or new room (cleanupListeners clears map)
          // 'joined' stays until player actually enters lobby (→ 'inLobby') or leaves
          // 'left'/'dismissed'/'timedOut' persist until reset
        }
      }
    });
    if (changed) { renderInviteFriendsList(); if (screen.isOpen()) screen.render(); }
  });
}
export function stopHostInviteListener() {
  if (_hostInviteUnsub) { _hostInviteUnsub(); _hostInviteUnsub = null; }
  _hostInviteTimers.forEach(t => clearTimeout(t));
  _hostInviteTimers.clear();
}
window.inviteFriendToRoom = async function(friendUid) {
  if (!db || !roomCode || !isHost) return;
  try {
    const myName = getSavedName() || currentUser.email.split('@')[0];
    const inviteData = {
      from: currentUser.uid,
      fromName: myName,
      roomCode: roomCode,
      timestamp: Date.now(),
      status: 'sent'
    };
    await set(ref(db, `rooms/${roomCode}/invites/${friendUid}`), inviteData);
    await set(ref(db, `roomInvites/${friendUid}`), inviteData);
    _inviteStatus.set(friendUid, 'sent');
    renderInviteFriendsList();
    if (screen.isOpen()) screen.render();
    startHostInviteListener();
    if (_hostInviteTimers.has(friendUid)) clearTimeout(_hostInviteTimers.get(friendUid));
    const t = setTimeout(async () => {
      if (_inviteStatus.get(friendUid) === 'sent') {
        _inviteStatus.set(friendUid, 'timedOut');
        renderInviteFriendsList();
        if (screen.isOpen()) screen.render();
        try { await update(ref(db, `rooms/${roomCode}/invites/${friendUid}`), { status: 'timedOut' }); } catch {}
      }
      _hostInviteTimers.delete(friendUid);
    }, 32000);
    _hostInviteTimers.set(friendUid, t);
  } catch (e) {}
};

let _seenInviteTs = 0;
export let _roomInviteUnsub = null;
export function startRoomInviteListener() {
  stopRoomInviteListener();
  if (!db || !currentUser) return;
  _seenInviteTs = 0;
  _roomInviteUnsub = onValue(ref(db, `roomInvites/${currentUser.uid}`), (snap) => {
    if (snap.exists()) {
      const data = snap.val();
      if (data && data.roomCode && data.fromName && data.timestamp !== _seenInviteTs) {
        _seenInviteTs = data.timestamp || Date.now();
        showRoomInvitePopup(data.fromName, data.roomCode);
      }
      remove(ref(db, `roomInvites/${currentUser.uid}`)).catch(() => {});
    }
  });
}
function stopRoomInviteListener() {
  if (_roomInviteUnsub) { _roomInviteUnsub(); _roomInviteUnsub = null; }
}

let _currentInviteCode = null;
let _currentInviteTimer = null;
function showRoomInvitePopup(fromName, invitedRoomCode) {
  const popup = document.getElementById('room-invite-popup');
  if (!popup) return;
  _currentInviteCode = invitedRoomCode;
  document.getElementById('room-invite-from').textContent = fromName;
  popup.style.display = 'flex';
  popup.classList.add('show');
  const joinBtn = document.getElementById('room-invite-join-btn');
  if (joinBtn) {
    joinBtn.onclick = async function() {
      if (_currentInviteTimer) { clearTimeout(_currentInviteTimer); _currentInviteTimer = null; }
      try { await update(ref(db, `rooms/${invitedRoomCode}/invites/${currentUser.uid}`), { status: 'joined' }); } catch {}
      _currentInviteCode = null;
      popup.classList.remove('show');
      popup.style.display = 'none';
      window.showJoinRoom(invitedRoomCode);
    };
  }
  if (_currentInviteTimer) clearTimeout(_currentInviteTimer);
  _currentInviteTimer = setTimeout(async () => {
    try { await update(ref(db, `rooms/${invitedRoomCode}/invites/${currentUser.uid}`), { status: 'timedOut' }); } catch {}
    _currentInviteCode = null;
    popup.classList.remove('show');
    popup.style.display = 'none';
    _currentInviteTimer = null;
  }, 30000);
}

window.dismissRoomInvite = async function() {
  const popup = document.getElementById('room-invite-popup');
  const code = _currentInviteCode;
  if (_currentInviteTimer) { clearTimeout(_currentInviteTimer); _currentInviteTimer = null; }
  if (code && currentUser) {
    try { await update(ref(db, `rooms/${code}/invites/${currentUser.uid}`), { status: 'dismissed' }); } catch {}
  }
  _currentInviteCode = null;
  popup.classList.remove('show');
  popup.style.display = 'none';
};

let _friendPopupTimer = null;
let _friendPopupUid = null;
// Closes the friend-request pop-up. With a uid, only when it is showing that person's request.
function closeFriendRequestPopup(uid) {
  if (uid && uid !== _friendPopupUid) return;
  const popup = document.getElementById('friend-request-popup');
  if (popup) popup.classList.remove('show');
  if (_friendPopupTimer) { clearTimeout(_friendPopupTimer); _friendPopupTimer = null; }
  _friendPopupUid = null;
}
// Is this request still waiting for my answer?
const stillPending = uid => { const v = friendsData[uid]; return !!(v && v.status === 'pending' && v.sentBy !== (currentUser && currentUser.uid)); };
async function showFriendRequestPopup(fromName, fromUid) {
  const popup = document.getElementById('friend-request-popup');
  if (!popup) return;
  // The Friends screen already lists the request (and covers this pop-up), so don't stack a second copy under it.
  if (screen.isOpen()) return;
  // The request may arrive before we know who sent it: look the name up first.
  if (!friendProfiles.has(fromUid) && db) {
    try {
      const got = {};
      await Promise.all(CARD.map(async k => { const v = (await get(ref(db, `users/${fromUid}/${k}`))).val(); if (v != null) got[k] = v; }));
      if (Object.keys(got).length) cacheProfile(fromUid, got);
    } catch {}
  }
  // It may have been answered (or the Friends screen opened) while we were looking the name up.
  if (screen.isOpen() || !stillPending(fromUid)) return;
  _friendPopupUid = fromUid;
  const name = friendProfiles.has(fromUid) ? friendName(fromUid) : fromName;
  document.getElementById('friend-request-from').textContent = name;
  const av = document.getElementById('friend-request-avatar');
  if (av) av.innerHTML = avatarHTML(friendAvatar(fromUid), 56);
  popup.classList.add('show');
  const close = () => closeFriendRequestPopup(fromUid);
  const acceptBtn = document.getElementById('friend-request-accept-btn');
  const declineBtn = document.getElementById('friend-request-decline-btn');
  if (acceptBtn) acceptBtn.onclick = function() { acceptFriend(fromUid); close(); };
  if (declineBtn) declineBtn.onclick = function() { declineFriend(fromUid); close(); };
  if (_friendPopupTimer) clearTimeout(_friendPopupTimer);
  _friendPopupTimer = setTimeout(close, 30000);
}

let lastFriendRequestSeen = 0;
export let _friendReqUnsub = null;
let _friendProfileUnsubs = new Map();
function cacheProfile(uid, data) {
  friendProfiles.set(uid, data);
  if (data.preferredName) localStorage.setItem('sk_preferred_name_' + uid, data.preferredName);
  if (data.avatar) localStorage.setItem('sk_avatar_' + uid, data.avatar);
  if (data.color) localStorage.setItem('sk_color_' + uid, data.color);
}
function startFriendProfileListeners() {
  if (!db || !currentUser) return;
  const acceptedUids = Object.entries(friendsData).filter(([,v]) => v && (v.status === 'accepted' || v.status === 'pending')).map(([uid]) => uid);
  // Remove listeners for friends no longer accepted
  for (const [uid, unsub] of _friendProfileUnsubs.entries()) {
    if (!acceptedUids.includes(uid)) { try { unsub(); } catch {} _friendProfileUnsubs.delete(uid); friendProfiles.delete(uid); dropFullProfile(uid); }
  }
  // Add listeners for new friends
  acceptedUids.forEach(uid => {
    if (_friendProfileUnsubs.has(uid)) return;
    const card = {}, waiting = new Set(CARD), subs = [];
    let over = false;
    const unsub = () => { over = true; subs.forEach(f => { try { f(); } catch {} }); };
    const apply = () => {
      if (!Object.keys(card).length) return;
      const data = Object.assign({}, card);
      if (JSON.stringify(friendProfiles.get(uid)) === JSON.stringify(data)) return;
      cacheProfile(uid, data);
      if (screen.isOpen()) screen.render();
      if (document.getElementById('invite-friends-overlay')?.classList.contains('show')) renderInviteFriendsList();
    };
    // Creators also see friend codes (Account Levels)
    const fields = window.isCreator ? CARD.concat('friendCode') : CARD;
    fields.forEach(k => {
      subs.push(onValue(ref(db, `users/${uid}/${k}`), snap => {
        if (over) return;
        const v = snap.val();
        if (v == null) delete card[k]; else card[k] = v;
        waiting.delete(k);
        if (!waiting.size) apply(); // the first time, once all of them are here
      }, () => {
        // Not allowed yet (your request is still waiting). Forget it, so their
        // profile loads as soon as they accept instead of after a restart.
        if (over) return;
        unsub();
        if (_friendProfileUnsubs.get(uid) === unsub) _friendProfileUnsubs.delete(uid);
      }));
    });
    if (over) return;
    _friendProfileUnsubs.set(uid, unsub);
  });
}
function stopFriendProfileListeners() {
  for (const unsub of _friendProfileUnsubs.values()) { try { unsub(); } catch {} }
  _friendProfileUnsubs.clear();
  [...fullProfiles.keys()].forEach(dropFullProfile);
}

export function startFriendRequestListener() {
  stopFriendRequestListener();
  if (!db || !currentUser) return;
  _friendReqUnsub = onValue(ref(db, friendsPath()), (snap) => {
    try {
      const data = snap.val() || {};
      friendsData = data;
      saveFriendsLocal(friendsData);
      startFriendProfileListeners();
      if (_friendPopupUid && (screen.isOpen() || !stillPending(_friendPopupUid))) closeFriendRequestPopup();
      const inviteOverlayVisible = document.getElementById('invite-friends-overlay')?.classList.contains('show');
      if (screen.isOpen()) screen.render();
      if (inviteOverlayVisible) {
        renderInviteFriendsList();
      }
      Object.entries(data).forEach(([uid, val]) => {
        if (val && val.status === 'pending' && val.sentBy !== currentUser.uid && (val.addedAt || 0) > lastFriendRequestSeen) {
          lastFriendRequestSeen = val.addedAt || Date.now();
          const name = localStorage.getItem('sk_preferred_name_' + uid) || 'Someone';
          showFriendRequestPopup(name, uid);
        }
      });
    } catch {}
  });
}
function stopFriendRequestListener() {
  if (_friendReqUnsub) { _friendReqUnsub(); _friendReqUnsub = null; }
  stopFriendProfileListeners();
}


// Setters so other modules can update this module's state
export function set__roomInviteUnsub(v) { return (_roomInviteUnsub = v); }
export function set__friendReqUnsub(v) { return (_friendReqUnsub = v); }
