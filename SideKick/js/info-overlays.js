// info-overlays.js — Preset room, upgrade/info/video/donate/contact overlays, stand-in players
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { get, ref, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { haptic } from './haptics.js';
import { isImageAvatar, set_roomAvatarSelection } from './avatars-profile.js';
import { PLAYER_COLORS } from './colors-settings.js';
import { auth, currentUser, db, isCreator, isLightColor, localPlayers, myId, roomCode, saveSession, set_myColor, set_myName, uid } from './main.js';

// ── VOICE PRESETS OVERLAY ────────────────────────
export let _avatarPickerContext = '';
export let _standinColor = '';
export let _standinAvatar = '';
export let _editProfileDirectEntry = false;
window.selectPresetDir = function(dir) {
  window._editingPresetDir = dir;
  document.querySelectorAll('#preset-dir-cw, #preset-dir-ccw, #preset-dir-both').forEach(el => el.classList.remove('selected'));
  const el = document.getElementById('preset-dir-' + dir);
  if (el) el.classList.add('selected');
  haptic(5);
};
window.togglePresetFeature = function(key) {
  window._editingPresetFeatures[key] = !window._editingPresetFeatures[key];
  const el = document.querySelector('#preset-features-grid .feature-card[data-feature="' + key + '"]');
  if (el) el.classList.toggle('added', !!window._editingPresetFeatures[key]);
  haptic(5);
  // Open settings for features that have them, mirroring the main Create Room flow
  if (window._editingPresetFeatures[key]) {
    if (key === 'nudge') { try { openFeatureSettings('nudge'); } catch {} }
    else if (key === 'timers') { try { openFeatureSettings('timers'); } catch {} }
    else if (key === 'rounds') { try { openFeatureSettings('rounds'); } catch {} }
  }
};
window.openHostPresetGame = async function() {
  // Wait for auth to resolve if needed
  if (!currentUser) {
    // Check if there's a pending auth state
    try {
      await new Promise((resolve) => {
        if (currentUser) { resolve(); return; }
        const timeout = setTimeout(() => resolve(), 2000);
        const unsub = onAuthStateChanged(auth, (user) => {
          clearTimeout(timeout);
          if (unsub) unsub();
          resolve();
        });
      });
    } catch(e) {}
  }
  if (!currentUser) {
    showToast('To use Host Preset Room, you must create and log into an account.');
    haptic(5);
    return;
  }
  openVoicePresetsOverlay();
};
window.closeUpgradeProOverlay = function() {
  document.getElementById('upgrade-pro-overlay').classList.remove('show');
};
window.openUpgradeLockOverlay = function() {
  document.getElementById('locked-feature-overlay').classList.add('show');
  haptic(5);
};
window.closeUpgradeLockOverlay = function() {
  document.getElementById('locked-feature-overlay').classList.remove('show');
};
window.openSidekickInfo = function(opts) {
  if (!isCreator) { if (window.showAlert) window.showAlert('Coming Soon...'); return; }
  document.getElementById('sidekick-info-overlay').classList.add('show');
  const profileBtn = document.getElementById('tour-profile-btn');
  if (profileBtn) profileBtn.style.display = (typeof isCreator !== 'undefined' && isCreator) ? '' : 'none';
  const quiet = opts && opts.quiet;
  if (!quiet) {
    try {
      const intro = document.getElementById('tour-intro-audio');
      if (intro) { intro.currentTime = 0; const p = intro.play(); if (p && p.catch) p.catch(() => {}); }
    } catch {}
  }
  haptic(5);
};
window.closeSidekickInfo = function() {
  const overlay = document.getElementById('sidekick-info-overlay');
  if (overlay) overlay.querySelectorAll('video').forEach(v => { try { v.pause(); } catch {} });
  try { const intro = document.getElementById('tour-intro-audio'); if (intro) intro.pause(); } catch {}
  if (overlay) overlay.classList.remove('show');
};
window.openVideoPopup = function() {
  document.getElementById('video-popup-overlay').classList.add('show');
  const v = document.querySelector('#video-popup-overlay video');
  if (v) { try { v.currentTime = 0; v.play(); } catch {} }
  haptic(5);
};
window.closeVideoPopup = function() {
  const overlay = document.getElementById('video-popup-overlay');
  if (overlay) overlay.querySelectorAll('video').forEach(v => { try { v.pause(); } catch {} });
  if (overlay) overlay.classList.remove('show');
};
window.openDonateOverlay = function() {
  document.getElementById('donate-overlay').classList.add('show');
  haptic(5);
};
window.closeDonateOverlay = function() {
  document.getElementById('donate-overlay').classList.remove('show');
};
// The contact address lives in data/contact.json ({ "email": "…" }), not in the
// app's code. The service worker keeps a copy after the first load, so it also
// shows offline once it has been opened online.
let contactEmail = '';
async function fillContactEmail() {
  const link = document.getElementById('contact-email-link');
  if (!link) return;
  if (!contactEmail) {
    try { const r = await fetch('data/contact.json'); if (r.ok) contactEmail = String((await r.json()).email || '').trim(); } catch {}
  }
  // v540: the link is a big card; the address goes in its #contact-email-text line
  const text = document.getElementById('contact-email-text') || link;
  if (contactEmail) { link.href = 'mailto:' + contactEmail; text.textContent = contactEmail; link.removeAttribute('aria-disabled'); }
  else { link.removeAttribute('href'); text.textContent = 'Connect to the internet to see our email'; link.setAttribute('aria-disabled', 'true'); }
}
// v540: Donate card's "Share SideKick" (the phone's share sheet, or copy the link)
window.shareSideKick = async function(btn) {
  const url = location.origin + location.pathname.replace(/index\.html$/, '');
  const sub = document.getElementById('donate-share-sub');
  haptic(8);
  if (navigator.share) {
    try { await navigator.share({ title: 'SideKick', text: 'SideKick keeps track of turns, players and your game collection on game night.', url }); } catch {}
    return;
  }
  try { await navigator.clipboard.writeText(url); if (sub) sub.textContent = 'Link copied. Paste it to your group.'; }
  catch { if (sub) sub.textContent = url; }
};
window.openContactOverlay = function() {
  document.getElementById('contact-overlay').classList.add('show');
  fillContactEmail();
  haptic(5);
};
window.closeContactOverlay = function() {
  document.getElementById('contact-overlay').classList.remove('show');
};
// v540: Create Player card — Color / Avatar tiles (swatch + label) and the big preview face
const PLUS_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const PERSON_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.1-3.9 4-5.8 7.5-5.8s6.4 1.9 7.5 5.8"/></svg>';
function avatarInto(el, avatar) {
  el.textContent = '';
  if (isImageAvatar(avatar)) { const img = document.createElement('img'); img.src = avatar; img.alt = ''; el.appendChild(img); }
  else el.textContent = avatar;
}
export function updateStandinPreview() {
  const face = document.getElementById('standin-preview');
  if (!face) return;
  face.style.setProperty('--ring', _standinColor || 'var(--accent, #7c5cbf)');
  if (_standinAvatar) { face.classList.remove('skc-empty'); avatarInto(face, _standinAvatar); }
  else { face.classList.add('skc-empty'); face.innerHTML = PERSON_ICON; }
}
export function updateStandinColorBtn() {
  const btn = document.getElementById('standin-color-btn');
  const label = document.getElementById('standin-color-label');
  const sw = document.getElementById('standin-color-swatch');
  if (!btn || !label) return;
  if (_standinColor) {
    label.textContent = PLAYER_COLORS.find(c => c.hex === _standinColor)?.name || 'Custom';
    if (sw) { sw.style.setProperty('--sw', _standinColor); sw.classList.add('skc-filled'); sw.innerHTML = ''; }
    btn.classList.add('skc-set');
  } else {
    label.textContent = 'Choose';
    if (sw) { sw.style.removeProperty('--sw'); sw.classList.remove('skc-filled'); sw.innerHTML = PLUS_ICON; }
    btn.classList.remove('skc-set');
  }
  updateStandinPreview();
}
export function updateStandinAvatarBtn() {
  const btn = document.getElementById('standin-avatar-btn');
  const label = document.getElementById('standin-avatar-label');
  const sw = document.getElementById('standin-avatar-swatch');
  if (!btn || !label) return;
  if (_standinAvatar) {
    label.textContent = 'Change';
    if (sw) { sw.classList.add('skc-filled'); avatarInto(sw, _standinAvatar); }
    btn.classList.add('skc-set');
  } else {
    label.textContent = 'Choose';
    if (sw) { sw.classList.remove('skc-filled'); sw.innerHTML = PLUS_ICON; }
    btn.classList.remove('skc-set');
  }
  updateStandinPreview();
}
// v636: with an id it is that player's card (tap a seat in the lobby, or Host Menu → Manage Players):
//   created players and the host: name, color and avatar can change
//   somebody on their own phone (.skc-guest): they chose those themselves, so only Remove
let standinEditingId = null;
export function standinSub() {
  const p = standinEditingId && localPlayers.find(x => x.id === standinEditingId);
  return !p || p.standin ? 'Plays from your phone' : p.id === myId ? 'Your name and look in this room' : 'Plays on their own phone';
}
window.openStandinOverlay = function(id) {
  const p = id ? localPlayers.find(x => x.id === id) : null;
  if (id && !p) return;
  standinEditingId = id || null;
  const guest = !!p && !p.standin && p.id !== myId;
  document.querySelector('#standin-player-overlay .skc-card').classList.toggle('skc-guest', guest);
  document.getElementById('standin-who').textContent = guest ? p.name || 'Player' : '';
  document.getElementById('standin-remove').hidden = !p || p.id === myId;
  document.getElementById('standin-name').value = p ? (p.name || '') : '';
  _standinColor = (p && p.color) || '';
  _standinAvatar = p && p.avatar !== '👤' ? p.avatar : '';
  updateStandinColorBtn();
  updateStandinAvatarBtn();
  const saveBtn = document.getElementById('standin-save-btn');
  if (saveBtn) saveBtn.textContent = p ? 'Save' : 'Create';
  const title = document.getElementById('standin-title');
  if (title) title.textContent = p ? 'Edit Player' : 'Create Player';
  document.getElementById('standin-error').style.display = 'none';
  document.getElementById('standin-player-overlay').classList.add('show');
  haptic(5);
};
window.closeStandinOverlay = function() {
  document.getElementById('standin-player-overlay').classList.remove('show');
};
window.removeStandinPlayer = async function() {
  const p = localPlayers.find(x => x.id === standinEditingId);
  if (!p) { closeStandinOverlay(); return; }
  const inLobby = document.getElementById('screen-lobby').classList.contains('active');
  if (await (inLobby ? window.kickPlayerLobby : window.kickPlayer)(p.id, p.name || 'Player')) closeStandinOverlay();
};
window.createStandinPlayer = async function() {
  const err = document.getElementById('standin-error');
  const showErr = (m) => { err.textContent = m; err.style.display = ''; };
  err.style.display = 'none';
  const name = document.getElementById('standin-name').value.trim();
  if (!name) { showErr('Enter a player name'); return; }
  if (localPlayers.some(p => p.id !== standinEditingId && (p.name || '').trim().toLowerCase() === name.toLowerCase())) { showErr('That name is already in the room'); return; }
  if (!db || !roomCode) { showErr('No active room'); return; }
  if (standinEditingId) {
    const cur = localPlayers.find(p => p.id === standinEditingId);
    if (!cur || !(cur.standin || cur.id === myId)) { showErr('Player not found'); return; }
    try {
      await update(ref(db, `rooms/${roomCode}/players/${standinEditingId}`), {
        name, color: _standinColor || null, avatar: _standinAvatar || '👤'
      });
    } catch (e) { showErr('Could not save changes'); return; }
    if (cur.id === myId) { set_myName(name); set_myColor(_standinColor); set_roomAvatarSelection(_standinAvatar); saveSession(); }
    standinEditingId = null;
    _standinColor = '';
    _standinAvatar = '';
    closeStandinOverlay();
    haptic(15);
    return;
  }
  const roomSnap = await get(ref(db, `rooms/${roomCode}`));
  if (!roomSnap.exists()) { showErr('Room not found'); return; }
  const order = Object.keys(roomSnap.val().players || {}).length;
  await set(ref(db, `rooms/${roomCode}/players/${uid()}`), {
    name, order, joinedAt: Date.now(), knockedOut: false,
    color: _standinColor || null, avatar: _standinAvatar || '👤',
    authUid: null, standin: true
  });
  _standinColor = '';
  _standinAvatar = '';
  closeStandinOverlay();
  haptic(15);
};

// Setters so other modules can update this module's state
export function set__avatarPickerContext(v) { return (_avatarPickerContext = v); }
export function set__standinColor(v) { return (_standinColor = v); }
export function set__standinAvatar(v) { return (_standinAvatar = v); }
export function set__editProfileDirectEntry(v) { return (_editProfileDirectEntry = v); }
