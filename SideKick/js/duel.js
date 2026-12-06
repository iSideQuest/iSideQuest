// duel.js — Duel for first player (full screen, same look as Friends/Library).
//
// How it stays fair without syncing phones:
//  • The host only creates the duel: rooms/<code>/duel = { v:2, type, opt, seed, roster, status:'open' }.
//  • Each player taps Start on their own phone. All timing happens locally with
//    performance.now(), so network lag and phone clocks never matter.
//  • The shared `seed` makes every phone generate the same random parts
//    (Quick Draw delays, Bullseye speeds), so everyone gets the same challenge.
//  • Each phone writes one result to duel/entries/<playerId>. Results stay
//    hidden until everyone is done; then the host writes the winner.
// Styles: css/duel.css plus the shared fr-* pieces in css/friends.css.
import { onValue, ref, remove, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { renderLobbyList } from './lobby-render.js';
import { avatarHTML } from './avatars-profile.js';
import { db, esc, isHost, localPlayers, myId, myName, roomCode, set_firstPlayerOption, set_roomTapFirstId, set_tapFirstId, showErrorToast, updateStartButton } from './main.js';

// ── Exported state (read by main.js, lobby-render.js, lobby-table.js) ──
export let duelWinnerId = null;
export let duelListenUnsub = null;
export let duelStateVersion = 0; // kept for main.js; no longer used here
export let duelResultsUnsub = null; // kept for main.js; no longer used here

const ICON = {
  back: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  chevron: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  check: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  play: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
  redo: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/></svg>',
  grid: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>',
};

// ── Seeded random: same seed → same numbers on every phone ──
function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Best time for a tap: the event's own timestamp (same clock as performance.now()).
function tapTime(e) {
  const now = performance.now();
  const ts = e && e.timeStamp;
  return (ts && ts > 0 && ts <= now + 5 && now - ts < 1000) ? ts : now;
}
const secs = ms => (ms / 1000).toFixed(2) + 's';

// ── The duels ──
const DUELS = {
  blind: {
    icon: '⏱️', name: 'Blind Timer', len: o => '~' + (o + 6) + 's',
    opt: { label: 'Target', values: [5, 10, 15, 20], def: 10, fmt: v => v + 's' },
    blurb: o => 'Stop the clock at ' + o + '.00 s',
    rules: o => 'After 3‑2‑1 the clock starts, then hides after 3 seconds. Tap when you think ' + o + ' seconds have passed. Closest wins.',
    better: 'low',
    show: (e, o) => ({ main: e.dq ? 'Too late' : secs(e.detail), note: e.dq ? 'No tap' : ((e.detail >= o * 1000 ? '+' : '−') + secs(Math.abs(e.detail - o * 1000))) }),
    mine: (e, o) => e.dq ? 'You didn’t stop in time' : 'You stopped at ' + secs(e.detail) + ' (' + (e.detail >= o * 1000 ? '+' : '−') + secs(Math.abs(e.detail - o * 1000)) + ')',
    play: playBlind,
  },
  quickdraw: {
    icon: '⚡', name: 'Quick Draw', len: () => '~15s',
    blurb: () => 'Tap the instant it turns green',
    rules: () => 'Wait for green, then tap as fast as you can. 3 rounds, your average counts. Tapping too soon adds a 1 second penalty.',
    better: 'low',
    show: e => ({ main: Math.round(e.score) + ' ms', note: e.fouls ? e.fouls + ' too soon' : 'average' }),
    mine: e => 'Your average: ' + Math.round(e.score) + ' ms' + (e.fouls ? ' (' + e.fouls + ' too soon)' : ''),
    play: playQuickDraw,
  },
  bullseye: {
    icon: '🎯', name: 'Bullseye', len: () => '~12s',
    blurb: () => 'Stop the slider dead center',
    rules: () => 'A marker slides back and forth. Tap to stop it in the middle. 3 shots, best average accuracy wins.',
    better: 'high',
    show: e => ({ main: e.score.toFixed(1) + '%', note: 'accuracy' }),
    mine: e => 'Your accuracy: ' + e.score.toFixed(1) + '%',
    play: playBullseye,
  },
  unique: {
    icon: '🔢', name: 'Lowest Unique', len: () => 'No timer', inline: true,
    blurb: () => 'Lowest lone number wins',
    rules: () => 'Pick a number from 1 to 10 in secret. The lowest number nobody else picked wins.',
    better: 'unique',
    show: (e, o, row) => ({ main: '#' + e.score, note: row && row.shared ? 'Shared' : 'Unique' }),
    mine: e => 'You picked ' + e.score,
  },
  frenzy: {
    icon: '👆', name: 'Tap Frenzy', len: o => '~' + (o + 4) + 's',
    opt: { label: 'Seconds', values: [5, 10], def: 5, fmt: v => v + 's' },
    blurb: o => 'Most taps in ' + o + ' seconds',
    rules: o => 'After 3‑2‑1, tap as fast as you can for ' + o + ' seconds. Most taps wins.',
    better: 'high',
    show: e => ({ main: String(e.score), note: 'taps' }),
    mine: e => 'You tapped ' + e.score + ' times',
    play: playFrenzy,
  },
};
const ORDER = ['blind', 'quickdraw', 'bullseye', 'unique', 'frenzy'];
function optFor(type) {
  const def = DUELS[type];
  if (!def || !def.opt) return 0;
  let v = def.opt.def;
  try { const s = parseInt(localStorage.getItem('sk_duel_opt_' + type), 10); if (def.opt.values.includes(s)) v = s; } catch {}
  return v;
}

// ── Screen state ──
const S = {
  open: false,
  view: 'pick',   // 'pick' (host chooses) | 'duel' (open or finished)
  sheet: null,    // duel type whose start sheet is open (host)
  sheetOpt: 0,
  d: null,        // latest duel data from Firebase
  playing: null,  // { pid, name, stop() } while a game runs on this phone
  local: {},      // pid → result written from this phone (shown before Firebase echoes it)
  pick: null,     // Lowest Unique: selected number
  finalized: '',  // duel id the host already finalized
  revealed: '',   // duel id whose results reveal already played
};
const root = () => document.getElementById('duel-screen');

function showScreen() {
  const el = root();
  if (!el) return;
  if (!el.dataset.wired) { el.dataset.wired = '1'; el.addEventListener('click', onClick); }
  S.open = true;
  el.classList.add('show');
  el.setAttribute('aria-hidden', 'false');
}
function hideScreen() {
  stopPlaying();
  S.open = false; S.sheet = null; S.pick = null;
  const el = root();
  if (el) { el.classList.remove('show'); el.setAttribute('aria-hidden', 'true'); el.innerHTML = ''; }
}
function stopPlaying() {
  if (S.playing) { try { S.playing.stop(); } catch {} S.playing = null; }
}

// ── Firebase ──
const duelPath = () => `rooms/${roomCode}/duel`;
function listenDuel() {
  if (!db || !roomCode) return;
  if (duelListenUnsub) duelListenUnsub();
  duelListenUnsub = onValue(ref(db, duelPath()), snap => {
    const d = snap.exists() ? snap.val() : null;
    if (!d || d.v !== 2) {
      // Duel removed (Continue / cancel / host picked another one)
      S.d = null;
      stopPlaying();
      if (duelListenUnsub) { duelListenUnsub(); duelListenUnsub = null; }
      if (!(isHost && S.open && S.view === 'pick')) hideScreen();
      return;
    }
    const newDuel = !S.d || S.d.id !== d.id;
    if (newDuel) { stopPlaying(); S.local = {}; S.pick = null; }
    S.d = d;
    S.view = 'duel';
    if (d.status === 'finished') {
      stopPlaying();
      duelWinnerId = d.winnerId || null;
      renderLobbyList(localPlayers);
      updateStartButton();
    } else if (isHost) {
      maybeFinalize();
    }
    if (!S.open) showScreen();
    if (S.playing) return; // never redraw over a running game
    render();
  });
}

function rosterIds(d) {
  const ids = Object.keys((d && d.roster) || {});
  const here = new Set((localPlayers || []).map(p => p.id));
  // Players who left the room no longer hold everyone up
  const still = ids.filter(id => here.has(id));
  return still.length ? still : ids;
}
const entryOf = (d, pid) => (d.entries && d.entries[pid]) || S.local[pid] || null;
const isDone = (d, pid) => { const e = entryOf(d, pid); return !!(e && e.state === 'done'); };

async function writeEntry(pid, entry) {
  if (!db || !roomCode || !S.d || S.d.status !== 'open') return;
  try { await update(ref(db), { [`${duelPath()}/entries/${pid}`]: entry }); } catch {}
}

// Rank results. Works the same on every phone, so everyone sees the same table.
function rank(d) {
  const def = DUELS[d.type];
  const roster = d.roster || {};
  const rows = Object.keys(roster).map(id => ({ id, p: roster[id], e: entryOf(d, id) }));
  const scored = rows.filter(r => r.e && r.e.state === 'done' && !r.e.dq && typeof r.e.score === 'number');
  const out = rows.filter(r => !scored.includes(r));
  let winnerId = null, tie = false, none = false;
  if (def.better === 'unique') {
    const count = {};
    scored.forEach(r => { count[r.e.score] = (count[r.e.score] || 0) + 1; });
    scored.forEach(r => { r.shared = count[r.e.score] > 1; });
    scored.sort((a, b) => (a.shared - b.shared) || (a.e.score - b.e.score));
    const first = scored.find(r => !r.shared);
    if (first) winnerId = first.id; else none = true;
  } else {
    scored.sort((a, b) => def.better === 'low' ? a.e.score - b.e.score : b.e.score - a.e.score);
    if (!scored.length) none = true;
    else if (scored.length > 1 && scored[0].e.score === scored[1].e.score) tie = true;
    else winnerId = scored[0].id;
  }
  // Rank numbers (equal scores share a rank)
  let last = null, n = 0;
  scored.forEach((r, i) => { if (!last || r.e.score !== last.e.score || r.shared !== last.shared) n = i + 1; r.rank = n; last = r; });
  return { list: scored.concat(out), winnerId, tie, none };
}

function maybeFinalize(force) {
  const d = S.d;
  if (!isHost || !d || d.status !== 'open' || S.finalized === d.id) return;
  const ids = rosterIds(d);
  if (!force && !ids.every(id => isDone(d, id))) return;
  S.finalized = d.id;
  const r = rank(d);
  const w = r.winnerId ? (d.roster[r.winnerId] || {}).name || 'Player' : null;
  duelWinnerId = r.winnerId || null;
  update(ref(db), {
    [`${duelPath()}/status`]: 'finished',
    [`${duelPath()}/winnerId`]: r.winnerId || null,
    [`${duelPath()}/winnerName`]: w,
    [`rooms/${roomCode}/lastActivity`]: Date.now(),
  }).catch(() => {});
}

async function createDuel(type, opt) {
  if (!db || !roomCode) return;
  if ((localPlayers || []).length < 2) { showErrorToast('There needs to be 2 or more players in order to duel.'); return; }
  const roster = {};
  localPlayers.forEach(p => { roster[p.id] = { name: p.name || 'Player', avatar: p.avatar || '👤', color: p.color || null, standin: !!p.standin }; });
  const now = Date.now();
  duelWinnerId = null;
  set_tapFirstId(null);
  set_roomTapFirstId(null);
  S.local = {}; S.pick = null; S.sheet = null;
  const data = { v: 2, id: String(now), type, opt: opt || 0, seed: Math.floor(Math.random() * 2147483646) + 1, status: 'open', roster, createdAt: now };
  try {
    await update(ref(db), {
      [`rooms/${roomCode}/tapFirstId`]: null,
      [duelPath()]: data,
      [`rooms/${roomCode}/lastActivity`]: now,
    });
  } catch { showErrorToast('Couldn’t start the duel. Check your connection.'); return; }
  try { localStorage.setItem('sk_duel_last', type); } catch {}
  renderLobbyList(localPlayers);
  updateStartButton();
  listenDuel();
}

// ── Opening / closing (called from the lobby) ──
window.openDuelSetup = function() {
  if (!isHost) return;
  if ((localPlayers || []).length < 2) { showErrorToast('There needs to be 2 or more players in order to duel.'); return; }
  S.view = 'pick'; S.sheet = null;
  showScreen();
  render();
};
window.cancelDuelSetup = function() {
  hideScreen();
  set_firstPlayerOption(null);
  duelWinnerId = null;
  ['spot1', 'random', 'duel'].forEach(o => { const b = document.getElementById('first-opt-' + o); if (b) b.classList.remove('selected'); });
  updateStartButton();
  renderLobbyList(localPlayers);
};
window.duelContinue = async function() {
  if (isHost && S.d && S.d.status === 'open') maybeFinalize(true);
  if (duelListenUnsub) { duelListenUnsub(); duelListenUnsub = null; }
  hideScreen();
  S.d = null;
  if (db && roomCode) remove(ref(db, duelPath())).catch(() => {});
  renderLobbyList(localPlayers);
  updateStartButton();
};
// Old names some markup may still call
window.closeDuelModeSelect = window.cancelDuelSetup;
window.closeDuelSetup = () => {};
window.closeDuelScore = () => {};

// main.js calls this when it sees a duel in the room (non-host, or host after a reload)
export function handleDuelState(d) {
  if (!d || d.v !== 2) return;
  if (!duelListenUnsub) listenDuel();
}

// ── Taps ──
function onClick(e) {
  const t = e.target.closest('[data-act]');
  if (!t || !root().contains(t)) return;
  const act = t.dataset.act;
  const d = S.d;
  if (act === 'close') { window.cancelDuelSetup(); return; }
  if (act === 'hide') { hideScreen(); return; } // non-host: reopens on the next duel update
  if (act === 'pick') { S.sheet = t.dataset.t; S.sheetOpt = optFor(S.sheet); haptic(8); render(); return; }
  if (act === 'sheet-close') { S.sheet = null; render(); return; }
  if (act === 'opt') {
    S.sheetOpt = parseInt(t.dataset.v, 10);
    try { localStorage.setItem('sk_duel_opt_' + S.sheet, String(S.sheetOpt)); } catch {}
    haptic(5); render(); return;
  }
  if (act === 'create') { const type = S.sheet; haptic(15); createDuel(type, DUELS[type].opt ? S.sheetOpt : 0); return; }
  if (act === 'change') {
    // Host backs out of the current duel to pick another
    S.view = 'pick'; S.sheet = null; stopPlaying();
    if (db && roomCode) remove(ref(db, duelPath())).catch(() => {});
    render(); return;
  }
  if (!d) return;
  if (act === 'go') { startPlaying(myId, myName); return; }
  if (act === 'playas') { const r = (d.roster || {})[t.dataset.pid]; if (r) startPlaying(t.dataset.pid, r.name); return; }
  if (act === 'num') { S.pick = parseInt(t.dataset.v, 10); haptic(8); render(); return; }
  if (act === 'lock') {
    if (!S.pick) return;
    const pid = t.dataset.pid || myId;
    const entry = { state: 'done', score: S.pick, name: ((d.roster || {})[pid] || {}).name || myName };
    S.local[pid] = entry; S.pick = null; haptic(20);
    writeEntry(pid, entry);
    if (isHost) maybeFinalize();
    render(); return;
  }
  if (act === 'endnow') { maybeFinalize(true); return; }
  if (act === 'rematch') { createDuel(d.type, d.opt); return; }
  if (act === 'continue') { window.duelContinue(); return; }
}

function startPlaying(pid, name) {
  const d = S.d;
  if (!d || d.status !== 'open' || S.playing) return;
  const def = DUELS[d.type];
  if (def.inline) { S.unique = pid; render(); return; }
  writeEntry(pid, { state: 'playing', name: name || 'Player' });
  haptic(15);
  S.playing = { pid, name, stop: () => {} };
  render(); // draws the stage
  const stage = document.getElementById('dl-stage');
  const r = rng((d.seed || 1) + 7);
  const finish = result => {
    if (!S.playing || S.playing.pid !== pid) return;
    S.playing = null;
    const entry = Object.assign({ state: 'done', name: name || 'Player' }, result);
    S.local[pid] = entry;
    haptic(30);
    writeEntry(pid, entry);
    if (isHost) maybeFinalize();
    setTimeout(render, 900); // let the final number sit for a moment
  };
  S.playing.stop = def.play(stage, d.opt, r, finish) || (() => {});
}

// ── Mini-game helpers ──
function countdown(stage, then) {
  let n = 3, timer = null;
  const big = document.createElement('div');
  big.className = 'dl-big dl-count';
  stage.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'dl-meter';
  wrap.appendChild(big);
  const sub = document.createElement('div');
  sub.className = 'dl-sub'; sub.textContent = 'Get ready…';
  wrap.appendChild(sub);
  stage.appendChild(wrap);
  const step = () => {
    if (n === 0) { then(); return; }
    big.textContent = n; big.classList.remove('dl-tick'); void big.offsetWidth; big.classList.add('dl-tick');
    haptic(10); n--;
    timer = setTimeout(step, 750);
  };
  step();
  return () => clearTimeout(timer);
}
function el(html) { const t = document.createElement('div'); t.innerHTML = html.trim(); return t.firstChild; }

// Blind Timer: clock hides after 3 s; tap when you think the target has passed.
function playBlind(stage, target, _r, done) {
  let raf = 0, t0 = 0, dqTimer = 0, over = false;
  const stopCd = countdown(stage, () => {
    stage.innerHTML = '';
    const meter = el('<div class="dl-meter"><div class="dl-big">0.00</div><div class="dl-sub">Target ' + target + '.00 s</div></div>');
    const pad = el('<div class="dl-pad accent" role="button" aria-label="Stop the clock">Tap to stop</div>');
    stage.append(meter, pad);
    const big = meter.firstChild;
    t0 = performance.now();
    const tick = () => {
      const ms = performance.now() - t0;
      if (ms < 3000) big.textContent = (ms / 1000).toFixed(2);
      else if (!big.classList.contains('dl-hidden')) { big.textContent = '?.??'; big.classList.add('dl-hidden'); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    pad.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (over) return;
      over = true;
      const ms = Math.round(tapTime(e) - t0);
      cancelAnimationFrame(raf); clearTimeout(dqTimer);
      big.classList.remove('dl-hidden');
      big.textContent = (ms / 1000).toFixed(2);
      pad.classList.remove('accent'); pad.textContent = 'Locked in';
      done({ score: Math.abs(ms - target * 1000), detail: ms });
    });
    dqTimer = setTimeout(() => {
      if (over) return;
      over = true; cancelAnimationFrame(raf);
      big.classList.remove('dl-hidden'); big.textContent = 'Too late';
      done({ dq: true });
    }, (target + 6) * 1000);
  });
  return () => { over = true; stopCd(); cancelAnimationFrame(raf); clearTimeout(dqTimer); };
}

// Quick Draw: 3 rounds; the waits come from the shared seed.
function playQuickDraw(stage, _o, r, done) {
  const ROUNDS = 3, PENALTY = 1000;
  const waits = Array.from({ length: ROUNDS }, () => 1500 + Math.round(r() * 2500));
  const times = []; let fouls = 0, round = 0, state = 'wait', t0 = 0, timer = 0, over = false;
  stage.innerHTML = '';
  const meter = el('<div class="dl-meter"><div class="dl-sub dl-round"></div><div class="dl-big dl-mid">—</div></div>');
  const pad = el('<div class="dl-pad dl-pad-tall" role="button" aria-label="Tap when green"></div>');
  stage.append(meter, pad);
  const label = meter.querySelector('.dl-round'), big = meter.querySelector('.dl-big');
  const next = () => {
    if (round >= ROUNDS) {
      over = true;
      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      big.textContent = Math.round(avg) + ' ms'; pad.className = 'dl-pad dl-pad-tall'; pad.textContent = 'Average';
      done({ score: Math.round(avg), detail: times, fouls });
      return;
    }
    label.textContent = 'Round ' + (round + 1) + ' of ' + ROUNDS;
    state = 'wait'; pad.className = 'dl-pad dl-pad-tall wait'; pad.textContent = 'Wait for green…';
    timer = setTimeout(() => { state = 'go'; pad.className = 'dl-pad dl-pad-tall go'; pad.textContent = 'TAP!'; t0 = performance.now(); haptic(10); }, waits[round]);
  };
  pad.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (over || state === 'rest') return;
    if (state === 'wait') {
      clearTimeout(timer); fouls++; times.push(PENALTY);
      big.textContent = 'Too soon!'; pad.className = 'dl-pad dl-pad-tall'; pad.textContent = '+1.000 s';
      haptic([30, 40, 30]);
    } else {
      const ms = Math.max(0, Math.round(tapTime(e) - t0));
      times.push(ms); big.textContent = ms + ' ms'; pad.className = 'dl-pad dl-pad-tall'; pad.textContent = 'Nice';
    }
    state = 'rest'; round++;
    timer = setTimeout(next, 1100);
  });
  timer = setTimeout(next, 400);
  return () => { over = true; clearTimeout(timer); };
}

// Bullseye: 3 shots; sweep speeds come from the shared seed. Position is worked
// out from the tap's timestamp, so frame rate never changes the result.
function playBullseye(stage, _o, r, done) {
  const SHOTS = 3;
  const periods = Array.from({ length: SHOTS }, () => 650 + Math.round(r() * 450));
  const shots = []; let shot = 0, t0 = 0, raf = 0, timer = 0, moving = false, over = false;
  stage.innerHTML = '';
  const meter = el('<div class="dl-meter"><div class="dl-sub dl-round"></div><div class="dl-big dl-mid">—</div></div>');
  const track = el('<div class="dl-track"><div class="dl-mark"></div></div>');
  const dots = el('<div class="dl-shots">' + periods.map(() => '<span class="dl-shot">—</span>').join('') + '</div>');
  const pad = el('<div class="dl-pad accent" role="button" aria-label="Stop the marker">Stop</div>');
  stage.append(meter, track, dots, pad);
  const label = meter.querySelector('.dl-round'), big = meter.querySelector('.dl-big'), mark = track.firstChild;
  const posAt = t => { const ph = ((t - t0) / periods[shot]) % 2; return (ph < 1 ? ph : 2 - ph) * 100; };
  const loop = () => { mark.style.left = posAt(performance.now()) + '%'; raf = requestAnimationFrame(loop); };
  const begin = () => {
    if (shot >= SHOTS) {
      over = true;
      const avg = shots.reduce((a, b) => a + b, 0) / shots.length;
      big.textContent = avg.toFixed(1) + '%'; label.textContent = 'Average accuracy';
      pad.classList.remove('accent'); pad.textContent = 'Locked in';
      done({ score: Math.round(avg * 10) / 10, detail: shots });
      return;
    }
    label.textContent = 'Shot ' + (shot + 1) + ' of ' + SHOTS;
    big.textContent = '—'; pad.classList.add('accent'); pad.textContent = 'Stop';
    t0 = performance.now(); moving = true; raf = requestAnimationFrame(loop);
  };
  pad.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (over || !moving) return;
    moving = false; cancelAnimationFrame(raf);
    const pos = posAt(tapTime(e));
    mark.style.left = pos + '%';
    const acc = Math.max(0, 100 - Math.abs(pos - 50) * 2);
    shots.push(Math.round(acc * 10) / 10);
    big.textContent = acc.toFixed(1) + '%';
    dots.children[shot].textContent = acc.toFixed(0) + '%';
    dots.children[shot].classList.add('on');
    pad.classList.remove('accent'); pad.textContent = acc >= 97 ? 'Bullseye!' : 'Nice';
    haptic(acc >= 97 ? [20, 30, 20] : 15);
    shot++;
    timer = setTimeout(begin, 1000);
  });
  timer = setTimeout(begin, 500);
  return () => { over = true; cancelAnimationFrame(raf); clearTimeout(timer); };
}

// Tap Frenzy: most taps in N seconds, timed on this phone.
function playFrenzy(stage, seconds, _r, done) {
  let raf = 0, t0 = 0, taps = 0, live = false, over = false;
  const stopCd = countdown(stage, () => {
    stage.innerHTML = '';
    const meter = el('<div class="dl-meter"><div class="dl-big">0</div><div class="dl-sub">taps</div></div>');
    const bar = el('<div class="dl-bar"><i></i></div>');
    const pad = el('<div class="dl-pad dl-pad-tall accent" role="button" aria-label="Tap">TAP!</div>');
    stage.append(meter, bar, pad);
    const big = meter.firstChild, fill = bar.firstChild;
    t0 = performance.now(); live = true;
    const end = t0 + seconds * 1000;
    const tick = () => {
      const now = performance.now();
      fill.style.width = Math.max(0, (end - now) / (seconds * 1000) * 100) + '%';
      if (now >= end) {
        live = false; over = true;
        pad.classList.remove('accent'); pad.textContent = 'Time!';
        done({ score: taps });
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    pad.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (!live || tapTime(e) > end) return;
      taps++; big.textContent = taps; haptic(4);
    });
  });
  return () => { over = true; live = false; stopCd(); cancelAnimationFrame(raf); };
}

// ── Drawing ──
function avatar(p, size) {
  const ring = (p && p.color) || 'var(--accent, #7c5cbf)';
  return '<span class="fr-avatar" style="--ring:' + esc(ring) + ';--sz:' + size + 'px">' + avatarHTML((p && p.avatar) || '👤', Math.round(size * 0.62)) + '</span>';
}
function header(title, sub, back) {
  return '<header class="fr-head">'
    + (back ? '<button class="fr-icon" data-act="' + back + '" aria-label="Back">' + ICON.back + '</button>' : '<span class="dl-head-ic">⚔️</span>')
    + '<div class="fr-title"><h1>' + esc(title) + '</h1><span>' + esc(sub) + '</span></div></header>';
}

function render() {
  const elRoot = root();
  if (!elRoot || !S.open) return;
  let h = '<div class="fr-screen">';
  if (S.view === 'pick' || !S.d) h += renderPick();
  else if (S.d.status === 'finished') h += renderResults(S.d);
  else h += renderOpen(S.d);
  h += '</div>';
  elRoot.innerHTML = h;
}

function renderPick() {
  let h = header('Duel', 'Winner goes first', 'close');
  h += '<div class="fr-scroll">';
  h += '<div class="fr-banner"><strong>Everyone plays on their own phone</strong><span>Each player taps Start when ready. Results show once everyone is done.</span></div>';
  h += '<section class="fr-section"><h2>Pick a duel</h2><div class="fr-card">';
  ORDER.forEach(type => {
    const def = DUELS[type], o = optFor(type);
    h += '<div class="fr-row fr-row-tap" role="button" tabindex="0" data-act="pick" data-t="' + type + '">'
      + '<span class="dl-ic">' + def.icon + '</span>'
      + '<span class="fr-row-text"><strong>' + esc(def.name) + '</strong><span>' + esc(def.blurb(o)) + '</span></span>'
      + '<span class="dl-len">' + esc(def.len(o)) + '</span><span class="fr-chev">' + ICON.chevron + '</span></div>';
  });
  h += '</div></section></div>';
  if (S.sheet) {
    const def = DUELS[S.sheet], o = S.sheetOpt;
    h += '<div class="fr-sheet-back" data-act="sheet-close"></div><div class="fr-sheet" role="dialog" aria-label="' + esc(def.name) + '">'
      + '<div class="fr-grab"></div><span class="dl-ic dl-ic-big">' + def.icon + '</span><h2>' + esc(def.name) + '</h2><p>' + esc(def.rules(o)) + '</p>';
    if (def.opt) {
      h += '<div class="dl-opt"><span>' + esc(def.opt.label) + '</span><div class="dl-chips">'
        + def.opt.values.map(v => '<button class="dl-chip' + (v === o ? ' on' : '') + '" data-act="opt" data-v="' + v + '">' + esc(def.opt.fmt(v)) + '</button>').join('')
        + '</div></div>';
    }
    h += '<button class="fr-primary dl-wide" data-act="create">⚔️ Start duel</button>'
      + '<button class="fr-link" data-act="sheet-close">Cancel</button></div>';
  }
  return h;
}

function statusPill(d, pid) {
  const e = entryOf(d, pid);
  if (e && e.state === 'done') return '<span class="dl-st done">' + ICON.check + 'Done</span>';
  if (e && e.state === 'playing') return '<span class="dl-st play">Playing</span>';
  return '<span class="dl-st">Waiting</span>';
}

function renderOpen(d) {
  const def = DUELS[d.type] || DUELS.blind;
  const ids = rosterIds(d);
  const roster = d.roster || {};
  const doneCount = ids.filter(id => isDone(d, id)).length;
  const playing = S.playing;
  const forName = playing && playing.pid !== myId ? playing.name : '';
  let h = header(def.name, forName ? 'Playing for ' + forName + ' · hand them the phone' : def.blurb(d.opt), isHost && !playing ? 'change' : null);
  h += '<div class="fr-scroll">';

  if (playing) {
    h += '<div class="dl-stage" id="dl-stage"></div></div>';
    return h;
  }

  const inMine = !!roster[myId];
  const myEntry = inMine ? entryOf(d, myId) : null;
  const uniquePid = def.inline ? (S.unique && roster[S.unique] && !isDone(d, S.unique) ? S.unique : (inMine && !isDone(d, myId) ? myId : null)) : null;

  if (def.inline && uniquePid) {
    const who = uniquePid === myId ? 'Pick your number' : 'Pick for ' + (roster[uniquePid] || {}).name;
    h += '<div class="fr-card fr-pad dl-ready"><h2>' + esc(who) + '</h2><p>' + esc(def.rules(d.opt)) + '</p>'
      + '<div class="dl-nums">' + Array.from({ length: 10 }, (_, i) => i + 1).map(n => '<button class="dl-num' + (S.pick === n ? ' on' : '') + '" data-act="num" data-v="' + n + '">' + n + '</button>').join('') + '</div>'
      + '<button class="fr-primary dl-wide" data-act="lock" data-pid="' + esc(uniquePid) + '"' + (S.pick ? '' : ' disabled') + '>Lock in</button></div>';
  } else if (inMine && !(myEntry && myEntry.state === 'done')) {
    h += '<div class="fr-card fr-pad dl-ready"><span class="dl-ic dl-ic-big">' + def.icon + '</span><h2>' + esc(def.name) + '</h2><p>' + esc(def.rules(d.opt)) + '</p>'
      + '<button class="fr-primary dl-wide" data-act="go">' + ICON.play + ' Start when ready</button></div>';
  } else if (myEntry && myEntry.state === 'done') {
    h += '<div class="fr-banner dl-locked"><strong>' + ICON.check + ' Locked in</strong><span>' + esc(def.mine(myEntry, d.opt)) + ' · results show when everyone is done.</span></div>';
  }

  h += '<section class="fr-section"><h2>Players <b>' + doneCount + '/' + ids.length + '</b></h2><div class="fr-card">';
  ids.forEach(pid => {
    const p = roster[pid] || {};
    const mine = pid === myId;
    const canPlayFor = isHost && p.standin && !isDone(d, pid);
    h += '<div class="fr-row dl-row">' + avatar(p, 44)
      + '<span class="fr-row-text"><strong>' + esc(p.name || 'Player') + (mine ? ' <em class="dl-you">You</em>' : '') + '</strong>'
      + (p.standin ? '<span>Plays on the host’s phone</span>' : '') + '</span>'
      + (canPlayFor ? '<button class="fr-pill fr-pill-accent" data-act="playas" data-pid="' + esc(pid) + '">' + ICON.play + 'Play</button>' : statusPill(d, pid))
      + '</div>';
  });
  h += '</div></section>';
  if (isHost && doneCount > 0 && doneCount < ids.length) {
    h += '<button class="fr-link dl-endnow" data-act="endnow">Finish now · unfinished players sit out</button>';
  }
  h += '</div>';
  return h;
}

function renderResults(d) {
  const def = DUELS[d.type] || DUELS.blind;
  const roster = d.roster || {};
  const r = rank(d);
  const winner = d.winnerId ? roster[d.winnerId] : null;
  const firstReveal = S.revealed !== d.id;
  if (firstReveal) { S.revealed = d.id; haptic([20, 60, 40]); }
  let h = header('Results', def.name + (def.opt ? ' · ' + def.opt.fmt(d.opt) : ''), isHost ? null : 'hide');
  h += '<div class="fr-scroll">';
  if (winner) {
    h += '<div class="dl-win"><span class="dl-crown">👑</span>' + avatar(winner, 92) + '<h1>' + esc(winner.name) + ' goes first!</h1><span>Winner of ' + esc(def.name) + '</span></div>';
  } else {
    const msg = r.tie ? 'It’s a tie!' : (def.better === 'unique' && r.list.some(x => x.e && x.e.state === 'done')) ? 'No unique number!' : 'No winner';
    h += '<div class="dl-win"><span class="dl-ic dl-ic-big">🤝</span><h1>' + msg + '</h1><span>' + (isHost ? 'Run it back to settle it.' : 'Waiting for the host to run it back.') + '</span></div>';
  }
  h += '<section class="fr-section"><h2>Standings</h2><div class="fr-card">';
  r.list.forEach((row, i) => {
    const p = roster[row.id] || {};
    const e = row.e;
    const ok = e && e.state === 'done' && !e.dq && typeof e.score === 'number';
    const shown = ok ? def.show(e, d.opt, row) : (e && e.dq ? def.show(e, d.opt, row) : { main: '—', note: 'Didn’t finish' });
    const medal = ok ? (row.rank === 1 ? ' g' : row.rank === 2 ? ' s' : row.rank === 3 ? ' b' : '') : '';
    const isW = row.id === d.winnerId;
    h += '<div class="fr-row dl-row' + (isW ? ' dl-row-win' : '') + (firstReveal ? ' dl-row-in' : '') + '"' + (firstReveal ? ' style="animation-delay:' + (0.15 + i * 0.12) + 's"' : '') + '>'
      + '<span class="dl-rank' + medal + '">' + (ok ? row.rank : '–') + '</span>' + avatar(p, 40)
      + '<span class="fr-row-text"><strong>' + esc(p.name || 'Player') + (row.id === myId ? ' <em class="dl-you">You</em>' : '') + '</strong><span>' + esc(shown.note) + '</span></span>'
      + '<span class="dl-score' + (isW ? ' win' : '') + '">' + esc(shown.main) + '</span></div>';
  });
  h += '</div></section></div>';
  h += '<div class="dl-foot">';
  if (isHost) {
    if (winner) h += '<button class="fr-primary" data-act="continue">Continue ' + ICON.chevron + '</button>';
    h += '<div class="fr-two"><button class="' + (winner ? 'fr-secondary' : 'fr-primary') + '" data-act="rematch">' + ICON.redo + 'Rematch</button>'
      + '<button class="fr-secondary" data-act="change">' + ICON.grid + 'New duel</button></div>';
  } else {
    h += '<div class="dl-wait">Waiting for the host to continue…</div>';
  }
  h += '</div>';
  return h;
}

// Setters so other modules can update this module's state
export function set_duelWinnerId(v) { return (duelWinnerId = v); }
export function set_duelListenUnsub(v) { return (duelListenUnsub = v); }
export function set_duelStateVersion(v) { return (duelStateVersion = v); }
export function set_duelResultsUnsub(v) { return (duelResultsUnsub = v); }
