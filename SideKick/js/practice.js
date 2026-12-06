// practice.js — Practice Solo mode
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { onValue, ref, remove, set } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { getSavedAvatar, getSavedColor, getSavedName } from './account.js';
import { roomAvatarSelection } from './avatars-profile.js';
import { PLAYER_COLORS } from './colors-settings.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { cleanupListeners } from './scrollbars.js';
import { claimRoomCode, clearSession, currentUser, db, esc, featureUndoEnabled, isHost, listenGameState, localPlayers, myColor, myId, myName, requireDb, roomCode, set_featureUndoEnabled, set_isHost, set_localPlayers, set_myColor, set_myId, set_myName, set_roomCode, showScreen, uid } from './main.js';

// ── PRACTICE MODE (solo guided room, deleted afterwards) ──
// A real room with you + one hosted Rival, driven by the normal game logic.
// Coach steps are manual Next/Back on purpose — no event wiring to rot.
let practiceStep = 0;
let practiceUnsub = null;
let _practiceRoom = null;
let _practiceSawTools = false;
let _origOpenToolsOverlay = null;
let _practiceToolsWrapped = false;
let _prevUndoEnabled = null;
const PRACTICE_STEPS = 5;
window.startPracticeGame = async function() {
  if (!requireDb()) return;
  try { if (typeof tutorialStep !== 'undefined' && tutorialStep > 0) await endTutorial(); } catch {}
  const you = getSavedName() || 'You';
  set_myName(you);
  set_myColor(getSavedColor() || '');
  const avatar = (typeof roomAvatarSelection !== 'undefined' && roomAvatarSelection) || getSavedAvatar() || '👤';
  set_isHost(true);
  set_myId(uid());
  const rivalId = uid();
  let rivalColor = '';
  try {
    const alt = PLAYER_COLORS.find(c => c && c.hex !== myColor);
    if (alt) rivalColor = alt.hex;
  } catch {}
  const claimed = await claimRoomCode();
  set_roomCode(claimed.code);
  const now = Date.now();
  try {
    await set(claimed.roomRef, {
      host: myId,
      hostAuthUid: currentUser ? currentUser.uid : null,
      status: 'playing',
      activePlayerIndex: 0,
      previousPlayerId: null,
      previousPlayerIndex: null,
      lastActivity: now,
      currentRound: 0,
      features: {
        passDirection: 'both', nudge: false, awards: false, victoryPoints: false,
        dndTurnComponents: false, timers: false,
        rounds: false, turnMode: 'classic', undo: true, playerSkip: false
      },
      players: {
        [myId]: { name: you, order: 0, joinedAt: now, knockedOut: false, color: myColor || null, avatar, authUid: currentUser ? currentUser.uid : null },
        [rivalId]: { name: 'Rival', order: 1, joinedAt: now, knockedOut: false, color: rivalColor || null, avatar: '🤖', authUid: null, standin: true }
      }
    });
  } catch (e) {
    showAlert('Could not start practice. Check your connection and try again.');
    return;
  }
  set_localPlayers([
    { id: myId, name: you, order: 0, color: myColor || null, avatar },
    { id: rivalId, name: 'Rival', order: 1, color: rivalColor || null, avatar: '🤖', standin: true }
  ]);
  _prevUndoEnabled = featureUndoEnabled;
  set_featureUndoEnabled(true);
  _practiceSawTools = false;
  _practiceRoom = null;
  if (!_practiceToolsWrapped) {
    _practiceToolsWrapped = true;
    _origOpenToolsOverlay = window.openToolsOverlay;
    window.openToolsOverlay = function(...args) {
      _practiceSawTools = true;
      updatePracticeNext();
      return _origOpenToolsOverlay.apply(this, args);
    };
  }
  try { cleanupListeners(); } catch {}
  try { listenGameState(); } catch {}
  try {
    if (practiceUnsub) { try { practiceUnsub(); } catch {} }
    practiceUnsub = onValue(ref(db, `rooms/${roomCode}`), (snap) => {
      if (!snap.exists()) return;
      _practiceRoom = snap.val();
      updatePracticeNext();
    });
  } catch {}
  practiceStep = 1;
  renderPracticeStep();
  document.getElementById('practice-coach').style.display = 'block';
  haptic(15);
};
function renderPracticeStep() {
  const you = esc(myName || 'You');
  const texts = [
    'Welcome to your practice table. You play <b>BOTH</b> seats, starting as <b>' + you + '</b>. Nothing here affects real games. Press Start when ready.',
    'This screen is <b>' + you + '</b>’s turn. Tap the big <b>PASS TURN</b> button to send play to Rival.',
    'Changed your mind? The <b>Undo</b> circle in the bottom row takes the turn back. Tap it.',
    'Now pass as <b>Rival</b>, then open the <b>Host menu</b> and peek inside <b>Tools</b>.',
    'That’s the whole loop: pass, undo, tools. Finish to delete this practice room.'
  ];
  const idx = Math.min(Math.max(practiceStep, 1), PRACTICE_STEPS) - 1;
  document.getElementById('practice-text').innerHTML = texts[idx];
  document.getElementById('practice-step-num').textContent = (idx + 1) + '/' + PRACTICE_STEPS;
  document.getElementById('practice-back-btn').style.visibility = idx === 0 ? 'hidden' : 'visible';
  const nextBtn = document.getElementById('practice-next-btn');
  // Gated steps advance themselves when the task is done — Next only
  // exists to Start (step 1) and Finish (step 5).
  nextBtn.style.display = (idx === 0 || idx === PRACTICE_STEPS - 1) ? '' : 'none';
  nextBtn.textContent = idx === PRACTICE_STEPS - 1 ? 'Finish ✓' : 'Start ▶';
  updatePracticeNext();
}
// Each gated step only unlocks Next once the room proves the task was done
function practiceActiveId(room) {
  try {
    const ps = buildOrderedPlayers((room && room.players) || {});
    const p = ps[(room && room.activePlayerIndex) || 0];
    return p ? p.id : null;
  } catch { return null; }
}
function practiceStepDone(step, room) {
  if (step === 1 || step >= PRACTICE_STEPS) return true;
  if (!room || !myId) return false;
  const activeId = practiceActiveId(room);
  if (step === 2) return !!activeId && activeId !== myId;
  if (step === 3) return !!activeId && activeId === myId;
  if (step === 4) return !!activeId && activeId !== myId && !!_practiceSawTools;
  return true;
}
function updatePracticeNext() {
  // Gated steps (2-4) advance themselves the moment the room proves the
  // task was done. Each landing step's gate is false in that same state,
  // so this can never cascade more than one step per snapshot.
  if (practiceStep >= 2 && practiceStep <= PRACTICE_STEPS - 1) {
    if (practiceStepDone(practiceStep, _practiceRoom)) {
      practiceStep++;
      renderPracticeStep();
      haptic(10);
    }
  }
}
window.renderPracticeStep = renderPracticeStep;
window.practiceNext = function() {
  if (practiceStep === 1) { practiceStep = 2; renderPracticeStep(); haptic(5); return; }
  if (practiceStep >= PRACTICE_STEPS) { endPractice(); return; }
};
window.practiceBack = function() {
  if (practiceStep > 1) practiceStep--;
  renderPracticeStep();
  haptic(5);
};
window.endPractice = async function() {
  tourStopVoice();
  const coach = document.getElementById('practice-coach');
  if (coach) coach.style.display = 'none';
  if (_prevUndoEnabled !== null) { set_featureUndoEnabled(_prevUndoEnabled); _prevUndoEnabled = null; }
  if (practiceUnsub) { try { practiceUnsub(); } catch {} practiceUnsub = null; }
  _practiceRoom = null;
  if (_practiceToolsWrapped) {
    _practiceToolsWrapped = false;
    if (_origOpenToolsOverlay) window.openToolsOverlay = _origOpenToolsOverlay;
    _origOpenToolsOverlay = null;
  }
  const code = roomCode;
  try { cleanupListeners(); } catch {}
  set_roomCode(null); set_myId(null); set_isHost(false);
  try { clearSession(); } catch {}
  if (db && code) { try { await remove(ref(db, `rooms/${code}`)); } catch {} }
  practiceStep = 0;
  showScreen('home');
};
// ── TOURS (extracted to js/tours.js) ──
// Globals are exposed on window before loading.
