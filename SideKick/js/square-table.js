// square-table.js — the Square table (v553): one look for the host lobby, the
// guest's waiting lobby and the in-game Table view.
// Mockup: Design canvas "SideKick – Lobby table concepts", artboards 13–16.
//
// The table stands up the long way, as a thin strip in the middle, so the seat
// cards get the width: each card has the player's face and full name (two lines
// if needed). Same data as the classic Square table (window._tableLayout):
//   • grid row 1 (cells 4–7) runs down the LEFT side, row 0 (cells 0–3) down the
//     RIGHT side, column 1 at the top; the left end seat is at the TOP and the
//     right end seat at the BOTTOM. Turns go clockwise around the strip.
//   • slots: live grid cells in index order, then the end seats (left, right).
// The host's cards are .lv2-seat / .lv2-ghost buttons, so lobby-v2.js's tap,
// drag-and-drop, add/remove seat and Random handlers work on them unchanged.
//
// TO GO BACK TO THE CLASSIC SQUARE TABLE: set USE_SQUARE_V2 to false below (or
// run localStorage.setItem('sk_square_classic','1') on one phone).
import { avatarHTML } from './avatars-profile.js';
import { normalizeTableGrid, resizeTableSlots, tableLayoutEndSeatSides, tableTurnOrder } from './lobby-table.js';
import { passDirection } from './main.js';
import { dirInfo, lobbyFirstId } from './turn-dial.js';

const USE_SQUARE_V2 = true;
export const sqOn = () => { try { if (localStorage.getItem('sk_square_classic') === '1') return false; } catch {} return USE_SQUARE_V2; };

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CROWN = '<svg aria-hidden="true" viewBox="0 0 18 13"><path d="M1 12h16l1-9-5 4-4-6-4 6-5-4z" fill="#f5c451" stroke="#7a5a10" stroke-width="0.8" stroke-linejoin="round"/></svg>';

// Every possible seat, with where it sits and which player (if any) is in it
export function squareSeats(layout, players) {
  const grid = normalizeTableGrid(layout && layout.grid);
  const ends = tableLayoutEndSeatSides(layout);
  const seats = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) seats.push({ kind: 'grid', row: r, col: c, on: !!grid[r * 4 + c], side: r === 1 ? 'L' : 'R', line: c });
  ['left', 'right'].forEach(s => seats.push({ kind: 'end', end: s, on: ends.includes(s), side: s === 'left' ? 'T' : 'B' }));
  const live = seats.filter(s => s.on);
  const slots = resizeTableSlots(layout && layout.slots, live.length);
  const byId = Object.fromEntries((players || []).map(p => [p.id, p]));
  live.forEach((s, k) => { s.slot = k; s.p = slots[k] ? byId[slots[k]] || null : null; });
  return seats;
}
// Turn numbers from the 1st player, round the table (only "1" when turns go either way)
function numbersFor(layout, firstId, dir) {
  const out = {};
  const seq = tableTurnOrder(layout);
  const s = seq.indexOf(firstId);
  if (s < 0) return out;
  if (dir !== 'cw' && dir !== 'ccw') { out[firstId] = 1; return out; }
  const step = dir === 'ccw' ? -1 : 1, n = seq.length;
  for (let k = 0; k < n; k++) out[seq[((s + step * k) % n + n) % n]] = k + 1;
  return out;
}
function seatData(s) { return s.kind === 'grid' ? ' data-cell="' + s.row + ',' + s.col + '"' : ' data-end="' + s.end + '"'; }
function place(s, rowOf) {
  if (s.side === 'T') return 'grid-row:1;grid-column:1 / 4';
  if (s.side === 'B') return 'grid-row:' + rowOf.bottom + ';grid-column:1 / 4';
  return 'grid-row:' + rowOf[s.line] + ';grid-column:' + (s.side === 'L' ? 1 : 3);
}

// o: { host, viewerId, activeId, nextId, numbers, firstId, showOff (show + spots), game }
function tableHTML(layout, players, o) {
  const seats = squareSeats(layout, players);
  const usedLines = o.showOff ? [0, 1, 2, 3] : [0, 1, 2, 3].filter(c => seats.some(s => s.kind === 'grid' && s.line === c && s.on));
  const hasTop = o.showOff || seats.some(s => s.side === 'T' && s.on);
  const hasBottom = o.showOff || seats.some(s => s.side === 'B' && s.on);
  const rowOf = {}; let r = 1;
  if (hasTop) r = 2;
  usedLines.forEach(c => { rowOf[c] = r++; });
  rowOf.bottom = r;
  const rows = r - (hasBottom ? 0 : 1);
  const firstRow = hasTop ? 2 : 1, lineRows = Math.max(usedLines.length, 1);
  const dir = o.dir;
  let h = '';
  // the table strip, with arrows for the turn direction
  const arrows = dir === 'cw' || dir === 'ccw' ? '<span class="sqt-arr t"></span><span class="sqt-arr r"></span><span class="sqt-arr b"></span><span class="sqt-arr l"></span>' : '';
  h += '<div class="sqt-table' + (dir === 'ccw' ? ' ccw' : '') + '" style="grid-row:' + firstRow + ' / span ' + lineRows + ';grid-column:2" aria-hidden="true">' + arrows + '</div>';
  seats.forEach(s => {
    if (s.side === 'T' && !hasTop) return;
    if (s.side === 'B' && !hasBottom) return;
    if ((s.side === 'L' || s.side === 'R') && rowOf[s.line] == null) return;
    const pos = place(s, rowOf);
    const sideCls = ' sqt-' + (s.side === 'T' || s.side === 'B' ? 'E' : s.side);
    if (!s.on) {
      if (o.host && o.showOff) h += '<button type="button" class="sqt-add lv2-ghost' + sideCls + '"' + seatData(s) + ' style="' + pos + '" aria-label="Add a seat here">+</button>';
      return;
    }
    const p = s.p;
    if (!p) {
      if (o.host) h += '<button type="button" class="sqt-card sqt-empty lv2-ghost lv2-empty' + sideCls + '" data-slot="' + s.slot + '"' + seatData(s) + ' style="' + pos + '" aria-label="Empty seat. Drag a player here, or tap to remove it">Empty</button>';
      else h += '<div class="sqt-card sqt-empty' + sideCls + '" style="' + pos + '" aria-hidden="true">Empty</div>';
      return;
    }
    const you = p.id === o.viewerId, first = p.id === o.firstId;
    const num = o.numbers && o.numbers[p.id];
    const act = p.id === o.activeId, nxt = p.id === o.nextId;
    const cls = 'sqt-card' + sideCls + (o.host ? ' lv2-seat' : '') + (you ? ' you' : '') + (first ? ' first' : '') + (act ? ' now' : '') + (nxt ? ' next' : '') + (p.knockedOut ? ' out' : '');
    const name = p.name || 'Player';
    const inner = '<span class="sqt-face lv2-seat-dot" style="background:' + esc(p.color || '#7c5cbf') + '">' + avatarHTML(p.avatar || '👤', 64)
      + (num ? '<span class="sqt-num">' + num + '</span>' : '') + (first ? '<span class="sqt-crown">' + CROWN + '</span>' : '')
      + (p.knockedOut ? '<span class="tdial-x" aria-hidden="true"></span>' : '') + '</span>'
      + '<span class="sqt-txt"><span class="sqt-name">' + esc(name) + '</span>' + (act ? '<span class="sqt-tag">Playing</span>' : nxt ? '<span class="sqt-tag">Next</span>' : '') + '</span>';
    const label = esc((p.name || 'Player') + (num ? ', turn ' + num : '') + (first ? ', goes first' : ''));
    if (o.host) h += '<button type="button" class="' + cls + '" data-p="' + esc(p.id) + '" data-pid="' + esc(p.id) + '" data-slot="' + s.slot + '" style="' + pos + ';--pc:' + esc(p.color || '#7c5cbf') + '" aria-label="' + label + '">' + inner + '</button>';
    else h += '<div class="' + cls + '" data-p="' + esc(p.id) + '" style="' + pos + ';--pc:' + esc(p.color || '#7c5cbf') + '">' + inner + '</div>';
  });
  return '<div class="sqt' + (o.game ? ' sqt-game-grid' : '') + '" style="grid-template-rows:repeat(' + rows + ',minmax(0,1fr))">' + h + '</div>';
}

// v554: a display-only layout for a guest who picks Square while the host's room
// is a Circle: players in turn order around the table, long sides first.
export function autoSquareLayout(players) {
  const n = Math.min((players || []).length, 10);
  const inGrid = Math.min(n, 8);
  const right = Math.ceil(inGrid / 2), left = inGrid - right;
  const grid = [0, 1, 2, 3].map(c => c < right).concat([0, 1, 2, 3].map(c => c < left));
  const endSeatMode = n >= 10 ? 'both' : n === 9 ? 'left' : 'off';
  const layout = { template: 'grid', grid, endSeatMode, slots: [] };
  const keys = [];
  grid.forEach((on, i) => { if (on) keys.push('grid:' + i); });
  tableLayoutEndSeatSides(layout).forEach(s => keys.push('end:' + s));
  // clockwise round the table, starting at the top of the right side
  const perim = ['grid:0', 'grid:1', 'grid:2', 'grid:3', 'end:right', 'grid:7', 'grid:6', 'grid:5', 'grid:4', 'end:left'].filter(k => keys.includes(k));
  const slots = new Array(keys.length).fill(null);
  perim.forEach((k, i) => { if (players[i]) slots[keys.indexOf(k)] = players[i].id; });
  layout.slots = slots;
  return layout;
}

// ── Lobby ──
export function lobbySquareHTML(layout, players, opt) {
  opt = opt || {};
  const dir = opt.dir || passDirection || 'both';
  const first = lobbyFirstId() || opt.firstId || null;
  const fp = first && players.find(p => p.id === first) ? first : null;
  return tableHTML(layout, players, { host: !!opt.host, showOff: !!opt.host, viewerId: opt.viewerId, firstId: fp, numbers: fp ? numbersFor(layout, fp, dir) : null, dir });
}

// ── In game: draws into the Table overlay ('active' or 'wait') ──
export function renderGameSquare(ctx, players, activePlayerId, myIdParam, passDir, layout) {
  const ov = document.getElementById(ctx === 'active' ? 'table-overlay-active' : 'table-overlay-wait');
  const svg = document.getElementById(ctx === 'active' ? 'table-svg-active' : 'table-svg-wait');
  if (!ov || !players || !players.length) return false;
  const active = players.find(p => p.id === activePlayerId);
  if (!active) return false;
  ov.classList.add('sqt-host');
  let box = ov.querySelector(':scope > .sqt-game');
  if (!box) { box = document.createElement('div'); box.className = 'sqt-game'; ov.insertBefore(box, svg || ov.firstChild); }
  const N = players.length, idx = players.indexOf(active);
  let next = null;
  if (passDir === 'cw' || passDir === 'ccw') {
    const step = passDir === 'ccw' ? -1 : 1;
    for (let k = 1; k < N; k++) { const q = players[((idx + step * k) % N + N) % N]; if (!q.knockedOut) { next = q; break; } }
  }
  const mine = active.id === myIdParam;
  const d = dirInfo(passDir || 'both');
  const bar = '<div class="sqt-status' + (mine ? ' mine' : '') + '"><span class="sqt-sface" style="background:' + esc(active.color || '#7c5cbf') + '">' + avatarHTML(active.avatar || '👤', 64) + '</span>'
    + '<span class="sqt-stxt"><span class="sqt-slab">' + (mine ? 'Your turn' : 'Playing') + '</span><span class="sqt-sname">' + esc(active.name || 'Player') + '</span></span>'
    + '<span class="tdial-dir">' + d.icon + '<span>' + (next ? 'Next: ' + esc(next.name || 'Player') : d.label) + '</span></span></div>';
  box.innerHTML = bar + tableHTML(layout || window._tableLayout, players, { viewerId: myIdParam, activeId: active.id, nextId: next ? next.id : null, dir: passDir || 'both', game: true });
  return true;
}
export function clearGameSquare(ctx) {
  const ov = document.getElementById(ctx === 'active' ? 'table-overlay-active' : 'table-overlay-wait');
  if (!ov) return;
  ov.classList.remove('sqt-host');
  const box = ov.querySelector(':scope > .sqt-game');
  if (box) box.remove();
}
