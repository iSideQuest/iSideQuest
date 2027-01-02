// counters.js — Counters (v610): health, points, coins or something of your own, on the turn screens.
// Mockup: Design canvas "SideKick: health and points on the turn screen".
//
// ROOM DATA   rooms/<code>/counters
//   cfg { list: { health: { start, who: 'each' | 'table' }, own: { start, who, name, icon }, ... },
//         may: 'own' | 'any', look: 'ring' | 'tank' }
//   v   { <counter>: { <player id> | table: number } }   nobody there yet = still at the start number
// No database rules needed: it sits in the room, like the features.
//
// ON SCREEN (js/turn-tracker.js asks for the pieces; quick games never show counters)
//   one counter       Simple, your turn: Life ring or Tank. Everywhere else: a bar with − and +
//   two or three      Pocket: chips under the timers; tapping one opens it in the middle
//   Circle, Square    everyone's number; tapping a player opens −5 −1 +1 +5 for them
//
// GHOST: a change stays on this phone (`delta`) and the old number stays visible until it is kept:
// Keep, passing the turn, closing a Pocket counter, or the game moving on to the scores. Kept
// changes are added to whatever the number is by then, so two phones can't undo each other.
import { onValue, ref, runTransaction, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { db, featureNudgeEnabled, featureVPEnabled, isHost, localPlayers, myId, roomCode, turnsOff } from './main.js';
import { canNudge, freePick } from './free-table.js';
import { esc, face, ic, who } from './turn-tracker.js';

const MOST = 3, HIGH = 9999;
const KEYS = ['health', 'points', 'coins', 'own'];
const fill = d => '<path d="' + d + '" fill="currentColor"/>';
const HEART = 'M12 21S3 15.2 3 8.8A4.9 4.9 0 0112 6a4.9 4.9 0 019 2.8C21 15.2 12 21 12 21z';
const ART = {
  heart: fill(HEART),
  star: fill('M12 2.5l2.9 6.1 6.7.8-5 4.6 1.4 6.6-6-3.3-6 3.3 1.4-6.6-5-4.6 6.7-.8z'),
  coin: '<circle cx="12" cy="12" r="10" fill="currentColor"/><circle cx="12" cy="12" r="6.4" fill="none" stroke="#7a4d00" stroke-width="1.8"/>',
  shield: fill('M12 2.5l8 3v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z'),
  bolt: fill('M13.5 2L4.5 13.5H11L9.500 22l9-12H12z'),
  gem: fill('M7 3h10l4.500 6.500L12 21.500 2.500 9.500z'),
  leaf: fill('M20 3C9 3 4 8 4 14.500c0 1.600.4 3 1 4.200L3.500 21l1.600 1 1.700-2.500c1 .6 2.200 1 3.700 1C17 20.500 20 14 20 3z'),
  flame: fill('M12.500 2c.5 4 5.500 6 5.500 12a6 6 0 01-12 0c0-2.500 1-4 2.500-5.500.3 1.500 1 2.300 2 2.500C10 8 10.500 5 12.500 2z')
};
const OWN_ICONS = ['shield', 'bolt', 'gem', 'leaf', 'flame'];
const KIND = {
  health: { name: 'Health', icon: 'heart', color: '#ff8f82', start: 20, sub: 'Starts full' },
  points: { name: 'Points', icon: 'star', color: '#8fd0ff', start: 0, sub: 'For the final score' },
  coins: { name: 'Coins', icon: 'coin', color: '#ffc93c', start: 0, sub: 'Money and resources' },
  own: { name: 'Your own', icon: 'shield', color: '#cdb0ff', start: 0, sub: 'Name it, pick an icon' }
};
const CHOICES = { health: [10, 20, 30, 40], points: [0, 5, 10], coins: [0, 3, 5, 10], own: [0, 3, 5, 10] };
const I = {
  minus: '<path d="M5 12h14"/>', plus: '<path d="M5 12h14M12 5v14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M8 5L4 9l4 4"/><path d="M4 9h10a5.5 5.5 0 010 11h-3"/>', ok: '<path d="M5 12.500l4.700 4.700L19 7.500"/>',
  to: '<path d="M4 12h15M13 5.500l6.500 6.500-6.500 6.500"/>'
};
const $ = id => document.getElementById(id);
const art = (name, color) => '<svg class="cn-art" aria-hidden="true" viewBox="0 0 24 24" style="color:' + color + '">' + (ART[name] || ART.shield) + '</svg>';
const int = (v, lo, hi, or) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : or; };
const say = m => { try { window.showToast(m); } catch {} };

// ═══════════════════════════════════════════
//  1. THE SETTINGS (host): Step 3, Room Settings in a game, presets
// ═══════════════════════════════════════════
const fresh = () => ({ list: { health: { start: 20, who: 'each' } }, may: 'own', look: 'ring' });
// Anything read from a room or a preset goes through here first
function clean(c) {
  if (!c || typeof c !== 'object' || !c.list) return null;
  const list = {};
  KEYS.forEach(k => {
    const x = c.list[k];
    if (!x || Object.keys(list).length >= MOST) return;
    list[k] = { start: int(x.start, 0, 999, KIND[k].start), who: x.who === 'table' ? 'table' : 'each' };
    if (k === 'own') { list[k].name = String(x.name || '').trim().slice(0, 12) || 'Counter'; list[k].icon = OWN_ICONS.includes(x.icon) ? x.icon : 'shield'; }
  });
  return Object.keys(list).length ? { list, may: c.may === 'any' ? 'any' : 'own', look: c.look === 'tank' ? 'tank' : 'ring' } : null;
}
let draft = { on: false, cfg: fresh() }; // what this phone's Step 3 / Room Settings shows
let live = null;                          // { cfg, v } of the game being played
const draftCfg = () => (draft.on ? clean(draft.cfg) : null);

Object.defineProperty(window, 'featureCountersEnabled', { get: () => !!draftCfg(), set: v => { draft.on = !!v; if (v && !clean(draft.cfg)) draft.cfg = fresh(); }, configurable: true });

export const countersForRoom = () => { const cfg = draftCfg(); return cfg ? { cfg } : null; };
// From a room that is being set up again; with no argument, from the game this phone is in
export function loadCounters(node) {
  const cfg = clean(node === undefined ? live && live.cfg : node && node.cfg);
  draft = { on: !!cfg, cfg: cfg || fresh() };
}
// Room Settings in a game: turning a counter off drops its numbers, the others keep theirs
export function counterUpdates() {
  const cfg = draftCfg(), at = 'rooms/' + roomCode + '/counters';
  if (!cfg) return { [at]: null };
  const up = { [at + '/cfg']: cfg };
  KEYS.forEach(k => { if (!cfg.list[k] || (live && live.cfg.list[k] && live.cfg.list[k].who !== cfg.list[k].who)) up[at + '/v/' + k] = null; });
  return up;
}
export function counterSummary() {
  const cfg = draftCfg();
  if (!cfg) return '';
  const all = Object.keys(cfg.list);
  return all.length > 1 ? all.length + ' counters' : esc(nameOf(all[0], cfg));
}
const nameOf = (k, cfg) => (k === 'own' ? cfg.list.own.name : KIND[k].name);
const iconOf = (k, cfg) => art(k === 'own' ? cfg.list.own.icon : KIND[k].icon, KIND[k].color);

// For presets (tours.js): the counters travel inside the preset's features
window.skCleanCounters = c => clean(c) || false;
window.skCountersForRoom = countersForRoom;
window.skUseCounters = c => { const cfg = clean(c); draft = { on: !!cfg, cfg: cfg || fresh() }; };

// The pop-up. opts.cfg: settings to change instead of this phone's draft (presets); opts.done(cfg or false)
let sheet = null;
window.openCounterSetup = function (opts) {
  opts = opts || {};
  const from = opts.done ? clean(opts.cfg) || fresh() : clean(draft.cfg) || fresh();
  sheet = { cfg: JSON.parse(JSON.stringify(from)), done: opts.done || null, game: !!opts.game, other: {} };
  let box = $('counters-overlay');
  if (!box) {
    box = document.createElement('div');
    box.id = 'counters-overlay';
    box.innerHTML = '<div class="cs-card skc-card sk-has-x" role="dialog" aria-modal="true" aria-label="Counters"></div>';
    box.addEventListener('click', setupClick);
    box.addEventListener('input', setupInput);
    document.body.appendChild(box);
  }
  drawSetup(true);
  box.classList.add('show');
};
function closeSetup() {
  if (!sheet) return;
  const s = sheet, cfg = clean(s.cfg);
  sheet = null;
  $('counters-overlay').classList.remove('show');
  if (s.done) s.done(cfg || false);
  else { draft = { on: !!cfg, cfg: cfg || fresh() }; }
  window.dispatchEvent(new CustomEvent('sk-counters-set'));
}
function drawSetup(top) {
  const c = sheet.cfg, on = KEYS.filter(k => c.list[k]), card = $('counters-overlay').firstElementChild;
  const old = card.querySelector('.cs-body'), y = old && !top ? old.scrollTop : 0;
  const seg = (act, k, list, now) => '<div class="cs-seg">' + list.map(([v, label]) => '<button type="button" data-cs="' + act + '" data-k="' + k + '" data-v="' + v + '" aria-pressed="' + (String(v) === String(now)) + '">' + label + '</button>').join('') + '</div>';
  let h = '<button type="button" class="sk-x" data-cs="close" aria-label="Close">' + ic(I.x, 2.4) + '</button>'
    + '<div class="skc-head"><h2>Counters</h2><div class="skc-sub">On everyone’s turn screen</div></div><div class="cs-body">'
    + '<div class="cs-lab">What does this game need?</div><div class="cs-kinds">'
    + KEYS.map(k => '<button type="button" class="cs-kind" data-cs="kind" data-k="' + k + '" aria-pressed="' + !!c.list[k] + '">' + art(KIND[k].icon, KIND[k].color) + '<span><b>' + KIND[k].name + '</b><i>' + KIND[k].sub + '</i></span></button>').join('') + '</div>';
  on.forEach(k => {
    const x = c.list[k], list = CHOICES[k], other = sheet.other[k] || !list.includes(x.start);
    h += '<section class="cs-set"><h3>' + iconOf(k, c) + '<span>' + KIND[k].name + '</span></h3>';
    if (k === 'own') h += '<input type="text" class="skc-field" id="cs-own-name" maxlength="12" placeholder="What is it called?" aria-label="Name of your counter" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="' + esc(x.name || '') + '">'
      + '<div class="cs-icons">' + OWN_ICONS.map(i => '<button type="button" data-cs="icon" data-v="' + i + '" aria-label="' + i + '" aria-pressed="' + (x.icon === i) + '">' + art(i, KIND.own.color) + '</button>').join('') + '</div>';
    h += '<div class="cs-lab">Start at</div><div class="cs-seg">' + list.map(n => '<button type="button" data-cs="start" data-k="' + k + '" data-v="' + n + '" aria-pressed="' + (!other && x.start === n) + '">' + n + '</button>').join('')
      + '<button type="button" data-cs="other" data-k="' + k + '" aria-pressed="' + other + '">Other</button></div>'
      + (other ? '<input type="text" inputmode="numeric" class="skc-field cs-num" id="cs-start-' + k + '" maxlength="3" placeholder="0" aria-label="' + KIND[k].name + ' starts at" value="' + x.start + '">' : '')
      + '<div class="cs-lab">Who has it</div>' + seg('who', k, [['each', 'Each player'], ['table', 'Whole table']], x.who);
    if (k === 'points' && x.who === 'each') h += '<p class="cs-note">' + (sheet.done || featureVPEnabled ? 'With Victory Points on, these are filled in as your final score.' : 'Turn on Victory Points too, and these are filled in as your final score.') + '</p>';
    h += '</section>';
  });
  if (on.length) {
    const each = on.some(k => c.list[k].who === 'each');
    h += '<section class="cs-set">' + (each ? '<div class="cs-lab">Who can change a player’s numbers</div>' + seg('may', '', [['own', 'Own only'], ['any', 'Anyone']], c.may) : '')
      + (on.length === 1 ? '<div class="cs-lab">Look</div>' + seg('look', '', [['ring', LOOK_RING + 'Ring'], ['tank', LOOK_TANK + 'Tank']], c.look) : '<p class="cs-note">With two or three, they sit in a row at the top of the turn screen.</p>') + '</section>';
  } else h += '<p class="cs-note">Nothing picked: Counters stay off.</p>';
  h += '</div><button type="button" class="skc-primary" data-cs="close">Done</button>';
  card.innerHTML = h;
  card.querySelector('.cs-body').scrollTop = y;
}
const LOOK_RING = '<svg aria-hidden="true" viewBox="0 0 40 40"><g fill="none" stroke-width="5" transform="rotate(136.700 20 20)"><circle cx="20" cy="20" r="16" pathLength="27" stroke="rgba(127,127,140,0.45)" stroke-dasharray="20 40"/><circle cx="20" cy="20" r="16" pathLength="27" stroke="#4fd486" stroke-dasharray="14 40"/></g></svg>';
const LOOK_TANK = '<svg aria-hidden="true" viewBox="0 0 40 40"><rect x="8" y="3" width="24" height="34" rx="6" fill="#0c0a14"/><path d="M8 17q6-4 12 0t12 0v14a6 6 0 01-6 6H14a6 6 0 01-6-6z" fill="#9a6be0"/><rect x="8" y="3" width="24" height="34" rx="6" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
function setupClick(e) {
  const b = e.target.closest('[data-cs]');
  if (!sheet || (!b && e.target !== e.currentTarget)) return;
  const a = b ? b.dataset.cs : 'close', k = b && b.dataset.k, v = b && b.dataset.v, c = sheet.cfg;
  if (a === 'close') { haptic(5); closeSetup(); return; }
  if (a === 'kind') {
    if (c.list[k]) delete c.list[k];
    else if (Object.keys(c.list).length >= MOST) { say('Three counters at most'); return; }
    else { c.list[k] = { start: KIND[k].start, who: 'each' }; if (k === 'own') { c.list[k].name = ''; c.list[k].icon = 'shield'; } }
  } else if (a === 'icon') c.list.own.icon = v;
  else if (a === 'start') { c.list[k].start = +v; sheet.other[k] = false; }
  else if (a === 'other') sheet.other[k] = true;
  else if (a === 'who') c.list[k].who = v;
  else c[a] = v; // may, look
  haptic(5);
  drawSetup();
  if (a === 'other') { const f = $('cs-start-' + k); if (f) f.focus(); }
}
function setupInput(e) {
  if (!sheet) return;
  const id = e.target.id;
  if (id === 'cs-own-name') sheet.cfg.list.own.name = e.target.value;
  else if (id.startsWith('cs-start-')) sheet.cfg.list[id.slice(9)].start = int(e.target.value, 0, 999, 0);
}

// ═══════════════════════════════════════════
//  2. THE NUMBERS
// ═══════════════════════════════════════════
let delta = {}; // changes not kept yet: 'health|<slot>' → +/- number
let room = '';
const ui = { open: null, main: null, sel: [], table: false, out: {} };
const cfg = () => live && live.cfg;
const keys = () => (live ? KEYS.filter(k => live.cfg.list[k]) : []);
const slot = (k, pid) => (cfg().list[k].who === 'table' ? 'table' : pid);
const low = k => (k === 'points' ? -HIGH : 0);
function was(k, pid) { const v = live.v[k], n = v && v[slot(k, pid)]; return Number.isFinite(n) ? n : cfg().list[k].start; }
const now = (k, pid) => was(k, pid) + (delta[k + '|' + slot(k, pid)] || 0);
const changed = (k, pid) => now(k, pid) !== was(k, pid);
const pending = () => Object.keys(delta).length > 0;
const player = pid => (localPlayers || []).find(p => p.id === pid);
// Your own numbers, and as host those of the players you created; with "Anyone", everybody's
function can(pid, k) {
  const c = cfg();
  if (!c) return false;
  if (c.may === 'any' || pid === myId || (k && c.list[k].who === 'table')) return true;
  const p = player(pid);
  return !!(isHost && p && p.standin);
}

function countersFromRoom(r) {
  const c = clean(r.counters && r.counters.cfg);
  if (room !== roomCode || !c) { delta = {}; Object.assign(ui, { open: null, main: null, sel: [], table: false, out: {} }); room = roomCode; }
  live = c ? { cfg: c, v: JSON.parse(JSON.stringify((r.counters && r.counters.v) || {})) } : null;
  if (!live) return;
  Object.keys(delta).forEach(id => { if (!c.list[id.split('|')[0]]) delete delta[id]; });
  if (ui.open && !c.list[ui.open]) ui.open = null;
  if (!ui.main || !c.list[ui.main]) ui.main = keys()[0];
  ui.sel = ui.sel.filter(player);
  if (r.status !== 'playing' && pending()) keepCounters(); // the game is ending: nothing gets lost
}
// What a player has in Points, for the score screen (victory-points.js)
export function counterPoints(pid) {
  return live && live.cfg.list.points && live.cfg.list.points.who === 'each' ? now('points', pid) : null;
}

function change(pids, k, by) {
  let moved = false;
  [...new Set(pids.filter(p => can(p, k)).map(p => slot(k, p)))].forEach(s => {
    const id = k + '|' + s, base = was(k, s), to = Math.max(low(k), Math.min(HIGH, base + (delta[id] || 0) + by));
    if (to === base + (delta[id] || 0)) return;
    moved = true;
    if (to === base) delete delta[id]; else delta[id] = to - base;
  });
  if (moved) { haptic(by < 0 ? 8 : 5); draw(); bump(by); }
  return moved;
}
function putBack() { delta = {}; haptic(5); draw(); }
export function keepCounters() {
  if (!live || !pending()) return;
  const todo = delta, code = roomCode, down = [];
  delta = {};
  Object.keys(todo).forEach(id => {
    const [k, s] = id.split('|'), start = cfg().list[k].start, before = was(k, s), by = todo[id], lo = low(k);
    const add = n => Math.max(lo, Math.min(HIGH, (Number.isFinite(n) ? n : start) + by));
    (live.v[k] = live.v[k] || {})[s] = add(before); // shown at once; the room's answer follows
    if (k === 'health' && s !== 'table' && before > 0 && add(before) === 0) down.push(s);
    if (db && code) runTransaction(ref(db, 'rooms/' + code + '/counters/v/' + k + '/' + s), add).catch(e => { console.error('[SK] counters', e); say('Could not save that change'); });
  });
  draw();
  const p = down.length === 1 && player(down[0]);
  if (p && !p.knockedOut && !turnsOff) askOut(p); // without turns there is nothing to skip
}
// Health at 0. On the Life ring and the Tank the question sits on the screen itself
async function askOut(p) {
  if (!document.body.classList.contains('in-game') || !shown) return;
  if (shown.hero && shown.focus === p.id) { ui.out[p.id] = true; draw(); return; }
  const yes = await window.showConfirm(p.id === myId ? 'Skip your turns from here on? Unskip brings you back.' : 'Skip their turns from here on? Unskip brings them back.', { title: who(p) + ' is out of health', ok: 'Skip turns', cancel: 'Keep playing', icon: 'flag' });
  if (yes) window.togglePlayerSkip(p.id, who(p), false);
}

// ═══════════════════════════════════════════
//  3. DRAWING (pieces for js/turn-tracker.js)
// ═══════════════════════════════════════════
let lastFocus = '';
let shown = null; // how the counters are shown right now
const draw = () => { if (window.drawTurnTracker) window.drawTurnTracker(); };
const btn = (act, cls, html, extra) => '<button type="button" class="' + cls + '" data-cn="' + act + '"' + (extra || '') + '>' + html + '</button>';
const step = (by, cls) => btn('step', cls, ic(by < 0 ? I.minus : I.plus, 3.2), ' data-by="' + by + '" aria-label="' + (by < 0 ? 'One less' : 'One more') + '"');
const four = () => '<div class="cn-four">' + [-5, -1, 1, 5].map(n => btn('step', n < 0 ? 'cn-n' : 'cn-n up', (n < 0 ? '−' : '+') + Math.abs(n), ' data-by="' + n + '"')).join('') + '</div>';
const minus = n => (n < 0 ? '−' + Math.abs(n) : String(n));
const arrow = '<svg class="cn-to" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' + I.to + '</svg>';
const confirmHTML = (k, pid) => btn('back', 'cn-back', ic(I.back, 2.6) + '<span>Back to ' + minus(was(k, pid)) + '</span>') + btn('keep', 'cn-keep', ic(I.ok, 3.4) + '<span><u>Keep </u>' + minus(now(k, pid)) + '</span>');
// Health and your own counter can run out: they get the ring and the warning colors
const cap = k => (k === 'health' || k === 'own' ? cfg().list[k].start : 0);
const tint = (k, n) => { const s = cap(k); return !s ? KIND[k].color : n <= s / 4 ? '#ff8d80' : n <= s / 2 ? '#ffd25e' : '#7df0a8'; };
const digits = n => (String(Math.abs(n)).length > 2 ? ' d' + Math.min(4, String(Math.abs(n)).length) : '');

// Called at the start of every draw. null = no counters on this screen
export function counterView(s) {
  if (roomCode !== code) watchRoom();
  shown = null;
  if (!live || s.quick || s.practice) return null;
  const focus = s.ctx === 'active' ? s.active.id : s.me;
  if (!s.players.some(p => p.id === focus)) return null;
  // This phone now plays for somebody else (a created player's turn): what was open belonged to the last one
  if (lastFocus && lastFocus !== focus) { ui.open = null; ui.sel = []; if (pending()) queueMicrotask(keepCounters); }
  lastFocus = focus;
  const list = keys(), single = list.length === 1;
  if (single) ui.open = null;
  if (s.mode !== 'classic') ui.table = false;
  const table = ui.table && s.mode === 'classic';
  const simple = s.mode === 'classic' && !table;
  shown = {
    s, focus, single, table, simple, k: ui.open || ui.main, pad: ui.sel.length > 0,
    hero: single && simple && (s.ctx === 'active' || s.free) && !ui.sel.length,
    tank: false
  };
  // The Tank fills the screen on your turn in every view (v611); while you wait, it fills your bar
  shown.tank = single && (s.ctx === 'active' || s.free) && cfg().look === 'tank';
  shown.bar = single && !shown.hero && !shown.pad;
  shown.inline = shown.bar && (s.ctx === 'active' || s.free || !featureNudgeEnabled); // no Nudge button to borrow the place of
  if (now('health' in cfg().list ? 'health' : shown.k, focus) > 0) delete ui.out[focus];
  return shown;
}
const ringHTML = (k, from, to, cls) => {
  const start = cap(k);
  if (!start) return '';
  const max = Math.max(start, from, to, 1), notched = max <= 40, path = max * 1.35;
  const dash = n => (n <= 0 ? '0 ' + path * 2 : notched ? (max > 26 ? '0.74 0.26 ' : '0.82 0.18 ').repeat(n) + '0 ' + path * 2 : n + ' ' + path * 2);
  const arc = (color, n) => '<circle cx="106" cy="106" r="96" pathLength="' + path + '" stroke="' + color + '" stroke-dasharray="' + dash(n) + '"/>';
  return '<svg class="' + cls + '" aria-hidden="true" viewBox="0 0 212 212"><circle class="cn-under" cx="106" cy="106" r="96"/><g fill="none" transform="rotate(136.700 106 106)">' + arc('var(--cn-track)', max) + (from > to ? arc('var(--cn-ghost)', from) : '') + arc(tint(k, to), to) + '</g></svg>';
};
const plaque = (k, from, to) => '<span class="cn-plaque' + digits(to) + '" style="--cc:' + tint(k, to) + '">' + iconOf(k, cfg()) + (from !== to ? '<s>' + minus(from) + '</s>' + arrow : '') + '<b>' + minus(to) + '</b></span>';
const diff = (from, to) => (from !== to ? '<span class="cn-diff ' + (to < from ? 'less' : 'more') + '">' + (to < from ? '−' : '+') + Math.abs(to - from) + '</span>' : '');

// Simple, your turn, one counter: the Life ring or the Tank
export function counterHero(title) {
  const p = shown.s.active, out = ui.out[p.id];
  const head = '<h1 class="tt-title">' + (out ? esc(who(p)) + ' is out' : title) + '</h1>';
  if (shown.tank) return '<div class="cn-tankmid"><div class="cn-tankhead">' + face(p) + head + '</div><div class="cn-slide">'
    + btn('step', 'cn-half', '<i>' + ic(I.plus, 3) + '</i>', ' data-by="1" aria-label="One more"') + btn('step', 'cn-half low', '<i>' + ic(I.minus, 3) + '</i>', ' data-by="-1" aria-label="One less"')
    + '<div class="cn-big" data-slot="big" aria-live="polite"></div></div><div class="cn-ask" data-slot="ask"></div></div>';
  return '<div class="cn-mine">' + head + '<div class="cn-row">' + step(-1, 'cn-step') + '<div class="cn-hero" data-slot="hero"></div>' + step(1, 'cn-step') + '</div><div class="cn-ask" data-slot="ask"></div></div>';
}
// Simple, while someone else plays, one counter: their face with their number
export function counterFace(p) {
  const k = shown.k, n = was(k, p.id);
  return '<div class="cn-hero cn-theirs' + (cap(k) ? '' : ' plain') + '">' + ringHTML(k, n, n, 'cn-ring') + face(p) + plaque(k, n, n) + '</div>';
}
// Small number for a face in the turn line, on the dial and at the square table
export function counterTag(p, cls) {
  const k = shown.k, n = now(k, p.id);
  return '<em class="cn-tag ' + (cls || '') + '" style="color:' + tint(k, n) + '">' + iconOf(k, cfg()).replace(/color:#\w+/, 'color:' + tint(k, n)) + minus(n) + '</em>';
}
export const counterRing = p => ringHTML(shown.k, was(shown.k, p.id), now(shown.k, p.id), 'cn-tokring');
export const counterPick = p => ' data-cn="pick" data-p="' + esc(p.id) + '" aria-label="' + esc(who(p)) + ', ' + esc(nameOf(shown.k, cfg())) + ' ' + now(shown.k, p.id) + '"';
export const counterPicked = p => (ui.sel.includes(p.id) ? ' cn-sel' : '');

// The chips of the Pocket (two or three counters)
export function counterChips() {
  if (!shown || shown.single) return '';
  const me = player(shown.focus);
  return (shown.s.ctx === 'active' ? '' : face(me, 'cn-me')) + keys().map(k => btn('open', 'cn-chip' + (ui.open === k ? ' on' : ''), iconOf(k, cfg()) + '<b class="' + digits(was(k, shown.focus)) + '">' + minus(was(k, shown.focus)) + '</b>', ' data-k="' + k + '" aria-expanded="' + (ui.open === k) + '" aria-label="' + esc(nameOf(k, cfg())) + ' ' + was(k, shown.focus) + '"')).join('');
}
export const counterPanelOpen = () => !!(shown && !shown.single && ui.open);
export const counterPanel = () => '<div class="cn-panelbox"><div class="cn-panel"><div class="cn-phead"><strong>' + esc(nameOf(ui.open, cfg())) + '</strong><span data-slot="phead"></span></div><div class="cn-pic" data-slot="pic"></div>' + four() + '</div></div>';

function picture(k) {
  const pid = shown.focus, from = was(k, pid), to = now(k, pid), start = cap(k);
  const num = '<b class="cn-num' + digits(to) + '" aria-live="polite">' + minus(to) + '</b>';
  if (k === 'coins') {
    const all = Math.min(40, Math.max(from, to)), cols = [];
    for (let i = 0; i < all; i += 8) cols.push(Array.from({ length: Math.min(8, all - i) }, (_, j) => '<i class="' + (i + j >= to ? 'gone' : '') + '" style="--at:' + j + '"></i>').join(''));
    return num + (all ? '<span class="cn-stacks">' + cols.map(c => '<span>' + c + '</span>').join('') + '</span>' : '');
  }
  if (start && Math.max(start, from, to) <= 30) {
    const max = Math.max(start, from, to), per = max <= 5 ? max : max <= 20 ? 10 : 15;
    const icon = ART[k === 'own' ? cfg().list.own.icon : 'heart'];
    return '<span class="cn-hearts" style="--per:' + per + ';color:' + KIND[k].color + '">' + num + '<span>' + Array.from({ length: max }, (_, i) => '<svg aria-hidden="true" viewBox="0 0 24 24" class="' + (i < to ? '' : i < from ? 'gone' : 'off') + '">' + icon + '</svg>').join('') + '</span></span>';
  }
  if (start) { // big totals: a bar
    const max = Math.max(start, from, to);
    return '<span class="cn-hearts">' + num + '<span class="cn-long"><i class="gone" style="width:' + from / max * 100 + '%"></i><i style="width:' + to / max * 100 + '%;background:' + tint(k, to) + '"></i></span></span>';
  }
  // a score track, ten squares at a time
  const ten = Math.floor(to / 10) * 10, p = player(pid), at = n => 'style="left:' + ((n - ten) * 10 + 5) + '%"';
  return '<span class="cn-track">' + num + '<span class="cn-hop">' + (from !== to && from >= ten && from < ten + 10 ? '<span class="gone" ' + at(from) + '>' + face(p) + '</span>' : '') + '<span ' + at(to) + '>' + face(p) + '</span></span><span class="cn-sq">'
    + Array.from({ length: 10 }, (_, i) => '<i class="' + (ten + i === to ? 'on' : '') + '" style="--cc:' + KIND[k].color + '">' + minus(ten + i) + '</i>').join('') + '</span></span>';
}

// One counter, everywhere but on the Life ring: − number + above Pass or Nudge
export function counterBar() {
  if (!shown || !shown.bar) return '';
  const tank = cfg().look === 'tank' && !shown.tank;
  return '<div class="cn-bar' + (tank ? ' tank' : '') + '" style="' + barVars() + '">' + (tank ? '<div class="cn-fill" aria-hidden="true"><i></i><span>' + WAVE.replace('W', 'cn-w2') + WAVE.replace('W', 'cn-w1') + '</span></div>' : '') + step(-1, 'cn-step') + '<div class="cn-barmid" data-slot="bar"></div>' + step(1, 'cn-step') + '</div>';
}
// Liquid close to the player's own color, but darker for light colors: the numbers on it are white
const glow = c => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || ''); return m && parseInt(m[1], 16) * 0.3 + parseInt(m[2], 16) * 0.6 + parseInt(m[3], 16) * 0.1 > 135 ? '66%' : '94%'; };
function barVars() {
  let m = (player(shown.focus) || {}).color || '';
  if (!/^#[0-9a-f]{6}$/i.test(m)) m = '#7c5cbf';
  const dark = parseInt(m.slice(1, 3), 16) + parseInt(m.slice(3, 5), 16) + parseInt(m.slice(5, 7), 16) < 130;
  return '--cn-mix:' + glow(m) + ';--mine:' + (dark ? '#6b6b78' : m); // black would not show as a level
}
// What takes the place of Pass / Nudge: the pad for the picked players, or Back and Keep. '' = nothing
export function counterAct() {
  if (!shown) return '';
  if (shown.pad) return '<div class="cn-pad"><div class="cn-padhead" data-slot="padhead"></div>' + four() + '<div class="cn-foot" data-slot="foot"></div></div>';
  if (shown.bar && !shown.inline && changed(shown.k, shown.focus)) return '<div class="cn-ask wide" data-slot="ask"></div>';
  return '';
}
function footHTML() {
  if (!pending()) return (everyone().length > 1 ? btn('all', 'cn-back', ui.sel.length > 1 ? 'Just one player' : everyone().length === localPlayers.length ? 'Everyone' : 'All my players') : '') + btn('done', 'cn-keep', 'Done');
  const ids = Object.keys(delta);
  if (ids.length === 1) { const [k, s] = ids[0].split('|'); return confirmHTML(k, s); }
  return btn('back', 'cn-back', ic(I.back, 2.6) + '<span>Put back</span>') + btn('keep', 'cn-keep', ic(I.ok, 3.4) + '<span>Keep all</span>');
}
const everyone = () => (localPlayers || []).filter(p => can(p.id, shown.k)).map(p => p.id);
function padHead() {
  const k = shown.k, one = ui.sel.length === 1 && ui.sel[0], table = cfg().list[k].who === 'table';
  const tabs = keys().length > 1 ? '<span class="cn-tabs">' + keys().map(x => btn('main', x === k ? 'on' : '', iconOf(x, cfg()), ' data-k="' + x + '" aria-label="' + esc(nameOf(x, cfg())) + '" aria-pressed="' + (x === k) + '"')).join('') + '</span>' : '';
  const n = one || table ? (changed(k, ui.sel[0]) ? '<s>' + minus(was(k, ui.sel[0])) + '</s>' + arrow : '') + '<b>' + minus(now(k, ui.sel[0])) + '</b>' : '';
  return '<strong>' + (table ? 'Whole table' : one ? esc(who(player(one))) : 'Everyone') + '</strong>' + tabs + '<span class="cn-val">' + n + '</span>';
}

// How full: of the start number, or for counters that start at nothing, slowly filling up
const level = (k, n, full) => (n <= 0 ? 0 : cap(k) ? n / full : 1 - 1 / (1 + n / 15));

// After the frame is drawn: the parts that change with every tap. The − and + buttons are not
// among them, so holding one down keeps working
function put(root, name, html) { const el = root.querySelector('[data-slot="' + name + '"]'); if (el && el._html !== html) { el._html = html; el.innerHTML = html; } }
export function fillCounters(root) {
  root.classList.toggle('cn-tanked', !!(shown && shown.tank));
  let tank = root.querySelector(':scope > .cn-tank');
  if (!shown || !shown.tank) { if (tank) tank.remove(); }
  if (!shown) return;
  const k = shown.k, pid = shown.focus, from = was(k, pid), to = now(k, pid), p = shown.s.active;
  const ask = from !== to ? confirmHTML(k, pid) : ui.out[pid] ? btn('stay', 'cn-back', 'Keep playing') + btn('skip', 'cn-keep', 'Skip ' + (shown.s.mine ? 'my turns' : esc(who(p)))) : '';
  put(root, 'ask', ask);
  if (shown.hero && !shown.tank) {
    const hero = root.querySelector('.cn-hero');
    if (hero) { hero.classList.toggle('plain', !cap(k)); hero.classList.toggle('gone', !!ui.out[pid]); }
    put(root, 'hero', ringHTML(k, from, to, 'cn-ring') + face(p) + plaque(k, from, to) + diff(from, to));
  }
  if (shown.tank) {
    if (!tank) { tank = document.createElement('div'); tank.className = 'cn-tank'; tank.setAttribute('aria-hidden', 'true'); tank.innerHTML = '<div class="cn-was"><span></span></div><div class="cn-liquid">' + WAVE.replace('W', 'cn-w2') + WAVE.replace('W', 'cn-w1') + '</div>'; root.prepend(tank); }
    const mid = root.querySelector('.tt-mid').getBoundingClientRect(), box = root.getBoundingClientRect(), start = cap(k);
    const bar = root.querySelector('.tt-cnt').getBoundingClientRect(); // Circle and Square: down to the bar
    const top = mid.top - box.top + mid.height * (shown.hero ? 0.2 : 0), bottom = Math.max(mid.bottom, bar.height ? bar.bottom : 0) - box.top, full = Math.max(start, from, to);
    const y = n => Math.round(bottom - (bottom - top) * level(k, n, full)) + 'px';
    tank.style.setProperty('--cn-mix', glow(p.color));
    const liquid = tank.querySelector('.cn-liquid'), line = tank.querySelector('.cn-was');
    liquid.style.top = y(to);
    liquid.classList.toggle('low', !!start && to <= start / 4);
    line.style.top = y(from);
    line.hidden = from === to;
    line.classList.toggle('up', parseInt(line.style.top, 10) > top + (bottom - top) * 0.7);
    line.firstChild.textContent = 'Was ' + minus(from);
    line.classList.toggle('bare', !shown.hero); // the old number is in the bar there
    put(root, 'big', iconOf(k, cfg()) + '<b class="' + digits(to) + '">' + minus(to) + '</b>' + diff(from, to));
  }
  if (shown.bar) {
    const small = root.querySelector('.cn-fill');
    if (small) {
      const full = Math.max(cap(k), from, to), at = n => (100 - 100 * level(k, n, full)).toFixed(1) + '%';
      small.style.setProperty('--at', at(to));
      small.style.setProperty('--was', at(from));
      small.classList.toggle('ghost', from > to);
      small.classList.toggle('low', !!cap(k) && to <= cap(k) / 4);
    }
    const n = shown.inline && from !== to ? confirmHTML(k, pid).replace('Back to ', '')
      : face(player(pid)) + (from !== to ? '<s>' + minus(from) + '</s>' + arrow : iconOf(k, cfg())) + '<b class="' + digits(to) + '" aria-live="polite">' + minus(to) + '</b>';
    put(root, 'bar', n);
  }
  if (counterPanelOpen()) {
    put(root, 'phead', from !== to ? confirmHTML(k, pid) : btn('open', 'cn-x', ic(I.x, 2.6), ' data-k="' + k + '" aria-label="Close"'));
    put(root, 'pic', picture(k));
  }
  if (shown.pad) { put(root, 'padhead', padHead()); put(root, 'foot', footHTML()); }
}
const WAVE = '<svg class="W" viewBox="0 0 780 30" preserveAspectRatio="none"><path fill="currentColor" d="M0 14Q48.750-8 97.500 14T195 14T292.500 14T390 14T487.500 14T585 14T682.500 14T780 14V30H0Z"/></svg>';

// Your avatar takes the hit, or hops
function bump(by) {
  const el = document.querySelector('.screen.active .tt .cn-hero:not(.cn-theirs), .screen.active .tt .cn-big b');
  if (!el || !el.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate(by < 0 ? [{ transform: 'none' }, { transform: 'translateX(-9px) rotate(-3deg)' }, { transform: 'translateX(8px) rotate(3deg)' }, { transform: 'translateX(-4px)' }, { transform: 'none' }]
    : [{ transform: 'none' }, { transform: 'translateY(-10px) scale(1.05)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
}

// The one player whose numbers the pad is open for (free-table.js puts Nudge under it)
export const counterTarget = () => (shown && shown.pad && ui.sel.length === 1 ? ui.sel[0] : null);
// The button in the bottom bar of Simple: everyone's numbers, on the dial
export const counterDock = () => (shown && (shown.simple || shown.table) && shown.s.players.length > 1 ? { label: shown.table ? 'Back' : 'Everyone', on: shown.table } : null);

// ── Taps ──
const targets = () => (shown.pad ? ui.sel : [shown.focus]);
function tap(b) {
  const a = b.dataset.cn, k = b.dataset.k;
  if (!shown) return;
  if (a === 'step') change(targets(), shown.k, +b.dataset.by);
  else if (a === 'keep') { haptic(12); ui.sel = []; keepCounters(); draw(); }
  else if (a === 'back') putBack();
  else if (a === 'open') { haptic(5); ui.open = ui.open === k ? null : k; ui.main = k; ui.sel = []; keepCounters(); draw(); }
  else if (a === 'main') { haptic(5); ui.main = k; draw(); }
  else if (a === 'pick') {
    const pid = b.dataset.p, p = player(pid);
    if (!p) return;
    if (!keys().some(x => can(pid, x))) { // without turns they can still be nudged
      if (shown.s.free && canNudge(p)) { haptic(5); ui.sel = []; ui.open = null; keepCounters(); freePick(pid); draw(); return; }
      say('Only ' + who(p) + ' can change that'); return;
    }
    freePick(null);
    if (!can(pid, shown.k)) ui.main = keys().find(x => can(pid, x));
    haptic(5);
    ui.open = null;
    ui.sel = ui.sel.length === 1 && ui.sel[0] === pid && !pending() ? [] : [pid];
    draw();
  } else if (a === 'all') { haptic(5); ui.sel = ui.sel.length > 1 ? [can(myId) && player(myId) ? myId : ui.sel[0]] : everyone(); draw(); }
  else if (a === 'done') { haptic(5); ui.sel = []; draw(); }
  else if (a === 'table') { haptic(5); keepCounters(); ui.table = !ui.table; ui.open = null; ui.sel = []; draw(); }
  else if (a === 'stay') { haptic(5); delete ui.out[shown.focus]; draw(); }
  else if (a === 'skip') { const p = player(shown.focus); delete ui.out[shown.focus]; if (p) window.togglePlayerSkip(p.id, who(p), false); }
}
// Tap = 1. Holding − or + repeats, and after a dozen it goes in fives
let hold = 0, rep = 0, held = false, slide = null;
function letGo() { clearTimeout(hold); clearInterval(rep); hold = rep = 0; }
document.addEventListener('pointerdown', e => {
  const b = e.target.closest && e.target.closest('.tt [data-cn="step"]');
  letGo(); held = false; slide = null;
  if (!b || !shown || e.button) return;
  if (b.classList.contains('cn-half')) { slide = { y: e.clientY, at: now(shown.k, shown.focus), on: false }; return; }
  const by = +b.dataset.by;
  hold = setTimeout(() => {
    held = true;
    let n = 0;
    rep = setInterval(() => { if (!shown || !b.isConnected || !change(targets(), shown.k, Math.abs(by) === 1 && ++n > 12 ? by * 5 : by)) letGo(); }, 110);
  }, 380);
}, true);
// The Tank: slide up and down on the big number
document.addEventListener('pointermove', e => {
  if (!slide || !shown || !shown.tank) return;
  const dy = slide.y - e.clientY;
  if (Math.abs(dy) > 10) slide.on = held = true;
  if (slide.on) change([shown.focus], shown.k, slide.at + Math.round(dy / 14) - now(shown.k, shown.focus));
}, true);
['pointerup', 'pointercancel', 'blur'].forEach(n => window.addEventListener(n, () => { letGo(); slide = null; }, true));
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.tt [data-cn]');
  if (!b) return;
  if (held && b.dataset.cn === 'step') { held = false; return; }
  held = false;
  tap(b);
});
window.addEventListener('resize', () => { if (shown && shown.tank) draw(); });

// ═══════════════════════════════════════════
//  4. THE ROOM (main.js knows nothing about counters: they are added around it)
// ═══════════════════════════════════════════
let code = null, stop = null, loaded = '';
function watchRoom() {
  if (roomCode === code) return;
  if (stop) { try { stop(); } catch {} stop = null; }
  code = roomCode; loaded = ''; live = null; shown = null;
  if (!code || !db) { code = db ? code : null; return; }
  stop = onValue(ref(db, 'rooms/' + code), snap => {
    const r = snap.val();
    if (!r || code !== roomCode) return;
    // The host's settings: after a reload, from a preset, or when the role moved to this phone
    if (!isHost) loaded = ''; else if (loaded !== code) { loaded = code; loadCounters(r.counters || null); }
    const before = JSON.stringify(live);
    try { countersFromRoom(r); } catch (e) { console.error('[SK] counters', e); }
    if (r.status === 'playing' && JSON.stringify(live) !== before) queueMicrotask(draw);
  });
}
setInterval(watchRoom, 500);
const writeCounters = node => update(ref(db, 'rooms/' + roomCode), { counters: node }).catch(e => { console.error('[SK] counters', e); say('Could not save the counters'); });
function wire() {
  const { createRoom, startNewGame, startNewGameSetup, saveRoomChanges, returnToLobby, togglePresetFeature } = window;
  window.createRoom = async function () {
    const node = countersForRoom(), mine = draft, old = roomCode;
    await createRoom.apply(this, arguments);
    if (!roomCode || roomCode === old) return;
    watchRoom();
    loaded = roomCode; draft = mine;
    if (node) await writeCounters(node);
  };
  // Start New Game: the same counters as the game just played, back at their start numbers
  window.startNewGameSetup = async function () {
    await startNewGameSetup.apply(this, arguments);
    if (live) loadCounters();
    window.dispatchEvent(new CustomEvent('sk-counters-set'));
  };
  window.startNewGame = async function () { const node = countersForRoom(); await startNewGame.apply(this, arguments); if (roomCode) await writeCounters(node); };
  window.saveRoomChanges = async function () { const node = countersForRoom(); await saveRoomChanges.apply(this, arguments); if (roomCode) await writeCounters(node); };
  // "Back to Lobby" after changing the settings of a room: it used to go back without saving any of them
  window.returnToLobby = async function () {
    await window.saveRoomChanges();
    if (document.querySelector('#screen-lobby.active')) returnToLobby();
  };
  window.togglePresetFeature = function (key) {
    if (key !== 'counters') return togglePresetFeature.apply(this, arguments);
    haptic(5); // always opens the pop-up; picking nothing there turns it off
    window.openCounterSetup({ cfg: window._editingPresetFeatures.counters, done: c => { window._editingPresetFeatures.counters = c; window.updatePresetEditUI(); } });
  };
}
// main.js has run by the time the page is ready
if (document.readyState === 'complete') wire(); else document.addEventListener('DOMContentLoaded', wire);
