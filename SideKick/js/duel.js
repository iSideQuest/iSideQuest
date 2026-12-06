// duel.js — Duel for first player
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { get, onValue, ref, remove, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { renderLobbyList } from './lobby-render.js';
import { db, esc, firstPlayerOption, isHost, localPlayers, myId, myName, roomCode, roomTapFirstId, set_firstPlayerOption, set_roomTapFirstId, set_tapFirstId, showErrorToast, tapFirstId, updateStartButton } from './main.js';

// ── DUEL FOR 1ST PLAYER ──────────────────────────
export let duelWinnerId = null;
let duelFinalized = false; // winner already written for this duel run
let duelResultsDeadline = 0; // fallback finalize time if stragglers never submit
let duelLatestResults = null; // { data, names, mode } — latest seen results
// Fallback: crown whoever submitted if some players never do (closed tab,
// dropped connection). Runs on the host a few seconds after the deadline.
async function finalizeDuelFallback() {
  if (duelFinalized || !isHost || !db || !roomCode) return;
  const R = duelLatestResults;
  if (!R || !R.data || Object.keys(R.data).length === 0) return;
  duelFinalized = true;
  let winner = null;
  if (R.mode === 'timetap') {
    const sorted = Object.entries(R.data)
      .map(([id, ms]) => ({ id, name: (R.names || {})[id] || 'Player', tapMs: ms }))
      .sort((a, b) => Math.abs(a.tapMs - duelTargetTime * 1000) - Math.abs(b.tapMs - duelTargetTime * 1000));
    if (sorted.length > 0) {
      const dqThresh = (duelTargetTime + 4.5) * 1000;
      const real = sorted.filter(p => p.tapMs < dqThresh);
      winner = real.length > 0 ? real[0] : null;
    }
  } else {
    const sorted = Object.entries(R.data)
      .map(([id, taps]) => ({ id, name: (R.names || {})[id] || 'Player', taps }))
      .sort((a, b) => b.taps - a.taps);
    if (sorted.length > 0) winner = sorted[0];
  }
  if (!winner) return; // nobody valid (all DQ) — leave un-crowned as before
  duelWinnerId = winner.id;
  try {
    await update(ref(db), {
      [`rooms/${roomCode}/duel/status`]: 'finished',
      [`rooms/${roomCode}/duel/winnerId`]: winner.id,
      [`rooms/${roomCode}/duel/winnerName`]: winner.name
    });
  } catch {}
  renderLobbyList(localPlayers);
  updateStartButton();
}
let duelTapCount = 0;
let duelTapActive = false;
let duelCountdownInterval = null;
let duelEndTimer = null;
export let duelListenUnsub = null;
export let duelStateVersion = 0; // track which state we've already reacted to

// ── DUEL TIMER DIAL (reuses nd-dial pattern) ──
let duelDialVal = 10;
let duelDialDragging = false;
let duelDialLastAngle = 0;
let duelDialAccum = 0;

function initDuelDial() {
  const outer = document.getElementById('duel-dial-outer');
  const knob = document.getElementById('duel-dial-knob');
  const display = document.getElementById('duel-timer-display');
  const hidden = document.getElementById('duel-duration-input');
  if (!outer || !knob) return;

  duelDialVal = Math.max(5, Math.min(60, parseInt(hidden.value) || 10));

  function updateDisplay() {
    display.textContent = duelDialVal + 's';
    display.style.color = 'var(--accent-light)';
    const angle = (duelDialVal - 5) * 6;
    knob.style.transform = 'translateX(-50%) rotate(' + angle + 'deg)';
    knob.style.transformOrigin = '50% 100%';
  }

  function getAngle(e) {
    const rect = outer.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return Math.atan2(clientY - cy, clientX - cx) * (180 / Math.PI);
  }

  function onStart(e) { e.preventDefault(); e.stopPropagation(); duelDialDragging = true; duelDialLastAngle = getAngle(e); duelDialAccum = 0; }
  function onMove(e) {
    if (!duelDialDragging) return;
    e.preventDefault();
    const angle = getAngle(e);
    let delta = angle - duelDialLastAngle;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    duelDialLastAngle = angle;
    duelDialAccum += delta;
    const step = 15;
    if (duelDialAccum >= step) {
      const ticks = Math.floor(duelDialAccum / step);
      duelDialVal = Math.min(60, duelDialVal + ticks);
      duelDialAccum -= ticks * step;
      hidden.value = duelDialVal;
      updateDisplay();
    } else if (duelDialAccum <= -step) {
      const ticks = Math.floor(duelDialAccum / -step);
      duelDialVal = Math.max(5, duelDialVal - ticks);
      duelDialAccum += ticks * step;
      hidden.value = duelDialVal;
      updateDisplay();
    }
  }
  function onEnd() { duelDialDragging = false; duelDialAccum = 0; }

  outer.addEventListener('mousedown', onStart);
  outer.addEventListener('touchstart', onStart, { passive: false });
  document.addEventListener('mousemove', onMove);
  document.addEventListener('touchmove', onMove, { passive: false });
  document.addEventListener('mouseup', onEnd);
  document.addEventListener('touchend', onEnd);

  updateDisplay();
}

window.openDuelSetup = function() {
  if (!isHost) return;
  if (localPlayers.length < 2) { showErrorToast('There needs to be 2 or more players in order to duel.'); return; }
  document.getElementById('duel-mode-overlay').classList.add('show');
};

window.closeDuelModeSelect = function() {
  document.getElementById('duel-mode-overlay').classList.remove('show');
};

let duelMode = 'fastest';
let duelTargetTime = 10;
let duelTapStartTime = 0;
let duelTapTime = 0;
let duelHostStartedActive = false;

window.selectDuelMode = function(mode) {
  duelMode = mode;
  document.getElementById('duel-mode-overlay').classList.remove('show');
  if (mode === 'fastest') {
    document.getElementById('duel-setup-title').textContent = '⚔️ Fastest Tapper';
    document.getElementById('duel-setup-subtitle').textContent = 'Set the tap duration';
    document.getElementById('duel-dial-label').textContent = 'Seconds';
  } else {
    document.getElementById('duel-setup-title').textContent = '⏱️ Time Tap';
    document.getElementById('duel-setup-subtitle').textContent = 'Set the target time';
    document.getElementById('duel-dial-label').textContent = 'Seconds';
  }
  duelDialVal = 10;
  document.getElementById('duel-duration-input').value = 10;
  document.getElementById('duel-timer-display').textContent = '10s';
  initDuelDial();
  document.getElementById('duel-setup-overlay').classList.add('show');
};

window.closeDuelSetup = function() {
  document.getElementById('duel-setup-overlay').classList.remove('show');
};

window.startDuelFromSetup = async function() {
  if (!db || !roomCode) return;
  if (localPlayers.length < 2) { closeDuelSetup(); showErrorToast('There needs to be 2 or more players in order to duel.'); return; }
  const duration = Math.max(5, Math.min(60, parseInt(document.getElementById('duel-duration-input').value) || 10));
  closeDuelSetup();
  duelWinnerId = null;
  set_tapFirstId(null);
  set_roomTapFirstId(null);
  try { if (db && roomCode) remove(ref(db, `rooms/${roomCode}/tapFirstId`)).catch(() => {}); } catch {}
  duelFinalized = false;
  duelLatestResults = null;
  duelStateVersion = 0;
  duelHostStartedActive = false;

  const now = Date.now();
  const duelData = {
    status: 'countdown',
    mode: duelMode,
    duration: duration,
    startTime: now + 4500,
    countdownEnd: now + 3000,
    createdAt: now
  };
  if (duelMode === 'timetap') {
    duelData.targetTime = duration;
  }

  await update(ref(db), {
    [`rooms/${roomCode}/duel`]: duelData,
    [`rooms/${roomCode}/lastActivity`]: now
  });

  listenDuel();
};

function listenDuel() {
  if (!db || !roomCode) return;
  if (duelListenUnsub) duelListenUnsub();
  const duelRef = ref(db, `rooms/${roomCode}/duel`);
  duelListenUnsub = onValue(duelRef, snap => {
    if (!snap.exists()) return;
    const d = snap.val();
    handleDuelState(d);
  });
}

export function handleDuelState(d) {
  const overlay = document.getElementById('duel-live-overlay');
  const mainEl = document.getElementById('duel-live-main');
  const subEl = document.getElementById('duel-live-sub');
  const titleEl = document.getElementById('duel-live-title');
  const tapBtn = document.getElementById('duel-tap-btn');

  // Create a simple version key so we don't re-trigger the same phase
  const stateKey = d.status + '_' + (d.createdAt || 0);

  if (d.status === 'countdown') {
    if (duelStateVersion === stateKey) return;
    duelStateVersion = stateKey;
    // Close setup overlay if it was open
    document.getElementById('duel-setup-overlay').classList.remove('show');
    overlay.classList.add('show');
    tapBtn.style.display = 'block';
    tapBtn.disabled = true;
    tapBtn.style.opacity = '0.4';
    duelTapActive = false;
    titleEl.textContent = '⚔️ DUEL!';
    titleEl.style.fontSize = '1.2rem';
    mainEl.style.fontSize = '6rem';
    mainEl.style.color = '#fff';
    subEl.textContent = 'Get Ready!';

    // Clear any prior timers
    if (duelCountdownInterval) clearInterval(duelCountdownInterval);

    // Count down to the shared absolute startTime so every device hits GO at the same instant
    const goTime = d.startTime || (Date.now() + 4500);
    let lastShownSecs = -1;
    const renderCountdown = () => {
      const remain = goTime - Date.now();
      if (remain > 0) {
        const secsLeft = Math.max(1, Math.min(3, Math.ceil(remain / 1000)));
        if (secsLeft !== lastShownSecs) {
          lastShownSecs = secsLeft;
          mainEl.textContent = secsLeft;
          haptic(10);
        }
      } else {
        clearInterval(duelCountdownInterval);
        duelCountdownInterval = null;
        // Show DUEL!! flash
        mainEl.textContent = 'DUEL!!';
        mainEl.style.color = '#fbbf24';
        mainEl.style.fontSize = '3.5rem';
        titleEl.style.fontSize = '0';
        subEl.textContent = '';
        haptic(50);
        // Host transitions to active phase immediately at GO (startTime preserved, so all devices measure from the same instant)
        if (isHost && !duelHostStartedActive) {
          duelHostStartedActive = true;
          setTimeout(async () => {
            if (!db || !roomCode) return;
            await update(ref(db), {
              [`rooms/${roomCode}/duel/status`]: 'active'
            });
          }, 100);
        }
      }
    };
    renderCountdown();
    duelCountdownInterval = setInterval(renderCountdown, 100);

  } else if (d.status === 'active') {
    if (duelStateVersion === stateKey) return;
    duelStateVersion = stateKey;
    if (duelCountdownInterval) { clearInterval(duelCountdownInterval); duelCountdownInterval = null; }
    const activeMode = d.mode || 'fastest';
    duelMode = activeMode;
    duelTapCount = 0;
    duelTapActive = true;
    tapBtn.style.display = 'block';
    tapBtn.disabled = false;
    tapBtn.style.opacity = '1';
    haptic(20);

    if (activeMode === 'timetap') {
      duelTargetTime = d.targetTime || d.duration || 10;
      duelTapStartTime = d.startTime;
      duelTapTime = 0;
      mainEl.textContent = '';
      mainEl.style.color = '#4ade80';
      mainEl.style.fontSize = '4rem';
      titleEl.textContent = '⏱️ TAP WHEN TIME IS UP!';
      titleEl.style.fontSize = '1rem';
      subEl.textContent = '';
      tapBtn.querySelector('.front').textContent = 'TAP';

      // Auto-end after targetTime + 5s, DQ anyone who didn't tap
      const autoEnd = d.startTime + (duelTargetTime + 5) * 1000;
      if (duelEndTimer) { clearInterval(duelEndTimer); duelEndTimer = null; }
      duelEndTimer = setInterval(() => {
        if (Date.now() >= autoEnd) {
          clearInterval(duelEndTimer);
          duelEndTimer = null;
          clearInterval(duelCountdownInterval);
          duelCountdownInterval = null;
          duelTapActive = false;
          tapBtn.style.display = 'none';
          if (duelTapTime === 0) duelTapTime = (autoEnd - d.startTime);
          mainEl.textContent = 'TIME!';
          mainEl.style.color = '#e74c3c';
          mainEl.style.fontSize = '3rem';
          titleEl.textContent = '';
          subEl.textContent = 'Submitting score...';
          haptic(50);
          submitTimeTapScore(duelTapTime);
        }
      }, 50);
    } else {
      // Fastest Tapper mode
      tapBtn.querySelector('.front').textContent = 'TAP';
      mainEl.textContent = '0';
      mainEl.style.color = '#4ade80';
      mainEl.style.fontSize = '5rem';
      titleEl.textContent = '⚔️ TAP AS FAST AS YOU CAN!';
      titleEl.style.fontSize = '1rem';
      subEl.textContent = '';

      const endTime = d.startTime + d.duration * 1000;
      if (duelEndTimer) { clearInterval(duelEndTimer); duelEndTimer = null; }
      duelEndTimer = setInterval(() => {
        if (Date.now() >= endTime) {
          clearInterval(duelEndTimer);
          duelEndTimer = null;
          duelTapActive = false;
          tapBtn.style.display = 'none';
          mainEl.textContent = 'TIME!';
          mainEl.style.color = '#e74c3c';
          mainEl.style.fontSize = '3rem';
          titleEl.textContent = '';
          subEl.textContent = 'Submitting score...';
          haptic(50);
          submitDuelScore(duelTapCount);
        }
      }, 50);
    }

  } else if (d.status === 'finished') {
    if (duelStateVersion === stateKey) return;
    duelStateVersion = stateKey;
    if (duelCountdownInterval) { clearInterval(duelCountdownInterval); duelCountdownInterval = null; }
    if (duelEndTimer) { clearInterval(duelEndTimer); duelEndTimer = null; }
    duelTapActive = false;
    tapBtn.style.display = 'none';
    overlay.classList.remove('show');
    const results = d.results || {};
    const names = d.resultNames || {};
    const finishedMode = d.mode || 'fastest';
    if (finishedMode === 'timetap') {
      duelTargetTime = d.targetTime || d.duration || 10;
      const sorted = Object.entries(results)
        .map(([id, ms]) => ({ id, name: names[id] || 'Player', tapMs: ms }))
        .sort((a, b) => Math.abs(a.tapMs - duelTargetTime * 1000) - Math.abs(b.tapMs - duelTargetTime * 1000));
      if (sorted.length > 0) {
        const dqThresh = (duelTargetTime + 4.5) * 1000;
        const realPlayers = sorted.filter(p => p.tapMs < dqThresh);
        duelWinnerId = (realPlayers.length > 0 && d.winnerId) ? d.winnerId : null;
        renderTimeTapScoreboard(sorted);
        document.getElementById('duel-continue-btn').style.display = isHost ? '' : 'none';
        document.getElementById('duel-waiting-text').style.display = isHost ? 'none' : '';
        document.getElementById('duel-score-overlay').classList.add('show');
        renderLobbyList(localPlayers);
        updateStartButton();
      }
    } else {
      const sorted = Object.entries(results)
        .map(([id, taps]) => ({ id, name: names[id] || 'Player', taps }))
        .sort((a, b) => b.taps - a.taps);
      if (sorted.length > 0) {
        duelWinnerId = d.winnerId || null;
        renderDuelScoreboard(sorted);
        document.getElementById('duel-continue-btn').style.display = isHost ? '' : 'none';
        document.getElementById('duel-waiting-text').style.display = isHost ? 'none' : '';
        document.getElementById('duel-score-overlay').classList.add('show');
        renderLobbyList(localPlayers);
        updateStartButton();
      }
    }
  }
}

window.onDuelTap = function(e) {
  if (!duelTapActive) return;
  e.preventDefault();
  e.stopPropagation();

  if (duelMode === 'timetap') {
    // Time Tap: record the exact timestamp of the single tap
    duelTapTime = Date.now() - duelTapStartTime;
    duelTapActive = false;
    const mainEl = document.getElementById('duel-live-main');
    if (mainEl) {
      mainEl.textContent = (duelTapTime / 1000).toFixed(2) + 's';
      mainEl.style.color = '#fbbf24';
    }
    const titleEl = document.getElementById('duel-live-title');
    if (titleEl) titleEl.textContent = '⏱️ TIME RECORDED!';
    const tapBtn = document.getElementById('duel-tap-btn');
    if (tapBtn) { tapBtn.disabled = true; tapBtn.style.opacity = '0.4'; }
    haptic(20);
    // Clear end timer and submit immediately
    if (duelEndTimer) { clearInterval(duelEndTimer); duelEndTimer = null; }
    if (duelCountdownInterval) { clearInterval(duelCountdownInterval); duelCountdownInterval = null; }
    setTimeout(() => {
      const subEl = document.getElementById('duel-live-sub');
      if (subEl) subEl.textContent = 'Submitting score...';
      submitTimeTapScore(duelTapTime);
    }, 500);
  } else {
    // Fastest Tapper: count taps
    duelTapCount++;
    duelTapActive = false;
    requestAnimationFrame(() => { if (duelTapCount >= 0) duelTapActive = true; });
    const mainEl = document.getElementById('duel-live-main');
    if (mainEl) mainEl.textContent = duelTapCount;
    haptic(5);
  }
};

export let duelResultsUnsub = null; // live listener on duel/results for scoreboard

function submitDuelScore(count) {
  // Show scoreboard immediately with own score — no waiting
  const liveOverlay = document.getElementById('duel-live-overlay');
  liveOverlay.classList.remove('show');

  // Show own score right away
  renderDuelScoreboard([{ id: myId, name: myName, taps: count }]);
  document.getElementById('duel-continue-btn').style.display = isHost ? '' : 'none';
  document.getElementById('duel-waiting-text').style.display = isHost ? 'none' : '';
  document.getElementById('duel-score-overlay').classList.add('show');

  // Fallback: if stragglers never submit, crown whoever did a few seconds in
  if (isHost) {
    duelResultsDeadline = Date.now() + 8000;
    setTimeout(() => finalizeDuelFallback(), 8500);
  }

  // Fire-and-forget: write score to Firebase
  if (db && roomCode && myId) {
    update(ref(db), {
      [`rooms/${roomCode}/duel/results/${myId}`]: count,
      [`rooms/${roomCode}/duel/resultNames/${myId}`]: myName
    }).catch(() => {});

    // Immediately fetch all current results so non-host doesn't wait for listener
    const resultsRef2 = ref(db, `rooms/${roomCode}/duel/results`);
    const namesRef2 = ref(db, `rooms/${roomCode}/duel/resultNames`);
    Promise.all([get(resultsRef2), get(namesRef2)]).then(([rSnap, nSnap]) => {
      const rData = rSnap.exists() ? rSnap.val() : {};
      const nData = nSnap.exists() ? nSnap.val() : {};
      rData[myId] = count;
      nData[myId] = myName;
      const sorted = Object.entries(rData)
        .map(([id, taps]) => ({ id, name: nData[id] || 'Player', taps }))
        .sort((a, b) => b.taps - a.taps);
      if (sorted.length > 0) renderDuelScoreboard(sorted);
    }).catch(() => {});

    // Set up live listener on results to update scoreboard as others submit
    if (duelResultsUnsub) duelResultsUnsub();
    const resultsRef = ref(db, `rooms/${roomCode}/duel/results`);
    const namesRef = ref(db, `rooms/${roomCode}/duel/resultNames`);
    let resultsData = {};
    let namesData = {};

    function updateScoreboard() {
      const sorted = Object.entries(resultsData)
        .map(([id, taps]) => ({ id, name: namesData[id] || 'Player', taps }))
        .sort((a, b) => b.taps - a.taps);
      if (sorted.length > 0) renderDuelScoreboard(sorted);
      duelLatestResults = { data: resultsData, names: namesData, mode: 'fastest' };

      // If host and all submitted, write finished + set winner
      if (isHost && !duelFinalized) {
        const activeCount = localPlayers.length;
        if (Object.keys(resultsData).length >= activeCount) {
          const winner = sorted[0];
          duelWinnerId = winner.id;
          duelFinalized = true;
          update(ref(db), {
            [`rooms/${roomCode}/duel/status`]: 'finished',
            [`rooms/${roomCode}/duel/winnerId`]: winner.id,
            [`rooms/${roomCode}/duel/winnerName`]: winner.name
          }).catch(() => {});
          renderLobbyList(localPlayers);
          updateStartButton();
        }
      }
    }

    const unsubR = onValue(resultsRef, snap => {
      resultsData = snap.exists() ? snap.val() : {};
      // Ensure own score is always included
      resultsData[myId] = count;
      updateScoreboard();
    });
    const unsubN = onValue(namesRef, snap => {
      namesData = snap.exists() ? snap.val() : {};
      namesData[myId] = myName;
      updateScoreboard();
    });
    duelResultsUnsub = () => { unsubR(); unsubN(); };
  }
}

function renderDuelScoreboard(sorted) {
  if (sorted.length === 0) return;
  const winner = sorted[0];
  document.getElementById('duel-score-winner').textContent =
    '🏆 ' + winner.name + ' wins with ' + winner.taps + ' taps!';
  const listEl = document.getElementById('duel-score-list');
  listEl.innerHTML = '';
  sorted.forEach((p, i) => {
    const rankClass = i === 0 ? 'gold' : i === 1 ? 'silver' : i === 2 ? 'bronze' : '';
    const row = document.createElement('div');
    row.className = 'duel-scoreboard-row' + (i === 0 ? ' winner' : '');
    row.innerHTML = '<span class="duel-rank ' + rankClass + '">' + (i + 1) + '</span>'
      + '<span class="duel-score-name">' + esc(p.name) + '</span>'
      + '<span class="duel-score-taps">' + p.taps + '</span>';
    listEl.appendChild(row);
  });
  // 3-second delay before Continue button is clickable
  const continueBtn = document.getElementById('duel-continue-btn');
  continueBtn.style.display = isHost ? '' : 'none';
  continueBtn.disabled = true;
  continueBtn.style.opacity = '0.4';
  setTimeout(() => { continueBtn.disabled = false; continueBtn.style.opacity = '1'; }, 3000);
}

// showDuelScoreboard removed — replaced by renderDuelScoreboard in submitDuelScore

function submitTimeTapScore(tapTimeMs) {
  const liveOverlay = document.getElementById('duel-live-overlay');
  liveOverlay.classList.remove('show');

  renderTimeTapScoreboard([{ id: myId, name: myName, tapMs: tapTimeMs }]);
  document.getElementById('duel-continue-btn').style.display = isHost ? '' : 'none';
  document.getElementById('duel-waiting-text').style.display = isHost ? 'none' : '';
  document.getElementById('duel-score-overlay').classList.add('show');

  if (isHost) {
    duelResultsDeadline = Date.now() + 8000;
    setTimeout(() => finalizeDuelFallback(), 8500);
  }

  if (db && roomCode && myId) {
    update(ref(db), {
      [`rooms/${roomCode}/duel/results/${myId}`]: tapTimeMs,
      [`rooms/${roomCode}/duel/resultNames/${myId}`]: myName
    }).catch(() => {});

    const resultsRef2 = ref(db, `rooms/${roomCode}/duel/results`);
    const namesRef2 = ref(db, `rooms/${roomCode}/duel/resultNames`);
    Promise.all([get(resultsRef2), get(namesRef2)]).then(([rSnap, nSnap]) => {
      const rData = rSnap.exists() ? rSnap.val() : {};
      const nData = nSnap.exists() ? nSnap.val() : {};
      rData[myId] = tapTimeMs;
      nData[myId] = myName;
      const sorted = Object.entries(rData)
        .map(([id, ms]) => ({ id, name: nData[id] || 'Player', tapMs: ms }))
        .sort((a, b) => Math.abs(a.tapMs - duelTargetTime * 1000) - Math.abs(b.tapMs - duelTargetTime * 1000));
      if (sorted.length > 0) renderTimeTapScoreboard(sorted);
    }).catch(() => {});

    if (duelResultsUnsub) duelResultsUnsub();
    const resultsRef = ref(db, `rooms/${roomCode}/duel/results`);
    const namesRef = ref(db, `rooms/${roomCode}/duel/resultNames`);
    let resultsData = {};
    let namesData = {};

    function updateScoreboard() {
      const sorted = Object.entries(resultsData)
        .map(([id, ms]) => ({ id, name: namesData[id] || 'Player', tapMs: ms }))
        .sort((a, b) => Math.abs(a.tapMs - duelTargetTime * 1000) - Math.abs(b.tapMs - duelTargetTime * 1000));
      if (sorted.length > 0) renderTimeTapScoreboard(sorted);
      duelLatestResults = { data: resultsData, names: namesData, mode: 'timetap' };

      if (isHost && !duelFinalized) {
        const activeCount = localPlayers.length;
        if (Object.keys(resultsData).length >= activeCount) {
          const winner = sorted[0];
          duelWinnerId = winner.id;
          duelFinalized = true;
          update(ref(db), {
            [`rooms/${roomCode}/duel/status`]: 'finished',
            [`rooms/${roomCode}/duel/winnerId`]: winner.id,
            [`rooms/${roomCode}/duel/winnerName`]: winner.name
          }).catch(() => {});
          renderLobbyList(localPlayers);
          updateStartButton();
        }
      }
    }

    const unsubR = onValue(resultsRef, snap => {
      resultsData = snap.exists() ? snap.val() : {};
      resultsData[myId] = tapTimeMs;
      updateScoreboard();
    });
    const unsubN = onValue(namesRef, snap => {
      namesData = snap.exists() ? snap.val() : {};
      namesData[myId] = myName;
      updateScoreboard();
    });
    duelResultsUnsub = () => { unsubR(); unsubN(); };
  }
}

function renderTimeTapScoreboard(sorted) {
  if (sorted.length === 0) return;
  const targetMs = duelTargetTime * 1000;
  const dqThreshold = (duelTargetTime + 4.5) * 1000;
  const dqPlayers = sorted.filter(p => p.tapMs >= dqThreshold);
  const realPlayers = sorted.filter(p => p.tapMs < dqThreshold);
  const winner = realPlayers.length > 0 ? realPlayers[0] : sorted[0];
  const winnerDQ = dqPlayers.length === sorted.length;
  document.getElementById('duel-score-winner').textContent = winnerDQ
    ? '🏆 No one tapped in time!'
    : '🏆 ' + winner.name + ' wins! (' + (Math.abs(winner.tapMs - targetMs) / 1000).toFixed(2) + 's off)';
  const listEl = document.getElementById('duel-score-list');
  listEl.innerHTML = '';
  const targetLabel = document.createElement('div');
  targetLabel.style.cssText = 'text-align:center;font-size:0.75rem;color:var(--muted);margin-bottom:0.3rem;';
  targetLabel.textContent = 'Target: ' + duelTargetTime + 's';
  listEl.appendChild(targetLabel);
  const displayList = realPlayers.concat(dqPlayers);
  displayList.forEach((p, i) => {
    const isDQ = p.tapMs >= dqThreshold;
    const diff = p.tapMs - targetMs;
    const absDiff = Math.abs(diff);
    const sign = diff >= 0 ? '+' : '-';
    const rankClass = i === 0 ? 'gold' : i === 1 ? 'silver' : i === 2 ? 'bronze' : '';
    const row = document.createElement('div');
    row.className = 'duel-scoreboard-row' + (i === 0 && !isDQ ? ' winner' : '');
    if (isDQ) {
      row.style.opacity = '0.5';
      row.innerHTML = '<span class="duel-rank">' + (i + 1) + '</span>'
        + '<span class="duel-score-name">' + esc(p.name) + '</span>'
        + '<span style="font-size:0.75rem;color:#e74c3c;min-width:3.75rem;text-align:right;">DQ</span>'
        + '<span style="font-size:0.75rem;color:var(--muted);">No tap</span>';
    } else {
      row.innerHTML = '<span class="duel-rank ' + rankClass + '">' + (i + 1) + '</span>'
        + '<span class="duel-score-name">' + esc(p.name) + '</span>'
        + '<span style="font-size:0.8rem;color:var(--muted);min-width:3.75rem;text-align:right;">' + sign + (absDiff / 1000).toFixed(2) + 's</span>'
        + '<span class="duel-score-taps">' + (p.tapMs / 1000).toFixed(2) + 's</span>';
    }
    listEl.appendChild(row);
  });
  const continueBtn = document.getElementById('duel-continue-btn');
  continueBtn.style.display = isHost ? '' : 'none';
  continueBtn.disabled = true;
  continueBtn.style.opacity = '0.4';
  setTimeout(() => { continueBtn.disabled = false; continueBtn.style.opacity = '1'; }, 3000);
}

window.duelContinue = async function() {
  closeDuelScore();
  // If no winner was ever finalized (stragglers), crown whoever submitted first
  if (isHost && !duelWinnerId) await finalizeDuelFallback();
  // Clean up duel node in Firebase — non-host players listen for removal
  if (db && roomCode) {
    remove(ref(db, `rooms/${roomCode}/duel`)).catch(() => {});
  }
  if (duelListenUnsub) { duelListenUnsub(); duelListenUnsub = null; }
  if (duelResultsUnsub) { duelResultsUnsub(); duelResultsUnsub = null; }
  duelStateVersion = 0;
  renderLobbyList(localPlayers);
  updateStartButton();
};
window.cancelDuelSetup = function() {
  closeDuelSetup();
  document.getElementById('duel-mode-overlay').classList.remove('show');
  set_firstPlayerOption(null);
  duelWinnerId = null;
  updateStartButton();
  renderLobbyList(localPlayers);
};

window.closeDuelScore = function() {
  document.getElementById('duel-score-overlay').classList.remove('show');
  if (duelResultsUnsub) { duelResultsUnsub(); duelResultsUnsub = null; }
};


// Setters so other modules can update this module's state
export function set_duelWinnerId(v) { return (duelWinnerId = v); }
export function set_duelListenUnsub(v) { return (duelListenUnsub = v); }
export function set_duelStateVersion(v) { return (duelStateVersion = v); }
export function set_duelResultsUnsub(v) { return (duelResultsUnsub = v); }
