// quick-game.js — "Play a quick game": two 5-minute games that teach SideKick
// on its real screens (no board game needed): Hot Potato and Bank or Bust.
//
//  • The Home Tour button opens a chooser: one of the two games (and, for a
//    Creator, the Tour).
//  • The guide walks the host through the REAL Host Room wizard and lobby and
//    enforces the settings both games use: Left / Clockwise passing (Step 2),
//    Victory Points on (Step 3), at least 2 players (friends on their own
//    phones, or Create Player), then Start Game.
//  • When the room is created the host writes rooms/<code>/quickGame. While it
//    is played, the normal turn screen (js/turn-tracker.js, Simple view) asks
//    window.quickGameView() what to draw: the picture where the avatar goes,
//    one line of text, the score strip, and what sits in the Pass spot (null =
//    the normal Pass card). There is no separate panel.
//  • Bank or Bust: roll as often as you like; a 1 busts the turn (0 points);
//    Bank keeps the turn's points. Then the Pass card appears. 3 rounds. A tie
//    for first goes to a roll-off: one roll each, highest wins, ties roll again.
//  • Hot Potato: say something that fits the category, then Pass. When the
//    hidden timer (quickGame/endsAt) runs out, whoever has the turn is burned
//    and everyone else gets a point. 3 rounds, started by the host. A tie for
//    first goes to sudden death: only the tied players pass the potato, whoever
//    is burned is out, until one is left. They get one more point and win.
//  • Undo is off in both. After round 3 the host writes the scores as Victory
//    Points and starts the real ceremony (Awards if on, else the VP ceremony).
// Only rooms with a quickGame node are touched; every other room is unchanged.
// Styles: css/quick-game.css.
import { onValue, ref, runTransaction, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { runCeremonyAsHost, turnTimeUpdates } from './timers-ceremony.js';
import { runVPCeremonyAsHost } from './victory-points.js';
import { getAudioContext, soundModeEnabled } from './sound.js?v=346'; // same ?v= as main.js, so mute is shared
import { createStep, db, esc, featureAwardsEnabled, featureNudgeEnabled, featureVPEnabled, isCreator, isHost, localPlayers, myId, passDirection, roomCode, serverNow } from './main.js';

const ROUNDS = 3;
const GUIDE_STEPS = 7;
const NAME = { hotPotato: 'Hot Potato', bankOrBust: 'Bank or Bust' };
const PIPS = { 0: [0, 2, 4, 6, 8], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

const S = {
  game: 'bankOrBust', // the game picked in the chooser
  guide: 0,          // 0 = off, 1..7 = guide step
  guideTimer: 0,
  code: null, unsub: null,
  room: null, qg: null,
  lastSeq: -1,       // roll animation: last seq drawn
  rolling: false,
  ending: '',        // room code whose end was triggered
  resetting: '',
  focusEl: null,
  // 3D throw (every phone plays it when quickGame.seq goes up by one)
  anim: null,        // { seq, face } while the die is in the air
  shown: null,       // turn state to keep showing until the die lands
  lastT: null,       // last turn state drawn while nothing was rolling
  rx: 0, ry: 0,      // the cube's running rotation
  throwN: 0,
  boomKey: '',       // Hot Potato: the boom this phone has already reacted to
  tickAt: 0,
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
    el.setAttribute('aria-label', 'Play a quick game');
    el.innerHTML = '<div class="qg-choose-back" data-qg="close"></div>'
      + '<div class="qg-choose-card sk-has-x">'
      + '<button type="button" class="sk-x" data-qg="close" aria-label="Close">' + ICON_X + '</button>'
      + '<div class="qg-choose-head"><h2>Play a quick game</h2><div class="qg-sub">Learn SideKick in 5 minutes. No board game needed.</div></div>'
      + '<button type="button" class="qg-big qg-big-game" data-qg="hotPotato"><span class="qg-art">' + potatoSVG() + '</span>'
      + '<span class="qg-big-text"><strong>Hot Potato</strong><span>Name things fast and pass. Don’t be holding it when time runs out.</span><em>Best with 3 or more</em></span></button>'
      + '<button type="button" class="qg-big qg-big-game" data-qg="bankOrBust"><span class="qg-art">' + dieHTML(5) + '</span>'
      + '<span class="qg-big-text"><strong>Bank or Bust</strong><span>Roll for points and stop before you roll a 1.</span><em>2 or more, or try it alone</em></span></button>'
      + '<button type="button" class="qg-big qg-big-tour" data-qg="tour"><span class="qg-big-ic">' + ICON_COMPASS + '</span>'
      + '<span class="qg-big-text"><strong>Take the Tour</strong><span>See what each part of SideKick does, step by step.</span></span></button>'
      + '</div>';
    el.addEventListener('click', e => {
      const t = e.target.closest('[data-qg]');
      if (!t) return;
      const act = t.dataset.qg;
      closeChooser();
      if (act === 'tour' && prevOpenInfo) prevOpenInfo();
      if (NAME[act]) { S.game = act; startGuide(); }
    });
    document.body.appendChild(el);
  }
  // The Tour isn't finished: only a Creator sees it here (v581). Everyone else gets the quick game
  el.querySelector('[data-qg="tour"]').style.display = isCreator ? '' : 'none';
  el.classList.add('show');
  try { haptic(8); } catch {}
}
function closeChooser() { const el = $('qg-choose'); if (el) el.classList.remove('show'); }
window.skInQuickGuide = () => S.guide > 0; // host-presets.js: Host Room without its tabs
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
  { kick: 'Step 2 · Turn direction', text: () => 'This game goes one way around the table. Choose <b>Left</b> (Clockwise), then tap <b>' + (document.body.classList.contains('sk-setup-v2') ? 'Next' : 'Confirm') + '</b>.',
    focus: () => passDirection === 'cw' ? $('create-next-btn-2') : $('tm-inline-cw'),
    done: () => createStep >= 3 && passDirection === 'cw' },
  { kick: 'Step 3 · Features', text: () => 'Add <b>Victory Points</b> to keep your score, then tap <b>Create Room</b>. The rest is optional.',
    focus: () => featureVPEnabled ? $('create-final-btn') : document.querySelector('#screen-create [data-feature="vp"]'),
    done: () => screenOn('lobby') && !!roomCode && isHost },
  { kick: 'Add players', text: () => 'Friends tap <b>Join Room</b> and type <b>' + esc(roomCode || '') + '</b> or scan the QR. ' + (S.game === 'hotPotato' ? 'Sharing a phone' : 'Alone') + '? Tap <b>Create Player</b>.',
    focus: () => document.querySelector('#screen-lobby .lv2-invite') || document.querySelector('#screen-lobby .active-room-code, #screen-lobby'),
    done: () => playerCount() >= 2 },
  { kick: 'Who goes first?', text: () => (S.game === 'hotPotato' && playerCount() < 3 ? 'Best with 3 or more, so add another if you can. Then choose who goes first.' : 'Everyone’s in! Choose who goes first. <b>Random</b> is quickest, or try a <b>Duel</b>.'),
    focus: () => $('lv2-row-first') || $('first-opt-card'),
    done: () => { const b = $('start-btn'); return !!b && !b.disabled; } },
  { kick: 'Start', text: () => 'Tap <b>Start Game</b>. ' + (S.game === 'hotPotato' ? 'On your turn: say it, then <b>Pass</b>.' : 'On your turn: <b>Roll</b>, <b>Bank</b>, then <b>Pass</b>.'),
    focus: () => $('start-btn'),
    done: () => screenOn('active') || screenOn('waiting') },
];
// Everyone in the lobby: people on their own phones plus created players
function playerCount() { return (localPlayers || []).length; }

function startGuide() {
  if (roomCode) { toast('Leave your current room first.', true); return; }
  S.guide = 1;
  document.body.classList.add('qg-guiding');
  renderCoach();
  clearInterval(S.guideTimer);
  S.guideTimer = setInterval(guideTick, 400);
  try { haptic(15); } catch {}
}
function endGuide(started) {
  S.guide = 0;
  clearInterval(S.guideTimer);
  // The lobby is still fading out under the turn screen: it keeps its place until that is over
  const free = () => { if (!S.guide) document.body.classList.remove('qg-guiding'); };
  if (started) setTimeout(free, 900); else free();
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
    if (S.guide >= GUIDE_STEPS) { endGuide(true); return; }
    S.guide++;
    renderCoach();
    try { haptic(10); } catch {}
    return;
  }
  // Keep text (player counts) and the focus ring fresh
  if (S.guide === 5 || S.guide === 6) { const t = $('qg-coach-text'); if (t) t.innerHTML = step.text(); }
  setFocus(step && step.focus());
}
function renderCoach() {
  let c = $('qg-coach');
  if (!c) {
    c = document.createElement('div');
    c.id = 'qg-coach';
    c.setAttribute('role', 'status');
    c.innerHTML = '<div class="qg-coach-top"><span class="qg-coach-kicker" id="qg-coach-kick"></span><div class="qg-dots" id="qg-coach-dots"></div>'
      + '<button type="button" class="qg-coach-x" aria-label="Stop the guide">' + ICON_X + '</button></div>'
      + '<div class="qg-coach-text" id="qg-coach-text"></div><div class="qg-coach-warn" id="qg-coach-warn"></div>';
    c.querySelector('.qg-coach-x').addEventListener('click', async () => {
      const ok = window.showConfirm ? await window.showConfirm('Stop the ' + NAME[S.game] + ' guide? Your room stays open.') : true;
      if (ok) endGuide();
    });
    document.body.appendChild(c);
    // v631: the screen starts under the guide (css: --qg-h), so it never covers a button
    const room = () => { if (c.offsetHeight) document.body.style.setProperty('--qg-h', (c.offsetHeight + 8) + 'px'); };
    if (window.ResizeObserver) new ResizeObserver(room).observe(c);
  }
  const step = GUIDE[S.guide - 1];
  if (!step) return;
  $('qg-coach-kick').textContent = step.kick;
  $('qg-coach-text').innerHTML = step.text();
  const warn = $('qg-coach-warn'); warn.classList.remove('show'); warn.textContent = '';
  let d = '';
  for (let i = 1; i <= GUIDE_STEPS; i++) d += '<i class="' + (i === S.guide ? 'on' : i < S.guide ? 'done' : '') + '"></i>';
  $('qg-coach-dots').innerHTML = d;
  c.classList.add('show');
  document.body.style.setProperty('--qg-h', (c.offsetHeight + 8) + 'px'); // before the next screen is drawn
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
  if (S.guide === 3 && createStep === 2 && passDirection !== 'cw') { nag(NAME[S.game] + ' goes one way. Tap Left (Clockwise), then ' + (document.body.classList.contains('sk-setup-v2') ? 'Next' : 'Confirm') + '.'); return; }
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
  if (S.guide && playerCount() < 2) { nag(NAME[S.game] + ' needs at least 2 players. Have a friend join, or tap Create Player.'); return; }
  return origStart.apply(this, arguments);
};

// A game that hasn't started yet
const freshNode = game => game === 'hotPotato'
  ? { v: 1, game, rounds: ROUNDS, round: 0, phase: 'ready', createdAt: Date.now() }
  : { v: 1, game: 'bankOrBust', rounds: ROUNDS, passes: 0, phase: 'roll', turnPts: 0, lastRoll: 0, seq: 0, createdAt: Date.now() };
function ensureQuickGameNode() {
  if (!db || !roomCode || !isHost) return;
  update(ref(db), { [`rooms/${roomCode}/quickGame`]: freshNode(S.game) })
    .catch(() => toast('Couldn’t set up ' + NAME[S.game] + '. Check your connection.', true));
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

const isPotato = () => !!(S.qg && S.qg.game === 'hotPotato');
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
const roundNow = () => isPotato() ? Math.max(1, S.qg.round || 0) : Math.min(ROUNDS, Math.floor(((S.qg && S.qg.passes) || 0) / nPlayers()) + 1);

function hostDuties() {
  if (!isHost || !S.room || !S.qg || !db || !roomCode) return;
  const st = S.room.status;
  // First look at a running game: remember how many players a round has
  if (st === 'playing' && !isPotato() && !S.qg.n) {
    update(ref(db), { [qp('n')]: players().filter(p => !p.knockedOut).length }).catch(() => {});
  }
  // 3 rounds done: scores become Victory Points, then the real ceremony
  if (st === 'playing' && S.qg.over && S.ending !== roomCode) {
    S.ending = roomCode;
    endGame();
  }
  // The game was ended during sudden death: let everyone back in
  if (st !== 'playing' && S.qg.sd) update(ref(db), endSudden()).catch(() => {});
  // Back in the lobby (Play Again): fresh game for next time
  if (st === 'lobby' && (S.qg.over || S.qg.passes || S.qg.n || S.qg.round) && S.resetting !== roomCode + ':' + S.qg.createdAt) {
    S.resetting = roomCode + ':' + S.qg.createdAt;
    S.ending = '';
    update(ref(db), { [`rooms/${roomCode}/quickGame`]: freshNode(S.qg.game) }).catch(() => {});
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
  if (isPotato()) return S.qg.phase === 'play' && serverNow() < S.qg.endsAt; // too late: it is about to go off in your hands
  if (S.anim) { try { haptic(10); } catch {} return false; } // wait for the die to land
  if (S.qg.phase === 'tie') return false;
  if (sudden()) { // roll-off: roll once, then pass to the next one who still has to
    const a = activePlayer();
    if (!a || !offRolls()[a.id] || offDone()) { if (!offDone()) toast('Roll first, then Pass.'); return false; }
    try { await update(ref(db), { [qp('who')]: null, [qp('lastRoll')]: 0 }); } catch { toast('Couldn’t pass. Check your connection.', true); return false; }
    return true;
  }
  const t = turnState();
  if (t.phase === 'roll') {
    toast('Roll, then Bank (or bust) before you Pass.');
    try { haptic([30, 40, 30]); } catch {}
    return false;
  }
  const passes = ((S.qg && S.qg.passes) || 0) + 1;
  const over = passes >= ROUNDS * nPlayers();
  const u = { [qp('passes')]: passes, [qp('phase')]: 'roll', [qp('turnPts')]: 0, [qp('lastRoll')]: 0, [qp('banked')]: 0, [qp('who')]: null };
  if (over) { if (tiedForFirst().length) u[qp('phase')] = 'tie'; else u[qp('over')] = true; }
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
// Nobody walks in or out of sudden death with the Skip button
const origSkip = window.toggleSelfSkip;
if (origSkip) window.toggleSelfSkip = function () {
  if (qgOn() && sudden()) { toast('Skip is off during a tiebreaker.'); return; }
  return origSkip.apply(this, arguments);
};
const origUndo = window.undoTurn;
window.undoTurn = function () {
  if (qgOn()) { toast('Undo is off in ' + NAME[S.qg.game] + '.'); return; }
  return origUndo && origUndo.apply(this, arguments);
};

// The result is decided here, before anything moves, and written at once.
// Every phone (this one too) then sees seq go up by one and plays the same
// throw, landing on that face, so nobody sees the number early.
function roll() {
  if (!qgOn() || !isActor() || S.rolling || S.anim) return;
  const t = turnState(), a = activePlayer();
  if (!a || S.qg.phase === 'tie') return;
  if (sudden()) {
    if (offRolls()[a.id] || !sudden().in[a.id]) return;
    S.rolling = true;
    try { haptic(12); } catch {}
    const r = 1 + Math.floor(Math.random() * 6);
    update(ref(db), { [qp('who')]: a.id, [qp('lastRoll')]: r, [qp('seq')]: (S.qg.seq || 0) + 1, [qp('sd/rolls/' + a.id)]: r })
      .catch(() => toast('Couldn’t roll. Check your connection.', true)).finally(() => { S.rolling = false; });
    return;
  }
  if (t.phase !== 'roll') return;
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
  if (sudden() || t.phase !== 'roll' || !t.turnPts || !a) return;
  const cur = ((S.qg.scores || {})[a.id]) || 0;
  try { haptic(20); } catch {}
  update(ref(db), {
    [qp('who')]: a.id, [qp('phase')]: 'banked', [qp('banked')]: t.turnPts, [qp('turnPts')]: 0,
    [qp(`scores/${a.id}`)]: cur + t.turnPts,
  }).catch(() => toast('Couldn’t bank. Check your connection.', true));
}

// ── The die ──
// A solid CSS cube. It rests, the rolled side straight at you (v631), where the avatar normally is. A throw
// happens in a layer on top (#qg-throw), aimed at that exact spot and size: the die
// tumbles in from the bottom, bounces, lands on `face` and stays there.
const REDUCED = (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
const LAND = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 2: [90, 0] };   // [rotateX, rotateY] that shows each face
const CUBE_FACES = [[1, 'rotateY(0deg)'], [6, 'rotateY(180deg)'], [3, 'rotateY(90deg)'], [4, 'rotateY(-90deg)'], [5, 'rotateX(90deg)'], [2, 'rotateX(-90deg)']];
const T_LAND = REDUCED ? 120 : 1150;   // die settles
const T_DONE = REDUCED ? 900 : 1950;   // the layer goes, the die stays, the result shows

// Light from the upper left: how bright each side is once `face` has landed
const TILT = [0, 0];
function shades(face) {
  const rad = d => d * Math.PI / 180;
  const rx = (v, d) => { const c = Math.cos(rad(d)), n = Math.sin(rad(d)); return [v[0], v[1] * c - v[2] * n, v[1] * n + v[2] * c]; };
  const ry = (v, d) => { const c = Math.cos(rad(d)), n = Math.sin(rad(d)); return [v[0] * c + v[2] * n, v[1], -v[0] * n + v[2] * c]; };
  const [tx, ty] = LAND[face], N = { 1: [0, 0, 1], 6: [0, 0, -1], 3: [1, 0, 0], 4: [-1, 0, 0], 5: [0, -1, 0], 2: [0, 1, 0] }, out = {};
  for (const k in N) { const v = rx(ry(rx(ry(N[k], ty), tx), TILT[1]), TILT[0]); out[k] = Math.min(1, 0.72 + 0.4 * Math.max(0, v[0] * -0.25 + v[1] * -0.62 + v[2] * 0.82)); }
  return out;
}
const pose = (x, y) => 'rotateX(' + TILT[0] + 'deg) rotateY(' + TILT[1] + 'deg) rotateX(' + x + 'deg) rotateY(' + y + 'deg)';
function cubeHTML(face, blank) {
  const sh = shades(face);
  let h = '<div class="qg-cube' + (blank ? ' blank' : '') + '" style="transform:' + pose(LAND[face][0], LAND[face][1]) + '">';
  // the inner sides close the gaps at the rounded corners
  CUBE_FACES.forEach(([n, rot]) => { h += '<b data-n="' + n + '" style="transform:' + rot + ' translateZ(calc(var(--qg-half) * 0.968));filter:brightness(' + (sh[n] * 0.93).toFixed(2) + ')"></b>'; });
  CUBE_FACES.forEach(([n, rot]) => {
    h += '<div class="qg-cface' + (n === 1 ? ' one' : '') + '" data-n="' + n + '" style="transform:' + rot + ' translateZ(var(--qg-half));filter:brightness(' + sh[n].toFixed(2) + ')">';
    for (let i = 0; i < 9; i++) h += '<i' + (PIPS[n].includes(i) ? ' class="on"' : '') + '></i>';
    h += '</div>';
  });
  return h + '</div>';
}
function ensureThrow() {
  let el = $('qg-throw');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'qg-throw';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<div class="qg-throw-dim"></div><div class="qg-throw-flash"></div>'
    + '<div class="qg-throw-stage"><div class="qg-throw-shadow"></div><div class="qg-throw-ring"></div>'
    + '<div class="qg-throw-fly"><div class="qg-throw-shake">' + cubeHTML(6) + '</div></div>'
    + '<div class="qg-throw-pop"></div></div>';
  document.body.appendChild(el);
  return el;
}
function restartAnim(node, cls) { if (!node) return; node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

function startThrow(face, seq) {
  const off = !!sudden(), bust = face === 1 && !off; // in a roll-off a 1 is just a low roll
  S.shown = S.lastT;
  S.anim = { seq, face };
  S.throwN++;
  const el = ensureThrow();
  const cube = el.querySelector('.qg-cube');
  const pop = el.querySelector('.qg-throw-pop');
  // Aim at the die on the turn screen
  const spot = document.querySelector('.screen.active .tt .qg-spot');
  const box = spot && spot.getBoundingClientRect();
  if (box && box.width) {
    el.style.setProperty('--qg-size', box.width + 'px');
    const st = el.querySelector('.qg-throw-stage');
    st.style.left = box.left + box.width / 2 + 'px';
    st.style.top = box.top + box.height / 2 + 'px';
  }
  const sh = shades(face);
  cube.querySelectorAll('[data-n]').forEach(f => { f.style.filter = 'brightness(' + (sh[f.dataset.n] * (f.tagName === 'B' ? 0.93 : 1)).toFixed(2) + ')'; });
  pop.textContent = bust ? 'BUST!' : (off ? '' : '+') + face;
  pop.classList.toggle('bust', bust);
  el.classList.remove('landed', 'bust', 'from-right');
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
  requestAnimationFrame(() => { cube.style.transform = pose(S.rx, S.ry); });
  diceSound();
  clearTimeout(S.tLand); clearTimeout(S.tDone);
  S.tLand = setTimeout(() => {
    el.classList.add('landed');
    if (!REDUCED) { restartAnim(el.querySelector('.qg-throw-ring'), 'go'); restartAnim(document.querySelector('.screen.active .tt-in'), 'qg-thud'); }
    if (bust) { el.classList.add('bust'); restartAnim(el.querySelector('.qg-throw-shake'), 'go'); restartAnim(el.querySelector('.qg-throw-flash'), 'go'); }
    try { haptic(bust ? [40, 50, 40] : 25); } catch {}
  }, T_LAND);
  S.tDone = setTimeout(endThrow, T_DONE);
}
function endThrow() {
  clearTimeout(S.tLand); clearTimeout(S.tDone);
  const el = $('qg-throw');
  if (el) el.classList.remove('show', 'landed', 'bust');
  S.anim = null; S.shown = null;
  render();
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
    burst(t0 + T_LAND / 1000 - 0.02, 0.14, 300, 1.1, 0.7);
    if (!REDUCED) { burst(t0 + 0.67, 0.08, 520, 1.2, 0.35); burst(t0 + 1.01, 0.05, 700, 1.4, 0.18); } // the two bounces
  } catch {}
}

// ═══════════════════════════════════════════
//  4. HOT POTATO
// ═══════════════════════════════════════════
const CATS = ['a pizza topping', 'something in a kitchen', 'an animal with four legs', 'something that is round', 'a board game', 'a kind of fruit', 'something you wear', 'a color', 'something cold', 'a country',
  'something at the beach', 'a farm animal', 'an ice cream flavor', 'something with wheels', 'a sport', 'something in a backpack', 'a vegetable', 'something loud', 'a job', 'something that flies',
  'a kind of drink', 'something in a bathroom', 'a musical instrument', 'something soft', 'a movie snack', 'a sea creature', 'something made of wood', 'a dessert', 'something in the sky', 'a body part',
  'something you plug in', 'a bird', 'something green', 'a holiday or celebration', 'something at a birthday party', 'a tool', 'a breakfast food', 'something in a garden', 'a kind of weather', 'something with buttons',
  'something you do on a rainy day', 'a sandwich filling', 'something at a zoo', 'a piece of furniture', 'something with a screen', 'something smaller than your hand', 'a school subject', 'something you take camping', 'a hobby', 'something that smells good',
  'a fairy tale character', 'something you can climb', 'a kind of candy', 'something in a toy box', 'a way to travel', 'something you find in a forest', 'an insect', 'something that is always wet', 'a thing with a tail', 'something you share'];

function potatoSVG(state) {
  const boom = state === 'boom';
  const burst = '<path class="qg-burst" d="M84 0l16 26 28-14 0 31 33 4-19 25 26 20-30 12 8 31-32-6-10 30-22-23-24 21-6-31-32 2 13-29-29-15 28-17-13-29 32 1 5-31 24 20z" fill="#ffd25e"/>';
  const calm = '<circle cx="64" cy="88" r="7" fill="#2a1a10"/><circle cx="104" cy="88" r="7" fill="#2a1a10"/><path d="M68 110c8 10 24 10 32 0" fill="none" stroke="#2a1a10" stroke-width="6" stroke-linecap="round"/>'
    + '<path d="M104 34c4-14 16-20 28-16" fill="none" stroke="#5b3a1e" stroke-width="7" stroke-linecap="round"/><path class="qg-spark" d="M134 4l4 9 10 1-7 7 3 10-10-5-9 6 2-11-8-7 11-1z" fill="#ffd25e"/>';
  const burnt = '<path d="M58 84l12 12M70 84l-12 12M98 84l12 12M110 84l-12 12" stroke="#1c120c" stroke-width="6" stroke-linecap="round"/><ellipse cx="84" cy="118" rx="9" ry="11" fill="#1c120c"/>';
  return '<svg aria-hidden="true" viewBox="0 0 168 168">' + (boom ? burst : '') + '<path d="M84 34c34-4 58 20 60 54 2 36-22 62-58 64-38 2-62-22-62-56 0-32 26-58 60-62z" fill="' + (boom ? '#5a4a42' : '#c98a4b') + '"/>'
    + '<ellipse cx="52" cy="66" rx="7" ry="4" fill="#3c1e0a" fill-opacity="0.35"/><ellipse cx="122" cy="122" rx="8" ry="5" fill="#3c1e0a" fill-opacity="0.35"/>' + (boom ? burnt : calm) + '</svg>';
}

// ── Tiebreakers (sudden death in Hot Potato, the roll-off in Bank or Bust) ──
let starting = false;
// quickGame/sd: { n: which one, in: { id: true }, was: { id: true }, winner? }. Players who are
// not in it are marked as skipped (players/<id>/knockedOut), so passing jumps over them with
// the app's own rules; `was` remembers who was already being skipped before.
const sudden = () => (S.qg && S.qg.sd) || null;
const nameOf = id => (players().find(p => p.id === id) || {}).name || 'Player';
const listNames = ids => { const n = ids.map(nameOf); return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };
// Who shares first place (only players who are still taking turns)
function tiedForFirst() {
  const sc = (S.qg && S.qg.scores) || {}, ps = players();
  const top = Math.max(0, ...ps.map(p => sc[p.id] || 0));
  const t = ps.filter(p => (sc[p.id] || 0) === top);
  const here = t.filter(p => !p.knockedOut);
  return top > 0 && t.length > 1 && here.length > 1 ? here.map(p => p.id) : [];
}
const roundOver = q => q.phase === 'boom' && (q.round || 0) >= ROUNDS;
// What the host's button does next: another round, sudden death, or the winner
function nextStep(q) {
  if (!roundOver(q)) return 'round';
  if (q.sd) return q.sd.winner ? 'finish' : 'sudden';
  return tiedForFirst().length ? 'sudden' : 'finish';
}
// The first of `ids` to have the turn: `from` if they are in, else the next one round the table
function firstOf(ids, from) {
  const ps = players(), at = Math.max(0, ps.findIndex(p => p.id === from));
  for (let k = 0; k < ps.length; k++) { const i = (at + k) % ps.length; if (ids.includes(ps[i].id)) return i; }
  return -1;
}
function endSudden() {
  const sd = sudden(), u = { [qp('sd')]: null };
  if (sd) players().forEach(p => { u[`rooms/${roomCode}/players/${p.id}/knockedOut`] = !!(sd.was || {})[p.id]; });
  return u;
}

// Everything that starts the next part of a tiebreaker between `ids`
function enterSudden(ids) {
  const old = sudden(), ps = players(), u = {};
  const was = old ? old.was || null : ps.reduce((o, p) => { if (p.knockedOut) o[p.id] = true; return o; }, {});
  u[qp('sd')] = { n: ((old && old.n) || 0) + 1, in: ids.reduce((o, id) => { o[id] = true; return o; }, {}), was };
  ps.forEach(p => { u[`rooms/${roomCode}/players/${p.id}/knockedOut`] = !ids.includes(p.id); });
  return u;
}
const stillIn = () => { const sd = sudden(); return sd ? Object.keys(sd.in || {}).filter(id => players().some(p => p.id === id)) : []; };

// ── Bank or Bust: the roll-off ──
// phase 'tie' = the host's button is next, 'off' = everyone in sd/in rolls once (sd/rolls)
const offRolls = () => (sudden() && sudden().rolls) || {};
const offDone = () => stillIn().every(id => offRolls()[id]);
async function startOff() {
  if (!isHost || starting || !qgOn() || isPotato() || S.qg.phase !== 'tie' || (sudden() && sudden().winner)) return;
  const ids = sudden() ? stillIn() : tiedForFirst(), ps = players(), a = activePlayer();
  if (!ids.length) return;
  starting = true;
  const u = enterSudden(ids), next = a && ps[(ps.findIndex(p => p.id === a.id) + 1) % ps.length], at = firstOf(ids, next && next.id);
  Object.assign(u, { [qp('phase')]: 'off', [qp('who')]: null, [qp('lastRoll')]: 0, [`rooms/${roomCode}/activePlayerIndex`]: at, [`rooms/${roomCode}/turnClock`]: { id: ps[at].id, at: serverNow() } });
  try { await update(ref(db), u); } catch { toast('Couldn’t start the roll-off. Check your connection.', true); }
  starting = false;
}
async function finishOff() {
  const n = sudden().n, here = stillIn();
  try {
    await runTransaction(ref(db, `rooms/${roomCode}/quickGame`), q => {
      if (!q) return q;
      if (q.phase !== 'off' || !q.sd || q.sd.n !== n) return; // another phone was first
      const rolls = q.sd.rolls || {}, best = Math.max(0, ...here.map(id => rolls[id] || 0));
      const top = here.length < 2 ? here : here.filter(id => (rolls[id] || 0) === best);
      q.phase = 'tie';
      q.sd.in = top.reduce((o, id) => { o[id] = true; return o; }, {});
      if (top.length === 1) { q.scores = q.scores || {}; q.sd.winner = top[0]; q.scores[top[0]] = (q.scores[top[0]] || 0) + 1; }
      return q;
    });
  } catch {}
}
// Everyone has rolled: let the last die land and be seen, then settle it
let offAt = 0;
setInterval(() => {
  if (!qgOn() || isPotato() || S.qg.phase !== 'off' || !sudden() || !(stillIn().length < 2 || offDone())) { offAt = 0; return; }
  if (!offAt) offAt = Date.now();
  if ((isHost || isActor()) && !S.anim && Date.now() - offAt > T_DONE + 1100) { offAt = Date.now(); finishOff(); }
}, 200);

// The host starts every round. The timer is 20 seconds plus a random bit that grows
// with the number of players (sudden death: from 12 seconds); endsAt is in server time,
// so every phone agrees.
async function startRound() {
  const q = S.qg;
  if (!isHost || starting || !qgOn() || !isPotato() || q.phase === 'play') return;
  const step = nextStep(q);
  if (step === 'finish') return;
  starting = true;
  const used = q.used || {}, fresh = CATS.map((c, i) => i).filter(i => !used[i]), left = fresh.length ? fresh : CATS.map((c, i) => i);
  const cat = left[Math.floor(Math.random() * left.length)];
  const ps = players(), now = serverNow(), u = { [qp('phase')]: 'play', [qp('cat')]: CATS[cat], [qp('used/' + cat)]: true, [qp('burned')]: null };
  // Whoever was burned starts the next round (a last-moment pass may have moved the turn)
  let at = q.burned ? ps.findIndex(p => p.id === q.burned && !p.knockedOut) : -1, n = ps.length;
  if (step === 'sudden') {
    const ids = q.sd ? stillIn() : tiedForFirst();
    Object.assign(u, enterSudden(ids));
    at = firstOf(ids, q.burned);
    n = ids.length;
  } else u[qp('round')] = (q.round || 0) + 1;
  u[qp('endsAt')] = now + (step === 'sudden' ? 12000 : 20000) + Math.floor(Math.random() * (12000 + 3000 * Math.min(n, 8)));
  if (at >= 0) u[`rooms/${roomCode}/activePlayerIndex`] = at;
  const first = at >= 0 ? ps[at] : activePlayer();
  if (first) u[`rooms/${roomCode}/turnClock`] = { id: first.id, at: now };
  try { await update(ref(db), u); } catch { toast('Couldn’t start the round. Check your connection.', true); }
  starting = false;
}
// Time is up. The host's phone does this; another phone steps in if it doesn't.
let exploding = '';
async function explode() {
  const sdn = (sudden() || {}).n || 0, key = roomCode + ':' + S.qg.createdAt + ':' + S.qg.round + ':' + sdn, a = activePlayer(), room = S.room, code = roomCode;
  if (!a || exploding === key) return;
  exploding = key;
  const ids = players().map(p => p.id), round = S.qg.round;
  try {
    const res = await runTransaction(ref(db, `rooms/${code}/quickGame`), q => {
      if (!q) return q;
      if (q.phase !== 'play' || q.round !== round || ((q.sd && q.sd.n) || 0) !== sdn) return; // another phone was first
      q.phase = 'boom'; q.burned = a.id; q.scores = q.scores || {};
      if (q.sd) {
        // Out. The last one left wins, with one more point
        const left = Object.keys(q.sd.in || {}).filter(id => id !== a.id && ids.includes(id));
        q.sd.in = left.reduce((o, id) => { o[id] = true; return o; }, {});
        if (left.length < 2) { q.sd.winner = left[0] || a.id; q.scores[q.sd.winner] = (q.scores[q.sd.winner] || 0) + 1; }
        return q;
      }
      ids.forEach(id => { if (id !== a.id) q.scores[id] = (q.scores[id] || 0) + 1; });
      return q;
    });
    // count the turn that just ended, for Most / Least Time Taken
    if (res && res.committed) await update(ref(db, `rooms/${code}`), turnTimeUpdates(room, a.id, null));
  } catch { exploding = ''; }
}
setInterval(() => {
  if (!qgOn() || !isPotato() || S.qg.phase !== 'play' || !S.qg.endsAt) return;
  const now = serverNow();
  if (now >= S.qg.endsAt + (isHost ? 0 : 2500)) { explode(); return; }
  if (isActor() && now < S.qg.endsAt && Date.now() - S.tickAt > 780) { S.tickAt = Date.now(); tick(); }
}, 120);
function tick() {
  try {
    if (!soundModeEnabled()) return;
    const ctx = getAudioContext(), o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = 'square'; o.frequency.value = 1100;
    g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.05);
  } catch {}
}
function boomSound() {
  try {
    if (!soundModeEnabled()) return;
    const ctx = getAudioContext(), t = ctx.currentTime, n = Math.floor(ctx.sampleRate * 0.7), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.5);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; f.type = 'lowpass'; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.6); g.gain.value = 0.9;
    src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(t);
  } catch {}
}

// ═══════════════════════════════════════════
//  5. WHAT THE TURN SCREEN SHOWS
// ═══════════════════════════════════════════
const pts = n => n + (n === 1 ? ' point' : ' points');
// `extra`: points of this turn that are not banked yet, shown next to the banked score
function scoresHTML(who, extra) {
  const sc = S.qg.scores || {}, sd = sudden(), cls = p => (p.id === who ? 'on' : '') + (sd && !(sd.in || {})[p.id] && sd.winner !== p.id ? ' gone' : '');
  // the roll-off only shows who is rolling
  const ps = players().filter(p => isPotato() || !sd || (sd.in || {})[p.id] || offRolls()[p.id]);
  return '<div class="tt-timer qg-strip' + (ps.length > 3 ? ' many' : '') + '">' + ps.map(p => '<span' + (cls(p).trim() ? ' class="' + cls(p).trim() + '"' : '') + '><i>' + esc(p.name) + '</i><b>' + (sc[p.id] || 0) + '</b>' + (extra && p.id === who ? '<em>+' + extra + '</em>' : offRolls()[p.id] && !(S.anim && p.id === S.qg.who) ? '<em aria-label="rolled ' + offRolls()[p.id] + '">' + offRolls()[p.id] + '</em>' : '') + '</span>').join('') + '</div>';
}
const wideBtn = (act, text, cls) => '<button type="button" class="qg-act wide ' + (cls || '') + '" data-tt="quick" data-do="' + act + '">' + text + '</button>';

// turn-tracker.js calls this each time it draws. act: null = the normal Pass card / Nudge
window.quickGameView = function () {
  if (!qgOn()) return null;
  return isPotato() ? potatoView() : bankView();
};
window.quickGamePress = function (act) {
  if (act === 'roll') roll();
  if (act === 'bank') bank();
  if (act === 'round') startRound();
  if (act === 'off') startOff();
  if (act === 'finish' && isHost) update(ref(db), Object.assign(sudden() ? endSudden() : {}, { [qp('over')]: true })).catch(() => toast('Couldn’t end the game. Check your connection.', true));
};

function bankView() {
  const a = activePlayer();
  if (!a) return null;
  const actor = isActor(), me = actor && a.id === myId;
  if (S.qg.phase === 'tie' || sudden()) return offView(a, actor, me);
  const none = { phase: 'roll', turnPts: 0, lastRoll: 0, banked: 0 };
  // While the die is in the air the screen keeps what it showed before the roll
  const t = S.anim ? (S.shown || none) : turnState();
  const had = ((S.qg.scores || {})[a.id]) || 0; // already banked
  let line, act = null;
  if (t.phase === 'banked') line = pts(t.banked) + ' banked' + (had > t.banked ? '. Total: ' + had : '');
  else if (t.phase === 'bust') line = had ? 'Rolled a 1. Still at ' + had + '.' : 'Rolled a 1. No points this turn.';
  else if (t.turnPts) line = had ? had + ' banked + ' + t.turnPts + ' this turn = ' + (had + t.turnPts) : pts(t.turnPts) + ' this turn';
  else line = me ? 'Roll as often as you like. A 1 loses it all.' : actor ? 'Roll for ' + a.name + '. A 1 loses it all.' : 'About to roll…';
  if (actor && t.phase === 'roll') {
    act = t.turnPts
      ? '<div class="tt-passes"><button type="button" class="qg-act" data-tt="quick" data-do="roll"><i>Risk it</i><b>Roll again</b></button>'
        + '<button type="button" class="qg-act gold" data-tt="quick" data-do="bank"><i>Keep them</i><b>Bank ' + t.turnPts + '</b></button></div>'
      : wideBtn('roll', 'Roll');
  }
  const face = t.lastRoll || 6;
  return {
    name: NAME.bankOrBust, head: 'Round ' + roundNow() + ' of ' + ROUNDS, line, act, scores: scoresHTML(a.id, t.phase === 'roll' ? t.turnPts : 0),
    hero: dieHero(face, !t.lastRoll),
  };
}
const dieHero = (face, blank) => '<div class="qg-spot' + (S.anim ? ' away' : '') + '" role="img" aria-label="' + (blank ? 'Die' : 'Die showing ' + face) + '"><span class="qg-rest"></span>' + cubeHTML(face, blank) + '</div>';

function offView(a, actor, me) {
  const q = S.qg, sd = sudden(), rolls = offRolls(), ids = sd ? stillIn() : tiedForFirst();
  const hostName = nameOf(S.room && S.room.host), wait = text => '<div class="tt-alone">' + text + '</div>', all = ids.length > 2 ? ' all ' : ' both ';
  const v = { name: NAME.bankOrBust, head: 'Roll-off', scores: scoresHTML(a.id), noSkip: !!sd, act: null };
  if (q.phase === 'tie') {
    const w = sd && sd.winner, r = ids.length ? rolls[ids[0]] || 0 : 0;
    Object.assign(v, w ? { who: w, title: nameOf(w) + ' wins!', line: rolls[w] ? 'Won the roll-off with a ' + rolls[w] : 'Won the roll-off', scores: scoresHTML(w) }
      : sd ? { title: 'Tied again!', line: listNames(ids) + all + 'rolled a ' + r }
        : { title: 'It’s a tie!', line: listNames(ids) + all + 'have ' + ((q.scores || {})[ids[0]] || 0) + '. Highest roll wins.' });
    v.hero = dieHero((w ? rolls[w] : r) || 6, !(w ? rolls[w] : r));
    v.act = isHost ? wideBtn(w ? 'finish' : 'off', w ? 'See who won' : sd ? 'Roll again' : 'Start the roll-off', 'gold low') : wait('Waiting for ' + esc(hostName));
    return v;
  }
  const got = S.anim ? 0 : rolls[a.id] || 0;
  v.line = got ? 'Rolled a ' + got : me ? 'One roll. Highest wins.' : actor ? 'Roll once for ' + a.name + '. Highest wins.' : 'One roll each. Highest wins.';
  v.hero = dieHero(got || 6, !got);
  if (actor) v.act = !got ? wideBtn('roll', 'Roll') : offDone() ? wait('And the winner is…') : null;
  v.watching = sd && !(sd.in || {})[myId] ? 'Roll-off: ' + listNames(ids) + '. Highest roll wins.' : '';
  return v;
}

function potatoView() {
  const q = S.qg, a = activePlayer();
  if (!a) return null;
  const hostName = (players().find(p => p.id === (S.room && S.room.host)) || {}).name || 'the host';
  const wait = text => '<div class="tt-alone">' + text + '</div>';
  const sd = sudden(), v = { name: NAME.hotPotato, head: sd ? 'Sudden death' : 'Round ' + roundNow() + ' of ' + ROUNDS, act: null, scores: scoresHTML(a.id), noSkip: !!sd };
  if (q.phase === 'ready') return Object.assign(v, {
    title: 'Hot Potato', scores: '', line: 'Say something that fits, then pass. No repeats! Don’t have the turn when time runs out.',
    hero: '<div class="qg-potato">' + potatoSVG() + '</div>', act: isHost ? wideBtn('round', 'Start round 1', 'gold low') : wait('Waiting for ' + esc(hostName) + ' to start'),
  });
  if (q.phase === 'boom') {
    const step = nextStep(q), b = q.burned ? nameOf(q.burned) : 'Someone';
    let title = b + ' got burned!', line = 'Everyone else gets a point', btn = 'Start round ' + ((q.round || 0) + 1), what = 'start round ' + ((q.round || 0) + 1);
    if (step === 'sudden') { btn = 'Start sudden death'; what = 'start sudden death'; }
    if (step === 'finish') btn = 'See who won';
    if (sd) {
      title = b + (sd.winner === q.burned ? ' wins!' : ' is out!');
      line = sd.winner ? nameOf(sd.winner) + ' wins sudden death!' : listNames(Object.keys(sd.in || {})) + ' keep going';
      if (step === 'sudden') { btn = 'Keep going'; what = 'keep going'; }
    } else if (step === 'sudden') line = listNames(tiedForFirst()) + ' are tied for first!';
    return Object.assign(v, {
      who: q.burned, scores: scoresHTML(q.burned), title, line, hero: '<div class="qg-potato boom">' + potatoSVG('boom') + '</div>',
      act: isHost ? wideBtn(step === 'finish' ? 'finish' : 'round', btn, 'gold low') : wait('Waiting for ' + esc(hostName) + (step === 'finish' ? '' : ' to ' + what)),
    });
  }
  return Object.assign(v, { line: 'Name ' + q.cat + (isActor() ? ', then pass' : ''), hero: '<div class="qg-potato live">' + potatoSVG() + '</div>', watching: sd && !(sd.in || {})[myId] ? 'Sudden death: ' + listNames(Object.keys(sd.in || {})) + '. Whoever is burned is out.' : '' });
}

function render() {
  const on = qgOn();
  document.body.classList.toggle('qg-on', on);
  if (!on) {
    if (S.anim) { clearTimeout(S.tLand); clearTimeout(S.tDone); S.anim = null; S.shown = null; const el = $('qg-throw'); if (el) el.classList.remove('show', 'landed', 'bust'); }
    return;
  }
  if (isPotato()) {
    // The boom, once, on every phone that was watching
    const key = S.qg.createdAt + ':' + S.qg.round + ':' + ((S.qg.sd || {}).n || 0) + ':' + S.qg.phase;
    if (S.qg.phase === 'boom' && S.boomKey && S.boomKey !== key) { boomSound(); try { haptic([80, 40, 160]); } catch {} }
    S.boomKey = key;
  } else {
    // A new roll (seq up by exactly one while we were watching): throw the 3D die
    const t = turnState(), seq = t.seq || 0;
    if (S.lastSeq !== -1 && seq === S.lastSeq + 1 && t.lastRoll && !S.anim) startThrow(t.lastRoll, seq);
    S.lastSeq = seq;
    if (!S.anim) S.lastT = t;
  }
  if (window.drawTurnTracker) window.drawTurnTracker();
  // Many players: keep whoever has the turn in view in the score strip
  const strip = document.querySelector('.screen.active .tt .qg-strip.many'), cur = strip && strip.querySelector('.on');
  if (cur) strip.scrollLeft = cur.offsetLeft - (strip.clientWidth - cur.offsetWidth) / 2;
}
// Re-draw when the screen flips between turn and waiting
let lastScreen = '';
try {
  const mo = new MutationObserver(() => {
    const now = screenOn('active') ? 'active' : screenOn('waiting') ? 'waiting' : '';
    if (now === lastScreen) return;
    lastScreen = now;
    if (now && S.guide) endGuide(true); // the game is on: the guide goes at once
    if (S.qg) render();
  });
  ['screen-active', 'screen-waiting'].forEach(id => { const el = $(id); if (el) mo.observe(el, { attributes: true, attributeFilter: ['class'] }); });
} catch {}
