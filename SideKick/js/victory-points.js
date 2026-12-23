// victory-points.js — Victory points entry, dials, calculator, VP ceremony
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { get, ref, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { avatarHTML } from './avatars-profile.js';
import { hideAllAwardOverlays, renderTimers, runCeremonyAsHost, set_timerRound, showGameOver, showWinnerToEveryone, sleepAbortable, SOLO_MS, timerRound, winnerShowsHere } from './timers-ceremony.js';
import { isCustomKbEnabled } from './keyboard.js';
import { speakText, startFireworksForCanvas, stopFireworks } from './effects.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { counterPoints } from './counters.js';
import { ceremonyAborted, currentRound, db, esc, featureAwardsEnabled, featureTimersEnabled, featureVPEnabled, isHost, localPlayers, myId, roomCode, roundsTotal, set_ceremonyAborted, t, timerCfg, vpHighestWins } from './main.js';

// ── VICTORY POINTS ENTRY ──────────────────────
let vpSubmitted = false;

let vpDialReady = false;

// One created player's row on the host's phone: face, name, points, Set (v579)
function standinRow(p, inputId, submit) {
  const row = document.createElement('div');
  row.className = 'vp-row';
  row.style.setProperty('--ring', /^#[0-9a-f]{3,8}$/i.test(p.color || '') ? p.color : '#7c5cbf');
  const name = esc(p.name || 'Player');
  row.innerHTML = '<span class="vp-row-face" aria-hidden="true">' + avatarHTML(esc(p.avatar || ''), 34) + '</span>'
    + '<span class="vp-row-name">' + name + '</span>'
    + '<input id="' + inputId + p.id + '" data-pid="' + p.id + '" maxlength="4" placeholder="0" aria-label="Points for ' + name + '">'
    // pointerdown: keep the field focused, so the number pad doesn't close and move the button mid-tap
    + '<button type="button" onpointerdown="event.preventDefault()" onclick="' + submit + '(\'' + p.id + '\')">' + esc(t('vpSet')) + '</button>';
  return row;
}
// While a created player's points are typed, keep that row above the number pad
let vpTypingTimer = null;
document.addEventListener('focusin', e => {
  const box = document.getElementById('vp-overlay');
  if (!box || !e.target.closest || !e.target.closest('#vp-standin-list')) return;
  clearTimeout(vpTypingTimer);
  const input = e.target;
  setTimeout(() => {
    if (document.activeElement !== input) return;
    const pad = document.getElementById('overlay-kb');
    const padH = pad && pad.style.display !== 'none' ? pad.offsetHeight : 0;
    box.style.setProperty('--vp-pad', padH + 'px');
    box.classList.add('vp-typing');
    const over = input.getBoundingClientRect().bottom + 16 - (box.getBoundingClientRect().bottom - padH);
    if (over > 0) box.scrollTop += over;
  }, 80);
});
document.addEventListener('focusout', e => {
  if (!e.target.closest || !e.target.closest('#vp-standin-list')) return;
  clearTimeout(vpTypingTimer);
  vpTypingTimer = setTimeout(() => {
    const box = document.getElementById('vp-overlay'), a = document.activeElement;
    if (box && !(a && a.closest && a.closest('#vp-standin-list'))) box.classList.remove('vp-typing');
  }, 260);
});
// "Waiting for others" only while somebody is still missing
function waitingMessage(ready) {
  const msg = document.querySelector('#vp-waiting-section .vp-submitted-msg');
  if (!msg) return;
  const all = localPlayers.length > 0 && localPlayers.every(p => ready[p.id]);
  msg.textContent = !all ? '✓ Score submitted! Waiting for others…' : isHost ? 'All the scores are in!' : 'All the scores are in! Waiting for the host…';
}

export function showVPEntryOverlay(room) {
  const overlay = document.getElementById('vp-overlay');
  if (!overlay) return;
  overlay.classList.add('show');
  vpSubmitted = false;

  // Reset submit button to end-game VP function
  const submitBtn = overlay.querySelector('.vp-submit-btn');
  if (submitBtn) submitBtn.setAttribute('onclick', 'submitVP()');
  // Reset title
  const titleEl = overlay.querySelector('.vp-overlay-title');
  const counted = counterPoints(myId); // from the Points counter, if the game had one
  if (titleEl) titleEl.textContent = counted == null ? 'Enter Your Points' : 'Check Your Points';

  const vpReady  = room.vpReady  || {};
  const vpScores = room.vpScores || {};
  const myReady  = vpReady[myId];

  const inputSection   = document.getElementById('vp-input-section');
  const waitingSection = document.getElementById('vp-waiting-section');

  if (myReady) {
    inputSection.style.display   = 'none';
    waitingSection.style.display = 'flex';
    vpDialReady = false;
  } else {
    inputSection.style.display   = '';
    waitingSection.style.display = 'none';
    if (!vpDialReady) {
      vpDialReset();
      vpDialInit();
      vpDialReady = true;
      if (counted != null) { vpDialValue = counted; vpDialUpdateDisplay(); }
    }
  }

  // Show back buttons for host only (input section or waiting section depending on state)
  const backBtnInput   = document.getElementById('vp-back-btn');
  const backBtnWaiting = document.getElementById('vp-back-btn-waiting');
  if (backBtnInput)   backBtnInput.style.display   = (isHost && !myReady) ? 'block' : 'none';
  if (backBtnWaiting) backBtnWaiting.style.display = (isHost && myReady)  ? 'block' : 'none';

  // Render waiting list
  const waitList = document.getElementById('vp-waiting-list');
  if (waitList) {
    waitList.innerHTML = '';
    localPlayers.forEach(p => {
      const ready = vpReady[p.id];
      const score = vpScores[p.id];
      const dotColor = p.color || 'var(--accent)';
      const div = document.createElement('div');
      div.className = 'vp-waiting-item';
      div.innerHTML = `
        <div class="vp-waiting-dot" style="background:${ready ? '#4ade80' : 'rgba(255,255,255,0.2)'}"></div>
        <span style="color:${ready ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.4)'}">
          ${esc(p.name)}${ready ? ' ✓' : ' (waiting…)'}
        </span>`;
      waitList.appendChild(div);
    });
  }

  // Host-only: enter VP scores for hosted (stand-in) players who have no device
  const siSection = document.getElementById('vp-standin-section');
  const siList = document.getElementById('vp-standin-list');
  if (siSection && siList) {
    const pending = (isHost && typeof localPlayers !== 'undefined')
      ? localPlayers.filter((p) => p && p.standin && !vpReady[p.id]) : [];
    const pendingIds = pending.map((p) => p.id).join(',');
    const typingHere = siList.contains(document.activeElement);
    if (!(typingHere && siList.dataset.pids === pendingIds)) {
      const stash = {};
      let focusPid = null;
      siList.querySelectorAll('input').forEach((inp) => {
        stash[inp.dataset.pid] = inp.value;
        if (inp === document.activeElement) focusPid = inp.dataset.pid;
      });
      siList.innerHTML = '';
      pending.forEach((p) => {
        siList.appendChild(standinRow(p, 'vp-score-', 'submitVPForStandin'));
        const n = counterPoints(p.id);
        if (n != null) siList.lastElementChild.querySelector('input').value = Math.max(0, n);
      });
      siList.querySelectorAll('input').forEach((inp) => {
        if (stash[inp.dataset.pid] != null) inp.value = stash[inp.dataset.pid];
        if (typeof isCustomKbEnabled === 'function' && isCustomKbEnabled()) {
          inp.setAttribute('readonly', 'readonly');
          inp.setAttribute('inputmode', 'none');
        } else {
          inp.setAttribute('inputmode', 'numeric');
        }
        if (inp.dataset.pid === focusPid) { try { inp.focus({ preventScroll: true }); } catch { try { inp.focus(); } catch {} } }
      });
      siList.dataset.pids = pendingIds;
    }
    siSection.style.display = pending.length ? 'flex' : 'none';
  }

  waitingMessage(vpReady);

  // Host sees Begin button once all ready
  const beginBtn = document.getElementById('vp-begin-btn');
  if (beginBtn && isHost) {
    // Reset onclick to end-game VP ceremony
    beginBtn.setAttribute('onclick', 'beginAfterVP()');
    const allReady = localPlayers.length > 0 && localPlayers.every(p => vpReady[p.id]);
    beginBtn.classList.toggle('show', allReady);
    // Update button text based on what's enabled
    if (featureAwardsEnabled) {
      beginBtn.textContent = '🏆 Begin Achievement Awards';
    } else {
      beginBtn.textContent = '🏆 Begin Victory Ceremony';
    }
  } else if (beginBtn && !isHost) {
    beginBtn.classList.remove('show');
  }
}

window.confirmVPBack = async function() {
  const confirmed = await showConfirm('Go back to room? Players won\'t be able to submit their Victory Points if you leave this screen.');
  if (confirmed) {
    document.getElementById('vp-overlay').classList.remove('show');
    if (db && roomCode) {
      update(ref(db, `rooms/${roomCode}`), { status: 'playing', vpScores: null, vpReady: null });
    }
  }
};

// ── VP ROTARY DIAL ──────────────────────────────
let vpDialValue = 0;
let vpDialDragging = false;
let vpDialLastAngle = 0;
let vpDialAccumulator = 0;

function vpDialInit() {
  const outer = document.getElementById('vp-dial-outer');
  const knob  = document.getElementById('vp-dial-knob');
  const valueEl = document.getElementById('vp-dial-value');
  const center = document.getElementById('vp-dial-center');
  if (!outer || !knob || !valueEl) return;

  vpDialValue = 0;
  vpDialUpdateDisplay();

  function getAngle(e) {
    const rect = outer.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return Math.atan2(clientY - cy, clientX - cx) * (180 / Math.PI);
  }

  function onStart(e) {
    e.preventDefault();
    vpDialDragging = true;
    vpDialLastAngle = getAngle(e);
    vpDialAccumulator = 0;
  }

  function onMove(e) {
    if (!vpDialDragging) return;
    e.preventDefault();
    const angle = getAngle(e);
    let delta = angle - vpDialLastAngle;

    // Handle wrap-around at ±180°
    if (delta > 180)  delta -= 360;
    if (delta < -180) delta += 360;

    vpDialLastAngle = angle;

    // Accumulate sub-degree movement — every 7.2 degrees = 1 point (50 per rotation)
    vpDialAccumulator += delta;
    const step = 7.2;
    if (vpDialAccumulator >= step) {
      const pts = Math.floor(vpDialAccumulator / step);
      vpDialValue += pts;
      vpDialAccumulator -= pts * step;
      vpDialUpdateDisplay();
      vpDialFeedback();
    } else if (vpDialAccumulator <= -step) {
      const pts = Math.ceil(vpDialAccumulator / step);
      vpDialValue += pts;
      vpDialAccumulator -= pts * step;
      vpDialUpdateDisplay();
      vpDialFeedback();
    }
  }

  function onEnd() {
    vpDialDragging = false;
    vpDialAccumulator = 0;
  }

  outer.addEventListener('mousedown', onStart);
  outer.addEventListener('touchstart', onStart, { passive: false });
  window.addEventListener('mousemove', onMove);
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('mouseup', onEnd);
  window.addEventListener('touchend', onEnd);

  // OK button submits
  if (center) {
    center.addEventListener('click', () => {
      if (vpDialValue !== 0 || document.getElementById('vp-input-section').style.display !== 'none') {
        window.submitVP();
      }
    });
  }
}

function vpDialUpdateDisplay() {
  const valueEl = document.getElementById('vp-dial-value');
  const knob = document.getElementById('vp-dial-knob');
  if (!valueEl) return;

  // Update value text
  valueEl.textContent = (vpDialValue >= 0 ? '+' : '') + vpDialValue;
  valueEl.style.color = vpDialValue > 0 ? '#4ade80' : vpDialValue < 0 ? '#e74c3c' : '#fff';

  // Rotate knob around the track
  // Knob is 2.375rem, top:-1.1875rem ▶ knob center at outer circle top edge (y=0)
  // Outer circle center at y=110 ▶ transform-origin Y = 110 - (-19) = 8.0625rem
  const angle = vpDialValue * 7.2; // 7.2 degrees per point (50 per rotation)
  knob.style.transform = `translateX(-50%) rotate(${angle}deg)`;
  knob.style.transformOrigin = '50% 8.0625rem';
}

function vpDialFeedback() {
  // Mobile: short vibrate. Desktop: short click sound.
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
    haptic(5);
  } else {
    vpDialClick();
  }
}

let _vpDialAudioCtx = null;
function vpDialClick() {
  try {
    if (!_vpDialAudioCtx) _vpDialAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const ctx = _vpDialAudioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.04);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.05);
  } catch {}
}

// Reset dial when VP overlay opens
function vpDialReset() {
  vpDialValue = 0;
  vpDialUpdateDisplay();
  vpCalcReset();
  const inputSection = document.getElementById('vp-input-section');
  const waitSection  = document.getElementById('vp-waiting-section');
  if (inputSection) inputSection.style.display = '';
  if (waitSection)  waitSection.style.display  = 'none';
}

// ── VP CALCULATOR (tally up points, then send the total to the dial) ──
let vpCalcCur = '0';
let vpCalcPrev = null;
let vpCalcOp = null;
let vpCalcFresh = true;

function vpCalcRender() {
  const el = document.getElementById('vp-calc-display');
  if (el) el.textContent = vpCalcCur;
}
function vpCalcReset() {
  vpCalcCur = '0'; vpCalcPrev = null; vpCalcOp = null; vpCalcFresh = true;
  vpCalcRender();
}
function vpCalcFormat(v) {
  if (!isFinite(v)) return 'Error';
  let s = String(Math.round(v * 10000) / 10000);
  if (s.length > 12) s = v.toExponential(5);
  return s;
}
function vpCalcCompute(a, b, op) {
  if (op === '+') return a + b;
  if (op === '-') return a - b;
  if (op === '*') return a * b;
  if (op === '/') return b === 0 ? NaN : a / b;
  return b;
}
window.toggleVPCalc = function() {
  const p = document.getElementById('vp-calc-panel');
  if (p) p.classList.toggle('show');
  try { haptic(5); } catch {}
};
window.vpCalcDigit = function(d) {
  if (vpCalcCur === 'Error' || vpCalcFresh || vpCalcCur === '0') { vpCalcCur = d; vpCalcFresh = false; }
  else if (vpCalcCur.replace(/[-.]/g, '').length < 9) { vpCalcCur += d; }
  vpCalcRender();
};
window.vpCalcDot = function() {
  if (vpCalcCur === 'Error' || vpCalcFresh) { vpCalcCur = '0.'; vpCalcFresh = false; }
  else if (vpCalcCur.indexOf('.') === -1) { vpCalcCur += '.'; }
  vpCalcRender();
};
window.vpCalcOp = function(op) {
  const v = parseFloat(vpCalcCur);
  if (vpCalcPrev !== null && vpCalcOp && !vpCalcFresh) {
    const r = vpCalcCompute(vpCalcPrev, isNaN(v) ? 0 : v, vpCalcOp);
    vpCalcPrev = (r !== r || !isFinite(r)) ? null : r;
    vpCalcCur = vpCalcFormat(r);
  } else if (!isNaN(v)) {
    vpCalcPrev = v;
  }
  vpCalcOp = op; vpCalcFresh = true;
  vpCalcRender();
};
window.vpCalcEq = function() {
  if (vpCalcPrev === null || !vpCalcOp) return;
  const v = parseFloat(vpCalcCur);
  const r = vpCalcCompute(vpCalcPrev, isNaN(v) ? 0 : v, vpCalcOp);
  vpCalcCur = vpCalcFormat(r);
  vpCalcPrev = null; vpCalcOp = null; vpCalcFresh = true;
  vpCalcRender();
};
window.vpCalcClear = function() { vpCalcReset(); };
window.vpCalcBack = function() {
  if (vpCalcCur === 'Error' || vpCalcFresh) { vpCalcReset(); return; }
  vpCalcCur = vpCalcCur.slice(0, -1);
  if (vpCalcCur === '' || vpCalcCur === '-') vpCalcCur = '0';
  vpCalcRender();
};
window.vpCalcNeg = function() {
  if (vpCalcCur === 'Error' || vpCalcCur === '0') return;
  vpCalcCur = vpCalcCur.charAt(0) === '-' ? vpCalcCur.slice(1) : '-' + vpCalcCur;
  vpCalcRender();
};
window.vpCalcToDial = function() {
  const v = parseFloat(vpCalcCur);
  if (isNaN(v) || !isFinite(v)) return;
  vpDialValue = Math.round(v);
  vpDialUpdateDisplay();
  try { haptic(10); } catch {}
};

window.submitVP = async function() {
  if (!db || !roomCode) return;
  const val = vpDialValue;
  const updates = {};
  updates[`rooms/${roomCode}/vpScores/${myId}`]  = val;
  updates[`rooms/${roomCode}/vpReady/${myId}`]   = true;
  await update(ref(db), updates);
  document.getElementById('vp-input-section').style.display   = 'none';
  document.getElementById('vp-waiting-section').style.display = 'flex';
  vpSubmitted = true;
};

window.submitVPForStandin = async function(pid) {
  if (!db || !roomCode || !isHost || !pid) return;
  const inp = document.getElementById('vp-score-' + pid);
  let val = inp ? parseInt((inp.value || '').trim(), 10) : NaN;
  if (isNaN(val) || val < 0) val = 0;
  if (val > 9999) val = 9999;
  const updates = {};
  updates[`rooms/${roomCode}/vpScores/${pid}`] = val;
  updates[`rooms/${roomCode}/vpReady/${pid}`]   = true;
  await update(ref(db), updates);
  if (inp) { try { inp.blur(); } catch {} }
  haptic(10);
};

window.beginAfterVP = async function() {
  if (!db || !roomCode || !isHost) return;
  if (featureVPEnabled) {
    // Always run VP ceremony first when VP is enabled
    await update(ref(db, `rooms/${roomCode}`), { status: 'vp-ceremony', vpCeremonyStep: 'standby' });
    document.getElementById('vp-overlay').classList.remove('show');
    runVPCeremonyAsHost();
  } else if (featureAwardsEnabled) {
    await update(ref(db, `rooms/${roomCode}`), { status: 'ceremony', ceremonyStep: 'standby' });
    document.getElementById('vp-overlay').classList.remove('show');
    runCeremonyAsHost();
  } else {
    await update(ref(db, `rooms/${roomCode}`), { status: 'gameover' });
    document.getElementById('vp-overlay').classList.remove('show');
    showGameOver();
  }
};

// ── NUDGE DIAL ──────────────────────────────
function ndDialFormatTime(secs) {
  const neg = secs < 0 ? '-' : '';
  const abs = Math.abs(secs);
  if (abs < 60) return neg + abs + 's';
  const m = Math.floor(abs / 60);
  const s = abs % 60;
  return neg + (s > 0 ? m + 'm ' + s + 's' : m + 'm');
}

export function ndDialInit(outerId, knobId, valueId, hiddenId, initialSecs) {
  const outer = document.getElementById(outerId);
  const knob = document.getElementById(knobId);
  const valueEl = document.getElementById(valueId);
  const hidden = document.getElementById(hiddenId);
  if (!outer || !knob || !valueEl || !hidden) return;

  let val = Math.max(0, Math.min(3600, parseInt(hidden.value) || initialSecs || 60));
  let dragging = false;
  let lastAngle = 0;
  let accumulator = 0;

  function updateDisplay() {
    valueEl.textContent = ndDialFormatTime(val);
    valueEl.style.color = val > 0 ? 'var(--accent)' : '#666';
    const angle = (val - 60) * 12;
    knob.style.transform = 'translateX(-50%) rotate(' + angle + 'deg)';
    knob.style.transformOrigin = '50% 6.3125rem';
  }

  function getAngle(e) {
    const rect = outer.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return Math.atan2(clientY - cy, clientX - cx) * (180 / Math.PI);
  }

  function onStart(e) {
    e.preventDefault();
    e.stopPropagation();
    dragging = true;
    lastAngle = getAngle(e);
    accumulator = 0;
  }

  function onMove(e) {
    if (!dragging) return;
    e.preventDefault();
    const angle = getAngle(e);
    let delta = angle - lastAngle;
    if (delta > 180)  delta -= 360;
    if (delta < -180) delta += 360;
    lastAngle = angle;
    accumulator += delta;
    const step = 60;
    if (accumulator >= step) {
      const ticks = Math.floor(accumulator / step);
      val = Math.min(3600, val + ticks * 5);
      accumulator -= ticks * step;
      hidden.value = val;
      updateDisplay();
      ndDialFeedback();
    } else if (accumulator <= -step) {
      const ticks = Math.floor(accumulator / -step);
      val = Math.max(0, val - ticks * 5);
      accumulator += ticks * step;
      hidden.value = val;
      updateDisplay();
      ndDialFeedback();
    }
  }

  function onEnd() {
    dragging = false;
    accumulator = 0;
  }

  // Clear any previous listeners by removing and re-adding
  outer.removeEventListener('mousedown', outer._ndDown);
  outer.removeEventListener('touchstart', outer._ndDown);
  knob.removeEventListener('mousedown', knob._ndDown);
  knob.removeEventListener('touchstart', knob._ndDown);

  outer._ndDown = onStart;
  knob._ndDown = onStart;
  outer.addEventListener('mousedown', onStart);
  outer.addEventListener('touchstart', onStart, { passive: false });
  knob.addEventListener('mousedown', onStart);
  knob.addEventListener('touchstart', onStart, { passive: false });
  window.addEventListener('mousemove', onMove);
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('mouseup', onEnd);
  window.addEventListener('touchend', onEnd);

  updateDisplay();
}

let _ndDialAudioCtx = null;
function ndDialFeedback() {
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
    haptic(5);
  } else {
    try {
      if (!_ndDialAudioCtx) _ndDialAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = _ndDialAudioCtx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.04);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.05);
    } catch {}
  }
}

// ── ROUNDS DIAL ──────────────────────────────
export function rdDialInit(outerId, knobId, valueId, hiddenId, initialVal) {
  const outer = document.getElementById(outerId);
  const knob = document.getElementById(knobId);
  const valueEl = document.getElementById(valueId);
  const hidden = document.getElementById(hiddenId);
  if (!outer || !knob || !valueEl || !hidden) return;

  const defaultVal = 3;
  let val = Math.max(1, Math.min(99, parseInt(hidden.value) || initialVal || defaultVal));
  let dragging = false;
  let lastAngle = 0;
  let accumulator = 0;

  function updateDisplay() {
    valueEl.textContent = val;
    const angle = (val - defaultVal) * 30;
    knob.style.transform = 'translateX(-50%) rotate(' + angle + 'deg)';
    knob.style.transformOrigin = '50% 6.3125rem';
  }

  function getAngle(e) {
    const rect = outer.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return Math.atan2(clientY - cy, clientX - cx) * (180 / Math.PI);
  }

  function onStart(e) {
    e.preventDefault();
    e.stopPropagation();
    dragging = true;
    lastAngle = getAngle(e);
    accumulator = 0;
  }

  function onMove(e) {
    if (!dragging) return;
    e.preventDefault();
    const angle = getAngle(e);
    let delta = angle - lastAngle;
    if (delta > 180)  delta -= 360;
    if (delta < -180) delta += 360;
    lastAngle = angle;
    accumulator += delta;
    const step = 30;
    if (accumulator >= step) {
      val = Math.min(99, val + 1);
      accumulator -= step;
      hidden.value = val;
      updateDisplay();
      ndDialFeedback();
    } else if (accumulator <= -step) {
      val = Math.max(1, val - 1);
      accumulator += step;
      hidden.value = val;
      updateDisplay();
      ndDialFeedback();
    }
  }

  function onEnd() {
    dragging = false;
    accumulator = 0;
  }

  outer.removeEventListener('mousedown', outer._rdDown);
  outer.removeEventListener('touchstart', outer._rdDown);
  knob.removeEventListener('mousedown', knob._rdDown);
  knob.removeEventListener('touchstart', knob._rdDown);

  outer._rdDown = onStart;
  knob._rdDown = onStart;
  outer.addEventListener('mousedown', onStart);
  outer.addEventListener('touchstart', onStart, { passive: false });
  knob.addEventListener('mousedown', onStart);
  knob.addEventListener('touchstart', onStart, { passive: false });
  window.addEventListener('mousemove', onMove);
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('mouseup', onEnd);
  window.addEventListener('touchend', onEnd);

  updateDisplay();
}

// ── PER-ROUND VP ENTRY (Rounds + VP combined) ─────
let roundVPSubmitted = false;

export function showRoundVPEntryOverlay(room) {
  const overlay = document.getElementById('vp-overlay');
  if (!overlay) return;
  overlay.classList.add('show');
  roundVPSubmitted = false;

  // Update title to show round number
  const titleEl = overlay.querySelector('.vp-overlay-title');
  if (titleEl) titleEl.textContent = `Round ${currentRound} — Enter Your Points`;

  // Swap submit button to round VP function
  const submitBtn = overlay.querySelector('.vp-submit-btn');
  if (submitBtn) submitBtn.setAttribute('onclick', 'submitRoundVP()');

  const vpRoundReady  = room.vpRoundReady  || {};
  const myReady  = vpRoundReady[myId];

  const inputSection   = document.getElementById('vp-input-section');
  const waitingSection = document.getElementById('vp-waiting-section');

  if (myReady) {
    inputSection.style.display   = 'none';
    waitingSection.style.display = 'flex';
    vpDialReady = false;
  } else {
    inputSection.style.display   = '';
    waitingSection.style.display = 'none';
    if (!vpDialReady) {
      vpDialReset();
      vpDialInit();
      vpDialReady = true;
    }
  }

  // Show back buttons for host only (input section or waiting section depending on state)
  const backBtnInput   = document.getElementById('vp-back-btn');
  const backBtnWaiting = document.getElementById('vp-back-btn-waiting');
  if (backBtnInput)   backBtnInput.style.display   = (isHost && !myReady) ? 'block' : 'none';
  if (backBtnWaiting) backBtnWaiting.style.display = (isHost && myReady)  ? 'block' : 'none';

  // Render waiting list
  const waitList = document.getElementById('vp-waiting-list');
  if (waitList) {
    waitList.innerHTML = '';
    localPlayers.forEach(p => {
      const ready = vpRoundReady[p.id];
      const dotColor = p.color || 'var(--accent)';
      const div = document.createElement('div');
      div.className = 'vp-waiting-item';
      div.innerHTML = `
        <div class="vp-waiting-dot" style="background:${ready ? '#4ade80' : 'rgba(255,255,255,0.2)'}"></div>
        <span style="color:${ready ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.4)'}">
          ${esc(p.name)}${ready ? ' ✓' : ' (waiting…)'}
        </span>`;
      waitList.appendChild(div);
    });
  }

  // Host-only: enter round VP scores for hosted (stand-in) players who have no device
  const siSection = document.getElementById('vp-standin-section');
  const siList = document.getElementById('vp-standin-list');
  if (siSection && siList) {
    const pending = (isHost && typeof localPlayers !== 'undefined')
      ? localPlayers.filter((p) => p && p.standin && !vpRoundReady[p.id]) : [];
    const pendingIds = pending.map((p) => p.id).join(',');
    const typingHere = siList.contains(document.activeElement);
    if (!(typingHere && siList.dataset.pids === pendingIds)) {
      const stash = {};
      let focusPid = null;
      siList.querySelectorAll('input').forEach((inp) => {
        stash[inp.dataset.pid] = inp.value;
        if (inp === document.activeElement) focusPid = inp.dataset.pid;
      });
      siList.innerHTML = '';
      pending.forEach((p) => {
        siList.appendChild(standinRow(p, 'vp-round-score-', 'submitRoundVPForStandin'));
      });
      siList.querySelectorAll('input').forEach((inp) => {
        if (stash[inp.dataset.pid] != null) inp.value = stash[inp.dataset.pid];
        if (typeof isCustomKbEnabled === 'function' && isCustomKbEnabled()) {
          inp.setAttribute('readonly', 'readonly');
          inp.setAttribute('inputmode', 'none');
        } else {
          inp.setAttribute('inputmode', 'numeric');
        }
        if (inp.dataset.pid === focusPid) { try { inp.focus({ preventScroll: true }); } catch { try { inp.focus(); } catch {} } }
      });
      siList.dataset.pids = pendingIds;
    }
    // Show if there are pending standin players
    siSection.style.display = pending.length ? 'flex' : 'none';
  }

  waitingMessage(vpRoundReady);

  // Host sees "Next Round" or "Final Results" button once all ready
  const beginBtn = document.getElementById('vp-begin-btn');
  if (beginBtn && isHost) {
    const allReady = localPlayers.length > 0 && localPlayers.every(p => vpRoundReady[p.id]);
    beginBtn.classList.toggle('show', allReady);
    const isFinalRound = currentRound >= roundsTotal;
    beginBtn.textContent = isFinalRound ? '🏆 Final Results' : '➡ Next Round';
    beginBtn.onclick = isFinalRound ? () => nextRoundAfterVP(true) : () => nextRoundAfterVP(false);
  } else if (beginBtn && !isHost) {
    beginBtn.classList.remove('show');
  }
}

window.submitRoundVP = async function() {
  if (!db || !roomCode) return;
  const val = vpDialValue;
  const updates = {};
  updates[`rooms/${roomCode}/vpRoundDraft/${myId}`] = val;
  updates[`rooms/${roomCode}/vpRoundReady/${myId}`]  = true;
  await update(ref(db), updates);
  document.getElementById('vp-input-section').style.display   = 'none';
  document.getElementById('vp-waiting-section').style.display = 'flex';
  roundVPSubmitted = true;
  // Show standin section for additional created players after host submits their score
  const siSection = document.getElementById('vp-standin-section');
  if (siSection) {
    const pending = (isHost && typeof localPlayers !== 'undefined')
      ? localPlayers.filter((p) => p && p.standin && !vpRoundReady[p.id]) : [];
    siSection.style.display = pending.length ? 'flex' : 'none';
  }
};
window.submitRoundVPForStandin = async function(pid) {
  if (!db || !roomCode || !isHost || !pid) return;
  const inp = document.getElementById('vp-round-score-' + pid);
  let val = inp ? parseInt((inp.value || '').trim(), 10) : NaN;
  if (isNaN(val) || val < 0) val = 0;
  if (val > 9999) val = 9999;
  const updates = {};
  updates[`rooms/${roomCode}/vpRoundDraft/${pid}`] = val;
  updates[`rooms/${roomCode}/vpRoundReady/${pid}`]   = true;
  await update(ref(db), updates);
  // Remove the submitted player's row
  const row = inp ? inp.closest('div') : null;
  if (row) row.remove();
  // Hide section if no more pending standins
  const siSection = document.getElementById('vp-standin-section');
  const siList = document.getElementById('vp-standin-list');
  if (siSection && siList) {
    const remaining = siList.querySelectorAll('input').length;
    siSection.style.display = remaining > 0 ? 'flex' : 'none';
  }
  if (inp) { try { inp.blur(); } catch {} }
  haptic(10);
};

window.nextRoundAfterVP = async function(isFinalRound) {
  if (!db || !roomCode || !isHost) return;

  // Collect all round scores from Firebase
  const snap = await get(ref(db, `rooms/${roomCode}`));
  if (!snap.exists()) return;
  const room = snap.val();
  const vpRoundDraft = room.vpRoundDraft || {};

  // Save this round's scores into vpRoundScores/{roundNumber}
  const updates = {};
  updates[`rooms/${roomCode}/vpRoundScores/${currentRound}`] = vpRoundDraft;
  updates[`rooms/${roomCode}/vpRoundReady`] = null;
  updates[`rooms/${roomCode}/vpRoundDraft`] = null;

  if (isFinalRound) {
    // Compute final VP totals from all rounds
    const roundScores = room.vpRoundScores || {};
    // Include the round we just saved
    roundScores[currentRound] = vpRoundDraft;

    const finalScores = {};
    localPlayers.forEach(p => { finalScores[p.id] = 0; });
    Object.values(roundScores).forEach(roundData => {
      Object.entries(roundData).forEach(([pid, score]) => {
        if (finalScores[pid] == null) finalScores[pid] = 0;
        finalScores[pid] += (parseInt(score) || 0);
      });
    });

    // Write final totals to vpScores and transition to ceremony
    updates[`rooms/${roomCode}/vpScores`] = finalScores;
    updates[`rooms/${roomCode}/vpReady`] = null;
    updates[`rooms/${roomCode}/status`] = featureAwardsEnabled ? 'ceremony' : (featureVPEnabled ? 'vp-ceremony' : 'gameover');
    if (!featureAwardsEnabled) {
      updates[`rooms/${roomCode}/vpCeremonyStep`] = 'standby';
    } else {
      updates[`rooms/${roomCode}/ceremonyStep`] = 'standby';
    }

    await update(ref(db), updates);
    document.getElementById('vp-overlay').classList.remove('show');

    if (featureAwardsEnabled) {
      runCeremonyAsHost();
    } else {
      runVPCeremonyAsHost();
    }
  } else {
    // Advance to next round
    const nextRound = currentRound + 1;
    updates[`rooms/${roomCode}/currentRound`] = nextRound;
    updates[`rooms/${roomCode}/status`] = 'playing';

    // Reset round timer if Timers feature is on
    if (featureTimersEnabled && timerCfg.round) {
      set_timerRound(0);
      updates[`rooms/${roomCode}/timerRound`] = 0;
      renderTimers();
    }

    await update(ref(db), updates);
    document.getElementById('vp-overlay').classList.remove('show');
  }
};

// ── VP-ONLY CEREMONY ──────────────────────────────
export async function runVPCeremonyAsHost() {
  if (!db || !roomCode) return;
  set_ceremonyAborted(false);
  const snap = await get(ref(db, `rooms/${roomCode}`));
  if (!snap.exists()) return;
  const room = snap.val();
  const players = buildOrderedPlayers(room.players || {});
  const vpScores = room.vpScores || {};

  // Sort players by VP (highest or lowest wins)
  const sorted = players
    .map(p => ({ ...p, vp: vpScores[p.id] ?? 0 }))
    .sort((a, b) => vpHighestWins ? (b.vp - a.vp) : (a.vp - b.vp));

  if (sorted.length === 0) {
    await update(ref(db, `rooms/${roomCode}`), { status: 'gameover', vpCeremonyStep: 'gameover' });
    return;
  }

  const winner = sorted[0];

  // Phase 1: Standby — "And the winner is..."
  await update(ref(db, `rooms/${roomCode}`), {
    vpCeremonyStep: 'announce',
    vpCeremonyWinner: {
      name: winner.name, color: winner.color || '#7c3aed', id: winner.id
    }
  });
  speakText('And the winner is...');
  await sleepAbortable(4500);
  if (ceremonyAborted) return;

  // Phase 2: Reveal — show winner name + fireworks
  // The winner's phone goes off alone, then everyone sees who it was (v580)
  await update(ref(db, `rooms/${roomCode}`), { vpCeremonyStep: 'reveal' });
  await sleepAbortable(SOLO_MS);
  if (ceremonyAborted) return;
  await update(ref(db, `rooms/${roomCode}`), { vpCeremonyStep: 'reveal-all' });
  speakText('Player ' + (players.findIndex(p => p.id === winner.id) + 1) + '! ' + winner.name);
  await sleepAbortable(4000);
  if (ceremonyAborted) return;

  // Phase 3: Rankings board — stays until host closes
  await update(ref(db, `rooms/${roomCode}`), {
    vpCeremonyStep: 'rankings',
    vpCeremonyRankings: sorted.map((p, i) => ({
      place: i + 1, name: p.name, color: p.color || 'var(--accent)',
      avatar: p.avatar || '👤', vp: p.vp
    }))
  });
  // No auto-transition — host clicks Done to end game
}

// Handle VP ceremony state on non-host devices
export function handleVPCeremonyState(room) {
  const step = room.vpCeremonyStep || 'standby';
  const winner = room.vpCeremonyWinner || null;
  const rankings = room.vpCeremonyRankings || [];

  if (step === 'gameover') {
    hideAllAwardOverlays();
    showGameOver();
    return;
  }

  if (step === 'standby' || step === 'announce') {
    hideAllAwardOverlays();
    showVPStandby(step === 'announce');
    return;
  }

  if (step === 'reveal-all' && winner) {
    if (winnerShowsHere(room, winner.id)) {
      if (document.getElementById('vp-reveal-winner').classList.contains('show')) return; // already going off
      hideAllAwardOverlays();
      showVPWinnerReveal(winner);
      return;
    }
    const pts = Number((room.vpScores || {})[winner.id]) || 0;
    showWinnerToEveryone(room, winner, 'The winner is', pts + (pts === 1 ? ' point' : ' points'));
    return;
  }

  if (step === 'reveal' && winner) {
    hideAllAwardOverlays();
    if (winnerShowsHere(room, winner.id)) {
      showVPWinnerReveal(winner);
    } else {
      // Non-winners: black out whatever screen is currently active
      const sa = document.querySelector('.screen.active');
      if (sa) {
        sa.classList.add('vp-ceremony-blackout');
        sa.style.zIndex = '8000';
        sa.style.background = '#000';
        sa.querySelectorAll(':scope > *').forEach(ch => {
          ch.style.setProperty('display', 'none', 'important');
          ch.style.setProperty('visibility', 'hidden', 'important');
          ch.style.setProperty('opacity', '0', 'important');
        });
      }
      // Full-screen black cover on <html> to avoid body stacking issues
      let cover = document.getElementById('vp-blackout-cover');
      if (!cover) {
        cover = document.createElement('div');
        cover.id = 'vp-blackout-cover';
        cover.className = 'vp-blackout-cover';
        document.documentElement.appendChild(cover);
      }
    }
    return;
  }

  if (step === 'rankings' && rankings.length > 0) {
    hideAllAwardOverlays();
    showVPRankings(rankings);
    return;
  }
}

function showVPStandby(announcing) {
  const el = document.getElementById('vp-standby');
  const txt = document.getElementById('vp-standby-text');
  const skipBtn = document.getElementById('vp-skip-btn');
  if (txt) {
    txt.textContent = announcing ? 'And the winner is...' : 'Victory Ceremony';
    if (announcing) {
      txt.style.animation = 'vpPulse 1.2s ease-in-out infinite alternate';
    } else {
      txt.style.animation = '';
    }
  }
  if (skipBtn) skipBtn.style.display = isHost ? 'block' : 'none';
  el.classList.add('show');
}

function showVPWinnerReveal(winner) {
  const reveal = document.getElementById('vp-reveal-winner');
  // A created player's win shows on the host's phone, so it can't say "you"
  const flash = reveal.querySelector('.vp-win-flash');
  if (flash) flash.textContent = winner.id === myId ? '🎉 YOU WIN! 🎉' : '🎉 WINNER! 🎉';
  const nameEl = document.getElementById('vp-win-name');
  const numEl = document.getElementById('vp-win-num');
  const idx = localPlayers.findIndex(p => p.id === winner.id);
  if (nameEl) {
    nameEl.textContent = winner.name;
    nameEl.style.color = winner.color;
  }
  if (numEl) numEl.textContent = 'Player ' + (idx >= 0 ? idx + 1 : '?');
  // Light up the entire background with winner's color
  reveal.style.background = `radial-gradient(ellipse at center, ${winner.color}cc 0%, ${winner.color}55 35%, ${winner.color}18 60%, #050510 100%)`;
  // Hide game UI behind the overlay
  const sa = document.querySelector('.screen.active');
  if (sa) {
    sa.classList.add('vp-ceremony-blackout');
    sa.style.zIndex = '0';
    sa.style.background = '#000';
    sa.querySelectorAll(':scope > *').forEach(ch => {
      ch.style.setProperty('display', 'none', 'important');
      ch.style.setProperty('visibility', 'hidden', 'important');
      ch.style.setProperty('opacity', '0', 'important');
    });
  }
  reveal.classList.add('show');
  startFireworksForCanvas('vp-canvas-winner', winner.color, true);
}

function showVPRankings(rankings) {
  const el = document.getElementById('vp-rankings');
  const list = document.getElementById('vp-rankings-list');
  if (!list) return;
  list.innerHTML = '';
  const medals = ['🥇', '🥈', '🥉'];
  const placeLabels = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
  rankings.forEach((p, i) => {
    const div = document.createElement('div');
    div.className = 'vp-rankings-item';
    div.style.animationDelay = (i * 0.12) + 's';
    div.innerHTML = `
      <div class="vp-rankings-place">${medals[i] || placeLabels[i] || (i+1)+'th'}</div>
      <div class="vp-rankings-avatar" style="border-color:${p.color};">${avatarHTML(p.avatar, 28)}</div>
      <div class="vp-rankings-name" style="color:${p.color};">${esc(p.name)}</div>
      <div class="vp-rankings-score">${p.vp} pt${p.vp !== 1 ? 's' : ''}</div>`;
    list.appendChild(div);
  });
  const closeBtn = document.getElementById('vp-rankings-close');
  const waitMsg = document.getElementById('vp-rankings-wait');
  if (closeBtn) closeBtn.style.display = isHost ? 'block' : 'none';
  if (waitMsg) waitMsg.style.display = isHost ? 'none' : 'block';
  el.classList.add('show');
}

window.skipVPCeremony = async function() {
  if (!db || !roomCode || !isHost) return;
  set_ceremonyAborted(true);
  window.speechSynthesis && window.speechSynthesis.cancel();
  stopFireworks();
  await update(ref(db, `rooms/${roomCode}`), { status: 'gameover', vpCeremonyStep: 'gameover' });
};

window.closeVPRankings = async function() {
  if (!db || !roomCode || !isHost) return;
  hideAllAwardOverlays();
  if (featureAwardsEnabled) {
    // After VP ceremony, run Awards ceremony
    await update(ref(db, `rooms/${roomCode}`), { status: 'ceremony', ceremonyStep: 'standby' });
    runCeremonyAsHost();
  } else {
    await update(ref(db, `rooms/${roomCode}`), { status: 'gameover', vpCeremonyStep: 'gameover' });
  }
};
