// ui-mode.js — UI mode (classic/wheel/table) + in-game table render
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { haptic } from './haptics.js';
import { syncProfileToFirebase } from './profile-sync.js';
import { TABLE_TEMPLATES, ensureGridTableLayout, normalizeTableGrid, orientGridSeatPositions, renderWheel, resizeTableSlots, svgAvatar, tableLayoutEndSeatSides, tableLayoutWithSeatsFor } from './lobby-table.js';
import { currentUser, esc, localPlayers, myId, passDirection, set_uiMode, uiMode } from './main.js';
import { clearGameDial, dialOn, renderGameDial } from './turn-dial.js';
import { clearGameSquare, renderGameSquare, sqOn } from './square-table.js';

window.openUIModeMenu = function(anchor) {
  const menu = document.getElementById('ui-mode-menu');
  if (!menu) return;
  const btn = anchor || document.activeElement;
  let top = 60, right = 12;
  if (btn && btn.getBoundingClientRect) {
    const r = btn.getBoundingClientRect();
    right = Math.max(8, window.innerWidth - r.right);
    menu.style.visibility = 'hidden';
    menu.style.top = '0px';
    menu.classList.add('show');
    const mh = menu.offsetHeight || 150;
    menu.classList.remove('show');
    menu.style.visibility = '';
    const spaceBelow = window.innerHeight - r.bottom;
    if (spaceBelow >= mh + 12) top = Math.max(8, r.bottom + 6);
    else top = Math.max(8, r.top - mh - 6);
  }
  menu.style.top = top + 'px';
  menu.style.right = right + 'px';
  menu.style.left = 'auto';
  menu.classList.add('show');
  menu.querySelectorAll('.sound-mode-opt').forEach(o => {
    o.classList.toggle('active', o.getAttribute('data-mode') === uiMode);
  });
  setTimeout(() => {
    const closer = (ev) => {
      if (!menu.contains(ev.target)) { menu.classList.remove('show'); document.removeEventListener('click', closer, true); document.removeEventListener('touchstart', closer, true); }
    };
    document.addEventListener('click', closer, true);
    document.addEventListener('touchstart', closer, true);
  }, 0);
  try { haptic(5); } catch {}
};
// reset orientation state when leaving game
window.setUIMode = function(mode) {
  if (mode !== 'classic' && mode !== 'wheel' && mode !== 'table') return;
  set_uiMode(mode);
  markUIModeChosen();
  if (mode === 'table') {
    try { ensureGridTableLayout(); window._tableLayout = window._tableLayout || ensureGridTableLayout(); } catch(e) {}
  }
  try { localStorage.setItem('sk_ui_mode', mode); } catch {}
  // Sync to Firebase if logged in
  try { if (typeof currentUser !== 'undefined' && currentUser && currentUser.uid && typeof syncProfileToFirebase === 'function') syncProfileToFirebase(currentUser.uid, { uiMode: mode, uiModeChosen: true }); } catch {}
  const menu = document.getElementById('ui-mode-menu');
  if (menu) menu.classList.remove('show');
  applyUIMode();
  if (uiMode !== 'classic' && window._currentActivePlayerId && localPlayers && localPlayers.length && myId) {
    try {
      var dir = passDirection || 'both';
      var isAct = document.getElementById('screen-active') && document.getElementById('screen-active').classList.contains('active');
      var isWait = document.getElementById('screen-waiting') && document.getElementById('screen-waiting').classList.contains('active');
      if (isAct) renderCurrentUI('active', localPlayers, window._currentActivePlayerId, myId, dir, true);
      else if (isWait) renderCurrentUI('wait', localPlayers, window._currentActivePlayerId, myId, dir, false);
    } catch(e) { console.error('[SK] ui render:', e); }
  }
  try { haptic(5); } catch {}
};
window.toggleUIMode = function() { openUIModeMenu(); };

// ── Which view a player sees in-game ──
// A player who has never picked a view follows the host's table choice
// (Square -> Table, Circle -> Circle). Once they pick one with the UI button,
// that choice is remembered on this device (and in their profile if signed in)
// and wins over whatever the host chooses.
const UI_CHOSEN_KEY = 'sk_ui_mode_chosen';
export function hasChosenUIMode() {
  try {
    const v = localStorage.getItem(UI_CHOSEN_KEY);
    if (v !== null) return v === '1';
    // Older installs: Circle was the default, so only a saved Table/UI(classic)
    // view is known to be a deliberate pick.
    const saved = localStorage.getItem('sk_ui_mode');
    const chosen = saved === 'table' || saved === 'classic';
    localStorage.setItem(UI_CHOSEN_KEY, chosen ? '1' : '0');
    return chosen;
  } catch { return false; }
}
export function markUIModeChosen() {
  try { localStorage.setItem(UI_CHOSEN_KEY, '1'); } catch {}
}
export function applyHostDefaultUIMode(roomTableMode) {
  if (hasChosenUIMode()) return;
  const mode = roomTableMode === 'square' ? 'table' : 'wheel';
  if (uiMode === mode) return;
  set_uiMode(mode); // not saved: it is the host's default, not the player's pick
  try { applyUIMode(); } catch {}
}
export function applyUIMode() {
  try {
    const ab = document.getElementById('active-ui-btn');
    const wb = document.getElementById('active-ui-btn-wait');
    const label = uiMode === 'classic' ? 'UI' : (uiMode === 'wheel' ? 'Circle' : 'Table');
    if (ab) ab.textContent = label;
    if (wb) wb.textContent = label;

    const isWheel = uiMode === 'wheel';
    const isTable = uiMode === 'table';
    const isClassic = uiMode === 'classic';

    // Active screen classic buttons
    const btnL = document.getElementById('btn-left');
    const btnR = document.getElementById('btn-right');
    const divd = document.getElementById('active-divider');
    const actC = document.getElementById('active-center');
    const tapB = document.getElementById('pass-tap-btn');
    const showBoth = isClassic ? (!passDirection || passDirection === 'both') : false;
    const showTap  = isClassic ? (!!passDirection && passDirection !== 'both') : false;
    if (btnL) btnL.style.display = showBoth ? '' : 'none';
    if (btnR) btnR.style.display = showBoth ? '' : 'none';
    if (divd) divd.style.display = showBoth ? '' : 'none';
    if (actC) actC.style.display = showBoth ? '' : 'none';
    if (tapB) tapB.style.display = showTap ? '' : 'none';

    // Table overlays
    if (isTable && !(window._tableLayout && window._tableLayout.template === 'grid')) {
      try { window._tableLayout = ensureGridTableLayout(); } catch(e) {}
    }
    const _layout = (typeof window._tableLayout !== 'undefined') ? window._tableLayout : null;
    const _tableViable = !!(_layout && _layout.template === 'grid' && Array.isArray(_layout.grid));
    const isTableViable = isTable && _tableViable;
    const tOvA = document.getElementById('table-overlay-active');
    const tOvW = document.getElementById('table-overlay-wait');
    if (tOvA) tOvA.classList.toggle('visible', isTableViable);
    if (tOvW) tOvW.classList.toggle('visible', isTableViable);

    // Wheel overlays
    const showWheel = isWheel || (isTable && !_tableViable);
    const wOvA = document.getElementById('wheel-overlay-active');
    const wOvW = document.getElementById('wheel-overlay-wait');
    if (wOvA) wOvA.classList.toggle('visible', showWheel);
    if (wOvW) wOvW.classList.toggle('visible', showWheel);

    // Hide waiting screen text behind wheel/table overlay
    const waitWrap = document.getElementById('wait-content-wrap');
    if (waitWrap) waitWrap.style.display = (isWheel || isTable) ? 'none' : '';
    if (window.drawTurnTracker) window.drawTurnTracker(); // the v566 look, drawn on top (turn-tracker.js)
  } catch(e) { console.error('[SideKick] applyUIMode error:', e); }
}
export function renderCurrentUI(ctx, players, activePlayerId, myIdParam, passDir, isMyTurn) {
  if (uiMode === 'table' && !(window._tableLayout && window._tableLayout.template === 'grid')) {
    try { window._tableLayout = ensureGridTableLayout(); } catch(e) {}
  }
  const _layout = (typeof window._tableLayout !== 'undefined') ? window._tableLayout : null;
  const _tableViable = _layout && _layout.template === 'grid' && Array.isArray(_layout.grid);
  // v551: the Circle view is the Turn dial (js/turn-dial.js); the classic wheel stays behind dialOn()
  const circle = (c, ps, a, m, d, mine) => { if (dialOn()) renderGameDial(c, ps, a, m, d, mine); else { clearGameDial(c); renderWheel(c, ps, a, m, d, mine); } };
  if (uiMode === 'table' && !_tableViable) {
    circle(ctx, players, activePlayerId, myIdParam, passDir, isMyTurn);
    return;
  }
  if (uiMode === 'wheel') circle(ctx, players, activePlayerId, myIdParam, passDir, isMyTurn);
  else if (uiMode === 'table') renderTable(ctx, players, activePlayerId, myIdParam, passDir, isMyTurn);
}

// Render the table view: players as seat chips around an oval table surface,
// rotated so "you" sit at the bottom. Auto-derived from turn order (no host layout yet).
function renderTable(ctx, players, activePlayerId, myIdParam, passDir, isMyTurn) {
  try {
    const svgId = ctx === 'active' ? 'table-svg-active' : 'table-svg-wait';
    const svg = document.getElementById(svgId);
    if (!svg) { console.error('[renderTable] svg not found', svgId); return; }
    if (!players || !players.length) { console.error('[renderTable] no players'); return; }
    const activePlayer = players.find(p => p.id === activePlayerId);
    if (!activePlayer) { console.error('[renderTable] activePlayer not found', activePlayerId); return; }

    const layout = tableLayoutWithSeatsFor((typeof window._tableLayout !== 'undefined') ? window._tableLayout : null, players);

    // ── v553: the new Square table (js/square-table.js): seat cards around a thin table ──
    if (layout && layout.template === 'grid' && Array.isArray(layout.grid) && sqOn() && renderGameSquare(ctx, players, activePlayerId, myIdParam, passDir, layout)) {
      renderTablePassPanel(ctx, players, activePlayerId, myIdParam, passDir, isMyTurn);
      const ov = document.getElementById(ctx === 'active' ? 'table-overlay-active' : 'table-overlay-wait');
      if (ov) {
        ov.querySelectorAll('.wheel-tap-zone, .wheel-full-tap-left, .wheel-full-tap-right').forEach(el => el.remove());
        if (ctx === 'active' && isMyTurn) {
          if (passDir === 'both' || !passDir) {
            const zL = document.createElement('div'); zL.className = 'wheel-full-tap-left'; zL.addEventListener('pointerup', function() { passTurn('left'); }); ov.appendChild(zL);
            const zR = document.createElement('div'); zR.className = 'wheel-full-tap-right'; zR.addEventListener('pointerup', function() { passTurn('right'); }); ov.appendChild(zR);
          } else {
            const z = document.createElement('div'); z.className = 'wheel-tap-zone'; z.addEventListener('pointerup', function() { passTurnSingle(); }); ov.appendChild(z);
          }
        }
      }
      return;
    }
    clearGameSquare(ctx);
    // ── Grid layout: 2x4 seats plus up to two end seats, rotated for each viewer ──
    if (layout && layout.template === 'grid' && Array.isArray(layout.grid)) {
      const gridSeats = [];
      const grid = normalizeTableGrid(layout.grid);
      const survCols = [];
      for (let c = 0; c < 4; c++) if (grid[c] || grid[4 + c]) survCols.push(c);
      const colMap = new Map(survCols.map((c, i) => [c, i]));
      const emptySeats = [];
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
        const nc = colMap.get(c);
        if (nc == null) continue;
        const x = 113 + nc * 58, y = r * 72 + 164;
        if (grid[r * 4 + c]) gridSeats.push({ x, y });
        else emptySeats.push({ x, y });
      }
      const endSides = tableLayoutEndSeatSides(layout);
      const seatCount = gridSeats.length + endSides.length;
      const slots = resizeTableSlots(layout.slots, seatCount);
      const validIds = new Set(players.map(p => p.id));
      const slotOf = {};
      const occupiedSlots = new Set();
      slots.forEach((pid, i) => {
        if (pid && validIds.has(pid) && slotOf[pid] == null && i < seatCount) {
          slotOf[pid] = i;
          occupiedSlots.add(i);
        }
      });
      players.forEach(p => {
        if (slotOf[p.id] != null) return;
        const empty = slots.findIndex((_, i) => i < seatCount && !occupiedSlots.has(i));
        if (empty >= 0) { slotOf[p.id] = empty; occupiedSlots.add(empty); }
      });
      const K = survCols.length || 1;
      const raw = gridSeats.slice();
      endSides.forEach(side => raw.push({ x: side === 'left' ? 55 : 113 + K * 58, y: 200 }));
      if (!raw.length && !emptySeats.length) { svg.innerHTML = ''; return; }

      const mySlotIdx = myIdParam && slotOf[myIdParam] != null ? slotOf[myIdParam] : 0;
      const orientResult = orientGridSeatPositions(raw.length ? raw : emptySeats, mySlotIdx);
      const rotation = orientResult.rotation;
      const oriented = orientResult.seats;
      const cos = Math.cos(rotation), sin = Math.sin(rotation);
      const rotPt = (pt) => ({ x: 200 + (pt.x - 200) * cos - (pt.y - 200) * sin, y: 200 + (pt.x - 200) * sin + (pt.y - 200) * cos });
      const orientedEmpty = emptySeats.map(rotPt);
      const AVATAR_R = 22;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      oriented.concat(orientedEmpty).forEach(p => {
        minX = Math.min(minX, p.x - AVATAR_R - 8); maxX = Math.max(maxX, p.x + AVATAR_R + 8);
        minY = Math.min(minY, p.y - AVATAR_R - 8); maxY = Math.max(maxY, p.y + AVATAR_R + 8);
      });
      if (!isFinite(minX)) { minX = 188; maxX = 212; minY = 188; maxY = 212; }
      const viewX = minX - 12, viewY = minY - 12;
      const viewW = maxX - minX + 24, viewH = maxY - minY + 24;
      svg.setAttribute('viewBox', viewX + ' ' + viewY + ' ' + viewW + ' ' + viewH);
      let svgContent = '';
      oriented.forEach(p => {
        svgContent += '<rect x="' + (p.x - 24).toFixed(1) + '" y="' + (p.y - 24).toFixed(1) + '" width="48" height="48" rx="5" ry="5" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.25)" stroke-width="1.5"/>';
      });
      orientedEmpty.forEach(p => {
        svgContent += '<rect x="' + (p.x - 24).toFixed(1) + '" y="' + (p.y - 24).toFixed(1) + '" width="48" height="48" rx="5" ry="5" fill="rgba(255,255,255,0.018)" stroke="rgba(255,255,255,0.16)" stroke-width="1" stroke-dasharray="4 3"/>';
      });
      players.forEach(p => {
        const si = slotOf[p.id];
        if (si == null || !oriented[si]) return;
        const { x: sx, y: sy } = oriented[si];
        const color = p.color || '#7c5cbf';
        const name = p.name || 'Player';
        const isActive = p.id === activePlayerId;
        const glow = isActive ? ' filter="url(#tableglow)"' : '';
        svgContent += '<rect x="' + (sx - AVATAR_R).toFixed(1) + '" y="' + (sy - AVATAR_R).toFixed(1) + '" width="' + (AVATAR_R * 2).toFixed(1) + '" height="' + (AVATAR_R * 2).toFixed(1) + '" rx="5" ry="5" fill="' + color + '" stroke="' + (isActive ? '#fff' : 'rgba(255,255,255,0.45)') + '" stroke-width="' + (isActive ? 3 : 1.5) + '"' + glow + '/>';
        svgContent += svgAvatar(sx, sy, AVATAR_R - 5, p.avatar, color);
        const shortName = name.length > 10 ? name.substring(0, 9) + '\u2026' : name;
        svgContent += '<text x="' + sx.toFixed(1) + '" y="' + (sy + AVATAR_R + 14).toFixed(1) + '" text-anchor="middle" fill="' + (isActive ? color : 'rgba(255,255,255,0.8)') + '" font-family="Inter,sans-serif" font-size="11" font-weight="700">' + esc(shortName) + '</text>';

        if (p.knockedOut) {
          const cr = AVATAR_R - 6;
          svgContent += '<line x1="' + (sx-cr) + '" y1="' + (sy-cr) + '" x2="' + (sx+cr) + '" y2="' + (sy+cr) + '" stroke="#ef4444" stroke-width="3" stroke-linecap="round" opacity="0.85"/>';
          svgContent += '<line x1="' + (sx+cr) + '" y1="' + (sy-cr) + '" x2="' + (sx-cr) + '" y2="' + (sy+cr) + '" stroke="#ef4444" stroke-width="3" stroke-linecap="round" opacity="0.85"/>';
        }
      });
      const defs = '<defs><filter id="tableglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
      svg.innerHTML = defs + svgContent;
      renderTablePassPanel(ctx, players, activePlayerId, myIdParam, passDir, isMyTurn);
      const ovId = ctx === 'active' ? 'table-overlay-active' : 'table-overlay-wait';
      const ov = document.getElementById(ovId);
      if (ov) {
        ov.querySelectorAll('.wheel-tap-zone, .wheel-full-tap-left, .wheel-full-tap-right').forEach(el => el.remove());
        if (ctx === 'active' && isMyTurn) {
          if (passDir === 'both' || !passDir) {
            const zL = document.createElement('div'); zL.className = 'wheel-full-tap-left'; zL.addEventListener('pointerup', function() { passTurn('left'); }); ov.appendChild(zL);
            const zR = document.createElement('div'); zR.className = 'wheel-full-tap-right'; zR.addEventListener('pointerup', function() { passTurn('right'); }); ov.appendChild(zR);
          } else {
            const z = document.createElement('div'); z.className = 'wheel-tap-zone'; z.addEventListener('pointerup', function() { passTurnSingle(); }); ov.appendChild(z);
          }
        }
      }
      return;
    }

    const N = players.length;
    const CX = 200, CY = 200;
    const AVATAR_R = 26;

    // ── Determine seat positions (layout-aware) ──
    let seatAngles = [];   // angle (deg) for each player slot, indexed by player order in `players`
    let tableRx = 95, tableRy = 55;
    let tableShape = 'round';
    let seatR = 150;

    if (layout && Array.isArray(layout.slots) && layout.slots.length > 0) {
      const tmpl = TABLE_TEMPLATES[layout.template] || TABLE_TEMPLATES.round4;
      tableRx = tmpl.rx; tableRy = tmpl.ry; seatR = tmpl.rx; // use rx as seat radius
      tableShape = tmpl.shape || 'round';
      const nSlots = tmpl.n;
      // base angle for each slot
      const slotAngles = [];
      for (let i = 0; i < nSlots; i++) slotAngles.push((i / nSlots) * 360 - 90);
      // map playerId -> slot index
      const slotOf = {};
      layout.slots.forEach((pid, idx) => { if (pid) slotOf[pid] = idx; });
      // For each player in `players`, find their slot angle (or auto-assign)
      const assigned = new Set();
      players.forEach(p => {
        if (slotOf[p.id] != null) { assigned.add(p.id); return; }
        // unassigned: find first empty slot
        for (let i = 0; i < nSlots; i++) {
          if (!layout.slots[i] || !players.find(pp => pp.id === layout.slots[i])) {
            // empty slot
            if (layout.slots[i] == null || !players.find(pp => pp.id === layout.slots[i])) {
              // check not already taken
              if (!Object.values(slotOf).includes(i)) {
                slotOf[p.id] = i;
                assigned.add(p.id);
                break;
              }
            }
          }
        }
      });
      // Build seatAngles array aligned with players
      players.forEach(p => {
        const si = slotOf[p.id];
        if (si != null && si < nSlots) seatAngles.push(slotAngles[si]);
        else seatAngles.push(null);
      });
      // Fallback for unassigned: evenly space
      let fallbackIdx = 0;
      players.forEach((p, i) => {
        if (seatAngles[i] == null) {
          // find an unused angle
          seatAngles[i] = (fallbackIdx / players.length) * 360 - 90;
          fallbackIdx++;
        }
      });
    } else {
      // Auto-derived (original behavior)
      const SEG_DEG = 360 / N;
      const myIdx = players.findIndex(p => p.id === myIdParam);
      const myAngleDeg = (myIdx >= 0 ? myIdx : 0) * SEG_DEG + SEG_DEG / 2;
      // we'll compute rotationOffset below using seatAngles
      for (let i = 0; i < N; i++) seatAngles.push(i * SEG_DEG + SEG_DEG / 2);
      tableRx = 95; tableRy = 55; seatR = 150;
    }

    // Rotation so viewer (myIdParam) is at bottom (90 deg)
    const mySeatIdx = players.findIndex(p => p.id === myIdParam);
    const mySeatAngle = (mySeatIdx >= 0 && seatAngles[mySeatIdx] != null) ? seatAngles[mySeatIdx] : (seatAngles[0] || 0);
    const rotationOffset = 90 - mySeatAngle;

    // Table surface radii: use template's if layout, else default oval
    if (!layout || !Array.isArray(layout.slots)) {
      tableRx = 95; tableRy = 55; seatR = 150;
    }

    let svgContent = '';

    players.forEach((p, i) => {
      const isActive = p.id === activePlayerId;
      const isSelf = p.id === myIdParam;
      const baseAngle = seatAngles[i];
      const midDeg = baseAngle + rotationOffset;
      const midRad = midDeg * Math.PI / 180;
      const sx = CX + (tableRx + 55) * Math.cos(midRad);
      const sy = CY + (tableRy + 55) * Math.sin(midRad);
      const color = p.color || '#7c5cbf';
      const name = p.name || 'Player';
      const initial = (name || '?').charAt(0).toUpperCase();
      const glow = isActive ? ' filter="url(#tableglow)"' : '';

      // Avatar circle
      svgContent += '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="' + AVATAR_R + '" fill="' + color + '" stroke="' + (isActive ? '#fff' : 'rgba(255,255,255,0.25)') + '" stroke-width="' + (isActive ? 3 : 1.5) + '"' + glow + '/>';
      // Avatar (image or emoji) instead of initial
      svgContent += svgAvatar(sx, sy, AVATAR_R - 2, p.avatar, color);
      // Name label below avatar
      const labelY = sy + AVATAR_R + 14;
      const displayColor = isActive ? color : 'rgba(255,255,255,0.8)';
      const shortName = name.length > 10 ? name.substring(0, 9) + '\u2026' : name;
      svgContent += '<text x="' + sx.toFixed(1) + '" y="' + labelY.toFixed(1) + '" text-anchor="middle" fill="' + displayColor + '" font-family="Inter,sans-serif" font-size="11" font-weight="700">' + esc(shortName) + '</text>';

      // Active indicator ring
      if (isActive) {
        svgContent += '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="' + (AVATAR_R + 6) + '" fill="none" stroke="' + color + '" stroke-width="2" opacity="0.6"/>';
      }
      // Knocked out cross
      if (p.knockedOut) {
        const cr = AVATAR_R - 6;
        svgContent += '<line x1="' + (sx - cr) + '" y1="' + (sy - cr) + '" x2="' + (sx + cr) + '" y2="' + (sy + cr) + '" stroke="#ef4444" stroke-width="3" stroke-linecap="round" opacity="0.85"/>';
        svgContent += '<line x1="' + (sx + cr) + '" y1="' + (sy - cr) + '" x2="' + (sx - cr) + '" y2="' + (sy + cr) + '" stroke="#ef4444" stroke-width="3" stroke-linecap="round" opacity="0.85"/>';
      }
    });

    // Table surface - round or square based on template shape
    let surfaceSvg = '';
    if (tableShape === 'square') {
      const w = tableRx * 2, h = tableRy * 2;
      const x = CX - tableRx, y = CY - tableRy;
      surfaceSvg = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="18" ry="18" fill="rgba(var(--accent-rgb),0.12)" stroke="rgba(var(--accent-rgb),0.5)" stroke-width="2"/>' +
        '<rect x="' + (x + 12) + '" y="' + (y + 8) + '" width="' + (w - 24) + '" height="' + (h - 16) + '" rx="12" ry="12" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>';
    } else {
      surfaceSvg = '<ellipse cx="' + CX + '" cy="' + CY + '" rx="' + tableRx + '" ry="' + tableRy + '" fill="rgba(var(--accent-rgb),0.12)" stroke="rgba(var(--accent-rgb),0.5)" stroke-width="2"/>' +
        '<ellipse cx="' + CX + '" cy="' + (CY - 6) + '" rx="' + (tableRx - 12) + '" ry="' + (tableRy - 8) + '" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>';
    }
    svgContent = surfaceSvg + svgContent;



    renderTablePassPanel(ctx, players, activePlayerId, myIdParam, passDir, isMyTurn);

    // Tap-to-pass zones (only when it's this player's turn on the active screen)
    const ovId = ctx === 'active' ? 'table-overlay-active' : 'table-overlay-wait';
    const ov = document.getElementById(ovId);
    if (ov) {
      ov.querySelectorAll('.wheel-tap-zone, .wheel-full-tap-left, .wheel-full-tap-right').forEach(el => el.remove());
      if (ctx === 'active' && isMyTurn) {
        if (passDir === 'both' || !passDir) {
          const zL = document.createElement('div');
          zL.className = 'wheel-full-tap-left';
          zL.addEventListener('pointerup', function() { passTurn('left'); });
          ov.appendChild(zL);
          const zR = document.createElement('div');
          zR.className = 'wheel-full-tap-right';
          zR.addEventListener('pointerup', function() { passTurn('right'); });
          ov.appendChild(zR);
        } else {
          const z = document.createElement('div');
          z.className = 'wheel-tap-zone';
          z.addEventListener('pointerup', function() { passTurnSingle(); });
          ov.appendChild(z);
        }
      }
    }
  } catch(e) { console.error('[SideKick] renderTable error:', e); }
}

// Pass Left / Pass Right panel under the table: same markup and styling as the
// Circle view (renderWheel in lobby-table.js), so both UIs look alike.
// Tapping is handled by the full-height tap zones on the table overlay.
function renderTablePassPanel(ctx, players, activePlayerId, myIdParam, passDir, isMyTurn) {
  const dirArea = document.getElementById(ctx === 'active' ? 'table-dir-active' : 'table-dir-wait');
  if (!dirArea) return;
  const activePlayer = players.find(p => p.id === activePlayerId);
  if (!(ctx === 'active' && isMyTurn && activePlayer && (passDir === 'both' || !passDir))) {
    dirArea.innerHTML = '';
    return;
  }
  const N = players.length;
  const idx = players.indexOf(activePlayer);
  const nextCW = players[(idx + 1) % N];
  const nextCCW = players[(idx - 1 + N) % N];
  const leftName = nextCW ? (nextCW.name || '') : '';
  const rightName = nextCCW ? (nextCCW.name || '') : '';
  dirArea.innerHTML = '<div class="wheel-both-area">'
    + '<div class="wheel-both-half wheel-both-left"><div class="wheel-both-label">Pass Left</div><div class="wheel-both-arrow">&#8592;</div><div class="wheel-both-player">to ' + esc(leftName) + '</div></div>'
    + '<div class="wheel-both-half wheel-both-right"><div class="wheel-both-label">Pass Right</div><div class="wheel-both-arrow">&#8594;</div><div class="wheel-both-player">to ' + esc(rightName) + '</div></div>'
    + '</div>';
}
