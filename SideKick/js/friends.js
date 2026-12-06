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
const MAX_FRIENDS = 50;
let friendsData = {}; // { friendUid: { status, addedAt, addedBy } }
let friendRequestUnsub = null;
// Wipe per-account state on sign-out so the next session (including guests)
// never sees the previous account's friends, invites, or listeners.
export function clearAccountState() {
  friendsData = {};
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
  document.getElementById('friends-overlay').classList.add('show');
  const code = await ensureFriendCode();
  const codeEl = document.getElementById('friends-my-code');
  if (codeEl) codeEl.textContent = code || '------';
  generateFriendCodeQR();
  await loadFriendsData();
  renderFriendsList();
  renderPendingRequests();
  startFriendsListener();
};

window.closeFriendsOverlay = function() {
  document.getElementById('friends-overlay').classList.remove('show');
  closeAddFriendOverlay();
  stopFriendsListener();
};

// ── INVITE FRIENDS OVERLAY (Lobby) ──────────────────────
window.openInviteFriendsOverlay = async function() {
  if (!requireDb()) return;
  if (!currentUser) { if (window.showAlert) window.showAlert('Sign in to invite friends.'); return; }
  document.getElementById('invite-friends-overlay').classList.add('show');
  await loadFriendsData();
  renderInviteFriendsList();
  startFriendsListener();
};

window.closeInviteFriendsOverlay = function() {
  document.getElementById('invite-friends-overlay').classList.remove('show');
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

function renderFriendsList() {
  const el = document.getElementById('friends-accepted-list');
  if (!el) return;
  const accepted = Object.entries(friendsData).filter(([, v]) => v && v.status === 'accepted');
  if (!accepted.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:0.85rem;text-align:center;padding:0.5rem;" data-i18n="noFriendsYet">No friends yet. Add someone with their code!</div>';
    return;
  }
  el.innerHTML = '';
  accepted.forEach(([uid, data]) => {
    const name = localStorage.getItem('sk_preferred_name_' + uid) || 'Player';
    const avatar = localStorage.getItem('sk_avatar_' + uid) || '👤';
    const inLobby = roomCode && isHost && window._lobbyPhase;
    const alreadyInvited = _invitedFriendUids.has(uid);
    const inviteBtn = inLobby ? (alreadyInvited
      ? `<span style="padding:0.3rem 0.8rem;font-size:0.8rem;color:#4caf50;font-weight:700;">✓ ${t('inviteSent')}</span>`
      : `<button class="btn-primary btn-sm" style="padding:0.3rem 0.8rem;font-size:0.8rem;" onclick="inviteFriendToRoom('${uid}')">${t('inviteToRoom')}</button>`)
      : '';
    el.innerHTML += `<div style="display:flex;align-items:center;gap:0.5rem;padding:0.5rem 0;border-bottom:1px solid var(--border);">
      <div style="font-size:1.4rem;flex-shrink:0;width:2rem;text-align:center;cursor:pointer;" onclick="openFriendProfile('${uid}')">${avatarHTML(avatar, 28)}</div>
      <div style="flex:1;min-width:0;cursor:pointer;" onclick="openFriendProfile('${uid}')">
        <div style="font-weight:700;font-size:0.9rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(name)}</div>
      </div>
      ${inviteBtn}
      <button class="btn-secondary btn-sm" style="padding:0.3rem 0.6rem;font-size:0.75rem;color:#ff5c5c;" onclick="confirmRemoveFriend('${uid}','${escapeHtml(name)}')">${t('remove')}</button>
    </div>`;
  });
}

function renderPendingRequests() {
  const el = document.getElementById('friends-pending-list');
  if (!el) return;
  const pending = Object.entries(friendsData).filter(([k, v]) => v && v.status === 'pending' && v.sentBy !== currentUser.uid);
  const sent = Object.entries(friendsData).filter(([k, v]) => v && v.status === 'pending' && v.sentBy === currentUser.uid);
  const countEl = document.getElementById('friends-pending-count');
  if (countEl) countEl.textContent = pending.length ? ` (${pending.length})` : '';
  if (!pending.length && !sent.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:0.85rem;text-align:center;padding:0.5rem;" data-i18n="noPendingRequests">No pending requests</div>';
    return;
  }
  el.innerHTML = '';
  sent.forEach(([uid]) => {
    const name = localStorage.getItem('sk_preferred_name_' + uid) || 'Player';
    const avatar = localStorage.getItem('sk_avatar_' + uid) || '👤';
    el.innerHTML += `<div style="display:flex;align-items:center;gap:0.5rem;padding:0.5rem 0;border-bottom:1px solid var(--border);">
      <div style="font-size:1.4rem;flex-shrink:0;width:2rem;text-align:center;">${avatarHTML(avatar, 28)}</div>
      <div style="flex:1;min-width:0;font-weight:700;font-size:0.9rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(name)}</div>
      <span style="font-size:0.8rem;color:var(--muted);">Request sent</span>
    </div>`;
  });
  pending.forEach(([uid]) => {
    const name = localStorage.getItem('sk_preferred_name_' + uid) || 'Player';
    const avatar = localStorage.getItem('sk_avatar_' + uid) || '👤';
    el.innerHTML += `<div style="display:flex;align-items:center;gap:0.5rem;padding:0.5rem 0;border-bottom:1px solid var(--border);">
      <div style="font-size:1.4rem;flex-shrink:0;width:2rem;text-align:center;">${avatarHTML(avatar, 28)}</div>
      <div style="flex:1;min-width:0;font-weight:700;font-size:0.9rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(name)}</div>
      <button class="btn-primary btn-sm" style="padding:0.3rem 0.8rem;font-size:0.8rem;" onclick="acceptFriend('${uid}')">✓ ${t('accept')}</button>
      <button class="btn-secondary btn-sm" style="padding:0.3rem 0.8rem;font-size:0.8rem;color:#ff5c5c;" onclick="declineFriend('${uid}')">✗ ${t('decline')}</button>
    </div>`;
  });
}

window.openFriendProfile = async function(uid) {
  if (!db || !currentUser || !uid) return;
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
  if (title) html += '<div style="display:inline-block;margin-top:0.35rem;padding:0.25rem 0.8rem;border-radius:1rem;background:rgba(124,92,191,0.25);border:1px solid var(--accent);font-size:0.8rem;font-weight:800;color:var(--text);">' + escapeHtml(title) + '</div>';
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
    const targetSnap = await get(ref(db, friendsPath(targetUid)));
    const targetFriends = targetSnap.val() || {};
    const targetAcceptedCount = Object.values(targetFriends).filter(v => v && v.status === 'accepted').length;
    if (acceptedCount >= MAX_FRIENDS) { statusEl.textContent = t('maxFriendsReached'); statusEl.style.color = '#ff5c5c'; return; }
    if (targetAcceptedCount >= MAX_FRIENDS) { statusEl.textContent = t('friendListFull'); statusEl.style.color = '#ff5c5c'; return; }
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

window.acceptFriend = async function(friendUid) {
  if (!db || !currentUser) return;
  try {
    const updates = {};
    updates[friendPath(currentUser.uid, friendUid) + '/status'] = 'accepted';
    updates[friendPath(friendUid, currentUser.uid) + '/status'] = 'accepted';
    await update(ref(db), updates);
    if (friendsData[friendUid]) friendsData[friendUid].status = 'accepted';
    saveFriendsLocal(friendsData);
    renderFriendsList();
    renderPendingRequests();
  } catch (e) {}
};

window.declineFriend = async function(friendUid) {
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
    if (changed) renderInviteFriendsList();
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
    startHostInviteListener();
    if (_hostInviteTimers.has(friendUid)) clearTimeout(_hostInviteTimers.get(friendUid));
    const t = setTimeout(async () => {
      if (_inviteStatus.get(friendUid) === 'sent') {
        _inviteStatus.set(friendUid, 'timedOut');
        renderInviteFriendsList();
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

function showFriendRequestPopup(fromName, fromUid) {
  const popup = document.getElementById('friend-request-popup');
  if (!popup) return;
  document.getElementById('friend-request-from').textContent = fromName;
  popup.classList.add('show');
  const acceptBtn = document.getElementById('friend-request-accept-btn');
  const declineBtn = document.getElementById('friend-request-decline-btn');
  if (acceptBtn) acceptBtn.onclick = function() { acceptFriend(fromUid); popup.classList.remove('show'); };
  if (declineBtn) declineBtn.onclick = function() { declineFriend(fromUid); popup.classList.remove('show'); };
  setTimeout(() => { popup.classList.remove('show'); }, 30000);
}

let lastFriendRequestSeen = 0;
export let _friendReqUnsub = null;
let _friendProfileUnsubs = new Map();
function startFriendProfileListeners() {
  if (!db || !currentUser) return;
  const acceptedUids = Object.entries(friendsData).filter(([,v]) => v && v.status === 'accepted').map(([uid]) => uid);
  // Remove listeners for friends no longer accepted
  for (const [uid, unsub] of _friendProfileUnsubs.entries()) {
    if (!acceptedUids.includes(uid)) { try { unsub(); } catch {} _friendProfileUnsubs.delete(uid); }
  }
  // Add listeners for new friends
  acceptedUids.forEach(uid => {
    if (_friendProfileUnsubs.has(uid)) return;
    const unsub = onValue(ref(db, `users/${uid}`), (snap) => {
      const data = snap.val();
      if (!data) return;
      let changed = false;
      if (data.preferredName && localStorage.getItem('sk_preferred_name_' + uid) !== data.preferredName) {
        localStorage.setItem('sk_preferred_name_' + uid, data.preferredName);
        changed = true;
      }
      if (data.avatar && localStorage.getItem('sk_avatar_' + uid) !== data.avatar) {
        localStorage.setItem('sk_avatar_' + uid, data.avatar);
        changed = true;
      }
      if (data.color && localStorage.getItem('sk_color_' + uid) !== data.color) {
        localStorage.setItem('sk_color_' + uid, data.color);
        changed = true;
      }
      if (changed) {
        const friendsOverlayVisible = document.getElementById('friends-overlay')?.classList.contains('show');
        const inviteOverlayVisible = document.getElementById('invite-friends-overlay')?.classList.contains('show');
        if (friendsOverlayVisible) { renderFriendsList(); renderPendingRequests(); }
        if (inviteOverlayVisible) renderInviteFriendsList();
        // Also refresh lobby name matching if needed
      }
    });
    _friendProfileUnsubs.set(uid, unsub);
  });
}
function stopFriendProfileListeners() {
  for (const unsub of _friendProfileUnsubs.values()) { try { unsub(); } catch {} }
  _friendProfileUnsubs.clear();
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
      const friendsOverlayVisible = document.getElementById('friends-overlay')?.classList.contains('show');
      const inviteOverlayVisible = document.getElementById('invite-friends-overlay')?.classList.contains('show');
      if (friendsOverlayVisible) {
        renderFriendsList();
        renderPendingRequests();
      }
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
