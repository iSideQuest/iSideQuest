// turn-table.js — Circle and Square on the turn screens (v623): players round one table, seen from your own seat.
// Mockup: Design canvas "SideKick: Circle and Square, redesigned", page Round 2. Styles: css/turn-table.css.
// Used by turn-tracker.js, and by lobby-tables.js for the same table in the Player Lobby (v624). The Circle and Square from v566 are still in that file: USE_TABLES = false brings them back.
//
//   Circle  you are at the bottom, the others clockwise. From 7 players the table is an oval, taller than wide: more room for names
//   Square  the real table (window._tableLayout, the lobby's seats), turned so that your side is at the bottom:
//           at an end = a tall table, on a long side = a wide one. Only places turn; faces and names stay upright
//   A gold line runs along the edge from whoever is playing to whoever is next.
//   Names come first: no "…". They wrap, then get smaller (12 px at the least).
import { passDirection } from './main.js';
import { autoSquareLayout, squareSeats } from './square-table.js';
import { tableLayoutWithSeatsFor, tableTurnOrder } from './lobby-table.js';
import { counterPick, counterPicked, counterRing, counterTag } from './counters.js';
import { esc, face, who } from './turn-tracker.js';

const TAU = Math.PI * 2;
export const f1 = n => n.toFixed(1);
const clamp = (lo, v, hi) => Math.max(lo, Math.min(hi, v));

// How wide a text is, in the font of the theme that is on
let pen = null;
export function wide(text, font) {
  if (!pen) pen = document.createElement('canvas').getContext('2d');
  pen.font = '800 20px ' + font;
  return pen.measureText(text).width / 20;
}
// The biggest size at which the longest word fits on a line, and all of it on two
export const longest = (text, font) => Math.max(...String(text).split(/[\s-]+/).map(x => wide(x, font)), 0.1);
export function fitText(text, w, max, min, font) {
  const long = longest(text, font), all = wide(text, font);
  return clamp(min, Math.floor(Math.min(w / long, all > w / max ? 1.8 * w / all : max)), max);
}

// ── Where everyone sits ── { w, h, r, at: { id: { x, y, room, a | on } }, mid }
export function circle(players, me, W, H) {
  const n = players.length, tall = n > 6;
  const w = tall ? Math.min(W, Math.max(H, Math.min(H * 1.27, 460))) : Math.min(W, H, 440), h = tall ? Math.min(H, w * 1.27) : w, // little height: a wide oval
    k = clamp(0.66, Math.min(w, h) / 362, 1.2);
  const inX = (tall ? 58 : 66) * k, inY = (tall ? 62 : 66) * k, rx = w / 2 - inX, ry = h / 2 - inY, start = Math.max(0, players.findIndex(p => p.id === me));
  const gap = TAU * Math.sqrt((rx * rx + ry * ry) / 2) / n; // from one seat to the next, along the ring
  const room = Math.min((tall ? 92 : 104) * k, n % 2 && n > 2 ? 2 * rx * Math.sin(Math.PI / n) - 3 : 999, Math.max(gap * 1.2, 44)), at = {};
  players.forEach((p, i) => { const a = TAU / 4 + ((i - start + n) % n) * TAU / n; at[p.id] = { a, x: w / 2 + rx * Math.cos(a), y: h / 2 + ry * Math.sin(a), room }; });
  return { round: true, w, h, at, k, base: Math.min((n > 7 ? 50 : 60) * k, gap * (n > 8 ? 0.58 : 0.66)), on: Math.min((n > 7 ? 60 : 72) * k, gap * (n > 8 ? 0.74 : 0.86)), mid: (tall ? 146 : 118) * k };
}
// open: the host's lobby. All 10 places, also the ones without a seat; who isn't sitting yet isn't shown (`spots`)
export function square(players, me, W, H, open) {
  let layout = window._tableLayout;
  const seated = layout && layout.template === 'grid' && Array.isArray(layout.grid) && (layout.slots || []).some(id => players.some(p => p.id === id));
  if (!open) layout = seated ? tableLayoutWithSeatsFor(layout, players) : autoSquareLayout(players);
  let seats = squareSeats(layout, players).filter(s => open || s.on);
  if (!open && players.length <= 10 && seats.filter(s => s.p).length < players.length) { layout = autoSquareLayout(players); seats = squareSeats(layout, players).filter(s => s.on); }
  if (!open && seats.filter(s => s.p).length < players.length) return null; // more than 10 players
  // The four sides, each clockwise: right going down, bottom, left going up, top
  const sides = ['R', 'B', 'L', 'T'].map(x => seats.filter(s => s.side === x).sort((a, b) => (x === 'L' ? b.line - a.line : a.line - b.line) || 0));
  const mine = Math.max(0, sides.findIndex(l => l.some(s => s.p && s.p.id === me)));
  const flat = mine % 2 === 0, most = Math.max(sides[0].length, sides[2].length), ends = sides[1].length + sides[3].length, many = open || players.length > 7, spots = [];
  const w = Math.min(W, 460), k = clamp(0.66, w / 362, 1.2), at = {};
  const want = flat ? (ends ? 460 : 372) : most > 3 ? 516 : most > 2 ? 450 : 380, h = Math.min(H, want * k), v = clamp(0.6, h / (want * k), 1) * k;
  const rows = flat ? 1 : most, step = rows > 1 ? (h - (h < want * k - 1 ? 144 : 208) * v) / (rows - 1) : 999;
  let base = Math.min((many ? 50 : 60) * k, h * (!flat ? 0.158 : ends ? 0.14 : 0.2), step - 32), on = base * 1.2;
  base = Math.max(base, 26); on = Math.max(on, 30);
  const block = on / 2 + 26 * v; // from the middle of a seat to the edge of the table
  sides.forEach((list, i) => {
    const side = ['R', 'B', 'L', 'T'][(i - mine + 5) % 4], c = list.length;
    list.forEach((s, j) => {
      if (!s.p && !open) return;
      const f = c > 1 ? j / (c - 1) : 0.5;
      let x, y, room;
      if (flat && (side === 'B' || side === 'T')) {
        const span = (c > 3 ? 256 : c > 2 ? 232 : 170) * w / 362;
        room = (c > 3 ? 83 : 110) * w / 362; x = c > 1 ? w / 2 + (side === 'B' ? 1 : -1) * span * (0.5 - f) : w / 2; y = side === 'B' ? h - Math.max(block + 10, 74 * v) : Math.max(block + 6, 70 * v);
      } else if (flat) { x = side === 'L' ? 55 * k : w - 55 * k; y = h / 2; room = 94 * k; } else if (side === 'R' || side === 'L') {
        const top = (h < want * k - 1 ? 72 : 104) * v, len = h - 2 * top; room = 106 * k; x = side === 'L' ? 60 * k : w - 60 * k;
        y = c > 1 ? (side === 'R' ? top + f * len : h - top - f * len) : h / 2;
      } else { x = w / 2; const e = Math.max(56 * v, on / 2 + 20); y = side === 'B' ? h - e : e; room = 130 * k; }
      if (s.p) at[s.p.id] = { on: side, x, y, room, s }; else spots.push({ x, y, s });
    });
  });
  const ring = tableTurnOrder(layout).filter(id => players.some(p => p.id === id)), first = players.length ? ring.indexOf(players[0].id) : -1;
  return { w, h, r: (flat ? 40 : 52) * k, at, spots, ring, k, base, on, mid: flat ? (ends ? w - 206 * k : w - 60 * k) : w - 234 * k, order: !open && players.every((p, i) => ring[(first + i) % ring.length] === p.id) };
}

// ── The gold line, dir 1 = clockwise ──
export function line(L, from, to, dir) {
  const A = L.at[from], B = L.at[to], w = L.w, h = L.h;
  const end = (x, y, deg) => '<path class="tb-head" transform="translate(' + f1(x) + ' ' + f1(y) + ') rotate(' + f1(deg) + ')" d="M-7-9L7 0L-7 9Z"/>';
  if (L.round) {
    const rx = w / 2 - 3, ry = h / 2 - 3, P = a => [w / 2 + rx * Math.cos(a), h / 2 + ry * Math.sin(a)], a = P(A.a), b = P(B.a);
    const turn = ((B.a - A.a) * dir % TAU + TAU) % TAU;
    return '<path class="tb-line" d="M' + a.map(f1).join(' ') + 'A' + f1(rx) + ' ' + f1(ry) + ' 0 ' + (turn > Math.PI + 0.01 ? 1 : 0) + ' ' + (dir > 0 ? 1 : 0) + ' ' + b.map(f1).join(' ') + '"/>'
      + end(b[0], b[1], Math.atan2(ry * Math.cos(B.a) * dir, -rx * Math.sin(B.a) * dir) * 360 / TAU);
  }
  // Square: a place on the edge is how far it is from the middle of the top, clockwise
  const r = L.r, q = r * TAU / 4, half = w / 2 - 3 - r, col = h - 6 - 2 * r, len = 4 * half + 2 * col + 4 * q, R = w - 3, D = h - 3, arc = 'A' + f1(r) + ' ' + f1(r) + ' 0 0 1 ';
  const d = 'M' + f1(w / 2) + ' 3H' + f1(R - r) + arc + f1(R) + ' ' + f1(3 + r) + 'V' + f1(D - r) + arc + f1(R - r) + ' ' + f1(D) + 'H' + f1(3 + r) + arc + '3 ' + f1(D - r) + 'V' + f1(3 + r) + arc + f1(3 + r) + ' 3H' + f1(w / 2);
  const spot = s => {
    const x = clamp(3 + r, s.x, R - r), y = clamp(3 + r, s.y, D - r);
    return s.on === 'R' ? { d: half + q + y - 3 - r, x: R, y, deg: 90 } : s.on === 'B' ? { d: half + q + col + q + R - r - x, x, y: D, deg: 180 }
      : s.on === 'L' ? { d: 3 * half + 3 * q + col + D - r - y, x: 3, y, deg: 270 } : { d: (x - w / 2 + len) % len, x, y: 3, deg: 0 };
  };
  const a = spot(A), b = spot(B), s = dir > 0 ? a.d : b.d, run = ((dir > 0 ? b.d - a.d : a.d - b.d) + len) % len, over = s + run - len;
  const part = (from2, l) => '<path class="tb-line" d="' + d + '" stroke-dasharray="' + f1(l) + ' ' + f1(len) + '" stroke-dashoffset="' + f1(-from2) + '"/>';
  return part(s, over > 0 ? run - over : run) + (over > 0 ? part(0, over) : '') + end(b.x, b.y, b.deg + (dir > 0 ? 0 : 180));
}

// The table itself
export function board(L, gold) {
  const rx = L.round ? L.w / 2 : L.r + 2, ry = L.round ? L.h / 2 : L.r + 2;
  const box = (x, cls, a, b) => '<rect class="' + cls + '" x="' + x + '" y="' + x + '" width="' + f1(L.w - 2 * x) + '" height="' + f1(L.h - 2 * x) + '" rx="' + f1(a - x) + '" ry="' + f1(b - x) + '"/>';
  return '<svg role="img" aria-label="Players around the table" width="' + f1(L.w) + '" height="' + f1(L.h) + '">' + box(1, 'tb-top', rx, ry) + box(3, 'tb-edge', L.round ? rx : L.r + 3, L.round ? ry : L.r + 3) + gold + '</svg>';
}

// The words in the middle: clear of what the seats cover (taken). time: the size of the small line under them, under: how many of those lines
export function middle(L, taken, title, font, time, under, max = 34) {
  // The middle: between the seats beside it, and between the names above and below it
  const c = L.h / 2, side = taken.filter(t => t.x > 20 && Math.abs(t.y - c) < t.tall + 30 * L.k);
  const mid = clamp(64, 2 * Math.min(...side.map(t => t.x - t.half), 999) - 10, Math.max(L.mid, 84));
  const over = taken.filter(t => !side.includes(t) && t.x - t.half < mid / 2);
  const top = Math.max(6, ...over.filter(t => t.y < c).map(t => t.y + t.tall)), end = Math.min(L.h - 6, ...over.filter(t => t.y > c).map(t => t.y - t.tall));
  const lines = z => (wide(title.replace(/&[^;]+;/g, 'x'), font) * z > mid ? 2 : 1), tallAt = z => lines(z) * z * 1.06 + time * under + 6;
  let size = fitText(title, mid, Math.round(max * L.k), 14, font);
  while (size > 14 && tallAt(size) > end - top - 6) size--;
  const y = clamp(top + tallAt(size) / 2 + 3, c, Math.max(end - tallAt(size) / 2 - 3, top + tallAt(size) / 2 + 3));
  return { mid, y, size, time };
}

// s: what turn-tracker.js knows about this turn. next, left, right: players or null. title: "Your turn".
// Without turns (s.free) nobody's seat is lit; s.tap(p): that player can be tapped, sub: the line under the title
export function tableHTML(s, W, H, font, next, left, right, title, countdown, sub) {
  W = Math.max(W, 200); H = Math.max(H, 150);
  const L = (s.mode === 'table' && square(s.players, s.me, W, H)) || circle(s.players, s.me, W, H), act = s.free ? null : s.active.id, dir = passDirection;
  const inOrder = L.round || L.order;
  let gold = '';
  if (inOrder && next) gold = line(L, act, next.id, dir === 'cw' ? 1 : -1);
  else if (inOrder && s.mine && dir !== 'cw' && dir !== 'ccw' && left && left.id !== act) gold = line(L, act, left.id, 1) + (right.id !== left.id ? line(L, act, right.id, -1) : '');
  let h = board(L, gold);
  const taken = []; // what each seat covers, so that the words in the middle stay clear of it
  const thin = s.cn ? 0.84 : 1; // counters: a ring round the face, and a player can be tapped
  s.players.forEach(p => {
    const q = L.at[p.id], tap = !s.cn && s.tap && s.tap(p), T = s.cn || tap ? 'button' : 'span', on = p.id === act, self = p.id === s.me, tag = on || self;
    const px = fitText(who(p), q.room - (tag ? 5 : 0), Math.round((s.players.length > 7 ? 15 : 17) * Math.min(1.12, Math.max(L.k, 0.9))), 12, font);
    const size = on ? L.on : L.base, lines = wide(who(p), font) * px > q.room - (tag ? 5 : 0) ? 2 : 1, tallness = size + (on ? 7 : 4) + lines * px * 1.18, off = Math.abs(q.x - L.w / 2);
    taken.push({ x: Math.abs(q.x - L.w / 2), y: q.y, half: Math.max(size, Math.min(q.room, wide(who(p), font) * px + (tag ? 12 : 0))) / 2, tall: tallness / 2 });
    h += '<' + T + (s.cn ? ' type="button"' + counterPick(p) : tap ? ' type="button" data-tt="ft-who" data-p="' + esc(p.id) + '" aria-label="Choose ' + esc(who(p)) + '"' : '') + ' class="tb-seat' + (on ? ' on' : '') + (self ? ' self' : '') + (p.knockedOut ? ' out' : '') + (!inOrder && next && next.id === p.id ? ' next' : '') + (s.cn && counterPicked(p) || (s.picked === p.id ? ' cn-sel' : ''))
      + '" data-seat="' + esc(p.id) + '" style="left:' + f1(q.x) + 'px;top:' + f1(q.y) + 'px;width:' + f1(Math.max(q.room + (tag ? 7 : 0), Math.min(q.room * 1.35, longest(who(p), font) * px + (tag ? 14 : 2)))) + 'px;--ts:' + f1(size * thin) + 'px">'
      + (s.cn ? '<span class="cn-tok">' + face(p) + counterRing(p) + counterTag(p) + '</span>' : face(p))
      + '<b style="font-size:' + px + 'px">' + esc(who(p)) + '</b></' + T + '>';
  });
  let m = middle(L, taken, title, font, clamp(14, 20 * L.k, 22), countdown ? 2.3 : 1.2);
  if (s.free) { // small words: the players come first. The line under them only where there is room for it
    let at = sub ? 1 : 0, x = 0;
    String(sub || '').split(' ').forEach(t => { const w = wide(t + ' ', font) * 15; if (x + w > m.mid + 4 && x) { at++; x = 0; } x += w; });
    const two = middle(L, taken, title, font, 15, at * 1.25, 27);
    if (sub && (at > 2 || two.size < 18)) sub = '';
    m = sub ? two : middle(L, taken, title, font, 15, 0, 27);
  }
  const { mid, y, size, time } = m;
  h += '<div class="tb-mid" style="width:' + f1(mid) + 'px;top:' + f1(y) + 'px"><h1 aria-live="polite" style="font-size:' + size + 'px">' + title + '</h1><p style="font-size:' + f1(time) + 'px">' + (s.free ? '<span class="ft-sub">' + esc(sub || '') + '</span>' : '<span data-t="turn"></span><span data-t="left"></span>') + '</p></div>';
  return '<div class="tb-table" style="width:' + f1(L.w) + 'px;height:' + f1(L.h) + 'px">' + h + '</div>';
}
