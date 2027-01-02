// lobby-v2.js — the tidy host lobby (Dec 2026, "Option B2").
//
// It re-arranges the existing lobby markup instead of replacing it, so all of
// the classic lobby code keeps working underneath:
//   • header: the title, centred
//   • the invite bar: Room code (opens the big QR), Invite Friends, Create Player.
//     This is the ONLY place those two buttons appear in the new lobby (the
//     Wheel's middle, the Square table and the QR card don't show them).
//   • v549 ("Option C"): a row of four always-visible table toggles:
//     shape Circle | Square, and look Table | Seats (Table = the classic
//     Wheel / Table, Seats = simple dots). The look is saved per shape.
//     (The faces + "N here" row and the "Choose your table" sheet are gone:
//     the seats on the table show who is here.)
//   • the seats in the middle (the classic Wheel / Table, or the Seats look)
//   • the "Ready to start" card (v549): two rows whose buttons are always
//     visible, Game (Pick / Vote / Skip, optional) and 1st player (the classic
//     Tap seat / Random / Duel buttons, needed), then the Start button.
//
// TO GO BACK TO THE CLASSIC LOBBY: set USE_NEW_LOBBY to false below (or run
// localStorage.setItem('sk_lobby_classic','1') on one phone to try it there).
// Nothing else needs to change: the classic markup and code are untouched.
import { ref, set, update, get } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { avatarHTML } from './avatars-profile.js';
import { duelWinnerId } from './duel.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { normalizeTableGrid, resizeTableSlots, swapTableSeats, tableLayoutEndSeatSides, tableTurnOrder } from './lobby-table.js';
import { currentUser, db, featureTurnsEnabled, firstPlayerOption, isHost, localPlayers, myId, roomCode, roomTapFirstId, set_tapArmed, tapArmed, tapFirstId } from './main.js';
import { dialOn, lobbyDialHTML, spinDial } from './turn-dial.js';
import { lobbySquareHTML, sqOn, squareSeats } from './square-table.js';
import { drawLobbyTable, lobbyTablesOn, lobbyTitle } from './lobby-tables.js';

const USE_NEW_LOBBY = true;
export const lobbyV2On = () => { try { if (localStorage.getItem('sk_lobby_classic') === '1') return false; } catch {} return USE_NEW_LOBBY; };

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const X_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const QR_ICON = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM18 18h3v3h-3z"/></svg>';
const SHAPE_ICON = { circle: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><circle cx="12" cy="12" r="8"/></svg>', square: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>' };
const LOOK_ICON = { classic: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="4"/><circle cx="12" cy="3.5" r="1.6"/><circle cx="12" cy="20.5" r="1.6"/><circle cx="3.5" cy="12" r="1.6"/><circle cx="20.5" cy="12" r="1.6"/></svg>', seats: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>' };

let built = false;
let room = null;           // latest room snapshot (from listenLobby)
let drag = null;           // Seats look: the seat being dragged
let justDragged = false;   // swallow the click that follows a drag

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
  if (lobbyTablesOn()) document.body.classList.add('lobby-tables'); // v624

  // Header row + table toggles row
  const head = document.createElement('div');
  head.className = 'lv2-head';
  head.innerHTML = '<h1 class="lv2-title">Player <span class="lv2-title-acc">Lobby</span></h1>';
  const bar = document.createElement('div');
  bar.className = 'lv2-invite'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Get people in');
  bar.innerHTML = '<button type="button" class="lv2-inv lv2-inv-code" id="lv2-code" aria-label="Room code. Show the QR code"><span class="lv2-inv-big">' + QR_ICON + '<span id="lv2-code-text">----</span></span><span class="lv2-inv-sub">Room code · QR</span></button>'
    + '<button type="button" class="lv2-inv" onclick="openInviteFriendsOverlay()"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5"/><path d="M18 8v6M15 11h6"/></svg><span>Invite Friends</span></button>'
    + '<button type="button" class="lv2-inv" onclick="openStandinOverlay()"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M12 9v6M9 12h6"/></svg><span>Create Player</span></button>';
  const row = document.createElement('div');
  row.className = 'lv2-toggles'; row.id = 'lv2-toggles';
  row.innerHTML = '<div class="lv2-seg" role="group" aria-label="Table shape">'
    + '<button type="button" class="lv2-seg-btn" data-lv2-shape="circle">' + SHAPE_ICON.circle + '<span>Circle</span></button>'
    + '<button type="button" class="lv2-seg-btn" data-lv2-shape="square">' + SHAPE_ICON.square + '<span>Square</span></button></div>'
    + '<div class="lv2-seg" role="group" aria-label="Table look">'
    + '<button type="button" class="lv2-seg-btn" data-lv2-look="classic">' + LOOK_ICON.classic + '<span>Table</span></button>'
    + '<button type="button" class="lv2-seg-btn" data-lv2-look="seats">' + LOOK_ICON.seats + '<span>Seats</span></button></div>';
  const hint = document.createElement('p');
  hint.id = 'lv2-seat-hint'; hint.className = 'lv2-seat-hint'; hint.hidden = true;
  hint.textContent = 'Tap a player to edit or remove them';
  top.insertBefore(hint, top.firstChild);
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

  // Ready-to-start card: two rows of always-visible buttons (the classic
  // 1st-player buttons and Start button move in)
  const card = document.createElement('section');
  card.className = 'lv2-card'; card.id = 'lv2-card'; card.setAttribute('aria-label', 'Ready to start');
  const stepRow = (id, name) => '<div class="lv2-step" id="lv2-row-' + id + '" role="group" aria-labelledby="lv2-lab-' + id + '">'
    + '<div class="lv2-step-lab" id="lv2-lab-' + id + '"><span class="lv2-step-name">' + name + '</span><span class="lv2-step-tag" id="lv2-tag-' + id + '"></span></div>'
    + '<div class="lv2-seg lv2-seg-lg" id="lv2-opts-' + id + '"></div></div>';
  card.innerHTML = stepRow('game', 'Game') + stepRow('first', '1st player');
  card.querySelector('#lv2-opts-game').innerHTML = '<button type="button" class="lv2-seg-btn" data-lv2-act="game-pick"></button><button type="button" class="lv2-seg-btn" data-lv2-act="game-vote"></button><button type="button" class="lv2-seg-btn" data-lv2-act="game-skip"></button>';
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

  // Clicks
  document.getElementById('lv2-code').addEventListener('click', () => openSheet('lv2-qr-sheet'));
  row.addEventListener('click', onToggleClick);
  card.addEventListener('click', onCardClick, true);
  const seatsEl = document.getElementById('lv2-seats');
  if (seatsEl) {
    seatsEl.addEventListener('click', onSeatClick);
    bindSeatDrag(seatsEl, afterRender);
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
  ['lv2-qr-sheet'].forEach(id => { const el = document.getElementById(id); if (el && el.classList.contains('show')) { el.classList.remove('show'); e.stopPropagation(); } });
}, true);

// ── Table toggles (v549: replaces the "Choose your table" sheet) ──
function onToggleClick(e) {
  const b = e.target.closest('.lv2-seg-btn');
  if (!b || !isHost) return;
  if (b.dataset.lv2Shape) {
    const shape = b.dataset.lv2Shape;
    if (shape !== shapeNow() && window.selectLobbyTableType) window.selectLobbyTableType(shape);
    if (room) room.tableMode = shape;
  } else if (b.dataset.lv2Look) {
    try { localStorage.setItem(lookKey(shapeNow()), b.dataset.lv2Look); } catch {}
  } else return;
  try { if (window.haptic) window.haptic(8); } catch {}
  afterRender();
}
function drawToggles() {
  const shape = shapeNow(), look = lookFor(shape);
  document.querySelectorAll('#lv2-toggles .lv2-seg-btn').forEach(b => {
    const on = b.dataset.lv2Shape ? b.dataset.lv2Shape === shape : b.dataset.lv2Look === look;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  // v551/v553: Circle and Square each have one look now, so the Table | Seats
  // buttons are hidden and the Circle | Square pair is centred
  const tg = document.getElementById('lv2-toggles');
  if (tg) tg.classList.toggle('tdial-noLook', lobbyTablesOn() || (shape === 'circle' && dialOn()) || (shape === 'square' && sqOn()));
  // Circle's classic look is the Wheel
  const t = document.querySelector('#lv2-toggles [data-lv2-look="classic"]');
  if (t) t.setAttribute('aria-label', shape === 'circle' ? 'Table (wheel)' : 'Table');
}

// v636: said until the host has done it once
function drawSeatHint() {
  const el = document.getElementById('lv2-seat-hint');
  let known = false;
  try { known = localStorage.getItem('sk_seat_tapped') === '1'; } catch {}
  if (el) el.hidden = known || players().length < 2;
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
  drawGameRow(); // before the seats: they take the room this row leaves
  drawSeatHint();
  // code
  const code = document.getElementById('lv2-code-text'); if (code && roomCode) code.textContent = roomCode;
  // table toggles
  const shape = shapeNow(), look = lookFor(shape);
  drawToggles();
  // seats: classic or ours
  const wheelSvg = document.getElementById('lobby-wheel-svg'), tableSvg = document.getElementById('lobby-table-svg');
  const center = document.getElementById('lobby-wheel-center'), kicks = document.getElementById('lobby-wheel-kicks');
  const wrap = document.getElementById('lobby-wheel-wrap'), seats = document.getElementById('lv2-seats');
  const tray = document.getElementById('lobby-table-unseated');
  if (lobbyTablesOn() && seats) {
    // v624: the same table as in the game (js/lobby-tables.js). The looks below are the earlier ones
    if (wrap) wrap.style.display = 'none';
    if (tray) tray.style.display = 'none';
    seats.style.display = '';
    if (!spinning && !(drag && drag.moved)) drawLobbyTable(seats, { host: true, square: shape === 'square' && !!window._tableLayout && window._tableLayout.template === 'grid', players: ps });
  } else if (shape === 'circle' && dialOn()) {
    // v551: the Turn dial (js/turn-dial.js) in place of the Wheel / Seats looks
    if (wrap) wrap.style.display = 'none';
    if (tray) tray.style.display = 'none';
    if (seats) { seats.style.display = ''; seats.innerHTML = '<div class="lv2-area tdial-area">' + lobbyDialHTML(ps, { host: true }) + '</div>'; sizeArea(seats); }
  } else if (shape === 'square' && sqOn() && window._tableLayout && window._tableLayout.template === 'grid') {
    // v553: the new Square table (js/square-table.js) in place of the Table / Seats looks
    if (wrap) wrap.style.display = 'none';
    if (tray) tray.style.display = 'none';
    if (seats) { seats.style.display = ''; seats.innerHTML = '<div class="lv2-area sqt-area">' + lobbySquareHTML(window._tableLayout, ps, { host: true, viewerId: myId }) + '</div>'; }
  } else if (look === 'seats') {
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
  if (area.classList.contains('sqt-area')) return; // v553: the Square table fills the space itself
  const ratio = area.classList.contains('lv2-area-square') && !area.querySelector('.lv2-ring') ? 300 / 364 : 1;
  // v553: the Circle may use nearly the whole screen width
  // v554: as big as the box allows, but never wider (an ancestor clips it on Android)
  const maxW = area.classList.contains('tdial-area') ? Math.min(box.width, 440) : Math.min(box.width, 420);
  const w = Math.max(160, Math.min(maxW, box.height * ratio));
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
export async function onSeatClick(e) {
  if (justDragged) { justDragged = false; return; }
  const ghost = e.target.closest('.lv2-ghost');
  const redraw = e.currentTarget._redraw || afterRender, inGame = e.currentTarget.id !== 'lv2-seats';
  if (ghost && isHost) {
    if (ghost.dataset.cell) { const [r, c] = ghost.dataset.cell.split(',').map(Number); window.toggleGridCell && window.toggleGridCell(r, c); }
    else if (ghost.dataset.end === 'left') window.toggleLeftEndSeat && window.toggleLeftEndSeat();
    else if (ghost.dataset.end === 'right') window.toggleRightEndSeat && window.toggleRightEndSeat();
    redraw();
    return;
  }
  const seat = e.target.closest('.lv2-seat');
  if (!seat || !isHost || spinning) return;
  if (!inGame && tapArmed && firstPlayerOption === 'spot1') { window.lobbyTableTapSeat && window.lobbyTableTapSeat(seat.dataset.pid); afterRender(); return; }
  // v636: otherwise a tap opens that player's card: edit or remove (info-overlays.js)
  try { localStorage.setItem('sk_seat_tapped', '1'); } catch {}
  window.openStandinOverlay(seat.dataset.pid);
  if (!inGame) drawSeatHint();
}

// v552: the Random 1st-player button picks someone right away, on screen:
// Circle spins the dial's pointer, Square (Table or Seats look) runs a light
// around the seats in turn order and stops on the pick. The pick is then
// stored as a tapped seat (spot1 + tapFirstId, synced as before) and the
// Random button shows "✓ name" while it stands.
let spinning = false;
let randomPick = null;
const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function pickedByRandom() { return !!randomPick && firstPlayerOption === 'spot1' && tapFirstId === randomPick; }
function randomFirst() {
  const ps = players();
  if (spinning || ps.length < 2) return;
  spinning = true;
  const pick = ps[Math.floor(Math.random() * ps.length)].id;
  const finish = () => {
    spinning = false;
    lobbyTitle(document.getElementById('lv2-seats'));
    document.querySelectorAll('.lv2-roll').forEach(el => el.classList.remove('lv2-roll'));
    // Choose "Tap seat" (the classic button does its own bookkeeping), then tap the picked seat
    if (firstPlayerOption !== 'spot1') { const b = document.getElementById('first-opt-spot1'); if (b) b.click(); }
    if (!tapArmed) set_tapArmed(true);
    if (window.lobbyTableTapSeat) window.lobbyTableTapSeat(pick);
    randomPick = pick;
    try { if (window.haptic) window.haptic(18); } catch {}
    afterRender();
  };
  const dial = document.querySelector('#lv2-seats .tdial');
  if (dial && dial.offsetParent) { if (!spinDial(dial, ps, finish, pick)) finish(); return; }
  rollSeats(ps, pick, finish);
}
// The seat element for a player on the Square table (Seats look or classic Table)
function seatEl(pid) {
  const s = document.querySelector('#lv2-seats .lv2-seat[data-pid="' + (window.CSS && CSS.escape ? CSS.escape(pid) : pid) + '"]');
  if (s && s.offsetParent) return s;
  const layout = window._tableLayout;
  const i = layout && Array.isArray(layout.slots) ? layout.slots.indexOf(pid) : -1;
  return i >= 0 ? document.querySelector('#lobby-table-svg [data-lobby-table-seat="' + i + '"]') : null;
}
function rollSeats(ps, pick, done) {
  // Turn order on the Square table follows the seats
  let order = ps.map(p => p.id);
  if (shapeNow() === 'square') try { const o = tableTurnOrder(window._tableLayout); if (Array.isArray(o) && o.length) order = o.filter(id => ps.some(p => p.id === id)); } catch {}
  if (reduceMotion() || !order.some(seatEl)) { done(); return; }
  const target = order.indexOf(pick);
  const steps = order.length * 2 + (target < 0 ? 0 : target) + 1;
  let k = 0;
  const tick = () => {
    const id = order[k % order.length], el = seatEl(id), p = ps.find(x => x.id === id); // looked up each time: the table can be drawn again meanwhile
    document.querySelectorAll('.lv2-roll').forEach(x => x.classList.remove('lv2-roll'));
    if (el) el.classList.add('lv2-roll');
    if (lobbyTablesOn() && p) lobbyTitle(document.getElementById('lv2-seats'), p.name || 'Player');
    try { if (window.haptic) window.haptic(4); } catch {}
    k++;
    if (k >= steps) { setTimeout(done, 450); return; }
    const t = k / steps;
    setTimeout(tick, 55 + 260 * t * t); // slows down as it nears the pick
  };
  tick();
}

// ── Drag and drop (Seats look) ────────────────
// box: the lobby's #lv2-seats, or Manage Players' table during a game (v625). redraw: draws that one again
let dragBound = false;
export function bindSeatDrag(box, redraw) {
  box._redraw = redraw;
  box.addEventListener('pointerdown', onSeatDown);
  box.addEventListener('dragstart', e => e.preventDefault()); // v624: with a mouse the browser dragged the picture instead of the player
  if (dragBound) return;
  dragBound = true;
  document.addEventListener('pointermove', onSeatMove, { passive: false });
  document.addEventListener('pointerup', onSeatUp);
  document.addEventListener('pointercancel', onSeatUp);
}
export const seatMoving = () => !!(drag && drag.moved);
function onSeatDown(e) {
  const seat = e.target.closest('.lv2-seat'), box = e.currentTarget;
  if (!seat || !isHost || e.target.closest('.lt-x') || (box.id === 'lv2-seats' && tapArmed && firstPlayerOption === 'spot1')) return;
  if (e.button != null && e.button !== 0) return;
  drag = { box, pid: seat.dataset.pid, slot: seat.dataset.slot != null ? Number(seat.dataset.slot) : null, el: seat, x: e.clientX, y: e.clientY, pointerId: e.pointerId, moved: false, ghost: null };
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
    g.style.cssText = 'position:fixed;left:' + (r.left + r.width / 2) + 'px;top:' + (r.top + r.height / 2) + 'px;transform:translate(-50%,-50%) scale(1.12);z-index:9999;pointer-events:none;'
      + (g.classList.contains('tb-seat') ? '--ts:' + drag.el.style.getPropertyValue('--ts') + ';--w:' + drag.el.style.getPropertyValue('--w') + ';' : '')
      + (g.classList.contains('sqt-card') ? 'width:' + r.width + 'px;height:' + r.height + 'px;' : '');
    document.body.appendChild(g);
    drag.ghost = g; drag.ox = r.left + r.width / 2 - e.clientX; drag.oy = r.top + r.height / 2 - e.clientY;
    drag.el.classList.add('lv2-dragging');
    if (lobbyTablesOn()) { const p = players().find(x => x.id === drag.pid); lobbyTitle(drag.box, 'Move ' + ((p && p.name) || 'player')); }
  }
  drag.ghost.style.left = (e.clientX + drag.ox) + 'px';
  drag.ghost.style.top = (e.clientY + drag.oy) + 'px';
  document.querySelectorAll('.lv2-drop').forEach(el => el.classList.remove('lv2-drop'));
  const t = dropTarget(e, drag);
  if (t) t.classList.add('lv2-drop');
}
function dropTarget(e, d) {
  // v553: a finger over a Square table card counts as that card
  let inside = null;
  d.box.querySelectorAll('.sqt-card').forEach(el => {
    if (el === d.el || inside) return;
    const r = el.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) inside = el;
  });
  if (inside) return inside;
  // The seat (or empty seat) whose circle is nearest the finger, within reach
  let best = null, bestDist = 52;
  d.box.querySelectorAll('.lv2-seat, .lv2-empty' + (lobbyTablesOn() ? ', .lt-spot' : '')).forEach(el => {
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
  if (!d.moved) return;
  const redraw = d.box._redraw || afterRender;
  lobbyTitle(d.box);
  if (e.type === 'pointercancel') { redraw(); return; }
  justDragged = true; setTimeout(() => { justDragged = false; }, 400);
  const t = dropTarget(e, d);
  if (!t) { redraw(); return; }
  if (t.classList.contains('lv2-seat')) {
    if (!swapTableSeats(d.pid, t.dataset.pid)) {
      // Square shown in a Circle room (Manage Players): the seats on screen change along with the order
      const layout = window._tableLayout, a = d.slot, b = t.dataset.slot != null ? Number(t.dataset.slot) : null;
      if (a != null && b != null && layout && Array.isArray(layout.slots)) { layout.slots[a] = t.dataset.pid; layout.slots[b] = d.pid; if (window.persistTableLayout) window.persistTableLayout(layout); }
      await swapOrder(d.pid, t.dataset.pid);
    }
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
  } else if (t.classList.contains('lt-spot') && d.slot != null) moveSeat(d.slot, t.dataset);
  try { if (window.haptic) window.haptic(10); } catch {}
  redraw();
}
// v624: dropped on a "+". The seat goes along with its player, so no empty one is left behind
function moveSeat(slot, to) {
  const layout = window._tableLayout, from = squareSeats(layout, players()).find(s => s.slot === slot);
  if (!from) return;
  const flip = s => { if (s.cell) { const [r, c] = s.cell.split(',').map(Number); window.toggleGridCell(r, c); } else if (s.end === 'left') window.toggleLeftEndSeat(); else window.toggleRightEndSeat(); };
  const pid = layout.slots[slot], same = s => (to.cell ? s.row + ',' + s.col === to.cell : s.end === to.end), seat = f => squareSeats(window._tableLayout, players()).find(f);
  flip(to);
  const a = seat(s => s.on && s.p && s.p.id === pid), b = seat(s => s.on && same(s));
  if (!a || !b || b.p) return;
  window._tableLayout.slots[a.slot] = null; window._tableLayout.slots[b.slot] = pid;
  flip(a.kind === 'grid' ? { cell: a.row + ',' + a.col } : { end: a.end }); // saves the table too
}
async function swapOrder(a, b) {
  if (!db || !roomCode) return;
  try {
    const snap = await get(ref(db, 'rooms/' + roomCode)), r = snap.val() || {};
    const ps = buildOrderedPlayers(r.players || {});
    const ia = ps.findIndex(p => p.id === a), ib = ps.findIndex(p => p.id === b);
    if (ia < 0 || ib < 0) return;
    const u = {};
    u['rooms/' + roomCode + '/players/' + a + '/order'] = ib;
    u['rooms/' + roomCode + '/players/' + b + '/order'] = ia;
    // v625: during a game the turn stays with the player who has it, and Undo with whoever was before
    const moved = i => (i === ia ? ib : i === ib ? ia : i);
    if (r.status && r.status !== 'lobby') {
      if (r.activePlayerIndex != null) u['rooms/' + roomCode + '/activePlayerIndex'] = moved(r.activePlayerIndex);
      if (r.previousPlayerIndex != null) u['rooms/' + roomCode + '/previousPlayerIndex'] = moved(r.previousPlayerIndex);
    }
    await update(ref(db), u);
  } catch (err) { console.error('[SK] lobby swap', err); }
}

// ── Ready-to-start card: Game and 1st player rows ──
// v616: the game is only for play history, so the row shows when somebody at the table has an
// account (not just the host), or a game or vote is already there. authUid = their account.
const signedIn = () => !!(currentUser && !currentUser.isAnonymous);
const withAccount = () => Object.values((room && room.players) || {}).filter(p => p && p.authUid);
function gameRowOn() { return signedIn() || withAccount().length > 0 || !!(room && ((room.boardGame && room.boardGame.name) || room.pick)); }
function whyGame() { // host without an account: why this row is here
  const list = withAccount().map(p => p.name || 'Player');
  if (signedIn() || !list.length || room.pick || room.gameSkipped || (room.boardGame && room.boardGame.name)) return '';
  return 'Pick a game so it can go in ' + (list.length > 2 ? list.length + ' players’' : list.join(' & ') + '’s') + ' play history';
}
function drawGameRow() {
  const row = document.getElementById('lv2-row-game');
  if (!row || !room) return;
  const on = gameRowOn(), code = String(roomCode);
  // Slides in only when someone with an account joins, not when the lobby opens
  row.classList.toggle('lv2-step-in', on && (row.classList.contains('lv2-step-in') || (row.hidden && row.dataset.room === code)));
  row.dataset.room = code;
  row.hidden = !on;
  // A vote needs games, and those come from accounts
  const vote = row.querySelector('[data-lv2-act="game-vote"]');
  if (vote) vote.hidden = !signedIn() && !withAccount().length && !room.pick;
  let why = document.getElementById('lv2-game-why');
  if (!why) { why = document.createElement('div'); why.id = 'lv2-game-why'; why.className = 'lv2-step-why'; row.appendChild(why); }
  const text = on ? whyGame() : '';
  if (why.textContent !== text) why.textContent = text;
  why.hidden = !text;
}
function firstDone() {
  if (firstPlayerOption === 'random') return 'Random';
  if (firstPlayerOption === 'spot1' && tapFirstId) { const p = players().find(x => x.id === tapFirstId); return p ? p.name : 'Tapped'; }
  if (firstPlayerOption === 'duel' && duelWinnerId) { const p = players().find(x => x.id === duelWinnerId); return p ? p.name : 'Duel winner'; }
  return null;
}
function segBtn(el, label, on, aria) {
  if (!el) return;
  el.classList.add('lv2-seg-btn');
  el.classList.toggle('on', !!on);
  el.setAttribute('aria-pressed', String(!!on));
  el.innerHTML = '<span>' + esc(label) + '</span>';
  el.setAttribute('aria-label', aria || label);
}
function tag(id, state, text) {
  const el = document.getElementById('lv2-tag-' + id);
  if (el) { el.className = 'lv2-step-tag ' + state; el.textContent = text; }
  const row = document.getElementById('lv2-row-' + id);
  if (row) row.classList.toggle('todo', state === 'need');
}
function drawChecklist(ps) {
  const warn = document.getElementById('table-capacity-warning');
  const short = !!(warn && warn.style.display !== 'none' && warn.textContent);
  const game = room && room.boardGame && room.boardGame.name;
  const skipped = !game && room && room.gameSkipped;
  const picking = !game && room && room.pick;
  const done = firstDone();
  // Without turns nobody goes first: no row for it
  const turns = featureTurnsEnabled, tapWait = turns && firstPlayerOption === 'spot1' && !tapFirstId;
  const duelWait = turns && firstPlayerOption === 'duel' && !duelWinnerId, firstRow = document.getElementById('lv2-row-first');
  if (firstRow) firstRow.hidden = !turns;
  // Game (optional): Pick / Vote / Skip, the chosen one lit
  const go = document.getElementById('lv2-opts-game');
  if (go) {
    segBtn(go.querySelector('[data-lv2-act="game-pick"]'), game ? '✓ ' + game : 'Pick', !!game, game ? 'Game: ' + game + '. Tap to pick another' : 'Pick a game');
    segBtn(go.querySelector('[data-lv2-act="game-vote"]'), picking ? 'Voting…' : 'Vote', !!picking, picking ? 'Vote running. Tap to open it' : 'Vote on a game');
    segBtn(go.querySelector('[data-lv2-act="game-skip"]'), skipped ? '✓ Skipped' : 'Skip', !!skipped, skipped ? 'No game, skipped' : 'Skip the game');
  }
  tag('game', game || skipped ? 'ok' : 'opt', game && room.boardGame.fromPreset ? 'From preset' : game || skipped ? '✓ set' : 'optional');
  // Who goes 1st (needed): the classic buttons keep their own handlers and .selected
  const spot = document.getElementById('first-opt-spot1'), rnd = document.getElementById('first-opt-random'), duel = document.getElementById('first-opt-duel');
  const on = o => firstPlayerOption === o;
  const rp = pickedByRandom();
  segBtn(spot, on('spot1') && !rp ? (tapFirstId ? '✓ ' + (done || 'Tapped') : 'Tap seat…') : 'Tap seat', on('spot1') && !rp, on('spot1') && tapWait ? 'Tap a seat on the table to choose who goes first' : 'Tap a seat to choose who goes first');
  segBtn(rnd, rp ? '✓ ' + (done || 'Random') : on('random') ? '✓ Random' : 'Random', rp || on('random'), rp ? 'Random pick: ' + (done || '') + '. Tap to pick again' : 'Pick a random first player now');
  if (spot) spot.classList.toggle('selected', on('spot1') && !rp);
  if (rnd) rnd.classList.toggle('selected', rp || on('random'));
  segBtn(duel, on('duel') ? (duelWinnerId ? '✓ ' + (done || 'Duel') : 'Duel…') : 'Duel', on('duel'), on('duel') && duelWait ? 'Duel running' : 'Duel for first player');
  tag('first', done ? 'ok' : 'need', done ? '✓ set' : tapWait ? 'tap a seat' : duelWait ? 'duel running' : 'needed');
  const start = document.getElementById('start-btn');
  if (start) start.textContent = start.disabled
    ? (ps.length < 2 ? 'Waiting for players' : short ? 'Add seats first' : tapWait ? 'Tap a seat to pick 1st' : duelWait ? 'Duel running…' : 'Choose who goes 1st')
    : (game || !gameRowOn() ? 'Start Game ▶' : 'Start without a game ▶');
}
async function onCardClick(e) {
  const t = e.target.closest('[data-lv2-act]');
  if (t) {
    e.stopPropagation();
    const act = t.dataset.lv2Act;
    if (act === 'game-pick') { if (window.openRoomGamePicker) await window.openRoomGamePicker(); }
    else if (act === 'game-vote') { if (room && room.pick) { const b = document.getElementById('pick-banner-lobby-game-btn'); if (b) b.click(); } else if (window.startGameNightPick) await window.startGameNightPick(); }
    else if (act === 'game-skip') { try { await update(ref(db, 'rooms/' + roomCode), { gameSkipped: true, boardGame: null }); } catch {} if (room) { room.gameSkipped = true; room.boardGame = null; } }
    afterRender();
    return;
  }
  // v552: Random picks someone now, with a spin (Circle) or a run around the seats (Square)
  if (e.target.closest('#first-opt-random') && isHost) { e.stopPropagation(); e.preventDefault(); randomFirst(); return; }
  // a 1st-player choice: redraw once the classic handler has run
  if (e.target.closest('.first-opt-btn')) { if (!e.target.closest('#first-opt-random')) randomPick = null; setTimeout(afterRender, 0); }
}
// A game chosen later (picker or vote) clears "Skipped"
export function clearSkipIfGame(r) {
  if (isHost && r && r.boardGame && r.boardGame.name && r.gameSkipped && db && roomCode) set(ref(db, 'rooms/' + roomCode + '/gameSkipped'), null).catch(() => {});
}

window.__lobbyAfterRender = () => { try { if (lobbyV2On()) { build(); afterRender(); } } catch (e) { console.error('[SK] lobby v2', e); } };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { if (lobbyV2On()) build(); });
else if (lobbyV2On()) build();
