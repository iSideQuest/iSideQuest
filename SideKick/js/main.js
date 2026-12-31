// js/main.js — SideKick app core (moved out of index.html).
// Feature modules live beside this file; see js/MODULES.md for the map.
import { configureSoundServices, playTurnSound, releaseWakeLock, requestWakeLock, resetOrientation, soundMode, soundModeIcon, speakName, updateSoundButtons } from './sound.js?v=346';
import { I18N_STRINGS } from './i18n-data.js?v=349';
import { hostTick, leaveHostRole, othersWithPhones, setHost } from './host-handoff.js';
import { configureCollectionStore, loadCollection } from './collection-store.js?v=353';
import { clearShelfFilters, closeCollectionShelf, configureShelf, openCollectionShelf, openShelfGameDetail, pickRandomShelfGame, renderShelf } from './collection-shelf.js?v=16';
import { closeLootShelf, configureLootShelf, openLootShelf, renderLootShelf } from './loot-shelf.js?v=5';
import { configureCollectionList, renderCollection, renderCollectionFilters } from './collection-list.js?v=352';
import { configureCollectionEditor } from './collection-editor.js?v=352';
import { closeCollectionPhoto, configureCollectionPhoto, getCollectionPhotoData, setCollectionPhotoData, updateCollectionPhotoPreview } from './collection-photo.js?v=354';
import { configureCollectionDiscovery } from './collection-discovery.js?v=353';
import './library.js';
import { onGameOver, renderRoomGame, savePlayCopy, startUpdates } from './play-log.js';
import { renderPick } from './game-pick.js';
import { clearSkipIfGame, renderLobbyV2 } from './lobby-v2.js';
import './friends-screen.js';
import { FEATURE_DEFS_GRID, HIDDEN_FEATURES } from './feature-data.js?v=352';
import { NAMED_THEMES, applyFullTheme, applyTheme, closeMyAwards, closeThemesOverlay, openMyAwards, openThemesOverlay, resetThemeToDefault, selectTheme, toggleTheme, updateDirArrows } from './theme.js?v=359';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { get, getDatabase, goOffline, goOnline, onValue, ref, remove, runTransaction, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { EmailAuthProvider, getAuth, isSignInWithEmailLink, onAuthStateChanged, reauthenticateWithCredential, signInWithEmailLink, signOut } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { haptic } from './haptics.js';
import { isCreatorUser, isCreatorByEmail, CREATOR_UIDS } from './creators.js'; // CREATOR_UIDS kept for any older code that reads it
import { getSavedAvatar, getSavedColor, getSavedName, renderAccountMode } from './account.js';
import { deleteVoicePreset, getVoicePresets, loadVoicePresetsFromFirebase, normalizePhrase, saveVoicePreset, syncProfileFromFirebase } from './profile-sync.js';
import './info-overlays.js';
import { isImageAvatar, roomAvatarSelection, setAvatarEl, setAvatarLabel, set_roomAvatarSelection, updateAccountButtonUI } from './avatars-profile.js';
import { renderBuzzScreen, startBuzzListener, stopBuzzListener } from './speed-round.js';
import { commitTurnTime, handleCeremonyState, hideAllAwardOverlays, initTimersForTurn, showGameOver, stopTimerTick, syncTimersFromRoom, timerTurn, turnTimeUpdates } from './timers-ceremony.js';
import { applyCustomKbMode, renderKb, syncKbStaging } from './keyboard.js';
import { TEAM_COLORS, backToToolsIfHome, broadcastSharedReveal, getPickerNames, shuffleArray } from './tools.js';
import { generateLobbyQR } from './qr.js';
import { isFeatureEnabled, renderFeatureGrid, renderRoundIndicator, updateFeaturesSummary } from './room-settings.js';
import { clearNudgeTimer, resetNudgesForNewTurn, startNudgeCountdown, syncNudgeToActiveScreen } from './nudge.js';
import './effects.js';
import { PLAYER_COLORS } from './colors-settings.js';
import { applyUIMode, renderCurrentUI } from './ui-mode.js';
import { clearWheelTapZones, hostTakesOverTable, syncTableLayoutFromRoom, tableCapacityIssue } from './lobby-table.js';
import './manage-players.js';
import { duelListenUnsub, duelResultsUnsub, duelStateVersion, duelWinnerId, handleDuelState, leaveDuel, set_duelListenUnsub, set_duelResultsUnsub, set_duelStateVersion, set_duelWinnerId } from './duel.js';
import { escapeHtml } from './game-notes.js';
import { _friendReqUnsub, _hostInviteTimers, _inviteStatus, _roomInviteUnsub, clearAccountState, ensureFriendCode, renderInviteFriendsList, set__friendReqUnsub, set__roomInviteUnsub, startFriendRequestListener, startRoomInviteListener, stopHostInviteListener } from './friends.js';
import { buildOrderedPlayers, renderLobbyList } from './lobby-render.js';
import { cleanupListeners, renderWaitingLobbyList } from './scrollbars.js';
import { handleVPCeremonyState, rdDialInit, showRoundVPEntryOverlay, showVPEntryOverlay } from './victory-points.js';
import { leaveLobby } from './start-game.js';
import './drag-reorder.js';
import './dialog.js';
// Utility: escape HTML
export function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
// Expose theme functions on window for HTML onclick handlers
window.NAMED_THEMES = NAMED_THEMES;
window.applyTheme = applyTheme;
window.updateDirArrows = updateDirArrows;
window.applyFullTheme = applyFullTheme;
window.toggleTheme = toggleTheme;
window.openThemesOverlay = openThemesOverlay;
window.closeThemesOverlay = closeThemesOverlay;
window.selectTheme = selectTheme;
window.resetThemeToDefault = resetThemeToDefault;
window.openMyAwards = openMyAwards;
window.closeMyAwards = closeMyAwards;




// ── STATE ──────────────────────────────────────
export let db = null;
let serverTimeOffset = 0; // ms difference between Firebase server clock and this device's clock
let _timeOffsetInterval = null;
let _passwordSyncInterval = null;
window._swUpdateInterval = null;

// Returns the current time synced to the Firebase server clock. Two different
// phones' local clocks can be seconds apart, which made buzz-in reaction
// times inconsistent between devices — this keeps all tap timestamps on one
// shared clock instead of each device's own (possibly skewed) Date.now().
export function serverNow() {
  return Date.now() + serverTimeOffset;
}
// ── Haptic feedback + tap/awards preferences → js/haptics.js

export let myId = null;
export let roomCode = null;
export let isHost = false;
export let unsubscribers = [];
export let localPlayers = [];
export let myName = '';

// ── I18N (LANGUAGE) ──────────────────────────

export let lang = 'en';
let loadedLang = null;
export function t(key) {
  const dict = I18N_STRINGS[lang] || I18N_STRINGS.en;
  return dict[key] !== undefined ? dict[key] : I18N_STRINGS.en[key] !== undefined ? I18N_STRINGS.en[key] : key;
}
function flagFor(l) {
  switch (l) {
    case 'es': return 'ES';
    case 'zh': return 'ZH';
    case 'de': return 'DE';
    case 'fr': return 'FR';
    case 'ja': return 'JA';
    case 'it': return 'IT';
    case 'pt': return 'PT';
    default: return 'EN';
  }
}
window.toggleLangMenu = function() {
  const m = document.getElementById('lang-menu');
  if (!m) return;
  const show = m.style.display !== 'flex';
  m.style.display = show ? 'flex' : 'none';
};
window.setLang = function(l) {
  lang = l;
  try { localStorage.setItem('sk_lang', l); } catch {}
  const flag = document.getElementById('lang-btn');
  if (flag) flag.textContent = flagFor(l);
  const menu = document.getElementById('lang-menu');
  if (menu) menu.style.display = 'none';
  applyLang();
};
document.addEventListener('click', (e) => {
  const menu = document.getElementById('lang-menu');
  if (!menu || menu.style.display !== 'flex') return;
  if (!e.target.closest('#lang-btn-wrap')) menu.style.display = 'none';
});
function applyLang() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    const val = t(key);
    el.textContent = val;
    if (val.indexOf('<') !== -1) el.innerHTML = val;
  });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => {
    const key = el.getAttribute('data-i18n-ph');
    el.placeholder = t(key);
  });
  const acctBtn = document.getElementById('account-btn');
  if (acctBtn && !acctBtn.dataset.i18nLocked) updateAccountButtonUI();
  if (typeof renderAccountMode === 'function') renderAccountMode();
  if (typeof updateJoinCollapseSummary === 'function') updateJoinCollapseSummary();
  if (typeof updateCreateCollapseSummary === 'function') updateCreateCollapseSummary();
}

// ── CREATOR / USER ROLE ──────────────────────────
// Who counts as a Creator lives in js/creators.js (UIDs and emails).
// Creator accounts see all features; User accounts see a stripped-down UI.
export let isCreator = false;
// ── ACCOUNT TIERS ──────────────────────────────
// guest   = not signed in ("SideKick") — limited features, no account needed
// pro     = signed-in non-creator ("Legendary SideKick") — full features minus Creator stuff
// creator = signed-in creator UID ("SideKick Creator") — everything
function accountTier() {
  if (isCreator) return 'creator';
  if (currentUser) return 'pro';
  return 'guest';
}
function isGuestUser() { return !currentUser; }

// ── SESSION PERSISTENCE (silent auto-resume) ────
// Remembers which room/player this device was last part of, so closing
// the app (or stepping out for food) and coming back drops you right
// back in without rejoining as a new player.
const SK_SESSION_KEY = 'sk_session';
export function saveSession() {
  if (!roomCode || !myId) return;
  // Joined from a QR link: drop ?join= from the address, so a reload offers
  // "Welcome Back" instead of starting the Join screen again
  try { if (/[?&]join=/.test(location.search)) history.replaceState(history.state, '', location.pathname + location.hash); } catch {}
  try {
    localStorage.setItem(SK_SESSION_KEY, JSON.stringify({ roomCode, myId, myName, isHost }));
  } catch {}
}
function loadSession() {
  try { return JSON.parse(localStorage.getItem(SK_SESSION_KEY) || 'null'); } catch { return null; }
}
export function clearSession() {
  try { localStorage.removeItem(SK_SESSION_KEY); } catch {}
}

// ── HOST IDENTITY ──────────────────────────────
// All features are open to every account (donate-only model). Account-bound
// data (presets, collection, friends) still requires sign-in; getHostId()
// returns the Firebase Auth UID or null.
function getHostId() {
  return currentUser ? currentUser.uid : null;
}
function requireHostAccount() {
  if (currentUser) return true;
  openAccountOverlay('login');
  return false;
}

// ── Account overlay, sign-in/up, local profile getters/setters → js/account.js
// ── Firebase profile sync + voice presets → js/profile-sync.js
// ── Preset room, upgrade/info/video/donate/contact overlays, stand-in players → js/info-overlays.js
// ── Avatar categories/picker, name overlay, edit profile → js/avatars-profile.js
// ── TURN MODE SELECTION ─────────────────────────

let _selectedClassicDir = '';
let _selectedSpeedMode  = '';
let _speedRoundFromTool = false;

// ── Inline direction picker on Step 2
window.selectInlineDir = function(dir) {
  _selectedClassicDir = dir;
  document.querySelectorAll('#tm-inline-cw, #tm-inline-ccw, #tm-inline-both').forEach(el => el.classList.remove('selected'));
  const opt = document.getElementById('tm-inline-' + dir);
  if (opt) opt.classList.add('selected');
  document.getElementById('tm-required-note').style.display = 'none';
  turnMode = 'classic';
  passDirection = dir;
  const labels = { cw: '↻ Left', both: '↔ Left & Right', ccw: '↺ Right' };
  const selTxt = document.getElementById('tm-summary');
  if (selTxt) selTxt.innerHTML = 'Turn Direction — <span>' + (labels[dir] || dir) + '</span>';
};

// ── Classic Direction picker
window.selectClassicDir = function(dir) {
  _selectedClassicDir = dir;
  document.querySelectorAll('#classic-dir-overlay .dir-option').forEach(el => el.classList.remove('selected'));
  const opt = document.getElementById('tmdir-' + dir);
  if (opt) opt.classList.add('selected');
};

window.confirmClassicDir = function() {
  if (!_selectedClassicDir) return;
  turnMode = 'classic';
  passDirection = _selectedClassicDir;
  document.getElementById('classic-dir-overlay').classList.remove('show');
  const labels = { cw: '↻ Left', both: '↔ Left & Right', ccw: '↺ Right' };
  const selTxt = document.getElementById('tm-summary');
  if (selTxt) selTxt.innerHTML = `Turn Direction — <span>${labels[passDirection] || passDirection}</span>`;
};

window.closeClassicDirOverlay = function() {
  document.getElementById('classic-dir-overlay').classList.remove('show');
};

// ── Speed Mode picker
window.selectSpeedMode = function(mode) {
  _selectedSpeedMode = mode;
  document.querySelectorAll('#speed-mode-overlay .dir-option').forEach(el => el.classList.remove('selected'));
  const opt = document.getElementById(mode === 'firstToTap' ? 'tmspeed-first' : 'tmspeed-line');
  if (opt) opt.classList.add('selected');
  document.getElementById('speed-mode-required').style.display = 'none';
};

window.confirmSpeedMode = function() {
  if (!_selectedSpeedMode) {
    document.getElementById('speed-mode-required').style.display = 'block';
    return;
  }
  const rounds = parseInt(document.getElementById('speed-rounds-total').value) || 3;
  turnMode = 'speedRound';
  speedMode = _selectedSpeedMode;
  speedRoundsTotal = rounds;
  document.getElementById('speed-mode-overlay').classList.remove('show');

  if (_speedRoundFromTool) {
    _speedRoundFromTool = false;
    const tov = document.getElementById('tools-overlay');
    if (tov) tov.classList.remove('show');
    createSpeedRoundRoom();
    return;
  }

  const modeLabels = { firstToTap: '🥇 1st To Tap', downTheLine: '📋 Down The Line' };
  const selTxt2 = document.getElementById('tm-summary');
  if (selTxt2) selTxt2.innerHTML = '⚡ Speed Round — <span>' + modeLabels[speedMode] + '</span> · ' + rounds + ' rounds';
};

window.closeSpeedModeOverlay = function() {
  document.getElementById('speed-mode-overlay').classList.remove('show');
  _speedRoundFromTool = false;
  backToToolsIfHome();
};

// ── Speed Round from Tools: create room immediately
window.openSpeedRoundFromTool = function() {
  _speedRoundFromTool = true;
  document.getElementById('speed-mode-overlay').classList.add('show');
  rdDialInit('speed-rd-dial-outer','speed-rd-dial-knob','speed-rd-dial-value','speed-rounds-total', parseInt(document.getElementById('speed-rounds-total').value) || 3);
};

async function createSpeedRoundRoom() {
  if (!requireDb()) return;
  const name = document.getElementById('host-name')?.value?.trim() || myName || '';
  if (!name) { status('create-status','Enter your name first.','error'); return; }

  isHost = true;
  if (!myId) myId = uid();
  myName = name;
  const claimed = await claimRoomCode();
  roomCode = claimed.code;

  let roomRef = claimed.roomRef;

  await set(roomRef, {
    host: myId,
    status: 'lobby',
    activePlayerIndex: 0,
    lastActivity: Date.now(),
    features: {
      passDirection: '',
      nudge: featureNudgeEnabled,
      nudgeDelay: 0,
      nudgeMode: 'multi',
      awards: featureAwardsEnabled,
      victoryPoints: featureVPEnabled,
      timers: featureTimersEnabled,
      timerTurnOn: false,
      timerTurnVisible: false,
      timerRoundOn: false,
      timerRoundVisible: false,
      timerGameOn: false,
      timerGameVisible: false,
      timerCountdownOn: false,
      timerCountdownVisible: false,
      timerCountdownSecs: 30,
      rounds: featureRoundsEnabled,
      roundsTotal: featureRoundsEnabled ? 3 : 0,
      turnMode: 'speedRound',
      speedMode: speedMode,
      speedRoundsTotal: speedRoundsTotal,
      undo: featureUndoEnabled
    },
    currentRound: featureRoundsEnabled ? 1 : 0,
    buzzCurrentRound: 1,
    buzzPhase: 'waiting',
    buzzScores: {},
    buzzTapOrder: {},
    players: {
      [myId]: { name, order: 0, joinedAt: Date.now(), color: myColor, avatar: roomAvatarSelection || '👤' }
    }
  });
  haptic(20);
  document.getElementById('display-code').textContent = roomCode;
  saveSession();
  showScreen('lobby');
  generateLobbyQR();
  listenLobby();
}

// ══════════════════════════════════════════════
// ── Speed Round (buzzer) engine → js/speed-round.js
// ── FEATURE STATE ──────────────────────────────
export let featureNudgeEnabled = false;
export let featureAwardsEnabled = false;
export let featureVPEnabled = false;
export let vpHighestWins = true; // true = highest wins, false = lowest wins
export let featureRoundsEnabled = false;
export let featureUndoEnabled = true;   // built in since v524 (no longer a Step 3 feature)
export let roundsTotal = 3;    // total rounds configured by host
export let currentRound = 1;    // current round, stored in Firebase as rooms/{code}/currentRound
export let passDirection = '';         // 'ccw' | 'both' | 'cw' — mandatory before room creation
export let ceremonyAborted = false;    // set by host Skip Awards button
export let featureTimersEnabled = false;
export let featurePlayerSkipEnabled = true; // built in since v524 (no longer a Step 3 feature)

// ── SPEED ROUND state ─────────────────────────
let turnMode = 'classic';       // 'classic' | 'speedRound'
export let speedMode = 'firstToTap';   // 'firstToTap' | 'downTheLine'
export let speedRoundsTotal = 10;
// ── Speed Round (buzzer) engine → js/speed-round.js
// Timer config (read from Firebase)
export let timerCfg = {
  turn: false, turnVisible: true,
  round: false, roundVisible: true,
  game: false, gameVisible: true,
  countdown: false, countdownVisible: true,
  countdownSecs: 30
};

// ── Turn/round/game timers, end game, awards ceremony → js/timers-ceremony.js

// Per-player cumulative turn time (local mirror of Firebase nudgeTotals equiv)
// Stored in Firebase as rooms/{code}/playerTimes/{id} in seconds
export let nudgeDelaySeconds = 30;
export let nudgeMode = 'multi';       // 'multi' or 'single'
export let suppressNextTurnSound = false; // set after mid-game settings save to avoid spurious chime
export let nudgeCountdownTimer = null;
export let nudgeUnlocked = false;
export let nudgeUsedThisTurn = false;  // for single nudge mode
export let activeNudgeCount = 0;    // nudges received by active player this turn (shown on active screen)
export const NUDGE_CAP = 50;        // max nudges per sender per active player per turn
export let nudgeSentToActive = {};   // {senderId: count} for current active player
export let nudgeCapTargetId = null;  // active player ID the cap is tied to

// ── HELPERS ──────────────────────────────────────
export function uid() { return Math.random().toString(36).slice(2,10); }
function genCode() {
  const chars = '0123456789';
  return Array.from({length:4}, () => chars[Math.floor(Math.random()*chars.length)]).join('');
}
// Claims a 4-digit room code for a new room: fresh codes taken as-is; codes
// held by rooms idle 24h+ are deleted and recycled; codes held by live rooms
// are skipped with another draw. No server-side sweeper needed.
export async function claimRoomCode() {
  const STALE_MS = 24 * 60 * 60 * 1000;
  for (let attempt = 0; attempt < 12; attempt++) {
    const code = genCode();
    const roomRef = ref(db, `rooms/${code}`);
    let existing = null;
    try { existing = await get(roomRef); } catch { return { code, roomRef }; }
    if (!existing.exists()) return { code, roomRef };
    const room = existing.val() || {};
    const ts = room.lastActivity || room.createdAt || 0;
    if (Date.now() - ts > STALE_MS) {
      try { await remove(roomRef); } catch {}
      return { code, roomRef: ref(db, `rooms/${code}`) };
    }
  }
  const code = genCode();
  return { code, roomRef: ref(db, `rooms/${code}`) };
}
export function showScreen(id) {
  try { leaveLobby(id); } catch (e) { console.error('[SK] start game', e); } // Start Game: the lobby becomes the turn screen (start-game.js)
  window._lobbyPhase = (id === 'lobby');
  document.body.classList.toggle('in-game', ['active','waiting','buzz'].includes(id));
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('screen-'+id).classList.add('active');
  if (id !== 'join') requestAnimationFrame(rescaleCurrentScreen);
  // Stop buzz listener when leaving game screens entirely
  if (id !== 'buzz' && id !== 'active' && id !== 'waiting') {
    stopBuzzListener();
    const buzzComplete = document.getElementById('buzz-complete');
    if (buzzComplete) buzzComplete.classList.remove('show');
  }
  syncKbStaging();
}

// ── AUTO-SCALE TO FIT (no scrolling) ────────────
// Setup/menu screens wrap their content in .screen-content-scaler. If that
// content would be taller than the available viewport height, shrink it
// with transform:scale() so everything is visible at once on any phone,
// with no scrolling and no clipping. Screens whose content already fits
// are left at scale(1) — completely unaffected, still centered normally.
// The live Active Turn / Waiting screens have no scaler and are untouched.
export function rescaleCurrentScreen() {
  const activeScreen = document.querySelector('.screen.active');
  if (!activeScreen) return;
  const scaler = activeScreen.querySelector(':scope > .screen-content-scaler');
  if (!scaler) return;

  // When keyboard is open, don't shrink — just shift so the focused input stays visible
  const ae = document.activeElement;
  const isInputFocused = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT');
  const vh = (window.visualViewport && window.visualViewport.height) ? window.visualViewport.height : window.innerHeight;
  const isKeyboardOpen = vh < window.innerHeight * 0.78;
  if (isKeyboardOpen && isInputFocused) {
    scaler.style.transform = 'none';
    // Nudge the card so the input isn't hidden behind the keyboard
    try {
      const rect = ae.getBoundingClientRect();
      const keyboardTop = vh;
      if (rect.bottom > keyboardTop - 16) {
        const shift = rect.bottom - keyboardTop + 24;
        scaler.style.transform = `translateY(-${shift}px)`;
      }
      ae.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch {}
    return;
  }

  scaler.style.transform = 'none';
  // Use viewport available height, not scaler's own height (which equals natural)
  const available = (window.visualViewport && window.visualViewport.height) ? window.visualViewport.height : window.innerHeight;
  // Account for screen padding (2rem top + 2rem bottom + safe areas ≈ 4rem)
  const padV = 64 + (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) * 0;
  const availContent = Math.max(200, available - padV);
  const natural = scaler.scrollHeight;
  if (natural > availContent && natural > 0) {
    const factor = Math.max(0.55, availContent / natural);
    scaler.style.transform = `scale(${factor})`;
  } else {
    scaler.style.transform = 'none';
  }
}

let rescaleResizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(rescaleResizeTimer);
  rescaleResizeTimer = setTimeout(rescaleCurrentScreen, 120);
});
window.addEventListener('orientationchange', () => {
  setTimeout(rescaleCurrentScreen, 200);
});
window.addEventListener('focusin', () => setTimeout(rescaleCurrentScreen, 150));
window.addEventListener('focusout', () => setTimeout(rescaleCurrentScreen, 150));
// Player-name fields inside overlays (preset editor, edit profile) live outside
// the scaler, so after the keyboard finishes opening, scroll the field into view.
const OVERLAY_NAME_FIELD_IDS = ['voice-preset-player-name', 'edit-profile-name-input'];
document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (!el || !el.id || OVERLAY_NAME_FIELD_IDS.indexOf(el.id) === -1) return;
  if (!el.closest('.tools-overlay, .avatar-overlay')) return;
  setTimeout(() => {
    try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch {}
  }, 350);
});

// ── Custom on-screen keyboard + caret → js/keyboard.js
renderKb();
applyCustomKbMode();
export let uiMode = 'wheel'; // hoisted default; reassigned below from localStorage
try { updateSoundButtons(); } catch {}
try { applyUIMode(); } catch {}
function updateAppHeight() {
  const h = (window.visualViewport && window.visualViewport.height) ? window.visualViewport.height : window.innerHeight;
  document.documentElement.style.setProperty('--app-height', h + 'px');
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    updateAppHeight();
    clearTimeout(rescaleResizeTimer);
    rescaleResizeTimer = setTimeout(rescaleCurrentScreen, 120);
  });
}
window.addEventListener('resize', () => {
  updateAppHeight();
});
window.addEventListener('load', () => { updateAppHeight(); setTimeout(rescaleCurrentScreen, 300); });
updateAppHeight();
// Re-apply after SW update reload when viewport stabilizes
window.addEventListener('pageshow', () => { updateAppHeight(); setTimeout(rescaleCurrentScreen, 300); });

let _toastTimer = null;
window.showToast = function(msg, isError) {
  const el = document.getElementById('error-toast');
  if (!el) return;
  el.textContent = msg;
  el.style.background = isError ? '#c0392b' : 'var(--accent)';
  el.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  haptic(5);
};
export function status(id, msg, type='') {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg;
  el.className = 'status' + (type ? ' '+type : '');
}

// ── PERSIST CONFIG ──────────────────────────────
window.saveConfig = function() {
  const cfg = {
    apiKey: document.getElementById('cfg-apiKey').value.trim(),
    authDomain: document.getElementById('cfg-authDomain').value.trim(),
    databaseURL: document.getElementById('cfg-databaseURL').value.trim(),
    projectId: document.getElementById('cfg-projectId').value.trim(),
    appId: document.getElementById('cfg-appId').value.trim(),
  };
  if (!cfg.apiKey || !cfg.databaseURL || !cfg.projectId) {
    status('config-status', 'Please fill in at least API Key, Database URL, and Project ID.', 'error');
    return;
  }
  localStorage.setItem('gr_config', JSON.stringify(cfg));
  initFirebase(cfg);
  document.getElementById('setup-overlay').classList.remove('show');
};

export let auth = null;
export let currentUser = null; // Firebase Auth user object, or null if signed out
let collectionEditUPC = '';
configureCollectionStore({ getDb: () => db, getCurrentUser: () => currentUser, ref, get, set, update, remove });
configureShelf({ haptic, showAlert: message => window.showAlert(message), openCollectionDetail: id => window.openCollectionDetail(id) });
configureLootShelf({ haptic, showAlert: message => window.showAlert(message), getCurrentUser: () => currentUser, getDb: () => db, get: get, ref: ref, set: set, update: update, remove: remove });
configureCollectionDiscovery({ getDb: () => db, get, ref, escapeHtml, showAlert: message => window.showAlert(message), setPendingUPC: value => { collectionEditUPC = value; window._skPendingUPC = value; /* read by the Library editor */ }, addGameFromDatabase: game => window.addGameFromDatabase(game) });
configureCollectionPhoto({ showAlert: message => window.showAlert(message) });
configureCollectionList({ escapeHtml, showAlert: message => window.showAlert(message), openCollectionDetail: id => window.openCollectionDetail(id), haptic });
configureCollectionEditor({ escapeHtml, haptic, showAlert: message => window.showAlert(message), showConfirm: message => window.showConfirm(message), getPendingUPC: () => collectionEditUPC, setPendingUPC: value => { collectionEditUPC = value; }, getPhotoData: getCollectionPhotoData, setPhotoData: setCollectionPhotoData, updatePhotoPreview: updateCollectionPhotoPreview, closePhoto: closeCollectionPhoto });

function initFirebase(cfg) {
  try {
    const app = initializeApp(cfg, cfg.projectId);
    db = getDatabase(app);
    // Use periodic one-time reads instead of persistent onValue to reduce CPU on desktop
    function refreshTimeOffset() {
      get(ref(db, '.info/serverTimeOffset')).then(snap => {
        serverTimeOffset = snap.val() || 0;
      }).catch(() => {});
    }
    refreshTimeOffset();
    _timeOffsetInterval = setInterval(refreshTimeOffset, 60000);
    auth = getAuth(app);
    let _mySessionId = null;
    let _sessionUnsub = null;
    let _hasSeenOwnSession = false;
    function getDeviceFingerprint() {
      try {
        const w = Math.max(screen.width, screen.height);
        const h = Math.min(screen.width, screen.height);
        const scr = `${w}x${h}x${screen.colorDepth}`;
        const lang = navigator.language || '';
        const hw = navigator.hardwareConcurrency || '';
        const plat = navigator.platform || '';
        const mem = navigator.deviceMemory || '';
        const touch = navigator.maxTouchPoints || '';
        // Exclude userAgent — Safari vs PWA on same iPhone have slightly different UA but same hardware
        const str = `${scr}|${lang}|${hw}|${plat}|${mem}|${touch}`;
        let hash = 0;
        for (let i=0; i<str.length; i++) { hash = ((hash<<5)-hash)+str.charCodeAt(i); hash |=0; }
        return 'dev-' + Math.abs(hash).toString(36);
      } catch { return 'dev-' + Math.random().toString(36).slice(2); }
    }
    async function startSessionEnforcement(uid) {
      if (_sessionUnsub) { try { _sessionUnsub(); } catch {} _sessionUnsub = null; }
      _hasSeenOwnSession = false;
      let newSessionId = null;
      try {
        newSessionId = getDeviceFingerprint();
        // Fallback to random if fingerprint fails
        if (!newSessionId) newSessionId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Math.random().toString(36).slice(2) + Date.now().toString(36));
      } catch {}
      // If a session is already active, require holder verification to take over
      if (db && newSessionId) {
        try {
          const snap = await get(ref(db, `users/${uid}/activeSession`));
          const existing = snap.val();
          // Migrate old random sessions (v133) without requiring verification
          const isOldSession = existing && !String(existing).startsWith('dev-');
          if (existing && existing !== newSessionId && !isOldSession) {
            // Check if this device was recently verified via email link (5 min window)
            const verifiedKey = 'sk_deviceVerified_' + uid;
            const verifiedTs = parseInt(localStorage.getItem(verifiedKey) || '0', 10);
            if (Date.now() - verifiedTs < 5 * 60 * 1000) {
              try { localStorage.removeItem(verifiedKey); } catch {}
            } else {
              const email = auth.currentUser ? auth.currentUser.email : '';
              const isPasswordAccount = auth.currentUser && auth.currentUser.providerData.some(p => p.providerId === 'password');
              if (isPasswordAccount) {
                const pwd = await showPasswordPrompt('Re-enter your password to change devices.');
                if (!pwd) {
                  try { localStorage.removeItem('sk_sessionId_' + uid); } catch {}
                  await signOut(auth);
                  currentUser = null;
                  isCreator = false;
                  document.body.classList.add('user-mode');
                  updateAccountButtonUI();
                  showScreen('home');
                  showAlert('Sign in cancelled — account remains active on other device.');
                  return;
                }
                try {
                  const cred = EmailAuthProvider.credential(email, pwd);
                  await reauthenticateWithCredential(auth.currentUser, cred);
                  try { localStorage.setItem('sk_deviceVerified_' + uid, Date.now().toString()); } catch {}
                } catch (e) {
                  const code = e && (e.code || e.message) ? (e.code + ': ' + e.message) : String(e);
                  console.error('reauthenticate failed', e);
                  try { localStorage.removeItem('sk_sessionId_' + uid); } catch {}
                  await signOut(auth);
                  currentUser = null;
                  isCreator = false;
                  document.body.classList.add('user-mode');
                  updateAccountButtonUI();
                  showScreen('home');
                  showAlert('Password incorrect — could not take over session. (' + code + ')');
                  return;
                }
              } else {
                const ok = await showConfirm('Account is active on another device. Take over and sign out the other device?');
                if (!ok) {
                  try { localStorage.removeItem('sk_sessionId_' + uid); } catch {}
                  await signOut(auth);
                  currentUser = null;
                  isCreator = false;
                  document.body.classList.add('user-mode');
                  updateAccountButtonUI();
                  showScreen('home');
                  return;
                }
                try { localStorage.setItem('sk_deviceVerified_' + uid, Date.now().toString()); } catch {}
              }
            }
          }
        } catch {}
      }
      try {
        _mySessionId = newSessionId;
        window._mySessionId = _mySessionId;
        localStorage.setItem('sk_sessionId_' + uid, _mySessionId);
      } catch {}
      if (db && _mySessionId) {
        set(ref(db, `users/${uid}/activeSession`), _mySessionId).catch(()=>{});
        set(ref(db, `users/${uid}/activeSessionTs`), Date.now()).catch(()=>{});
        _sessionUnsub = onValue(ref(db, `users/${uid}/activeSession`), snap => {
          const remote = snap.val();
          if (!remote || ! _mySessionId) return;
          if (remote === _mySessionId) {
            _hasSeenOwnSession = true;
            return;
          }
          // Only kick after we've confirmed our own session was active (avoids race where new device sees old session)
          if (_hasSeenOwnSession && remote !== _mySessionId) {
            if (_sessionUnsub) { try { _sessionUnsub(); } catch {} _sessionUnsub = null; }
            _mySessionId = null;
            window._mySessionId = null;
            _hasSeenOwnSession = false;
            try { localStorage.removeItem('sk_sessionId_' + uid); } catch {}
            signOut(auth).catch(()=>{});
            currentUser = null;
            isCreator = false;
            document.body.classList.add('user-mode');
            updateAccountButtonUI();
            showScreen('home');
            showAlert('You have been signed out — your account was signed in on another device.');
          }
        });
      }
    }
    function stopSessionEnforcement() {
      if (_sessionUnsub) { try { _sessionUnsub(); } catch {} _sessionUnsub = null; }
      _mySessionId = null;
      window._mySessionId = null;
      _hasSeenOwnSession = false;
    }
    window._stopSessionEnforcement = stopSessionEnforcement;
    window._startSessionEnforcement = startSessionEnforcement;
    window._mySessionId = null;
    onAuthStateChanged(auth, async user => {
      // Block unverified email accounts (password provider only; Google is pre-verified)
      if (user && !user.emailVerified && user.providerData.some(p => p.providerId === 'password')) {
        try { await signOut(auth); } catch {}
        currentUser = null;
        isCreator = false;
        document.body.classList.add('user-mode');
        updateAccountButtonUI();
        showScreen('home');
        status('account-status', 'Email not verified — check your inbox and click the verification link, then log in.', 'error');
        showAlert('Email not verified — please click the verification link in your inbox.');
        return;
      }
      currentUser = user;
      isCreator = isCreatorUser(user);
      document.body.classList.toggle('user-mode', !!user && !isCreator);
      document.body.classList.toggle('creator-mode', !!user && isCreator);
      // Creator by sign-in email (checked by fingerprint in creators.js; takes a moment)
      if (user && !isCreator) isCreatorByEmail(user).then(yes => {
        if (!yes || currentUser !== user) return;
        isCreator = true;
        document.body.classList.toggle('user-mode', false);
        document.body.classList.toggle('creator-mode', true);
        updateAccountButtonUI();
      });
      updateAccountButtonUI();
      try { if (document.getElementById('screen-lobby')?.classList.contains('active')) renderLobbyList(localPlayers || []); } catch {}
      try { if (document.getElementById('screen-lobby')?.classList.contains('active')) renderLobbyList(localPlayers || []); } catch {}
      // Sync profile from Firebase into localStorage on login
      if (user) {
        syncProfileFromFirebase();
        ensureFriendCode();
        startFriendRequestListener();
        startRoomInviteListener();
        startSessionEnforcement(user.uid);
        // Came in by QR code: sign-in finishes after the Join screen opened, so fill in the
        // saved name, color and avatar now, unless they already started choosing (v579)
        if (autoJoinCode && joinStep === 1 && !myColor && !roomAvatarSelection && document.getElementById('screen-join')?.classList.contains('active')) window.showJoinRoom();
      } else {
        stopSessionEnforcement();
        clearAccountState();
      }
    });
    // Handle email link verification for new device takeover
    if (isSignInWithEmailLink(auth, window.location.href)) {
      let email = null;
      try { email = localStorage.getItem('emailForSignIn'); } catch {}
      if (!email) email = window.prompt('Please provide your email for confirmation');
      if (email) {
        signInWithEmailLink(auth, email, window.location.href).then(result => {
          const uid = result.user.uid;
          try { localStorage.setItem('sk_deviceVerified_' + uid, Date.now().toString()); } catch {}
          try { localStorage.removeItem('emailForSignIn'); } catch {}
          history.replaceState(null, '', window.location.pathname);
          showAlert('Device verified — you can now log in.');
        }).catch(err => {
          showAlert('Verification failed: ' + (err && err.message ? err.message : err));
        });
      }
    }
  } catch(e) {
    status('home-status', 'Firebase error: ' + e.message, 'error');
  }
}

// ── AUTO-JOIN FROM QR URL PARAM ──────────────
const urlParams = new URLSearchParams(window.location.search);
const autoJoinCode = urlParams.get('join');
if (autoJoinCode) {
  showScreen('join');
  setTimeout(() => {
    const codeEl = document.getElementById('join-code');
    if (codeEl) codeEl.value = autoJoinCode.toUpperCase();
  }, 100);
}

// ── BOOT ──────────────────────────────────────
// Keys are hardcoded — no setup needed on any device
const hardcodedCfg = {
  apiKey: "AIzaSyDeaNT7B8KAt-X9jZHnlKX2XEQ2gF6t4rY",
  authDomain: "sidekick-tracker.firebaseapp.com",
  databaseURL: "https://sidekick-tracker-default-rtdb.firebaseio.com",
  projectId: "sidekick-tracker",
  appId: "1:84234153779:web:0afd3d49cff20f616b9846"
};
(function() {
  try {
    const saved = localStorage.getItem('sk_lang');
    if (['en','es','zh','de','fr','ja','it','pt'].includes(saved)) lang = saved;
  } catch {}
  const flag = document.getElementById('lang-btn');
  if (flag) flag.textContent = flagFor(lang);
  applyLang();
})();
initFirebase(hardcodedCfg);

// ── PASSWORD GATE (Firebase-backed) ──────────────
// The password is never hardcoded in the HTML — it lives in
// config/playtest/password in Firebase Realtime Database.
// Returning users have it cached in localStorage; the module
// re-validates it against Firebase every load and every 5 min.
const PW_STORAGE_KEY = 'sk_password';
let _sidekickPassword = null;   // current Firebase password (plaintext, module-scope only)

window.checkPassword = function() {
  const input = document.getElementById('pw-input');
  const error = document.getElementById('pw-error');
  const gate  = document.getElementById('password-gate');
  if (!input || !gate) return;
  if (!_sidekickPassword) { error.textContent = 'Still loading — try again in a moment.'; return; }
  if (input.value === _sidekickPassword) {
    localStorage.setItem(PW_STORAGE_KEY, input.value);
    gate.classList.add('hidden');
    input.value = '';
    error.textContent = '';
  } else {
    error.textContent = 'Incorrect code. Try again.';
    input.value = '';
    input.focus();
  }
};

document.getElementById('pw-submit').addEventListener('click', window.checkPassword);
document.getElementById('pw-input').addEventListener('keydown', e => { if (e.key === 'Enter') window.checkPassword(); });

// Fetch the current password from Firebase and re-validate stored copy.
async function syncPassword() {
  try {
    const snap = await get(ref(db, 'config/playtest/password'));
    const pw = snap.val() || 'test1';
    _sidekickPassword = pw;

    // Creator bypass — always let the developer in
    if (currentUser && isCreator) {
      localStorage.setItem(PW_STORAGE_KEY, pw);
      document.getElementById('password-gate').classList.add('hidden');
      return;
    }

    // Opened from a SideKick QR code (set in index.html, v622): let this phone in and
    // remember it, as if the code had been typed. A new access code asks again next time.
    if (window._skFromQR) {
      try { localStorage.setItem(PW_STORAGE_KEY, pw); localStorage.removeItem('sk_from_qr'); } catch {}
      document.getElementById('password-gate').classList.add('hidden');
      return;
    }

    // Re-validate the stored password
    const stored = localStorage.getItem(PW_STORAGE_KEY);
    if (stored !== pw) {
      // Password changed or first load — clear and show gate
      localStorage.removeItem(PW_STORAGE_KEY);
      document.getElementById('password-gate').classList.remove('hidden');
    }
  } catch (e) {
    // Network issue — keep current state, will retry on interval
  }
}

// On auth state change, also check creator bypass
onAuthStateChanged(auth, async user => {
  if (!isCreatorUser(user) && !(await isCreatorByEmail(user))) return; // creators.js: no address in the code (v633)
  localStorage.setItem(PW_STORAGE_KEY, _sidekickPassword || 'bypass');
  document.getElementById('password-gate').classList.add('hidden');
});

// Initial check + periodic re-validation every 5 minutes
syncPassword();
_passwordSyncInterval = setInterval(syncPassword, 300000);

export function requireDb() {
  if (!db) {
    document.getElementById('setup-overlay').classList.add('show');
    return false;
  }
  return true;
}

// ── AUTO-RESUME WITH PROMPT ─────────────────────
// If this device has a saved session (it created/joined a room before),
// and the room + player still exist in Firebase, show a "continue or go
// home" prompt instead of silently dropping back in — reopening the app
// should never look like a closed game mysteriously resumed itself.
async function tryAutoResume() {
  if (autoJoinCode) return;           // explicit QR join link always wins
  let session = loadSession();
  if (!session || !session.roomCode || !session.myId) return;

  try {
    let snap = await get(ref(db, `rooms/${session.roomCode}`));
    if (!snap.exists()) { clearSession(); return; }
    let room = snap.val();

    // Idle-room cleanup: treat as abandoned if untouched for 24h+
    if (room.lastActivity && Date.now() - room.lastActivity > 24 * 60 * 60 * 1000) {
      await remove(ref(db, `rooms/${session.roomCode}`));
      clearSession();
      return;
    }

    const players = room.players || {};
    if (!players[session.myId]) { clearSession(); return; } // player isn't in this room (e.g. resumed as someone else)

    if (room.status === 'closed' || !['lobby','playing','ceremony','vp-entry','vp-ceremony','gameover'].includes(room.status)) {
      // 'closed' or unrecognized — nothing to resume into
      clearSession();
      return;
    }

    // Valid resumable session — ask before dropping in so reopening the app
    // never looks like it silently resumed a "closed" game.
    _pendingResume = { session, room };
    document.getElementById('resume-room-code').textContent = session.roomCode;
    document.getElementById('resume-overlay').classList.add('show');
  } catch {
    // Network hiccup etc. — fall through to normal home screen, don't clear session
  }
}
// Holds a validated resumable session while the resume prompt is up.
let _pendingResume = null;
tryAutoResume();
window.resumeContinue = function() {
  document.getElementById('resume-overlay').classList.remove('show');
  const pending = _pendingResume;
  _pendingResume = null;
  if (!pending) return;
  haptic(5);
  const session = pending.session;
  const room = pending.room;
  const players = room.players || {};
  // Restore identity
  roomCode = session.roomCode;
  myId = session.myId;
  myName = session.myName || (players[session.myId] && players[session.myId].name) || '';
  isHost = room.host ? room.host === myId : !!session.isHost; // the role may have moved while away

  if (room.status === 'lobby') {
    if (isHost) {
      loadRoomSettings(room.features || {}); // turn direction and features live on this phone in the lobby; a reload lost them (v579)
      document.getElementById('display-code').textContent = roomCode;
      showScreen('lobby');
      generateLobbyQR();
      listenLobby();
    } else {
      document.getElementById('wl-code').textContent = roomCode;
      showScreen('waiting-lobby');
      listenWaitingLobby();
    }
  } else if (room.status === 'playing' || room.status === 'ceremony' || room.status === 'vp-entry' || room.status === 'vp-ceremony') {
    listenGameState();
  } else if (room.status === 'gameover' || room.status === 'reconfiguring' || room.status === 'round-vp-entry') {
    listenGameState();
  }
};
window.resumeGoHome = function() {
  document.getElementById('resume-overlay').classList.remove('show');
  _pendingResume = null;
  haptic(5);
  clearSession();
  goHome();
};

// ── NAV ──────────────────────────────────────
// Fully resets all create-wizard state (turn mode, direction/speed overlays, features).
function resetCreateWizardState() {
  turnMode = '';
  passDirection = '';
  speedMode = 'firstToTap';
  speedRoundsTotal = 10;
  _selectedClassicDir = '';
  _selectedSpeedMode  = '';
  ['feature-nudge-toggle','feature-awards-toggle','feature-timers-toggle','feature-vp-toggle','feature-rounds-toggle'].forEach(id => {
    const el = document.getElementById(id); if (el) el.checked = false;
  });
  featureNudgeEnabled  = false;
  featureAwardsEnabled = false; // v631: off until the host turns it on (v581 had it on)
  featureVPEnabled     = false;
  vpHighestWins = true;
  featureTimersEnabled = false;
  featureRoundsEnabled = false;
  featureUndoEnabled   = true;  // Undo Pass and Skip Player are always on
  featurePlayerSkipEnabled = true;
  // isFeatureEnabled() reads these from window — clear the window mirrors too
  // (Undo Pass and Skip Player stay on: these window names write the real switches)
  FEATURE_DEFS_GRID.forEach(def => { window[def.var] = def.key === 'undo' || def.key === 'playerSkip'; });
  const tmTxt = document.getElementById('tm-summary');
  if (tmTxt) tmTxt.innerHTML = 'No direction selected';
  const tmNote = document.getElementById('tm-required-note');
  if (tmNote) tmNote.style.display = 'none';
  document.querySelectorAll('#tm-inline-cw, #tm-inline-ccw, #tm-inline-both').forEach(el => el.classList.remove('selected'));
  document.querySelectorAll('#speed-mode-overlay .dir-option').forEach(el => el.classList.remove('selected'));
  const cdOv = document.getElementById('classic-dir-overlay');
  if (cdOv) cdOv.classList.remove('show');
  const sdOv = document.getElementById('speed-mode-overlay');
  if (sdOv) sdOv.classList.remove('show');
  ['nudge-edit-btn','timers-edit-btn'].forEach(id => {
    const el = document.getElementById(id); if (el) el.classList.remove('visible');
  });
  ['nudge-settings-overlay','timers-settings-overlay','rounds-settings-overlay','mg-nudge-settings-overlay','mg-rounds-settings-overlay'].forEach(id => {
    const el = document.getElementById(id); if (el) el.classList.remove('show');
  });
  const cdCb = document.getElementById('timer-countdown-on');
  if (cdCb) cdCb.checked = false;
  const cdInputs = document.getElementById('countdown-inputs');
  if (cdInputs) cdInputs.style.display = 'none';
  const featGrid = document.getElementById('features-available-grid');
  if (featGrid) { featGrid.innerHTML = ''; renderFeatureGrid(); }
}

window.showCreateRoom = function() {
  // Guests (SideKick tier) can host — no login required. Limits apply to
  // avatars (Free tab only) and Step 3 features (Nudge only).
  editingRoom = false;
  startingNewGame = false;
  // Auto-fill color from profile (blank for guests)
  myColor = getSavedColor() || '';
  // Auto-fill avatar from profile (blank for guests)
  const profileAv = getSavedAvatar();
  set_roomAvatarSelection(profileAv || '');
  const colorLabel = document.getElementById('host-color-label');
  if (colorLabel) colorLabel.textContent = 'Choose\nColor';
  const colorBtn = document.getElementById('host-color-btn');
  if (myColor && colorBtn) {
    colorBtn.style.background = myColor;
    colorBtn.style.borderColor = myColor;
    colorBtn.classList.toggle('light-fill', isLightColor(myColor));
    const colorName = PLAYER_COLORS.find(c => c.hex === myColor)?.name || 'Custom';
    if (colorLabel) { colorLabel.textContent = colorName; colorLabel.style.color = isLightColor(myColor) ? '#000' : '#fff'; }
  }
  hideStepOneNotes();
  const hostAvLabel = document.getElementById('host-avatar-label');
  setAvatarLabel(hostAvLabel, profileAv || '');
  resetCreateWizardState();
  createStep = 1;
  renderCreateStep();
  showScreen('create');
  const nameEl = document.getElementById('host-name');
  if (nameEl && !nameEl.value) {
    const saved = getSavedName();
    if (saved) nameEl.value = saved;
  }
  updateFeaturesSummary();
  // Reset wizard to step 1
  createStep = 1;
  renderCreateStep();
  renderEditRoomButtons();
};
window.showJoinRoom = function(inviteCode = null) {
  hideStepOneNotes();
  pendingInviteCode = inviteCode ? inviteCode.toUpperCase().trim() : null;
  joinStep = 1;
  showScreen('join');
  renderJoinStep();
  const nameEl = document.getElementById('join-name');
  if (nameEl && !nameEl.value) {
    const saved = currentUser ? getSavedName() : '';
    if (saved) nameEl.value = saved;
  }
  // Auto-fill avatar from profile only if logged in
  const profileAv = currentUser ? getSavedAvatar() : '';
  set_roomAvatarSelection(profileAv || '');
  const joinAvLabel = document.getElementById('join-avatar-label');
  setAvatarLabel(joinAvLabel, profileAv || '');
  // Auto-fill color from profile only if logged in
  const prefColor = currentUser ? getSavedColor() : '';
  myColor = prefColor || '';
  if (prefColor) {
    myColor = prefColor;
    const joinColorBtn = document.getElementById('join-color-btn');
    const joinColorLabel = document.getElementById('join-color-label');
    if (joinColorBtn) { joinColorBtn.style.background = prefColor; joinColorBtn.style.borderColor = prefColor; joinColorBtn.classList.toggle('light-fill', isLightColor(prefColor)); }
    if (joinColorLabel) {
      const colorName = PLAYER_COLORS.find(c => c.hex === prefColor)?.name || 'Custom';
      joinColorLabel.textContent = colorName;
      joinColorLabel.style.color = isLightColor(prefColor) ? '#000' : '#fff';
    }
  }
  const codeEl = document.getElementById('join-code');
  const step2El = document.querySelector('.join-step[data-step="2"]');
  if (pendingInviteCode) {
    if (codeEl) codeEl.value = pendingInviteCode;
    if (step2El) step2El.style.display = 'none';
  } else {
    if (codeEl && !codeEl.value) { /* keep existing or empty */ }
    if (step2El) step2El.style.display = '';
  }
  updateJoinCollapseSummary();
};

// ── JOIN ROOM WIZARD ──
export let joinStep = 1;
let pendingInviteCode = null;

window.updateJoinCollapseSummary = function() {
  const name = document.getElementById('join-name')?.value.trim() || '';
  const avatar = roomAvatarSelection || getSavedAvatar() || '👤';
  const colorName = myColor ? (PLAYER_COLORS.find(c => c.hex === myColor)?.name || 'Custom') : t('noColor');
  const collapseName = document.getElementById('join-collapse-name');
  const collapseColorText = document.getElementById('join-collapse-color-text');
  const collapseAvatarText = document.getElementById('join-collapse-avatar-text');
  const collapseSwatch = document.getElementById('join-collapse-swatch-inline');
  if (collapseName) collapseName.textContent = name || t('player');
  if (collapseColorText) collapseColorText.textContent = colorName;
  if (collapseAvatarText) {
    collapseAvatarText.textContent = '';
    if (isImageAvatar(avatar)) {
      const img = document.createElement('img');
      img.src = avatar; img.alt = 'avatar';
      img.className = 'step-collapse-avatar-img';
      collapseAvatarText.appendChild(img);
    } else {
      collapseAvatarText.textContent = avatar;
    }
  }
  if (collapseSwatch) {
    collapseSwatch.style.background = myColor || 'var(--border)';
    collapseSwatch.classList.toggle('light-fill', !!(myColor && isLightColor(myColor)));
  }
  const code = document.getElementById('join-code')?.value.toUpperCase().trim() || '';
  const collapseCode = document.getElementById('join-collapse-code');
  if (collapseCode) collapseCode.textContent = code || t('enterCode');
  refreshStepOneNotes();
}

// ── STEP 1 IS REQUIRED (Host + Join) ──────────
// Name, color and avatar must all be chosen before going on. The note sits in
// the same card and lists only what is still missing; it updates as they choose.
function stepOneMissing(kind) {
  const missing = [];
  const nameEl = document.getElementById(kind + '-name');
  if (!nameEl || !nameEl.value.trim()) missing.push('name');
  if (!myColor) missing.push('color');
  // A signed-in player's profile avatar counts as chosen
  if (!roomAvatarSelection && currentUser) {
    const saved = getSavedAvatar();
    if (saved) set_roomAvatarSelection(saved);
  }
  if (!roomAvatarSelection) missing.push('avatar');
  return missing;
}
function showStepOneNote(kind, missing) {
  const note = document.getElementById(kind + '-required-note');
  if (note) {
    const text = missing.map(m => t({ name: 'plsName', color: 'plsColor', avatar: 'plsAvatar' }[m])).join('\n');
    if (note.textContent !== text) note.textContent = text;
    note.style.display = missing.length ? 'block' : 'none';
  }
  [['name', '-name'], ['color', '-color-btn'], ['avatar', '-avatar-btn']].forEach(([m, id]) => {
    const el = document.getElementById(kind + id);
    if (el) el.classList.toggle('sk-need', missing.includes(m));
  });
}
function stepOneReady(kind) {
  const missing = stepOneMissing(kind);
  showStepOneNote(kind, missing);
  if (missing.length) haptic(15);
  return !missing.length;
}
function refreshStepOneNotes() {
  ['host', 'join'].forEach(kind => {
    const note = document.getElementById(kind + '-required-note');
    if (note && note.style.display === 'block') showStepOneNote(kind, stepOneMissing(kind));
  });
}
function hideStepOneNotes() { showStepOneNote('host', []); showStepOneNote('join', []); }
document.addEventListener('input', e => {
  if (e.target && (e.target.id === 'host-name' || e.target.id === 'join-name')) refreshStepOneNotes();
});

export function renderJoinStep() {
  const area = document.getElementById('join-cards-area');
  updateJoinCollapseSummary();
  const step2Hidden = !!pendingInviteCode;
  document.querySelectorAll('.join-step').forEach(el => {
    const step = parseInt(el.dataset.step);
    if (step === 2 && step2Hidden) {
      el.style.display = 'none';
      return;
    }
    el.style.display = '';
    const card = el.querySelector('.card');
    if (card) {
      card.classList.remove('step-enter');
      card.style.transition = 'none';
    }
    el.classList.remove('collapsed', 'revealed');
    if (joinStep === 1) {
      el.classList.toggle('revealed', step === 1);
    } else {
      el.classList.toggle('revealed', step <= 2);
      el.classList.toggle('collapsed', step < joinStep);
    }
    if (card) void card.offsetWidth;
    if (card) card.style.transition = '';
  });
  const currentCard = document.querySelector(`.join-step[data-step="${joinStep}"] .card`);
  if (currentCard) {
    currentCard.style.transition = 'none';
    currentCard.style.transform = 'scale(0.85)';
    void currentCard.offsetWidth;
    currentCard.style.transition = 'transform 1s cubic-bezier(0.22,1,0.36,1)';
    currentCard.style.transform = '';
  }
  if (joinStep === 1) {
    area.className = 'step-mode';
  } else {
    area.className = 'stack-mode';
  }
  syncKbStaging();
}

window.expandJoinStep = function(step) {
  joinStep = step;
  renderJoinStep();
  haptic(5);
};

window.joinNextStep = function() {
  if (joinStep === 1) {
    if (!stepOneReady('join')) return;
    // If invited via Host, skip Step 2 and join directly
    if (pendingInviteCode) {
      status('join-status', '', '');
      const codeEl = document.getElementById('join-code');
      if (codeEl) codeEl.value = pendingInviteCode;
      window.joinRoom();
      return;
    }
  }
  status('join-status', '', '');
  if (joinStep < 2) {
    joinStep++;
    renderJoinStep();
    haptic(5);
  }
};

// ── CREATE ROOM WIZARD ──
export let createStep = 1;
let editingRoom = false;
let startingNewGame = false;

window.updateCreateCollapseSummary = function() {
  const name = document.getElementById('host-name')?.value.trim() || '';
  const avatar = roomAvatarSelection || getSavedAvatar() || '👤';
  const colorName = myColor ? (PLAYER_COLORS.find(c => c.hex === myColor)?.name || 'Custom') : t('noColor');
  const collapseName = document.getElementById('create-collapse-name');
  const collapseColorText = document.getElementById('create-collapse-color-text');
  const collapseAvatarText = document.getElementById('create-collapse-avatar-text');
  const collapseSwatch = document.getElementById('create-collapse-swatch-inline');
  if (collapseName) collapseName.textContent = name || t('player');
  if (collapseColorText) collapseColorText.textContent = colorName;
  if (collapseAvatarText) {
    collapseAvatarText.textContent = '';
    if (isImageAvatar(avatar)) {
      const img = document.createElement('img');
      img.src = avatar; img.alt = 'avatar';
      img.className = 'step-collapse-avatar-img';
      collapseAvatarText.appendChild(img);
    } else {
      collapseAvatarText.textContent = avatar;
    }
  }
  if (collapseSwatch) {
    collapseSwatch.style.background = myColor || 'var(--border)';
    collapseSwatch.classList.toggle('light-fill', !!(myColor && isLightColor(myColor)));
  }
  const modeLabel = document.getElementById('create-collapse-mode');
  if (modeLabel) {
    if (turnMode === 'speedRound') {
      const modeLabels = { firstToTap: '1st To Tap', downTheLine: 'Down The Line' };
      modeLabel.textContent = '⚡ ' + (modeLabels[speedMode] || speedMode) + ' · ' + speedRoundsTotal + ' rounds';
    } else if (turnMode === 'classic' && passDirection) {
      const dirLabels = { cw: t('left'), both: t('leftRight'), ccw: t('right') };
      modeLabel.textContent = 'Turn Direction · ' + (dirLabels[passDirection] || passDirection);
    } else {
      modeLabel.textContent = t('noMode');
    }
  }
  const featLabel = document.getElementById('create-collapse-features');
  if (featLabel) {
    const visibleDefs = FEATURE_DEFS_GRID.filter(f => (!f.creatorOnly || isCreator) && !HIDDEN_FEATURES.includes(f.key));
    const enabled = visibleDefs.filter(f => isFeatureEnabled(f.key));
    featLabel.textContent = enabled.length ? '⚙️ ' + enabled.length + ' feature' + (enabled.length > 1 ? 's' : '') : t('allFeaturesOff');
  }
}

function renderCreateStep() {
  const area = document.getElementById('create-cards-area');
  updateCreateCollapseSummary();
  document.querySelectorAll('.create-step').forEach(el => {
    const step = parseInt(el.dataset.step);
    const card = el.querySelector('.card');
    if (card) {
      card.classList.remove('step-enter');
      card.style.transition = 'none';
    }
    el.classList.remove('collapsed', 'revealed');
    if (createStep === 1) {
      el.classList.toggle('revealed', step === 1);
    } else {
      el.classList.toggle('revealed', step <= createStep);
      el.classList.toggle('collapsed', step < createStep);
    }
    if (card) void card.offsetWidth;
    if (card) card.style.transition = '';
  });
  const currentCard = document.querySelector(`.create-step[data-step="${createStep}"] .card`);
  if (currentCard) {
    currentCard.style.transition = 'none';
    currentCard.style.transform = 'scale(0.85)';
    void currentCard.offsetWidth;
    currentCard.style.transition = 'transform 1s cubic-bezier(0.22,1,0.36,1)';
    currentCard.style.transform = '';
  }
  if (createStep === 1) {
    area.className = 'step-mode';
  } else {
    area.className = 'stack-mode';
  }
  if (createStep === 3) renderFeatureGrid();
  renderEditRoomButtons();
  syncKbStaging();
  requestAnimationFrame(rescaleCurrentScreen);
}

window.expandCreateStep = function(step) {
  createStep = step;
  renderCreateStep();
  haptic(5);
};

window.createNextStep = function() {
  if (createStep === 1) {
    if (!stepOneReady('host')) return;
  }
  if (createStep === 2) {
    if (!turnMode || (turnMode === 'classic' && !passDirection)) {
      document.getElementById('tm-required-note').style.display = 'block';
      return;
    }
    document.getElementById('tm-required-note').style.display = 'none';
  }
  status('create-status', '', '');
  if (createStep < 3) {
    createStep++;
    renderCreateStep();
    haptic(5);
  }
};

// ── TOOLS COLLAPSE TOGGLE ──
window.toggleTools = function() {
  const body = document.getElementById('tools-body');
  const arrow = document.getElementById('tools-arrow');
  if (!body || !arrow) return;
  const isOpen = body.style.maxHeight && body.style.maxHeight !== '0';
  if (isOpen) {
    body.style.maxHeight = '0';
    body.style.opacity = '0';
    arrow.style.transform = 'rotate(0deg)';
  } else {
    body.style.maxHeight = '18.75rem';
    body.style.opacity = '1';
    arrow.style.transform = 'rotate(90deg)';
  }
  haptic(5);
};

// ── Tools: RNG, timers, score tracker, player picker, tutorial, shared reveal → js/tools.js
// ── QR code display + camera scanner → js/qr.js
// ── COLOR UTILITY ──────────────────────────────
// Returns true for colors bright enough to need black text
export function isLightColor(hex) {
  if (!hex || hex[0] !== '#' || hex.length < 7) return false;
  const r = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const b = parseInt(hex.slice(5,7),16);
  // Perceived luminance (ITU-R BT.709)
  const luminance = 0.2126*r + 0.7152*g + 0.0722*b;
  return luminance > 160;
}

function adjustBrightness(hex, factor) {
  // factor: -1 to 1, negative = darker
  let r = parseInt(hex.slice(1,3),16);
  let g = parseInt(hex.slice(3,5),16);
  let b = parseInt(hex.slice(5,7),16);
  if (factor < 0) {
    r = Math.round(r * (1 + factor));
    g = Math.round(g * (1 + factor));
    b = Math.round(b * (1 + factor));
  } else {
    r = Math.round(r + (255 - r) * factor);
    g = Math.round(g + (255 - g) * factor);
    b = Math.round(b + (255 - b) * factor);
  }
  return `rgb(${r},${g},${b})`;
}

// ── Host game menu, mid-game settings, feature grids, feature info → js/room-settings.js
// ── Nudge logic → js/nudge.js
// ── Turn/round/game timers, end game, awards ceremony → js/timers-ceremony.js
// ── Speech synthesis + fireworks/confetti → js/effects.js
// ── Player colors, color picker, settings overlay → js/colors-settings.js
export let myColor = '';         // no default — must be chosen
// ── Player colors, color picker, settings overlay → js/colors-settings.js
// ── UI MODE (Classic / Wheel / Table) ─────────
uiMode = (function(){ const v = localStorage.getItem('sk_ui_mode'); return (v === 'wheel' || v === 'table' || v === 'classic') ? v : 'wheel'; })();
try { applyUIMode(); } catch {}

// ── UI mode (classic/wheel/table) + in-game table render → js/ui-mode.js
const _origLeaveRoom2 = window.leaveRoom;
window.leaveRoom = async function() {
  window.gameLandscape = false;
  document.body.classList.remove('game-landscape');
  try { screen.orientation.lock('portrait-primary').catch(()=>{}); } catch(e) {}
  if (_origLeaveRoom2) await _origLeaveRoom2();
};
// ── UI mode (classic/wheel/table) + in-game table render → js/ui-mode.js
// ── Lobby view toggle + table layout + drag seating → js/lobby-table.js
// ── Host manage-players panel, skip, kick → js/manage-players.js
// ── CREATE ROOM ──────────────────────────────
window.createRoom = async function() {
  if (!requireDb()) return;
  const name = document.getElementById('host-name').value.trim();
  if (!name) { status('create-status','Enter your name.','error'); return; }

  // Validate turn mode — mandatory
  if (!turnMode || (turnMode === 'classic' && !passDirection)) {
    document.getElementById('tm-required-note').style.display = 'block';
    status('create-status','Choose a turn mode to continue.','error');
    return;
  }
  document.getElementById('tm-required-note').style.display = 'none';

  isHost = true;
  myId = uid();
  myName = name;
  const claimed = await claimRoomCode();
  roomCode = claimed.code;
  _inviteStatus.clear();
  stopHostInviteListener();
  renderInviteFriendsList();

  let roomRef = claimed.roomRef;

  try {
    await set(roomRef, {
      host: myId,
      hostAuthUid: currentUser ? currentUser.uid : null,
    status: 'lobby',
    activePlayerIndex: 0,
    lastActivity: Date.now(),
    features: {
      passDirection,
      nudge: featureNudgeEnabled,
      nudgeDelay: featureNudgeEnabled ? (parseInt(document.getElementById('nudge-delay').value) || 30) : 0,
      nudgeMode: featureNudgeEnabled ? (document.querySelector('input[name="nudge-mode"]:checked')?.value || 'multi') : 'multi',
      awards: featureAwardsEnabled,
      victoryPoints: featureVPEnabled,
      timers: featureTimersEnabled,
      timerTurnOn:          featureTimersEnabled && document.getElementById('timer-turn-on').checked,
      timerTurnVisible:     document.getElementById('timer-turn-visible').checked,
      timerRoundOn:         featureTimersEnabled && document.getElementById('timer-round-on').checked,
      timerRoundVisible:    document.getElementById('timer-round-visible').checked,
      timerGameOn:          featureTimersEnabled && document.getElementById('timer-game-on').checked,
      timerGameVisible:     document.getElementById('timer-game-visible').checked,
      timerCountdownOn:     featureTimersEnabled && document.getElementById('timer-countdown-on').checked,
      timerCountdownVisible:document.getElementById('timer-countdown-visible').checked,
      timerCountdownSecs:   (parseInt(document.getElementById('timer-countdown-min').value)||0)*60
                          + (parseInt(document.getElementById('timer-countdown-sec').value)||30),
      rounds:               featureRoundsEnabled,
      roundsTotal:          featureRoundsEnabled ? (parseInt(document.getElementById('rounds-total').value) || 3) : 0,
      turnMode:             turnMode,
      speedMode:            turnMode === 'speedRound' ? speedMode : '',
      speedRoundsTotal:     turnMode === 'speedRound' ? speedRoundsTotal : 0,
      undo:                 featureUndoEnabled,
      playerSkip:           featurePlayerSkipEnabled
    },
    currentRound: featureRoundsEnabled ? 1 : 0,
    // Speed Round initial state
    buzzCurrentRound: turnMode === 'speedRound' ? 1 : 0,
    buzzPhase: turnMode === 'speedRound' ? 'waiting' : '',
    buzzScores: {},
    buzzTapOrder: {},
    players: {
      [myId]: { name, order: 0, joinedAt: Date.now(), color: myColor, avatar: roomAvatarSelection || '👤', authUid: currentUser ? currentUser.uid : null }
    }
    });
  } catch (err) {
    status('create-status', 'Could not create the room. Check your connection and try again.', 'error');
    return;
  }
  haptic(20);

  document.getElementById('display-code').textContent = roomCode;
  saveSession();
  showScreen('lobby');
  generateLobbyQR();
  listenLobby();
};

// ── JOIN ROOM ──────────────────────────────
window.joinRoom = async function() {
  if (!requireDb()) return;
  const code = document.getElementById('join-code').value.toUpperCase().trim();
  const name = document.getElementById('join-name').value.trim();
  const wasInvite = !!pendingInviteCode;
  if (!code || code.length !== 4) {
    if (wasInvite) { pendingInviteCode = null; renderJoinStep(); }
    status('join-status','Enter the 4-digit room code.','error'); return;
  }
  // Every way in (code, QR scan, invite) needs name, color and avatar first
  if (stepOneMissing('join').length) {
    joinStep = 1;
    renderJoinStep();
    stepOneReady('join');
    return;
  }

  const roomRef = ref(db, `rooms/${code}`);
  const snap = await get(roomRef);
  if (!snap.exists()) {
    if (wasInvite) { pendingInviteCode = null; renderJoinStep(); }
    status('join-status','Room not found.','error'); return;
  }
  const room = snap.val();
  // Idle-room cleanup: rooms with no recorded activity in 24h are treated as abandoned
  if (room.lastActivity && Date.now() - room.lastActivity > 24 * 60 * 60 * 1000) {
    await remove(roomRef);
    if (wasInvite) { pendingInviteCode = null; renderJoinStep(); }
    status('join-status','That room expired (rooms idle 24+ hours are cleared).','error');
    return;
  }
  if (room.status !== 'lobby' && room.status !== 'playing') {
    if (wasInvite) { pendingInviteCode = null; renderJoinStep(); }
    status('join-status','Room is not available.','error'); return;
  }

  // Check for an existing player with this exact name (case-insensitive) —
  // most likely a returning guest, not someone brand new.
  const players = room.players || {};
  const match = Object.entries(players).find(([id, p]) => (p.name || '').trim().toLowerCase() === name.toLowerCase());

  if (match) {
    pendingRejoinCode = code;
    pendingRejoinName = name;
    pendingRejoinPlayerId = match[0];
    document.getElementById('rejoin-confirm-text').textContent = `Someone named "${match[1].name}" is already in this room.`;
    document.getElementById('rejoin-confirm-overlay').classList.add('show');
    return;
  }

  await joinAsNewPlayer(code, room, name);
};

// Joins fresh — used for genuinely new players, and for "No, I'm a
// different person" when a name happens to match an existing player.
async function joinAsNewPlayer(code, room, name) {
  isHost = false;
  myId = uid();
  myName = name;
  roomCode = code;

  const players = room.players || {};
  const order = Object.keys(players).length;
  const wasInviteJoin = !!pendingInviteCode && pendingInviteCode === code;
  await update(ref(db, `rooms/${code}/players/${myId}`), { name, order, joinedAt: Date.now(), knockedOut: false, color: myColor, avatar: roomAvatarSelection || '👤', authUid: currentUser ? currentUser.uid : null });
  if (wasInviteJoin && currentUser) {
    try { await update(ref(db, `rooms/${code}/invites/${currentUser.uid}`), { status: 'inLobby' }); } catch {}
  }
  await update(ref(db, `rooms/${code}`), { lastActivity: Date.now() });
  pendingInviteCode = null;
  haptic(15);
  saveSession();

    if (room.status === 'playing') {
      cleanupListeners();
      listenGameState();
      return;
    }

    // Non-host players: show reconfiguring screen while host sets up new game
    if (room.status === 'reconfiguring' && !isHost) {
      showScreen('reconfiguring');
      return;
    }

  document.getElementById('wl-code').textContent = code;
  showScreen('waiting-lobby');
  listenWaitingLobby();
}

let pendingRejoinCode = null;
let pendingRejoinName = null;
let pendingRejoinPlayerId = null;

window.confirmRejoinAsExisting = async function() {
  document.getElementById('rejoin-confirm-overlay').classList.remove('show');
  isHost = false;
  myId = pendingRejoinPlayerId;
  myName = pendingRejoinName;
  roomCode = pendingRejoinCode;
  await update(ref(db, `rooms/${roomCode}`), { lastActivity: Date.now() });
  saveSession();

  const snap = await get(ref(db, `rooms/${roomCode}`));
  const room = snap.exists() ? snap.val() : {};
  if (room.status === 'playing') {
    document.getElementById('wl-code').textContent = roomCode;
    listenGameState();
  } else {
    document.getElementById('wl-code').textContent = roomCode;
    showScreen('waiting-lobby');
    listenWaitingLobby();
  }
};

window.confirmRejoinAsNew = async function() {
  document.getElementById('rejoin-confirm-overlay').classList.remove('show');
  const snap = await get(ref(db, `rooms/${pendingRejoinCode}`));
  if (!snap.exists()) { status('join-status', 'Room not found.', 'error'); return; }
  await joinAsNewPlayer(pendingRejoinCode, snap.val(), pendingRejoinName);
};

window.cancelRejoinConfirm = function() {
  document.getElementById('rejoin-confirm-overlay').classList.remove('show');
};

// ── LOBBY LISTENER (host) ──────────────────────────
function listenLobby() {
  cleanupListeners();
  const roomRef = ref(db, `rooms/${roomCode}`);
  const unsub = onValue(roomRef, snap => {
    if (!snap.exists()) { leaveHostRole(); showScreen('home'); return; }
    const room = snap.val();
    if (removedFrom(room)) return;

    if (room.status === 'playing') {
      cleanupListeners();
      listenGameState();
      return;
    }

    const players = room.players || {};
    localPlayers = buildOrderedPlayers(players);
    if (hostTick(room) === 'lost') return; // now on the guest's waiting lobby
    try { syncTableLayoutFromRoom(room); } catch (e) { console.error('[SK] syncTableLayout', e); }
    if (players[myId] && !players[myId].avatar) {
      const myAvatar = roomAvatarSelection || getSavedAvatar() || '👤';
      set(ref(db, `rooms/${roomCode}/players/${myId}/avatar`), myAvatar).catch(() => {});
    }

    // Track duel winner for crown display in lobby (a tap pick overrides it)
    if (room.tapFirstId) {
      set_duelWinnerId(null);
    } else if (room.duel && room.duel.winnerId) {
      set_duelWinnerId(room.duel.winnerId);
    } else if (room.duel && (room.duel.status === 'countdown' || room.duel.status === 'open')) {
      set_duelWinnerId(null);
    }
    // Duel screen: picks the duel back up if the host's page reloaded mid-duel
    if (room.duel && room.duel.v === 2) handleDuelState(room.duel);
    // If duel was removed (Continue clicked), keep duelWinnerId for crown

    // Invite status lifecycle:
    // Sent → friend taps Join → Joined (green) → friend completes Step 1 → In Lobby (green) → friend leaves → Left (red)
    // Sent → Dismissed/Timed Out (red) — persists until new room / game starts
    if (isHost && _inviteStatus.size) {
      const playerAuthUids = new Set(Object.values(players).map(p => p.authUid).filter(Boolean));
      const playerNames = new Set(Object.values(players).map(p => (p.name||'').trim().toLowerCase()));
      // Joined → In Lobby when friend actually appears in players
      [..._inviteStatus.entries()].filter(([,s]) => s === 'joined').forEach(([uid]) => {
        if (_hostInviteTimers.has(uid)) return;
        const friendName = (localStorage.getItem('sk_preferred_name_' + uid) || '').trim().toLowerCase();
        const stillInRoom = playerAuthUids.has(uid) || (friendName && playerNames.has(friendName));
        if (stillInRoom) {
          _inviteStatus.set(uid, 'inLobby');
          renderInviteFriendsList();
          try { update(ref(db, `rooms/${roomCode}/invites/${uid}`), { status: 'inLobby' }); } catch {}
        }
      });
      // In Lobby → Left when friend leaves
      ;[..._inviteStatus.entries()].filter(([,s]) => s === 'inLobby').forEach(([uid]) => {
        if (_hostInviteTimers.has(uid)) return;
        const friendName = (localStorage.getItem('sk_preferred_name_' + uid) || '').trim().toLowerCase();
        const stillInRoom = playerAuthUids.has(uid) || (friendName && playerNames.has(friendName));
        if (!stillInRoom) {
          _inviteStatus.set(uid, 'left');
          renderInviteFriendsList();
          try { update(ref(db, `rooms/${roomCode}/invites/${uid}`), { status: 'left' }); } catch {}
        }
      });
    }

    if (firstPlayerGone()) setTimeout(() => { if (firstPlayerGone()) dropFirstPlayer(); }, 0); // after this update: it changes the room again

    renderLobbyList(localPlayers);
    updateStartButton();
    renderRoomGame(room);
    renderPick(room);
    renderLobbyV2(room);
    clearSkipIfGame(room);
  });
  unsubscribers.push(() => unsub());
}

// ── WAITING LOBBY LISTENER (non-host) ──────────────
function listenWaitingLobby() {
  cleanupListeners();
  const roomRef = ref(db, `rooms/${roomCode}`);
  const unsub = onValue(roomRef, snap => {
    if (!snap.exists()) { leaveHostRole(); showScreen('home'); return; }
    const room = snap.val();
    if (removedFrom(room)) return;

    if (room.status === 'playing') {
      cleanupListeners();
      listenGameState();
      return;
    }

    const players = room.players || {};
    localPlayers = buildOrderedPlayers(players);
    if (hostTick(room) === 'became') { enterHostLobby(room); return; }
    try { syncTableLayoutFromRoom(room); } catch (e) { console.error('[SK] syncTableLayout', e); }
    if (players[myId] && !players[myId].avatar) {
      const myAvatar = roomAvatarSelection || getSavedAvatar() || '👤';
      set(ref(db, `rooms/${roomCode}/players/${myId}/avatar`), myAvatar).catch(() => {});
    }

    roomTapFirstId = room.tapFirstId || null;
    renderWaitingLobbyList(localPlayers);

    // Listen for duel in lobby
    if (room.duel && room.duel.status && room.duel.status !== 'finished') {
      if (room.duel.status === 'countdown' || room.duel.status === 'open') set_duelWinnerId(null);
      handleDuelState(room.duel);
    } else if (room.tapFirstId) {
      set_duelWinnerId(null);
    } else if (room.duel && room.duel.winnerId) {
      set_duelWinnerId(room.duel.winnerId);
    } else if (!room.duel || !room.duel.status) {
      const scoreOverlay = document.getElementById('duel-score-overlay');
      if (scoreOverlay && scoreOverlay.classList.contains('show')) {
        scoreOverlay.classList.remove('show');
        if (duelListenUnsub) { duelListenUnsub(); set_duelListenUnsub(null); }
        if (duelResultsUnsub) { duelResultsUnsub(); set_duelResultsUnsub(null); }
        set_duelStateVersion(0);
      }
    }
    // Keep duelWinnerId for crown even after duel removed

    renderWaitingLobbyList(localPlayers);
    renderRoomGame(room);
    renderPick(room);
  });
  unsubscribers.push(() => unsub());
}

// ── HOST ROLE MOVED (see js/host-handoff.js) ──
// This phone just became the host while the room is in the lobby or being set up.
export function enterHostLobby(room) {
  cleanupListeners();
  loadRoomSettings(room.features || {});
  hostTakesOverTable(room);
  // Keep the 1st player that was already chosen
  firstPlayerOption = room.tapFirstId ? 'spot1' : (room.duel && room.duel.winnerId ? 'duel' : null);
  tapFirstId = room.tapFirstId || null;
  tapArmed = false;
  set_duelWinnerId(!room.tapFirstId && room.duel && room.duel.winnerId ? room.duel.winnerId : null);
  ['spot1', 'random', 'duel'].forEach(o => {
    const b = document.getElementById('first-opt-' + o);
    if (b) b.classList.toggle('selected', o === firstPlayerOption);
  });
  editingRoom = false;
  startingNewGame = false;
  if (room.status === 'reconfiguring') {
    // The old host was setting up a new game: keep the same settings and go to the lobby
    update(ref(db, `rooms/${roomCode}`), { status: 'lobby', activePlayerIndex: 0, previousPlayerId: null, previousPlayerIndex: null, currentRound: featureRoundsEnabled ? 1 : 0, timerRound: 0, timerGame: 0 }).catch(() => {});
  }
  document.getElementById('display-code').textContent = roomCode;
  showScreen('lobby');
  generateLobbyQR();
  listenLobby();
}
// This phone was the host in the lobby or Room Settings and no longer is.
export async function enterGuestRoom() {
  const code = roomCode;
  cleanupListeners();
  editingRoom = false;
  startingNewGame = false;
  let room = null;
  try { const s = await get(ref(db, `rooms/${code}`)); room = s.exists() ? s.val() : null; } catch {}
  if (roomCode !== code) return;
  if (room && room.status !== 'lobby') { listenGameState(); return; }
  document.getElementById('wl-code').textContent = code;
  showScreen('waiting-lobby');
  listenWaitingLobby();
}
// Room settings live on the host's phone while they edit them, so a new host loads them first.
function loadRoomSettings(f) {
  turnMode = f.turnMode || 'classic';
  passDirection = f.passDirection || 'both';
  speedMode = f.speedMode || 'firstToTap';
  speedRoundsTotal = f.speedRoundsTotal || 10;
  featureNudgeEnabled = !!f.nudge;
  nudgeDelaySeconds = f.nudgeDelay || 30;
  nudgeMode = f.nudgeMode || 'multi';
  featureAwardsEnabled = !!f.awards;
  featureVPEnabled = !!f.victoryPoints;
  vpHighestWins = f.vpHighestWins !== false;
  featureTimersEnabled = !!f.timers;
  featureRoundsEnabled = !!f.rounds;
  roundsTotal = f.roundsTotal || 3;
}
// Who runs the room next: the player after `fromId` in turn order who is here on
// their own phone (created players have none). Players being skipped come last.
export function nextHostId(room, fromId) {
  const all = buildOrderedPlayers(room.players || {});
  const n = all.length, at = all.findIndex(p => p.id === fromId);
  const step = (room.features && room.features.passDirection) === 'ccw' ? -1 : 1;
  const inTurn = [];
  for (let i = 1; i <= n; i++) inTurn.push(all[(((at + step * i) % n) + n) % n]);
  const real = inTurn.filter(p => p && p.id !== fromId && !p.standin);
  const pick = real.find(p => !p.knockedOut) || real[0];
  return pick ? pick.id : null;
}

// ── FIRST PLAYER OPTION SELECTION ──────────────
export let firstPlayerOption = null; // 'spot1' | 'random' | 'duel'
export let tapFirstId = null; // tap-player mode: id of the tapped first player
export let tapArmed = false; // tap-player mode: true only between tapping the option and tapping a segment
export let roomTapFirstId = null; // tap-first pick synced from Firebase (visible to all clients)
let _firstOptHintTimer = null;
function showFirstOptHint(msg) {
  const el = document.getElementById('first-opt-hint');
  if (!el) return;
  el.textContent = msg;
  el.style.display = '';
  clearTimeout(_firstOptHintTimer);
  _firstOptHintTimer = setTimeout(() => { el.style.display = 'none'; }, 2600);
}
export function hideFirstOptHint() {
  clearTimeout(_firstOptHintTimer);
  const el = document.getElementById('first-opt-hint');
  if (el) el.style.display = 'none';
}
window.selectFirstPlayerOption = function(opt) {
  firstPlayerOption = opt;
  tapFirstId = null;
  set_duelWinnerId(null);
  tapArmed = (opt === 'spot1');
  try { if (db && roomCode) remove(ref(db, `rooms/${roomCode}/tapFirstId`)).catch(() => {}); } catch {}
  if (opt === 'spot1') showFirstOptHint(t('tapPlayerHint'));
  else if (opt === 'random') showFirstOptHint(t('randomFirstHint'));
  else if (opt === 'duel') showFirstOptHint(t('duelFirstHint'));
  ['spot1', 'random', 'duel'].forEach(o => {
    const b = document.getElementById('first-opt-' + o);
    if (b) b.classList.toggle('selected', o === opt);
  });
  if (opt === 'duel') openDuelSetup();
  updateStartButton();
  renderLobbyList(localPlayers);
};

let lastTableCapacityNotice = '';
function updateTableCapacityWarning() {
  const issue = tableCapacityIssue((localPlayers || []).length, window._tableLayout);
  const warning = document.getElementById('table-capacity-warning');
  const show = !!(isHost && issue);
  if (warning) { warning.style.display = show ? 'block' : 'none'; warning.textContent = show ? issue.message : ''; }
  if (show) {
    const key = issue.playerCount + ':' + issue.capacity;
    if (key !== lastTableCapacityNotice && window.showAlert) window.showAlert(issue.message);
    lastTableCapacityNotice = key;
  } else lastTableCapacityNotice = '';
  return !!issue;
}
export function updateStartButton() {
  const btn = document.getElementById('start-btn');
  if (!btn) return;
  const overCapacity = updateTableCapacityWarning();
  let allowed = (localPlayers || []).length >= 2 && !overCapacity;
  if (allowed) {
    if (firstPlayerOption === 'random') allowed = true;
    else if (firstPlayerOption === 'spot1') allowed = !!tapFirstId;
    else if (firstPlayerOption === 'duel') allowed = !!duelWinnerId;
    else allowed = false;
  }
  btn.disabled = !allowed;
}

function resetFirstPlayerOption() {
  firstPlayerOption = null;
  set_duelWinnerId(null);
  tapFirstId = null;
  roomTapFirstId = null;
  tapArmed = false;
  try { if (db && roomCode) remove(ref(db, `rooms/${roomCode}/tapFirstId`)).catch(() => {}); } catch {}
  hideFirstOptHint();
  ['spot1', 'random', 'duel'].forEach(o => {
    const b = document.getElementById('first-opt-' + o);
    if (b) b.classList.remove('selected');
  });
  updateStartButton();
  const btn = document.getElementById('start-btn');
  if (btn) btn.disabled = true;
}

// ── START GAME ──────────────────────────────
window.startGame = async function() {
  if (!db || !roomCode) { console.error('[SK] startGame: no db/roomCode', !!db, roomCode); return; }
  if (!firstPlayerOption) { if (window.showAlert) window.showAlert('1st Player option must be chosen before starting.'); return; }
  try {
  const roomRef = ref(db, `rooms/${roomCode}`);
  const snap = await get(roomRef);
  if (!snap.exists()) return;
  const roomData = snap.val();
  const players = roomData.players || {};
  localPlayers = buildOrderedPlayers(players);
  const firstIdx = firstPlayerOption === 'random'
    ? Math.floor(Math.random() * localPlayers.length)
    : 0;
  syncTableLayoutFromRoom(roomData);
  const capacityIssue = tableCapacityIssue(localPlayers.length, window._tableLayout);
  if (capacityIssue) {
    updateStartButton();
    return;
  }

  // If Duel was chosen and there's a duel winner, use their index instead
  let actualFirstIdx = firstIdx;
  if (firstPlayerOption === 'duel' && duelWinnerId) {
    const winnerIdx = localPlayers.findIndex(p => p.id === duelWinnerId);
    if (winnerIdx >= 0) actualFirstIdx = winnerIdx;
  }
  const tapId = tapFirstId || roomTapFirstId;
  if (firstPlayerOption === 'spot1' && tapId) {
    const tapIdx = localPlayers.findIndex(p => p.id === tapId);
    if (tapIdx >= 0) actualFirstIdx = tapIdx;
  }

  const roomFeatures = roomData.features || {};
  const isBuzz = (roomFeatures.turnMode || 'classic') === 'speedRound';

  // Save final order
  const updates = {};
  localPlayers.forEach((p, i) => { updates[`rooms/${roomCode}/players/${p.id}/order`] = i; });
  updates[`rooms/${roomCode}/status`] = 'playing';
  updates[`rooms/${roomCode}/pick`] = null; // Game Night Pick ends when the game starts
  Object.assign(updates, startUpdates(roomCode)); // play history: fresh start time, no old result
  updates[`rooms/${roomCode}/activePlayerIndex`] = actualFirstIdx;
  // Who went first: anchors the turn numbers shown on the Square table
  updates[`rooms/${roomCode}/firstPlayerId`] = localPlayers[actualFirstIdx] ? localPlayers[actualFirstIdx].id : null;
  updates[`rooms/${roomCode}/previousPlayerId`] = null;
  updates[`rooms/${roomCode}/previousPlayerIndex`] = null;
  // Turn times for the awards (turnTimeUpdates in timers-ceremony.js)
  updates[`rooms/${roomCode}/playerTimes`] = null;
  updates[`rooms/${roomCode}/turnClock`] = localPlayers[actualFirstIdx] ? { id: localPlayers[actualFirstIdx].id, at: serverNow() } : null;

  // Initialize Speed Round buzz node
  if (isBuzz) {
    updates[`rooms/${roomCode}/buzz`] = {
      phase: 'waiting',
      currentRound: 1,
      totalRounds: roomFeatures.speedRoundsTotal || 10,
      scores: {},
      tapOrder: {},
      winner: null,
      dtlIndex: 0,
      roundStartTime: serverNow()
    };
  }

  await update(ref(db), updates);
  haptic(20);
  } catch (e) { console.error('[SK] startGame error:', e); }
};

// ── Duel for first player → js/duel.js
// ── START NEW GAME ──────────────────────────
window.startNewGameSetup = async function() {
  if (!db || !roomCode) return;
  const confirmed = await showConfirm('Start a new game? All players will return to the lobby and settings can be reconfigured.');
  if (!confirmed) return;
  // Set room status to reconfiguring so non-host players see the wait screen
  await update(ref(db), {
    [`rooms/${roomCode}/status`]: 'reconfiguring'
  });
  // Clean up listeners and take host to the wizard (starting from step 1)
  cleanupListeners();
  startingNewGame = true;
  editingRoom = false;
  // Pre-fill wizard with current settings (like goBackToCreate)
  const nameEl = document.getElementById('host-name');
  if (nameEl && myName) nameEl.value = myName;
  if (myColor) {
    const colorBtn = document.getElementById('host-color-btn');
    const colorLabel = document.getElementById('host-color-label');
    if (colorBtn) { colorBtn.style.background = myColor; colorBtn.style.borderColor = myColor; colorBtn.classList.toggle('light-fill', isLightColor(myColor)); }
    const colorName = PLAYER_COLORS.find(c => c.hex === myColor)?.name || myColor;
    if (colorLabel) { colorLabel.textContent = colorName; colorLabel.style.color = isLightColor(myColor) ? '#000' : '#fff'; }
  }
  const savedAv = roomAvatarSelection || getSavedAvatar();
  if (savedAv) {
    const avLabel = document.getElementById('host-avatar-label');
    setAvatarLabel(avLabel, savedAv);
  }
  if (turnMode) {
    if (turnMode === 'classic' && passDirection) {
      const dirEl = document.getElementById('tm-inline-' + passDirection);
      if (dirEl) dirEl.classList.add('selected');
    }
    const selTxt = document.getElementById('tm-summary');
    const dirLabels = { cw: '↻ Left', both: '↔ Left & Right', ccw: '↺ Right' };
    if (selTxt) {
      if (turnMode === 'classic') {
        selTxt.innerHTML = 'Turn Direction — <span>' + (dirLabels[passDirection] || passDirection) + '</span>';
      } else {
        selTxt.innerHTML = '⚡ Speed Round — <span>' + (speedMode === 'firstToTap' ? '1st To Tap' : 'Down The Line') + '</span> · ' + speedRoundsTotal + ' rounds';
      }
    }
    document.getElementById('tm-required-note').style.display = 'none';
  }
  const toggleMap = {
    'feature-nudge-toggle': featureNudgeEnabled,
    'feature-awards-toggle': featureAwardsEnabled,
    'feature-vp-toggle': featureVPEnabled,
    'feature-rounds-toggle': featureRoundsEnabled,
    'feature-timers-toggle': featureTimersEnabled
  };
  Object.entries(toggleMap).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) el.checked = val;
  });
  const nudgeEditBtn = document.getElementById('nudge-edit-btn');
  if (nudgeEditBtn) nudgeEditBtn.classList.toggle('visible', featureNudgeEnabled);
  const timersEditBtn = document.getElementById('timers-edit-btn');
  if (timersEditBtn) timersEditBtn.classList.toggle('visible', featureTimersEnabled);
  const roundsEditBtn = document.getElementById('rounds-edit-btn');
  if (roundsEditBtn) roundsEditBtn.classList.toggle('visible', featureRoundsEnabled);
  document.getElementById('nudge-delay').value = nudgeDelaySeconds;
  document.getElementById('rounds-total').value = roundsTotal || 3;
  updateFeaturesSummary();
  // Start from step 1 so host can redo all steps
  createStep = 1;
  renderCreateStep();
  renderEditRoomButtons();
  showScreen('create');
};

window.startNewGame = async function() {
  if (!db || !roomCode) return;
  const name = document.getElementById('host-name').value.trim();
  if (!name) { status('create-status', 'Enter your name.', 'error'); return; }
  if (!turnMode || (turnMode === 'classic' && !passDirection)) {
    document.getElementById('tm-required-note').style.display = 'block';
    status('create-status', 'Choose a turn mode to continue.', 'error');
    return;
  }
  document.getElementById('tm-required-note').style.display = 'none';
  myName = name;
  const av = roomAvatarSelection || '👤';
  const updates = {};
  // Update host player info
  updates[`rooms/${roomCode}/players/${myId}/name`] = name;
  updates[`rooms/${roomCode}/players/${myId}/color`] = myColor;
  updates[`rooms/${roomCode}/players/${myId}/avatar`] = av;
  // Update all features
  updates[`rooms/${roomCode}/features/passDirection`] = passDirection;
  updates[`rooms/${roomCode}/features/turnMode`] = turnMode;
  updates[`rooms/${roomCode}/features/speedMode`] = turnMode === 'speedRound' ? speedMode : '';
  updates[`rooms/${roomCode}/features/speedRoundsTotal`] = turnMode === 'speedRound' ? speedRoundsTotal : 0;
  updates[`rooms/${roomCode}/features/nudge`] = featureNudgeEnabled;
  updates[`rooms/${roomCode}/features/nudgeDelay`] = featureNudgeEnabled ? (parseInt(document.getElementById('nudge-delay').value) || 30) : 0;
  updates[`rooms/${roomCode}/features/nudgeMode`] = featureNudgeEnabled ? (document.querySelector('input[name="nudge-mode"]:checked')?.value || 'multi') : 'multi';
  updates[`rooms/${roomCode}/features/awards`] = featureAwardsEnabled;
  updates[`rooms/${roomCode}/features/victoryPoints`] = featureVPEnabled;
  updates[`rooms/${roomCode}/features/vpHighestWins`] = vpHighestWins;
  updates[`rooms/${roomCode}/features/timers`] = featureTimersEnabled;
  updates[`rooms/${roomCode}/features/timerTurnOn`] = featureTimersEnabled && document.getElementById('timer-turn-on').checked;
  updates[`rooms/${roomCode}/features/timerTurnVisible`] = document.getElementById('timer-turn-visible').checked;
  updates[`rooms/${roomCode}/features/timerRoundOn`] = featureTimersEnabled && document.getElementById('timer-round-on').checked;
  updates[`rooms/${roomCode}/features/timerRoundVisible`] = document.getElementById('timer-round-visible').checked;
  updates[`rooms/${roomCode}/features/timerGameOn`] = featureTimersEnabled && document.getElementById('timer-game-on').checked;
  updates[`rooms/${roomCode}/features/timerGameVisible`] = document.getElementById('timer-game-visible').checked;
  updates[`rooms/${roomCode}/features/timerCountdownOn`] = featureTimersEnabled && document.getElementById('timer-countdown-on').checked;
  updates[`rooms/${roomCode}/features/timerCountdownVisible`] = document.getElementById('timer-countdown-visible').checked;
  updates[`rooms/${roomCode}/features/timerCountdownSecs`] = (parseInt(document.getElementById('timer-countdown-min').value)||0)*60 + (parseInt(document.getElementById('timer-countdown-sec').value)||30);
  updates[`rooms/${roomCode}/features/rounds`] = featureRoundsEnabled;
  updates[`rooms/${roomCode}/features/roundsTotal`] = featureRoundsEnabled ? (parseInt(document.getElementById('rounds-total').value) || 3) : 0;
  updates[`rooms/${roomCode}/features/undo`] = featureUndoEnabled;
  updates[`rooms/${roomCode}/features/playerSkip`] = featurePlayerSkipEnabled;
  // Reset game state — keep players and room code
  updates[`rooms/${roomCode}/status`] = 'lobby';
  updates[`rooms/${roomCode}/activePlayerIndex`] = 0;
  updates[`rooms/${roomCode}/previousPlayerId`] = null;
  updates[`rooms/${roomCode}/previousPlayerIndex`] = null;
  updates[`rooms/${roomCode}/currentRound`] = featureRoundsEnabled ? 1 : 0;
  updates[`rooms/${roomCode}/timerRound`] = 0;
  updates[`rooms/${roomCode}/timerGame`] = 0;
  updates[`rooms/${roomCode}/timerCountdown`] = featureTimersEnabled && document.getElementById('timer-countdown-on').checked ? (parseInt(document.getElementById('timer-countdown-min').value)||0)*60 + (parseInt(document.getElementById('timer-countdown-sec').value)||30) : 0;
  // Reset buzz state if speed round
  if (turnMode === 'speedRound') {
    updates[`rooms/${roomCode}/buzz`] = {
      phase: 'waiting',
      currentRound: 1,
      totalRounds: speedRoundsTotal || 10,
      scores: {},
      tapOrder: {},
      winner: null,
      dtlIndex: 0,
      roundStartTime: serverNow()
    };
  }
  await update(ref(db), updates);
  haptic(20);
  startingNewGame = false;
  document.getElementById('display-code').textContent = roomCode;
  showScreen('lobby');
  generateLobbyQR();
  listenLobby();
};

// ── GAME STATE LISTENER ──────────────────────────
export let lastActivePlayerId = null;
export function listenGameState() {
  startRoomInviteListener();
  const roomRef = ref(db, `rooms/${roomCode}`);
  const unsub = onValue(roomRef, snap => {
    if (!snap.exists()) {
      window.roomClosed(); // timers-ceremony.js: go home, or stay on Game Over with a Go Back To Home button
      return;
    }
    const room = snap.val();
    localPlayers = buildOrderedPlayers(room.players || {});
    if (hostTick(room) === 'became') {
      if (room.status === 'lobby' || room.status === 'reconfiguring') { enterHostLobby(room); return; }
      // The old host's phone was running the ceremony: go straight to Game Over
      if (room.status === 'ceremony' || room.status === 'vp-ceremony') { update(ref(db, `rooms/${roomCode}`), { status: 'gameover' }).catch(() => {}); return; }
    }
    // Play history: keep my copy of the finished game (also when the host closes the room)
    if (room.result) { try { savePlayCopy(room.result); } catch (e) { console.error('[SK] savePlayCopy', e); } }
    // The host is closing the room
    if (room.status === 'closed') { window.roomClosed(); return; }
    if (removedFrom(room)) return;
    // Shared tool reveals (host RNG / picker results) — show for 3s
    try {
      const sr = room.sharedReveal;
      if (sr && sr.at && (Date.now() - sr.at) < 10000 && window._lastSharedReveal !== sr.at) {
        window._lastSharedReveal = sr.at;
        // The host already sees the result in their tool — overlay is for everyone else
        if (!isHost) showSharedReveal(sr.text || '', sr.sub || '', sr);
      }
    } catch {}
    // Host starting new game — show reconfiguring screen
    if (room.status === 'reconfiguring') {
      hideAllAwardOverlays();
      showScreen('reconfiguring');
      return;
    }
    // Gameover — show the end screen
    if (room.status === 'gameover') { showGameOver(); try { onGameOver(room); } catch (e) { console.error('[SK] onGameOver', e); } return; }
    if (room.status === 'playing') {
      hideAllAwardOverlays();
      // fall through to normal game rendering below
    }
    // Non-host players: stay on reconfiguring screen while host is in lobby setting up new game
    if (room.status === 'lobby' && !isHost) {
      showScreen('reconfiguring');
      return;
    }
    if (room.status !== 'playing' && room.status !== 'ceremony' && room.status !== 'vp-entry' && room.status !== 'vp-ceremony' && room.status !== 'round-vp-entry') { showScreen('home'); return; }

    localPlayers = buildOrderedPlayers(room.players || {});
    try { syncTableLayoutFromRoom(room); } catch (e) { console.error('[SK] syncTableLayout', e); }
    const activeIdx = room.activePlayerIndex ?? 0;
    const activePlayer = localPlayers[activeIdx];
    if (!activePlayer) {
      // The turn points at a seat nobody holds (e.g. someone left from an older
      // version of the app): the host's phone puts it back on a real player.
      if (isHost && room.status === 'playing' && localPlayers.length) {
        const firstIn = localPlayers.findIndex(p => !p.knockedOut);
        update(ref(db, `rooms/${roomCode}`), { activePlayerIndex: Math.max(0, firstIn) }).catch(() => {});
      }
      return;
    }

    // Read feature settings from Firebase
    const roomFeatures = room.features || {};
    featureNudgeEnabled = !!roomFeatures.nudge;
    nudgeDelaySeconds = roomFeatures.nudgeDelay || 30;
    nudgeMode = roomFeatures.nudgeMode || 'multi';
    featureAwardsEnabled = !!roomFeatures.awards;
    featureVPEnabled              = !!roomFeatures.victoryPoints;
    vpHighestWins                 = roomFeatures.vpHighestWins !== false;
    featureTimersEnabled          = !!roomFeatures.timers;
    featureRoundsEnabled          = !!roomFeatures.rounds;
    roundsTotal                   = roomFeatures.roundsTotal || 3;
    featureUndoEnabled            = true; // built in, even in rooms made before v524
    featurePlayerSkipEnabled      = true;
    currentRound                  = room.currentRound || 1;
    passDirection = roomFeatures.passDirection || 'both';
    turnMode      = roomFeatures.turnMode      || 'classic';
    speedMode     = roomFeatures.speedMode     || 'firstToTap';
    speedRoundsTotal = roomFeatures.speedRoundsTotal || 10;
    renderRoundIndicator(currentRound, roundsTotal);

    // Speed Round mode — hand off to buzz listener and stop classic rendering
    if (turnMode === 'speedRound') {
      startBuzzListener();
      if (room.buzz) renderBuzzScreen(room.buzz);
      return;
    }
    stopBuzzListener();
    if (featureTimersEnabled) {
      timerCfg = {
        turn:             !!roomFeatures.timerTurnOn,
        turnVisible:      roomFeatures.timerTurnVisible !== false,
        round:            !!roomFeatures.timerRoundOn,
        roundVisible:     roomFeatures.timerRoundVisible !== false,
        game:             !!roomFeatures.timerGameOn,
        gameVisible:      roomFeatures.timerGameVisible !== false,
        countdown:        !!roomFeatures.timerCountdownOn,
        countdownVisible: roomFeatures.timerCountdownVisible !== false,
        countdownSecs:    roomFeatures.timerCountdownSecs || 30
      };
    }

    // VP entry phase — show score input overlay to all players
    if (room.status === 'vp-entry') {
      stopTimerTick();
      showVPEntryOverlay(room);
      return;
    }

    // Per-round VP entry (Rounds + VP combined)
    if (room.status === 'round-vp-entry') {
      stopTimerTick();
      showRoundVPEntryOverlay(room);
      return;
    }

    // Handle ceremony state pushed by host
    if (room.status === 'ceremony') {
      handleCeremonyState(room);
      return;
    }

    // Handle VP-only ceremony state
    if (room.status === 'vp-ceremony') {
      handleVPCeremonyState(room);
      return;
    }

    // Detect turn change (or first turn)
    const turnChanged = lastActivePlayerId !== null && lastActivePlayerId !== activePlayer.id;
    const firstTurn = lastActivePlayerId === null;
    if (turnChanged) {
      resetNudgesForNewTurn();
    }
    lastActivePlayerId = activePlayer.id;

    const isMe = activePlayer.id === myId || (isHost && !!activePlayer.standin);

    // Show/hide host manage button and host game menu
    const hmb = document.getElementById('host-manage-btn');
    const hmbw = document.getElementById('host-manage-btn-wait');
    const hgma = document.getElementById('host-game-menu-btn-active');
    const hgmw = document.getElementById('host-game-menu-btn-wait');
    if (hmb) hmb.classList.toggle('visible', isHost);
    if (hmbw) hmbw.classList.toggle('visible', isHost);
    if (hgma) hgma.classList.toggle('visible', isHost);
    if (hgmw) hgmw.classList.toggle('visible', isHost);

    if (isMe) {
      // Show active screen
      const activePlayers = localPlayers.filter(p => !p.knockedOut);
      const activeActiveIdx = activePlayers.findIndex(p => p.id === activePlayer.id);
      const n = activePlayers.length;
      const leftIdx2 = activePlayers[(activeActiveIdx + 1) % n];
      const rightIdx2 = activePlayers[(activeActiveIdx - 1 + n) % n];
      document.getElementById('active-player-display').textContent = myName;
      document.getElementById('left-player-name').textContent  = leftIdx2 ? 'to ' + leftIdx2.name : '';
      document.getElementById('right-player-name').textContent = rightIdx2 ? 'to ' + rightIdx2.name : '';
      // Apply neighbor colors to buttons (semi-transparent so player bg gradient shows through)
      const leftColor  = leftIdx2?.color  || '#2563eb';
      const rightColor = rightIdx2?.color || '#c05e00';
      const myPlayerColor = activePlayer.color || '#7c3aed';
      const toRgba = (hex, alpha) => {
        const r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
        return `rgba(${r},${g},${b},${alpha})`;
      };
      // Background: player's own color at full brightness at center, feathering to dark
      const myColorFull = myPlayerColor;
      const myColorMid  = adjustBrightness(myPlayerColor, -0.30);
      const myColorEdge = adjustBrightness(myPlayerColor, -0.68);
      document.getElementById('screen-active').style.background =
        `radial-gradient(ellipse 140% 140% at 50% 50%, ${myColorFull} 0%, ${myColorMid} 30%, ${myColorEdge} 65%, #050508 100%)`;

      // Both mode: buttons are transparent overlays — neighbor color shows only as subtle arrow/label tint, not bg
      document.getElementById('btn-left').style.background  = 'transparent';
      document.getElementById('btn-right').style.background = 'transparent';
      const arcEl = document.getElementById('settings-overlay-room-code');
      if (arcEl) arcEl.textContent = roomCode;

      // Apply pass direction UI mode
      const isBoth = passDirection === 'both' || !passDirection;
      const hideClassicForWheel = uiMode !== 'classic';
      document.getElementById('btn-left').style.display        = hideClassicForWheel ? 'none' : (isBoth ? '' : 'none');
      document.getElementById('btn-right').style.display       = hideClassicForWheel ? 'none' : (isBoth ? '' : 'none');
      document.getElementById('active-divider').style.display  = hideClassicForWheel ? 'none' : (isBoth ? '' : 'none');
      document.getElementById('active-center').style.display   = hideClassicForWheel ? 'none' : (isBoth ? '' : 'none');
      const tapBtn    = document.getElementById('pass-tap-btn');
      const tapArrow  = document.getElementById('pass-tap-arrow');
      const tapPlayer = document.getElementById('pass-tap-player');
      if (hideClassicForWheel || isBoth) {
        tapBtn.style.display = 'none';
      } else {
        tapBtn.style.display = '';
        tapArrow.textContent = passDirection === 'cw' ? '↻' : '↺';
        const nextNeighbor = passDirection === 'cw' ? leftIdx2 : rightIdx2;
        tapPlayer.textContent = nextNeighbor ? 'to ' + nextNeighbor.name : '';
        // Keep background based on MY color — don't let neighbor color override it
      }
      // Nudge: sync floating counter on active player screen
      if (featureNudgeEnabled) syncNudgeToActiveScreen(room);
      // Timers: init/restart for this turn
      if (turnChanged || firstTurn) initTimersForTurn(room, true);
      else syncTimersFromRoom(room);
      clearNudgeTimer();
      // Undo is also offered here: as host covering a stand-in player,
      // the previous player can be you while this screen is showing.
      const undoBtnA = document.getElementById('undo-turn-btn-active');
      if (undoBtnA) undoBtnA.classList.toggle('visible', canUndoFor(room));
      showScreen('active');
      const activeRC = document.getElementById('active-room-code-val');
      if (activeRC && roomCode) activeRC.textContent = roomCode;
      const activeSB = document.getElementById('active-sound-btn');
      if (activeSB) { activeSB.textContent = soundModeIcon(); }
      // Wheel UI: apply mode if needed
      window._currentActivePlayerId = activePlayer.id;
      if (uiMode !== 'classic') { clearWheelTapZones('active'); applyUIMode(); renderCurrentUI('active', localPlayers, activePlayer.id, myId, passDirection, true); }
      requestWakeLock();
      if (soundMode !== 'mute' && !suppressNextTurnSound && (turnChanged || firstTurn)) {
        if (soundMode === 'name') {
          // Speak this player's own name (the active player on this device)
          const nm = (activePlayer && (activePlayer.name || activePlayer.displayName)) || myName || '';
          if (nm) speakName(nm);
        } else {
          playTurnSound();
        }
      }
      suppressNextTurnSound = false;

      // D&D Turn Components: show action tracker overlay on turn start
      // Player Skip button — visible for ALL players when feature is enabled
      const skipBtnA = document.getElementById('active-skip-btn');
      if (skipBtnA) {
        skipBtnA.style.display = featurePlayerSkipEnabled ? '' : 'none';
        // On a stand-in's turn the host's Skip button is for that stand-in (manage-players.js toggleSelfSkip)
        const skipFor = isHost && activePlayer && activePlayer.id !== myId && room.players && room.players[activePlayer.id] && room.players[activePlayer.id].standin ? activePlayer.id : myId;
        const myKnockedOut = !!(room.players && room.players[skipFor] && room.players[skipFor].knockedOut);
        skipBtnA.textContent = myKnockedOut ? t('unskip') : t('skip');
      }
    } else {
      // Show waiting screen
      const myPlayer = localPlayers.find(p => p.id === myId);
      const myIdx = localPlayers.indexOf(myPlayer);
      const waitNameEl = document.getElementById('waiting-active-name');
      const waitAvatarEl = document.getElementById('waiting-active-avatar');
      waitNameEl.textContent = activePlayer.name;
      setAvatarEl(waitAvatarEl, activePlayer.avatar || '👤', 28);
      // Color the active player's name with their chosen color
      const apColor = activePlayer.color || '#4ade80';
      // If the player chose black, their name would be invisible on the dark bg — use white instead
      const apDisplayColor = (apColor.toLowerCase() === '#000000') ? '#ffffff' : apColor;
      const apR = parseInt(apDisplayColor.slice(1,3),16);
      const apG = parseInt(apDisplayColor.slice(3,5),16);
      const apB = parseInt(apDisplayColor.slice(5,7),16);
      waitNameEl.style.setProperty('--wait-active-color', apDisplayColor);
      waitNameEl.style.setProperty('--wait-active-glow',  `rgba(${apR},${apG},${apB},0.5)`);
      waitNameEl.style.setProperty('--wait-active-glow2', `rgba(${apR},${apG},${apB},0.18)`);
      // Tint nudge button border to active player's color
      const nudgeBtn = document.getElementById('nudge-btn');
      if (nudgeBtn) {
        nudgeBtn.style.borderColor = `rgba(${apR},${apG},${apB},0.55)`;
        nudgeBtn.style.boxShadow   = `0 0 1.125rem rgba(${apR},${apG},${apB},0.2)`;
      }
      // Nudge area
      const nudgeArea = document.getElementById('nudge-area');
      if (nudgeArea) nudgeArea.classList.toggle('visible', featureNudgeEnabled);
      if (featureNudgeEnabled && (turnChanged || firstTurn)) startNudgeCountdown(nudgeDelaySeconds);
      // Undo Turn — visible only to whoever was active immediately before
      // the current player. Disappears the moment anyone else's turn ends
      // too, since previousPlayerId moves on at that point.
      const undoBtn = document.getElementById('undo-turn-btn');
      if (undoBtn) {
        const canUndo = canUndoFor(room);
        undoBtn.classList.toggle('visible', canUndo);
        const hostBtnVisible = isHost && document.getElementById('host-manage-btn-wait')?.classList.contains('visible');
        undoBtn.classList.toggle('stacked', canUndo && hostBtnVisible);
      }
      // Player Skip button — visible for ALL players when feature is enabled
      const skipBtnW = document.getElementById('active-skip-btn-wait');
      if (skipBtnW) {
        skipBtnW.style.display = featurePlayerSkipEnabled ? '' : 'none';
        const skipFor2 = isHost && activePlayer && activePlayer.id !== myId && room.players && room.players[activePlayer.id] && room.players[activePlayer.id].standin ? activePlayer.id : myId;
        const myKnockedOut2 = !!(room.players && room.players[skipFor2] && room.players[skipFor2].knockedOut);
        skipBtnW.textContent = myKnockedOut2 ? t('unskip') : t('skip');
      }
      // Timers: sync from Firebase (don't tick locally on waiting screen)
      if (turnChanged || firstTurn) initTimersForTurn(room, false);
      else syncTimersFromRoom(room);
      showScreen('waiting');
      const waitRC = document.getElementById('active-room-code-wait-val');
      if (waitRC && roomCode) waitRC.textContent = roomCode;
      const waitSB = document.getElementById('active-sound-btn-wait');
      if (waitSB) waitSB.textContent = soundModeIcon();
      // Wheel UI: apply mode if needed
      window._currentActivePlayerId = activePlayer.id;
      if (uiMode !== 'classic') { clearWheelTapZones('wait'); applyUIMode(); renderCurrentUI('wait', localPlayers, activePlayer.id, myId, passDirection, false); }
      // Reset the active screen background so it doesn't persist for next turn
      document.getElementById('screen-active').style.background = '';
      requestWakeLock();
    }
  });
  unsubscribers.push(() => unsub());
}

// ── PASS TURN ──────────────────────────────
// Single-tap pass for CW/CCW mode — always moves in the fixed direction
window.passTurnSingle = async function() {
  // CW passes to the left neighbor (same as 'left' direction in both mode)
  // CCW passes to the right neighbor
  const dir = passDirection === 'cw' ? 'left' : 'right';
  await passTurn(dir);
};

window.passTurn = async function(direction) {
  if (!db || !roomCode) return;
  const snap = await get(ref(db, `rooms/${roomCode}`));
  if (!snap.exists()) return;
  const room = snap.val();
  const allPlayers = buildOrderedPlayers(room.players || {});
  const activePlayers = allPlayers.filter(p => !p.knockedOut);
  if (activePlayers.length === 0) return;
  const current = room.activePlayerIndex || 0;
  const currentActive = activePlayers.findIndex(p => p.order === allPlayers[current]?.order);
  const n = activePlayers.length;
  const nextActiveIdx = direction === 'left'
    ? (currentActive + 1) % n
    : (currentActive - 1 + n) % n;
  const nextPlayer = activePlayers[nextActiveIdx];
  const nextIdx = allPlayers.findIndex(p => p.id === nextPlayer.id);
  const outgoingPlayer = allPlayers[current];

  // Commit this player's turn time before passing
  await commitTurnTime(myId, timerTurn);
  stopTimerTick();

  await update(ref(db, `rooms/${roomCode}`), {
    activePlayerIndex: nextIdx,
    // Records who was just active, so they get a one-time Undo Turn option
    // on their waiting screen. Overwritten on every pass, so only the
    // single most recent outgoing player ever has it — the moment anyone
    // else's turn ends too, this player's chance to undo is gone.
    previousPlayerId: outgoingPlayer ? outgoingPlayer.id : null,
    previousPlayerIndex: current,
    ...turnTimeUpdates(room, outgoingPlayer ? outgoingPlayer.id : null, nextPlayer.id)
  });
};

// Brings the turn back to whoever was active immediately before the
// current player — a one-time "I forgot something" correction. Only
// works for the single most recent outgoing player; once anyone else's
// turn ends too, previousPlayerId has moved on and this is no longer
// available to them. Works identically regardless of pass direction
// (CW/CCW/Both), since it restores by player ID rather than replaying
// any direction-specific math.
// Who may undo: the player who just passed, on their own phone, or the host
// when that player was a stand-in the host plays for on this phone.
function canUndoFor(room) {
  const prev = room && room.previousPlayerId;
  if (!featureUndoEnabled || !prev) return false;
  if (prev === myId) return true;
  return isHost && !!(room.players && room.players[prev] && room.players[prev].standin);
}
window.undoTurn = async function() {
  if (!db || !roomCode || !featureUndoEnabled) return;
  const snap = await get(ref(db, `rooms/${roomCode}`));
  if (!snap.exists()) return;
  const room = snap.val();
  if (!canUndoFor(room)) return;

  const allPlayers = buildOrderedPlayers(room.players || {});
  const restoredIdx = allPlayers.findIndex(p => p.id === room.previousPlayerId);
  if (restoredIdx === -1) return;

  await update(ref(db, `rooms/${roomCode}`), {
    activePlayerIndex: room.previousPlayerIndex ?? restoredIdx,
    turnClock: { id: room.previousPlayerId, at: serverNow() },
    previousPlayerId: null,
    previousPlayerIndex: null
  });
  haptic(15);
};

// ── Game notes → js/game-notes.js
// ── MY COLLECTION (board game library) ──
window.openMyCollection = async function() {
  document.getElementById('collection-library').style.display = '';
  document.getElementById('collection-detail').style.display = 'none';
  document.getElementById('collection-db-search').style.display = 'none';
  renderCollectionFilters();
  await loadCollection();
  renderCollection();
  document.getElementById('collection-overlay').classList.add('show');
};
window.showCollectionMenu = function() {
  document.getElementById('collection-library').style.display = '';
  document.getElementById('collection-detail').style.display = 'none';
  document.getElementById('collection-db-search').style.display = 'none';
  renderCollection();
};
window.closeCollection = function() {
  document.getElementById('collection-overlay').classList.remove('show');
};
window.openCollectionShelf = openCollectionShelf;
window.openLootShelf = openLootShelf;
window.closeLootShelf = closeLootShelf;
window.renderLootShelf = renderLootShelf;
window.closeCollectionShelf = closeCollectionShelf;
window.renderShelf = renderShelf;
window.pickRandomShelfGame = pickRandomShelfGame;
window.openShelfGameDetail = openShelfGameDetail;
window.clearShelfFilters = clearShelfFilters;

// ── Collection Shelf (visual Kallax-style) ──

// ── Collection Shelf (visual Kallax-style) ──

// ── GAME DATABASE SEARCH ──────────────────────
document.getElementById('collection-overlay').addEventListener('click', function(e) {
  if (e.target === this) closeCollection();
});
document.getElementById('invite-friends-overlay').addEventListener('click', function(e) {
  if (e.target === this) closeInviteFriendsOverlay();
});
document.getElementById('collection-edit-overlay').addEventListener('click', function(e) {
  if (e.target === this) closeCollectionEdit();
});

// ── Friends system, invites, friend profiles → js/friends.js

window.confirmLeaveRoom = async function() {
  if (isHost) { window.openHostLeave(); return; } // hand over first (js/host-handoff.js)
  const inGame = document.body.classList.contains('in-game');
  if (await showConfirm(inGame ? 'Leave this game? Everyone else keeps playing.' : 'Leave the Player Lobby?')) leaveRoom();
};

// Takes one player out of the room and keeps the turn right, in one step, so a
// turn pass at the same moment can't be lost. If it was their turn, it moves to
// the next player still in; otherwise it stays with whoever has it now.
// If they were the host, the role goes to handTo, or else to the next player on
// their own phone. When nobody is left on their own phone, the room is removed.
function removePlayerFromRoom(room, playerId, handTo) {
  if (!room || !room.players || !room.players[playerId]) return room;
  if (!Object.entries(room.players).some(([id, p]) => id !== playerId && p && !p.standin)) return null;
  if (room.host === playerId) {
    const ok = handTo && handTo !== playerId && room.players[handTo] && !room.players[handTo].standin;
    setHost(room, ok ? handTo : nextHostId(room, playerId));
  }
  const before = buildOrderedPlayers(room.players);
  const n = before.length;
  const gone = before.findIndex(p => p.id === playerId);
  let active = before[room.activePlayerIndex ?? 0] || null;
  if (!active || active.id === playerId) {
    const step = (room.features && room.features.passDirection) === 'ccw' ? -1 : 1;
    active = null;
    for (let i = 1; i < n && !active; i++) {
      const p = before[(((gone + step * i) % n) + n) % n];
      if (!p.knockedOut) active = p;
    }
    // The turn was moved for them, so there is no pass to undo
    room.previousPlayerId = null;
    room.previousPlayerIndex = null;
  }
  delete room.players[playerId];
  const after = before.filter(p => p.id !== playerId);
  room.activePlayerIndex = Math.max(0, active ? after.findIndex(p => p.id === active.id) : 0);
  if (room.previousPlayerId) {
    const prev = after.findIndex(p => p.id === room.previousPlayerId);
    room.previousPlayerId = prev < 0 ? null : room.previousPlayerId;
    room.previousPlayerIndex = prev < 0 ? null : prev;
  }
  return room;
}
window.leaveRoom = async function(opts) {
  if (!db || !roomCode || !myId) { showScreen('home'); return; }
  leaveHostRole();
  releaseWakeLock();
  resetOrientation();
  cleanupListeners();
  resetFirstPlayerOption();
  clearNudgeTimer();
  stopTimerTick();
  lastActivePlayerId = null;
  const leavingCode = roomCode, leavingId = myId;
  try {
    await runTransaction(ref(db, `rooms/${leavingCode}`), room => removePlayerFromRoom(room, leavingId, opts && opts.handTo));
  } catch (e) {
    console.error('[SK] leaveRoom', e);
    try { await remove(ref(db, `rooms/${leavingCode}/players/${leavingId}`)); } catch {}
  }
  roomCode = null; myId = null; isHost = false;
  clearSession();
  showScreen('home');
};

// v637: the host can change a guest's name, color and avatar. This phone keeps its own copy (used after a
// reload, and when it becomes the host), so that follows the room. The account's profile is not touched.
let followed = ''; // the player followed so far: joining again under an old name is not a change by the host
function followMe(me) {
  const key = roomCode + '/' + myId, first = followed !== key;
  followed = key;
  if (isHost || !me.name) return;
  const color = me.color || '', avatar = me.avatar && me.avatar !== '👤' ? me.avatar : '';
  const same = me.name === myName && color === (myColor || '') && (!avatar || avatar === roomAvatarSelection);
  if (same) return;
  const renamed = me.name !== myName;
  myName = me.name; myColor = color;
  if (avatar) set_roomAvatarSelection(avatar);
  saveSession();
  if (!first) window.showToast(renamed ? 'The host changed your name to ' + me.name : 'The host changed how you look');
}
// v636: the host removed this phone's player. Until then that phone stayed in the room without a player.
function removedFrom(room) {
  const me = room.players && room.players[myId];
  if (me) followMe(me);
  if (isHost || !roomCode || !myId || room.host === myId || me) return false;
  leaveHostRole();
  releaseWakeLock();
  resetOrientation();
  cleanupListeners();
  roomCode = null; myId = null; // first: resetFirstPlayerOption would also clear the room's own choice
  resetFirstPlayerOption();
  clearNudgeTimer();
  stopTimerTick();
  lastActivePlayerId = null;
  clearSession();
  try { leaveDuel(); renderPick({}); } catch (e) { console.error('[SK] removed', e); }
  document.querySelectorAll('body > [id$="-overlay"].show').forEach(el => el.classList.remove('show'));
  hideAllAwardOverlays();
  showScreen('home');
  window.showAlert('You can join again with the room code.', { title: 'The host removed you from the room', icon: 'leave' });
  return true;
}
// v636: whoever was going first has left or was removed: the host chooses again
function firstPlayerGone() {
  const id = firstPlayerOption === 'spot1' ? tapFirstId : firstPlayerOption === 'duel' ? duelWinnerId : null;
  return isHost && !!roomCode && !!id && !localPlayers.some(p => p.id === id);
}
function dropFirstPlayer() {
  if (firstPlayerOption === 'duel') remove(ref(db, `rooms/${roomCode}/duel`)).catch(() => {});
  resetFirstPlayerOption();
  renderLobbyList(localPlayers);
}

window.runTeamMaker = function() {
  const names = getPickerNames();
  const resultsEl = document.getElementById('picker-results');
  if (names.length === 0) {
    resultsEl.innerHTML = '<p class="status error">Enter at least one name first.</p>';
    return;
  }
  let teamCount = parseInt(document.getElementById('picker-team-count').value) || 2;
  teamCount = Math.max(2, Math.min(teamCount, names.length));

  const shuffled = shuffleArray(names);
  const teams = Array.from({length: teamCount}, () => []);
  shuffled.forEach((name, i) => teams[i % teamCount].push(name));

  resultsEl.innerHTML = '';
  teams.forEach((team, i) => {
    const color = TEAM_COLORS[i % TEAM_COLORS.length];
    const group = document.createElement('div');
    group.className = 'picker-team-group';
    group.style.borderColor = color;
    const title = document.createElement('div');
    title.className = 'picker-team-title';
    title.style.color = color;
    title.textContent = `Team ${i + 1} (${team.length})`;
    const chipRow = document.createElement('div');
    chipRow.className = 'picker-chip-row';
    team.forEach(name => {
      const chip = document.createElement('span');
      chip.className = 'picker-name-chip picked';
      chip.style.background = color;
      chip.style.borderColor = color;
      chip.textContent = name;
      chipRow.appendChild(chip);
    });
    group.appendChild(title);
    group.appendChild(chipRow);
    resultsEl.appendChild(group);
  });
  broadcastSharedReveal('', 'Team draw', { teams: teams.map(t => t.slice()) });
};


window.goHome = function(force) {
  // Other players are in the room: ask who takes over instead of closing it on them
  if (force !== true && roomCode && isHost && othersWithPhones()) { window.openHostLeave(); return; }
  // If friend was on Step 1 via invite and bails to home, mark invite as Left for host
  if (pendingInviteCode && currentUser) {
    const code = pendingInviteCode;
    try { update(ref(db, `rooms/${code}/invites/${currentUser.uid}`), { status: 'left' }); } catch {}
  }
  pendingInviteCode = null;
  // If there's an active room, close it and clear the session
  if (roomCode) {
    leaveHostRole();
    cleanupListeners();
    if (isHost && db) {
      remove(ref(db, `rooms/${roomCode}`)).catch(() => {});
    }
    roomCode = null; myId = null; isHost = false;
    clearSession();
  }
  editingRoom = false;
  startingNewGame = false;
  // Reset QR (inline lobby card)
  const qrBox = document.getElementById('qr-code-lobby');
  if (qrBox) qrBox.innerHTML = '';
  // Clear any inputs and errors when going back
  document.getElementById('host-name').value = '';
  document.getElementById('join-name').value = '';
  document.getElementById('join-code').value = '';
  document.getElementById('create-status').textContent = '';
  document.getElementById('join-status').textContent = '';
  // Reset all room settings selections
  myColor = '';
  set_roomAvatarSelection('');
  resetCreateWizardState();
  createStep = 1;
  joinStep = 1;
  // Reset color picker button
  const colorLabel = document.getElementById('host-color-label');
  if (colorLabel) { colorLabel.textContent = 'Choose\nColor'; colorLabel.style.color = ''; }
  const joinColorLabel = document.getElementById('join-color-label');
  if (joinColorLabel) { joinColorLabel.textContent = 'Choose\nColor'; joinColorLabel.style.color = ''; }
  const colorBtn = document.getElementById('host-color-btn');
  if (colorBtn) { colorBtn.style.background = ''; colorBtn.style.borderColor = ''; colorBtn.classList.remove('light-fill'); }
  const joinColorBtn = document.getElementById('join-color-btn');
  if (joinColorBtn) { joinColorBtn.style.background = ''; joinColorBtn.style.borderColor = ''; joinColorBtn.classList.remove('light-fill'); }
  // Reset avatar button
  const hostAvLabel = document.getElementById('host-avatar-label');
  setAvatarLabel(hostAvLabel, '');
  const joinAvLabel = document.getElementById('join-avatar-label');
  setAvatarLabel(joinAvLabel, '');
  // Reset required notes
  hideStepOneNotes();
  // Reset wizard steps
  renderCreateStep();
  renderJoinStep();
  showScreen('home');
};


window.returnToLobby = function() {
  editingRoom = false;
  showScreen('lobby');
  listenLobby();
  renderEditRoomButtons();
};
window.goBackToCreate = async function() {
  if (!roomCode) return;
  // Navigate back to create wizard in edit mode — room stays alive
  cleanupListeners();
  resetFirstPlayerOption();
  editingRoom = true;
  const nameEl = document.getElementById('host-name');
  if (nameEl && myName) nameEl.value = myName;
  // Color button
  if (myColor) {
    const colorBtn = document.getElementById('host-color-btn');
    const colorLabel = document.getElementById('host-color-label');
    if (colorBtn) { colorBtn.style.background = myColor; colorBtn.style.borderColor = myColor; colorBtn.classList.toggle('light-fill', isLightColor(myColor)); }
    const colorName = PLAYER_COLORS.find(c => c.hex === myColor)?.name || myColor;
    if (colorLabel) { colorLabel.textContent = colorName; colorLabel.style.color = isLightColor(myColor) ? '#000' : '#fff'; }
  }
  // Avatar button
  const savedAv = roomAvatarSelection || getSavedAvatar();
  if (savedAv) {
    const avLabel = document.getElementById('host-avatar-label');
    setAvatarLabel(avLabel, savedAv);
  }
  // Turn mode
  if (turnMode) {
    if (turnMode === 'classic' && passDirection) {
      const dirEl = document.getElementById('tm-inline-' + passDirection);
      if (dirEl) dirEl.classList.add('selected');
    }
    const selTxt = document.getElementById('tm-summary');
    const dirLabels = { cw: '↻ Left', both: '↔ Left & Right', ccw: '↺ Right' };
    if (selTxt) {
      if (turnMode === 'classic') {
        selTxt.innerHTML = 'Turn Direction — <span>' + (dirLabels[passDirection] || passDirection) + '</span>';
      } else {
        selTxt.innerHTML = '⚡ Speed Round — <span>' + (speedMode === 'firstToTap' ? '1st To Tap' : 'Down The Line') + '</span> · ' + speedRoundsTotal + ' rounds';
      }
    }
    document.getElementById('tm-required-note').style.display = 'none';
  }
  // Sync feature toggle checkboxes with the JS variables
  const toggleMap = {
    'feature-nudge-toggle': featureNudgeEnabled,
    'feature-awards-toggle': featureAwardsEnabled,
    'feature-vp-toggle': featureVPEnabled,
    'feature-rounds-toggle': featureRoundsEnabled,
    'feature-timers-toggle': featureTimersEnabled
  };
  Object.entries(toggleMap).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) el.checked = val;
  });
  // Sync VP mode row visibility and radio selection
  const vpModeRow = document.getElementById('vp-mode-row');
  if (vpModeRow) {
    vpModeRow.style.display = featureVPEnabled ? 'flex' : 'none';
    const vpRadio = document.querySelector('input[name="vp-mode"][value="' + (vpHighestWins ? 'highest' : 'lowest') + '"]');
    if (vpRadio) vpRadio.checked = true;
  }
  // Sync edit buttons visibility
  const nudgeEditBtn = document.getElementById('nudge-edit-btn');
  if (nudgeEditBtn) nudgeEditBtn.classList.toggle('visible', featureNudgeEnabled);
  const timersEditBtn = document.getElementById('timers-edit-btn');
  if (timersEditBtn) timersEditBtn.classList.toggle('visible', featureTimersEnabled);
  const roundsEditBtn = document.getElementById('rounds-edit-btn');
  if (roundsEditBtn) roundsEditBtn.classList.toggle('visible', featureRoundsEnabled);
  document.getElementById('nudge-delay').value = nudgeDelaySeconds;
  document.getElementById('rounds-total').value = roundsTotal || 3;
  updateFeaturesSummary();
  createStep = 3;
  renderCreateStep();
  renderEditRoomButtons();
  showScreen('create');
};


window.onCreateFinalBtn = function() {
  if (startingNewGame) { startNewGame(); } else if (editingRoom) { returnToLobby(); } else { createRoom(); }
};


window.saveRoomChanges = async function() {
  if (!db || !roomCode) return;
  const name = document.getElementById('host-name').value.trim();
  if (!name) { status('create-status', 'Enter your name.', 'error'); return; }
  if (!turnMode || (turnMode === 'classic' && !passDirection)) {
    document.getElementById('tm-required-note').style.display = 'block';
    status('create-status', 'Choose a turn mode to continue.', 'error');
    return;
  }
  document.getElementById('tm-required-note').style.display = 'none';
  myName = name;
  const av = roomAvatarSelection || '👤';
  const updates = {};
  updates[`rooms/${roomCode}/players/${myId}/name`] = name;
  updates[`rooms/${roomCode}/players/${myId}/color`] = myColor;
  updates[`rooms/${roomCode}/players/${myId}/avatar`] = av;
  updates[`rooms/${roomCode}/features/passDirection`] = passDirection;
  updates[`rooms/${roomCode}/features/turnMode`] = turnMode;
  updates[`rooms/${roomCode}/features/speedMode`] = turnMode === 'speedRound' ? speedMode : '';
  updates[`rooms/${roomCode}/features/speedRoundsTotal`] = turnMode === 'speedRound' ? speedRoundsTotal : 0;
  updates[`rooms/${roomCode}/features/nudge`] = featureNudgeEnabled;
  updates[`rooms/${roomCode}/features/nudgeDelay`] = featureNudgeEnabled ? (parseInt(document.getElementById('nudge-delay').value) || 30) : 0;
  updates[`rooms/${roomCode}/features/nudgeMode`] = featureNudgeEnabled ? (document.querySelector('input[name="nudge-mode"]:checked')?.value || 'multi') : 'multi';
  updates[`rooms/${roomCode}/features/awards`] = featureAwardsEnabled;
  updates[`rooms/${roomCode}/features/victoryPoints`] = featureVPEnabled;
  updates[`rooms/${roomCode}/features/vpHighestWins`] = vpHighestWins;

  updates[`rooms/${roomCode}/features/timers`] = featureTimersEnabled;
  updates[`rooms/${roomCode}/features/timerTurnOn`] = featureTimersEnabled && document.getElementById('timer-turn-on').checked;
  updates[`rooms/${roomCode}/features/timerTurnVisible`] = document.getElementById('timer-turn-visible').checked;
  updates[`rooms/${roomCode}/features/timerRoundOn`] = featureTimersEnabled && document.getElementById('timer-round-on').checked;
  updates[`rooms/${roomCode}/features/timerRoundVisible`] = document.getElementById('timer-round-visible').checked;
  updates[`rooms/${roomCode}/features/timerGameOn`] = featureTimersEnabled && document.getElementById('timer-game-on').checked;
  updates[`rooms/${roomCode}/features/timerGameVisible`] = document.getElementById('timer-game-visible').checked;
  updates[`rooms/${roomCode}/features/timerCountdownOn`] = featureTimersEnabled && document.getElementById('timer-countdown-on').checked;
  updates[`rooms/${roomCode}/features/timerCountdownVisible`] = document.getElementById('timer-countdown-visible').checked;
  updates[`rooms/${roomCode}/features/timerCountdownSecs`] = (parseInt(document.getElementById('timer-countdown-min').value)||0)*60 + (parseInt(document.getElementById('timer-countdown-sec').value)||30);
  updates[`rooms/${roomCode}/features/rounds`] = featureRoundsEnabled;
  updates[`rooms/${roomCode}/features/roundsTotal`] = featureRoundsEnabled ? (parseInt(document.getElementById('rounds-total').value) || 3) : 0;
  updates[`rooms/${roomCode}/features/undo`] = featureUndoEnabled;
  updates[`rooms/${roomCode}/features/playerSkip`] = featurePlayerSkipEnabled;
  await update(ref(db), updates);
  haptic(20);
  editingRoom = false;
  document.getElementById('display-code').textContent = roomCode;
  showScreen('lobby');
  generateLobbyQR();
  listenLobby();
};



function renderEditRoomButtons() {
  const finalBtn = document.getElementById('create-final-btn');
  if (finalBtn) {
    if (startingNewGame) { finalBtn.innerHTML = 'Start Game <span class="play-tri">▶</span>'; }
    else if (editingRoom) { finalBtn.innerHTML = 'Back to Lobby <span class="play-tri">▶</span>'; }
    else { finalBtn.textContent = 'Create Room'; }
  }
}
window.closeRoom = async function() {
  window.gameLandscape = false;
  document.body.classList.remove('game-landscape');
  try { screen.orientation.lock('portrait-primary').catch(()=>{}); } catch(e) {}
  if (!db || !roomCode) return;
  leaveHostRole();
  releaseWakeLock();
  resetOrientation();
  cleanupListeners();
  resetFirstPlayerOption();
  clearNudgeTimer();
  lastActivePlayerId = null;
  await remove(ref(db, `rooms/${roomCode}`));
  roomCode = null; myId = null; isHost = false;
  clearSession();
  showScreen('home');
};

// ── Lobby list + wheel rendering → js/lobby-render.js
// ── Custom side scrollbars → js/scrollbars.js
// ── Victory points entry, dials, calculator, VP ceremony → js/victory-points.js
// ── Drag to reorder → js/drag-reorder.js
// ── GLOBAL ERROR HANDLER ─────────────────────────
export function showErrorToast(msg) {
  const t = document.getElementById('error-toast');
  if (!t) return;
  t.textContent = msg || 'Something went wrong. Try refreshing.';
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 5000);
}
window.showErrorToast = showErrorToast;

window.onerror = function(msg, src, line, col, err) {
  console.error('[SideKick Error]', msg, src, line, col, err);
  return false;
};
window.addEventListener('unhandledrejection', function(e) {
  console.error('[SideKick Unhandled]', e.reason);
  // Red banner suppressed for background Firebase sync (e.g., voicePresets) — those are retried silently
});

// ── Reusable dialog system → js/dialog.js
// ── PAUSE ALL INTERVALS + DISCONNECT FIREBASE WHEN TAB IS HIDDEN ──────────────
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // Tab hidden — disconnect Firebase and clear all intervals
    if (db) try { goOffline(db); } catch {}
    if (_timeOffsetInterval)    { clearInterval(_timeOffsetInterval);    _timeOffsetInterval = null; }
    if (_passwordSyncInterval)  { clearInterval(_passwordSyncInterval);  _passwordSyncInterval = null; }
    if (_friendReqUnsub)     { _friendReqUnsub();     set__friendReqUnsub(null); }
    if (_roomInviteUnsub)    { _roomInviteUnsub();    set__roomInviteUnsub(null); }
    if (window._swUpdateInterval) { clearInterval(window._swUpdateInterval); window._swUpdateInterval = null; }
  } else {
    // Tab visible again — reconnect Firebase and restart intervals
    if (db) try { goOnline(db); } catch {}
    if (db) {
      function refreshTimeOffset() {
        get(ref(db, '.info/serverTimeOffset')).then(snap => {
          serverTimeOffset = snap.val() || 0;
        }).catch(() => {});
      }
      refreshTimeOffset();
      _timeOffsetInterval = setInterval(refreshTimeOffset, 60000);
    }
    if (!_passwordSyncInterval) { syncPassword(); _passwordSyncInterval = setInterval(syncPassword, 300000); }
    if (currentUser && !_friendReqUnsub) startFriendRequestListener();
    if (currentUser && !_roomInviteUnsub) startRoomInviteListener();
  }
});
// ── Expose globals for extracted modules (tours.js) ──
window.haptic = haptic;
window.showScreen = showScreen;
Object.defineProperty(window, 'isCreator', { get: () => isCreator, configurable: true });
window.nudgeMode = nudgeMode;
window.generateLobbyQR = generateLobbyQR;
window.listenLobby = listenLobby;
window.showAlert = showAlert || (m => alert(m));
window.showConfirm = showConfirm || (m => confirm(m));
window.t = t;
window.esc = esc;
window.uid = uid;
window.saveSession = saveSession;
window.HIDDEN_FEATURES = HIDDEN_FEATURES;
window.requireHostAccount = requireHostAccount;
window.claimRoomCode = claimRoomCode;
window.openSidekickInfo = openSidekickInfo;
window.getVoicePresets = getVoicePresets;
window.loadVoicePresetsFromFirebase = loadVoicePresetsFromFirebase;
window.saveVoicePreset = saveVoicePreset;
window.deleteVoicePreset = deleteVoicePreset;
window.PLAYER_COLORS = PLAYER_COLORS;
window.isLightColor = isLightColor;
window.getSavedColor = getSavedColor;
window.getSavedName = getSavedName;
window.setAvatarLabel = setAvatarLabel;
window.escapeHtml = escapeHtml;
window.normalizePhrase = normalizePhrase;
window.isImageAvatar = isImageAvatar;
// deleteVoicePresetConfirm is exposed by tours.js
// Mutable state via getters
const _tourStateGetters = {
  roomCode: () => roomCode, myId: () => myId, isHost: () => isHost,
  localPlayers: () => localPlayers, currentUser: () => currentUser,
  passDirection: () => passDirection, featureVPEnabled: () => featureVPEnabled,
  currentRound: () => currentRound, roundsTotal: () => roundsTotal,
  featureAwardsEnabled: () => featureAwardsEnabled, featureUndoEnabled: () => featureUndoEnabled,
  featurePlayerSkipEnabled: () => featurePlayerSkipEnabled, featureNudgeEnabled: () => featureNudgeEnabled,
  featureTimersEnabled: () => featureTimersEnabled, turnMode: () => turnMode,
  speedMode: () => speedMode, db: () => db, ref: () => ref, set: () => set,
  update: () => update, get: () => get, activePlayerId: () => activePlayerId,
  myName: () => myName, myColor: () => myColor,
};
for (const [_name, _getter] of Object.entries(_tourStateGetters)) {
  try {
    Object.defineProperty(window, _name, { get: _getter, set: (v) => { try { eval(_name + ' = v'); } catch(e) {} }, configurable: true });
  } catch(e) {}
}
// Load tours module now that globals are exposed
(async () => {
  try {
    const tours = await import('./tours.js?v=383');
    if (tours.tourPickVoice) window.configureToursSound = () => {
      configureSoundServices({ haptic, getLanguage: () => window.lang || 'en', pickVoice: tours.tourPickVoice });
    };
    window.configureToursSound();
    console.log('[SK] tours.js loaded');
  } catch(e) {
    console.error('[SK] tours.js load failed:', e);
  }
})();

// ── Setters so feature modules can update core state ──
export function set_myId(v) { return (myId = v); }
export function set_roomCode(v) { return (roomCode = v); }
export function set_isHost(v) { return (isHost = v); }
export function set_unsubscribers(v) { return (unsubscribers = v); }
export function set_localPlayers(v) { return (localPlayers = v); }
export function set_myName(v) { return (myName = v); }
export function set_isCreator(v) { return (isCreator = v); }
export function set_featureNudgeEnabled(v) { return (featureNudgeEnabled = v); }
export function set_featureAwardsEnabled(v) { return (featureAwardsEnabled = v); }
export function set_featureVPEnabled(v) { return (featureVPEnabled = v); }
export function set_vpHighestWins(v) { return (vpHighestWins = v); }
export function set_featureRoundsEnabled(v) { return (featureRoundsEnabled = v); }
export function set_featureUndoEnabled(v) { return (featureUndoEnabled = v); }
export function set_roundsTotal(v) { return (roundsTotal = v); }
export function set_currentRound(v) { return (currentRound = v); }
export function set_passDirection(v) { return (passDirection = v); }
export function set_ceremonyAborted(v) { return (ceremonyAborted = v); }
export function set_featureTimersEnabled(v) { return (featureTimersEnabled = v); }
export function set_featurePlayerSkipEnabled(v) { return (featurePlayerSkipEnabled = v); }
export function set_nudgeDelaySeconds(v) { return (nudgeDelaySeconds = v); }
export function set_nudgeMode(v) { return (nudgeMode = v); }
export function set_suppressNextTurnSound(v) { return (suppressNextTurnSound = v); }
export function set_nudgeCountdownTimer(v) { return (nudgeCountdownTimer = v); }
export function set_nudgeUnlocked(v) { return (nudgeUnlocked = v); }
export function set_nudgeUsedThisTurn(v) { return (nudgeUsedThisTurn = v); }
export function set_activeNudgeCount(v) { return (activeNudgeCount = v); }
export function set_nudgeSentToActive(v) { return (nudgeSentToActive = v); }
export function set_nudgeCapTargetId(v) { return (nudgeCapTargetId = v); }
export function set_uiMode(v) { return (uiMode = v); }
export function set_currentUser(v) { return (currentUser = v); }
export function set_joinStep(v) { return (joinStep = v); }
export function set_myColor(v) { return (myColor = v); }
export function set_firstPlayerOption(v) { return (firstPlayerOption = v); }
export function set_tapFirstId(v) { return (tapFirstId = v); }
export function set_tapArmed(v) { return (tapArmed = v); }
export function set_roomTapFirstId(v) { return (roomTapFirstId = v); }
export function set_lastActivePlayerId(v) { return (lastActivePlayerId = v); }
