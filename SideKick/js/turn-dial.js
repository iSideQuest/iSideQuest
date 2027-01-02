// turn-dial.js — the Turn dial (v551): the Circle look in the Player Lobby, the
// guest's waiting lobby and the in-game Circle view.
// Mockup: Design canvas "SideKick – Lobby table concepts", artboard 7.
//
// One coloured slice per player around a ring, the player's face on the ring,
// arrows on the rim for the turn direction, a gold pointer at whoever goes first
// (lobby) or whoever's turn it is (in game), and a round centre card.
// This phone's player always sits at the bottom; the list order runs clockwise
// (bottom → left → top → right), the same as the classic wheel.
//
// TO GO BACK TO THE CLASSIC WHEELS: set USE_TURN_DIAL to false below (or run
// localStorage.setItem('sk_dial_off','1') on one phone). The classic wheel code
// (renderLobbyWheel, renderWheel, the Circle "Seats" look) is untouched.
import { avatarHTML } from './avatars-profile.js';
import { duelWinnerId } from './duel.js';
import { featureTurnsEnabled, firstPlayerOption, myId, passDirection, roomTapFirstId, tapArmed, tapFirstId } from './main.js';

const USE_TURN_DIAL = true;
export const dialOn = () => { try { if (localStorage.getItem('sk_dial_off') === '1') return false; } catch {} return USE_TURN_DIAL; };

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CW_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>';
const CCW_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5"/></svg>';
const BOTH_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 7l-4 5 4 5M16 7l4 5-4 5M4 12h16"/></svg>';
const CROWN = '<svg aria-hidden="true" viewBox="0 0 18 13"><path d="M1 12h16l1-9-5 4-4-6-4 6-5-4z" fill="#f5c451" stroke="#7a5a10" stroke-width="0.8" stroke-linejoin="round"/></svg>';

// v553: long names get a smaller font in the centre so they fit
const longCls = nm => { const l = String(nm || '').length; return l > 11 ? ' xlong' : l > 7 ? ' long' : ''; };
export function dirInfo(dir) {
  if (dir === 'none') return { label: '', icon: '' }; // no turns (v645)
  if (dir === 'cw') return { label: 'Clockwise', icon: CW_ICON };
  if (dir === 'ccw') return { label: 'Counter-clockwise', icon: CCW_ICON };
  return { label: 'Either way', icon: BOTH_ICON };
}
const rad = d => d * Math.PI / 180;
const pt = (r, a) => (50 + r * Math.cos(rad(a))).toFixed(2) + ' ' + (50 + r * Math.sin(rad(a))).toFixed(2);
function slicePath(rIn, rOut, a0, a1) {
  const big = a1 - a0 > 180 ? 1 : 0;
  return 'M' + pt(rOut, a0) + ' A' + rOut + ' ' + rOut + ' 0 ' + big + ' 1 ' + pt(rOut, a1)
    + ' L' + pt(rIn, a1) + ' A' + rIn + ' ' + rIn + ' 0 ' + big + ' 0 ' + pt(rIn, a0) + ' Z';
}
function chevron(r, a, sense) {
  // a small arrow head on the rim at angle a, pointing along the rim
  const rot = a + (sense > 0 ? 90 : -90);
  return '<polygon class="tdial-chev" points="-1.9,-2.9 2.4,0 -1.9,2.9" transform="translate(' + pt(r, a).replace(' ', ',') + ') rotate(' + rot.toFixed(1) + ')"/>';
}
// Viewer first, then the rest in table (clockwise) order
function fromViewer(list, viewerId) {
  const i = list.findIndex(p => p.id === viewerId);
  return i > 0 ? list.slice(i).concat(list.slice(0, i)) : list.slice();
}
export function angleOf(ordered, id) {
  const n = Math.max(ordered.length, 1), i = ordered.findIndex(p => p.id === id);
  return i < 0 ? null : 90 + i * 360 / n;
}
// Turn numbers 1..n starting at `firstId`, following the direction
function turnNumbers(list, firstId, dir) {
  const out = {};
  const n = list.length, s = list.findIndex(p => p.id === firstId);
  if (s < 0) return out;
  const step = dir === 'ccw' ? -1 : 1;
  for (let k = 0; k < n; k++) out[list[((s + step * k) % n + n) % n].id] = k + 1;
  return out;
}

// ── The dial ──
// o: { players (table order), viewerId, focusId (gets the pointer + bright slice),
//      dir, numbers {id: n}, tokenTag 'button'|'div', tokenClass, centerHTML,
//      crownId, nextId }
function dialHTML(o) {
  const list = fromViewer(o.players || [], o.viewerId);
  const n = list.length;
  const SEG = 360 / Math.max(n, 1);
  const GAP = n > 1 ? 0.9 : 0;
  let svg = '';
  list.forEach((p, i) => {
    const a = 90 + i * SEG;
    const on = p.id === o.focusId;
    const col = esc(p.color || '#7c5cbf');
    const cls = 'tdial-slice' + (on ? ' on' : '') + (p.knockedOut ? ' out' : '');
    if (n === 1) svg += '<circle class="' + cls + '" cx="50" cy="50" r="35.7" fill="none" stroke="' + col + '" stroke-width="27"/>';
    else svg += '<path class="' + cls + '" d="' + slicePath(22, 49.3, a - SEG / 2 + GAP, a + SEG / 2 - GAP) + '" fill="' + col + '" stroke="' + col + '"/>';
  });
  if (n > 1 && (o.dir === 'cw' || o.dir === 'ccw')) {
    for (let i = 0; i < n; i++) svg += chevron(49.3, 90 + i * SEG + SEG / 2, o.dir === 'cw' ? 1 : -1);
  }
  const fa = o.focusId ? angleOf(list, o.focusId) : null;
  svg += '<g class="tdial-ptr' + (fa == null ? ' none' : '') + '" style="transform:rotate(' + (fa == null ? 90 : fa) + 'deg)"><polygon points="73.8,50 69.6,47.5 69.6,52.5"/></g>';
  const sizeCls = n >= 9 ? ' tdial-s' : n >= 7 ? ' tdial-m' : '';
  // v553 (Circle A): each name label is as wide as the gap to its neighbours
  const nameW = Math.min(2 * Math.PI * 36 / Math.max(n, 1) * 0.92, 34).toFixed(1);
  let toks = '';
  list.forEach((p, i) => {
    const a = 90 + i * SEG;
    const x = 50 + 36 * Math.cos(rad(a)), y = 50 + 36 * Math.sin(rad(a));
    const self = p.id === o.viewerId;
    const num = o.numbers && o.numbers[p.id];
    const crown = o.crownId && p.id === o.crownId;
    const on = p.id === o.focusId;
    const nm = p.name || 'Player';
    const tag = o.tokenTag || 'div';
    const attrs = tag === 'button'
      ? ' type="button" data-pid="' + esc(p.id) + '" aria-label="' + esc((p.name || 'Player') + (num ? ', turn ' + num : '') + (crown ? ', goes first' : '')) + '"'
      : ' aria-hidden="true"';
    toks += '<' + tag + attrs + ' data-p="' + esc(p.id) + '" class="tdial-tok ' + (o.tokenClass || '') + (on ? ' on' : '') + (self ? ' self' : '') + (crown ? ' first' : '') + (p.knockedOut ? ' out' : '') + (p.id === o.nextId ? ' next' : '') + '" style="left:' + x.toFixed(2) + '%;top:' + y.toFixed(2) + '%;--pc:' + esc(p.color || '#7c5cbf') + ';--nw:' + nameW + 'cqw">'
      + '<span class="tdial-dot lv2-seat-dot" style="background:' + esc(p.color || '#7c5cbf') + '">' + avatarHTML(p.avatar || '👤', 64)
      + (num ? '<span class="tdial-num">' + num + '</span>' : '')
      + (crown ? '<span class="tdial-crown">' + CROWN + '</span>' : '')
      + (p.knockedOut ? '<span class="tdial-x" aria-hidden="true"></span>' : '')
      + '</span><span class="tdial-name">' + esc(nm) + '</span>'
      + (p.id === o.nextId ? '<span class="tdial-next">Next</span>' : '')
      + '</' + tag + '>';
  });
  return '<div class="tdial' + sizeCls + '" data-n="' + n + '">'
    + '<svg class="tdial-svg" viewBox="0 0 100 100" aria-hidden="true">' + svg + '</svg>'
    + toks + '<div class="tdial-center">' + (o.centerHTML || '') + '</div></div>';
}

// ── Lobby (host and guest) ──
export function lobbyFirstId() {
  if (!featureTurnsEnabled) return null; // the host's switch: nobody goes first
  if (firstPlayerOption === 'spot1') return tapFirstId || roomTapFirstId || null;
  if (firstPlayerOption === 'duel') return duelWinnerId || null;
  return tapFirstId || roomTapFirstId || duelWinnerId || null;
}
export function lobbyDialHTML(ps, opt) {
  opt = opt || {};
  const host = !!opt.host;
  const dir = opt.dir || (host && !featureTurnsEnabled ? 'none' : passDirection || 'both');
  const first = dir === 'none' ? null : lobbyFirstId() || opt.firstId || null;
  const fp = first && ps.find(p => p.id === first);
  const d = dirInfo(dir);
  const tapping = host && tapArmed && firstPlayerOption === 'spot1';
  const random = firstPlayerOption === 'random' && !fp;
  let c = dir === 'none' ? '<span class="tdial-big">All at once</span>' : '<span class="tdial-lab">' + (fp ? 'Goes first' : tapping ? 'Tap a player' : random ? 'Random' : 'Who goes first?') + '</span>';
  if (dir !== 'none') c += '<span class="tdial-big' + longCls(fp ? fp.name : '') + '">' + esc(fp ? fp.name || 'Player' : tapping ? 'Who’s 1st?' : random ? 'At start' : '—') + '</span>';
  c += '<span class="tdial-dir' + longCls(d.label) + '">' + d.icon + '<span>' + d.label + '</span></span>';
  return dialHTML({
    players: ps, viewerId: myId, focusId: fp ? fp.id : null, dir,
    numbers: fp ? turnNumbers(ps, fp.id, dir) : null, crownId: fp ? fp.id : null,
    tokenTag: host ? 'button' : 'div', tokenClass: host ? 'lv2-seat' : '', centerHTML: c
  });
}
// Spin the pointer and land on `pick` (the host lobby's Random button, v552).
// done(pickedId) is called once the pointer stops.
export function spinDial(root, ps, done, pickId) {
  const g = root && root.querySelector('.tdial-ptr');
  const list = fromViewer(ps, myId);
  if (!g || list.length < 2) return false;
  const pick = list.find(p => p.id === pickId) || list[Math.floor(Math.random() * list.length)];
  const target = angleOf(list, pick.id);
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  g.classList.remove('none');
  if (reduce) { done(pick.id); return true; }
  const cur = parseFloat((g.style.transform.match(/-?[\d.]+/) || [90])[0]);
  const end = cur + 720 + ((target - cur) % 360 + 360) % 360;
  root.classList.add('spinning');
  g.style.transition = 'transform 1.6s cubic-bezier(.15,.75,.2,1)';
  requestAnimationFrame(() => { g.style.transform = 'rotate(' + end + 'deg)'; });
  setTimeout(() => { root.classList.remove('spinning'); done(pick.id); }, 1700);
  return true;
}

// ── In game: draws into the Circle overlay ('active' or 'wait') ──
export function renderGameDial(ctx, players, activePlayerId, myIdParam, passDir, isMyTurn) {
  try {
    const wrap = document.getElementById(ctx === 'active' ? 'wheel-svg-wrap-active' : 'wheel-svg-wrap-wait')
      || (document.getElementById(ctx === 'active' ? 'wheel-svg-active' : 'wheel-svg-wait') || {}).parentElement;
    if (!wrap || !players || !players.length) return;
    const active = players.find(p => p.id === activePlayerId);
    if (!active) return;
    wrap.classList.add('tdial-host');
    let box = wrap.querySelector(':scope > .tdial-game');
    if (!box) { box = document.createElement('div'); box.className = 'tdial-game'; wrap.appendChild(box); }
    const N = players.length, idx = players.indexOf(active);
    const step = passDir === 'ccw' ? -1 : 1;
    let next = null;
    if (passDir === 'cw' || passDir === 'ccw') {
      for (let k = 1; k < N; k++) { const q = players[((idx + step * k) % N + N) % N]; if (!q.knockedOut) { next = q; break; } }
    }
    const d = dirInfo(passDir || 'both');
    const mine = activePlayerId === myIdParam;
    let c = '<span class="tdial-lab">' + (mine ? 'Your turn' : 'Playing') + '</span>'
      + '<span class="tdial-face" style="background:' + esc(active.color || '#7c5cbf') + '">' + avatarHTML(active.avatar || '👤', 64) + '</span>'
      + '<span class="tdial-big' + longCls(active.name) + '">' + esc(active.name || 'Player') + '</span>'
      + '<span class="tdial-dir' + longCls(next ? 'Next: ' + (next.name || '') : d.label) + '">' + d.icon + '<span>' + (next ? 'Next: ' + esc(next.name || 'Player') : d.label) + '</span></span>';
    box.innerHTML = dialHTML({ players, viewerId: myIdParam, focusId: active.id, dir: passDir || 'both', centerHTML: c, nextId: next ? next.id : null });
    box.firstChild.classList.toggle('mine', mine);
    drawPassArea(ctx, players, active, passDir, isMyTurn);
  } catch (e) { console.error('[SK] turn dial', e); }
}
// Undo the in-game dial (when it is switched off, or another view is chosen)
export function clearGameDial(ctx) {
  const wrap = document.getElementById(ctx === 'active' ? 'wheel-svg-wrap-active' : 'wheel-svg-wrap-wait');
  if (!wrap) return;
  wrap.classList.remove('tdial-host');
  const box = wrap.querySelector(':scope > .tdial-game');
  if (box) box.remove();
}
// Pass panel + tap zones under the dial: same markup and behaviour as the
// classic Circle view (renderWheel in lobby-table.js)
function drawPassArea(ctx, players, active, passDir, isMyTurn) {
  const dirArea = document.getElementById(ctx === 'active' ? 'wheel-dir-active' : 'wheel-dir-wait');
  if (!dirArea) return;
  if (!(ctx === 'active' && isMyTurn)) { dirArea.innerHTML = ''; return; }
  const N = players.length, i = players.indexOf(active);
  const nextCW = players[(i + 1) % N], nextCCW = players[(i - 1 + N) % N];
  const ov = document.getElementById(ctx === 'active' ? 'wheel-overlay-active' : 'wheel-overlay-wait');
  if (passDir === 'both' || !passDir) {
    dirArea.innerHTML = '<div class="wheel-both-area">'
      + '<div class="wheel-both-half wheel-both-left"><div class="wheel-both-label">Pass Left</div><div class="wheel-both-arrow">&#8592;</div><div class="wheel-both-player">to ' + esc(nextCW ? nextCW.name || '' : '') + '</div></div>'
      + '<div class="wheel-both-half wheel-both-right"><div class="wheel-both-label">Pass Right</div><div class="wheel-both-arrow">&#8594;</div><div class="wheel-both-player">to ' + esc(nextCCW ? nextCCW.name || '' : '') + '</div></div></div>';
    if (ov) {
      const zL = document.createElement('div'); zL.className = 'wheel-full-tap-left'; zL.addEventListener('pointerup', () => window.passTurn('left')); ov.appendChild(zL);
      const zR = document.createElement('div'); zR.className = 'wheel-full-tap-right'; zR.addEventListener('pointerup', () => window.passTurn('right')); ov.appendChild(zR);
    }
  } else {
    const nextP = passDir === 'cw' ? nextCW : nextCCW;
    dirArea.innerHTML = '<div class="wheel-tap-label">Tap to pass</div>'
      + '<div class="wheel-pass-arrow">' + (passDir === 'cw' ? '&#8635;' : '&#8634;') + '</div>'
      + '<div class="wheel-pass-to">to ' + esc(nextP ? nextP.name || '' : '') + '</div>';
    const z = document.createElement('div'); z.className = 'wheel-tap-zone'; z.addEventListener('pointerup', () => window.passTurnSingle()); dirArea.parentElement.appendChild(z);
  }
}
