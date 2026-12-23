// lobby-render.js — Lobby list + wheel rendering
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { get, ref, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { isImageAvatar } from './avatars-profile.js';
import { renderLobbyView, swapTableSeats, wheelArcPath } from './lobby-table.js';
import { duelWinnerId } from './duel.js';
import { db, esc, firstPlayerOption, hideFirstOptHint, isHost, isLightColor, localPlayers, myId, rescaleCurrentScreen, roomCode, roomTapFirstId, set_tapArmed, set_tapFirstId, t, tapArmed, tapFirstId, updateStartButton } from './main.js';

// ── HELPERS ──────────────────────────────────────
export function buildOrderedPlayers(players) {
  return Object.entries(players)
    .map(([id, p]) => ({ id, name: p.name, order: p.order ?? 999, joinedAt: p.joinedAt ?? 0, authUid: p.authUid || null, knockedOut: p.knockedOut ?? false, color: p.color ?? null, avatar: p.avatar || '👤', standin: !!p.standin }))
    .sort((a, b) => a.order - b.order || a.joinedAt - b.joinedAt);
}


export function renderLobbyList(players) {
  try {
    renderLobbyView(players || []);
  } catch (e) {
    console.error('[SK] renderLobbyList error:', e);
  }
  // New lobby layout (lobby-v2.js) redraws its parts after the classic render
  try { if (window.__lobbyAfterRender) window.__lobbyAfterRender(); } catch {}
  requestAnimationFrame(rescaleCurrentScreen);
}

async function lobbySwapOrder(srcId, destId) {
  // Square table rooms: turn order follows the seats, so swap seats instead
  if (swapTableSeats(srcId, destId)) return;
  const snap = await get(ref(db, `rooms/${roomCode}/players`));
  if (!snap.exists()) return;
  const ps = buildOrderedPlayers(snap.val());
  const srcIdx = ps.findIndex(p => p.id === srcId);
  const destIdx = ps.findIndex(p => p.id === destId);
  if (srcIdx < 0 || destIdx < 0) return;
  const updates = {};
  // Simple swap: exchange orders of just these two players
  updates[`rooms/${roomCode}/players/${ps[srcIdx].id}/order`] = destIdx;
  updates[`rooms/${roomCode}/players/${ps[destIdx].id}/order`] = srcIdx;
  await update(ref(db), updates);
}

function wrapSvgLines(str, max) {
  const words = String(str || '').split(' ');
  const lines = [];
  let cur = '';
  words.forEach(w => {
    if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur.trim()); cur = w; }
    else cur = cur + ' ' + w;
  });
  if (cur.trim()) lines.push(cur.trim());
  return lines.slice(0, 3);
}

// Circular lobby table: host wedge always at the bottom, more wedges as
// players join, placeholder halves until a 2nd player arrives, invite in
// the center, drag wedges to swap spots (same swap as the old tile list).
export function renderLobbyWheel(players, ids, opts) {
  ids = ids || {};
  opts = opts || {};
  const wrap = document.getElementById(ids.wrap || 'lobby-wheel-wrap');
  const svg = document.getElementById(ids.svg || 'lobby-wheel-svg');
  const center = document.getElementById(ids.center || 'lobby-wheel-center');
  const kicks = document.getElementById(ids.kicks || 'lobby-wheel-kicks');
  if (!wrap || !svg || !center) return;
  const list = (players || []).slice();
  // Cyclic rotation: viewer at the bottom, everyone else follows in table
  // order — so left/right neighbors agree on every screen and turns always
  // advance bottom -> left -> top -> right for all viewers.
  const selfIdx = list.findIndex(p => p.id === myId);
  const ordered = selfIdx >= 0 ? list.slice(selfIdx).concat(list.slice(0, selfIdx)) : list;
  const real = ordered.length;
  const segs = Math.max(real, opts.minSegs || 2);
  const SEG = 360 / segs;
  const off = 90 - SEG / 2;
  const CX = 200, CY = 200, R_OUT = 192, R_IN = 64;
  let cardBorder = '#44445f';
  try {
    const bv = getComputedStyle(document.body).getPropertyValue('--border');
    if (bv && bv.trim()) cardBorder = bv.trim();
  } catch {}
  let defs = '';
  let html = '<circle cx="200" cy="200" r="192" fill="none" stroke="' + cardBorder + '" stroke-width="2"/>';
  let spokes = '';
  for (let b = 0; b < segs; b++) {
    const ba = (off + b * SEG) * Math.PI / 180;
    spokes += '<line x1="' + (CX + R_IN * Math.cos(ba)).toFixed(1) + '" y1="' + (CY + R_IN * Math.sin(ba)).toFixed(1) + '" x2="' + (CX + R_OUT * Math.cos(ba)).toFixed(1) + '" y2="' + (CY + R_OUT * Math.sin(ba)).toFixed(1) + '" stroke="' + cardBorder + '" stroke-width="2"/>';
  }
  for (let i = 0; i < segs; i++) {
    const p = i < real ? ordered[i] : null;
    const s = off + i * SEG, e = off + (i + 1) * SEG;
    const path = wheelArcPath(CX, CY, R_IN, R_OUT, s, e);
    const mid = (s + e) / 2 * Math.PI / 180;
    const lr = (R_IN + R_OUT) / 2;
    const lx = (CX + lr * Math.cos(mid)).toFixed(1);
    const ly = (CY + lr * Math.sin(mid)).toFixed(1);
    if (p) {
      const col = p.color || '#7c5cbf';
      const tapId = tapFirstId || roomTapFirstId;
      const isDuelWinner = !tapId && duelWinnerId && p.id === duelWinnerId;
      const isTapFirst = tapId && p.id === tapId;
      const crowned = opts.crowns === false ? false : (isDuelWinner || isTapFirst);
      let nm = p.name || 'Player';
      if (nm.length > 12) nm = nm.substring(0, 11) + '…';
      const strokeCol = col.toLowerCase() === '#000000' ? '#ffffff' : col;
      const tcol = isLightColor(col) ? '#000' : '#fff';
      const fs = segs > 6 ? 14 : 17;
      const av = p.avatar || '👤';
      const ny = (parseFloat(ly) - 12).toFixed(1);
      const ay = (parseFloat(ly) + 16).toFixed(1);
      html += '<g class="lobby-seg" data-lobby-seg="' + p.id + '">';
      html += '<path d="' + path + '" fill="' + col + '" stroke="' + strokeCol + '" stroke-width="2"/>';
      if (crowned) html += '<text x="' + lx + '" y="' + (parseFloat(ny) - 20).toFixed(1) + '" text-anchor="middle" dominant-baseline="central" font-size="14" fill="' + tcol + '">👑</text>';
      html += '<text x="' + lx + '" y="' + ny + '" text-anchor="middle" dominant-baseline="central" font-size="' + fs + '" font-weight="800" fill="' + tcol + '">' + esc(nm) + '</text>';
      if (isImageAvatar(av)) {
        const cid = 'cliplobby' + String(p.id).replace(/[^a-zA-Z0-9]/g, '');
        defs += '<clipPath id="' + cid + '"><circle cx="' + lx + '" cy="' + ay + '" r="17"/></clipPath>';
        html += '<image x="' + (parseFloat(lx) - 17).toFixed(1) + '" y="' + (parseFloat(ay) - 17).toFixed(1) + '" width="34" height="34" href="' + esc(av) + '" clip-path="url(#' + cid + ')" preserveAspectRatio="xMidYMid slice"/>';
      } else {
        html += '<text x="' + lx + '" y="' + ay + '" text-anchor="middle" dominant-baseline="central" font-size="22" fill="' + tcol + '">' + esc(av) + '</text>';
      }
      if (opts.knockedX && p.knockedOut) {
        const kx = parseFloat(lx), ky = parseFloat(ly);
        html += '<line x1="' + (kx - 13).toFixed(1) + '" y1="' + (ky - 13).toFixed(1) + '" x2="' + (kx + 13).toFixed(1) + '" y2="' + (ky + 13).toFixed(1) + '" stroke="#ef4444" stroke-width="3"/>';
        html += '<line x1="' + (kx + 13).toFixed(1) + '" y1="' + (ky - 13).toFixed(1) + '" x2="' + (kx - 13).toFixed(1) + '" y2="' + (ky + 13).toFixed(1) + '" stroke="#ef4444" stroke-width="3"/>';
      }
      html += '</g>';
    } else {
      const lines = wrapSvgLines(t('needSecondPlayer'), 13);
      html += '<path d="' + path + '" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="2" stroke-dasharray="7 6"/>';
      lines.forEach((ln, li) => {
        const yy = (parseFloat(ly) + (li - (lines.length - 1) / 2) * 20).toFixed(1);
        html += '<text x="' + lx + '" y="' + yy + '" text-anchor="middle" dominant-baseline="central" font-size="14" font-weight="700" fill="rgba(255,255,255,0.55)">' + esc(ln) + '</text>';
      });
    }
  }
  html += spokes;
  if (defs) html = html.replace('stroke-width="2"/>', 'stroke-width="2"/><defs>' + defs + '</defs>');
  svg.innerHTML = html;
  // Center: Invite half (signed-in) and/or Create half (host)
  const canInvite = isHost;
  const canCreate = isHost;
  if (canInvite || canCreate) {
    let ch = '';
    if (canInvite) ch += '<button class="lobby-center-half" data-act="invite"><span style="font-size:1rem;line-height:1;">👥</span><span>Invite<br>Friends</span></button>';
    if (canInvite && canCreate) ch += '<div style="width:70%;height:1px;background:var(--border);flex-shrink:0;"></div>';
    if (canCreate) ch += '<button class="lobby-center-half" data-act="create"><span style="font-size:1rem;line-height:1;">＋</span><span>Create<br>Player</span></button>';
    center.innerHTML = ch;
    const invBtn = center.querySelector('[data-act="invite"]');
    if (invBtn) invBtn.addEventListener('click', () => { openInviteFriendsOverlay(); });
    const creBtn = center.querySelector('[data-act="create"]');
    if (creBtn) creBtn.addEventListener('click', () => { openStandinOverlay(); });
  } else {
    center.innerHTML = '';
  }
  // Kick buttons for host (not self), pinned to each wedge rim
  if (kicks) {
    kicks.innerHTML = '';
    if (isHost) {
      ordered.forEach((p, i) => {
        if (p.id === myId) return;
        const mid = (off + (i + 0.5) * SEG) * Math.PI / 180;
        const rr = 44;
        const x = (50 + rr * Math.cos(mid)).toFixed(2);
        const y = (50 + rr * Math.sin(mid)).toFixed(2);
        const b = document.createElement('button');
        b.className = 'lobby-kick-btn';
        b.style.left = x + '%';
        b.style.top = y + '%';
        b.textContent = '×';
        b.title = 'Remove ' + (p.name || 'Player');
        b.addEventListener('click', (ev) => { ev.stopPropagation(); (opts.kick || kickPlayerLobby)(p.id, p.name); });
        b.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        kicks.appendChild(b);
      });
    }
  }
  // Host-only drag: press a wedge, release on another to swap spots
  if (isHost) {
    svg.querySelectorAll('.lobby-seg').forEach(g => {
      g.addEventListener('pointerdown', (e) => {
        svg._dragId = g.getAttribute('data-lobby-seg');
        svg._downX = e.clientX || 0;
        svg._downY = e.clientY || 0;
        g.classList.add('lobby-seg-drag');
        haptic(5);
      });
    });
    if (!svg._lobbyDragBound) {
      svg._lobbyDragBound = true;
      const clearHi = () => { try { svg.querySelectorAll('.lobby-seg-target').forEach(el => el.classList.remove('lobby-seg-target')); } catch {} };
      const clearDrag = () => { try { svg.querySelectorAll('.lobby-seg-drag').forEach(el => el.classList.remove('lobby-seg-drag')); } catch {} };
      svg.addEventListener('pointermove', (e) => {
        if (!svg._dragId) return;
        clearHi();
        try {
          const el = document.elementFromPoint(e.clientX, e.clientY);
          const tgt = el && el.closest ? el.closest('[data-lobby-seg]') : null;
          if (tgt && tgt.getAttribute('data-lobby-seg') !== svg._dragId) tgt.classList.add('lobby-seg-target');
        } catch {}
      });
      const endDrag = (e) => {
        const src = svg._dragId;
        if (!src) return;
        svg._dragId = null;
        clearDrag();
        clearHi();
        try {
          const pt = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0] : e;
          const el = document.elementFromPoint(pt.clientX, pt.clientY);
          const tgt = el && el.closest ? el.closest('[data-lobby-seg]') : null;
          if (!tgt) return;
          const dest = tgt.getAttribute('data-lobby-seg');
          if (!dest) return;
          const moved = Math.hypot((pt.clientX || 0) - (svg._downX || 0), (pt.clientY || 0) - (svg._downY || 0));
          if (opts.allowTap !== false && moved < 12 && dest === src && firstPlayerOption === 'spot1' && tapArmed) {
            // Tap Player mode (one-shot): crown the tapped wedge, then disarm
            // so later drags can't accidentally switch the pick
            set_tapFirstId(src);
            set_tapArmed(false);
            try { if (db && roomCode) set(ref(db, `rooms/${roomCode}/tapFirstId`), src).catch(() => {}); } catch {}
            haptic(10);
            hideFirstOptHint();
            renderLobbyView(localPlayers);
            updateStartButton();
            return;
          }
          if (dest !== src) lobbySwapOrder(src, dest);
        } catch {}
      };
      svg.addEventListener('pointerup', endDrag);
      svg.addEventListener('pointercancel', () => { svg._dragId = null; clearDrag(); clearHi(); });
    }
  }
}
