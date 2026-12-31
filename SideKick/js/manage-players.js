// manage-players.js — Host manage-players panel, skip, kick
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { get, onValue, ref, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { avatarHTML } from './avatars-profile.js';
import { ensureGridTableLayout, renderLobbyTable, squareRoom } from './lobby-table.js';
import { buildOrderedPlayers, renderLobbyWheel } from './lobby-render.js';
import { makeDraggable } from './drag-reorder.js';
import { drawLobbyTable, lobbyTablesOn } from './lobby-tables.js';
import { bindSeatDrag, onSeatClick, seatMoving } from './lobby-v2.js';
import { db, esc, featurePlayerSkipEnabled, isHost, isLightColor, localPlayers, myId, myName, passDirection, roomCode } from './main.js';

// ── HOST MANAGE PLAYERS PANEL ──────────────────
let manageUnsub = null;
let manageViewMode = 'circle';
export let manageTableActive = false;

// v625: the same Circle and Square as on the turn screen (js/lobby-tables.js), in place of the wheel and the
// table below. Those are still drawn, out of sight: the table also seats who has no seat yet. They come back
// together with the earlier lobby (USE_LOBBY_TABLES in lobby-tables.js, or ?lobby=original on one phone).
let mgPlayers = [], mgTurn = 0, mgTurnUnsub = null, mgChosen = false;
function manageBox() {
  let box = document.getElementById('mg-lt');
  if (box) return box;
  const wheel = document.getElementById('mg-wheel-wrap');
  if (!wheel) return null;
  box = document.createElement('div');
  box.id = 'mg-lt';
  wheel.before(box);
  document.getElementById('manage-overlay').classList.add('lt-manage');
  const sub = document.querySelector('#manage-overlay .skc-sub'), square = document.getElementById('mg-view-table');
  if (sub) sub.textContent = 'Tap to edit, drag to swap seats';
  if (square) square.textContent = 'Square';
  bindSeatDrag(box, () => drawManageTable());
  box.addEventListener('click', e => {
    const x = e.target.closest('.lt-x'), p = x && mgPlayers.find(q => q.id === x.dataset.kick);
    if (p) kickPlayer(p.id, p.name || 'Player'); else onSeatClick(e);
  });
  window.addEventListener('resize', () => drawManageTable());
  return box;
}
function drawManageTable(players) {
  if (players) mgPlayers = players;
  const box = lobbyTablesOn() && manageBox(), over = document.getElementById('manage-overlay');
  if (!box || !over.classList.contains('show') || seatMoving()) return;
  const square = manageViewMode === 'table' && !!window._tableLayout && window._tableLayout.template === 'grid', w = box.clientWidth;
  const tall = square ? 516 * w / 362 : mgPlayers.length > 6 ? w * 1.27 : w;
  const active = mgPlayers[mgTurn];
  drawLobbyTable(box, { host: true, manage: true, square, players: mgPlayers, first: active ? active.id : null, high: mgPlayers.length > 7 ? tall : Math.min(tall, Math.max(270, window.innerHeight * 0.56)) /* the card scrolls */ });
}
window.toggleManageView = function(mode) {
  mgChosen = true;
  manageViewMode = mode === 'table' ? 'table' : 'circle';
  manageTableActive = (manageViewMode === 'table');
  if (manageTableActive) {
    try { ensureGridTableLayout(); } catch(e) {}
  }
  const wheelWrap = document.getElementById('mg-wheel-wrap');
  const tableWrap = document.getElementById('mg-table-wrap');
  const circleBtn = document.getElementById('mg-view-circle');
  const tableBtn = document.getElementById('mg-view-table');
  manageTableActive = (manageViewMode === 'table');
  if (wheelWrap) wheelWrap.style.display = manageViewMode === 'circle' ? '' : 'none';
  if (tableWrap) tableWrap.style.display = manageViewMode === 'table' ? '' : 'none';
  if (circleBtn) circleBtn.classList.toggle('active-ctrl', manageViewMode === 'circle');
  if (tableBtn) tableBtn.classList.toggle('active-ctrl', manageViewMode === 'table');
  // Re-render with current players
  const playersRef = ref(db, `rooms/${roomCode}/players`);
  get(playersRef).then(snap => {
    if (!snap.exists()) return;
    const _mgPlayers = buildOrderedPlayers(snap.val());
    const wheelWrap = document.getElementById('mg-wheel-wrap');
    const tableWrap = document.getElementById('mg-table-wrap');
    if (wheelWrap) wheelWrap.style.display = manageViewMode === 'circle' ? '' : 'none';
    if (tableWrap) tableWrap.style.display = manageViewMode === 'table' ? '' : 'none';
    if (manageViewMode === 'table') {
      renderLobbyTable(_mgPlayers, { svg: 'mg-table-svg', tray: 'mg-table-unseated', wrap: 'mg-table-wrap' });
    } else {
      renderLobbyWheel(_mgPlayers, { wrap: 'mg-wheel-wrap', svg: 'mg-wheel-svg', center: 'mg-wheel-center', kicks: 'mg-wheel-kicks' }, { kick: kickPlayer, allowTap: false, minSegs: 1, crowns: false, knockedX: true });
    }
    drawManageTable(_mgPlayers);
    renderManageSkipList(_mgPlayers);
  }).catch(() => {});
};
window.openManagePanel = function() {
  if (!db || !roomCode) return;
  document.getElementById('manage-overlay').classList.add('show');
  if (lobbyTablesOn()) {
    if (!mgChosen) manageViewMode = squareRoom() ? 'table' : 'circle'; // the shape this room plays on
    if (mgTurnUnsub) mgTurnUnsub();
    mgTurnUnsub = onValue(ref(db, `rooms/${roomCode}/activePlayerIndex`), s => { mgTurn = s.val() || 0; drawManageTable(); });
  }
  const wheelWrap = document.getElementById('mg-wheel-wrap');
  const tableWrap = document.getElementById('mg-table-wrap');
  const circleBtn = document.getElementById('mg-view-circle');
  const tableBtn = document.getElementById('mg-view-table');
  if (wheelWrap) wheelWrap.style.display = manageViewMode === 'circle' ? '' : 'none';
  if (tableWrap) tableWrap.style.display = manageViewMode === 'table' ? '' : 'none';
  manageTableActive = (manageViewMode === 'table');
  if (manageTableActive) {
    try { ensureGridTableLayout(); } catch(e) {}
  }
  if (circleBtn) circleBtn.classList.toggle('active-ctrl', manageViewMode === 'circle');
  if (tableBtn) tableBtn.classList.toggle('active-ctrl', manageViewMode === 'table');
  // Subscribe to live updates
  if (manageUnsub) manageUnsub();
  const playersRef = ref(db, `rooms/${roomCode}/players`);
  manageUnsub = onValue(playersRef, snap => {
    if (!snap.exists()) return;
    const _mgPlayers = buildOrderedPlayers(snap.val());
    if (manageViewMode === 'table') {
      renderLobbyTable(_mgPlayers, { svg: 'mg-table-svg', tray: 'mg-table-unseated', wrap: 'mg-table-wrap' });
    } else {
      renderLobbyWheel(_mgPlayers, { wrap: 'mg-wheel-wrap', svg: 'mg-wheel-svg', center: 'mg-wheel-center', kicks: 'mg-wheel-kicks' }, { kick: kickPlayer, allowTap: false, minSegs: 1, crowns: false, knockedX: true });
    }
    drawManageTable(_mgPlayers);
    renderManageSkipList(_mgPlayers);
  });
};

window.closeManagePanel = function() {
  document.getElementById('manage-overlay').classList.remove('show');
  if (manageUnsub) { manageUnsub(); manageUnsub = null; }
  if (mgTurnUnsub) { mgTurnUnsub(); mgTurnUnsub = null; }
  if (isHost) openHostCrownMenu();
};

const ICON = d => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
const EDIT_ICON = ICON('<path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z"/>'), MORE_ICON = ICON('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.4"/>');
function renderManageSkipList(players) {
  const el = document.getElementById('mg-skip-list');
  if (!el) return;
  el.innerHTML = '';
  (players || []).forEach(p => {
    // v574: rows in the card style (host-menus.css)
    const row = document.createElement('div'), name = p.name || 'Player', edits = p.standin || p.id === myId;
    row.className = 'hmx-row' + (p.knockedOut ? ' off' : '');
    // v636: the player opens their card: edit or remove (info-overlays.js)
    const who = document.createElement('button');
    who.type = 'button';
    who.className = 'hmx-who';
    who.setAttribute('aria-label', (edits ? 'Edit ' : 'Options for ') + name);
    who.innerHTML = '<span class="hmx-face" style="background:' + esc(p.color || 'var(--accent)') + '">' + avatarHTML(p.avatar, 32) + '</span><span class="hmx-name">' + esc(name) + (p.knockedOut ? '<span>Skipped</span>' : '') + '</span>' + (edits ? EDIT_ICON : MORE_ICON);
    who.addEventListener('click', () => window.openStandinOverlay(p.id));
    const sb = document.createElement('button');
    sb.type = 'button';
    sb.className = 'hmx-pill' + (p.knockedOut ? ' on' : '');
    sb.textContent = p.knockedOut ? 'Bring back' : 'Skip';
    sb.addEventListener('click', () => togglePlayerSkip(p.id, p.name, p.knockedOut));
    row.appendChild(who);
    row.appendChild(sb);
    el.appendChild(row);
  });
}
// Superseded by renderLobbyWheel + renderManageSkipList above (kept unused for reference)
function renderManageListUnused(players, rawPlayers) {
  const el = document.getElementById('manage-player-list');
  el.innerHTML = '';
  players.forEach((p, i) => {
    const dotColor = p.color || 'var(--accent)';
    const dotText  = p.color && isLightColor(p.color) ? '#000' : '#fff';
    const avatarDotStyle = p.color ? `style="border-color:${p.color};"` : '';
    const isSkipped = p.knockedOut;
    const div = document.createElement('div');
    div.className = 'player-item' + (isSkipped ? ' skipped' : '');
    div.setAttribute('draggable', 'false');
    div.dataset.dragId = p.id;
    div.innerHTML = `
      <div class="player-tile-top">
        <div class="player-num" style="background:${dotColor};color:${dotText};">${i+1}</div>
        <div class="player-avatar-wrap">
          <div class="player-avatar" ${avatarDotStyle}>${avatarHTML(p.avatar || '👤', 24)}</div>
          ${p.id === myId ? '<span class="player-badge host">Host</span>' : ''}
          ${isSkipped ? '<span class="player-badge skipped-badge">Skipped</span>' : ''}
        </div>
      </div>
      <div class="player-name" style="${isSkipped ? 'text-decoration:line-through;opacity:0.5;' : ''}">${esc(p.name)}</div>`;
    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex;gap:0.3rem;justify-content:flex-end;margin-top:0.3rem;';
    const skipBtn = document.createElement('button');
    skipBtn.className = 'manage-skip-btn';
    skipBtn.textContent = isSkipped ? 'Unskip' : 'Skip';
    skipBtn.style.cssText = 'font-size:0.7rem;font-weight:600;color:' + (isSkipped ? '#4ade80' : 'rgba(255,255,255,0.7)') + ';background:transparent;border:1px solid ' + (isSkipped ? 'rgba(74,222,128,0.4)' : 'rgba(255,255,255,0.15)') + ';border-radius:0.4375rem;padding:0.3rem 0.6rem;cursor:pointer;';
    skipBtn.addEventListener('click', (e) => { e.stopPropagation(); togglePlayerSkip(p.id, p.name, p.knockedOut); });
    btnRow.appendChild(skipBtn);
    if (p.id !== myId) {
      if (p.standin) {
        const editBtn = document.createElement('button');
        editBtn.textContent = '✎';
        editBtn.title = 'Edit ' + (p.name || 'Player');
        editBtn.style.cssText = 'font-size:0.7rem;font-weight:600;color:var(--accent-light);background:transparent;border:1px solid rgba(255,255,255,0.15);border-radius:0.4375rem;padding:0.3rem 0.6rem;cursor:pointer;';
        editBtn.addEventListener('click', (e) => { e.stopPropagation(); openStandinOverlay(p.id); });
        btnRow.appendChild(editBtn);
      }
      const kickBtn = document.createElement('button');
      kickBtn.className = 'lobby-kick-btn';
      kickBtn.textContent = '×';
      kickBtn.title = 'Remove ' + p.name;
      kickBtn.addEventListener('click', (e) => { e.stopPropagation(); kickPlayer(p.id, p.name); });
      btnRow.appendChild(kickBtn);
    }
    div.appendChild(btnRow);
    el.appendChild(div);
  });
  makeDraggable(el, async (srcId, destId) => {
    const snap = await get(ref(db, `rooms/${roomCode}/players`));
    if (!snap.exists()) return;
    const ps = buildOrderedPlayers(snap.val());
    const srcIdx  = ps.findIndex(p => p.id === srcId);
    const destIdx = ps.findIndex(p => p.id === destId);
    if (srcIdx < 0 || destIdx < 0) return;
    const updates = {};
    updates[`rooms/${roomCode}/players/${ps[srcIdx].id}/order`] = destIdx;
    updates[`rooms/${roomCode}/players/${ps[destIdx].id}/order`] = srcIdx;
    await update(ref(db), updates);
  });
}

// ── TOGGLE PLAYER SKIP (host or self) ──────────
window.togglePlayerSkip = async function(playerId, playerName, currentlySkipped) {
  if (!db || !roomCode) return;
  const newSkipped = !currentlySkipped;
  // If skipping the active player, advance turn first
  if (newSkipped) {
    const snap = await get(ref(db, `rooms/${roomCode}`));
    if (snap.exists()) {
      const room = snap.val();
      const allPlayers = buildOrderedPlayers(room.players || {});
      const activeIdx = room.activePlayerIndex ?? 0;
      const activePlayer = allPlayers[activeIdx];
      if (activePlayer && activePlayer.id === playerId) {
        const dir = (room.features?.passDirection || passDirection || 'both') === 'ccw' ? 'right' : 'left';
        await passTurn(dir);
      }
    }
  }
  await set(ref(db, `rooms/${roomCode}/players/${playerId}/knockedOut`), newSkipped);
  haptic(10);
};

// ── SELF SKIP (player toggles own skip) ──────
window.toggleSelfSkip = async function() {
  if (!db || !roomCode || !myId || !isHost && !featurePlayerSkipEnabled) return;
  // The host's phone also plays for the stand-in players it created: on one of
  // their turns, Skip means that player, not the host.
  if (isHost) {
    const rs = await get(ref(db, `rooms/${roomCode}`));
    if (rs.exists()) {
      const room = rs.val();
      const all = buildOrderedPlayers(room.players || {});
      const active = all[room.activePlayerIndex ?? 0];
      const rec = active && (room.players || {})[active.id];
      if (active && active.id !== myId && rec && rec.standin) {
        await togglePlayerSkip(active.id, rec.name || active.name, !!rec.knockedOut);
        return;
      }
    }
  }
  const snap = await get(ref(db, `rooms/${roomCode}/players/${myId}`));
  if (!snap.exists()) return;
  const currentlySkipped = !!snap.val().knockedOut;
  await togglePlayerSkip(myId, myName, currentlySkipped);
};

// v636: what removing means for a created player, and for somebody on their own phone
function askRemove(id, name) {
  const p = (localPlayers || []).find(x => x.id === id);
  return showConfirm(p && p.standin ? 'You can add them again with Create Player.' : 'Their phone goes back to Home. They can join again with the room code, as a new player.', { title: 'Remove ' + name + '?', ok: 'Remove', cancel: 'Keep', icon: 'trash', danger: true });
}

// Permanently removes a player from the room. Unlike the temporary
// skip-turn toggle above, this deletes their record entirely — they'd
// need to rejoin with the room code as a new player if they come back.
// If the kicked player was currently active, the turn is advanced first
// using the exact same passTurn() logic the app already uses for normal
// turns, so direction handling can't drift out of sync between the two.
// Only after that does this function recompute activePlayerIndex against
// the player list with the kicked player actually removed.
window.kickPlayer = async function(playerId, playerName) {
  if (!db || !roomCode) return;
  if (!await askRemove(playerId, playerName)) return;

  let snap = await get(ref(db, `rooms/${roomCode}`));
  if (!snap.exists()) return;
  let room = snap.val();
  const allPlayersBefore = buildOrderedPlayers(room.players || {});
  if (allPlayersBefore.length <= 1) {
    showAlert("Can't remove the last player in the room.");
    return;
  }

  const activeIdxBefore = room.activePlayerIndex ?? 0;
  const activePlayerBefore = allPlayersBefore[activeIdxBefore] || allPlayersBefore[0];
  const kickingActivePlayer = activePlayerBefore.id === playerId;

  if (kickingActivePlayer) {
    // Reuse the exact same direction logic the app already uses for a
    // normal turn pass — same mapping passTurnSingle uses (cw -> 'left',
    // ccw -> 'right'); Both mode has no single forced direction, so
    // default to 'left' there, same as the app's own 'both' fallback.
    const dir = (room.features?.passDirection || passDirection || 'both') === 'ccw' ? 'right' : 'left';
    await passTurn(dir);
    // Re-read the room now that passTurn has moved the turn off the
    // player we're about to remove.
    snap = await get(ref(db, `rooms/${roomCode}`));
    if (!snap.exists()) return;
    room = snap.val();
  }

  const allPlayersNow = buildOrderedPlayers(room.players || {});
  const activeIdxNow = room.activePlayerIndex ?? 0;
  const stillActivePlayer = allPlayersNow[activeIdxNow];
  const newActivePlayerId = stillActivePlayer ? stillActivePlayer.id : null;

  const updates = {};
  updates[`rooms/${roomCode}/players/${playerId}`] = null; // delete this player's record
  // The just-kicked player may now be sitting in previousPlayerId (e.g. if
  // passTurn() above just moved off them) — clear it since that ID is
  // about to be deleted and undoTurn() should never resolve to a ghost.
  updates[`rooms/${roomCode}/previousPlayerId`] = null;
  updates[`rooms/${roomCode}/previousPlayerIndex`] = null;

  const allPlayersAfter = allPlayersNow.filter(p => p.id !== playerId);
  const newActiveIdx = newActivePlayerId ? allPlayersAfter.findIndex(p => p.id === newActivePlayerId) : 0;
  updates[`rooms/${roomCode}/activePlayerIndex`] = newActiveIdx === -1 ? 0 : newActiveIdx;

  await update(ref(db), updates);
  return true;
};

// Kick a player from the lobby (no active turn to handle)
window.kickPlayerLobby = async function(playerId, playerName) {
  if (!db || !roomCode) return;
  if (!await askRemove(playerId, playerName)) return;

  const snap = await get(ref(db, `rooms/${roomCode}`));
  if (!snap.exists()) return;
  const room = snap.val();
  const allPlayers = buildOrderedPlayers(room.players || {});
  if (allPlayers.length <= 1) {
    showAlert("Can't remove the last player in the room.");
    return;
  }

  const updates = {};
  updates[`rooms/${roomCode}/players/${playerId}`] = null;
  // Recompute order for remaining players
  const remaining = allPlayers.filter(p => p.id !== playerId);
  remaining.forEach((p, i) => { updates[`rooms/${roomCode}/players/${p.id}/order`] = i; });
  await update(ref(db), updates);
  return true;
};
