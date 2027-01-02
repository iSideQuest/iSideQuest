// turn-tracker.js — the turn screens (v566): one look for Simple, Circle and Square,
// on your turn and while someone else plays.
// Mockup: Design canvas "SideKick – Turn tracker".
//
// This is only a new drawing on top. main.js still runs the game and still fills in
// the original screens (#screen-active / #screen-waiting), which are hidden by
// css/turn-tracker.css while body has the class tt-on. Passing, nudging, Undo and
// Skip call the same functions as before.
//
// TO GO BACK TO THE ORIGINAL SCREENS
//   • for everyone: set USE_TURN_TRACKER to false below
//   • on one phone: open SideKick once with ?turns=original at the end of the
//     address (?turns=new brings this look back)
import { avatarHTML } from './avatars-profile.js';
import { currentRound, featureNudgeEnabled, featureRoundsEnabled, localPlayers, myId, nudgeMode, nudgeUnlocked, nudgeUsedThisTurn, passDirection, roomCode, roundsTotal, turnsOff, uiMode } from './main.js';
import { soundMode } from './sound.js?v=346';
import { autoSquareLayout, squareSeats } from './square-table.js';
import { tableLayoutWithSeatsFor, tableTurnOrder } from './lobby-table.js';
import { timerValues } from './timers-ceremony.js';
import { gameDrawn } from './start-game.js';
import { tableHTML } from './turn-table.js';
import { counterAct, counterBar, counterChips, counterDock, counterFace, counterHero, counterPanel, counterPanelOpen, counterPick, counterPicked, counterRing, counterTag, counterView, fillCounters, keepCounters } from './counters.js';
import { diceDock, diceDrawn } from './dice.js';
import { canNudge, freeAct, freeNudge, freePick, freePicked, freeTitle, freeUp } from './free-table.js';

const USE_TURN_TRACKER = true;
const USE_TABLES = true; // v623: Circle and Square as one table (turn-table.js). false = the ones from v566, below
try {
  const q = new URLSearchParams(location.search).get('turns');
  if (q === 'original') localStorage.setItem('sk_turns_original', '1');
  if (q === 'new') localStorage.removeItem('sk_turns_original');
} catch {}
// (the quick games in quick-game.js only exist on these screens)
const ttOn = () => { if (document.body.classList.contains('qg-on')) return true; try { if (localStorage.getItem('sk_turns_original') === '1') return false; } catch {} return USE_TURN_TRACKER; };

const $ = id => document.getElementById(id);
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ic = (p, w) => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 2.2) + '" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const I = {
  exit: '<path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M14 17l-5-5 5-5M9 12h12"/>', // the same as leave in dialog.js (v629)
  tone: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 010 6M18 6.5a8 8 0 010 11"/>',
  name: '<path d="M4 6.5A2.5 2.5 0 016.5 4h11A2.5 2.5 0 0120 6.5v7a2.5 2.5 0 01-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 014 13.5z"/><path d="M8.5 8.5h7M8.5 11.8h4"/>',
  mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  host: '<path d="M3.5 8l4 3.5L12 5l4.5 6.5 4-3.5-1.8 10H5.3z"/>',
  classic: '<rect x="6" y="3.5" width="12" height="17" rx="3"/>',
  wheel: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/>',
  table: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 4v16M4 12h16"/>',
  skip: '<path d="M5 5l8 7-8 7zM17 5v14"/>',
  undo: '<path d="M8 5L4 9l4 4"/><path d="M4 9h10a5.5 5.5 0 010 11h-3"/>',
  left: '<path d="M20 12H5M11 5.5L4.5 12l6.5 6.5"/>',
  right: '<path d="M4 12h15M13 5.5l6.5 6.5-6.5 6.5"/>',
  all: '<circle cx="9" cy="8.500" r="3.500"/><path d="M2.500 19.500c.6-4 3-6 6.500-6s5.900 2 6.500 6M15.500 5.300a3.500 3.500 0 010 6.400M17.800 14c2.100.7 3.300 2.500 3.700 5.500"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  hand: '<path d="M8.5 13V5.2a1.7 1.7 0 013.4 0V11"/><path d="M11.9 11V9.7a1.6 1.6 0 013.2 0v1.8M15.1 11.5v-.8a1.5 1.5 0 013 0V15c0 3.6-2.2 6-5.6 6-2.6 0-4-1-5.3-3l-2.6-4c-.6-1 .6-2.2 1.7-1.5l2.2 2"/>'
};
const VIEW = { classic: 'Simple', wheel: 'Circle', table: 'Square' };
export const who = p => (p && p.name) || 'Player';
// Font size step for a name, so long ones still fit
const len = (s, a, b) => s.length > b ? ' xlong' : s.length > a ? ' long' : '';

// ── Colors ──
function rgb(hex) {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.replace(/./g, '$&$&');
  return /^[0-9a-f]{6}/i.test(h) ? [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) : [124, 92, 191];
}
const mix = (a, b, k) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',') + ')';
const NIGHT = [12, 10, 20];
function lum(c) { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
// --pc the player's color, --pd a dark shade of it, --pb one that shows up on black
// Your turn: your color, a touch deeper when white words would be hard to read on it
function ground(c) {
  if (lum(c) > 0.3) return mix(c, c, 0);
  let d = c, k = 0;
  while (1.05 / (lum(d) + 0.05) < 4.6 && k < 0.6) { k += 0.04; d = c.map((v, i) => v + (NIGHT[i] - v) * k); }
  return mix(d, d, 0);
}
function vars(p) {
  const c = rgb(p && p.color);
  return '--pc:' + mix(c, c, 0) + ';--pd:' + mix(c, NIGHT, 0.62) + ';--pb:' + (lum(c) < 0.06 ? mix(c, [255, 255, 255], 0.38) : mix(c, c, 0)) + ';--pi:' + (lum(c) > 0.3 ? '#14121c' : '#fff');
}
export const face = (p, cls) => '<span class="tt-face ' + (cls || '') + '" data-p="' + esc(p.id) + '" style="' + vars(p) + '">' + avatarHTML(p.avatar || '👤', 64) + (p.knockedOut ? '<i class="tt-x" aria-hidden="true"></i>' : '') + '</span>';

// ── Who is next (players who were skipped are left out, like passTurn in main.js) ──
function neighbours(players, active) {
  const inn = players.filter(p => !p.knockedOut), n = inn.length;
  if (!n) return { left: null, right: null, n };
  const i = inn.findIndex(p => p.id === active.id);
  return { left: inn[(i + 1) % n], right: inn[((i - 1) % n + n) % n], n };
}
const oneWay = dir => dir === 'cw' || dir === 'ccw';
function nextUp(players, active, dir) {
  if (!oneWay(dir)) return null;
  const nb = neighbours(players, active), p = dir === 'cw' ? nb.left : nb.right;
  return p && p.id !== active.id ? p : null;
}

// ── The frame: built once for each of the two screens, then filled in piece by piece,
//    so a room update never replaces a button while it is being pressed ──
const last = { s: null };
function frame(ctx) {
  const screen = $(ctx === 'active' ? 'screen-active' : 'screen-waiting');
  let el = screen.querySelector(':scope > .tt');
  if (el) return el;
  el = document.createElement('div');
  el.className = 'tt';
  el.innerHTML = '<div class="tt-in"><header class="tt-top"></header><div class="tt-times"></div><div class="tt-chips"></div><div class="tt-mid"></div><div class="tt-cnt"></div><div class="tt-act"></div><div class="tt-up"></div><nav class="tt-dock" aria-label="Game controls"></nav></div>';
  el.addEventListener('click', press);
  screen.appendChild(el);
  return el;
}
function put(root, sel, html) {
  const el = root.querySelector(sel);
  if (el && el._html !== html) { el._html = html; el.innerHTML = html; }
}

let passing = 0;
// v623: with Nudge on, Pass sleeps for the first 1.5 s of a turn that came from another phone. Somebody still
// tapping Nudge must not pass, or change a counter. The button fills up meanwhile (.pass-wait)
const PASS_WAIT = 1500;
let awake = 0, wakeTimer = 0;
const asleep = () => performance.now() < awake;
function turnArrived() {
  awake = performance.now() + PASS_WAIT;
  clearTimeout(wakeTimer);
  wakeTimer = setTimeout(sleepLook, PASS_WAIT + 10);
}
function sleepLook() {
  const root = document.querySelector('#screen-active > .tt');
  if (!root) return;
  root.classList.toggle('pass-wait', asleep());
  root.querySelectorAll('.tt-pass').forEach(b => { if (asleep()) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled'); });
}
function press(e) {
  if (asleep() && e.currentTarget.classList.contains('mine') && !e.target.closest('.tt-top, .tt-dock')) { e.stopPropagation(); return; }
  const b = e.target.closest('[data-tt]');
  if (!b) return;
  const a = b.dataset.tt;
  if (a === 'pass') {
    // One tap, one pass: a double tap must not also pass the next player's turn
    // when the host plays for several people on this phone
    if (Date.now() - passing < 700) return;
    passing = Date.now();
    keepCounters(); // a change that was not settled yet counts (js/counters.js)
    if (b.dataset.dir === 'one') window.passTurnSingle(); else window.passTurn(b.dataset.dir);
  } else if (a === 'nudge') {
    if (!b.classList.contains('ready')) return;
    b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
    Promise.resolve(window.sendNudge()).then(drawNudge, drawNudge);
  } else if (a === 'ft-who') { freePick(b.dataset.p); window.drawTurnTracker(); }
  else if (a === 'ft-x') { freePick(null); window.drawTurnTracker(); }
  else if (a === 'ft-nudge') {
    if (b.hasAttribute('aria-disabled')) return;
    b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
    freeNudge(b.dataset.p);
  } else if (a === 'quick') window.quickGamePress(b.dataset.do);
  else if (a === 'exit') window.confirmLeaveRoom();
  else if (a === 'sound') window.openSoundModeMenu(b);
  else if (a === 'host') window.openHostCrownMenu();
  else if (a === 'view') window.openUIModeMenu(b);
  else if (a === 'skip') window.toggleSelfSkip();
  else if (a === 'undo') window.undoTurn();
}

// ── Pieces ──
function topHTML(q, tables) {
  const round = featureRoundsEnabled ? (currentRound >= roundsTotal ? 'Final round' : 'Round ' + currentRound + ' of ' + roundsTotal) : '';
  const room = 'Room ' + esc(roomCode || '');
  const snd = { tone: 'Sound: tone', name: 'Sound: says the name', mute: 'Sound: off' }[soundMode] || 'Sound';
  return '<button type="button" class="tt-ico tt-exit" data-tt="exit" aria-label="Exit room">' + ic(I.exit) + '</button>'
    + '<div class="tt-where"><strong>' + (q ? esc(q.head) : round || room) + '</strong>' + (q ? '<span>' + esc(q.name) + '</span>' : tables ? '<span>' + (round ? room : '') + '<i data-t="round"></i><i data-t="game"></i></span>' : round ? '<span>' + room + '</span>' : '') + '</div>'
    + '<button type="button" class="tt-ico tt-sound" data-tt="sound" aria-label="' + snd + '">' + ic(I[soundMode] || I.tone) + '</button>';
}
const clock = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
// The countdown is a big ring in the middle of Simple on your turn, and sits with the other timers everywhere else
const ringShown = s => s.mine && s.mode === 'classic' && !s.practice && !(s.cn && (s.cn.hero || s.cn.table || counterPanelOpen()));
function timesHTML(s) {
  if (s.quick) return s.quick.scores;
  if (s.tables) return ''; // in the middle of the table and at the top: fillTimes
  const v = timerValues();
  const list = [['Turn', v.turn], ['Round', v.round], ['Game', v.game]];
  if (!ringShown(s)) list.push(['Left', v.countdown, v.countdown != null && v.countdown <= 10]);
  const on = list.filter(x => x[1] != null);
  return on.length ? '<div class="tt-timer n' + on.length + '">' + on.map(x => '<span' + (x[2] ? ' class="low"' : '') + '><i>' + x[0] + '</i><b>' + clock(x[1]) + '</b></span>').join('') + '</div>' : '';
}
// Only the words change each second, so a button is never replaced under a finger
function fillTimes(root) {
  const v = timerValues(), low = v.countdown != null && v.countdown <= 10;
  const text = { turn: v.turn, left: v.countdown, round: v.round, game: v.game };
  root.querySelectorAll('[data-t]').forEach(el => {
    const k = el.dataset.t, n = text[k];
    let t = n == null ? '' : k === 'left' ? clock(n) + ' left' : k === 'turn' ? clock(n) : (k === 'round' ? 'Round ' : 'Game ') + clock(n), x = el;
    if (t && (k === 'round' || k === 'game')) while ((x = x.previousSibling)) if (x.textContent) { t = ' · ' + t; break; }
    if (el.textContent !== t) el.textContent = t;
    if (k === 'left') el.classList.toggle('low', low);
  });
}
const turnTitle = s => s.quick && s.quick.title ? esc(s.quick.title) : s.mine ? 'Your turn' : esc(who(s.active)) + '’s turn';
const titleHTML = s => '<h1 class="tt-title' + (s.mine ? '' : len(who(s.active), 7, 12)) + '" aria-live="polite">' + turnTitle(s) + '</h1>';

function simpleHTML(s) {
  // Quick game: its picture where the avatar goes, and one line of text
  if (s.quick) return '<div class="tt-simple">' + s.quick.hero + '<div class="tt-words">' + titleHTML(s) + '<p class="tt-sub">' + esc(s.quick.line) + '</p></div></div>'; // when you are up: upHTML, under Nudge
  if (s.cn && s.cn.hero) return counterHero(s.free ? esc(who(s.active)) : turnTitle(s));
  if (s.free) return '<div class="tt-simple">' + face(s.active, 'tt-hero') + '<h1 class="tt-title' + len(who(s.active), 7, 12) + '">' + esc(who(s.active)) + '</h1></div>';
  const left = ringShown(s) ? timerValues().countdown : null;
  const R = 43, C = 2 * Math.PI * R;
  const hero = left != null
    ? '<div class="tt-ring"><svg aria-hidden="true" viewBox="0 0 100 100"><circle class="b" cx="50" cy="50" r="' + R + '"/><circle class="f" cx="50" cy="50" r="' + R + '" stroke-dasharray="' + C.toFixed(1) + '" transform="rotate(-90 50 50)"/></svg><span><strong></strong><em>left</em></span></div>'
    : s.cn && s.cn.single && !s.mine && s.ctx !== 'active' ? counterFace(s.active) : face(s.active, 'tt-hero');
  return '<div class="tt-simple">' + hero + titleHTML(s) + '</div>'; // the line-up is under Nudge since v623 (upHTML)
}
function drawRing(root) {
  const ring = root.querySelector('.tt-ring');
  if (!ring) return;
  const v = timerValues(), total = Math.max(v.countdownSecs || 1, 1), C = 2 * Math.PI * 43;
  ring.querySelector('strong').textContent = clock(v.countdown || 0);
  ring.querySelector('.f').style.strokeDashoffset = (C * (1 - Math.min(1, (v.countdown || 0) / total))).toFixed(1);
  ring.classList.toggle('low', v.countdown <= 10);
}
// Simple, waiting: how long until this phone's player is up (only when turns go one way)
function lineupHTML(s) {
  const me = s.players.find(p => p.id === s.me);
  if (s.quick && s.quick.watching) return '<div class="tt-line"><strong>You’re out of this one</strong><p>' + esc(s.quick.watching) + '</p></div>';
  if (me && me.knockedOut) return '<div class="tt-line"><strong>You’re being skipped</strong><p>Tap Unskip below to come back in.</p></div>';
  if (!oneWay(s.dir) || !me) return '';
  const inn = s.players.filter(p => !p.knockedOut), n = inn.length;
  const i = inn.findIndex(p => p.id === s.active.id), step = s.dir === 'ccw' ? -1 : 1;
  if (i < 0 || n < 2) return '';
  const q = [];
  for (let k = 0; k < n; k++) { const p = inn[((i + step * k) % n + n) % n]; q.push(p); if (p.id === s.me) break; }
  const away = q.length - 1;
  const show = q.length > 4 ? [q[0], q[1], null, q[q.length - 1]] : q;
  const item = p => p ? '<span class="tt-q' + (p.id === s.active.id ? ' on' : '') + '">' + face(p) + '<b>' + esc(who(p)) + '</b>' + (s.cn ? counterTag(p) : '') + '</span>'
    : '<span class="tt-q"><span class="tt-face tt-more">+' + (q.length - 3) + '</span><b>more</b></span>';
  return '<div class="tt-line"><strong>' + (away === 1 ? 'You’re up next' : 'You’re up in ' + away + ' turns') + '</strong><div class="tt-qs">' + show.map(item).join('<i class="tt-go">' + ic(I.chev, 2.6) + '</i>') + '</div></div>';
}

// Circle: this phone's player at the bottom, turn order runs clockwise from there
// Under Nudge: when you are up. It also keeps Nudge away from the bottom bar
function upHTML(s) {
  if (s.free) return freeUp(s);
  if ((s.quick && s.quick.title) || s.ctx === 'active' || (s.cn && s.cn.pad)) return '';
  const line = s.tables || (s.quick && !s.quick.watching) ? '' : lineupHTML(s);
  if (line) return line;
  const me = s.players.find(p => p.id === s.me), box = (t, p) => '<div class="tb-up"><strong>' + t + '</strong>' + (p ? '<p>' + p + '</p>' : '') + '</div>';
  if (me && me.knockedOut) return box('You’re being skipped', 'Tap Unskip below to come back in.');
  if (!me) return '';
  if (!oneWay(s.dir)) return box('Turns can go either way');
  const inn = s.players.filter(p => !p.knockedOut), n = inn.length, i = inn.findIndex(p => p.id === s.active.id), m = inn.indexOf(me);
  if (i < 0 || n < 2) return '';
  const away = ((s.dir === 'ccw' ? i - m : m - i) + n) % n;
  return away ? box(away === 1 ? 'You’re up next' : 'You’re up in ' + away + ' turns') : '';
}
function drawTable(root, s) {
  if (s.free) {
    const m = root.querySelector('.tt-mid'), [title, sub] = freeTitle(s);
    put(root, '.tt-mid', tableHTML({ ...s, picked: freePicked(), tap: canNudge }, m.clientWidth, m.clientHeight, getComputedStyle(m).fontFamily, null, null, null, title, false, sub));
    fillTimes(root);
    return;
  }
  const mid = root.querySelector('.tt-mid'), nb = neighbours(s.players, s.active);
  put(root, '.tt-mid', tableHTML(s, mid.clientWidth, mid.clientHeight, getComputedStyle(mid).fontFamily, nextUp(s.players, s.active, s.dir), nb.left, nb.right, turnTitle(s), timerValues().countdown != null));
  fillTimes(root);
}

function circleHTML(s) {
  const at = s.players.findIndex(p => p.id === s.me);
  const list = at > 0 ? s.players.slice(at).concat(s.players.slice(0, at)) : s.players;
  const n = list.length, seg = 360 / n, next = nextUp(s.players, s.active, s.dir);
  const rad = d => d * Math.PI / 180;
  const pt = (r, a) => (50 + r * Math.cos(rad(a))).toFixed(2) + ' ' + (50 + r * Math.sin(rad(a))).toFixed(2);
  const mid = n > 6 ? 37.5 : 35.8;
  // Faces shrink as the ring fills up; names get the room between neighbours
  const size = Math.min(18.5, 2 * Math.PI * mid / n * 0.62).toFixed(1), nw = Math.min(27, 2 * Math.PI * mid / n * 0.94).toFixed(1);
  let svg = '', toks = '', on = '';
  list.forEach((p, i) => {
    const a = 90 + i * seg, act = p.id === s.active.id, g = n > 1 ? 0.8 : 0;
    const big = seg > 180 ? 1 : 0;
    const path = n === 1 ? '<circle class="tt-slice on" cx="50" cy="50" r="35.5" style="' + vars(p) + '"/>'
      : '<path class="tt-slice' + (act ? ' on' : '') + (p.knockedOut ? ' out' : '') + '" style="' + vars(p) + '" d="M' + pt(49, a - seg / 2 + g) + 'A49 49 0 ' + big + ' 1 ' + pt(49, a + seg / 2 - g) + 'L' + pt(22, a + seg / 2 - g * 2.2) + 'A22 22 0 ' + big + ' 0 ' + pt(22, a - seg / 2 + g * 2.2) + 'Z"/>';
    if (act) on = path; else svg += path; // the bright one last, so its edge is on top
    const T = s.cn ? 'button' : 'span'; // with counters on, a player can be tapped
    toks += '<' + T + (s.cn ? ' type="button"' + counterPick(p) : '') + ' class="tt-tok' + (act ? ' on' : '') + (p.knockedOut ? ' out' : '') + (s.cn ? counterPicked(p) : '') + '" style="left:' + (50 + mid * Math.cos(rad(a))).toFixed(2) + '%;top:' + (50 + mid * Math.sin(rad(a))).toFixed(2) + '%">' + (s.cn ? '<span class="cn-tok">' + face(p) + counterRing(p) + (n > 6 ? counterTag(p) : '') + '</span>' : face(p)) + '<b class="' + len(who(p), s.cn && n < 7 ? 6 : 8, s.cn && n < 7 ? 8 : 11) + '">' + (s.cn && n < 7 ? '<u>' + esc(who(p)) + '</u>' + counterTag(p) : esc(who(p))) + '</b></' + T + '>';
  });
  svg += on;
  if (n > 1 && oneWay(s.dir)) list.forEach((p, i) => {
    const a = 90 + i * seg + seg / 2;
    svg += '<g transform="translate(' + pt(46.2, a).replace(' ', ',') + ') rotate(' + (a + (s.dir === 'cw' ? 90 : -90)).toFixed(1) + ')"><circle class="tt-chev" r="3"/><path class="tt-chev-a" d="M-1.1-1.5L1.6 0L-1.1 1.5Z"/></g>';
  });
  const t = s.mine ? 'Your<br>turn' : esc(who(s.active)) + '’s<br>turn';
  return '<div class="tt-dialbox"><div class="tt-dial' + (n > 6 ? ' many' : '') + '" style="--fs:' + size + 'cqw;--nw:' + nw + 'cqw"><svg role="img" aria-label="Players around the table" viewBox="0 0 100 100">' + svg + '</svg>' + toks
    + '<div class="tt-hub"><strong class="' + (s.mine ? '' : len(who(s.active), 6, 10)) + '" aria-live="polite">' + t + '</strong>' + (next ? '<span>Next: ' + esc(who(next)) + '</span>' : '') + '</div></div></div>';
}

// Square: the host's seats (js/square-table.js says where everyone sits)
function squareHTML(s) {
  let layout = window._tableLayout;
  // Seats the host really gave out are kept; with none (a Circle room), sit in turn order
  const seated = layout && layout.template === 'grid' && Array.isArray(layout.grid) && (layout.slots || []).some(id => s.players.some(p => p.id === id));
  layout = seated ? tableLayoutWithSeatsFor(layout, s.players) : autoSquareLayout(s.players);
  let seats = squareSeats(layout, s.players).filter(x => x.on);
  // Everyone must be visible: a layout that misses someone falls back to turn order
  if (s.players.length <= 10 && seats.filter(x => x.p).length < s.players.length) { layout = autoSquareLayout(s.players); seats = squareSeats(layout, s.players).filter(x => x.on); }
  if (seats.filter(x => x.p).length < s.players.length) return circleHTML(s); // more than 10 players
  const next = nextUp(s.players, s.active, s.dir);
  // Direction arrows only when the seats follow the turn order round the table
  const ring = tableTurnOrder(layout).filter(id => s.players.some(p => p.id === id)), at = ring.indexOf(s.players[0].id);
  const inOrder = s.players.every((p, i) => ring[(at + i) % ring.length] === p.id);
  const lines = [0, 1, 2, 3].filter(c => seats.some(x => x.kind === 'grid' && x.line === c));
  const top = seats.some(x => x.side === 'T'), bottom = seats.some(x => x.side === 'B');
  const first = top ? 2 : 1, rows = lines.length + (top ? 1 : 0) + (bottom ? 1 : 0);
  let h = '<span class="tt-wood' + (s.dir === 'ccw' ? ' ccw' : '') + '" style="grid-row:' + first + ' / span ' + Math.max(lines.length, 1) + '" aria-hidden="true">' + (oneWay(s.dir) && inOrder ? ic('<path d="M6 9l6 6 6-6"/>', 3) + ic('<path d="M6 15l6-6 6 6"/>', 3) : '') + '</span>';
  seats.forEach(x => {
    const pos = x.side === 'T' ? 'grid-row:1;grid-column:1 / 4' : x.side === 'B' ? 'grid-row:' + rows + ';grid-column:1 / 4' : 'grid-row:' + (first + lines.indexOf(x.line)) + ';grid-column:' + (x.side === 'L' ? 1 : 3);
    const p = x.p, end = x.side === 'T' || x.side === 'B' ? ' end' : '';
    if (!p) { h += '<span class="tt-seat empty' + end + '" style="' + pos + '" aria-hidden="true"></span>'; return; }
    const act = p.id === s.active.id, sub = act ? 'Playing' : p.knockedOut ? 'Skipped' : next && next.id === p.id ? 'Next' : '';
    const long = Math.max(...who(p).split(/\s+/).map(w => w.length)) > 9 ? ' tight' : '';
    const T = s.cn ? 'button' : 'span';
    h += '<' + T + (s.cn ? ' type="button"' + counterPick(p) : '') + ' class="tt-seat' + (s.cn ? counterPicked(p) : '') + end + (act ? ' on' + (lum(rgb(p.color)) > 0.3 ? ' lt' : '') : '') + (p.knockedOut ? ' out' : '') + long + '" style="' + pos + ';' + vars(p) + '">' + face(p) + '<span class="tt-seat-t"><b class="' + len(who(p), 7, 9) + '">' + esc(who(p)) + '</b>' + (s.cn ? '<span class="cn-seatsub">' + counterTag(p) + (sub && !act ? '<i>' + sub + '</i>' : '') + '</span>' : sub ? '<i>' + sub + '</i>' : '') + '</span></' + T + '>';
  });
  return '<div class="tt-square r' + rows + '">' + titleHTML(s) + '<div class="tt-seats" style="grid-template-rows:repeat(' + rows + ',minmax(0,1fr))">' + h + '</div></div>';
}

function passHTML(s) {
  const nb = neighbours(s.players, s.active);
  const card = (p, dir, way, wide) => { // the name's size is set by fitNames
    const left = way === 'left', ar = '<span class="tt-arrow">' + ic(I[way], 3) + '</span>', f = face(p);
    const label = '<span class="tt-to"><i>Pass to' + (s.tables && !wide ? '<span class="tt-mini">' + ic(I[way], 3.4) + '</span>' : '') + '</i><b>' + esc(who(p)) + '</b></span>';
    const say = dir === 'left' ? 'Pass left to ' : dir === 'right' ? 'Pass right to ' : 'Pass to ';
    return '<button type="button" class="tt-pass ' + way + (wide ? ' wide' : '') + '" data-tt="pass" data-dir="' + dir + '" style="' + vars(p) + '" aria-label="' + say + esc(who(p)) + '">'
      // The arrow points the way the turn goes, and is on that side (v623)
      + (wide || s.tables ? (left ? ar + label + f : f + label + ar) : '<span class="tt-pair">' + (left ? ar + f : f + ar) + '</span>' + label) + '</button>';
  };
  if (!nb.left || nb.left.id === s.active.id) return '<div class="tt-alone">Everyone else is being skipped</div>';
  if (oneWay(s.dir)) return '<div class="tt-passes">' + card(s.dir === 'cw' ? nb.left : nb.right, 'one', s.dir === 'cw' ? 'left' : 'right', true) + '</div>';
  if (nb.left.id === nb.right.id) return '<div class="tt-passes">' + card(nb.left, 'left', 'left', true) + '</div>';
  return '<div class="tt-passes">' + card(nb.left, 'left', 'left') + card(nb.right, 'right', 'right') + '</div>';
}
function dockHTML(ctx) {
  const w = ctx === 'active' ? '' : '-wait';
  const it = (act, label, icon) => '<button type="button" data-tt="' + act + '" class="tt-d-' + act + '">' + ic(icon, 2.1) + '<span>' + esc(label) + '</span></button>';
  // main.js decides who may use these, on the original buttons
  const host = $('host-game-menu-btn' + (w || '-active')), skip = $('active-skip-btn' + w), undo = $(ctx === 'active' ? 'undo-turn-btn-active' : 'undo-turn-btn');
  let h = '';
  if (host && host.classList.contains('visible')) h += it('host', 'Host Menu', I.host);
  if (!document.body.classList.contains('qg-on')) h += it('view', VIEW[uiMode] || 'View', I[uiMode] || I.classic);
  if (!(last.s && last.s.free)) h += diceDock(); // without turns the dice have a button of their own
  if (skip && skip.style.display !== 'none' && !(last.s && last.s.quick && last.s.quick.noSkip)) h += it('skip', skip.textContent || 'Skip', I.skip);
  const all = last.s && last.s.cn && counterDock();
  if (all) h += '<button type="button" class="tt-d-all" data-cn="table" aria-pressed="' + all.on + '">' + ic(I[all.on ? 'classic' : 'all'], 2.1) + '<span>' + all.label + '</span></button>';
  if (undo && undo.classList.contains('visible') && !document.body.classList.contains('qg-on')) h += it('undo', 'Undo', I.undo);
  return h;
}

// ── Drawing ──
// Runs after every room update (renderRoundIndicator in room-settings.js, which main.js
// calls each time) and when the view or sound changes. Timers and nudges use the two below.
window.drawTurnTracker = function() {
  document.body.classList.toggle('tt-on', ttOn());
  if (!ttOn()) { gameDrawn(null); return; }
  const shown = id => $(id).classList.contains('active');
  const ctx = shown('screen-active') ? 'active' : shown('screen-waiting') ? 'waiting' : null;
  const players = localPlayers || [], quick = document.body.classList.contains('qg-on') && window.quickGameView ? window.quickGameView() : null;
  // No turns: this phone's own player is in the middle of things
  const free = turnsOff && !quick, a = free ? players.find(p => p.id === myId) || players[0] : (quick && quick.who && players.find(p => p.id === quick.who)) || players.find(p => p.id === window._currentActivePlayerId); // set by main.js
  if (!ctx || !a) return;
  // screen-active is also the host's phone playing for a created player: that is not "Your turn"
  const practice = document.body.classList.contains('qg-on');
  const s = { ctx, active: a, mine: ctx === 'active' && a.id === myId, players, me: myId, free, dir: free ? 'none' : passDirection || 'both', mode: practice ? 'classic' : uiMode, practice, quick };
  s.cn = counterView(s);
  if (s.cn && s.cn.table) s.mode = 'wheel'; // Everyone: the dial, for as long as it is open
  s.tables = USE_TABLES && (s.mode === 'wheel' || s.mode === 'table');
  if (s.ctx === 'active' && last.s && last.s.ctx === 'waiting' && last.s.room === roomCode && featureNudgeEnabled && !practice) turnArrived();
  s.room = roomCode;
  last.s = s;
  const root = frame(s.ctx), c = rgb(a.color), L = lum(c);
  const view = s.mode === 'wheel' ? 'wheel' : s.mode === 'table' ? 'table' : 'classic';
  root.className = 'tt tt-' + view + (s.ctx === 'active' ? ' mine' : ' waits') + (s.free ? ' free' : '') + (s.ctx === 'active' && L > 0.3 && !(s.cn && s.cn.tank) ? ' lite' : '') + (s.practice ? ' practice' : '') + (s.tables || s.quick ? ' tb' : ''); // the quick games look like Circle and Square too (v632)
  root.classList.toggle('has-chips', !!(s.cn && !s.cn.single));
  root.classList.toggle('has-bar', !!(s.cn && s.cn.bar));
  root.setAttribute('style', vars(a) + ';--shade:' + mix(c, [5, 5, 12], L > 0.3 ? 0.2 : 0.62) + ';--ground:' + ground(c) + ';--table:' + mix(c, NIGHT, 0.78));
  put(root, '.tt-top', topHTML(s.quick, s.tables));
  put(root, '.tt-times', timesHTML(s));
  put(root, '.tt-chips', s.cn ? counterChips() : '');
  put(root, '.tt-cnt', s.cn ? counterBar() : '');
  const panel = s.cn && counterPanelOpen();
  if (panel || !s.tables) put(root, '.tt-mid', panel ? counterPanel() : view === 'wheel' ? circleHTML(s) : view === 'table' ? squareHTML(s) : simpleHTML(s));
  drawRing(root);
  const cnAct = s.cn ? counterAct() : '';
  if (s.quick && s.quick.act) put(root, '.tt-act', s.quick.act);
  else if (cnAct) put(root, '.tt-act', cnAct);
  else if (s.free) put(root, '.tt-act', freeAct());
  else if (s.ctx === 'active') { put(root, '.tt-act', passHTML(s)); fitNames(); } else drawNudge();
  put(root, '.tt-up', upHTML(s));
  put(root, '.tt-dock', dockHTML(s.ctx));
  if (s.tables && !panel) drawTable(root, s); // last: it gets the room that is left
  sleepLook();
  watchSize(root);
  fillCounters(root);
  diceDrawn(root, s); // a roll lying on the table
  gameDrawn(root, a.id); // the game just started: the lobby's players move here
};
// The name on a Pass card is never cut off (v581): it starts at the size in the CSS and
// shrinks until it fits. When that would get small, it may use two lines instead.
// Another size (a turned phone, a button that came or went): the table is drawn again to fit
let sizes = null;
function watchSize(root) {
  if (!window.ResizeObserver) return;
  if (!sizes) sizes = new ResizeObserver(list => list.forEach(x => { const s = last.s, r = x.target.closest('.tt'); if (s && s.tables && ttOn() && r === frame(s.ctx) && x.target.clientWidth && !(s.cn && counterPanelOpen())) { drawTable(r, s); fillCounters(r); diceDrawn(r, s); } }));
  sizes.observe(root.querySelector('.tt-mid'));
}
function fitNames() {
  document.querySelectorAll('#screen-active .tt-pass').forEach(card => {
    const b = card.querySelector('.tt-to b');
    if (!b) return;
    b.style.cssText = '';
    card.classList.remove('tight');
    if (!b.clientWidth) return;
    const cut = () => b.scrollWidth > b.clientWidth;
    if (last.s && last.s.tables && !card.classList.contains('wide')) { // two buttons: a long name gets the arrow's place
      let z = 21;
      while (cut() && z > 17) b.style.fontSize = --z + 'px';
      if (cut()) { b.style.cssText = ''; card.classList.add('tight'); }
    }
    let size = parseFloat(getComputedStyle(b).fontSize) || 25;
    const shrink = to => { while (cut() && size > to) b.style.fontSize = --size + 'px'; };
    shrink(card.classList.contains('wide') ? 24 : card.classList.contains('tight') ? 14 : 17);
    if (cut()) { // one line would be too small
      b.style.whiteSpace = 'normal';
      b.style.lineHeight = '1.08';
      shrink(12);
      if (cut()) b.style.overflowWrap = 'anywhere';
    }
  });
}
window.addEventListener('resize', () => { if (last.s && last.s.ctx === 'active' && ttOn()) fitNames(); });
try { document.fonts.ready.then(() => { fitNames(); if (last.s && last.s.tables && frame(last.s.ctx).querySelector('.tb-table')) { drawTable(frame(last.s.ctx), last.s); fillCounters(frame(last.s.ctx)); } }); } catch {}

export function drawTimes() {
  if (!last.s || !ttOn()) return;
  const root = frame(last.s.ctx);
  put(root, '.tt-times', timesHTML(last.s));
  if (last.s.tables) { fillTimes(root); return; }
  if (ringShown(last.s) && !!root.querySelector('.tt-ring') !== (timerValues().countdown != null)) put(root, '.tt-mid', simpleHTML(last.s));
  drawRing(root);
}
export function drawNudge() {
  const s = last.s;
  if (!s || s.free || s.ctx === 'active' || !ttOn() || (s.quick && s.quick.act) || (s.cn && counterAct())) return;
  let h = '';
  if (featureNudgeEnabled) {
    const n = who(s.active), lim = $('nudge-limit-msg'), full = lim && lim.style.display !== 'none';
    const secs = parseInt(($('nudge-countdown') || {}).textContent, 10) || 0;
    const used = nudgeMode === 'single' && nudgeUsedThisTurn;
    const ready = nudgeUnlocked && !used && !full;
    const text = full ? 'That’s enough nudging this turn' : used ? 'Nudged ' + n : nudgeUnlocked ? 'Nudge ' + n : 'Nudge ' + n + ' in ' + clock(secs);
    h = '<button type="button" class="tt-nudge' + (ready ? ' ready' : '') + len(n, 8, 13) + '" data-tt="nudge"' + (ready ? '' : ' aria-disabled="true"') + '>' + ic(I.hand) + '<span>' + esc(text) + '</span></button>';
  }
  put(frame(s.ctx), '.tt-act', h);
}
