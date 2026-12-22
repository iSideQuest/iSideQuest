// quick-game.js — "Play a quick game": Bank or Bust, a 5-minute game that
// teaches SideKick on its real screens (no board game needed).
//
//  • The Home Tour button opens a chooser: Take the Tour (the old behaviour)
//    or Play a quick game.
//  • The guide walks the host through the REAL Host New Room wizard and lobby,
//    and enforces this game's settings: Left / Clockwise passing (Step 2),
//    Victory Points on (Step 3), at least 2 players: friends who join on their
//    own phones by QR / room code, or Create Player for people who play on the
//    host's phone (so one person can try it alone), then Start Game.
//  • When the room is created the host writes rooms/<code>/quickGame. Every
//    phone that sees it during play shows the Bank or Bust panel: on the turn
//    screen (Roll / Bank) and read-only on the waiting screen.
//  • Rules: roll as often as you like; a 1 busts the turn (0 points); Bank adds
//    the turn's points to your score. Either way the turn only ends with Pass,
//    so Pass stays locked until you bank or bust. Undo is off in this game.
//  • After 3 rounds (3 × players passes) the host writes the scores as Victory
//    Points and starts the real ceremony (Awards if on, else the VP ceremony).
// Only rooms with a quickGame node are touched; every other room is unchanged.
// Styles: css/quick-game.css.
import { onValue, ref, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { applyUIMode } from './ui-mode.js';
import { runCeremonyAsHost } from './timers-ceremony.js';
import { runVPCeremonyAsHost } from './victory-points.js';
import { getAudioContext, soundModeEnabled } from './sound.js?v=346'; // same ?v= as main.js, so mute is shared
import { createStep, db, esc, featureAwardsEnabled, featureNudgeEnabled, featureVPEnabled, isCreator, isHost, localPlayers, myId, passDirection, roomCode, set_uiMode, uiMode } from './main.js';

const ROUNDS = 3;
const GUIDE_STEPS = 7;
const PIPS = { 0: [0, 2, 4, 6, 8], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

const S = {
  guide: 0,          // 0 = off, 1..7 = guide step
  guideTimer: 0,
  code: null, unsub: null,
  room: null, qg: null,
  lastSeq: -1,       // roll animation: last seq drawn
  rolling: false,
  ending: '',        // room code whose end was triggered
  resetting: '',
  prevUi: null,      // UI mode to restore after the game
  seen: {},          // first-time tips shown on this phone
  tip: '',
  focusEl: null,
  // 3D throw (every phone plays it when quickGame.seq goes up by one)
  anim: null,        // { seq, face } while the die is in the air
  shown: null,       // turn state to keep showing until the die lands
  lastT: null,       // last turn state drawn while nothing was rolling
  landPop: false,    // one render: pop the small die as the result arrives
  rx: -20, ry: 25,   // the cube's running rotation
  throwN: 0,
};

const toast = (m, err) => { try { window.showToast ? window.showToast(m, err) : alert(m); } catch {} };
const $ = id => document.getElementById(id);
const screenOn = id => { const el = $('screen-' + id); return !!(el && el.classList.contains('active')); };
const qp = k => `rooms/${roomCode}/quickGame/${k}`;

// ═══════════════════════════════════════════
//  1. TOUR CHOOSER (wraps the Home Tour button)
// ═══════════════════════════════════════════
const ICON_COMPASS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>';
const ICON_X = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
function dieHTML(face, cls) {
  const on = PIPS[face] || PIPS[0];
  let h = '<div class="qg-die' + (cls ? ' ' + cls : '') + '">';
  for (let i = 0; i < 9; i++) h += '<i' + (on.includes(i) ? ' class="on"' : '') + '></i>';
  return h + '</div>';
}

const prevOpenInfo = window.openSidekickInfo;
window.openSidekickInfo = function (opts) {
  // Older tours call openSidekickInfo({ quiet: true }): keep that behaviour
  if (opts && opts.quiet) return prevOpenInfo && prevOpenInfo.apply(this, arguments);
  openChooser();
};
function openChooser() {
  let el = $('qg-choose');
  if (!el) {
    el = document.createElement('div');
    el.id = 'qg-choose';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'New to SideKick?');
    el.innerHTML = '<div class="qg-choose-back" data-qg="close"></div>'
      + '<div class="qg-choose-card sk-has-x">'
      + '<button type="button" class="sk-x" data-qg="close" aria-label="Close">' + ICON_X + '</button>'
      + '<div class="qg-choose-head"><h2>New to SideKick?</h2><div class="qg-sub" id="qg-choose-sub"></div></div>'
      + '<button type="button" class="qg-big qg-big-tour" data-qg="tour"><span class="qg-big-ic">' + ICON_COMPASS + '</span>'
      + '<span class="qg-big-text"><strong>Take the Tour</strong><span>See what each part of SideKick does, step by step.</span></span></button>'
      + '<button type="button" class="qg-big qg-big-play" data-qg="play">' + dieHTML(5)
      + '<span class="qg-big-text"><strong>Play a quick game</strong><span>5 minutes, no board game needed. Host a real room, add players or have friends join, and play Bank or Bust.</span></span></button>'
      + '</div>';
    el.addEventListener('click', e => {
      const t = e.target.closest('[data-qg]');
      if (!t) return;
      const act = t.dataset.qg;
      closeChooser();
      if (act === 'tour' && prevOpenInfo) prevOpenInfo();
      if (act === 'play') startGuide();
    });
    document.body.appendChild(el);
  }
  // The Tour isn't finished: only a Creator sees it here (v581). Everyone else gets the quick game
  el.querySelector('[data-qg="tour"]').style.display = isCreator ? '' : 'none';
  $('qg-choose-sub').textContent = isCreator ? 'Pick how you want to see it' : 'Learn it by playing';
  el.classList.add('show');
  try { haptic(8); } catch {}
}
function closeChooser() { const el = $('qg-choose'); if (el) el.classList.remove('show'); }
window.closeQuickGameChooser = closeChooser; // back-nav.js presses .sk-x first

// ═══════════════════════════════════════════
//  2. HOST GUIDE (real wizard + lobby)
// ═══════════════════════════════════════════
const GUIDE = [
  { kick: 'Host a room', text: () => 'You’re the host. Tap <b>' + (document.body.classList.contains('sk-setup-v2') ? 'Host Room' : 'Host New Room') + '</b>, just like on a real game night.',
    focus: () => document.querySelector('#screen-home .home-btn-host'),
    done: () => screenOn('create') },
  { kick: 'Step 1 · You', text: () => 'Type your name, pick a <b>color</b> and an <b>avatar</b>, then tap <b>' + (document.body.classList.contains('sk-setup-v2') ? 'Next' : 'Confirm') + '</b>.',
    focus: () => document.querySelector('.create-step[data-step="1"] .card'),
    done: () => createStep >= 2 },
  { kick: 'Step 2 · Turn direction', text: () => 'Bank or Bust goes around the table one way. Choose <b>Left</b> (Clockwise), then tap <b>' + (document.body.classList.contains('sk-setup-v2') ? 'Next' : 'Confirm') + '</b>.',
    focus: () => passDirection === 'cw' ? $('create-next-btn-2') : $('tm-inline-cw'),
    done: () => createStep >= 3 && passDirection === 'cw' },
  { kick: 'Step 3 · Features', text: () => 'Add <b>Victory Points</b>: that’s where your Bank or Bust score goes. Nudge and Awards are fun extras. Then tap <b>Create Room</b>.',
    focus: () => featureVPEnabled ? $('create-final-btn') : document.querySelector('#screen-create [data-feature="vp"]'),
    done: () => screenOn('lobby') && !!roomCode && isHost },
  { kick: 'Add players', text: () => 'Friends tap <b>Join Room</b> on their phones and scan the <b>QR code</b> or type <b>' + esc(roomCode || '') + '</b>. Alone? Tap <b>Create Player</b>: they play on your phone. ' + joinCountText(),
    focus: () => document.querySelector('#screen-lobby .lv2-invite') || document.querySelector('#screen-lobby .active-room-code, #screen-lobby'),
    done: () => playerCount() >= 2 },
  { kick: 'Who goes first?', text: () => 'Everyone’s in! Choose who goes first. <b>Random</b> is quickest, or try a <b>Duel</b>.',
    focus: () => $('lv2-row-first') || $('first-opt-card'),
    done: () => { const b = $('start-btn'); return !!b && !b.disabled; } },
  { kick: 'Start', text: () => 'Tap <b>Start Game</b>. On your turn: <b>Roll</b>, <b>Bank</b>, then <b>Pass</b>.',
    focus: () => $('start-btn'),
    done: () => screenOn('active') || screenOn('waiting') },
];
// Everyone in the lobby: people on their own phones plus created players
function playerCount() { return (localPlayers || []).length; }
function joinCountText() {
  return playerCount() >= 2 ? '' : 'You need at least 1 more player.';
}

function startGuide() {
  if (roomCode) { toast('Leave your current room first.', true); return; }
  S.guide = 1;
  S.seen = {};
  document.body.classList.add('qg-guiding');
  renderCoach();
  clearInterval(S.guideTimer);
  S.guideTimer = setInterval(guideTick, 400);
  try { haptic(15); } catch {}
}
function endGuide() {
  S.guide = 0;
  clearInterval(S.guideTimer);
  document.body.classList.remove('qg-guiding');
  setFocus(null);
  const c = $('qg-coach');
  if (c) c.classList.remove('show');
}
function guideTick() {
  if (!S.guide) return;
  // Left the room (or went home after the room existed): stop guiding
  if (S.guide >= 5 && !roomCode) { endGuide(); return; }
  if (S.guide >= 2 && S.guide <= 4 && screenOn('home')) { S.guide = 1; renderCoach(); }
  const step = GUIDE[S.guide - 1];
  if (step && step.done()) {
    if (S.guide === 4) ensureQuickGameNode();
    if (S.guide >= GUIDE_STEPS) { endGuide(); return; }
    S.guide++;
    renderCoach();
    try { haptic(10); } catch {}
    return;
  }
  // Keep text (player counts) and the focus ring fresh
  if (S.guide === 5) { const t = $('qg-coach-text'); if (t) t.innerHTML = step.text(); }
  setFocus(step && step.focus());
}
function renderCoach() {
  let c = $('qg-coach');
  if (!c) {
    c = document.createElement('div');
    c.id = 'qg-coach';
    c.setAttribute('role', 'status');
    c.innerHTML = '<div class="qg-coach-top"><span class="qg-coach-kicker" id="qg-coach-kick"></span>'
      + '<button type="button" class="qg-coach-x" aria-label="Stop the guide">' + ICON_X + '</button></div>'
      + '<div class="qg-coach-text" id="qg-coach-text"></div><div class="qg-coach-warn" id="qg-coach-warn"></div>'
      + '<div class="qg-dots" id="qg-coach-dots"></div>';
    c.querySelector('.qg-coach-x').addEventListener('click', async () => {
      const ok = window.showConfirm ? await window.showConfirm('Stop the Bank or Bust guide? Your room stays open.') : true;
      if (ok) endGuide();
    });
    document.body.appendChild(c);
  }
  const step = GUIDE[S.guide - 1];
  if (!step) return;
  $('qg-coach-kick').textContent = 'BANK OR BUST · ' + step.kick.toUpperCase();
  $('qg-coach-text').innerHTML = step.text();
  const warn = $('qg-coach-warn'); warn.classList.remove('show'); warn.textContent = '';
  let d = '';
  for (let i = 1; i <= GUIDE_STEPS; i++) d += '<i class="' + (i === S.guide ? 'on' : i < S.guide ? 'done' : '') + '"></i>';
  $('qg-coach-dots').innerHTML = d;
  c.classList.add('show');
  setFocus(step.focus());
}
function nag(msg) {
  const c = $('qg-coach');
  const w = $('qg-coach-warn');
  if (w) { w.textContent = msg; w.classList.add('show'); }
  if (c) { c.classList.remove('nag'); void c.offsetWidth; c.classList.add('nag'); }
  clearTimeout(S.nagTimer);
  S.nagTimer = setTimeout(() => { if (w) w.classList.remove('show'); if (c) c.classList.remove('nag'); }, 4000);
  try { haptic([30, 40, 30]); } catch {}
}
function setFocus(el) {
  if (S.focusEl === el) return;
  if (S.focusEl) S.focusEl.classList.remove('qg-focus');
  S.focusEl = el || null;
  if (el) el.classList.add('qg-focus');
}

// Enforce this game's settings on the real wizard / lobby while guiding
const origNext = window.createNextStep;
window.createNextStep = function () {
  if (S.guide === 3 && createStep === 2 && passDirection !== 'cw') { nag('Bank or Bust goes one way. Tap Left (Clockwise), then ' + (document.body.classList.contains('sk-setup-v2') ? 'Next' : 'Confirm') + '.'); return; }
  return origNext.apply(this, arguments);
};
const origFinal = window.onCreateFinalBtn;
window.onCreateFinalBtn = function () {
  if (S.guide && S.guide <= 4) {
    if (passDirection !== 'cw') { nag('Go back to Step 2 and choose Left (Clockwise).'); return; }
    if (!featureVPEnabled) { nag('Tap Victory Points first: it keeps your score.'); return; }
  }
  return origFinal.apply(this, arguments);
};
const origStart = window.startGame;
window.startGame = function () {
  if (S.guide && playerCount() < 2) { nag('Bank or Bust needs at least 2 players. Have a friend join, or tap Create Player.'); return; }
  return origStart.apply(this, arguments);
};

function ensureQuickGameNode() {
  if (!db || !roomCode || !isHost) return;
  update(ref(db), { [`rooms/${roomCode}/quickGame`]: { v: 1, game: 'bankOrBust', rounds: ROUNDS, passes: 0, phase: 'roll', turnPts: 0, lastRoll: 0, seq: 0, createdAt: Date.now() } })
    .catch(() => toast('Couldn’t set up Bank or Bust. Check your connection.', true));
}

// ═══════════════════════════════════════════
//  3. THE GAME (synced through rooms/<code>/quickGame)
// ═══════════════════════════════════════════
function watchRoom() {
  if (roomCode === S.code) return;
  if (S.unsub) { try { S.unsub(); } catch {} S.unsub = null; }
  S.code = roomCode; S.room = null; S.qg = null; S.lastSeq = -1; S.lastT = null;
  if (!roomCode || !db) { render(); return; }
  S.unsub = onValue(ref(db, `rooms/${roomCode}`), snap => {
    S.room = snap.exists() ? snap.val() : null;
    S.qg = (S.room && S.room.quickGame) || null;
    hostDuties();
    render();
  });
}
setInterval(watchRoom, 700);

const qgOn = () => !!(S.qg && S.room && S.room.status === 'playing');
function players() { return buildOrderedPlayers((S.room && S.room.players) || {}); }
function activePlayer() { const ps = players(); return ps[(S.room && S.room.activePlayerIndex) || 0] || null; }
const isActor = () => screenOn('active');
// The turn state belongs to whoever `who` names; a new turn starts fresh
function turnState() {
  const a = activePlayer(), q = S.qg || {};
  if (a && q.who === a.id) return { phase: q.phase || 'roll', turnPts: q.turnPts || 0, lastRoll: q.lastRoll || 0, banked: q.banked || 0, seq: q.seq || 0 };
  return { phase: 'roll', turnPts: 0, lastRoll: 0, banked: 0, seq: q.seq || 0 };
}
const nPlayers = () => (S.qg && S.qg.n) || players().filter(p => !p.knockedOut).length || 1;
const roundNow = () => Math.min(ROUNDS, Math.floor(((S.qg && S.qg.passes) || 0) / nPlayers()) + 1);

function hostDuties() {
  if (!isHost || !S.room || !S.qg || !db || !roomCode) return;
  const st = S.room.status;
  // First look at a running game: remember how many players a round has
  if (st === 'playing' && !S.qg.n) {
    update(ref(db), { [qp('n')]: players().filter(p => !p.knockedOut).length }).catch(() => {});
  }
  // 3 rounds done: scores become Victory Points, then the real ceremony
  if (st === 'playing' && S.qg.over && S.ending !== roomCode) {
    S.ending = roomCode;
    endGame();
  }
  // Back in the lobby (Play Again): fresh game for next time
  if (st === 'lobby' && (S.qg.over || S.qg.passes || S.qg.n) && S.resetting !== roomCode + ':' + (S.qg.passes || 0)) {
    S.resetting = roomCode + ':' + (S.qg.passes || 0);
    S.ending = '';
    update(ref(db), { [`rooms/${roomCode}/quickGame`]: { v: 1, game: 'bankOrBust', rounds: ROUNDS, passes: 0, phase: 'roll', turnPts: 0, lastRoll: 0, seq: 0, createdAt: Date.now() } }).catch(() => {});
  }
}
async function endGame() {
  const scores = {};
  players().forEach(p => { scores[p.id] = ((S.qg.scores || {})[p.id]) || 0; });
  const u = {
    [`rooms/${roomCode}/vpScores`]: scores,
    [`rooms/${roomCode}/vpReady`]: null,
    [`rooms/${roomCode}/lastActivity`]: Date.now(),
  };
  try {
    if (featureAwardsEnabled) {
      u[`rooms/${roomCode}/status`] = 'ceremony';
      u[`rooms/${roomCode}/ceremonyStep`] = 'standby';
      await update(ref(db), u);
      runCeremonyAsHost();
    } else {
      u[`rooms/${roomCode}/status`] = 'vp-ceremony';
      u[`rooms/${roomCode}/vpCeremonyStep`] = 'standby';
      await update(ref(db), u);
      runVPCeremonyAsHost();
    }
  } catch { S.ending = ''; toast('Couldn’t end the game. Check your connection.', true); }
}

// Pass stays locked until you bank or bust. The final pass of round 3 ends the game.
// Returns true when the real pass may go ahead.
async function qgPassGate() {
  if (S.anim) { try { haptic(10); } catch {} return false; } // wait for the die to land
  const t = turnState();
  if (t.phase === 'roll') {
    toast('Roll, then Bank (or bust) before you Pass.');
    try { haptic([30, 40, 30]); } catch {}
    return false;
  }
  const passes = ((S.qg && S.qg.passes) || 0) + 1;
  const over = passes >= ROUNDS * nPlayers();
  const u = { [qp('passes')]: passes, [qp('phase')]: 'roll', [qp('turnPts')]: 0, [qp('lastRoll')]: 0, [qp('banked')]: 0, [qp('who')]: null };
  if (over) u[qp('over')] = true;
  try { await update(ref(db), u); } catch { toast('Couldn’t pass. Check your connection.', true); return false; }
  return !over; // on the last pass the host starts the ceremony instead
}
let gated = false; // passTurnSingle may call passTurn: count the pass once
const origPass = window.passTurn;
window.passTurn = async function () {
  if (!gated && qgOn() && isActor() && !(await qgPassGate())) return;
  return origPass.apply(this, arguments);
};
// Left / Clockwise uses the single Pass button
const origSingle = window.passTurnSingle;
if (origSingle) window.passTurnSingle = async function () {
  if (qgOn() && isActor()) {
    if (!(await qgPassGate())) return;
    gated = true;
    try { return await origSingle.apply(this, arguments); } finally { gated = false; }
  }
  return origSingle.apply(this, arguments);
};
const origUndo = window.undoTurn;
window.undoTurn = function () {
  if (qgOn()) { toast('Undo is off in Bank or Bust.'); return; }
  return origUndo && origUndo.apply(this, arguments);
};

// The result is decided here, before anything moves, and written at once.
// Every phone (this one too) then sees seq go up by one and plays the same
// throw, landing on that face, so nobody sees the number early.
function roll() {
  if (!qgOn() || !isActor() || S.rolling || S.anim) return;
  const t = turnState();
  if (t.phase !== 'roll') return;
  const a = activePlayer();
  if (!a) return;
  S.rolling = true;
  try { haptic(12); } catch {}
  const r = 1 + Math.floor(Math.random() * 6);
  const u = { [qp('who')]: a.id, [qp('lastRoll')]: r, [qp('seq')]: (t.seq || 0) + 1 };
  if (r === 1) { u[qp('phase')] = 'bust'; u[qp('turnPts')] = 0; u[qp('banked')] = 0; }
  else { u[qp('phase')] = 'roll'; u[qp('turnPts')] = t.turnPts + r; }
  update(ref(db), u).catch(() => toast('Couldn’t roll. Check your connection.', true)).finally(() => { S.rolling = false; });
}
function bank() {
  if (!qgOn() || !isActor() || S.anim) return;
  const t = turnState(), a = activePlayer();
  if (t.phase !== 'roll' || !t.turnPts || !a) return;
  const cur = ((S.qg.scores || {})[a.id]) || 0;
  try { haptic(20); } catch {}
  update(ref(db), {
    [qp('who')]: a.id, [qp('phase')]: 'banked', [qp('banked')]: t.turnPts, [qp('turnPts')]: 0,
    [qp(`scores/${a.id}`)]: cur + t.turnPts,
  }).catch(() => toast('Couldn’t bank. Check your connection.', true));
}

// ── The 3D throw ──
// One overlay on top of the turn / waiting screen. Pure CSS 3D: six faces
// on a cube that tumbles in from the bottom, bounces and lands on `face`.
const REDUCED = (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
const LAND = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 2: [90, 0] };   // [rotateX, rotateY] that shows each face
const CUBE_FACES = [[1, 'rotateY(0deg)'], [6, 'rotateY(180deg)'], [3, 'rotateY(90deg)'], [4, 'rotateY(-90deg)'], [5, 'rotateX(90deg)'], [2, 'rotateX(-90deg)']];
const T_LAND = REDUCED ? 120 : 1150;   // die settles
const T_DONE = REDUCED ? 900 : 2050;   // overlay gone, panel shows the result

function ensureThrow() {
  let el = $('qg-throw');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'qg-throw';
  el.setAttribute('aria-hidden', 'true');
  let faces = '';
  CUBE_FACES.forEach(([n, rot]) => {
    const on = PIPS[n];
    let pips = '';
    for (let i = 0; i < 9; i++) pips += '<i' + (on.includes(i) ? ' class="on"' : '') + '></i>';
    faces += '<div class="qg-cface' + (n === 1 ? ' one' : '') + '" style="transform:' + rot + ' translateZ(var(--qg-half))">' + pips + '</div>';
  });
  el.innerHTML = '<div class="qg-throw-dim"></div><div class="qg-throw-flash"></div><div class="qg-throw-who"></div>'
    + '<div class="qg-throw-stage"><div class="qg-throw-shadow"></div>'
    + '<div class="qg-throw-fly"><div class="qg-throw-shake"><div class="qg-cube">' + faces + '</div></div></div>'
    + '<div class="qg-throw-pop"></div></div>';
  document.body.appendChild(el);
  return el;
}
function restartAnim(node, cls) { if (!node) return; node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

function startThrow(face, seq, a, actor) {
  S.shown = S.lastT;
  S.anim = { seq, face };
  S.throwN++;
  const el = ensureThrow();
  const cube = el.querySelector('.qg-cube');
  const pop = el.querySelector('.qg-throw-pop');
  el.querySelector('.qg-throw-who').textContent = actor && a.id === myId ? '' : (a.name || 'Player').toUpperCase() + ' IS ROLLING';
  pop.textContent = face === 1 ? 'BUST!' : String(face);
  pop.classList.toggle('bust', face === 1);
  el.classList.remove('landed', 'bust', 'from-right');
  el.classList.toggle('watch', !actor); // land higher on the waiting screen, above its panel
  if (S.throwN % 2) el.classList.add('from-right');
  // Spin forward 2-3 full turns each way, ending on the result
  const [tx, ty] = LAND[face];
  const turns = x => Math.ceil(x / 360) * 360;
  S.rx = turns(S.rx) + (REDUCED ? 0 : 720 + 360 * Math.floor(Math.random() * 2)) + tx;
  S.ry = turns(S.ry) + (REDUCED ? 0 : 1080 + 360 * Math.floor(Math.random() * 2)) + ty;
  if (REDUCED) cube.style.transition = 'none';
  el.classList.add('show');
  restartAnim(el.querySelector('.qg-throw-fly'), 'go');
  restartAnim(el.querySelector('.qg-throw-shadow'), 'go');
  requestAnimationFrame(() => { cube.style.transform = 'rotateX(' + S.rx + 'deg) rotateY(' + S.ry + 'deg)'; });
  diceSound();
  clearTimeout(S.tLand); clearTimeout(S.tDone);
  S.tLand = setTimeout(() => {
    el.classList.add('landed');
    if (face === 1) { el.classList.add('bust'); restartAnim(el.querySelector('.qg-throw-shake'), 'go'); restartAnim(el.querySelector('.qg-throw-flash'), 'go'); }
    try { haptic(face === 1 ? [40, 50, 40] : 25); } catch {}
  }, T_LAND);
  S.tDone = setTimeout(endThrow, T_DONE);
}
function endThrow() {
  clearTimeout(S.tLand); clearTimeout(S.tDone);
  const el = $('qg-throw');
  if (el) el.classList.remove('show', 'landed', 'bust');
  S.anim = null; S.shown = null;
  S.landPop = true;
  render();
  S.landPop = false;
}

// Dice rattle while it tumbles, a soft thud when it lands (off when Sound is muted)
let noiseBuf = null;
function diceSound() {
  try {
    if (!soundModeEnabled()) return;
    const ctx = getAudioContext();
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const burst = (at, dur, freq, q, vol) => {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      src.connect(f); f.connect(g); g.connect(ctx.destination);
      src.start(at); src.stop(at + dur + 0.02);
    };
    const t0 = ctx.currentTime;
    if (!REDUCED) for (let i = 0; i < 6; i++) burst(t0 + 0.1 + i * 0.13 + Math.random() * 0.05, 0.035, 2600 + Math.random() * 1600, 6, 0.22);
    burst(t0 + T_LAND / 1000 - 0.02, 0.12, 420, 1.2, 0.5);
  } catch {}
}

// ── Panels ──
function ensurePanels() {
  const act = $('screen-active');
  if (act && !$('qg-panel-active')) {
    const p = document.createElement('div');
    p.id = 'qg-panel-active'; p.className = 'qg-panel'; p.setAttribute('aria-live', 'polite');
    p.addEventListener('click', e => {
      const b = e.target.closest('[data-qg]');
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.qg === 'roll') roll();
      if (b.dataset.qg === 'bank') bank();
    });
    // Taps on the panel never reach the pass buttons underneath
    ['pointerup', 'pointerdown', 'touchend'].forEach(ev => p.addEventListener(ev, e => e.stopPropagation()));
    act.appendChild(p);
  }
  const wrap = $('wait-content-wrap');
  if (wrap && !$('qg-panel-wait')) {
    const p = document.createElement('div');
    p.id = 'qg-panel-wait'; p.className = 'qg-panel'; p.setAttribute('aria-live', 'polite');
    wrap.appendChild(p);
  }
}
function learn(key, text) { if (!S.seen[key]) { S.seen[key] = true; S.tip = text; } }

function render() {
  const on = qgOn();
  document.body.classList.toggle('qg-on', on);
  syncUiMode(on);
  const act = $('screen-active');
  if (!on) {
    if (act) act.classList.remove('qg-locked', 'qg-can-pass');
    if (S.anim) { clearTimeout(S.tLand); clearTimeout(S.tDone); S.anim = null; S.shown = null; const el = $('qg-throw'); if (el) el.classList.remove('show', 'landed', 'bust'); }
    return;
  }
  ensurePanels();
  const a = activePlayer();
  if (!a) return;
  const actor = isActor();
  const tLive = turnState();
  // A new roll (seq up by exactly one while we were watching): throw the 3D die
  const seq = tLive.seq || 0;
  if (S.lastSeq !== -1 && seq === S.lastSeq + 1 && tLive.lastRoll && !S.anim) startThrow(tLive.lastRoll, seq, a, actor);
  S.lastSeq = seq;
  if (!S.anim) S.lastT = tLive;
  // While the die is in the air the panel keeps the numbers from before the roll
  const t = S.anim ? (S.shown || { phase: 'roll', turnPts: 0, lastRoll: 0, banked: 0, seq }) : tLive;
  const r = roundNow();
  const scores = S.qg.scores || {};
  const mine = a.id === myId;
  const name = a.name;
  const me = actor && mine; // a created player's turn is on the host's phone, but it isn't "your" turn
  // First-time tips (this phone only)
  if (!S.anim) {
    if (actor && !mine) learn('standin', a.name + ' is a created player, so their turn happens on your phone. Roll, Bank and Pass for them. A 1 busts the turn.');
    if (me && t.phase === 'roll' && !t.turnPts) learn('turn', 'Your turn! Roll as many times as you dare. A 1 busts the turn.');
    if (actor && t.phase === 'banked') learn('bank', 'Banked into Victory Points. Now tap Pass: in SideKick every turn ends with Pass, whatever game you play.');
    if (actor && t.phase === 'bust') learn('bust', 'Bust! This turn scores 0, but you still tap Pass to end your turn.');
    if (!actor) learn('wait', 'This is the waiting screen. Watch ' + a.name + '’s rolls here.' + (featureNudgeEnabled ? ' Too slow? Nudge them.' : ''));
  }

  let kicker = 'ROUND ' + r + ' OF ' + ROUNDS + ' · ' + (me ? 'YOUR TURN' : name.toUpperCase() + '’S TURN'), kCls = '';
  let big = String(t.turnPts), msg = actor ? (t.turnPts ? 'Roll again, or Bank to keep ' + t.turnPts + '.' : 'Tap Roll to start ' + (me ? 'your' : esc(a.name) + '’s') + ' turn.') : esc(a.name) + ' is rolling…';
  if (t.lastRoll && t.phase === 'roll' && t.lastRoll !== 1) msg = (me ? 'You rolled ' : esc(a.name) + ' rolled ') + t.lastRoll + '. ' + (actor ? 'Roll again or Bank?' : '');
  if (t.phase === 'banked') { kicker = 'BANKED · ROUND ' + r + ' OF ' + ROUNDS; kCls = 'banked'; big = '+' + t.banked; msg = actor ? (me ? '' : esc(a.name) + ' banked ' + t.banked + '. ') + 'Now pass the turn.' : esc(a.name) + ' banked ' + t.banked + '. Waiting for Pass…'; }
  if (t.phase === 'bust') { kicker = 'BUST! · ROUND ' + r + ' OF ' + ROUNDS; kCls = 'bust'; big = '0'; msg = actor ? 'Rolled a 1. Now pass the turn.' : esc(a.name) + ' rolled a 1. Bust!'; }
  if (S.anim) msg = actor ? 'Rolling…' : esc(a.name) + ' is rolling…';
  const dieCls = (t.phase === 'bust' ? 'bust' : (t.lastRoll ? '' : 'blank')) + (S.anim ? ' away' : '') + (S.landPop ? ' land' : '');
  const scoreHTML = players().map(p => '<span class="' + (p.id === a.id ? 'on' : '') + '">' + esc(p.name) + ' <b>' + (scores[p.id] || 0) + '</b></span>').join('');
  const head = '<div class="qg-row">' + dieHTML(t.lastRoll || 0, dieCls) + '<div class="qg-info"><span class="qg-kicker ' + kCls + '">' + kicker + '</span>'
    + '<span class="qg-big-num">' + big + '</span><span class="qg-msg">' + msg + '</span></div></div>';
  const tip = S.tip ? '<div class="qg-tip"><b>Tip · </b>' + esc(S.tip) + '</div>' : '';

  const pa = $('qg-panel-active');
  if (pa) {
    let mid = '';
    if (actor && t.phase === 'roll') {
      mid = '<div class="qg-actions"><button type="button" class="qg-btn qg-roll" data-qg="roll"' + (S.anim ? ' disabled' : '') + '>Roll</button>'
        + '<button type="button" class="qg-btn qg-bank" data-qg="bank"' + (t.turnPts && !S.anim ? '' : ' disabled') + '>' + (t.turnPts ? 'Bank +' + t.turnPts : 'Bank') + '</button></div>';
    } else if (actor) {
      mid = passDirection === 'both'
        ? '<div class="qg-passnow">Pick who to pass to</div>'
        : '<div class="qg-passnow">Tap Pass to end the turn</div>';
    }
    pa.innerHTML = head + mid + '<div class="qg-scores">' + scoreHTML + '</div>' + (actor ? tip : '');
  }
  if (window.drawTurnTracker) window.drawTurnTracker(); // puts the panels in the turn screen
  const pw = $('qg-panel-wait');
  if (pw) pw.innerHTML = head + '<div class="qg-scores">' + scoreHTML + '</div>' + (!actor ? tip : '');
  if (act) {
    act.classList.toggle('qg-locked', actor && (t.phase === 'roll' || !!S.anim));
    act.classList.toggle('qg-can-pass', actor && t.phase !== 'roll' && !S.anim);
    // Lift the Pass labels (Left / Right, or the single Pass button) above the panel
    if (pa && pa.offsetHeight) act.style.setProperty('--qg-pad', Math.max(0, act.clientHeight - pa.offsetTop + 16) + 'px');
  }
}

// The panel sits over the classic Pass Left / Pass Right layout, so the game
// switches this phone to Classic and switches back afterwards (not saved).
function syncUiMode(on) {
  if (on && uiMode !== 'classic' && S.prevUi === null) {
    S.prevUi = uiMode;
    set_uiMode('classic');
    try { applyUIMode(); } catch {}
    showClassicButtons();
  } else if (on && uiMode === 'classic') {
    showClassicButtons();
  } else if (!on && S.prevUi !== null) {
    set_uiMode(S.prevUi);
    S.prevUi = null;
    try { applyUIMode(); } catch {}
  }
}
function showClassicButtons() {
  if (!screenOn('active')) return;
  const both = passDirection === 'both' || !passDirection;
  ['btn-left', 'btn-right', 'active-divider', 'active-center'].forEach(id => { const el = $(id); if (el) el.style.display = both ? '' : 'none'; });
  const tap = $('pass-tap-btn'); if (tap) tap.style.display = both ? 'none' : '';
}
// Re-draw when the screen flips between turn and waiting
let lastScreen = '';
try {
  const mo = new MutationObserver(() => {
    const now = screenOn('active') ? 'active' : screenOn('waiting') ? 'waiting' : '';
    if (now === lastScreen) return;
    lastScreen = now;
    if (S.qg) render();
  });
  ['screen-active', 'screen-waiting'].forEach(id => { const el = $(id); if (el) mo.observe(el, { attributes: true, attributeFilter: ['class'] }); });
} catch {}
