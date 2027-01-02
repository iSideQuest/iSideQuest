// lobby-tables.js — Circle and Square in the Player Lobby, the same tables as on the turn screens (v624).
// Mockup: Design canvas "SideKick: Circle and Square, redesigned", page Player lobby. Styles: css/lobby-tables.css.
// Where everyone sits comes from turn-table.js, so the lobby and the game can't drift apart.
//
//   Host   drawn by lobby-v2.js. Seats are .lv2-seat, open places .lv2-ghost, so its tap, drag and Random work on them.
//          Square shows all 10 places: "+" adds a seat, "Empty" is a seat nobody has yet (tap it to take it away)
//   Manage Players  during a game (v625), drawn by manage-players.js: whose turn it is, ✕ to remove a player, drag to swap
//   Guest  drawn by lobby-table.js (renderWaitingLobbyView). The screen is laid out like the turn screen while you wait
//
// TO GO BACK TO THE EARLIER LOBBY (the wheel from v551 and the seat cards from v553, still in turn-dial.js and square-table.js)
//   • for everyone: set USE_LOBBY_TABLES to false below
//   • on one phone: open SideKick once with ?lobby=original at the end of the address (?lobby=new brings this look back)
import { featureTurnsEnabled, firstPlayerOption, myId, passDirection, tapArmed, turnsOff } from './main.js';
import { dirInfo, lobbyFirstId } from './turn-dial.js';
import { board, circle, f1, fitText, line, longest, middle, square, wide } from './turn-table.js';
import { esc, face, who } from './turn-tracker.js';

const USE_LOBBY_TABLES = true;
try {
  const q = new URLSearchParams(location.search).get('lobby');
  if (q === 'original') localStorage.setItem('sk_lobby_original', '1');
  if (q === 'new') localStorage.removeItem('sk_lobby_original');
} catch {}
let on = USE_LOBBY_TABLES;
try { if (localStorage.getItem('sk_lobby_original') === '1') on = false; } catch {}
export const lobbyTablesOn = () => on; // decided once: the guest's screen is rebuilt for it

const $ = id => document.getElementById(id);
const oneWay = d => d === 'cw' || d === 'ccw';

function wording(host, first, count, dir) {
  if (dir === 'none') return host && count < 2 ? 'Waiting for players' : 'Everyone plays at once'; // no turns (v645)
  if (first) return who(first) + ' goes first';
  if (host && count < 2) return 'Waiting for players';
  if (host && firstPlayerOption === 'spot1' && tapArmed) return 'Tap who goes first';
  if (host && firstPlayerOption === 'random') return 'Random goes first';
  return 'Who goes first?';
}
// Everyone's turn number, 1 = who goes first. When turns can go either way only the 1 is certain
function numbers(ids, first, dir) {
  const n = ids.length, s = ids.indexOf(first), out = {};
  if (s < 0) return out;
  if (!oneWay(dir)) { out[first] = 1; return out; }
  ids.forEach((id, i) => { out[id] = ((dir === 'cw' ? i - s : s - i) + n) % n + 1; });
  return out;
}

function html(box, o) {
  const { players, host, manage } = o, W = Math.max(200, box.clientWidth), H = Math.max(150, manage ? o.high : box.clientHeight), font = getComputedStyle(box).fontFamily;
  const L = (o.square && square(players, myId, W, H, host)) || circle(players, myId, W, H), dir = o.dir;
  // first: who goes first, in Manage Players whose turn it is. The line there passes by who is being skipped
  const ids = (L.round || !L.ring.length ? players.map(p => p.id) : L.ring).filter(id => !manage || id === o.first || !players.find(p => p.id === id).knockedOut);
  const first = players.find(p => p.id === o.first && L.at[p.id]) || null, num = first && !manage ? numbers(ids, first.id, dir) : {};
  let gold = '';
  // Square in a Circle room: seats that don't follow the turns get no line
  const at0 = manage && !L.round ? ids.indexOf((players.find(p => ids.includes(p.id)) || {}).id) : 0;
  const inOrder = !manage || L.round || players.filter(p => ids.includes(p.id)).every((p, i) => ids[(at0 + i) % ids.length] === p.id);
  if (first && ids.length > 1 && inOrder) {
    const i = ids.indexOf(first.id), next = d => ids[(i + d + ids.length) % ids.length], go = d => line(L, first.id, next(d), d);
    gold = oneWay(dir) ? go(dir === 'cw' ? 1 : -1) : ids.length > 2 ? go(1) + go(-1) : go(1);
  }
  let h = board(L, gold);
  const taken = [], cover = (x, y, half, tall) => taken.push({ x: Math.abs(x - L.w / 2), y, half, tall }), spot = Math.max(34, Math.min(46, L.base));
  (L.spots || []).forEach(({ x, y, s }) => {
    cover(x, y, spot / 2, spot / 2);
    const where = s.kind === 'grid' ? ' data-cell="' + s.row + ',' + s.col + '"' : ' data-end="' + s.end + '"';
    h += '<button type="button" class="lt-spot lv2-ghost' + (s.on ? ' lv2-empty' : '') + '"' + (s.on ? ' data-slot="' + s.slot + '"' : '') + where + ' style="left:' + f1(x) + 'px;top:' + f1(y) + 'px;--ts:' + f1(spot) + 'px" aria-label="'
      + (s.on ? 'Empty seat. Drag a player here, or tap to remove it">Empty' : 'Add a seat here">+') + '</button>';
  });
  const small = o.square && host ? true : players.length > 7;
  players.forEach(p => {
    const q = L.at[p.id];
    if (!q) return;
    const one = !!first && p.id === first.id, self = p.id === myId, tag = one || self, n = num[p.id], size = one ? L.on : L.base;
    const px = fitText(who(p), q.room - (tag ? 5 : 0), Math.round((small ? 15 : 17) * Math.min(1.12, Math.max(L.k, 0.9))), 12, font), w = wide(who(p), font) * px;
    cover(q.x, q.y, Math.max(size, Math.min(q.room, w + (tag ? 12 : 0))) / 2, (size + (one ? 7 : 4) + (w > q.room - (tag ? 5 : 0) ? 2 : 1) * px * 1.18) / 2);
    const T = manage ? 'div' : host ? 'button' : 'span';
    h += '<' + T + (host ? (manage ? '' : ' type="button"') + ' data-pid="' + esc(p.id) + '"' + (q.s ? ' data-slot="' + q.s.slot + '"' : '') + '' + (manage ? '' : ' aria-label="' + esc(who(p) + (n ? ', turn ' + n : '')) + '"') : '')
      + ' class="tb-seat' + (host ? ' lv2-seat' : '') + (one ? ' on' : '') + (self ? ' self' : '') + (manage && p.knockedOut ? ' out' : '') + '" style="left:' + f1(q.x) + 'px;top:' + f1(q.y) + 'px;--w:' + f1(Math.max(q.room + (tag ? 7 : 0), Math.min(q.room * 1.35, longest(who(p), font) * px + (tag ? 14 : 2)))) + 'px;--ts:' + f1(size) + 'px">'
      + '<span class="lv2-seat-dot">' + face(p) + (n ? '<i class="lt-num' + (n === 1 ? ' one' : '') + '">' + n + '</i>' : '')
      + (manage && !self ? '<button type="button" class="lt-x" data-kick="' + esc(p.id) + '" aria-label="Remove ' + esc(who(p)) + '"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg></button>' : '') + '</span><b style="font-size:' + px + 'px">' + esc(who(p)) + '</b></' + T + '>';
  });
  const title = !manage ? wording(host, first, players.length, dir) : first ? who(first) + '’s turn' : 'Players', m = middle(L, taken, title, font, 15, 1.3, L.round && players.length < 7 ? 26 : 30), way = dirInfo(dir);
  h += '<div class="tb-mid" style="width:' + f1(m.mid) + 'px;top:' + f1(m.y) + 'px"><h1 aria-live="polite" style="font-size:' + m.size + 'px">' + esc(title) + '</h1><p>' + way.icon + (!way.label || Math.min(L.w, L.h) < 270 || wide(way.label, font) * 15 + 22 > m.mid + 8 ? '' : '<span>' + way.label + '</span>') + '</p></div>';
  return '<div class="tb-table lt-table' + (host && !manage && firstPlayerOption === 'spot1' && tapArmed ? ' ask' : '') + (players.length > 7 ? ' many' : '') + '" style="width:' + f1(L.w) + 'px;height:' + f1(L.h) + 'px">' + h + '</div>';
}

// box: the element that has the room. o: { host, square, players, first, dir }
//   manage: Manage Players, first = whose turn it is, high: how tall the table may be
let last = { host: null, guest: null, manage: null };
export function drawLobbyTable(box, o) {
  if (!o.players.length) return;
  o = { ...o, first: o.host && !o.manage ? lobbyFirstId() : o.first, dir: o.dir || (o.host && (o.manage ? turnsOff : !featureTurnsEnabled) ? 'none' : passDirection || 'both') };
  if (o.dir === 'none') o.first = null;
  last[o.manage ? 'manage' : o.host ? 'host' : 'guest'] = { box, o };
  if (!box._seen && window.ResizeObserver) { box._seen = new ResizeObserver(() => { const l = Object.values(last).find(x => x && x.box === box); if (l) paint(l.box, l.o); }); box._seen.observe(box); }
  if (document.fonts && document.fonts.status === 'loading') document.fonts.ready.then(() => { box._html = ''; paint(box, o); });
  paint(box, o);
}
function paint(box, o) {
  if (!box.clientWidth) return;
  box.classList.add('lt');
  // An unchanged table is left alone, so a room update never replaces a seat under a finger
  const h = html(box, o);
  if (box._html !== h) { box._html = h; box.innerHTML = h; }
  const one = o.players.find(p => p.id === o.first), screen = box.closest('.screen');
  if (screen) { if (one && one.color) screen.style.setProperty('--lt', one.color); else screen.style.removeProperty('--lt'); screen.classList.toggle('lt-set', !!one); }
}
// Other words in the middle for a moment: the names Random runs past, "Move Theo". Without text: back to normal
export function lobbyTitle(box, text) {
  const t = box && box.querySelector('.lt-table'), h1 = t && t.querySelector('.tb-mid h1');
  if (!h1) return;
  if (text == null) { box._html = ''; t.classList.remove('moving'); return; }
  t.classList.add('moving');
  h1.removeAttribute('aria-live');
  h1.textContent = text;
  h1.style.fontSize = fitText(text, h1.parentElement.clientWidth, 30, 14, getComputedStyle(h1).fontFamily) + 'px';
}

// ── Guest: the waiting lobby, laid out like the turn screen ──
const VIEW = { // the same pictures as in turn-tracker.js
  circle: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/>', square: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 4v16M4 12h16"/>' };
function buildGuest() {
  let box = $('lt-guest');
  if (box) return box;
  const code = $('wl-code'), inner = code && code.parentElement, wait = inner && inner.querySelector('[data-i18n="waitingHost"]'), btn = $('wl-view-toggle');
  if (!inner || !btn) return null;
  $('screen-waiting-lobby').classList.add('lt-wait');
  const make = (tag, cls, h) => { const x = document.createElement(tag); x.className = cls; if (h) x.innerHTML = h; return x; };
  const top = make('header', 'lt-top', '<strong>Player Lobby</strong><span>Room </span>');
  top.lastChild.append(code);
  const notes = make('div', 'lt-notes');
  [$('wl-game'), $('pick-banner-wl-game')].forEach(x => { if (x) notes.append(x); }); // tonight's game, Game Night Pick
  box = make('div', 'lt-mid'); box.id = 'lt-guest';
  const up = make('div', 'tb-up lt-up', '<strong id="lt-when"></strong>');
  if (wait) up.append(wait);
  const dock = make('nav', 'lt-dock'); dock.setAttribute('aria-label', 'View'); dock.append(btn);
  inner.prepend(top, notes, box, make('div', 'lt-gap'), up, dock);
  return box;
}
const nth = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
export function drawGuestLobby(players, isSquare, info) {
  const box = buildGuest();
  if (!box) return false;
  const btn = $('wl-view-toggle'), view = isSquare ? 'square' : 'circle', name = isSquare ? 'Square' : 'Circle';
  if (btn._view !== view) {
    btn._view = view;
    btn.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">' + VIEW[view] + '</svg><span>' + name + '</span>';
    btn.setAttribute('aria-label', 'Table view: ' + name + '. Tap for ' + (isSquare ? 'Circle' : 'Square'));
  }
  if (!players.length) return true;
  drawLobbyTable(box, { host: false, square: isSquare, players, first: info.firstId, dir: info.dir });
  const seen = box.querySelector('.tb-seat.self .lt-num'), n = seen ? Number(seen.textContent) : 0, one = players.find(p => p.id === info.firstId);
  $('lt-when').textContent = info.dir === 'none' ? 'You’re in!' : n === 1 ? 'You go first' : n ? 'You go ' + nth(n) : one ? who(one) + ' goes first' : 'You’re in!';
  return true;
}
