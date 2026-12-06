// speed-round.js — Speed Round (buzzer) engine
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { get, onValue, ref, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { db, esc, isHost, localPlayers, myId, roomCode, serverNow, showScreen, speedMode, speedRoundsTotal } from './main.js';

// SPEED ROUND GAME ENGINE
// ══════════════════════════════════════════════

// Start listening to the buzz node in Firebase for this room
export function startBuzzListener() {
  if (buzzListener) return; // already listening
  const buzzRef = ref(db, `rooms/${roomCode}/buzz`);
  buzzListener = onValue(buzzRef, snap => {
    if (!snap.exists()) return;
    renderBuzzScreen(snap.val());
  });
}

export function stopBuzzListener() {
  if (buzzListener) { buzzListener(); buzzListener = null; }
}

// Render the buzz screen from Firebase state
export function renderBuzzScreen(buzz) {
  if (!buzz) return;
  buzzPhase       = buzz.phase       || 'waiting';
  buzzCurrentRound= buzz.currentRound|| 1;
  buzzScores      = buzz.scores      || {};
  buzzTapOrder    = buzz.tapOrder    || {};
  buzzWinner      = buzz.winner      || null;
  buzzDtlIndex    = buzz.dtlIndex    || 0;
  buzzRoundStartTime = buzz.roundStartTime || null;

  // Build ordered tap list for Down The Line
  buzzDtlOrder = Object.entries(buzzTapOrder)
    .sort((a,b) => a[1] - b[1])
    .map(e => e[0]);

  const total = buzz.totalRounds || speedRoundsTotal;

  // Round label
  const isFinal = buzzCurrentRound >= total;
  const rl = document.getElementById('buzz-round-label');
  const rf = document.getElementById('buzz-round-fraction');
  if (rl) { rl.textContent = isFinal ? 'Final Round' : `Round ${buzzCurrentRound}`; rl.classList.toggle('final', isFinal); }
  if (rf) rf.textContent = `${buzzCurrentRound}/${total}`;

  // Scores row
  renderBuzzScoreChips();

  // Host crown and manage buttons
  const crownDiv = document.getElementById('host-crown-buzz');
  const crownBtn = document.getElementById('host-crown-btn-buzz');
  const mngBtn   = document.getElementById('host-manage-btn-buzz');
  if (crownDiv) crownDiv.style.display = isHost ? 'flex' : 'none';
  if (crownBtn) crownBtn.classList.toggle('visible', isHost);
  if (mngBtn)   {
    if (isHost) {
      mngBtn.classList.add('visible');
      mngBtn.style.display = '';
    } else {
      mngBtn.style.display = 'none';
    }
  }

  if (buzzPhase === 'complete') {
    showBuzzComplete();
    return;
  }

  // Left the "complete" phase (e.g. host hit Play Again) — make sure the
  // final-scores overlay is hidden on every client, not just the host's.
  const buzzCompleteEl = document.getElementById('buzz-complete');
  if (buzzCompleteEl) buzzCompleteEl.classList.remove('show');

  // Route ALL players to buzz screen
  showScreen('buzz');

  if (buzzPhase === 'waiting') {
    renderBuzzWaiting();
  } else if (buzzPhase === 'locked') {
    renderBuzzLocked();
  } else if (buzzPhase === 'downtheline') {
    renderBuzzDownTheLine();
  }
}

function renderBuzzWaiting() {
  const btnWrap = document.getElementById('buzz-btn-wrap');
  const tapLbl  = document.getElementById('buzz-tap-label');
  const winDisp = document.getElementById('buzz-winner-display');
  const ordList = document.getElementById('buzz-order-list');
  const hostAct = document.getElementById('buzz-host-actions');
  const tapZone = document.getElementById('buzz-tap-zone');
  const buzzBtn = document.getElementById('buzz-btn');

  if (btnWrap) btnWrap.style.display = 'flex';
  if (tapLbl)  { tapLbl.style.display = ''; tapLbl.textContent = 'Tap anywhere to buzz in!'; }
  if (winDisp) winDisp.style.display = 'none';
  if (ordList) ordList.style.display = 'none';
  if (hostAct) hostAct.classList.remove('show');
  if (tapZone) tapZone.style.display = 'block';
  if (buzzBtn) { buzzBtn.classList.remove('locked', 'tapped'); }
}

function renderBuzzLocked() {
  const btnWrap = document.getElementById('buzz-btn-wrap');
  const tapLbl  = document.getElementById('buzz-tap-label');
  const winDisp = document.getElementById('buzz-winner-display');
  const ordList = document.getElementById('buzz-order-list');
  const hostAct = document.getElementById('buzz-host-actions');
  const tapZone = document.getElementById('buzz-tap-zone');
  const buzzBtn = document.getElementById('buzz-btn');

  // Disable tap zone — round is locked
  if (tapZone) tapZone.style.display = 'none';
  if (btnWrap) btnWrap.style.display = 'none';
  if (tapLbl)  tapLbl.style.display = 'none';
  if (ordList) ordList.style.display = 'none';
  if (buzzBtn) buzzBtn.classList.add('locked');

  // Winner info
  if (winDisp && buzzWinner) {
    winDisp.style.display = 'flex';
    const winner = localPlayers.find(p => p.id === buzzWinner);
    const nameEl = document.getElementById('buzz-winner-name');
    const subEl  = document.getElementById('buzz-winner-sub');
    const statEl = document.getElementById('buzz-status-label');
    const timeStr = buzzFormatTime(buzzWinner);
    if (nameEl) { nameEl.textContent = winner ? winner.name : '?'; nameEl.style.color = winner?.color || '#f43f5e'; }
    if (subEl)  subEl.textContent = timeStr ? `buzzed in first — ${timeStr}` : 'buzzed in first!';
    if (statEl) statEl.textContent = buzzWinner === myId ? '⚡ You Were The Fastest!' : 'Fastest Finger!';
  }

  // Host action buttons
  if (isHost) {
    if (hostAct) hostAct.classList.add('show');
    const nextBtn = document.getElementById('buzz-next-btn');
    if (nextBtn) nextBtn.textContent = '↩ No Point';
  } else {
    if (hostAct) hostAct.classList.remove('show');
  }
}

function renderBuzzDownTheLine() {
  const btnWrap = document.getElementById('buzz-btn-wrap');
  const tapLbl  = document.getElementById('buzz-tap-label');
  const winDisp = document.getElementById('buzz-winner-display');
  const ordList = document.getElementById('buzz-order-list');
  const hostAct = document.getElementById('buzz-host-actions');
  const tapZone = document.getElementById('buzz-tap-zone');

  if (tapZone) tapZone.style.display = 'none';
  if (btnWrap) btnWrap.style.display = 'none';
  if (tapLbl)  tapLbl.style.display = 'none';

  // Show ordered list
  if (ordList) {
    ordList.style.display = 'flex';
    ordList.innerHTML = '';
    buzzDtlOrder.forEach((uid, i) => {
      const p = localPlayers.find(pl => pl.id === uid);
      const timeStr = buzzFormatTime(uid);
      const row = document.createElement('div');
      row.className = 'buzz-order-row' + (i === buzzDtlIndex ? ' active-row' : '');
      row.innerHTML = `<span class="buzz-order-pos">#${i+1}</span><span class="buzz-order-dot" style="background:${p?.color||'#888'}"></span><span style="flex:1">${esc(p?.name||'?')}</span><span class="buzz-order-time">${timeStr}</span>`;
      ordList.appendChild(row);
    });
  }

  // Active candidate info
  const activeUid = buzzDtlOrder[buzzDtlIndex];
  if (activeUid) {
    const activeP = localPlayers.find(p => p.id === activeUid);
    const statEl = document.getElementById('buzz-status-label');
    const nameEl = document.getElementById('buzz-winner-name');
    const subEl  = document.getElementById('buzz-winner-sub');
    const timeStr = buzzFormatTime(activeUid);
    if (winDisp) winDisp.style.display = 'flex';
    if (statEl) statEl.textContent = activeUid === myId ? '⚡ You Were The Fastest!' : `Player #${buzzDtlIndex+1}`;
    if (nameEl) { nameEl.textContent = activeP?.name || '?'; nameEl.style.color = activeP?.color || '#f43f5e'; }
    if (subEl)  subEl.textContent = timeStr ? `is up (${timeStr}) — did they get it right?` : 'is up — did they get it right?';
  }

  // Host buttons
  if (isHost && hostAct) {
    hostAct.classList.add('show');
    const nextBtn = document.getElementById('buzz-next-btn');
    const hasNext = buzzDtlIndex < buzzDtlOrder.length - 1;
    if (nextBtn) nextBtn.textContent = hasNext ? '⬇ Next Player' : '↩ No Winner';
  } else if (hostAct) {
    hostAct.classList.remove('show');
  }
}

function renderBuzzScoreChips() {
  const container = document.getElementById('buzz-scores');
  if (!container) return;
  container.innerHTML = '';
  localPlayers.forEach(p => {
    const pts = buzzScores[p.id] || 0;
    const chip = document.createElement('div');
    chip.className = 'buzz-score-chip';
    chip.innerHTML = `<span class="buzz-score-dot" style="background:${p.color||'#888'}"></span>${esc(p.name)}<span class="buzz-score-pts">${pts}</span>`;
    container.appendChild(chip);
  });
}

// Format a player's buzz-in reaction time relative to round start, e.g. "0.42s"
function buzzFormatTime(uid) {
  if (!buzzRoundStartTime || !uid) return '';
  const tap = buzzTapOrder[uid];
  if (tap === undefined || tap === null) return '';
  const ms = tap - buzzRoundStartTime;
  if (ms < 0) return '';
  return (ms / 1000).toFixed(2) + 's';
}

// Player taps the buzz button / anywhere on screen
window.playerBuzzIn = async function() {
  if (!db || !roomCode) return;
  if (buzzPhase !== 'waiting') return;

  // Immediate visual feedback — disable tap zone so double-tap can't happen
  const tapZone = document.getElementById('buzz-tap-zone');
  const buzzBtn = document.getElementById('buzz-btn');
  if (tapZone) tapZone.style.display = 'none';
  if (buzzBtn) buzzBtn.classList.add('tapped');

  const ts = serverNow();
  const isModeDownTheLine = speedMode === 'downTheLine';

  if (isModeDownTheLine) {
    // Record tap time — only write if not already tapped
    const myTapRef = ref(db, `rooms/${roomCode}/buzz/tapOrder/${myId}`);
    const existing = await get(myTapRef);
    if (existing.exists()) return;
    await set(myTapRef, ts);

    // Re-read the authoritative tap list straight from Firebase rather than
    // relying on the locally cached buzzTapOrder — that cache can be stale
    // (e.g. left over from the previous round) and either miss real taps or
    // falsely report everyone tapped, which is why later rounds could get stuck.
    const tapOrderRef = ref(db, `rooms/${roomCode}/buzz/tapOrder`);
    const tapSnap = await get(tapOrderRef);
    const freshTapOrder = tapSnap.exists() ? tapSnap.val() : {};

    const activePlayers = localPlayers.filter(p => !p.knockedOut);
    const allTapped = activePlayers.every(p => freshTapOrder[p.id] !== undefined);

    if (allTapped) {
      // Whichever player completes the last tap triggers the phase change —
      // not just the host — otherwise a round never advances if a guest
      // (rather than the host) happens to be the last one to tap.
      await update(ref(db), {
        [`rooms/${roomCode}/buzz/phase`]: 'downtheline',
        [`rooms/${roomCode}/buzz/dtlIndex`]: 0,
        [`rooms/${roomCode}/lastActivity`]: Date.now()
      });
    } else {
      // Show waiting feedback to this player
      const lbl = document.getElementById('buzz-tap-label');
      if (lbl) lbl.textContent = '✓ Tapped! Waiting for others...';
    }
  } else {
    // 1st To Tap: check if someone already won before writing
    const winnerRef = ref(db, `rooms/${roomCode}/buzz/winner`);
    const snap = await get(winnerRef);
    if (snap.exists() && snap.val()) return; // someone beat us

    await update(ref(db), {
      [`rooms/${roomCode}/buzz/winner`]: myId,
      [`rooms/${roomCode}/buzz/phase`]: 'locked',
      [`rooms/${roomCode}/buzz/tapOrder/${myId}`]: ts,
      [`rooms/${roomCode}/lastActivity`]: Date.now()
    });
  }
};

// Host: award a point to the current active candidate
window.buzzAwardPoint = async function() {
  if (!isHost || !db || !roomCode) return;
  const winnerUid = speedMode === 'downTheLine' ? buzzDtlOrder[buzzDtlIndex] : buzzWinner;
  if (!winnerUid) return;

  const newScores = { ...buzzScores };
  newScores[winnerUid] = (newScores[winnerUid] || 0) + 1;
  const total = speedRoundsTotal;
  const nextRound = buzzCurrentRound + 1;
  const isComplete = nextRound > total;

  await update(ref(db), {
    [`rooms/${roomCode}/buzz/scores`]: newScores,
    [`rooms/${roomCode}/buzz/phase`]: isComplete ? 'complete' : 'waiting',
    [`rooms/${roomCode}/buzz/winner`]: null,
    [`rooms/${roomCode}/buzz/tapOrder`]: {},
    [`rooms/${roomCode}/buzz/dtlIndex`]: 0,
    [`rooms/${roomCode}/buzz/currentRound`]: isComplete ? buzzCurrentRound : nextRound,
    [`rooms/${roomCode}/buzz/roundStartTime`]: serverNow(),
    [`rooms/${roomCode}/lastActivity`]: Date.now()
  });
};

// Host: no point — either go to next DTL player or reset
window.buzzNoPoint = async function() {
  if (!isHost || !db || !roomCode) return;

  if (speedMode === 'downTheLine') {
    const hasNext = buzzDtlIndex < buzzDtlOrder.length - 1;
    if (hasNext) {
      await update(ref(db), {
        [`rooms/${roomCode}/buzz/dtlIndex`]: buzzDtlIndex + 1,
        [`rooms/${roomCode}/lastActivity`]: Date.now()
      });
    } else {
      // Nobody won — reset round without incrementing round counter
      await buzzResetRound(false);
    }
  } else {
    // 1st To Tap — no point, reset
    await buzzResetRound(false);
  }
};

// Internal: reset to next round. advanceRound=true increments counter
async function buzzResetRound(advanceRound) {
  const total = speedRoundsTotal;
  const nextRound = advanceRound ? buzzCurrentRound + 1 : buzzCurrentRound;
  const isComplete = nextRound > total;
  await update(ref(db), {
    [`rooms/${roomCode}/buzz/phase`]: isComplete ? 'complete' : 'waiting',
    [`rooms/${roomCode}/buzz/winner`]: null,
    [`rooms/${roomCode}/buzz/tapOrder`]: {},
    [`rooms/${roomCode}/buzz/dtlIndex`]: 0,
    [`rooms/${roomCode}/buzz/currentRound`]: isComplete ? buzzCurrentRound : nextRound,
    [`rooms/${roomCode}/buzz/roundStartTime`]: serverNow(),
    [`rooms/${roomCode}/lastActivity`]: Date.now()
  });
}

// Show the Speed Round complete screen
function showBuzzComplete() {
  // NOTE: we intentionally do NOT stop the buzz listener here. The room is
  // still on the buzz screen and the host may hit "Play Again", which just
  // writes new buzz state to Firebase — if the listener were stopped here,
  // nobody (including guests) would ever hear about that update and their
  // screens would be stuck on "Waiting for host...". The listener is only
  // stopped in showScreen() once someone actually leaves the buzz screens.
  const screen = document.getElementById('buzz-complete');
  if (!screen) return;

  // Build final scores sorted by points desc
  const sorted = [...localPlayers].sort((a,b) =>
    (buzzScores[b.id]||0) - (buzzScores[a.id]||0)
  );
  const container = document.getElementById('buzz-final-scores');
  if (container) {
    container.innerHTML = '';
    sorted.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = 'buzz-final-row' + (i === 0 ? ' winner-row' : '');
      row.innerHTML = `<span class="buzz-final-pos">${i===0?'🥇':i===1?'🥈':i===2?'🥉':`#${i+1}`}</span><span class="buzz-final-dot" style="background:${p.color||'#888'}"></span><span class="buzz-final-name">${esc(p.name)}</span><span class="buzz-final-pts">${buzzScores[p.id]||0} pts</span>`;
      container.appendChild(row);
    });
  }

  const hostBtns = document.getElementById('buzz-complete-host-btns');
  const waitMsg  = document.getElementById('buzz-complete-wait');
  if (hostBtns) hostBtns.style.display = isHost ? 'flex' : 'none';
  if (waitMsg)  waitMsg.style.display  = isHost ? 'none' : 'block';

  screen.classList.add('show');
}

window.buzzPlayAgain = async function() {
  if (!isHost || !db || !roomCode) return;
  // Reset all buzz state for a new game
  await update(ref(db), {
    [`rooms/${roomCode}/buzz/phase`]: 'waiting',
    [`rooms/${roomCode}/buzz/currentRound`]: 1,
    [`rooms/${roomCode}/buzz/scores`]: {},
    [`rooms/${roomCode}/buzz/winner`]: null,
    [`rooms/${roomCode}/buzz/tapOrder`]: {},
    [`rooms/${roomCode}/buzz/dtlIndex`]: 0,
    [`rooms/${roomCode}/buzz/roundStartTime`]: serverNow(),
    [`rooms/${roomCode}/lastActivity`]: Date.now()
  });
  const screen = document.getElementById('buzz-complete');
  if (screen) screen.classList.remove('show');
};

let buzzCurrentRound = 1;
let buzzPhase = 'waiting';      // 'waiting'|'locked'|'downtheline'|'complete'
let buzzScores = {};            // { uid: points }
let buzzTapOrder = {};          // { uid: timestamp }
let buzzWinner = null;          // uid of current round candidate
let buzzDtlIndex = 0;           // Down The Line: current position
let buzzDtlOrder = [];          // ordered uids by tap time
let buzzRoundStartTime = null;  // ms timestamp when the current round started (for reaction times)
let buzzListener = null;        // Firebase realtime listener for buzz node
