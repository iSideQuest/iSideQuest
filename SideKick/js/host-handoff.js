// host-handoff.js — who runs the room, and what happens when that person leaves (v556).
//
//  • rooms/<code>/host is the one source of truth. Every phone compares it with
//    its own player id on each room update (hostTick), so any phone can become
//    the host or stop being it at any moment.
//  • The host taps Exit Room → a sheet: hand over to another player (the next
//    one is picked already) and leave, or end it for everyone. Host Menu →
//    Change Host opens the same sheet without leaving.
//  • The host's phone disappears (battery, closed app, no signal): Firebase
//    writes rooms/<code>/hostAway { id, at } by itself (onDisconnect). After
//    AWAY_MS the other phones offer "Become host"; the first tap wins.
//  • Created (stand-in) players belong to whoever is host, so they move along.
// Styles: css/host-handoff.css (card looks come from sheets.css).
import { get, onDisconnect, onValue, ref, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { isImageAvatar } from './avatars-profile.js';
import { haptic } from './haptics.js';
import { db, enterGuestRoom, enterHostLobby, esc, isHost, localPlayers, myId, nextHostId, roomCode, saveSession, serverNow, set_isHost, set_lastActivePlayerId } from './main.js';

const AWAY_MS = 60 * 1000;        // host gone this long → offer to take over
const ASK_AGAIN_MS = 3 * 60 * 1000; // after "Not now"

const $ = id => document.getElementById(id);
const toast = m => { try { window.showToast(m); } catch {} };
const ICON_X = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

let lastRoom = null, lastCode = null;

// ── On every room update ─────────────────────────
// Returns 'became' / 'lost' when this phone's role just changed, else ''.
export function hostTick(room) {
  if (!room || !room.host || !roomCode || !myId) return '';
  lastRoom = room; lastCode = roomCode;
  const mine = room.host === myId;
  let change = '';
  if (mine && !isHost) {
    set_isHost(true);
    saveSession();
    set_lastActivePlayerId(null); // a created player's turn may now belong to this phone
    change = 'became';
    const left = claimedFrom; claimedFrom = '';
    toast(left ? 'You’re the host now. Skip or remove ' + left + ' in Host Menu → Manage Players.' : 'You’re the host now');
    haptic(30);
  } else if (!mine && isHost) {
    loseHost(room);
    change = 'lost';
  }
  if (mine) startPresence();
  drawAway();
  drawSheetList();
  return change;
}

function loseHost(room) {
  set_isHost(false);
  saveSession();
  stopPresence();
  closeHostSheet();
  ['host-crown-overlay', 'manage-overlay', 'midgame-settings-overlay', 'tools-overlay'].forEach(id => { const el = $(id); if (el) el.classList.remove('show'); });
  const p = room && room.players && room.players[room.host];
  toast((p ? p.name : 'Someone else') + ' is the host now');
  // Lobby and Room Settings are host-only screens
  const s = document.querySelector('.screen.active');
  if (s && (s.id === 'screen-lobby' || s.id === 'screen-create')) enterGuestRoom();
}

// ── Is the host's phone still there? ─────────────
let presence = null; // { code, id, offs: [] }
function startPresence() {
  if (presence && presence.code === roomCode && presence.id === myId) return;
  stopPresence();
  const me = presence = { code: roomCode, id: myId, offs: [] };
  const awayRef = ref(db, `rooms/${me.code}/hostAway`);
  me.awayRef = awayRef;
  me.offs.push(onValue(ref(db, '.info/connected'), async snap => {
    if (snap.val() !== true) return;
    try {
      // While this phone was away someone may have taken over
      const h = await get(ref(db, `rooms/${me.code}/host`));
      if (presence !== me || h.val() !== me.id) return;
      await onDisconnect(awayRef).set({ id: me.id, at: serverTimestamp() });
      if (presence !== me) { onDisconnect(awayRef).cancel().catch(() => {}); return; }
      await runTransaction(awayRef, v => (v && v.id !== me.id) ? undefined : null);
    } catch (e) { console.warn('[SK] host presence', e); }
  }));
  // Room Settings has no room listener of its own: watch the host field here
  me.offs.push(onValue(ref(db, `rooms/${me.code}/host`), async snap => {
    const h = snap.val();
    if (presence !== me || !h || h === me.id || !isHost) return;
    let room = { host: h };
    try { const s = await get(ref(db, `rooms/${me.code}`)); if (s.exists()) room = s.val(); } catch {}
    if (presence === me && isHost) loseHost(room);
  }));
}
export function stopPresence() {
  const me = presence; presence = null;
  if (!me) return;
  me.offs.forEach(f => { try { f(); } catch {} });
  try { onDisconnect(me.awayRef).cancel().catch(() => {}); } catch {}
}
// Call when this phone is out of the room for good
export function leaveHostRole() {
  stopPresence();
  closeHostSheet();
  lastRoom = null; lastCode = null; claimedFrom = '';
  drawAway();
}

// ── "Become host" card on the other phones ───────
let awayTimer = 0, snoozeUntil = 0, claimedFrom = '';
function awayInfo() {
  const r = lastRoom;
  if (!r || !roomCode || lastCode !== roomCode || isHost || !myId || !r.players || !r.players[myId]) return null;
  if (r.status === 'closed') return null;
  const host = r.players[r.host];
  if (!host) return { name: '', due: 0 };                       // the host's player is gone altogether
  if (r.hostAway && r.hostAway.id === r.host) return { name: host.name || 'The host', due: (Number(r.hostAway.at) || 0) + AWAY_MS };
  return null;
}
function drawAway() {
  clearTimeout(awayTimer);
  const a = awayInfo();
  if (!a) snoozeUntil = 0;
  const wait = a ? Math.max(a.due, snoozeUntil) - serverNow() : 0;
  let el = $('host-away-card');
  if (!a || wait > 0) {
    if (el) el.classList.remove('show');
    if (a) awayTimer = setTimeout(drawAway, Math.min(wait + 50, 2e9));
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'host-away-card';
    el.setAttribute('role', 'status');
    el.innerHTML = '<div class="hh-away-text"><strong></strong><span></span></div>'
      + '<div class="hh-away-btns"><button type="button" data-hh="later">Not now</button><button type="button" class="hh-go" data-hh="claim">Become host</button></div>';
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-hh]'); if (!b) return;
      if (b.dataset.hh === 'later') { snoozeUntil = serverNow() + ASK_AGAIN_MS; drawAway(); }
      else claimHost(b);
    });
    document.body.appendChild(el);
  }
  el.querySelector('strong').textContent = a.name ? a.name + '’s phone is away' : 'The host has left';
  el.querySelector('span').textContent = 'Someone needs to run the game.';
  el.classList.add('show');
}

async function claimHost(btn) {
  const code = roomCode, me = myId, r = lastRoom;
  if (!db || !code || !me || !r) return;
  const from = r.host, fromName = r.players && r.players[from] ? r.players[from].name : '';
  btn.disabled = true;
  claimedFrom = fromName;
  try {
    const res = await runTransaction(ref(db, `rooms/${code}`), room => {
      if (!room) return room;
      // Only if nobody else was faster and the host hasn't come back
      const gone = !room.players || !room.players[room.host];
      const away = room.hostAway && room.hostAway.id === room.host;
      if (room.host !== from || (!gone && !away) || !room.players || !room.players[me]) return;
      room.host = me;
      room.hostAway = null;
      return room;
    });
    if (!res.committed) { claimedFrom = ''; drawAway(); }
  } catch (e) {
    claimedFrom = '';
    console.error('[SK] claimHost', e);
    toast('Could not take over. Check your connection and try again.');
  } finally { btn.disabled = false; }
}

// ── Hand over / leave sheet ──────────────────────
let sheet = null; // { leave, pick }
function candidates() {
  return (localPlayers || []).filter(p => p.id !== myId && !p.standin);
}
export function othersWithPhones() { return candidates().length > 0; }

window.openHostLeave = async function() {
  if (!othersWithPhones()) {
    const ok = await window.showConfirm('Nobody else is here on their own phone, so leaving ends the game for everyone.', { title: 'Leave and End the Game?', ok: 'Leave', cancel: 'Stay', icon: 'leave', danger: true });
    if (ok) endForEveryone();
    return;
  }
  openSheet(true);
};
window.openChangeHost = function() {
  if (!isHost) return;
  if (!othersWithPhones()) { window.showAlert('The new host needs their own phone in the room. Invite someone to join with the room code first.', { title: 'No One to Pass To', ok: 'Got it', icon: 'crown' }); return; }
  openSheet(false);
};

function inLobbyPhase() { const s = document.querySelector('.screen.active'); return !!(s && (s.id === 'screen-lobby' || s.id === 'screen-create')); }

function openSheet(leave) {
  const room = { players: Object.fromEntries((localPlayers || []).map(p => [p.id, p])), features: (lastRoom && lastRoom.features) || {} };
  sheet = { leave, pick: nextHostId(room, myId), busy: false };
  let el = $('host-hand-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'host-hand-overlay';
    el.className = 'tools-overlay skc-layer';
    el.addEventListener('click', onSheetClick);
    document.body.appendChild(el);
  }
  const lobby = inLobbyPhase();
  const created = (localPlayers || []).filter(p => p.standin).length;
  el.innerHTML = '<div class="sk-has-x skc-card" role="dialog" aria-label="' + (leave ? 'Leave the room' : 'Change host') + '">'
    + '<button type="button" class="sk-x" data-hh="close" aria-label="Close">' + ICON_X + '</button>'
    + '<div class="skc-head"><h2>' + (leave ? (lobby ? 'Leave the Room?' : 'Leave the Game?') : 'Change Host') + '</h2>'
    + '<div class="skc-sub">' + (leave ? 'Pick who runs it after you' : 'You stay in the game as a player') + '</div></div>'
    + '<div class="hh-list" role="radiogroup" aria-label="New host"></div>'
    + (created ? '<p class="hh-note">' + (created === 1 ? 'The player you created moves' : 'The ' + created + ' players you created move') + ' to their phone.</p>' : '')
    + '<button type="button" class="skc-primary" data-hh="hand"></button>'
    + (leave ? '<button type="button" class="hh-end" data-hh="end">' + (lobby ? 'Close the room for everyone' : 'End game for everyone') + '</button>' : '')
    + '</div>';
  drawSheetList();
  el.classList.add('show');
  haptic(8);
}
function closeHostSheet() { sheet = null; const el = $('host-hand-overlay'); if (el) el.classList.remove('show'); }

function drawSheetList() {
  const el = $('host-hand-overlay');
  if (!sheet || !el) return;
  const list = candidates();
  if (!list.length) { closeHostSheet(); return; }
  if (!list.some(p => p.id === sheet.pick)) sheet.pick = list[0].id;
  el.querySelector('.hh-list').innerHTML = list.map(p => {
    const on = p.id === sheet.pick;
    const face = isImageAvatar(p.avatar) ? '<img src="' + esc(p.avatar) + '" alt="">' : esc(p.avatar || '👤');
    return '<button type="button" class="hh-row' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-hh="pick" data-pid="' + esc(p.id) + '">'
      + '<span class="hh-face" style="--pc:' + esc(p.color || '#7c5cbf') + '">' + face + '</span><span class="hh-name">' + esc(p.name) + '</span><span class="hh-radio" aria-hidden="true"></span></button>';
  }).join('');
  const p = list.find(x => x.id === sheet.pick);
  const b = el.querySelector('[data-hh="hand"]');
  b.textContent = sheet.leave ? 'Hand over to ' + p.name : 'Make ' + p.name + ' the host';
  b.disabled = sheet.busy;
}

async function onSheetClick(e) {
  if (e.target.id === 'host-hand-overlay') { if (sheet && !sheet.busy) closeHostSheet(); return; }
  const b = e.target.closest('[data-hh]');
  if (!b || !sheet || sheet.busy) return;
  const act = b.dataset.hh;
  if (act === 'close') closeHostSheet();
  else if (act === 'pick') { sheet.pick = b.dataset.pid; haptic(5); drawSheetList(); }
  else if (act === 'end') {
    const lobby = inLobbyPhase();
    if (await window.showConfirm(lobby ? 'Everyone in the lobby is sent home.' : 'The room closes and no scores are saved.', { title: lobby ? 'Close the Room?' : 'End for Everyone?', ok: lobby ? 'Close Room' : 'End for Everyone', cancel: 'Go Back', icon: 'leave', danger: true })) { closeHostSheet(); endForEveryone(); }
  } else if (act === 'hand') {
    const { leave, pick } = sheet;
    sheet.busy = true; drawSheetList();
    if (leave) {
      const fromSettings = document.querySelector('.screen.active')?.id === 'screen-create';
      await window.leaveRoom({ handTo: pick });
      closeHostSheet();
      if (fromSettings) window.goHome(true); // also clears the Room Settings form
    } else {
      const ok = await handOver(pick);
      if (!ok && sheet) { sheet.busy = false; drawSheetList(); toast('That player just left. Pick someone else.'); }
    }
  }
}

async function handOver(newId) {
  const me = myId;
  try {
    const res = await runTransaction(ref(db, `rooms/${roomCode}`), room => {
      if (!room) return room;
      if (room.host !== me || !room.players || !room.players[newId]) return;
      setHost(room, newId);
      return room;
    });
    return res.committed;
  } catch (e) { console.error('[SK] handOver', e); return false; }
}
// The new host counts as away until their phone answers, so if that phone is
// gone too, the others get the "Become host" card a minute later.
export function setHost(room, id) {
  room.host = id;
  room.hostAway = { id, at: serverNow() };
}

async function endForEveryone() {
  if (inLobbyPhase()) window.goHome(true);
  else await window.closeRoom();
}
