// nudge.js — Nudge logic
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { playNudgeSound, soundMode } from './sound.js?v=346';
import { get, ref, runTransaction, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { drawNudge } from './turn-tracker.js';
import { haptic } from './haptics.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { NUDGE_CAP, activeNudgeCount, db, featureNudgeEnabled, isHost, localPlayers, myId, nudgeCapTargetId, nudgeCountdownTimer, nudgeMode, nudgeSentToActive, nudgeUnlocked, nudgeUsedThisTurn, roomCode, set_activeNudgeCount, set_nudgeCapTargetId, set_nudgeCountdownTimer, set_nudgeSentToActive, set_nudgeUnlocked, set_nudgeUsedThisTurn } from './main.js';

// ── NUDGE LOGIC ────────────────────────────────
export function startNudgeCountdown(seconds) {
  clearNudgeTimer();
  set_nudgeUnlocked(false);
  set_nudgeUsedThisTurn(false);
  const btn = document.getElementById('nudge-btn');
  const lockedLabel = document.getElementById('nudge-locked-label');
  const countdownEl = document.getElementById('nudge-countdown');
  if (btn) { btn.style.opacity = '0.35'; btn.disabled = false; }
  let remaining = seconds;
  if (countdownEl) countdownEl.textContent = remaining;
  if (lockedLabel) lockedLabel.style.display = 'block';
  drawNudge();
  set_nudgeCountdownTimer(setInterval(() => {
    remaining--;
    if (countdownEl) countdownEl.textContent = remaining;
    if (remaining <= 0) {
      clearNudgeTimer();
      set_nudgeUnlocked(true);
      if (btn) btn.style.opacity = '1';
      if (lockedLabel) lockedLabel.style.display = 'none';
    }
    drawNudge();
  }, 1000));
}

export function clearNudgeTimer() {
  if (nudgeCountdownTimer) { clearInterval(nudgeCountdownTimer); set_nudgeCountdownTimer(null); }
}

window.sendNudge = async function() {
  if (!nudgeUnlocked || !featureNudgeEnabled) return;
  if (!db || !roomCode) return;
  if (nudgeMode === 'single' && nudgeUsedThisTurn) return;

  // Read who is currently active directly from Firebase to avoid stale localPlayers
  const snap = await get(ref(db, `rooms/${roomCode}`));
  if (!snap.exists()) return;
  const room = snap.val();
  const activeIdx = room.activePlayerIndex ?? 0;
  const players = buildOrderedPlayers(room.players || {});
  const player = players[activeIdx];
  if (!player) return;

  // Reset cap tracking if active player changed
  if (nudgeCapTargetId !== player.id) {
    set_nudgeSentToActive({});
    set_nudgeCapTargetId(player.id);
  }

  // Check per-sender cap (50 nudges per active player per turn)
  const sent = nudgeSentToActive[myId] || 0;
  if (sent >= NUDGE_CAP) {
    const limitMsg = document.getElementById('nudge-limit-msg');
    if (limitMsg) { limitMsg.style.display = ''; }
    return;
  }

  set_nudgeUsedThisTurn(true);
  if (nudgeMode === 'single') {
    const btn = document.getElementById('nudge-btn');
    if (btn) { btn.style.opacity = '0.35'; btn.disabled = true; }
  }

  // Track locally
  nudgeSentToActive[myId] = sent + 1;

  // Use separate keys per-turn keyed to the player ID to avoid cross-turn bleed
  const nudgeRef = ref(db, `rooms/${roomCode}/nudges/${player.id}`);
  const totalRef = ref(db, `rooms/${roomCode}/nudgeTotals/${player.id}`);

  // Atomic increment for turn nudges
  await runTransaction(nudgeRef, current => (current || 0) + 1);
  // Atomic increment for total nudges received (lifetime)
  await runTransaction(totalRef, current => (current || 0) + 1);
  // Track nudges sent by this player
  const sentRef = ref(db, `rooms/${roomCode}/nudgeSentTotals/${myId}`);
  await runTransaction(sentRef, current => (current || 0) + 1);
  haptic(10);
};

export function syncNudgeToActiveScreen(room) {
  const floatContainer = document.getElementById('nudge-float-container');
  if (!floatContainer) return;

  // Always use the player whose turn it actually is right now
  const activeIdx = room.activePlayerIndex ?? 0;
  const player = localPlayers[activeIdx];
  if (!player || (player.id !== myId && !(isHost && player.standin))) return; // Only run on the active player's device (or host's, for stand-ins)

  const newCount = (room.nudges && room.nudges[player.id]) ? room.nudges[player.id] : 0;
  if (newCount > activeNudgeCount) {
    const diff = newCount - activeNudgeCount;
    set_activeNudgeCount(newCount);
    if (soundMode !== 'mute') playNudgeSound();
    for (let i = 0; i < Math.min(diff, 6); i++) {
      setTimeout(() => spawnNudgeFloat(floatContainer), i * 100);
    }
    // Squish animation
    const screen = document.getElementById('screen-active');
    if (screen) {
      screen.classList.remove('nudge-squish');
      void screen.offsetWidth;
      screen.classList.add('nudge-squish');
    }
  }
}

function spawnNudgeFloat(container, color) {
  const el = document.createElement('div');
  el.className = 'nudge-float';
  el.textContent = '👉';
  el.style.left = (10 + Math.random() * 80) + '%';
  container.appendChild(el);
  setTimeout(() => el.remove(), 1700);
}

export function resetNudgesForNewTurn() {
  // Reset local count immediately so syncNudgeToActiveScreen doesn't fire stale diffs
  set_activeNudgeCount(0);
  set_nudgeSentToActive({});
  set_nudgeCapTargetId(null);
  const limitMsg = document.getElementById('nudge-limit-msg');
  if (limitMsg) limitMsg.style.display = 'none';
  const floatContainer = document.getElementById('nudge-float-container');
  if (floatContainer) floatContainer.innerHTML = '';
  // Host clears the entire nudges map so no stale counts bleed into the new turn
  if (isHost && db && roomCode) {
    update(ref(db, `rooms/${roomCode}`), { nudges: null });
  }
}
