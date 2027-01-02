// lobby-table.js — Lobby view toggle + table layout + drag seating
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { ref, runTransaction, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { avatarHTML, isImageAvatar, setAvatarEl } from './avatars-profile.js';
import { manageTableActive } from './manage-players.js';
import { buildOrderedPlayers, renderLobbyList, renderLobbyWheel } from './lobby-render.js';
import { applyHostDefaultUIMode } from './ui-mode.js';
import { duelWinnerId } from './duel.js';
import { dialOn, lobbyDialHTML } from './turn-dial.js';
import { autoSquareLayout, lobbySquareHTML, sqOn } from './square-table.js';
import { drawGuestLobby, lobbyTablesOn } from './lobby-tables.js';
import { db, esc, firstPlayerOption, hideFirstOptHint, isHost, isLightColor, localPlayers, myId, passDirection, roomCode, roomTapFirstId, set_tapArmed, set_tapFirstId, tapArmed, tapFirstId, updateStartButton } from './main.js';

// ── LOBBY VIEW TOGGLE (circle pie vs square table) ──
let lobbyViewMode = localStorage.getItem('sk_lobby_view') === 'table';
let roomTableMode = 'circle';
let lastRoomTableMode = null;
// v554: a guest's own Circle / Square pick (the host's choice no longer changes it)
const GUEST_VIEW_KEY = 'sk_wl_view';
let guestFollowedOnce = false;

function applyRoomTableMode(mode) {
  roomTableMode = mode === 'square' ? 'square' : 'circle';
  if (lastRoomTableMode === roomTableMode) return;
  lastRoomTableMode = roomTableMode;
  if (!isHost) {
    // v554: a waiting player keeps the look they picked; until they pick, they
    // start on the host's choice once and then keep it
    let pref = null; try { pref = localStorage.getItem(GUEST_VIEW_KEY); } catch {}
    if (pref === 'square' || pref === 'circle') { lobbyViewMode = pref === 'square'; return; }
    if (guestFollowedOnce) return;
    guestFollowedOnce = true;
  }
  lobbyViewMode = roomTableMode === 'square';
  try { localStorage.setItem('sk_lobby_view', lobbyViewMode ? 'table' : 'circle'); } catch {}
}

// v556: this phone just became the host. It now shows the room's own table shape
// (not this player's private pick), and the room isn't switched to Square again.
export function hostTakesOverTable(room) {
  markTableShapeChosen();
  roomTableMode = room && room.tableMode === 'square' ? 'square' : 'circle';
  lastRoomTableMode = roomTableMode;
  lobbyViewMode = roomTableMode === 'square';
  try { localStorage.setItem('sk_lobby_view', lobbyViewMode ? 'table' : 'circle'); } catch {}
}

window.selectLobbyTableType = function(type) {
  if (!isHost || (type !== 'circle' && type !== 'square')) return;
  markTableShapeChosen(); // v540: the host picked; don't switch this room to Square again
  roomTableMode = type;
  lastRoomTableMode = type;
  if (type === 'square') {
    _seatKnownPlayers = null; // treat everyone as new so they all get seats
    roomTableMode = 'square';
    window._tableLayout = ensureGridTableLayout();
    reconcileTableLayout(null); // seat everyone now (adds seats as needed)
    const layout = window._tableLayout;
    persistTableLayout(layout);
  }
  lobbyViewMode = type === 'square';
  try { localStorage.setItem('sk_lobby_view', lobbyViewMode ? 'table' : 'circle'); } catch {}
  if (db && roomCode) update(ref(db, 'rooms/' + roomCode), { tableMode: type }).catch(() => {});
  renderLobbyList(localPlayers || []);
  updateStartButton();
  try { haptic(10); } catch {}
};

window.toggleLobbyView = function() {
  lobbyViewMode = !lobbyViewMode;
  if (lobbyViewMode && isHost) ensureGridTableLayout();
  try { localStorage.setItem('sk_lobby_view', lobbyViewMode ? 'table' : 'circle'); } catch {}
  if (manageTableActive) {
    const _svg = document.getElementById('mg-table-svg');
    if (_svg) _svg.innerHTML = '';
    requestAnimationFrame(() => {
      renderLobbyTable(localPlayers || [], { svg: 'mg-table-svg', tray: 'mg-table-unseated', wrap: 'mg-table-wrap' });
    });
  } else {
    renderLobbyView(localPlayers || []);
  }
};
window.checkForUpdatesManual = async function() {
  // Create a blocking overlay so the user can't interact until the check completes
  const overlay = document.createElement('div');
  overlay.id = 'update-check-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;color:#fff;font-size:1rem;font-weight:700;';
  overlay.textContent = 'Checking for updates...';
  document.body.appendChild(overlay);
  try {
    if (!('serviceWorker' in navigator)) { if (window.showAlert) window.showAlert('Service workers not supported in this browser.'); return; }
    const reg = window._swReg;
    if (!reg) { if (window.showAlert) window.showAlert('No service worker registered yet. Try again in a moment.'); return; }
    await reg.update();
    await new Promise(r => setTimeout(r, 1500));
    if (reg.waiting) {
      // Remove blocking overlay before showing confirm dialog
      overlay.remove();
      const ok = await window.showConfirm('A new version is available. Reload now?');
      if (ok) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    } else {
      overlay.remove();
      if (window.showAlert) window.showAlert('You are on the latest version.');
    }
  } catch (e) {
    console.error('[SK] checkForUpdatesManual error:', e);
    overlay.remove();
    if (window.showAlert) window.showAlert('Update check failed: ' + (e && e.message ? e.message : e));
  }
};
window.setLobbyStep = function(n) {
  [1, 2, 3].forEach(i => {
    const el = document.getElementById('lobby-step-' + i);
    if (el) el.style.display = (i === n) ? '' : 'none';
  });
  document.querySelectorAll('.lobby-wizard-step').forEach(btn => {
    const active = Number(btn.getAttribute('data-step')) === n;
    btn.classList.toggle('active-ctrl', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  try { localStorage.setItem('sk_lobby_step', String(n)); } catch {}
};

window.toggleWaitingLobbyView = function() {
  lobbyViewMode = !lobbyViewMode;
  try { localStorage.setItem(GUEST_VIEW_KEY, lobbyViewMode ? 'square' : 'circle'); } catch {}
  try { localStorage.setItem('sk_lobby_view', lobbyViewMode ? 'table' : 'circle'); } catch {}
  renderWaitingLobbyView(localPlayers || []);
};

window.lobbyTableTapSeat = function(pid) {
  if (!tapArmed || firstPlayerOption !== 'spot1') return;
  set_tapFirstId(pid);
  set_tapArmed(false);
  try { if (db && roomCode) set(ref(db, `rooms/${roomCode}/tapFirstId`), pid).catch(() => {}); } catch {}
  haptic(10);
  hideFirstOptHint();
  renderLobbyView(localPlayers || []);
  updateStartButton();
};

let lobbyStepInitialized = false;
export function renderLobbyView(players) {
  try {
    if (isHost && !lobbyStepInitialized) {
      const saved = Number(localStorage.getItem('sk_lobby_step') || 2);
      setLobbyStep(saved >= 1 && saved <= 3 ? saved : 2);
      lobbyStepInitialized = true;
    }
    const wheelSvg = document.getElementById('lobby-wheel-svg');
    const tableSvg = document.getElementById('lobby-table-svg');
    const wrap = document.getElementById('lobby-wheel-wrap');
    const center = document.getElementById('lobby-wheel-center');
    const kicks = document.getElementById('lobby-wheel-kicks');
    const tray = document.getElementById('lobby-table-unseated');
    const selector = document.getElementById('lobby-table-select-card');
    const controls = document.getElementById('lobby-square-controls');
    if (lobbyViewMode) {
      if (wheelSvg) wheelSvg.style.display = 'none';
      if (tableSvg) tableSvg.style.display = '';
      if (center) center.style.display = 'none';
      if (kicks) kicks.style.display = 'none';
      if (wrap) wrap.classList.add('table-layout-active');
      if (controls) controls.style.display = isHost ? '' : 'none';
      const inviteBtn = document.getElementById('lobby-invite-btn');
      if (inviteBtn) inviteBtn.style.display = isHost ? '' : 'none';
      renderLobbyTable(players || []);
    } else {
      if (wheelSvg) wheelSvg.style.display = '';
      if (tableSvg) tableSvg.style.display = 'none';
      if (center) center.style.display = '';
      if (kicks) kicks.style.display = '';
      if (wrap) { wrap.classList.remove('table-layout-active'); wrap.style.aspectRatio = ''; }
      if (tray) { tray.style.display = 'none'; tray.innerHTML = ''; }
      if (controls) controls.style.display = 'none';
      renderLobbyWheel(players || []);
    }
    if (selector) selector.style.display = isHost ? '' : 'none';
    const circleBtn = document.getElementById('lobby-select-circle');
    const squareBtn = document.getElementById('lobby-select-square');
    const chosen = roomTableMode === 'square' ? 'square' : 'circle';
    if (circleBtn) { circleBtn.classList.toggle('active-ctrl', chosen === 'circle'); circleBtn.setAttribute('aria-pressed', String(chosen === 'circle')); }
    if (squareBtn) { squareBtn.classList.toggle('active-ctrl', chosen === 'square'); squareBtn.setAttribute('aria-pressed', String(chosen === 'square')); }
    const label = document.getElementById('lobby-player-list-label');
    if (label) label.textContent = lobbyViewMode ? 'Table Seating (Drag to Move Seats)' : 'Player List (Drag to Reorder)';
    const btn = document.getElementById('lobby-view-toggle');
    if (btn) btn.textContent = lobbyViewMode ? '🎡 Circle' : '▦ Square';
  } catch (e) { console.error('[SK] renderLobbyView error:', e); }
}
export function renderWaitingLobbyView(players) {
  try {
    if (lobbyTablesOn() && drawGuestLobby(players || [], lobbyViewMode, guestTurnInfo())) return; // v624: the same table as in the game
    const wheel = document.getElementById('wl-wheel-svg');
    const table = document.getElementById('wl-table-svg');
    const wrap = document.getElementById('wl-wheel-wrap');
    const center = document.getElementById('wl-wheel-center');
    const kicks = document.getElementById('wl-wheel-kicks');
    const tray = document.getElementById('wl-table-unseated');
    if (lobbyViewMode) {
      if (wheel) wheel.style.display = 'none';
      if (table) table.style.display = '';
      if (center) center.style.display = 'none';
      if (kicks) kicks.style.display = 'none';
      const dl = document.getElementById('wl-dial'); if (dl) dl.style.display = 'none';
      let sq = document.getElementById('wl-square');
      const lay = window._tableLayout && window._tableLayout.template === 'grid' ? window._tableLayout : autoSquareLayout(players || []);
      if (sqOn() && wrap) {
        // v553: the guest's waiting lobby shows the new Square table
        if (!sq) { sq = document.createElement('div'); sq.id = 'wl-square'; wrap.parentElement.insertBefore(sq, wrap.nextSibling); }
        wrap.style.display = 'none';
        if (tray) { tray.style.display = 'none'; tray.innerHTML = ''; }
        sq.style.display = '';
        sq.innerHTML = lobbySquareHTML(lay, players || [], Object.assign({ host: false, viewerId: myId }, guestTurnInfo()));
      } else {
        if (sq) sq.style.display = 'none';
        if (wrap) { wrap.classList.add('table-layout-active'); wrap.style.display = ''; }
        renderLobbyTable(players || [], { wrap: 'wl-wheel-wrap', svg: 'wl-table-svg', tray: 'wl-table-unseated' });
      }
    } else {
      if (wheel) wheel.style.display = '';
      if (table) table.style.display = 'none';
      if (center) center.style.display = '';
      if (kicks) kicks.style.display = '';
      if (wrap) { wrap.classList.remove('table-layout-active'); wrap.style.aspectRatio = ''; }
      if (tray) { tray.style.display = 'none'; tray.innerHTML = ''; }
      { const sq = document.getElementById('wl-square'); if (sq) sq.style.display = 'none'; }
      let dial = document.getElementById('wl-dial');
      if (dialOn() && wrap) {
        // v551: the guest's waiting lobby shows the Turn dial in place of the wheel
        if (!dial) { dial = document.createElement('div'); dial.id = 'wl-dial'; wrap.parentElement.insertBefore(dial, wrap.nextSibling); }
        wrap.style.display = 'none';
        dial.style.display = '';
        dial.innerHTML = lobbyDialHTML(players || [], Object.assign({ host: false }, guestTurnInfo()));
      } else {
        if (dial) dial.style.display = 'none';
        if (wrap) wrap.style.display = '';
        renderLobbyWheel(players || [], { wrap: 'wl-wheel-wrap', svg: 'wl-wheel-svg', center: 'wl-wheel-center', kicks: 'wl-wheel-kicks' });
      }
    }
    const btn = document.getElementById('wl-view-toggle');
    if (btn) btn.textContent = lobbyViewMode ? '🎡 Circle' : '▦ Square';
  } catch (e) { console.error('[SK] renderWaitingLobbyView error:', e); }
}
// ── Vertical Square table geometry (lobby, waiting lobby, Manage Players) ──
// The 2x4 table is drawn standing up: the bottom row of the real table runs
// down the LEFT side, the top row down the RIGHT side (column 1 at the top),
// the left end seat sits at the TOP and the right end seat at the BOTTOM.
// This is a 90-degree turn of the real table, so clockwise stays clockwise.
const VT = { W: 300, H: 364, tableX: 130, tableY: 58, tableW: 40, tableH: 242 };
function verticalSeatBox(seat) {
  if (seat.kind === 'end') return { x: 94, y: seat.side === 'left' ? 2 : 310, w: 112, h: 50 };
  return { x: seat.row === 1 ? 10 : 178, y: 58 + seat.col * 62, w: 112, h: 56 };
}
function verticalSeatBoxesForLayout(layout) {
  const g = normalizeTableGrid(layout && layout.grid);
  const boxes = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) if (g[r * 4 + c]) boxes.push(verticalSeatBox({ kind: 'grid', row: r, col: c }));
  tableLayoutEndSeatSides(layout).forEach(side => boxes.push(verticalSeatBox({ kind: 'end', side })));
  return boxes;
}
// Room details the turn numbers depend on (kept fresh by syncTableLayoutFromRoom)
let roomStatusNow = null, roomFirstPlayerId = null, roomPassDirection = null, roomTapFirstNow = null;
// v554: who goes first and which way, as the room says (guests' waiting lobby)
function guestTurnInfo() {
  return { firstId: roomPassDirection === 'none' ? null : roomTapFirstNow || roomTapFirstId || duelWinnerId || null, dir: roomPassDirection || passDirection || 'both' };
}
function currentFirstPlayerId() {
  if (roomStatusNow && roomStatusNow !== 'lobby' && roomFirstPlayerId) return roomFirstPlayerId;
  if (firstPlayerOption === 'duel') return duelWinnerId || null;
  if (firstPlayerOption === 'random') return null; // decided when the game starts
  return tapFirstId || roomTapFirstId || null;
}
// Turn numbers around the table, starting at the 1st player's seat:
// Pass Left (cw) counts clockwise, Pass Right (ccw) counter-clockwise.
// With both directions there is no single order, so only "1st" is marked.
function tableTurnNumbers(layout) {
  const res = { numbers: {}, firstId: null };
  const firstId = currentFirstPlayerId();
  const seq = tableTurnOrder(layout);
  if (!firstId || !seq.includes(firstId)) return res;
  res.firstId = firstId;
  const dir = roomPassDirection || passDirection;
  if (dir !== 'cw' && dir !== 'ccw') return res;
  const start = seq.indexOf(firstId), n = seq.length;
  for (let k = 0; k < n; k++) res.numbers[seq[dir === 'cw' ? (start + k) % n : (start - k + n) % n]] = k + 1;
  return res;
}

export function renderLobbyTable(players, ids) {
  try {
    ids = ids || {};
    const svg = document.getElementById(ids.svg || 'lobby-table-svg');
    if (!svg) { console.error('[renderLobbyTable] svg not found'); return; }
    const list = (players || []).slice();
    const layout = resolveActiveTableLayout();
    if (!list.length && !(layout && layout.template === 'grid')) { svg.innerHTML = ''; return; }
    const CX = 200, CY = 200;
    const AVATAR_R = 26;
    let seatAngles = [];
    let tableRx = 95, tableRy = 55;
    let tableShape = 'round';

    // Custom grid: 2 x 4 editable cells, plus up to two end seats.
    if (layout && layout.template === 'grid' && Array.isArray(layout.grid)) {
      const grid = normalizeTableGrid(layout.grid);
      const mode = tableLayoutEndSeatMode(layout);
      const endSides = tableLayoutEndSeatSides(mode);
      const seats = [];
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
        const cell = r * 4 + c;
        if (grid[cell]) seats.push({ x: c * 50 + 25, y: r * 50 + 25, row: r, col: c, cell, kind: 'grid' });
      }
      endSides.forEach(side => seats.push({ x: side === 'left' ? -25 : 225, y: 50, side, kind: 'end' }));

      const slots = resizeTableSlots(layout.slots, seats.length);
      const byId = Object.fromEntries(list.map(p => [p.id, p]));
      // Drop stale player ids that are no longer in the room.
      slots.forEach((pid, i) => { if (pid && !byId[pid]) slots[i] = null; });
      const seated = new Set(slots.filter(pid => pid && byId[pid]));
      let unseated = list.filter(p => !seated.has(p.id));
      // Auto-populate empty seats (host only): new/remaining players fill free seats.
      let autoChanged = false;
      if (isHost) {
        unseated.slice().forEach(p => {
          let empty = -1;
          if (p.id === myId) {
            // Host defaults to a bottom-row seat when available
            empty = slots.findIndex((v, i) => i < seats.length && !v && seats[i] && seats[i].row === 1);
          }
          if (empty < 0) empty = slots.findIndex((v, i) => i < seats.length && !v);
          if (empty >= 0) { slots[empty] = p.id; seated.add(p.id); autoChanged = true; }
        });
        unseated = list.filter(p => !seated.has(p.id));
      }
      layout.slots = slots;
      window._tableLayout = layout;
      if (autoChanged && db && roomCode) persistTableLayout(layout);
      const wrap = document.getElementById(ids.wrap || 'lobby-wheel-wrap');
      // Drawn standing up (long sides down the screen) so seats are big on a phone.
      svg.setAttribute('viewBox', '0 0 ' + VT.W + ' ' + VT.H);
      if (wrap) wrap.style.aspectRatio = VT.W + ' / ' + VT.H;
      const turn = tableTurnNumbers(layout);
      let content = '<rect x="' + VT.tableX + '" y="' + VT.tableY + '" width="' + VT.tableW + '" height="' + VT.tableH + '" rx="10" ry="10" fill="rgba(var(--accent-rgb),0.14)" stroke="rgba(var(--accent-rgb),0.45)" stroke-width="1.5"/>';
      const placeholder = (box, onclick) => {
        let g = '<g class="lobby-grid-empty" onclick="' + onclick + '" style="cursor:pointer;touch-action:manipulation;">';
        g += '<rect x="' + box.x + '" y="' + box.y + '" width="' + box.w + '" height="' + box.h + '" rx="8" ry="8" fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.18)" stroke-width="1" stroke-dasharray="5 4"/>';
        g += '<text x="' + (box.x + box.w / 2) + '" y="' + (box.y + box.h / 2) + '" text-anchor="middle" dominant-baseline="central" fill="rgba(255,255,255,0.35)" font-family="Inter,sans-serif" font-size="18" font-weight="800" style="pointer-events:none;">+</text>';
        return g + '</g>';
      };
      const seatSvg = (box, i, p, onclick) => {
        const color = p ? (p.color || '#7c5cbf') : 'rgba(var(--accent-rgb),0.22)';
        const first = p && (p.id === tapFirstId || p.id === roomTapFirstId);
        let g = '<g class="table-lobby-seat" data-lobby-table-seat="' + i + '" onpointerdown="lobbyTableSeatPointerDown(event,' + i + ')" onclick="' + onclick + '">';
        g += '<rect x="' + box.x + '" y="' + box.y + '" width="' + box.w + '" height="' + box.h + '" rx="8" ry="8" fill="' + color + '" stroke="' + (first ? '#fff' : (p ? 'rgba(255,255,255,0.45)' : 'rgba(var(--accent-soft-rgb),0.7)')) + '" stroke-width="' + (first ? 3 : 1.5) + '"/>';
        if (!p) {
          g += '<text x="' + (box.x + box.w / 2) + '" y="' + (box.y + box.h / 2) + '" text-anchor="middle" dominant-baseline="central" fill="rgba(255,255,255,0.75)" font-family="Inter,sans-serif" font-size="12" font-weight="700" style="pointer-events:none;">Open seat</text>';
          return g + '</g>';
        }
        const ink = isLightColor(color) ? '#000' : '#fff';
        const ar = box.h >= 56 ? 13 : 11;
        const ax = box.x + box.w / 2, ay = box.y + 4 + ar;
        g += svgAvatar(ax, ay, ar, p.avatar, color);
        const name = p.name || 'Player';
        const maxChars = 12;
        g += '<text x="' + ax + '" y="' + (box.y + box.h - 11) + '" text-anchor="middle" dominant-baseline="central" fill="' + ink + '" font-family="Inter,sans-serif" font-size="12" font-weight="800" style="pointer-events:none;">' + esc(name.length > maxChars + 1 ? name.substring(0, maxChars) + '…' : name) + '</text>';
        // Turn number (Pass Left/Right) or "1st" marker (both directions)
        const num = turn.numbers[p.id];
        const badge = num != null ? String(num) : (turn.firstId === p.id ? '1st' : '');
        if (badge) {
          const bw = badge.length > 1 ? 24 : 18;
          g += '<rect x="' + (box.x - 5) + '" y="' + (box.y - 6) + '" width="' + bw + '" height="18" rx="9" ry="9" fill="#fff" stroke="rgba(0,0,0,0.25)" stroke-width="1" style="pointer-events:none;"/>';
          g += '<text x="' + (box.x - 5 + bw / 2) + '" y="' + (box.y + 3) + '" text-anchor="middle" dominant-baseline="central" fill="#2a1f45" font-family="Inter,sans-serif" font-size="11" font-weight="900" style="pointer-events:none;">' + badge + '</text>';
        }
        if (first) g += '<text x="' + (ax + ar + 10) + '" y="' + ay + '" text-anchor="middle" dominant-baseline="central" font-size="12" style="pointer-events:none;">👑</text>';
        if (isHost && p.id !== myId) g += '<text x="' + (box.x + box.w - 9) + '" y="' + (box.y + 10) + '" text-anchor="middle" dominant-baseline="central" fill="#ff7777" font-size="15" font-weight="900" style="cursor:pointer;pointer-events:auto;" onclick="event.stopPropagation();kickPlayerLobby(\'' + p.id + '\',\'' + (p.name || 'Player').replace(/'/g, "\\'") + '\')">×</text>';
        return g + '</g>';
      };
      let seatIndex = 0;
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
        const cell = r * 4 + c;
        const box = verticalSeatBox({ kind: 'grid', row: r, col: c });
        if (!grid[cell]) { if (isHost) content += placeholder(box, 'toggleGridCell(' + r + ',' + c + ')'); continue; }
        const i = seatIndex++, pid = slots[i];
        content += seatSvg(box, i, pid ? byId[pid] : null, 'lobbyGridSeatClick(event,' + i + ',' + r + ',' + c + ')');
      }
      endSides.forEach(side => {
        const i = seatIndex++, pid = slots[i];
        content += seatSvg(verticalSeatBox({ kind: 'end', side }), i, pid ? byId[pid] : null, 'lobbyEndSeatClick(event,' + i + ')');
      });
      ['left', 'right'].forEach(side => {
        if (endSides.includes(side) || !isHost) return;
        content += placeholder(verticalSeatBox({ kind: 'end', side }), side === 'left' ? 'toggleLeftEndSeat()' : 'toggleRightEndSeat()');
      });
      if (!seats.length) content += '<text x="' + (VT.W / 2) + '" y="' + (VT.H / 2) + '" text-anchor="middle" dominant-baseline="central" fill="rgba(255,255,255,0.65)" font-family="Inter,sans-serif" font-size="13" font-weight="700">Tap a + to add a seat</text>';
      svg.innerHTML = content;

      const countEl = document.getElementById('lobby-grid-seat-count');
      if (countEl) countEl.style.display = 'none';
      document.querySelectorAll('.lobby-end-mode-btn').forEach(btn => {
        const selected = btn.getAttribute('data-end-mode') === mode;
        btn.classList.toggle('active-ctrl', selected);
        btn.setAttribute('aria-pressed', String(selected));
      });
      renderLobbyTableUnseated(unseated, ids.tray || 'lobby-table-unseated');
      return;
    }
    // Legacy round/square layouts keep their saved seating.
    renderLobbyTableUnseated([], ids.tray || 'lobby-table-unseated');
    if (layout && Array.isArray(layout.slots) && layout.slots.length > 0) {
      const tmpl = TABLE_TEMPLATES[layout.template] || TABLE_TEMPLATES.r4;
      tableRx = tmpl.rx; tableRy = tmpl.ry;
      tableShape = tmpl.shape || 'round';
      const nSlots = tmpl.n || layout.slots.length;
      const slotAngles = [];
      for (let i = 0; i < nSlots; i++) slotAngles.push((i / nSlots) * 360 - 90);
      const slotOf = {};
      layout.slots.forEach((pid, idx) => { if (pid) slotOf[pid] = idx; });
      list.forEach(p => {
        if (slotOf[p.id] != null) { seatAngles.push(slotAngles[slotOf[p.id]]); return; }
        // unassigned: find empty slot
        for (let i = 0; i < nSlots; i++) {
          if (!Object.values(slotOf).includes(i)) { slotOf[p.id] = i; seatAngles.push(slotAngles[i]); return; }
        }
        seatAngles.push((seatAngles.length / list.length) * 360 - 90);
      });
    } else {
      const SEG = 360 / list.length;
      list.forEach((p, i) => seatAngles.push(i * SEG + SEG / 2));
    }
    const myIdx = list.findIndex(p => p.id === myId);
    const myAngle = (myIdx >= 0 && seatAngles[myIdx] != null) ? seatAngles[myIdx] : (seatAngles[0] || 0);
    const rot = 90 - myAngle;
    let content = '';
    if (tableShape === 'square') {
      const w = tableRx * 2, h = tableRy * 2;
      const x = CX - tableRx, y = CY - tableRy;
      content += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="18" ry="18" fill="rgba(var(--accent-rgb),0.12)" stroke="rgba(var(--accent-rgb),0.5)" stroke-width="2"/>';
    } else {
      content += '<ellipse cx="' + CX + '" cy="' + CY + '" rx="' + tableRx + '" ry="' + tableRy + '" fill="rgba(var(--accent-rgb),0.12)" stroke="rgba(var(--accent-rgb),0.5)" stroke-width="2"/>';
    }
    list.forEach((p, i) => {
      const ang = (seatAngles[i] + rot) * Math.PI / 180;
      const sx = CX + (tableRx + 55) * Math.cos(ang);
      const sy = CY + (tableRy + 55) * Math.sin(ang);
      const color = p.color || '#7c5cbf';
      const name = p.name || 'Player';
      const initial = (name || '?').charAt(0).toUpperCase();
      const tapHandler = (typeof tapArmed !== 'undefined' && tapArmed && firstPlayerOption === 'spot1') ? ' onclick="lobbyTableTapSeat(\'' + p.id + '\')"' : '';
      const cursor = tapArmed ? 'cursor:pointer;' : '';
      content += '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="' + AVATAR_R + '" fill="' + color + '" stroke="rgba(255,255,255,0.25)" stroke-width="1.5" style="pointer-events:all;' + cursor + '"' + tapHandler + '/>';
      content += svgAvatar(sx, sy, AVATAR_R - 2, p.avatar, color);
      const labelY = sy + AVATAR_R + 14;
      const shortName = name.length > 10 ? name.substring(0, 9) + '\u2026' : name;
      content += '<text x="' + sx.toFixed(1) + '" y="' + labelY.toFixed(1) + '" text-anchor="middle" fill="rgba(255,255,255,0.8)" font-family="Inter,sans-serif" font-size="11" font-weight="700" style="pointer-events:none;">' + esc(shortName) + '</text>';
    });
    const defs = '<defs><filter id="lobbytableglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
    svg.innerHTML = defs + content;
  } catch (e) { console.error('[SideKick] renderLobbyTable error:', e); }
}

// also update the tap-swap callback to re-render lobby view
// (patched: line renderLobbyWheel(localPlayers) -> renderLobbyView(localPlayers))
// Helper: render an avatar (emoji or image) inside an SVG circle at (cx,cy) radius r
export function svgAvatar(cx, cy, r, avatar, color) {
  avatar = avatar || '👤';
  if (isImageAvatar(avatar)) {
    const d = r * 2;
    const x = cx - r, y = cy - r;
    return '<defs><clipPath id="avclip-' + Math.round(cx) + '-' + Math.round(cy) + '"><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"/></clipPath></defs>'
      + '<image href="' + avatar + '" x="' + x + '" y="' + y + '" width="' + d + '" height="' + d + '" clip-path="url(#avclip-' + Math.round(cx) + '-' + Math.round(cy) + ')" preserveAspectRatio="xMidYMid slice"/>';
  }
  return '<text x="' + cx + '" y="' + cy + '" text-anchor="middle" dominant-baseline="central" fill="#fff" font-family="Inter,sans-serif" font-size="' + Math.round(r * 0.7) + '" font-weight="800">' + esc(avatar) + '</text>';
}
export const TABLE_TEMPLATES = {
  // Round
  r3: { name: '3', n: 3, rx: 95, ry: 95, shape: 'round' },
  r4: { name: '4', n: 4, rx: 95, ry: 95, shape: 'round' },
  r5: { name: '5', n: 5, rx: 95, ry: 95, shape: 'round' },
  r6: { name: '6', n: 6, rx: 95, ry: 95, shape: 'round' },
  r7: { name: '7', n: 7, rx: 95, ry: 95, shape: 'round' },
  r8: { name: '8', n: 8, rx: 95, ry: 95, shape: 'round' },
  // Square
  s3: { name: '3', n: 3, rx: 95, ry: 95, shape: 'square' },
  s4: { name: '4', n: 4, rx: 95, ry: 95, shape: 'square' },
  s5: { name: '5', n: 5, rx: 95, ry: 95, shape: 'square' },
  s6: { name: '6', n: 6, rx: 95, ry: 95, shape: 'square' },
  s7: { name: '7', n: 7, rx: 95, ry: 95, shape: 'square' },
  s8: { name: '8', n: 8, rx: 95, ry: 95, shape: 'square' },
  // Custom Grid
  grid: { name: 'Custom Grid', n: 0, rx: 0, ry: 0, shape: 'grid' }
};
const TABLE_GRID_SIZE = 8; // 2 rows x 4 columns
const TABLE_GRID_COLS = 4;
const TABLE_END_MODES = ['off', 'left', 'right', 'both'];

function resolveActiveTableLayout() {
  if (!manageTableActive && roomTableMode !== 'square') return null;
  return window._tableLayout || null;
}

function defaultTableGrid() {
  const grid = new Array(TABLE_GRID_SIZE).fill(false);
  [1, 5].forEach(i => { grid[i] = true; });
  return grid;
}
export function normalizeTableGrid(grid) {
  if (Array.isArray(grid) && grid.length === TABLE_GRID_SIZE) return grid.map(Boolean);
  if (Array.isArray(grid) && grid.length >= 16) {
    // Migrate the published 2x8 layout to the middle four columns of the 2x4 table.
    const next = new Array(TABLE_GRID_SIZE).fill(false);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) next[r * 4 + c] = !!grid[r * 8 + c + 2];
    return next;
  }
  return defaultTableGrid();
}
function tableLayoutEndSeatMode(layout) {
  if (!layout) return 'off';
  if (TABLE_END_MODES.includes(layout.endSeatMode)) return layout.endSeatMode;
  if (typeof layout.endSeatEnabled === 'boolean') {
    return layout.endSeatEnabled ? (layout.endSeatSide === 'right' ? 'right' : 'left') : 'off';
  }
  if (layout.endSeatsEnabled) return 'both';
  const left = !!layout.endLeft, right = !!layout.endRight;
  return left && right ? 'both' : left ? 'left' : right ? 'right' : 'off';
}
export function tableLayoutEndSeatSides(layoutOrMode) {
  const mode = typeof layoutOrMode === 'string' ? layoutOrMode : tableLayoutEndSeatMode(layoutOrMode);
  if (mode === 'both') return ['left', 'right'];
  return (mode === 'left' || mode === 'right') ? [mode] : [];
}
// Backwards-compatible helpers used by older call sites.
function tableLayoutEndSeatSide(layout) { return tableLayoutEndSeatSides(layout)[0] || 'left'; }
function tableLayoutHasEndSeat(layout) { return tableLayoutEndSeatSides(layout).length > 0; }
function tableLayoutHasEndSeats(layout) { return tableLayoutHasEndSeat(layout); }
function tableSeatKeys(grid, mode) {
  const keys = [];
  normalizeTableGrid(grid).forEach((on, i) => { if (on) keys.push('grid:' + i); });
  tableLayoutEndSeatSides(mode).forEach(side => keys.push('end:' + side));
  return keys;
}
function tableSeatCapacity(layout) {
  if (!layout) return null;
  if (layout.template === 'grid') return normalizeTableGrid(layout.grid).filter(Boolean).length + tableLayoutEndSeatSides(layout).length;
  const legacy = TABLE_TEMPLATES[layout.template];
  if (legacy && legacy.shape !== 'grid') return legacy.n || (Array.isArray(layout.slots) ? layout.slots.length : 0);
  return null;
}
export function tableCapacityIssue(playerCount, layout) {
  if (roomTableMode === 'circle') return null;
  const capacity = tableSeatCapacity(layout);
  if (capacity === null || playerCount <= capacity) return null;
  const missing = playerCount - capacity;
  return { capacity, playerCount, missing, message: 'Square table has ' + capacity + ' of ' + playerCount + ' seats. Add ' + missing + ' more seat' + (missing === 1 ? '' : 's') + ' before starting.' };
}
function tableSlotsArray(slots, count) {
  const next = new Array(Math.max(0, count)).fill(null);
  if (Array.isArray(slots)) {
    for (let i = 0; i < Math.min(slots.length, next.length); i++) next[i] = slots[i] || null;
  } else if (slots && typeof slots === 'object') {
    Object.keys(slots).forEach(key => {
      if (/^(0|[1-9]\d*)$/.test(key)) {
        const i = Number(key);
        if (i >= 0 && i < next.length) next[i] = slots[key] || null;
      }
    });
  }
  return next;
}
export function resizeTableSlots(slots, count) { return tableSlotsArray(slots, count); }
function remapTableSlots(oldGrid, oldMode, newGrid, newMode, slots) {
  const oldKeys = tableSeatKeys(oldGrid, oldMode);
  const byKey = new Map(oldKeys.map((key, i) => [key, (slots || [])[i] || null]));
  const oldSides = tableLayoutEndSeatSides(oldMode);
  const newSides = tableLayoutEndSeatSides(newMode);
  let fallbackEnd = null;
  if (oldSides.length === 1 && newSides.length === 1 && oldSides[0] !== newSides[0]) {
    fallbackEnd = byKey.get('end:' + oldSides[0]) || null;
  }
  return tableSeatKeys(newGrid, newMode).map(key => {
    if (key.startsWith('end:')) return byKey.get(key) || fallbackEnd || null;
    return byKey.get(key) || null;
  });
}
function normalizeGridSlotsFromLayout(layout, grid, mode) {
  const rawGrid = Array.isArray(layout && layout.grid) ? layout.grid : [];
  const oldWide = rawGrid.length >= 16;
  const oldGrid = oldWide ? rawGrid.slice(0, 16).map(Boolean) : normalizeTableGrid(rawGrid);
  const oldCols = oldWide ? 8 : 4;
  const oldCells = [];
  for (let i = 0; i < oldGrid.length; i++) if (oldGrid[i]) {
    const r = Math.floor(i / oldCols), c = i % oldCols;
    const newCell = oldWide ? (c >= 2 && c < 6 ? r * 4 + (c - 2) : -1) : i;
    oldCells.push({ newCell });
  }
  const oldMode = tableLayoutEndSeatMode(layout);
  const oldSides = tableLayoutEndSeatSides(oldMode);
  const slots = tableSlotsArray(layout && layout.slots, oldCells.length + oldSides.length);
  const byCell = new Map();
  oldCells.forEach((cell, i) => { if (cell.newCell >= 0) byCell.set(cell.newCell, slots[i] || null); });
  const byEnd = new Map();
  oldSides.forEach((side, i) => byEnd.set(side, slots[oldCells.length + i] || null));
  const next = [];
  normalizeTableGrid(grid).forEach((on, cell) => { if (on) next.push(byCell.get(cell) || null); });
  tableLayoutEndSeatSides(mode).forEach(side => next.push(byEnd.get(side) || null));
  return next;
}
function tableLayoutSlots(layout) {
  if (layout && layout.template === 'grid') {
    const positions = [];
    const grid = normalizeTableGrid(layout.grid);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) if (grid[r * 4 + c]) positions.push({ x: c * 50 + 25, y: r * 50 + 25 });
    tableLayoutEndSeatSides(layout).forEach(side => positions.push({ x: side === 'left' ? -25 : 225, y: 50 }));
    return positions;
  }
  const t = TABLE_TEMPLATES[layout && layout.template] || TABLE_TEMPLATES.r4;
  const n = t.n || (layout && Array.isArray(layout.slots) ? layout.slots.length : 4);
  return Array.from({ length: n }, (_, i) => {
    const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
    return { x: 200 + t.rx * Math.cos(angle), y: 200 + t.ry * Math.sin(angle) };
  });
}
function tableLayoutForFirebase(layout) {
  const saved = { ...layout };
  if (saved.template === 'grid') {
    saved.grid = normalizeTableGrid(saved.grid);
    saved.endSeatMode = tableLayoutEndSeatMode(saved);
    delete saved.endSeatEnabled;
    delete saved.endSeatSide;
    delete saved.endSeatsEnabled;
    delete saved.endLeft;
    delete saved.endRight;
  }
  const count = tableSeatCapacity(saved) || 0;
  saved.slots = resizeTableSlots(saved.slots, count).map(playerId => playerId || '');
  return saved;
}
window.persistTableLayout = persistTableLayout;
function persistTableLayout(layout) {
  if (!db || !roomCode) return;
  update(ref(db, 'rooms/' + roomCode), { tableLayout: tableLayoutForFirebase(layout) })
    .then(() => syncTurnOrderToSeating(layout))
    .catch(e => {
      console.error('[SK] table layout save failed', e);
      if (window.showAlert) window.showAlert('Could not save the table seating. Please try again.');
    });
}
export function orientGridSeatPositions(raw, mySlotIndex) {
  if (!raw.length) return { seats: [], rotation: 0 };
  const ownSeat = raw[mySlotIndex] || raw[0];
  // Keep the square grid horizontal for grid-seat players: top-row viewers
  // see the table flipped 180 degrees, bottom-row viewers see it as drawn.
  // End seats sit on the horizontal midline, so they get a 90-degree
  // rotation and a vertical table.
  let rotation = 0;
  if (ownSeat.y < 190) rotation = Math.PI;
  else if (ownSeat.y > 210) rotation = 0;
  else rotation = ownSeat.x >= 200 ? Math.PI / 2 : -Math.PI / 2;
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  return {
    rotation,
    seats: raw.map(p => {
      const x = p.x - 200, y = p.y - 200;
      return { x: 200 + x * cos - y * sin, y: 200 + x * sin + y * cos };
    })
  };
}
export function ensureGridTableLayout() {
  const current = window._tableLayout || null;
  if (current && current.template === 'grid') {
    const grid = normalizeTableGrid(current.grid);
    const mode = tableLayoutEndSeatMode(current);
    current.slots = normalizeGridSlotsFromLayout(current, grid, mode);
    current.grid = grid;
    current.endSeatMode = mode;
    current.hostPlayerId = current.hostPlayerId || myId || null;
    delete current.endSeatEnabled;
    delete current.endSeatSide;
    delete current.endSeatsEnabled;
    delete current.endLeft;
    delete current.endRight;
    window._tableLayout = current;
    return current;
  }
  const grid = defaultTableGrid();
  const mode = 'off';
  const layout = {
    template: 'grid', grid, endSeatMode: mode,
    hostPlayerId: myId || null,
    slots: resizeTableSlots(null, grid.filter(Boolean).length + tableLayoutEndSeatSides(mode).length)
  };
  window._tableLayout = layout;
  return layout;
}

window.toggleGridCell = function(row, col) {
  if (!isHost || row < 0 || row > 1 || col < 0 || col > 3) return;
  const layout = ensureGridTableLayout();
  const oldGrid = normalizeTableGrid(layout.grid);
  const mode = tableLayoutEndSeatMode(layout);
  const grid = oldGrid.slice(), i = row * 4 + col;
  grid[i] = !grid[i];
  layout.slots = remapTableSlots(oldGrid, mode, grid, mode, layout.slots);
  layout.grid = grid;
  layout.slots = resizeTableSlots(layout.slots, grid.filter(Boolean).length + tableLayoutEndSeatSides(mode).length);
  window._tableLayout = layout;
  renderLobbyList(localPlayers || []);
  if (manageTableActive) {
    renderLobbyTable(localPlayers || [], { svg: 'mg-table-svg', tray: 'mg-table-unseated', wrap: 'mg-table-wrap' });
  }
  updateStartButton();
  persistTableLayout(layout);
  try { haptic(5); } catch {}
};

window.setTableEndSeatMode = function(mode) {
  if (!isHost || !TABLE_END_MODES.includes(mode)) return;
  const layout = ensureGridTableLayout();
  const grid = normalizeTableGrid(layout.grid);
  const oldMode = tableLayoutEndSeatMode(layout);
  layout.slots = remapTableSlots(grid, oldMode, grid, mode, layout.slots);
  layout.endSeatMode = mode;
  layout.slots = resizeTableSlots(layout.slots, grid.filter(Boolean).length + tableLayoutEndSeatSides(mode).length);
  window._tableLayout = layout;
  renderLobbyList(localPlayers || []);
  if (manageTableActive) {
    renderLobbyTable(localPlayers || [], { svg: 'mg-table-svg', tray: 'mg-table-unseated', wrap: 'mg-table-wrap' });
  }
  updateStartButton();
  persistTableLayout(layout);
  try { haptic(5); } catch {}
};
function toggleEndSeatSide(side) {
  if (!isHost || (side !== 'left' && side !== 'right')) return;
  const layout = ensureGridTableLayout();
  const grid = normalizeTableGrid(layout.grid);
  const oldMode = tableLayoutEndSeatMode(layout);
  const oldSides = tableLayoutEndSeatSides(oldMode);
  const has = oldSides.includes(side);
  let newMode;
  if (side === 'left') {
    newMode = has ? (oldSides.includes('right') ? 'right' : 'off') : (oldSides.includes('right') ? 'both' : 'left');
  } else {
    newMode = has ? (oldSides.includes('left') ? 'left' : 'off') : (oldSides.includes('left') ? 'both' : 'right');
  }
  layout.slots = remapTableSlots(grid, oldMode, grid, newMode, layout.slots);
  layout.endSeatMode = newMode;
  layout.slots = resizeTableSlots(layout.slots, grid.filter(Boolean).length + tableLayoutEndSeatSides(newMode).length);
  window._tableLayout = layout;
  renderLobbyList(localPlayers || []);
  if (manageTableActive) {
    renderLobbyTable(localPlayers || [], { svg: 'mg-table-svg', tray: 'mg-table-unseated', wrap: 'mg-table-wrap' });
  }
  updateStartButton();
  persistTableLayout(layout);
  try { haptic(5); } catch {}
}
window.toggleLeftEndSeat = function() { toggleEndSeatSide('left'); };
window.toggleRightEndSeat = function() { toggleEndSeatSide('right'); };

window.lobbyGridSeatClick = function(event, seatIndex, row, col) {
  const layout = window._tableLayout;
  const playerId = layout && Array.isArray(layout.slots) ? layout.slots[seatIndex] : null;
  if (tapArmed && firstPlayerOption === 'spot1' && playerId) { window.lobbyTableTapSeat(playerId); return; }
  if (isHost && !playerId) window.toggleGridCell(row, col);
};
window.lobbyEndSeatClick = function(event, seatIndex) {
  const layout = window._tableLayout;
  const playerId = layout && Array.isArray(layout.slots) ? layout.slots[seatIndex] : null;
  if (tapArmed && firstPlayerOption === 'spot1' && playerId) { window.lobbyTableTapSeat(playerId); return; }
  if (isHost && !playerId && layout && layout.template === 'grid') {
    const grid = normalizeTableGrid(layout.grid);
    const endSides = tableLayoutEndSeatSides(layout);
    const gridCount = grid.filter(Boolean).length;
    const side = endSides[seatIndex - gridCount];
    if (side) toggleEndSeatSide(side);
  }
};

// ── TURN ORDER FOLLOWS THE SQUARE TABLE ──
// Going "left" (clockwise, +1 in turn order) around the table: bottom row
// right-to-left, the left end, top row left-to-right, the right end, then
// back to the bottom row. A viewer sitting at the table always has their
// left-hand neighbour next in this order.
const TABLE_PERIMETER_KEYS = ['grid:7', 'grid:6', 'grid:5', 'grid:4', 'end:left', 'grid:0', 'grid:1', 'grid:2', 'grid:3', 'end:right'];
export function tableTurnOrder(layout) {
  if (!layout || layout.template !== 'grid') return [];
  const g = normalizeTableGrid(layout.grid), m = tableLayoutEndSeatMode(layout);
  const keys = tableSeatKeys(g, m);
  const slots = resizeTableSlots(layout.slots, keys.length);
  const byKey = new Map(keys.map((k, i) => [k, slots[i] || null]));
  return TABLE_PERIMETER_KEYS.map(k => byKey.get(k)).filter(Boolean);
}
// Seat order rotated so the player who is currently first stays first
// (keeps the numbering stable); anyone without a seat keeps their place
// after the seated players.
function turnOrderFromSeating(orderedIds, seatIds) {
  const seated = seatIds.filter(id => orderedIds.includes(id));
  if (!seated.length) return orderedIds.slice();
  const firstSeated = orderedIds.find(id => seated.includes(id));
  const start = seated.indexOf(firstSeated);
  const cycle = seated.slice(start).concat(seated.slice(0, start));
  return cycle.concat(orderedIds.filter(id => !seated.includes(id)));
}
// Host only, Square rooms only: rewrite each player's `order` so turns go
// around the table the way people sit. The current player keeps the turn
// (activePlayerIndex and the Undo index are moved with them). Done as a
// transaction so a turn pass at the same moment can't be lost.
let _turnOrderSyncBusy = false;
function syncTurnOrderToSeating(layout) {
  if (!isHost || !db || !roomCode || roomTableMode !== 'square') return;
  const seatIds = tableTurnOrder(layout);
  if (!seatIds.length) return;
  const currentIds = (localPlayers || []).map(p => p.id);
  const wanted = turnOrderFromSeating(currentIds, seatIds);
  if (wanted.length === currentIds.length && wanted.every((id, i) => id === currentIds[i])) return;
  if (_turnOrderSyncBusy) return;
  _turnOrderSyncBusy = true;
  runTransaction(ref(db, 'rooms/' + roomCode), room => {
    if (!room || !room.players) return room; // first pass may be empty; Firebase retries with real data
    const ordered = buildOrderedPlayers(room.players).map(p => p.id);
    const next = turnOrderFromSeating(ordered, seatIds);
    if (next.every((id, i) => id === ordered[i])) return; // already in seat order: no write
    const activeId = ordered[room.activePlayerIndex ?? 0];
    next.forEach((id, i) => { room.players[id].order = i; });
    if (activeId && next.includes(activeId)) room.activePlayerIndex = next.indexOf(activeId);
    if (room.previousPlayerId && next.includes(room.previousPlayerId)) room.previousPlayerIndex = next.indexOf(room.previousPlayerId);
    return room;
  }).catch(e => console.error('[SK] table turn order', e))
    .finally(() => { _turnOrderSyncBusy = false; });
}

// In a Square room, swapping two players anywhere (e.g. dragging wedges on
// the Circle view) swaps their seats at the table; turn order then follows
// the seats. Returns false when the room isn't using the Square table.
export function swapTableSeats(idA, idB) {
  if (!isHost || roomTableMode !== 'square') return false;
  const layout = window._tableLayout;
  if (!layout || layout.template !== 'grid' || !Array.isArray(layout.slots)) return false;
  const a = layout.slots.indexOf(idA), b = layout.slots.indexOf(idB);
  if (a < 0 || b < 0) return false;
  layout.slots[a] = idB; layout.slots[b] = idA;
  window._tableLayout = layout;
  persistTableLayout(layout);
  return true;
}

// Players the host's table already knew about (see reconcileTableLayout)
let _seatKnownPlayers = null;
let _seatKnownRoom = null;
// Pick the next seat to switch on for a late joiner: finish a half-used
// column first, then the column next to the used ones (right side first),
// then any free spot, then the end seats (left, then right).
function nextTableSeatToAdd(grid, mode) {
  const g = normalizeTableGrid(grid);
  const used = [];
  for (let c = 0; c < TABLE_GRID_COLS; c++) if (g[c] || g[4 + c]) used.push(c);
  const off = [];
  for (let i = 0; i < TABLE_GRID_SIZE; i++) if (!g[i]) off.push(i);
  if (off.length) {
    const col = i => i % TABLE_GRID_COLS;
    const minC = used.length ? Math.min(...used) : 1, maxC = used.length ? Math.max(...used) : 1;
    const score = i => {
      const c = col(i);
      if (used.includes(c)) return 0;
      if (c === maxC + 1) return 1;
      if (c === minC - 1) return 2;
      return 3 + Math.min(Math.abs(c - minC), Math.abs(c - maxC));
    };
    off.sort((a, b) => score(a) - score(b) || (b >= 4) - (a >= 4) || a - b);
    return { cell: off[0] };
  }
  const sides = tableLayoutEndSeatSides(mode);
  if (!sides.includes('left')) return { side: 'left', mode: sides.includes('right') ? 'both' : 'left' };
  if (!sides.includes('right')) return { side: 'right', mode: 'both' };
  return null;
}

// v612: a Square table for a saved group (host-presets.js). ids: player ids in turn order, null where an
// invited friend will sit. Turn order follows the seats, so they are filled round the table; the host
// (hostId) gets a bottom seat, as in any other room. at: each id's seat, for seatFriend.
export function tableForSeats(ids, hostId) {
  let g = defaultTableGrid(), m = 'off';
  while (tableSeatKeys(g, m).length < ids.length) {
    const add = nextTableSeatToAdd(g, m);
    if (!add) break;
    if (add.cell != null) g = g.map((on, i) => on || i === add.cell); else m = add.mode;
  }
  const keys = tableSeatKeys(g, m), round = TABLE_PERIMETER_KEYS.filter(k => keys.includes(k));
  const bottom = round.findIndex(k => /^grid:[4-7]$/.test(k)), turn = Math.max(0, bottom) - Math.max(0, ids.indexOf(hostId));
  const at = ids.map((_, i) => round[(((i + turn) % round.length) + round.length) % round.length]);
  const slots = keys.map(k => ids[at.indexOf(k)] || '');
  return { at, layout: { template: 'grid', grid: g, endSeatMode: m, hostPlayerId: hostId, slots } };
}
export const squareRoom = () => roomTableMode === 'square';
// A friend who joined moves to the seat kept for them, if it is still there and free
export function seatFriend(id, key) {
  const layout = window._tableLayout;
  if (!isHost || !squareRoom() || !layout || layout.template !== 'grid') return;
  const to = tableSeatKeys(normalizeTableGrid(layout.grid), tableLayoutEndSeatMode(layout)).indexOf(key), from = (layout.slots || []).indexOf(id);
  if (to < 0 || from < 0 || from === to || layout.slots[to]) return;
  layout.slots[to] = id; layout.slots[from] = null;
  persistTableLayout(layout);
}

// Display-only copy of a grid layout with enough seats for every player.
// Used by the in-game Table view so nobody is ever missing from the table,
// even before the host's seating has synced or in a Circle room where a
// player picked Table. Players already seated keep their seats; the rest
// fill empty seats, then extra seats are added. Nothing is saved.
export function tableLayoutWithSeatsFor(layout, players) {
  if (!layout || layout.template !== 'grid' || !Array.isArray(players)) return layout;
  let g = normalizeTableGrid(layout.grid), m = tableLayoutEndSeatMode(layout);
  let slots = resizeTableSlots(layout.slots, tableSeatKeys(g, m).length);
  const ids = new Set(players.map(p => p.id));
  slots = slots.map(id => (id && ids.has(id)) ? id : null);
  const seated = new Set(slots.filter(Boolean));
  for (const p of players) {
    if (seated.has(p.id)) continue;
    let idx = slots.indexOf(null);
    if (idx < 0) {
      const add = nextTableSeatToAdd(g, m);
      if (!add) break;
      const ng = add.cell != null ? g.map((on, i) => on || i === add.cell) : g;
      const nm = add.mode || m;
      slots = remapTableSlots(g, m, ng, nm, slots);
      g = ng; m = nm;
      idx = tableSeatKeys(g, m).indexOf(add.cell != null ? 'grid:' + add.cell : 'end:' + add.side);
    }
    if (idx < 0) break;
    slots[idx] = p.id; seated.add(p.id);
  }
  return { ...layout, grid: g, endSeatMode: m, slots };
}

// v540: rooms start on the Square table. The host's phone switches a room it is
// seeing in the lobby for the first time (still Circle) to Square once; after
// that the host's own pick (Choose your table) stands. Guests follow the room's
// tableMode, so their waiting lobby shows Square too.
const SQUARE_DONE_KEY = 'sk_square_default_room';
function maybeDefaultSquare(room, mode) {
  if (!isHost || !roomCode || !room || mode === 'square') return;
  if (room.status && room.status !== 'lobby') return;
  let done = '';
  try { done = localStorage.getItem(SQUARE_DONE_KEY) || ''; } catch {}
  if (done === roomCode) return;
  try { localStorage.setItem(SQUARE_DONE_KEY, roomCode); } catch {}
  setTimeout(() => {
    try { if (window.selectLobbyTableType) window.selectLobbyTableType('square'); } catch (e) { console.error('[SK] square default', e); }
  }, 0);
}
export function markTableShapeChosen() { try { if (roomCode) localStorage.setItem(SQUARE_DONE_KEY, roomCode); } catch {} }
export function syncTableLayoutFromRoom(room) {
  const mode = room && (room.tableMode === 'circle' || room.tableMode === 'square')
    ? room.tableMode
    : (room && room.tableLayout && room.tableLayout.template === 'grid' ? 'square' : 'circle');
  applyRoomTableMode(mode);
  roomStatusNow = room ? (room.status || null) : null;
  roomFirstPlayerId = room ? (room.firstPlayerId || null) : null;
  roomPassDirection = room && room.features ? (room.features.turns === false ? 'none' : room.features.passDirection || null) : null;
  roomTapFirstNow = room ? (room.tapFirstId || null) : null;
  try { applyHostDefaultUIMode(mode); } catch (e) { console.error('[SK] default view', e); }
  maybeDefaultSquare(room, mode);
  if (!room || !room.tableLayout) { window._tableLayout = null; return; }
  window._tableLayout = room.tableLayout;
  if (!window._tableLayout.hostPlayerId && room.host) window._tableLayout.hostPlayerId = room.host;
  reconcileTableLayout(room);
}
function reconcileTableLayout(room) {
  const layout = window._tableLayout;
  if (!layout) return;
  const players = Array.isArray(localPlayers) ? localPlayers : [];
  const ids = new Set(players.map(p => p.id));
  let changed = false;
  if (layout.template === 'grid') {
    const grid = normalizeTableGrid(layout.grid);
    const mode = tableLayoutEndSeatMode(layout);
    layout.slots = normalizeGridSlotsFromLayout(layout, grid, mode);
    layout.grid = grid;
    layout.endSeatMode = mode;
    layout.hostPlayerId = layout.hostPlayerId || (room && room.host) || null;
    delete layout.endSeatEnabled;
    delete layout.endSeatSide;
    delete layout.endSeatsEnabled;
    delete layout.endLeft;
    delete layout.endRight;
    layout.slots = resizeTableSlots(layout.slots, grid.filter(Boolean).length + tableLayoutEndSeatSides(mode).length);
    for (let i = 0; i < layout.slots.length; i++) if (layout.slots[i] && !ids.has(layout.slots[i])) { layout.slots[i] = null; changed = true; }
    if (isHost) {
      const topCount = grid.filter((on, i) => i < 4 && on).length;
      const assigned = new Set(layout.slots.filter(Boolean));
      players.forEach(p => {
        if (assigned.has(p.id)) return;
        let empty = -1;
        if (p.id === myId) {
          // Host defaults to a bottom-row seat when available
          empty = layout.slots.findIndex((v, i) => v == null && i >= topCount);
        }
        if (empty < 0) empty = layout.slots.indexOf(null);
        if (empty >= 0) { layout.slots[empty] = p.id; assigned.add(p.id); changed = true; }
      });
      // Players who just joined and found every seat taken get a new seat,
      // so nobody is left off the table. The host can move them afterwards
      // (drag in the lobby or in Manage Players). Players the host already
      // knew about are not re-seated, so removing a seat on purpose sticks.
      const known = (_seatKnownRoom === roomCode) ? _seatKnownPlayers : null;
      let g = grid, m = mode;
      players.forEach(p => {
        if (assigned.has(p.id) || (known && known.has(p.id))) return;
        const add = nextTableSeatToAdd(g, m);
        if (!add) return; // table is at its 10-seat maximum
        const ng = add.cell != null ? g.map((on, i) => on || i === add.cell) : g;
        const nm = add.mode || m;
        const newKey = add.cell != null ? 'grid:' + add.cell : 'end:' + add.side;
        layout.slots = remapTableSlots(g, m, ng, nm, layout.slots);
        g = ng; m = nm;
        const idx = tableSeatKeys(g, m).indexOf(newKey);
        if (idx >= 0) { layout.slots[idx] = p.id; assigned.add(p.id); changed = true; }
      });
      layout.grid = g;
      layout.endSeatMode = m;
      _seatKnownRoom = roomCode;
      _seatKnownPlayers = new Set(players.map(p => p.id));
    }
  } else {
    layout.slots = resizeTableSlots(layout.slots, tableSeatCapacity(layout) || 0);
    for (let i = 0; i < layout.slots.length; i++) if (layout.slots[i] && !ids.has(layout.slots[i])) { layout.slots[i] = null; changed = true; }
    if (isHost) {
      const assigned = new Set(layout.slots.filter(Boolean));
      players.forEach(p => {
        if (assigned.has(p.id)) return;
        const empty = layout.slots.indexOf(null);
        if (empty >= 0) { layout.slots[empty] = p.id; assigned.add(p.id); changed = true; }
      });
    }
  }
  window._tableLayout = layout;
  if (changed && isHost && db && roomCode) persistTableLayout(layout);
  else if (isHost) syncTurnOrderToSeating(layout);
}

// ── make renderTable use layout when available ──
// (patched below: renderTable checks window._tableLayout)

// ── Phase 3: drag-and-drop in table setup ──
function renderLobbyTableUnseated(players, trayId) {
  const tray = document.getElementById(trayId || 'lobby-table-unseated');
  if (!tray) return;
  tray.innerHTML = '';
  if (!players.length) { tray.style.display = 'none'; return; }
  tray.style.display = 'flex';
  const label = document.createElement('div');
  label.className = 'lobby-table-unseated-label';
  label.textContent = isHost ? 'Drag players to seats' : 'Waiting for host to seat players';
  tray.appendChild(label);
  players.forEach(p => {
    const chip = document.createElement('div');
    chip.className = 'lobby-table-unseated-player';
    chip.innerHTML = avatarHTML(p.avatar || '👤', 22) + '<span>' + esc(p.name || 'Player') + '</span>';
    if (isHost) chip.addEventListener('pointerdown', e => lobbyTablePlayerPointerDown(e, p.id));
    tray.appendChild(chip);
  });
}

let lobbyTableDrag = null;
function beginLobbyTableDrag(e, kind, playerId, seatIndex) {
  try { e.preventDefault(); } catch {}
  const source = e.currentTarget || e.target;
  lobbyTableDrag = {
    kind, playerId, from: seatIndex,
    firstPick: !!(tapArmed && firstPlayerOption === 'spot1'),
    pointerId: e.pointerId,
    x: e.clientX || 0, y: e.clientY || 0,
    moved: false, source
  };
}
function lobbyTablePlayerPointerDown(e, playerId) {
  if (!isHost) return;
  beginLobbyTableDrag(e, 'unseated', playerId, null);
}
window.lobbyTableSeatPointerDown = function(e, seatIndex) {
  const layout = window._tableLayout;
  const slots = layout && Array.isArray(layout.slots) ? resizeTableSlots(layout.slots, tableSeatCapacity(layout)) : [];
  const playerId = slots[seatIndex];
  if (!isHost || !playerId) return;
  beginLobbyTableDrag(e, 'seated', playerId, seatIndex);
};
function lobbyTableSeatAtPoint(clientX, clientY, layout) {
  const svg = document.getElementById(manageTableActive ? 'mg-table-svg' : 'lobby-table-svg');
  if (!svg || !svg.createSVGPoint || !svg.getScreenCTM) return -1;
  try {
    const matrix = svg.getScreenCTM();
    if (!matrix) return -1;
    const point = svg.createSVGPoint();
    point.x = clientX; point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const boxes = verticalSeatBoxesForLayout(layout);
    let best = -1, bestDistance = Infinity;
    boxes.forEach((b, i) => {
      const distance = Math.hypot(b.x + b.w / 2 - local.x, b.y + b.h / 2 - local.y);
      if (distance < bestDistance) { bestDistance = distance; best = i; }
    });
    return bestDistance <= 70 ? best : -1;
  } catch { return -1; }
}
function finishLobbyTableDrag(e) {
  const drag = lobbyTableDrag;
  if (!drag) return;
  if (drag.pointerId != null && e.pointerId != null && drag.pointerId !== e.pointerId) return;
  lobbyTableDrag = null;
  if (drag.source && drag.source.classList) drag.source.classList.remove('lobby-table-dragging');
  const moved = drag.moved || Math.hypot((e.clientX || 0) - drag.x, (e.clientY || 0) - drag.y) > 8;
  if (!moved) {
    if (drag.firstPick) window.lobbyTableTapSeat(drag.playerId);
    return;
  }
  if (!isHost) return;
  const hit = document.elementFromPoint(e.clientX, e.clientY);
  const layout = window._tableLayout;
  if (!layout || layout.template !== 'grid') return;
  const slots = resizeTableSlots(layout.slots, tableSeatCapacity(layout));
  const trayEl = document.getElementById(manageTableActive ? 'mg-table-unseated' : 'lobby-table-unseated');
  const trayRect = trayEl && trayEl.getBoundingClientRect();
  const droppedInTray = !!(trayRect && trayEl.style.display !== 'none' &&
    e.clientX >= trayRect.left && e.clientX <= trayRect.right &&
    e.clientY >= trayRect.top && e.clientY <= trayRect.bottom);
  let changed = false;
  if (droppedInTray) {
    if (drag.kind === 'seated') { slots[drag.from] = null; changed = true; }
  } else {
    let to = lobbyTableSeatAtPoint(e.clientX, e.clientY, layout);
    if (to < 0) {
      const seatEl = hit && hit.closest('[data-lobby-table-seat]');
      if (seatEl) to = Number(seatEl.getAttribute('data-lobby-table-seat'));
    }
    if (Number.isInteger(to) && to >= 0 && to < slots.length) {
      if (drag.kind === 'seated') {
        if (to === drag.from) return;
        const displaced = slots[to];
        slots[to] = drag.playerId;
        slots[drag.from] = displaced || null;
      } else slots[to] = drag.playerId;
      changed = true;
    }
  }
  if (!changed) return;
  layout.slots = slots;
  window._tableLayout = layout;
  if (manageTableActive) {
    renderLobbyTable(localPlayers || [], { svg: 'mg-table-svg', tray: 'mg-table-unseated', wrap: 'mg-table-wrap' });
  } else {
    renderLobbyView(localPlayers || []);
  }
  updateStartButton();
  try { haptic(5); } catch {}
  if (db && roomCode) persistTableLayout(layout);
}
document.addEventListener('pointermove', e => {
  if (!lobbyTableDrag) return;
  if (lobbyTableDrag.pointerId != null && e.pointerId != null && lobbyTableDrag.pointerId !== e.pointerId) return;
  if (Math.hypot((e.clientX || 0) - lobbyTableDrag.x, (e.clientY || 0) - lobbyTableDrag.y) > 8) {
    lobbyTableDrag.moved = true;
    if (lobbyTableDrag.source && lobbyTableDrag.source.classList) lobbyTableDrag.source.classList.add('lobby-table-dragging');
  }
  if (e.cancelable) e.preventDefault();
}, { passive: false });
document.addEventListener('pointerup', finishLobbyTableDrag);
document.addEventListener('pointercancel', e => {
  if (lobbyTableDrag && (lobbyTableDrag.pointerId == null || e.pointerId == null || lobbyTableDrag.pointerId === e.pointerId)) {
    if (lobbyTableDrag.source && lobbyTableDrag.source.classList) lobbyTableDrag.source.classList.remove('lobby-table-dragging');
    lobbyTableDrag = null;
  }
});

// Build SVG arc path for a donut wedge (single closed subpath)
export function wheelArcPath(cx, cy, rIn, rOut, startDeg, endDeg) {
  const s = startDeg * Math.PI / 180;
  const e = endDeg * Math.PI / 180;
  const steps = 40;
  let d = 'M ' + (cx + rOut * Math.cos(s)).toFixed(2) + ',' + (cy + rOut * Math.sin(s)).toFixed(2);
  for (let i = 1; i <= steps; i++) {
    const a = s + (e - s) * (i / steps);
    d += ' L ' + (cx + rOut * Math.cos(a)).toFixed(2) + ',' + (cy + rOut * Math.sin(a)).toFixed(2);
  }
  d += ' L ' + (cx + rIn * Math.cos(e)).toFixed(2) + ',' + (cy + rIn * Math.sin(e)).toFixed(2);
  for (let i = steps - 1; i >= 0; i--) {
    const a = s + (e - s) * (i / steps);
    d += ' L ' + (cx + rIn * Math.cos(a)).toFixed(2) + ',' + (cy + rIn * Math.sin(a)).toFixed(2);
  }
  d += ' Z';
  return d;
}

// Render the wheel for a given context ('active' or 'wait')
export function renderWheel(ctx, players, activePlayerId, myIdParam, passDir, isMyTurn) {
  try {
  const svgId = ctx === 'active' ? 'wheel-svg-active' : 'wheel-svg-wait';
  const centerAvatarId = ctx === 'active' ? 'wheel-center-avatar-active' : 'wheel-center-avatar-wait';
  const centerCircleId = ctx === 'active' ? 'wheel-center-active' : 'wheel-center-wait';
  const dirAreaId = ctx === 'active' ? 'wheel-dir-active' : 'wheel-dir-wait';
  const svg = document.getElementById(svgId);
  const centerAvatar = document.getElementById(centerAvatarId);
  const centerCircle = document.getElementById(centerCircleId);
  const dirArea = document.getElementById(dirAreaId);
  if (!svg || !players || !players.length) return;

  const activePlayer = players.find(p => p.id === activePlayerId);
  if (!activePlayer) return;

  const N = players.length;
  const CX = 200, CY = 200;
  const OUTER_R = 190, INNER_R = 62;
  const GAP_DEG = 0;
  const SEG_DEG = 360 / N;

  // This phone's player is always at the bottom (90 degrees = 6 o'clock in SVG coords)
  const myIdx = players.findIndex(p => p.id === myIdParam);
  const myAngleDeg = (myIdx >= 0 ? myIdx : 0) * SEG_DEG + SEG_DEG / 2;
  const rotationOffset = 90 - myAngleDeg;

  const glowId = 'glow-' + ctx;
  let svgContent = '<defs><filter id="' + glowId + '" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';

  let activeBorderPath = '';
  let activeBorderColor = '';

  players.forEach((p, i) => {
    const isActive = p.id === activePlayerId;
    const isSelf   = p.id === myIdParam;
    const startDeg = rotationOffset + i * SEG_DEG;
    const endDeg   = rotationOffset + (i + 1) * SEG_DEG;
    const nameColor = p.color || '#aaa';
    const displayName = p.name || 'Player';

    const path = wheelArcPath(CX, CY, INNER_R, OUTER_R, startDeg, endDeg);
    const strokeColor = 'rgba(255,255,255,0.18)';
    svgContent += '<path d="' + path + '" fill="#0a0a0f" stroke="' + strokeColor + '" stroke-width="1"/>';

    // Save active player's path for drawing border on top
    if (isActive) {
      activeBorderPath = path;
      activeBorderColor = (nameColor || '').toLowerCase() === '#000000' ? '#ffffff' : nameColor;
    }

    // Truncate long names (max 10 chars)
    let label = displayName;
    if (label.length > 10) label = label.substring(0, 9) + '\u2026';
    const midDeg = rotationOffset + (i + 0.5) * SEG_DEG;
    const midRad = midDeg * Math.PI / 180;
    const labelR = (INNER_R + OUTER_R) / 2;
    const lx = CX + labelR * Math.cos(midRad);
    const ly = CY + labelR * Math.sin(midRad);
    const displayColor = ((nameColor || '').toLowerCase() === '#000000' && isActive) ? '#ffffff' : (isActive ? nameColor : 'rgba(255,255,255,0.8)');
    const fontSize = N > 7 ? 15 : (N > 5 ? 16 : (N > 3 ? 17 : 18));
    const glowFilter = isActive ? ' filter="url(#' + glowId + ')"' : '';
    // Split name into words for multi-line
    const words = label.split(' ');
    if (words.length > 1) {
      const lineH = fontSize + 2;
      const startY = ly - ((words.length - 1) * lineH) / 2;
      svgContent += '<text x="' + lx.toFixed(2) + '" text-anchor="middle" fill="' + displayColor + '" font-family="Inter,sans-serif" font-size="' + fontSize + '" font-weight="700"' + glowFilter + '>';
      words.forEach(function(w, wi) {
        svgContent += '<tspan x="' + lx.toFixed(2) + '" y="' + (startY + wi * lineH).toFixed(2) + '">' + esc(w) + '</tspan>';
      });
      svgContent += '</text>';
    } else {
      svgContent += '<text x="' + lx.toFixed(2) + '" y="' + ly.toFixed(2) + '" text-anchor="middle" dominant-baseline="central" fill="' + displayColor + '" font-family="Inter,sans-serif" font-size="' + fontSize + '" font-weight="700"' + glowFilter + '>' + esc(label) + '</text>';
    }
    // Red cross overlay for skipped/knocked-out players
    if (p.knockedOut) {
      const midCx = CX + labelR * Math.cos(midRad);
      const midCy = CY + labelR * Math.sin(midRad);
      const crossR = 16;
      svgContent += '<line x1="' + (midCx - crossR).toFixed(2) + '" y1="' + (midCy - crossR).toFixed(2) + '" x2="' + (midCx + crossR).toFixed(2) + '" y2="' + (midCy + crossR).toFixed(2) + '" stroke="#ef4444" stroke-width="3" stroke-linecap="round" opacity="0.85"/>';
      svgContent += '<line x1="' + (midCx + crossR).toFixed(2) + '" y1="' + (midCy - crossR).toFixed(2) + '" x2="' + (midCx - crossR).toFixed(2) + '" y2="' + (midCy + crossR).toFixed(2) + '" stroke="#ef4444" stroke-width="3" stroke-linecap="round" opacity="0.85"/>';
    }
  });

  // Draw active player's colored border on top of everything
  if (activeBorderPath) {
    svgContent += '<path d="' + activeBorderPath + '" fill="none" stroke="' + activeBorderColor + '" stroke-width="3"/>';
  }

  svg.innerHTML = svgContent;

  const activeColor = activePlayer.color || '#aaa';
  const centerBorderColor = (activeColor.toLowerCase() === '#000000') ? '#ffffff' : activeColor;
  if (centerCircle) centerCircle.style.borderColor = centerBorderColor;
  if (centerAvatar) {
    setAvatarEl(centerAvatar, activePlayer.avatar || '👤', 40);
  }

  if (dirArea) {
    if (ctx === 'active' && isMyTurn) {
      const nextCW  = players[(players.indexOf(activePlayer) + 1) % N];
      const nextCCW = players[(players.indexOf(activePlayer) - 1 + N) % N];
      if (passDir === 'both' || !passDir) {
        const leftName  = nextCW  ? (nextCW.name || '') : '';
        const rightName = nextCCW ? (nextCCW.name || '') : '';
        dirArea.innerHTML = '<div class="wheel-both-area" id="wheel-tap-both-' + ctx + '">'
          + '<div class="wheel-both-half wheel-both-left"><div class="wheel-both-label">Pass Left</div><div class="wheel-both-arrow">&#8592;</div><div class="wheel-both-player">to ' + esc(leftName) + '</div></div>'
          + '<div class="wheel-both-half wheel-both-right"><div class="wheel-both-label">Pass Right</div><div class="wheel-both-arrow">&#8594;</div><div class="wheel-both-player">to ' + esc(rightName) + '</div></div>'
          + '</div>';
        const tapBoth = document.getElementById('wheel-tap-both-' + ctx);
        if (tapBoth) {
          const ovId = ctx === 'active' ? 'wheel-overlay-active' : 'wheel-overlay-wait';
          const ov = document.getElementById(ovId);
          if (ov) {
            const zL = document.createElement('div');
            zL.className = 'wheel-full-tap-left';
            zL.addEventListener('pointerup', function() { passTurn('left'); });
            ov.appendChild(zL);
            const zR = document.createElement('div');
            zR.className = 'wheel-full-tap-right';
            zR.addEventListener('pointerup', function() { passTurn('right'); });
            ov.appendChild(zR);
          }
        }
      } else {
        const arrow = passDir === 'cw' ? '&#8635;' : '&#8634;';
        const nextP = passDir === 'cw' ? nextCW : nextCCW;
        const nextName = nextP ? (nextP.name || '') : '';
        dirArea.innerHTML = '<div class="wheel-tap-label">It\'s Your Turn</div>'
          + '<div class="wheel-pass-arrow">' + arrow + '</div>'
          + '<div class="wheel-pass-to">Pass to ' + esc(nextName) + '</div>';
        var tapZone = document.createElement('div');
        tapZone.className = 'wheel-tap-zone';
        tapZone.addEventListener('pointerup', function() { passTurnSingle(); });
        dirArea.parentElement.appendChild(tapZone);
      }
    } else {
      dirArea.innerHTML = '';
    }
  }
  } catch(e) { console.error('[SideKick] renderWheel error:', e); }
}

// Clean up old tap zones from wheel overlays
export function clearWheelTapZones(ctx) {
  const ovId = ctx === 'active' ? 'wheel-overlay-active' : 'wheel-overlay-wait';
  const ov = document.getElementById(ovId);
  if (ov) {
    ov.querySelectorAll('.wheel-tap-zone, .wheel-tap-zone-left, .wheel-tap-zone-right, .wheel-full-tap-left, .wheel-full-tap-right').forEach(el => el.remove());
  }
  // Also clear table overlay tap zones
  const tovId = ctx === 'active' ? 'table-overlay-active' : 'table-overlay-wait';
  const tov = document.getElementById(tovId);
  if (tov) {
    tov.querySelectorAll('.wheel-tap-zone, .wheel-full-tap-left, .wheel-full-tap-right').forEach(el => el.remove());
  }
  // Also clear direction area content
  const dirId = ctx === 'active' ? 'wheel-dir-active' : 'wheel-dir-wait';
  const dir = document.getElementById(dirId);
  if (dir) dir.innerHTML = '';
  const tdir = document.getElementById(ctx === 'active' ? 'table-dir-active' : 'table-dir-wait');
  if (tdir) tdir.innerHTML = '';
}
