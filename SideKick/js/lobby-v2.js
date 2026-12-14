// lobby-v2.js — the tidy host lobby (Dec 2026, "Option B2").
//
// It re-arranges the existing lobby markup instead of replacing it, so all of
// the classic lobby code keeps working underneath:
//   • header: the title, centred
//   • the invite bar: Room code (opens the big QR), Invite Friends, Create Player.
//     This is the ONLY place those two buttons appear in the new lobby (the
//     Wheel's middle, the Square table and the QR card don't show them).
//   • a row with the players' faces, the count and the table button
//     (the table button opens "Choose your table": Circle or Square, and a
//     look for each: Classic = your Wheel / Table, or Seats = simple dots)
//   • the seats in the middle (the classic Wheel / Table, or the Seats look)
//   • a slim "Ready to start" card (v543, "Option A"): one row of three step
//     chips (Players · Game · 1st player), under it the buttons of ONE step
//     (the open chip), and the Start button. Tapping a chip opens / closes it.
//
// TO GO BACK TO THE CLASSIC LOBBY: set USE_NEW_LOBBY to false below (or run
// localStorage.setItem('sk_lobby_classic','1') on one phone to try it there).
// Nothing else needs to change: the classic markup and code are untouched.
import { ref, set, update, get } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { avatarHTML } from './avatars-profile.js';
import { duelWinnerId } from './duel.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { normalizeTableGrid, resizeTableSlots, swapTableSeats, tableLayoutEndSeatSides } from './lobby-table.js';
import { db, firstPlayerOption, isHost, localPlayers, myId, roomCode, roomTapFirstId, tapArmed, tapFirstId } from './main.js';

const USE_NEW_LOBBY = true;
export const lobbyV2On = () => { try { if (localStorage.getItem('sk_lobby_classic') === '1') return false; } catch {} return USE_NEW_LOBBY; };

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const X_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const QR_ICON = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM18 18h3v3h-3z"/></svg>';
const SHAPE_ICON = { circle: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><circle cx="12" cy="12" r="8"/></svg>', square: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>' };
const CHEVRON = '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>';

let built = false;
let room = null;           // latest room snapshot (from listenLobby)
let drag = null;           // Seats look: the seat being dragged
let justDragged = false;   // swallow the click that follows a drag
let openStep;              // Ready card: undefined = automatic, else the chip the host tapped: 'players' | 'game' | 'first'

const lookKey = shape => 'sk_lobby_look_' + shape;
function lookFor(shape) { try { return localStorage.getItem(lookKey(shape)) === 'seats' ? 'seats' : 'classic'; } catch { return 'classic'; } }
function shapeNow() { return (room && room.tableMode === 'square') ? 'square' : 'circle'; }
function players() { return (localPlayers && localPlayers.length) ? localPlayers : buildOrderedPlayers((room && room.players) || {}); }

// ── Build once: move the classic pieces into the new layout ──
function build() {
  if (built || !lobbyV2On()) return;
  const screen = document.getElementById('screen-lobby');
  const scaler = document.getElementById('scaler-lobby');
  if (!screen || !scaler) return;
  const top = scaler.children[0], middle = scaler.children[1], bottom = scaler.children[2];
  if (!top || !middle || !bottom) return;
  built = true;
  document.body.classList.add('lobby-v2');

  // Header row + faces/table row
  const head = document.createElement('div');
  head.className = 'lv2-head';
  head.innerHTML = '<h1 class="lv2-title">Player <span class="lv2-title-acc">Lobby</span></h1>';
  const bar = document.createElement('div');
  bar.className = 'lv2-invite'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Get people in');
  bar.innerHTML = '<button type="button" class="lv2-inv lv2-inv-code" id="lv2-code" aria-label="Room code. Show the QR code"><span class="lv2-inv-big">' + QR_ICON + '<span id="lv2-code-text">----</span></span><span class="lv2-inv-sub">Room code · QR</span></button>'
    + '<button type="button" class="lv2-inv" onclick="openInviteFriendsOverlay()"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5"/><path d="M18 8v6M15 11h6"/></svg><span>Invite Friends</span></button>'
    + '<button type="button" class="lv2-inv" onclick="openStandinOverlay()"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M12 9v6M9 12h6"/></svg><span>Create Player</span></button>';
  const row = document.createElement('div');
  row.className = 'lv2-row';
  row.innerHTML = '<div class="lv2-faces" id="lv2-faces"></div><button type="button" class="lv2-table-btn" id="lv2-table-btn"></button>';
  top.insertBefore(row, top.firstChild);
  top.insertBefore(bar, top.firstChild);
  top.insertBefore(head, top.firstChild);

  // QR sheet: the classic QR + code + Invite / Create card moves in here
  const qrCard = document.getElementById('qr-code-lobby') && document.getElementById('qr-code-lobby').closest('.card');
  const qrSheet = sheetEl('lv2-qr-sheet', 'Room code', '<p class="lv2-hint">Friends scan this, or type the code on the Join screen.</p><div id="lv2-qr-slot"></div><button type="button" class="lv2-primary" data-lv2="close">Done</button>');
  if (qrCard) qrSheet.querySelector('#lv2-qr-slot').appendChild(qrCard);

  // Seats look (drawn by us) lives next to the classic wheel / table
  const wrap = document.getElementById('lobby-wheel-wrap');
  if (wrap) {
    const seats = document.createElement('div');
    seats.id = 'lv2-seats'; seats.className = 'lv2-seats'; seats.style.display = 'none';
    wrap.parentElement.insertBefore(seats, wrap.nextSibling);
  }

  // Ready-to-start checklist (the classic 1st-player buttons and Start button move in)
  const card = document.createElement('section');
  card.className = 'lv2-card'; card.id = 'lv2-card'; card.setAttribute('aria-label', 'Ready to start');
  card.innerHTML = '<div class="lv2-chips" role="group" aria-label="Ready to start">'
    + '<button type="button" class="lv2-chip" id="lv2-chip-players" data-lv2-step="players" aria-controls="lv2-opts-players"></button>'
    + '<button type="button" class="lv2-chip" id="lv2-chip-game" data-lv2-step="game" aria-controls="lv2-opts-game"></button>'
    + '<button type="button" class="lv2-chip" id="lv2-chip-first" data-lv2-step="first" aria-controls="lv2-opts-first"></button></div>'
    + '<div class="lv2-btns" id="lv2-opts-players" hidden><button type="button" class="lv2-btn" onclick="openInviteFriendsOverlay()">Invite</button><button type="button" class="lv2-btn" onclick="openStandinOverlay()">Create</button><button type="button" class="lv2-btn" data-lv2-act="qr">QR code</button></div>'
    + '<div class="lv2-btns" id="lv2-opts-game" hidden></div>'
    + '<div class="lv2-btns" id="lv2-opts-first" hidden></div>';
  const firstBtns = card.querySelector('#lv2-opts-first');
  ['spot1', 'random', 'duel'].forEach(o => { const b = document.getElementById('first-opt-' + o); if (b) firstBtns.appendChild(b); });
  const start = document.getElementById('start-btn');
  if (start) {
    card.appendChild(start);
    // The classic code enables/disables Start; keep its label in step
    try { new MutationObserver(() => drawChecklist(players())).observe(start, { attributes: true, attributeFilter: ['disabled'] }); } catch {}
  }
  const warn = document.getElementById('table-capacity-warning');
  if (warn) card.insertBefore(warn, start || null);
  const oldCard = document.getElementById('first-opt-card');
  bottom.insertBefore(card, oldCard || bottom.firstChild);

  // Table sheet
  sheetEl('lv2-table-sheet', 'Choose your table', '<p class="lv2-hint">Pick a shape and how it looks. Seats work the same either way.</p><div id="lv2-table-opts"></div><button type="button" class="lv2-primary" data-lv2="close">Done</button>');

  // Clicks
  document.getElementById('lv2-code').addEventListener('click', () => openSheet('lv2-qr-sheet'));
  document.getElementById('lv2-table-btn').addEventListener('click', () => { drawTableOpts(); openSheet('lv2-table-sheet'); });
  card.addEventListener('click', onCardClick, true);
  document.getElementById('lv2-table-sheet').addEventListener('click', onTableSheetClick);
  const seatsEl = document.getElementById('lv2-seats');
  if (seatsEl) {
    seatsEl.addEventListener('click', onSeatClick);
    seatsEl.addEventListener('pointerdown', onSeatDown);
    document.addEventListener('pointermove', onSeatMove, { passive: false });
    document.addEventListener('pointerup', onSeatUp);
    document.addEventListener('pointercancel', onSeatUp);
  }
}

function sheetEl(id, title, inner) {
  const el = document.createElement('div');
  el.id = id; el.className = 'lv2-layer';
  el.innerHTML = '<div class="lv2-scrim" data-lv2="close"></div><div class="lv2-sheet sk-has-x" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><button type="button" class="sk-x" data-lv2="close" aria-label="Close">' + X_ICON + '</button><h2 class="lv2-sheet-title">' + esc(title) + '</h2>' + inner + '</div>';
  el.addEventListener('click', e => { const t = e.target.closest('[data-lv2="close"]'); if (t) closeSheet(id); });
  document.body.appendChild(el);
  return el;
}
function openSheet(id) { const el = document.getElementById(id); if (el) el.classList.add('show'); }
function closeSheet(id) { const el = document.getElementById(id); if (el) el.classList.remove('show'); }
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  ['lv2-table-sheet', 'lv2-qr-sheet'].forEach(id => { const el = document.getElementById(id); if (el && el.classList.contains('show')) { el.classList.remove('show'); e.stopPropagation(); } });
}, true);

// ── Table sheet ───────────────────────────────
function drawTableOpts() {
  const box = document.getElementById('lv2-table-opts');
  if (!box) return;
  const cur = shapeNow();
  const opt = (shape, look, name, desc) => {
    const on = cur === shape && lookFor(shape) === look;
    return '<button type="button" class="lv2-opt' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-shape="' + shape + '" data-look="' + look + '"><span class="lv2-prev lv2-prev-' + shape + '-' + look + '" aria-hidden="true"></span><strong>' + name + '</strong><span>' + desc + '</span></button>';
  };
  // v540: Square first (it is the default now)
  box.innerHTML = '<span class="lv2-sub">Square</span><div class="lv2-opts" role="radiogroup" aria-label="Square">' + opt('square', 'classic', 'Table', 'Classic · seats on each side') + opt('square', 'seats', 'Seats', 'Simple seats round the table') + '</div>'
    + '<span class="lv2-sub">Circle</span><div class="lv2-opts" role="radiogroup" aria-label="Circle">' + opt('circle', 'classic', 'Wheel', 'Classic · colors fill each seat') + opt('circle', 'seats', 'Seats', 'Simple seats round the table') + '</div>';
}
function onTableSheetClick(e) {
  const b = e.target.closest('.lv2-opt');
  if (!b) return;
  const shape = b.dataset.shape, look = b.dataset.look;
  try { localStorage.setItem(lookKey(shape), look); } catch {}
  if (shape !== shapeNow() && window.selectLobbyTableType) window.selectLobbyTableType(shape);
  if (room) room.tableMode = shape;
  drawTableOpts();
  afterRender();
}

// ── Called after every classic lobby render (lobby-render.js) and room update ──
export function renderLobbyV2(r) {
  if (!lobbyV2On()) return;
  build();
  if (r) room = r;
  afterRender();
}
function afterRender() {
  if (!built || !isHost) return;
  const ps = players();
  // code
  const code = document.getElementById('lv2-code-text'); if (code && roomCode) code.textContent = roomCode;
  // faces
  const faces = document.getElementById('lv2-faces');
  if (faces) faces.innerHTML = ps.slice(0, 4).map((p, i) => '<span class="lv2-face" style="background:' + esc(p.color || '#7c5cbf') + ';' + (i ? '' : 'margin-left:0') + '" aria-hidden="true">' + avatarHTML(p.avatar || '👤', 20) + '</span>').join('')
    + (ps.length > 4 ? '<span class="lv2-face lv2-more" aria-hidden="true">+' + (ps.length - 4) + '</span>' : '')
    + '<span class="lv2-count">' + ps.length + ' here</span>';
  // table button
  const shape = shapeNow(), look = lookFor(shape);
  const tb = document.getElementById('lv2-table-btn');
  if (tb) { tb.innerHTML = SHAPE_ICON[shape] + '<span>' + (shape === 'square' ? 'Square' : 'Circle') + ' · ' + (look === 'seats' ? 'Seats' : (shape === 'square' ? 'Table' : 'Wheel')) + '</span>' + CHEVRON; tb.setAttribute('aria-label', 'Table: ' + shape + ', ' + (look === 'seats' ? 'Seats' : 'classic') + ' look. Tap to change'); }
  // seats: classic or ours
  const wheelSvg = document.getElementById('lobby-wheel-svg'), tableSvg = document.getElementById('lobby-table-svg');
  const center = document.getElementById('lobby-wheel-center'), kicks = document.getElementById('lobby-wheel-kicks');
  const wrap = document.getElementById('lobby-wheel-wrap'), seats = document.getElementById('lv2-seats');
  const tray = document.getElementById('lobby-table-unseated');
  if (look === 'seats') {
    if (wrap) wrap.style.display = 'none';
    if (tray) tray.style.display = 'none';
    if (seats) { seats.style.display = ''; seats.innerHTML = shape === 'square' ? squareSeatsHTML(ps) : circleSeatsHTML(ps); sizeArea(seats); }
  } else {
    if (wrap) wrap.style.display = '';
    if (seats) { seats.style.display = 'none'; seats.innerHTML = ''; }
  }
  void wheelSvg; void center; void kicks;
  drawChecklist(ps);
}

// ── Seats look ────────────────────────────────
// Keep the drawing's shape: as big as the space allows, never stretched
function sizeArea(seats) {
  const area = seats.querySelector('.lv2-area');
  if (!area) return;
  const box = seats.getBoundingClientRect();
  const ratio = area.classList.contains('lv2-area-square') && !area.querySelector('.lv2-ring') ? 300 / 364 : 1;
  const w = Math.max(160, Math.min(box.width, box.height * ratio, 420));
  area.style.width = w + 'px';
  area.style.height = (w / ratio) + 'px';
  area.classList.toggle('lv2-small', w < 280);
}
window.addEventListener('resize', () => { const s = document.getElementById('lv2-seats'); if (s && s.style.display !== 'none') sizeArea(s); });
function firstId() { return tapFirstId || roomTapFirstId || (!tapFirstId && duelWinnerId) || null; }
function seatHTML(p, x, y, extra) {
  if (!p) return '';
  const first = p.id === firstId();
  return '<button type="button" class="lv2-seat' + (first ? ' first' : '') + '" data-pid="' + esc(p.id) + '"' + (extra && extra.slot != null ? ' data-slot="' + extra.slot + '"' : '') + ' style="left:' + x + '%;top:' + y + '%" aria-label="' + esc((p.name || 'Player') + (first ? ', goes first' : '')) + '">'
    + '<span class="lv2-seat-dot" style="background:' + esc(p.color || '#7c5cbf') + '">' + avatarHTML(p.avatar || '👤', 28) + (first ? '<span class="lv2-crown" aria-hidden="true">👑</span>' : '') + '</span>'
    + '<span class="lv2-seat-name">' + esc(p.name || 'Player') + '</span></button>';
}
function circleSeatsHTML(ps) {
  const selfIdx = ps.findIndex(p => p.id === myId);
  const ordered = selfIdx >= 0 ? ps.slice(selfIdx).concat(ps.slice(0, selfIdx)) : ps;
  const n = Math.max(ordered.length, 1);
  let h = '<div class="lv2-area lv2-area-circle"><div class="lv2-ring" aria-hidden="true"><span>' + hintText() + '</span></div>';
  ordered.forEach((p, i) => {
    const a = (90 + i * 360 / n) * Math.PI / 180; // viewer at the bottom, then clockwise
    h += seatHTML(p, 50 + 38 * Math.cos(a), 50 + 38 * Math.sin(a));
  });
  return h + '</div>';
}
function squareSeatsHTML(ps) {
  const layout = window._tableLayout;
  if (!layout || layout.template !== 'grid') return circleSeatsHTML(ps);
  const grid = normalizeTableGrid(layout.grid);
  const ends = tableLayoutEndSeatSides(layout);
  const seats = [];
  // Same positions as the classic Square table: two long sides of 4 (standing up), one seat at each end
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) seats.push({ on: grid[r * 4 + c], x: r === 0 ? 20 : 80, y: 22 + c * 19, row: r, col: c, kind: 'grid' });
  ['left', 'right'].forEach(side => seats.push({ on: ends.includes(side), x: 50, y: side === 'left' ? 4 : 96, side, kind: 'end' }));
  const live = seats.filter(s => s.on);
  const slots = resizeTableSlots(layout.slots, live.length);
  const byId = Object.fromEntries(ps.map(p => [p.id, p]));
  let h = '<div class="lv2-area lv2-area-square"><div class="lv2-tablebox" aria-hidden="true"><span>' + hintText() + '</span></div>';
  let k = 0;
  seats.forEach(s => {
    if (s.on) {
      const slot = k++;
      const pid = slots[slot];
      const p = pid && byId[pid];
      if (p) h += seatHTML(p, s.x, s.y, { slot });
      else h += '<button type="button" class="lv2-ghost lv2-empty" style="left:' + s.x + '%;top:' + s.y + '%" data-slot="' + slot + '" data-' + (s.kind === 'grid' ? 'cell="' + s.row + ',' + s.col + '"' : 'end="' + s.side + '"') + ' aria-label="Empty seat. Drag a player here, or tap to remove it">Empty</button>';
    } else {
      h += '<button type="button" class="lv2-ghost" style="left:' + s.x + '%;top:' + s.y + '%" data-' + (s.kind === 'grid' ? 'cell="' + s.row + ',' + s.col + '"' : 'end="' + s.side + '"') + ' aria-label="Add a seat here">+</button>';
    }
  });
  return h + '</div>';
}
function hintText() {
  if (tapArmed && firstPlayerOption === 'spot1') return 'Tap who goes 1st';
  return 'Drag a seat onto<br>another to swap';
}
async function onSeatClick(e) {
  if (justDragged) { justDragged = false; return; }
  const ghost = e.target.closest('.lv2-ghost');
  if (ghost && isHost) {
    if (ghost.dataset.cell) { const [r, c] = ghost.dataset.cell.split(',').map(Number); window.toggleGridCell && window.toggleGridCell(r, c); }
    else if (ghost.dataset.end === 'left') window.toggleLeftEndSeat && window.toggleLeftEndSeat();
    else if (ghost.dataset.end === 'right') window.toggleRightEndSeat && window.toggleRightEndSeat();
    afterRender();
    return;
  }
  const seat = e.target.closest('.lv2-seat');
  if (seat && tapArmed && firstPlayerOption === 'spot1') { window.lobbyTableTapSeat && window.lobbyTableTapSeat(seat.dataset.pid); afterRender(); }
}

// ── Drag and drop (Seats look) ────────────────
function onSeatDown(e) {
  const seat = e.target.closest('.lv2-seat');
  if (!seat || !isHost || (tapArmed && firstPlayerOption === 'spot1')) return;
  if (e.button != null && e.button !== 0) return;
  drag = { pid: seat.dataset.pid, slot: seat.dataset.slot != null ? Number(seat.dataset.slot) : null, el: seat, x: e.clientX, y: e.clientY, pointerId: e.pointerId, moved: false, ghost: null };
}
function onSeatMove(e) {
  if (!drag || (drag.pointerId != null && e.pointerId !== drag.pointerId)) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
  e.preventDefault();
  if (!drag.moved) {
    drag.moved = true;
    const r = drag.el.getBoundingClientRect();
    const g = drag.el.cloneNode(true);
    g.classList.add('lv2-drag-ghost');
    g.style.cssText = 'position:fixed;left:' + (r.left + r.width / 2) + 'px;top:' + (r.top + r.height / 2) + 'px;transform:translate(-50%,-50%) scale(1.12);z-index:9999;pointer-events:none;';
    document.body.appendChild(g);
    drag.ghost = g; drag.ox = r.left + r.width / 2 - e.clientX; drag.oy = r.top + r.height / 2 - e.clientY;
    drag.el.classList.add('lv2-dragging');
  }
  drag.ghost.style.left = (e.clientX + drag.ox) + 'px';
  drag.ghost.style.top = (e.clientY + drag.oy) + 'px';
  document.querySelectorAll('.lv2-drop').forEach(el => el.classList.remove('lv2-drop'));
  const t = dropTarget(e, drag);
  if (t) t.classList.add('lv2-drop');
}
function dropTarget(e, d) {
  // The seat (or empty seat) whose circle is nearest the finger, within reach
  let best = null, bestDist = 52;
  document.querySelectorAll('#lv2-seats .lv2-seat, #lv2-seats .lv2-empty').forEach(el => {
    if (el === d.el) return;
    const dot = el.querySelector('.lv2-seat-dot') || el;
    const r = dot.getBoundingClientRect();
    const dist = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
    if (dist < bestDist) { bestDist = dist; best = el; }
  });
  return best;
}
async function onSeatUp(e) {
  if (!drag || (drag.pointerId != null && e.pointerId !== drag.pointerId)) return;
  const d = drag; drag = null;
  if (d.ghost) d.ghost.remove();
  d.el.classList.remove('lv2-dragging');
  document.querySelectorAll('.lv2-drop').forEach(el => el.classList.remove('lv2-drop'));
  if (!d.moved || e.type === 'pointercancel') return;
  justDragged = true; setTimeout(() => { justDragged = false; }, 400);
  const t = dropTarget(e, d);
  if (!t) return;
  if (t.classList.contains('lv2-seat')) {
    if (!swapTableSeats(d.pid, t.dataset.pid)) await swapOrder(d.pid, t.dataset.pid);
  } else if (t.classList.contains('lv2-empty') && d.slot != null) {
    // Square table: move into an empty seat
    const layout = window._tableLayout;
    const to = Number(t.dataset.slot);
    if (layout && Array.isArray(layout.slots) && Number.isInteger(to)) {
      layout.slots[d.slot] = null;
      layout.slots[to] = d.pid;
      window._tableLayout = layout;
      if (window.persistTableLayout) window.persistTableLayout(layout);
    }
  }
  try { if (window.haptic) window.haptic(10); } catch {}
  afterRender();
}
async function swapOrder(a, b) {
  if (!db || !roomCode) return;
  try {
    const snap = await get(ref(db, 'rooms/' + roomCode + '/players'));
    const ps = buildOrderedPlayers(snap.val() || {});
    const ia = ps.findIndex(p => p.id === a), ib = ps.findIndex(p => p.id === b);
    if (ia < 0 || ib < 0) return;
    const u = {};
    u['rooms/' + roomCode + '/players/' + a + '/order'] = ib;
    u['rooms/' + roomCode + '/players/' + b + '/order'] = ia;
    await update(ref(db), u);
  } catch (err) { console.error('[SK] lobby swap', err); }
}

// ── Ready-to-start card: step chips ──────────
function mark(state, n) { return '<span class="lv2-mark ' + state + '" aria-hidden="true">' + (state === 'ok' ? '✓' : state === 'skip' ? '–' : n) + '</span>'; }
function firstDone() {
  if (firstPlayerOption === 'random') return 'Random';
  if (firstPlayerOption === 'spot1' && tapFirstId) { const p = players().find(x => x.id === tapFirstId); return p ? p.name : 'Tapped'; }
  if (firstPlayerOption === 'duel' && duelWinnerId) { const p = players().find(x => x.id === duelWinnerId); return p ? p.name : 'Duel winner'; }
  return null;
}
function chip(id, state, label, open, aria) {
  const el = document.getElementById('lv2-chip-' + id);
  if (!el) return;
  el.className = 'lv2-chip ' + state + (open ? ' on' : '');
  el.innerHTML = mark(state, id === 'players' ? 1 : id === 'game' ? 2 : 3) + '<span class="lv2-chip-t">' + esc(label) + '</span>';
  el.setAttribute('aria-expanded', String(open));
  el.setAttribute('aria-label', aria + (open ? '' : '. Tap to change'));
  const opts = document.getElementById('lv2-opts-' + id);
  if (opts) opts.hidden = !open;
}
function drawChecklist(ps) {
  const warn = document.getElementById('table-capacity-warning');
  const short = !!(warn && warn.style.display !== 'none' && warn.textContent);
  const playersOk = ps.length >= 2 && !short;
  const game = room && room.boardGame && room.boardGame.name;
  const skipped = room && room.gameSkipped;
  const picking = room && room.pick;
  const done = firstDone();
  const tapWait = firstPlayerOption === 'spot1' && !tapFirstId;
  const duelWait = firstPlayerOption === 'duel' && !duelWinnerId;
  // Which step's buttons show: the host's choice, else the next required step
  let open = openStep;
  if (open === undefined) open = !playersOk ? 'players' : !done ? 'first' : null;
  // Players
  chip('players', playersOk ? 'ok' : 'todo', ps.length < 2 ? 'Need 2+' : short ? 'Add seats' : ps.length + ' players', open === 'players',
    'Players: ' + (ps.length < 2 ? 'waiting for a 2nd player' : ps.length + ' here' + (short ? ', not enough seats' : '')));
  // Game (optional)
  chip('game', game ? 'ok' : skipped ? 'skip' : 'opt', game || (skipped ? 'No game' : picking ? 'Voting…' : 'Game'), open === 'game',
    'Game: ' + (game || (skipped ? 'skipped' : 'optional, none chosen')));
  const go = document.getElementById('lv2-opts-game');
  if (go) go.innerHTML = '<button type="button" class="lv2-btn" data-lv2-act="game-pick">Pick</button><button type="button" class="lv2-btn lv2-btn-vote" data-lv2-act="game-vote">' + (picking ? 'Voting…' : 'Vote') + '</button><button type="button" class="lv2-btn" data-lv2-act="game-skip">Skip</button>';
  // Who goes 1st
  chip('first', done ? 'ok' : 'todo', done ? done : tapWait ? 'Tap a seat' : duelWait ? 'Duel running' : '1st player', open === 'first',
    'Who goes first: ' + (done || (tapWait ? 'tap a seat on the table' : duelWait ? 'duel running' : 'not chosen yet')));
  const fc = document.getElementById('lv2-chip-first');
  if (fc) fc.classList.toggle('nudge', !done && (tapWait || duelWait));
  const start = document.getElementById('start-btn');
  if (start) start.textContent = start.disabled ? (ps.length < 2 ? 'Waiting for players' : short ? 'Add seats first' : 'Choose who goes 1st') : 'Start Game ▶';
}
async function onCardClick(e) {
  const c = e.target.closest('[data-lv2-step]');
  if (c) {
    e.stopPropagation();
    openStep = c.dataset.lv2Step;   // tapping the open chip again keeps it open
    afterRender();
    return;
  }
  const t = e.target.closest('[data-lv2-act]');
  if (t) {
    e.stopPropagation();
    const act = t.dataset.lv2Act;
    if (act === 'qr') { openSheet('lv2-qr-sheet'); return; }
    openStep = undefined;
    if (act === 'game-pick') { if (window.openRoomGamePicker) await window.openRoomGamePicker(); }
    else if (act === 'game-vote') { if (room && room.pick) { const b = document.getElementById('pick-banner-lobby-game-btn'); if (b) b.click(); } else if (window.startGameNightPick) await window.startGameNightPick(); }
    else if (act === 'game-skip') { try { await update(ref(db, 'rooms/' + roomCode), { gameSkipped: true, boardGame: null }); } catch {} if (room) { room.gameSkipped = true; room.boardGame = null; } }
    afterRender();
    return;
  }
  // a 1st-player choice closes the row again (Tap a seat stays open until a seat is tapped)
  if (e.target.closest('.first-opt-btn')) setTimeout(() => { openStep = undefined; afterRender(); }, 0);
}
// A game chosen later (picker or vote) clears "Skipped"
export function clearSkipIfGame(r) {
  if (isHost && r && r.boardGame && r.boardGame.name && r.gameSkipped && db && roomCode) set(ref(db, 'rooms/' + roomCode + '/gameSkipped'), null).catch(() => {});
}

window.__lobbyAfterRender = () => { try { if (lobbyV2On()) { build(); afterRender(); } } catch (e) { console.error('[SK] lobby v2', e); } };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { if (lobbyV2On()) build(); });
else if (lobbyV2On()) build();
