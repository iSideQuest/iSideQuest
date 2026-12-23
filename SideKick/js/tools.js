// tools.js — Tools: RNG, timers, score tracker, player picker, tutorial, shared reveal
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { playBuzzerSound } from './sound.js?v=346';
import { ref, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { drawDie, isDie, stopThrow, throwDie } from './dice-throw.js';
import { isCustomKbEnabled } from './keyboard.js';
import { db, esc, isHost, localPlayers, roomCode } from './main.js';

// ── TOOLS ────────────────────────────────────────
// Reachable from the home screen card and from the in-game host menu (Tools).
// Timers is a placeholder for now;
// Random Number is fully functional.
const TOOL_LABELS = {
  timers: 'Timers',
  picker: 'Random Player Picker',
  score: 'Score Tracker'
};

let toolsSource = 'host'; // 'host' or 'home'

window.openToolsOverlay = function(fromHome) {
  toolsSource = fromHome ? 'home' : 'host';
  // From Profile: a full screen with a back arrow. During a game: a pop-up with an ✕ (v599)
  const o = document.getElementById('tools-overlay');
  o.classList.toggle('tools-full', !!fromHome);
  document.getElementById('tools-exit')?.setAttribute('aria-label', fromHome ? 'Back' : 'Close');
  o.classList.add('show');
};
window.closeToolsOverlay = function() {
  document.getElementById('tools-overlay').classList.remove('show');
  if (toolsSource === 'host' && typeof roomCode !== 'undefined' && roomCode) openHostCrownMenu();
};
// Re-show the Tools list when a tool is closed from the home/profile context;
// in-game closes just reveal the underlying screen as before.
export function backToToolsIfHome() {
  try {
    if (typeof toolsSource !== 'undefined' && toolsSource === 'home') {
      document.getElementById('tools-overlay').classList.add('show');
    }
  } catch {}
}

// ── SHARED TOOL REVEAL: host RNG / picker results shown on every screen ──
let _revealTimer = null;
window.showSharedReveal = function(text, sub, sr) {
  const overlay = document.getElementById('shared-reveal-overlay');
  if (!overlay) return;
  // The host rolled a die: throw the same one here
  if (sr && sr.die && isDie(Number(sr.die), Number(text))) {
    if (_revealTimer) clearTimeout(_revealTimer);
    overlay.style.display = 'none';
    throwDie(Number(sr.die), Number(text), { who: sub || '', hold: 900 });
    return;
  }
  const textEl = document.getElementById('shared-reveal-text');
  document.getElementById('shared-reveal-sub').textContent = sub || '';
  textEl.innerHTML = '';
  if (sr && Array.isArray(sr.teams) && sr.teams.length) {
    sr.teams.forEach((t, i) => {
      const color = (typeof TEAM_COLORS !== 'undefined' ? TEAM_COLORS : ['#fff'])[i % (typeof TEAM_COLORS !== 'undefined' ? TEAM_COLORS.length : 1)];
      const line = document.createElement('div');
      line.style.cssText = 'font-size:1.4rem;font-weight:900;margin:0.25rem 0;';
      line.style.color = color;
      line.textContent = 'Team ' + (i + 1) + ': ' + (t || []).join(', ');
      textEl.appendChild(line);
    });
  } else {
    textEl.textContent = text;
  }
  overlay.style.display = 'flex';
  haptic(15);
  if (_revealTimer) clearTimeout(_revealTimer);
  _revealTimer = setTimeout(() => { overlay.style.display = 'none'; }, 3000);
};
export function broadcastSharedReveal(text, sub, extra) {
  if (!db || !roomCode || !isHost) return;
  try {
    const payload = Object.assign({ text: String(text), sub: String(sub || ''), at: Date.now() }, extra || {});
    update(ref(db, `rooms/${roomCode}`), { sharedReveal: payload }).catch(() => {});
  } catch {}
}

// ── TUTORIAL OVERLAY ──
let tutorialSlide = 0;
let tutorialSwipeX = 0;
let tutorialSwiping = false;

function tutorialUpdateDots() {
  const dots = document.querySelectorAll('#tutorial-dots .tutorial-dot');
  dots.forEach((d, i) => d.classList.toggle('active', i === tutorialSlide));
  const prev = document.getElementById('tutorial-prev');
  const next = document.getElementById('tutorial-next');
  if (prev) prev.style.visibility = tutorialSlide === 0 ? 'hidden' : 'visible';
  if (next) next.innerHTML = tutorialSlide === dots.length - 1 ? 'Done ✓' : 'Next <span class="play-tri">▶</span>';
}

function tutorialGoTo(idx) {
  const vp = document.getElementById('tutorial-viewport');
  const slides = vp.querySelectorAll('.tutorial-slide');
  tutorialSlide = Math.max(0, Math.min(idx, slides.length - 1));
  vp.scrollTo({ left: tutorialSlide * vp.clientWidth, behavior: 'smooth' });
  tutorialUpdateDots();
}

window.openTutorial = function() {
  tutorialSlide = 0;
  const overlay = document.getElementById('tutorial-overlay');
  overlay.classList.add('show');
  // Build dots
  const vp = document.getElementById('tutorial-viewport');
  const count = vp.querySelectorAll('.tutorial-slide').length;
  const dotsEl = document.getElementById('tutorial-dots');
  dotsEl.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const dot = document.createElement('div');
    dot.className = 'tutorial-dot' + (i === 0 ? ' active' : '');
    dot.onclick = () => tutorialGoTo(i);
    dotsEl.appendChild(dot);
  }
  vp.scrollTo({ left: 0, behavior: 'instant' });
  tutorialUpdateDots();
  // Touch/swipe handling
  vp.ontouchstart = (e) => {
    tutorialSwipeX = e.touches[0].clientX;
    tutorialSwiping = true;
  };
  vp.ontouchend = (e) => {
    if (!tutorialSwiping) return;
    tutorialSwiping = false;
    const dx = e.changedTouches[0].clientX - tutorialSwipeX;
    if (Math.abs(dx) > 40) {
      if (dx < 0) tutorialGoTo(tutorialSlide + 1);
      else tutorialGoTo(tutorialSlide - 1);
    }
  };
  // Also update dots on manual scroll (for desktop mouse drag)
  vp.onscroll = () => {
    if (tutorialSwiping) return;
    const idx = Math.round(vp.scrollLeft / vp.clientWidth);
    if (idx !== tutorialSlide) { tutorialSlide = idx; tutorialUpdateDots(); }
  };
};

window.closeTutorial = function() {
  document.getElementById('tutorial-overlay').classList.remove('show');
};

window.tutorialNext = function() {
  const count = document.querySelectorAll('#tutorial-dots .tutorial-dot').length;
  if (tutorialSlide >= count - 1) { closeTutorial(); return; }
  tutorialGoTo(tutorialSlide + 1);
};

window.tutorialPrev = function() {
  tutorialGoTo(tutorialSlide - 1);
};

window.openTool = function(toolId) {
  // toolsSource stays as set by openToolsOverlay — opening a tool from the
  // home-context list must not flip it back to 'host'.
  // The full screen stays open under the tool's pop-up; the in-game pop-up makes way for it.
  if (toolsSource !== 'home') closeToolsOverlay();
  if (toolId === 'rng') {
    openRngOverlay();
    return;
  }
  if (toolId === 'timers') {
    openTimerOverlay();
    return;
  }
  if (toolId === 'picker') {
    openPickerOverlay();
    return;
  }
  if (toolId === 'score') {
    openScoreOverlay();
    return;
  }

  const label = TOOL_LABELS[toolId] || toolId;
  showAlert(label + ' is coming soon!');
};

// ── RANDOM NUMBER TOOL ───────────────────────────
window.openRngOverlay = function() {
  document.getElementById('rng-result-value').textContent = '—';
  document.getElementById('rng-result-sub').textContent = 'Roll a die or pick from a range';
  document.getElementById('rng-overlay').classList.add('show');
  const paint = () => document.querySelectorAll('#rng-overlay [data-die]').forEach(b => drawDie(b.querySelector('canvas'), Number(b.dataset.die)));
  paint();
  try { document.fonts.load('900 40px Inter').then(paint).catch(() => {}); } catch {}
};
window.closeRngOverlay = function() {
  stopThrow();
  document.getElementById('rng-overlay').classList.remove('show');
  backToToolsIfHome();
};

window.rollRangeNumber = function() {
  let min = parseInt(document.getElementById('rng-min').value);
  let max = parseInt(document.getElementById('rng-max').value);
  if (isNaN(min) || isNaN(max)) {
    document.getElementById('rng-result-value').textContent = '—';
    document.getElementById('rng-result-sub').textContent = 'Enter valid numbers for both fields';
    return;
  }
  if (min > max) { const t = min; min = max; max = t; }
  const result = Math.floor(Math.random() * (max - min + 1)) + min;
  document.getElementById('rng-result-value').textContent = result;
  document.getElementById('rng-result-sub').textContent = `Range ${min}–${max}`;
  broadcastSharedReveal(result, `Range ${min}–${max}`);
};

window.rollDie = function(sides) {
  const result = Math.floor(Math.random() * sides) + 1;
  const value = document.getElementById('rng-result-value'), sub = document.getElementById('rng-result-sub');
  const btns = document.querySelectorAll('#rng-overlay .dice-btn, #rng-overlay .skc-primary');
  const show = () => { value.textContent = result; sub.textContent = `d${sides} roll`; };
  value.textContent = sub.textContent = ' '; // the number pops up under the die, then here
  btns.forEach(b => { b.disabled = true; }); // one throw at a time
  throwDie(sides, result, { onDone: () => { show(); btns.forEach(b => { b.disabled = false; }); } });
  broadcastSharedReveal(result, `d${sides} roll`, { die: sides });
};

// ── TIMER TOOL ───────────────────────────────────
// Fully standalone — independent of the in-game turn/round/game timer
// system (timerCfg/timerInterval). Usable from the home screen or as a
// host overlay mid-game, with no effect on turn-taking whatsoever.
window.openTimerOverlay = function() {
  document.getElementById('timer-overlay').classList.add('show');
};
window.closeTimerOverlay = function() {
  document.getElementById('timer-overlay').classList.remove('show');
  backToToolsIfHome();
};

// ── SCORE TRACKER TOOL ─────────────────────────
// Device-local scoreboard: host (or anyone) adds player names, taps a name
// to add/subtract scores, and expands per-player history (oldest first).
const ST_LS_KEY = 'sk_score_tracker';
let stPlayers = [];
let stOpenId = null;
const stHistOpen = {};
function stLoad() {
  try { stPlayers = JSON.parse(localStorage.getItem(ST_LS_KEY) || '[]'); } catch { stPlayers = []; }
  if (!Array.isArray(stPlayers)) stPlayers = [];
}
function stSave() {
  try { localStorage.setItem(ST_LS_KEY, JSON.stringify(stPlayers)); } catch {}
}
function stTotal(p) {
  return p.entries.reduce((a, e) => a + (e.d || 0), 0);
}
function stFmtTime(at) {
  try { return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch { return ''; }
}
window.openScoreOverlay = function() {
  stLoad();
  stOpenId = null;
  document.getElementById('st-name-input').value = '';
  renderScoreTracker();
  document.getElementById('score-overlay').classList.add('show');
};
window.closeScoreOverlay = function() {
  document.getElementById('score-overlay').classList.remove('show');
  backToToolsIfHome();
};
window.stAddPlayer = function() {
  const input = document.getElementById('st-name-input');
  const name = (input.value || '').trim();
  if (!name) return;
  stPlayers.push({ id: 'stp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, entries: [] });
  input.value = '';
  stSave();
  renderScoreTracker();
  haptic(5);
};
window.stDeletePlayer = async function(id) {
  const p = stPlayers.find(x => x.id === id);
  if (!p) return;
  if (await showConfirm('Remove ' + p.name + ' from Score Tracker?')) {
    stPlayers = stPlayers.filter(x => x.id !== id);
    if (stOpenId === id) stOpenId = null;
    delete stHistOpen[id];
    stSave();
    renderScoreTracker();
  }
};
window.stToggleOpen = function(id) {
  stOpenId = (stOpenId === id) ? null : id;
  renderScoreTracker();
  haptic(3);
};
window.stToggleHist = function(id) {
  stHistOpen[id] = !stHistOpen[id];
  renderScoreTracker();
  haptic(3);
};
window.stAddDelta = function(id, delta) {
  const p = stPlayers.find(x => x.id === id);
  if (!p) return;
  p.entries.push({ d: delta, at: Date.now() });
  stSave();
  renderScoreTracker();
  haptic(5);
};
window.stCustom = function(id, sign) {
  const p = stPlayers.find(x => x.id === id);
  if (!p) return;
  const input = document.getElementById('st-amt-' + id);
  const val = parseInt(input ? input.value : '', 10);
  if (isNaN(val) || val === 0) return;
  p.entries.push({ d: sign * Math.abs(val), at: Date.now() });
  stSave();
  renderScoreTracker();
  haptic(5);
};
window.stSetTotal = function(id) {
  const p = stPlayers.find(x => x.id === id);
  if (!p) return;
  const input = document.getElementById('st-amt-' + id);
  const val = parseInt(input ? input.value : '', 10);
  if (isNaN(val)) return;
  const delta = val - stTotal(p);
  if (delta === 0) return;
  p.entries.push({ d: delta, at: Date.now() });
  stSave();
  renderScoreTracker();
  haptic(5);
};
function renderScoreTracker() {
  const list = document.getElementById('st-player-list');
  if (!list) return;
  if (!stPlayers.length) {
    list.innerHTML = '<div class="st-empty">No players yet — add one above!</div>';
    return;
  }
  list.innerHTML = '';
  stPlayers.forEach(p => {
    const total = stTotal(p);
    const open = stOpenId === p.id;
    const histOpen = !!stHistOpen[p.id];
    const card = document.createElement('div');
    card.className = 'st-player';
    let html = '<button class="st-head" onclick="stToggleOpen(\'' + p.id + '\')">'
      + '<span class="st-name">' + esc(p.name) + '</span>'
      + '<span class="st-total">' + total + '</span>'
      + '<span class="st-del" role="button" onclick="event.stopPropagation(); stDeletePlayer(\'' + p.id + '\')">×</span>'
      + '</button>';
    if (open) {
      html += '<div class="st-body">'
        + '<div class="st-chips">'
        + [1, 5, 10, -1, -5, -10].map(n => '<button class="st-chip" onclick="stAddDelta(\'' + p.id + '\',' + n + ')">' + (n > 0 ? '+' + n : n) + '</button>').join('')
        + '</div>'
        + '<div class="st-custom">'
        + '<input type="number" id="st-amt-' + p.id + '" placeholder="Amount"' + (isCustomKbEnabled() ? ' readonly inputmode="none"' : '') + '>'
        + '<button class="btn-primary btn-sm" style="width:auto;flex-shrink:0;" onclick="stCustom(\'' + p.id + '\',1)">Add</button>'
        + '<button class="btn-secondary btn-sm" style="width:auto;flex-shrink:0;" onclick="stCustom(\'' + p.id + '\',-1)">Sub</button>'
        + '<button class="btn-secondary btn-sm" style="width:auto;flex-shrink:0;" onclick="stSetTotal(\'' + p.id + '\')">Set</button>'
        + '</div>'
        + '<button class="st-hist-toggle" onclick="stToggleHist(\'' + p.id + '\')">' + (histOpen ? '▼' : '▲') + ' History</button>';
      if (histOpen) {
        html += '<div class="st-hist">';
        if (!p.entries.length) {
          html += '<div class="st-hist-empty">No scores yet</div>';
        } else {
          p.entries.forEach(e => {
            const d = e.d || 0;
            html += '<div class="st-hist-row"><span>' + (d > 0 ? '+' + d : '' + d) + '</span><span class="st-hist-time">' + esc(stFmtTime(e.at)) + '</span></div>';
          });
        }
        html += '</div>';
      }
      html += '<div class="st-foot-total">Total: ' + total + '</div>';
      html += '</div>';
    }
    card.innerHTML = html;
    list.appendChild(card);
  });
}

window.switchTimerTab = function(tab) {
  ['countdown','stopwatch','lap'].forEach(t => {
    document.getElementById('timer-tab-' + t).classList.toggle('active', t === tab);
    document.getElementById('timer-pane-' + t).classList.toggle('active', t === tab);
  });
};

function formatClock(totalSeconds, withHours, withMs) {
  const sign = totalSeconds < 0 ? '-' : '';
  const abs = Math.abs(totalSeconds);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = Math.floor(abs % 60);
  const ms = Math.floor((abs - Math.floor(abs)) * 1000);
  let out;
  if (withHours && h > 0) {
    out = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  } else {
    out = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  }
  if (withMs) out += `.${String(ms).padStart(3,'0').slice(0,2)}`;
  return sign + out;
}

// ── Countdown ──
let cdTargetTime = 0;   // Date.now() timestamp when countdown reaches zero
let cdRemainingAtPause = 0; // seconds left, saved when paused
let toolCdInterval = null;
let cdRunning = false;

window.setCountdownPreset = function(minutes) {
  document.getElementById('cd-min').value = minutes;
  document.getElementById('cd-sec').value = 0;
};

window.startCountdown = function() {
  if (cdRunning) {
    // Acts as Pause
    cdRemainingAtPause = (cdTargetTime - Date.now()) / 1000;
    clearInterval(toolCdInterval);
    toolCdInterval = null;
    cdRunning = false;
    document.getElementById('cd-start-btn').innerHTML = 'Resume <span class="play-tri">▶</span>';
    return;
  }
  let secondsLeft = cdRemainingAtPause;
  if (secondsLeft <= 0) {
    const min = parseInt(document.getElementById('cd-min').value) || 0;
    const sec = parseInt(document.getElementById('cd-sec').value) || 0;
    secondsLeft = (min * 60) + sec;
    if (secondsLeft <= 0) return;
  }
  cdTargetTime = Date.now() + (secondsLeft * 1000);
  cdRunning = true;
  document.getElementById('cd-start-btn').textContent = '⏸ Pause';
  document.getElementById('cd-display').classList.remove('alarm');
  document.getElementById('cd-input-row').style.display = 'none';
  toolCdInterval = setInterval(() => {
    const remaining = (cdTargetTime - Date.now()) / 1000;
    if (remaining <= 0) {
      document.getElementById('cd-display').textContent = formatClock(0, true, true);
      clearInterval(toolCdInterval);
      toolCdInterval = null;
      cdRunning = false;
      cdRemainingAtPause = 0;
      document.getElementById('cd-start-btn').innerHTML = 'Start <span class="play-tri">▶</span>';
      document.getElementById('cd-display').classList.add('alarm');
      playBuzzerSound();
      return;
    }
    document.getElementById('cd-display').textContent = formatClock(remaining, true, true);
  }, 30);
};

window.resetCountdown = function() {
  clearInterval(toolCdInterval);
  toolCdInterval = null;
  cdRunning = false;
  cdRemainingAtPause = 0;
  cdTargetTime = 0;
  document.getElementById('cd-display').textContent = '00:00.00';
  document.getElementById('cd-display').classList.remove('alarm');
  document.getElementById('cd-start-btn').innerHTML = 'Start <span class="play-tri">▶</span>';
  document.getElementById('cd-input-row').style.display = 'flex';
};

// ── Stopwatch ──
let swStartTime = 0;    // Date.now() when current run segment started
let swAccumulated = 0;  // seconds accumulated from previous run segments
let toolSwInterval = null;
let swRunning = false;

window.toggleStopwatch = function() {
  if (swRunning) {
    swAccumulated += (Date.now() - swStartTime) / 1000;
    clearInterval(toolSwInterval);
    toolSwInterval = null;
    swRunning = false;
    document.getElementById('sw-start-btn').innerHTML = 'Resume <span class="play-tri">▶</span>';
    return;
  }
  swStartTime = Date.now();
  swRunning = true;
  document.getElementById('sw-start-btn').textContent = '⏸ Pause';
  toolSwInterval = setInterval(() => {
    const elapsed = swAccumulated + (Date.now() - swStartTime) / 1000;
    document.getElementById('sw-display').textContent = formatClock(elapsed, true, true);
  }, 30);
};

window.resetStopwatch = function() {
  clearInterval(toolSwInterval);
  toolSwInterval = null;
  swRunning = false;
  swAccumulated = 0;
  swStartTime = 0;
  document.getElementById('sw-display').textContent = '00:00.00';
  document.getElementById('sw-start-btn').innerHTML = 'Start <span class="play-tri">▶</span>';
};

// ── Lap Timer ──
let lapStartTime = 0;
let lapAccumulated = 0; // seconds accumulated from previous run segments
let toolLapInterval = null;
let lapRunning = false;
let lapLastMark = 0;    // elapsed value (seconds) at the last recorded lap
let lapCount = 0;

function currentLapElapsed() {
  return lapAccumulated + (lapRunning ? (Date.now() - lapStartTime) / 1000 : 0);
}

window.toggleLapTimer = function() {
  if (lapRunning) {
    lapAccumulated += (Date.now() - lapStartTime) / 1000;
    clearInterval(toolLapInterval);
    toolLapInterval = null;
    lapRunning = false;
    document.getElementById('lap-start-btn').innerHTML = 'Resume <span class="play-tri">▶</span>';
    return;
  }
  lapStartTime = Date.now();
  lapRunning = true;
  document.getElementById('lap-start-btn').textContent = '⏸ Pause';
  toolLapInterval = setInterval(() => {
    document.getElementById('lap-display').textContent = formatClock(currentLapElapsed(), true, true);
  }, 30);
};

window.recordLap = function() {
  lapCount++;
  const now = currentLapElapsed();
  const lapDuration = now - lapLastMark;
  lapLastMark = now;
  const listEl = document.getElementById('lap-list');
  const row = document.createElement('div');
  row.className = 'lap-row';
  row.innerHTML = `<span class="lap-num">Lap ${lapCount}</span><span>${formatClock(lapDuration, true, true)} <span style="color:var(--muted);">(total ${formatClock(now, true, true)})</span></span>`;
  listEl.insertBefore(row, listEl.firstChild); // most recent lap on top
};

window.resetLapTimer = function() {
  clearInterval(toolLapInterval);
  toolLapInterval = null;
  lapRunning = false;
  lapAccumulated = 0;
  lapStartTime = 0;
  lapLastMark = 0;
  lapCount = 0;
  document.getElementById('lap-display').textContent = '00:00.00';
  document.getElementById('lap-start-btn').innerHTML = 'Start <span class="play-tri">▶</span>';
  document.getElementById('lap-list').innerHTML = '';
};

// ── PLAYER PICKER TOOL ───────────────────────────
// Fully standalone — just text in, random selection out. No connection
// to the live room's player list, turn order, or any synced state.
export const TEAM_COLORS = ['#cc0000', '#005ee7', '#0a5d00', '#FF7900', '#4c00a4', '#ff32c3', '#999999', '#542a0e'];

window.openPickerOverlay = function() {
  document.getElementById('picker-results').innerHTML = '';
  if (toolsSource === 'host' && localPlayers.length > 0) {
    const names = localPlayers.map(p => p.name).join('\n');
    document.getElementById('picker-names').value = names;
  }
  document.getElementById('picker-overlay').classList.add('show');
};
window.closePickerOverlay = function() {
  document.getElementById('picker-overlay').classList.remove('show');
  backToToolsIfHome();
};


window.switchPickerTab = function(tab) {
  ['list','teams'].forEach(t => {
    document.getElementById('picker-tab-' + t).classList.toggle('active', t === tab);
  });
  document.getElementById('picker-pane-list').style.display  = tab === 'list'  ? 'block' : 'none';
  document.getElementById('picker-pane-teams').style.display = tab === 'teams' ? 'block' : 'none';
  document.getElementById('picker-results').innerHTML = '';
};

export function getPickerNames() {
  const raw = document.getElementById('picker-names').value;
  return raw.split('\n').map(s => s.trim()).filter(s => s.length > 0);
}

// Fisher-Yates shuffle — unbiased, standard approach for "randomly order this list"
export function shuffleArray(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

window.runPlayerPick = function() {
  const names = getPickerNames();
  const resultsEl = document.getElementById('picker-results');
  if (names.length === 0) {
    resultsEl.innerHTML = '<p class="status error">Enter at least one name first.</p>';
    return;
  }
  let count = parseInt(document.getElementById('picker-pick-count').value) || 1;
  count = Math.max(1, Math.min(count, names.length));

  const shuffled = shuffleArray(names);
  const picked = new Set(shuffled.slice(0, count));

  const row = document.createElement('div');
  row.className = 'picker-chip-row';
  names.forEach(name => {
    const chip = document.createElement('span');
    chip.className = 'picker-name-chip' + (picked.has(name) ? ' picked' : '');
    chip.textContent = name;
    row.appendChild(chip);
  });
  resultsEl.innerHTML = '';
  resultsEl.appendChild(row);
  broadcastSharedReveal([...picked].join(', '), 'Player pick');
};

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
