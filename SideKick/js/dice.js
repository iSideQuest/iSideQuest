// dice.js — Dice (v640): a game feature. Anyone in the game rolls, everybody sees it.
// Mockup: Design canvas "SideKick: play without turns, and shared dice".
//
// ROOM DATA   rooms/<code>/dice        no database rules needed: it sits in the room, like counters
//   on   true
//   log  { <key>: { by, n, s, d: [..], re, t } }   the last rolls. s = sides, re = rerolled some,
//                                                  t = came from Roll Together (not thrown on the table again)
//   all  { id, by, s, n, who: { <player>: name }, in: { <player>: [..] }, show }   Roll Together
//
// ON SCREEN
//   Dice button in the bottom bar (turn-tracker.js asks for it: diceDock) → the sheet: My roll, Roll Together, Recent
//   A roll lands in the middle of the table on every phone (Circle, Square), or on a card at the top (Simple)
//   Your own roll: the sheet goes away (v643) and the dice roll over the table. Tap them there to keep some and reroll
//   Roll Together opens on everybody's phone. What was rolled stays hidden until all are in, or "Show now"
// The host's phone also rolls for created players. Quick games never show dice.
import { onValue, push, ref, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { diceSound, isDie, paintDie, tumble } from './dice-throw.js';
import { throwDice } from './dice-roll.js';
import { haptic } from './haptics.js';
import { db, isHost, localPlayers, myId, roomCode } from './main.js';
import { esc, face, ic, who } from './turn-tracker.js';

const KINDS = [4, 6, 8, 10, 12, 20], MOST = 6, KEEP = 20;
const LAND = 950, SHOW = 8500, NEXT = 3600; // dice turning in place; how long a roll stays on the table; the least when another one waits
const CALM = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
const I = {
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.800 8.800h.01M15.200 15.200h.01M12 12h.01" stroke-width="3"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', minus: '<path d="M5 12h14"/>', plus: '<path d="M5 12h14M12 5v14"/>', ok: '<path d="M5 12.500l4.700 4.700L19 7.500"/>'
};
const $ = id => document.getElementById(id);
const say = m => { try { window.showToast(m); } catch {} };
const sum = d => d.reduce((a, b) => a + b, 0);
const setName = (n, s) => (s === 6 ? (n === 1 ? '1 die' : n + ' dice') : n + 'd' + s); // plain words for ordinary dice
const rnd = s => { // every side equally likely
  const a = new Uint32Array(1), top = Math.floor(4294967296 / s) * s;
  do crypto.getRandomValues(a); while (a[0] >= top);
  return a[0] % s + 1;
};
const dieHTML = (s, v, cls) => '<canvas class="dr-die ' + (cls || '') + '" data-s="' + s + '" data-v="' + v + '" aria-hidden="true"></canvas>';

// ═══════════════════════════════════════════
//  1. THE FEATURE (host): Step 3, Room Settings in a game, presets
// ═══════════════════════════════════════════
let draft = false;
Object.defineProperty(window, 'featureDiceEnabled', { get: () => draft, set: v => { draft = !!v; }, configurable: true });
export const diceForRoom = () => (draft ? { on: true } : null);
export const diceUpdates = () => ({ ['rooms/' + roomCode + (draft ? '/dice/on' : '/dice')]: draft || null });
export const loadDice = () => { draft = on; }; // Room Settings in a game starts from what the room has
window.skDiceForRoom = diceForRoom;
window.skUseDice = v => { draft = !!v; };

// ═══════════════════════════════════════════
//  2. WHAT IS IN THE ROOM
// ═══════════════════════════════════════════
let on = false, log = [], all = null, fresh = true;
const seen = new Set();
// Anything read from the room goes through these first
const dice = (s, d) => { const a = Object.values(d || {}).map(Number).slice(0, MOST); return a.length && a.every(v => isDie(s, v)) ? a : null; };
function cleanRoll(x) {
  const s = Number(x && x.s), d = x && dice(s, x.d);
  return d ? { by: String(x.by), n: String(x.n || 'Player').slice(0, 20), s, d, re: !!x.re, t: !!x.t } : null;
}
function cleanAll(x) {
  const s = Number(x && x.s), n = Number(x && x.n), w = (x && x.who) || {};
  if (!x || !x.id || !KINDS.includes(s) || !(n >= 1 && n <= MOST) || !Object.keys(w).length) return null;
  const a = { id: String(x.id), by: String(x.by), s, n, who: {}, in: {}, show: !!x.show };
  Object.keys(w).forEach(p => { a.who[p] = String(w[p]).slice(0, 20); const d = dice(s, x.in && x.in[p]); if (d) a.in[p] = d; });
  return a;
}
const player = id => (localPlayers || []).find(p => p.id === id);
// Players this phone rolls for: its own, and on the host's phone the created ones
const mine = () => (localPlayers || []).filter(p => p.id === myId || (isHost && p.standin));
const missing = a => Object.keys(a.who).filter(p => !a.in[p] && player(p)); // somebody who left is not waited for
const done = a => !!a && (a.show || !missing(a).length);
const myNext = a => (a && !done(a) ? mine().find(p => a.who[p.id] && !a.in[p.id]) : null);
const playing = () => on && !document.body.classList.contains('qg-on') && !!document.querySelector('#screen-active.active, #screen-waiting.active');

let wasDone = true, lastTurn = null;
function fromRoom(r) {
  on = !!(r.dice && r.dice.on) && r.status === 'playing';
  const l = (r.dice && r.dice.log) || {};
  log = Object.keys(l).sort().map(k => [k, cleanRoll(l[k])]).filter(x => x[1]);
  const before = all;
  all = cleanAll(r.dice && r.dice.all);
  if (!on) { shut(); clearTable(); }
  log.forEach(([k, x]) => { if (!seen.has(k)) { seen.add(k); if (!fresh && !x.t && on) toTable(x); } });
  if (on && all && !fresh) {
    if (!before || before.id !== all.id) { wasDone = false; if (myNext(all)) called(); }
    if (!wasDone && done(all)) { if (ui.open === 'all') reveal = true; else say('Roll Together: ' + result(all).text); }
  }
  wasDone = done(all);
  // Your turn has come: last turn's kept dice are let go
  const turn = window._currentActivePlayerId;
  if (turn !== lastTurn) { lastTurn = turn; if (!busy && mine().some(p => p.id === turn)) { ui.as = null; clearHand(); } }
  fresh = false;
  if (reveal && !busy) { reveal = false; throwAll(); } else drawSheet();
}
// Roll Together: everybody's dice come in from all sides and roll out to their players
let reveal = false;
function throwAll() {
  drawSheet();
  const box = $('dice-sheet'), el = box.firstElementChild, list = [...el.querySelectorAll('.dr-mini canvas')];
  haptic(20);
  if (CALM || !list.length || list.length > 30) { diceSound(0); return; }
  busy = true; el.classList.add('hush');
  const W = box.clientWidth, H = box.clientHeight, show = () => el.classList.remove('hush');
  flying = throwDice({ root: box, dice: list.map(c => ({ s: Number(c.dataset.s), v: Number(c.dataset.v) })), r: list.length < 9 ? 38 : list.length < 17 ? 30 : 24, area: { x0: 0, y0: 0, x1: W, y1: H }, from: 'edges', places: placesOf(box, list),
    onHit: v => haptic(v > 0.6 ? 12 : 6), onStill: () => { haptic(18); el.classList.add('hush-dice'); show(); }, onDone: () => { flying = null; busy = false; show(); el.classList.remove('hush-dice'); drawSheet(); } });
}

// ═══════════════════════════════════════════
//  3. ROLLING
// ═══════════════════════════════════════════
const ui = { open: null, as: null };
let hand = { s: 6, n: 2, d: null, held: [] }, busy = false, guard = 0, noTap = 0;
try { const c = JSON.parse(localStorage.getItem('sk_dice')); if (KINDS.includes(c.s) && c.n >= 1 && c.n <= MOST) Object.assign(hand, { s: c.s, n: Math.floor(c.n) }); } catch {}
const clearHand = () => { hand.d = null; hand.held = []; };
function setHand(s, n) {
  if (busy) return;
  hand = { s, n: Math.max(1, Math.min(MOST, n)), d: null, held: [] };
  try { localStorage.setItem('sk_dice', JSON.stringify({ s: hand.s, n: hand.n })); } catch {}
  haptic(5); drawSheet();
}
// Who the next roll on this phone is for
function roller() {
  const m = mine();
  return m.find(p => p.id === ui.as) || m.find(p => p.id === window._currentActivePlayerId && p.standin) || m.find(p => p.id === myId) || m[0] || null;
}
const save = up => update(ref(db), up).catch(e => { console.error('[SK] dice', e); say('Could not send that roll'); });

let flying = null; // the throw over the sheet (Roll Together)
// Where dice lie at the end: the middle and size of each canvas, measured in root
const placesOf = (root, list) => () => {
  const R = root.getBoundingClientRect(), all = list.map(c => c.getBoundingClientRect());
  return list.length && list[0].isConnected && all[0].width ? all.map(b => ({ x: b.left - R.left + b.width / 2, y: b.top - R.top + b.height / 2, px: b.width })) : null;
};
function roll(flick) {
  const p = roller();
  if (busy || !p || !on) return;
  if (hand.d && hand.held.filter(Boolean).length >= hand.n) clearHand(); // everything was kept: a new roll
  const kept = hand.d ? hand.held.filter(Boolean).length : 0, at = 'rooms/' + roomCode + '/dice/log', key = push(ref(db, at)).key;
  hand.d = Array.from({ length: hand.n }, (_, i) => (kept && hand.held[i] ? hand.d[i] : rnd(hand.s)));
  const x = { by: p.id, n: who(p), s: hand.s, d: hand.d, re: kept > 0 }, up = { [at + '/' + key]: x };
  log.slice(0, Math.max(0, log.length + 1 - KEEP)).forEach(([k]) => { up[at + '/' + k] = null; });
  busy = true;
  seen.add(key); // thrown from here, not when it comes back from the room
  save(up);
  shut(true); // the dice roll on the table, so the sheet goes away
  toTable({ ...x, own: true, kept: hand.held.map(Boolean), flick });
}

// Roll Together: the results of the last one go to Recent when a new one starts
function startAll(ids) {
  const list = (localPlayers || []).filter(p => (ids ? ids.includes(p.id) : !p.knockedOut));
  if (!on || !list.length) return;
  const at = 'rooms/' + roomCode + '/dice', id = push(ref(db, at + '/log')).key, up = {};
  if (all) Object.keys(all.in).forEach(p => { up[at + '/log/' + all.id + '-' + p.replace(/[.#$/[\]]/g, '')] = { by: p, n: all.who[p], s: all.s, d: all.in[p], re: false, t: true }; });
  log.slice(0, Math.max(0, log.length + Object.keys(up).length - KEEP)).forEach(([k]) => { up[at + '/log/' + k] = null; });
  up[at + '/all'] = { id, by: myId, s: ids && all ? all.s : hand.s, n: ids && all ? all.n : hand.n, who: Object.fromEntries(list.map(p => [p.id, who(p)])) };
  haptic(12);
  save(up);
}
function rollIn() {
  const p = myNext(all);
  if (!p) return;
  haptic(20); diceSound(0);
  save({ ['rooms/' + roomCode + '/dice/all/in/' + p.id]: Array.from({ length: all.n }, () => rnd(all.s)) });
}
function result(a) {
  const list = Object.keys(a.in).sort((x, y) => sum(a.in[y]) - sum(a.in[x])), best = list.length ? sum(a.in[list[0]]) : 0, top = list.filter(p => sum(a.in[p]) === best), names = top.map(p => a.who[p]);
  return { list, top, text: !top.length ? 'Nobody rolled' : top.length > 1 ? 'Tie: ' + names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : list.length > 1 ? names[0] + ' rolled highest' : names[0] + ' rolled ' + best };
}
// Someone started Roll Together. It opens by itself, unless something else is on top of the game.
// Taps are ignored for a moment: a finger on its way to Pass must not roll
function called() {
  haptic(15);
  const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  if (ui.open || (playing() && top && top.closest('.tt'))) { guard = all.by === myId ? 0 : performance.now() + 800; open('all'); }
  else say((all.who[all.by] || 'Somebody') + ' wants everyone to roll');
}

// ═══════════════════════════════════════════
//  4. THE SHEET
// ═══════════════════════════════════════════
function open(tab) {
  if (!playing()) return;
  if (busy && !flying) { if (over) over.stop(); busy = false; } // opened during your own throw: the dice lie still at once
  let box = $('dice-sheet');
  if (!box) {
    box = document.createElement('div');
    box.id = 'dice-sheet';
    box.innerHTML = '<div class="dr-sheet" role="dialog" aria-modal="true" aria-label="Dice"></div>';
    box.addEventListener('click', tap);
    // Flick the dice to throw them
    let f = null;
    box.addEventListener('pointerdown', e => { f = e.isPrimary && ui.open === 'mine' && !busy && e.target.closest('.dr-tray') ? { id: e.pointerId, pts: [[e.clientX, e.clientY, e.timeStamp]] } : null; });
    box.addEventListener('pointermove', e => { if (f && e.pointerId === f.id) { f.pts.push([e.clientX, e.clientY, e.timeStamp]); if (f.pts.length > 40) f.pts.shift(); } });
    box.addEventListener('pointercancel', () => { f = null; });
    box.addEventListener('pointerup', e => {
      if (!f || e.pointerId !== f.id) return;
      const z = [e.clientX, e.clientY, e.timeStamp], a = f.pts.find(p => z[2] - p[2] < 110) || f.pts[f.pts.length - 1], dx = z[0] - a[0], dy = z[1] - a[1], far = Math.hypot(dx, dy), v = far / Math.max(8, z[2] - a[2]) * 1000;
      const long = Math.hypot(z[0] - f.pts[0][0], z[1] - f.pts[0][1]);
      f = null;
      if (long < 30 || v < 350 || busy || performance.now() < guard) return;
      noTap = performance.now() + 350; // the click that follows is not a tap on a die
      const B = box.getBoundingClientRect();
      roll({ x: z[0] - B.left, y: z[1] - B.top, a: Math.atan2(dy, dx), speed: Math.max(1000, Math.min(2600, v * 1.15)) });
    });
    document.body.appendChild(box);
  }
  ui.open = tab;
  drawSheet();
  clearTimeout(going); box.classList.remove('going');
  box.classList.add('show');
}
// thrown: it slides away. It still catches taps for a moment, so a double tap on Roll can't press Pass under it
let going = 0;
function shut(thrown) {
  if (!ui.open) return;
  ui.open = null;
  if (flying) flying.stop();
  const box = $('dice-sheet');
  box.classList.remove('show');
  if (thrown) { box.classList.add('going'); going = setTimeout(() => box.classList.remove('going'), 450); }
  if (window.drawTurnTracker) window.drawTurnTracker();
}
function tap(e) {
  if (!ui.open) return;
  if (e.target.id === 'dice-sheet') { if (performance.now() > guard) shut(); return; }
  const b = e.target.closest('[data-do]');
  if (!b || performance.now() < guard || performance.now() < noTap) return;
  const a = b.dataset.do, v = b.dataset.v;
  if (a === 'close') shut();
  else if (a === 'tab') { if (flying) flying.stop(); if (!busy) { haptic(5); open(v); } }
  else if (a === 'kind') setHand(Number(v), hand.n);
  else if (a === 'count') setHand(hand.s, hand.n + Number(v));
  else if (a === 'hold') { if (!busy && hand.d) { haptic(8); hand.held[v] = !hand.held[v]; drawSheet(); } }
  else if (a === 'as') { if (!busy && v !== (roller() || {}).id) { ui.as = v; clearHand(); haptic(5); drawSheet(); } }
  else if (a === 'roll') roll();
  else if (a === 'start') startAll();
  else if (a === 'again') startAll(Object.keys(all.who));
  else if (a === 'tie') startAll(result(all).top);
  else if (a === 'in') rollIn();
  else if (a === 'show') save({ ['rooms/' + roomCode + '/dice/all/show']: true });
  else if (a === 'new') { ui.pick = all.id; drawSheet(); }
}

const btn = (a, label, cls, off) => '<button type="button" class="dr-go ' + (cls || '') + '" data-do="' + a + '"' + (off ? ' disabled' : '') + '>' + label + '</button>';
const faceOf = (id, name) => face(player(id) || { id, name, avatar: '', color: '' });
function pickerHTML() {
  return '<div class="dr-kinds" role="group" aria-label="Kind of die">' + KINDS.map(s => '<button type="button" data-do="kind" data-v="' + s + '" aria-pressed="' + (s === hand.s) + '">d' + s + '</button>').join('') + '</div>'
    + '<div class="dr-count"><button type="button" data-do="count" data-v="-1" aria-label="One die fewer"' + (hand.n < 2 ? ' disabled' : '') + '>' + ic(I.minus, 3) + '</button><strong aria-live="polite">' + (hand.n === 1 ? '1 die' : hand.n + ' dice') + '</strong><button type="button" data-do="count" data-v="1" aria-label="One die more"' + (hand.n >= MOST ? ' disabled' : '') + '>' + ic(I.plus, 3) + '</button></div>';
}
function mineHTML() {
  const d = hand.d, kept = d ? hand.held.filter(Boolean).length : 0, left = hand.n - kept, m = mine(), me = roller();
  let h = '';
  if (m.length > 1) h += '<div class="dr-as" role="group" aria-label="Who is rolling">' + m.map(p => '<button type="button" data-do="as" data-v="' + esc(p.id) + '" aria-pressed="' + (p === me) + '">' + face(p) + '<b>' + esc(who(p)) + '</b></button>').join('') + '</div>';
  h += '<div class="dr-tray"><div class="dr-hand n' + hand.n + '">' + Array.from({ length: hand.n }, (_, i) => '<button type="button" data-do="hold" data-v="' + i + '" class="' + (d ? '' : 'idle') + (d && hand.held[i] ? ' held' : '') + '" aria-pressed="' + !!(d && hand.held[i]) + '" aria-label="' + (d ? 'Die ' + d[i] + (hand.held[i] ? ', kept' : '') : 'Not rolled yet') + '">' + dieHTML(hand.s, d ? d[i] : hand.s) + '<span>Kept</span></button>').join('') + '</div>'
    + '<p aria-live="polite"><strong>' + (d ? (d.length > 1 ? 'Total ' : '') + sum(d) : 'Ready to roll') + '</strong><span>' + (d ? (kept ? kept + ' kept' : 'Tap a die to keep it') : 'Flick the dice, or tap Roll') + '</span></p></div>';
  return h + pickerHTML() + '<div class="dr-foot">' + btn('roll', kept && left ? 'Reroll ' + left : 'Roll ' + setName(hand.n, hand.s)) + '</div>';
}
function allHTML() {
  if (!all || (done(all) && ui.pick === all.id)) {
    const faces = (localPlayers || []).filter(p => !p.knockedOut);
    return '<div class="dr-tray dr-intro"><div class="dr-faces">' + faces.map(p => face(p)).join('') + '</div><h3>Everyone rolls ' + setName(hand.n, hand.s) + '</h3><p>Each player taps Roll on their own phone. The results stay hidden until everyone is in.</p></div>'
      + pickerHTML() + '<div class="dr-foot">' + btn('start', 'Start') + '</div>';
  }
  const ids = Object.keys(all.who), next = myNext(all);
  if (!done(all)) {
    const inn = ids.filter(p => all.in[p]).length, others = mine().length > 1;
    return '<div class="dr-tray dr-wait"><div aria-live="polite"><h3>' + inn + ' of ' + ids.length + ' are in</h3><p>' + (next ? 'Rolling ' + setName(all.n, all.s) + ' each' : 'Waiting for the others') + '</p></div><div class="dr-party">'
      + ids.map(p => '<span class="' + (all.in[p] ? 'in' : '') + '"><i>' + faceOf(p, all.who[p]) + (all.in[p] ? '<em>' + ic(I.ok, 3.5) + '</em>' : '') + '</i><b>' + esc(all.who[p]) + '</b><small>' + (all.in[p] ? 'Rolled' : player(p) ? 'Not yet' : 'Left') + '</small></span>').join('') + '</div></div>'
      + '<div class="dr-foot">' + (inn && (all.by === myId || isHost) ? btn('show', 'Show now', 'dr-side') : '') + btn('in', next ? (others ? 'Roll for ' + esc(who(next)) : 'Roll ' + setName(all.n, all.s)) : 'Waiting…', '', !next) + '</div>';
  }
  const r = result(all), tie = r.top.length > 1;
  return '<h3 class="dr-won" aria-live="polite">' + esc(r.text) + '</h3><div class="dr-rows">' + r.list.map(p => '<div class="dr-row' + (r.top.includes(p) ? ' top' : '') + '">' + faceOf(p, all.who[p]) + '<b>' + esc(all.who[p]) + '</b><span class="dr-mini">' + all.in[p].map(v => dieHTML(all.s, v)).join('') + '</span><strong>' + sum(all.in[p]) + '</strong></div>').join('') + '</div>'
    + '<div class="dr-foot">' + btn('new', 'New roll', 'dr-side') + (tie ? btn('tie', 'Roll off the tie') : btn('again', 'Roll again')) + '</div>';
}
function logHTML() {
  const list = log.map(([k, x]) => [k, x]);
  if (all && done(all)) Object.keys(all.in).forEach(p => list.push([all.id + '-' + p, { by: p, n: all.who[p], s: all.s, d: all.in[p], t: true }]));
  list.sort((a, b) => (a[0] < b[0] ? 1 : -1));
  if (!list.length) return '<div class="dr-tray dr-intro"><h3>No rolls yet</h3><p>Every roll in this game shows up here.</p></div>';
  return '<div class="dr-rows">' + list.slice(0, KEEP).map(([, x]) => '<div class="dr-row">' + faceOf(x.by, x.n) + '<b>' + esc(x.n) + '<small>' + setName(x.d.length, x.s) + (x.d.length > 1 ? ': ' + x.d.join(' + ') : '') + (x.re ? ', rerolled' : x.t ? ', together' : '') + '</small></b><strong>' + sum(x.d) + '</strong></div>').join('') + '</div>';
}
function paint(root) {
  root.querySelectorAll('canvas.dr-die').forEach(c => paintDie(c, Number(c.dataset.s), Number(c.dataset.v)));
}
function drawSheet() {
  if (!ui.open || busy) return; // while dice tumble, nothing is redrawn under them
  const el = $('dice-sheet').firstElementChild, tab = (id, label) => '<button type="button" data-do="tab" data-v="' + id + '" aria-pressed="' + (ui.open === id) + '">' + label + '</button>';
  const html = '<button type="button" class="dr-x sk-x" data-do="close" aria-label="Close">' + ic(I.x, 2.4) + '</button><h2>Dice</h2><div class="dr-tabs" role="group" aria-label="Dice">' + tab('mine', 'My roll') + tab('all', 'Roll Together') + tab('log', 'Recent') + '</div>'
    + '<div class="dr-body dr-' + ui.open + '">' + (ui.open === 'mine' ? mineHTML() : ui.open === 'all' ? allHTML() : logHTML()) + '</div>';
  if (el._html === html) return;
  const list = el.querySelector('.dr-rows'), y = list && el._tab === ui.open ? list.scrollTop : 0;
  el._html = html; el._tab = ui.open; el.innerHTML = html;
  if (y) { const l = el.querySelector('.dr-rows'); if (l) l.scrollTop = y; }
  paint(el);
}

// ═══════════════════════════════════════════
//  5. A ROLL ON THE TABLE
// ═══════════════════════════════════════════
let over = null, card = null, shown = null, queue = [], timer = 0, since = 0;
function toTable(x) {
  if (!playing()) return;
  // The same player rolling on replaces what still waits from them
  queue = queue.filter(q => q.by !== x.by);
  if (x.own) { queue.unshift(x); nextRoll(); return; } // your own roll never waits
  queue.push(x);
  const wait = shown && shown.by !== x.by ? since + NEXT - performance.now() : 0;
  clearTimeout(timer);
  if (wait > 0) timer = setTimeout(nextRoll, wait); else nextRoll();
}
function nextRoll() {
  clearTimeout(timer);
  const x = queue.shift();
  if (!x || !playing()) { if (x && x.own) busy = false; clearTable(); return; }
  shown = x; since = performance.now();
  if (!card) { card = document.createElement('div'); card.className = 'dr-card'; card.setAttribute('role', 'status'); }
  card.classList.remove('landed');
  card.classList.toggle('own', !!x.own);
  card.innerHTML = (x.own ? '<button type="button" class="dr-by">Tap to reroll</button>' : '<span class="dr-by">' + esc(x.n) + (x.re ? ' rerolled' : ' rolled') + '</span>') + '<span class="dr-set">' + x.d.map((v, i) => dieHTML(x.s, v, x.re && x.own && x.kept[i] ? 'kept' : '')).join('') + '</span>' + (x.d.length > 1 || x.s !== 6 ? '<b>' + sum(x.d) + '</b>' : '<b class="dr-sr">' + x.d[0] + '</b>');
  window.drawTurnTracker(); // places it: diceDrawn
  const list = [...card.querySelectorAll('canvas:not(.kept)')], root = card.closest('.tt'), mid = root && (root.querySelector('.tb-table') || root.querySelector('.tt-mid'));
  const lie = () => { if (x.own) { busy = false; drawSheet(); } if (shown !== x) return; card.classList.remove('rolling'); card.classList.add('landed'); list.forEach(c => paintDie(c, x.s, Number(c.dataset.v))); };
  if (over) over.stop();
  if (CALM || !mid) { tumble(list, LAND, lie); if (!ui.open) diceSound(LAND); }
  else {
    // From the player's seat to the middle; where there are no seats, in from the top. They stay above the Pass button
    const B = root.getBoundingClientRect(), T = mid.getBoundingClientRect();
    const seat = [...root.querySelectorAll('.tb-seat')].find(e => e.dataset.seat === x.by), S = seat && seat.firstElementChild.getBoundingClientRect();
    const cx = T.left + T.width / 2 - B.left, cy = T.top + T.height / 2 - B.top;
    const sx = S ? S.left + S.width / 2 - B.left : B.width * (0.25 + 0.5 * Math.random()), sy = S ? S.top + S.height / 2 - B.top : -50;
    card.classList.add('rolling');
    const places = () => placesOf(card.closest('.tt') || root, list)(), onDone = () => { over = null; lie(); };
    if (x.own) {
      // Out of your hand: from under the screen, or from your finger the way you flicked. They stay on the table (Simple has none: the top of the screen)
      const big = list.length < 3 ? 52 : list.length < 5 ? 46 : 41, r = Math.min(big, B.width / 7.5), low = Math.min(B.height, T.bottom - B.top + 6), f = x.flick;
      over = throwDice({
        root, dice: list.map(c => ({ s: x.s, v: Number(c.dataset.v) })), r, area: S ? { x0: T.left - B.left + 2, y0: T.top - B.top + 2, x1: T.right - B.left - 2, y1: low } : { x0: 0, y0: 0, x1: B.width, y1: low },
        from: f ? { ...f, x: f.x - B.left, y: Math.min(f.y - B.top, low - r) } : { x: B.width * (0.3 + 0.4 * Math.random()), y: B.height + 60, a: -Math.PI / 2 + (Math.random() - 0.5) * 0.7, speed: Math.min(1750, 750 + B.height) },
        places, onHit: v => haptic(v > 0.6 ? 14 : 7), onStill: () => haptic(18), onDone
      });
    } else over = throwDice({
      root, dice: x.d.map(v => ({ s: x.s, v })), r: Math.min(list.length < 4 ? 40 : 33, T.width / 8), area: S ? { x0: T.left - B.left + 4, y0: T.top - B.top + 4, x1: T.right - B.left - 4, y1: T.bottom - B.top - 4 } : { x0: 0, y0: 0, x1: B.width, y1: Math.min(B.height, T.bottom - B.top + 6) }, // the rim of the table
      from: { x: sx, y: sy, a: Math.atan2(cy - sy, cx - sx), speed: S ? 1050 : 1250 }, quiet: !!ui.open, places, onDone
    });
  }
  timer = setTimeout(nextRoll, queue.length ? NEXT : SHOW);
}
function clearTable() {
  clearTimeout(timer); queue = [];
  if (!shown) return;
  shown = null; busy = busy && !!flying;
  if (over) over.stop();
  if (card) { const root = card.closest('.tt'); card.remove(); if (root) root.classList.remove('dr-on', 'dr-top'); }
}
// turn-tracker.js has drawn the screen (again): put the roll in its middle. Where the players leave too little
// room (round tables on small phones), and in Simple, it lies on a card of its own (.dr-top)
export function diceDrawn(root, s) {
  if (!root || !shown || !card) return;
  if (over && over.canvas.parentNode !== root) root.appendChild(over.canvas);
  if (card.parentNode !== root) { const old = card.parentNode; root.appendChild(card); if (old && old.classList) old.classList.remove('dr-on', 'dr-top'); }
  const table = s.tables && root.querySelector('.tb-table'), R = root.getBoundingClientRect(), n = shown.d.length, by = card.firstElementChild;
  root.classList.add('dr-on');
  card.style.cssText = '--px:20px'; by.style.fontSize = '12px';
  const least = by.scrollWidth, words = (n > 1 || shown.s !== 6 ? 54 : 26) + (shown.own ? 8 : 0); // the line above the dice and the total under them
  let W = 0, H = 0, x, y;
  if (table) {
    // the biggest box round the middle of the table that no player's face or name is in
    const T = table.getBoundingClientRect(), cx = T.left + T.width / 2, cy = T.top + T.height / 2;
    const taken = [...table.querySelectorAll('.tb-seat > *')].map(e => e.getBoundingClientRect()).map(b => ({ dx: Math.max(0, b.left - cx, cx - b.right), dy: Math.max(0, b.top - cy, cy - b.bottom) }));
    let best = 0;
    for (let w = Math.ceil(least / 2); w <= Math.min(150, T.width / 2 - 16); w += 3) {
      const h = Math.min(110, T.height / 2 - 16, ...taken.filter(t => t.dx < w + 4).map(t => t.dy - 3)), px = size(n, 2 * w, 2 * h - words);
      if (px >= (shown.s === 6 ? 28 : 40) && px * 100 + Math.min(w, 70) > best) { best = px * 100 + Math.min(w, 70); W = 2 * w; H = 2 * h; }
    }
    x = cx - R.left; y = cy - R.top;
  }
  const box = !W;
  root.classList.toggle('dr-top', box);
  if (box) {
    const m = root.querySelector('.tt-mid').getBoundingClientRect();
    W = Math.min(table ? 280 : 320, m.width - 20); H = Math.min(table ? 190 : 142, m.height - 24); // Simple: one row, so the face or the counter under it stays in view
    if (!table) { x = R.width / 2; y = m.top - R.top + 4; }
  }
  const px = size(n, W - (box ? 32 : 0), H - words - (box ? 24 : 0));
  card.style.cssText = 'left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px;' + (box ? 'width:max-content;max-width:' : 'width:') + W + 'px;--px:' + px + 'px;transform:translate(-50%,' + (table ? '-50%' : '0') + ')';
  let z = 15;
  do by.style.fontSize = z + 'px'; while (by.scrollWidth > W - (box ? 32 : 0) && --z > 11);
  if (card._px !== px + '|' + since) { card._px = px + '|' + since; if (card.classList.contains('landed')) paint(card); else card.querySelectorAll('.kept').forEach(c => paintDie(c, Number(c.dataset.s), Number(c.dataset.v))); }
}
// How big n dice can be in a box
function size(n, w, h) {
  let best = 0;
  for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c); best = Math.max(best, Math.min((w - 6 * (c - 1)) / c, (h - 6 * (r - 1)) / r)); }
  return Math.max(16, Math.min(58, Math.floor(best)));
}
// Without turns (free-table.js): a big Roll button for the dice you used last, and the sheet next to it
export function diceRow() {
  if (!on || document.body.classList.contains('qg-on')) return '';
  const dot = !!myNext(all), p = roller(), other = p && p.id !== myId;
  return '<div class="ft-row"><button type="button" class="ft-roll" data-dr="roll">Roll ' + setName(hand.n, hand.s) + (other ? ' for ' + esc(who(p)) : '') + '</button>'
    + '<button type="button" class="ft-more' + (dot ? ' dot' : '') + '" data-dr="open"' + (dot ? ' aria-label="Dice, waiting for your roll"' : '') + '>' + ic(I.dice, 2.1) + '<span>Dice</span></button></div>';
}
// The button in the bottom bar; a dot while Roll Together waits for you
export function diceDock() {
  if (!on || document.body.classList.contains('qg-on')) return '';
  const dot = !!myNext(all);
  return '<button type="button" class="tt-d-dice' + (dot ? ' dot' : '') + '" data-dr="open"' + (dot ? ' aria-label="Dice, waiting for your roll"' : '') + '>' + ic(I.dice, 2.1) + '<span>Dice</span></button>';
}
document.addEventListener('click', e => {
  if (e.target.closest && e.target.closest('.dr-card.own.landed')) { haptic(5); open('mine'); return; } // your dice on the table: keep some, reroll
  if (e.target.closest && e.target.closest('.tt [data-dr="roll"]')) { if (!busy) { clearHand(); roll(); } return; } // always all of them; some of them: tap the dice on the table
  if (!(e.target.closest && e.target.closest('.tt [data-dr="open"]'))) return;
  haptic(5);
  open(myNext(all) ? 'all' : 'mine');
});

// ═══════════════════════════════════════════
//  6. THE ROOM (added around main.js, like counters.js)
// ═══════════════════════════════════════════
let code = null, stop = null, loaded = '';
function watchRoom() {
  if (roomCode === code) return;
  if (stop) { try { stop(); } catch {} stop = null; }
  code = roomCode; loaded = ''; on = false; log = []; all = null; fresh = true; wasDone = true; busy = false; seen.clear(); ui.as = ui.pick = null; reveal = false; clearHand(); shut(); clearTable();
  if (!code || !db) { code = db ? code : null; return; }
  stop = onValue(ref(db, 'rooms/' + code), snap => {
    const r = snap.val();
    if (!r || code !== roomCode) return;
    // The host's switch: after a reload, from a preset, or when the role moved to this phone
    if (!isHost) loaded = ''; else if (loaded !== code) { loaded = code; draft = !!(r.dice && r.dice.on); }
    const key = JSON.stringify([r.dice || 0, r.status, r.activePlayerIndex, Object.keys(r.players || {})]);
    if (key === watchRoom.key) return;
    watchRoom.key = key;
    queueMicrotask(() => { // after main.js has read the same update
      try { fromRoom(r); } catch (e) { console.error('[SK] dice', e); }
      if (playing() && window.drawTurnTracker) window.drawTurnTracker();
    });
  });
}
setInterval(watchRoom, 500);
const write = node => update(ref(db, 'rooms/' + roomCode), { dice: node }).catch(e => { console.error('[SK] dice', e); say('Could not save Dice'); });
function wire() {
  const { createRoom, startNewGame, startNewGameSetup, saveRoomChanges } = window;
  window.createRoom = async function () {
    const node = diceForRoom(), mineNow = draft, old = roomCode;
    await createRoom.apply(this, arguments);
    if (!roomCode || roomCode === old) return;
    watchRoom();
    loaded = roomCode; draft = mineNow;
    if (node) await write(node);
  };
  window.startNewGameSetup = async function () { const was = draft; await startNewGameSetup.apply(this, arguments); draft = was; window.dispatchEvent(new CustomEvent('sk-counters-set')); };
  window.startNewGame = async function () { const node = diceForRoom(); await startNewGame.apply(this, arguments); if (roomCode) await write(node); };
  window.saveRoomChanges = async function () { const node = diceForRoom(); await saveRoomChanges.apply(this, arguments); if (roomCode) await write(node); };
}
if (document.readyState === 'complete') wire(); else document.addEventListener('DOMContentLoaded', wire);
