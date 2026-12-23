// host-presets.js — Host Room's first screen (v612): who is playing, then what.
// Mockup: Design canvas "SideKick: health and points on the turn screen", page "Presets".
//
// showCreateRoom opens it (#host-start, on top of the three steps) when the account has a group or a game
// preset. One tap on Host makes the room from the preset (createRoomFromPresetId in tours.js) with the
// group's created players in it, in seat order, and sends the friends in it their invites.
// "Set it up myself" goes on to the three steps; the group picked here still comes along.
// Signed out, on the tour, or with nothing saved, Host Room starts at step 1 as before (with a small card
// that says what presets are). Most-used groups and presets come first (counted on this phone).
// Styles: css/presets.css (.hs-*).
import { get, onValue, ref, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { seatFriend, squareRoom, tableForSeats } from './lobby-table.js';
import { db, isHost, myId, roomCode, uid } from './main.js';
import { groups, inRoom, loadPeople, peopleOf, person, rememberPlayed, roomPlayer, signedIn } from './people.js';
import { esc, facesHTML, gamePresets, ic, invite, presetArt, presetById } from './presets.js';

const $ = id => document.getElementById(id);
const BOLT = '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', PLUS = '<path d="M12 5v14M5 12h14"/>', X = '<path d="M6 6l12 12M18 6L6 18"/>';
const st = { group: '', game: '', tonight: null, back: false, busy: false }; // group '' = just me; game '*' = tonight's game, no preset for it
let holding = ''; // the group that joins the room the three steps make

const usesOf = k => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } };
function count(k, id) { if (!id) return; const u = usesOf(k); u[id] = (u[id] || 0) + 1; try { localStorage.setItem(k, JSON.stringify(u)); } catch {} }
const G = 'sk_group_uses', PU = 'sk_preset_uses';
const byUse = (list, k) => { const u = usesOf(k); return list.slice().sort((a, b) => (u[b.id] || 0) - (u[a.id] || 0)); };
const groupById = id => groups().find(g => g.id === id) || null;
// The first few, always with the picked one among them
const few = (list, n, id) => { const a = list.slice(0, n), p = list.find(x => x.id === id); if (p && !a.includes(p)) a[a.length - 1] = p; return a; };
const useful = () => signedIn() && !(window.skInTour && window.skInTour()) && (groups().length > 0 || gamePresets().length > 0);

// ── The screen ───────────────────────────────
function el() {
  let box = $('host-start');
  if (!box) {
    box = document.createElement('div');
    box.id = 'host-start'; box.className = 'ps-root';
    box.addEventListener('click', onClick);
    $('screen-create').appendChild(box);
  }
  return box;
}
const isOn = () => $('screen-create').classList.contains('hs-on');
function off() { $('screen-create').classList.remove('hs-on'); }
function on() {
  el().innerHTML = ''; // start at the top
  $('screen-create').classList.add('hs-on');
  draw();
  if (window.skEnsureCollection && gamePresets().some(p => p.boardGame)) window.skEnsureCollection().then(draw).catch(() => {});
}
function draw() {
  if (!isOn()) return;
  const g = groupById(st.group), games = byUse(gamePresets(), PU), all = byUse(groups(), G), picked = presetById(st.game);
  if (!g) st.group = '';
  if (!picked && !(st.game === '*' && st.tonight)) st.game = st.tonight ? '*' : games.length ? games[0].id : '';
  const now = presetById(st.game);
  const old = $('host-start') && $('host-start').querySelector('.ps-scroll'), y = old ? old.scrollTop : 0;
  const friends = g ? peopleOf(g).filter(p => p.friend) : [], names = friends.map(p => p.name);
  const see = tab => '<button type="button" class="hs-see" data-hs="see" data-id="' + tab + '">See all</button>';
  const who = (id, name, sub, faces) => '<button type="button" class="hs-group" data-hs="group" data-id="' + esc(id) + '" aria-pressed="' + (st.group === id) + '"><span class="ps-text"><strong>' + esc(name) + '</strong><span>' + esc(sub) + '</span></span>' + facesHTML(faces, 36) + '</button>';
  const list = names.length ? (names.length === 1 ? names[0] + ' gets an invite' : names.length === 2 ? names.join(' and ') + ' get an invite' : names.length + ' friends get an invite') : '';
  const tile = (id, art, name) => '<button type="button" class="hs-game" data-hs="game" data-id="' + esc(id) + '" aria-pressed="' + (st.game === id) + '">' + art + '<span>' + esc(name) + '</span></button>';
  let h = '<header class="hs-head"><h1>Host Room</h1></header><div class="ps-scroll hs-scroll">'
    + '<section><div class="hs-h"><h2>Who’s playing?</h2>' + (all.length > 3 ? see('groups') : '') + '</div><div class="hs-groups">'
    + few(all, 3, st.group).map(x => who(x.id, x.name, peopleOf(x).filter(p => !p.me).map(p => p.name).join(', '), peopleOf(x))).join('')
    + who('', 'Just me', 'Others join from their phones', [person('me')])
    + (all.length ? '' : '<button type="button" class="hs-more" data-hs="new-group">' + ic(PLUS, 18, 2.8) + 'New group</button>') + '</div></section>'
    + '<section><div class="hs-h"><h2>What are you playing?</h2>' + (games.length > 3 ? see('games') : '') + '</div>'
    + (games.length || st.tonight ? '<div class="hs-games">' + (st.tonight && !gamePresets().some(p => sameGame(p, st.tonight)) ? tile('*', presetArt({ boardGame: st.tonight }, 50), st.tonight.name) : '') + games.map(p => tile(p.id, presetArt(p, 50), p.name)).join('') + '</div>'
      : '<button type="button" class="hs-more" data-hs="new-game">' + ic(PLUS, 18, 2.8) + 'New game preset</button><p class="ps-lead hs-soft">Save how you play a game, then host it in one tap.</p>')
    + '</section>' + (now ? '<button type="button" class="hs-self" data-hs="self">Set it up myself</button>' : '') + '</div>'
    + '<footer class="ps-foot hs-foot"><span aria-live="polite">' + esc(now ? list || (g ? 'Everyone plays from your phone' : 'Invite people from the lobby') : 'Next: turn direction and features') + '</span>'
    + (now ? '<button type="button" class="ps-main ps-save" data-hs="host"><span>Host ' + esc(now.name) + '</span></button>' : '<button type="button" class="ps-main ps-save" data-hs="self"><span>Set up the room</span></button>') + '</footer>';
  el().innerHTML = h;
  const s = el().querySelector('.ps-scroll'); if (s && y) s.scrollTop = y;
}
const sameGame = (p, g) => { const b = p.boardGame; return !!(b && b.name && g && ((b.cid && b.cid === g.cid) || (b.dbId && g.dbId && String(b.dbId) === String(g.dbId)) || b.name.trim().toLowerCase() === g.name.trim().toLowerCase())); };

function onClick(e) {
  const b = e.target.closest('[data-hs]');
  if (!b || st.busy) return;
  const a = b.dataset.hs, id = b.dataset.id || '';
  haptic(5);
  if (a === 'group') {
    st.group = id;
    const g = groupById(id);
    if (g && presetById(g.game) && !st.tonight) st.game = g.game;
  } else if (a === 'game') st.game = id;
  else if (a === 'see') { window.openPresets(id); return; }
  else if (a === 'new-group') { window.openPresets('groups'); return; }
  else if (a === 'new-game') { window.openPresets('games'); return; }
  else if (a === 'self') { setUp(); return; }
  else if (a === 'host') { window.hostWith(st.game, st.group); return; }
  const at = a + '|' + id, strip = el().querySelector('.hs-games'), x = strip ? strip.scrollLeft : 0;
  draw();
  const n = el().querySelector('.hs-games'); if (n) n.scrollLeft = x;
  const f = [...el().querySelectorAll('[data-hs]')].find(q => q.dataset.hs + '|' + (q.dataset.id || '') === at); if (f) f.focus({ preventScroll: true });
}

// ── The group's people in the room ───────────
// The room's players and table for these people (peopleOf): everyone in seat order, friends as a free seat
function plan(list) {
  const out = { me: 0, players: {}, ids: [], room: {}, at: [] };
  const seats = list.map((p, i) => {
    if (p.me) { out.me = i; return myId; }
    if (p.friend || inRoom([person('me')], p)) return null;
    const id = uid();
    out.players[id] = roomPlayer(p, i); out.ids.push(p.id);
    return id;
  });
  const t = tableForSeats(seats, myId);
  out.at = t.at; out.room = { tableMode: 'square', tableLayout: t.layout };
  return out;
}
// Host a game preset with a group (or '' for just this account). True once the room is there
window.hostWith = async function (presetId, groupId) {
  if (st.busy) return false;
  const g = groupById(groupId), list = g ? peopleOf(g) : null;
  let s = null;
  st.busy = true;
  let ok = false;
  try { ok = await window.createRoomFromPresetId(presetId, list ? () => (s = plan(list)) : null); } catch { if (window.showToast) window.showToast('Could not make the room. Check your connection.'); }
  st.busy = false;
  if (!ok) return false;
  count(PU, presetId); count(G, groupId);
  forget();
  if (s) after(list, s);
  return true;
};
// Everyone in list (peopleOf) into the room this phone just made, where only the host is so far
export async function seatGroup(list) {
  const square = squareRoom(), s = plan(list), at = 'rooms/' + roomCode + '/', up = { [at + 'players/' + myId + '/order']: s.me };
  Object.entries(s.players).forEach(([id, p]) => { up[at + 'players/' + id] = p; });
  if (square) up[at + 'tableLayout'] = s.room.tableLayout;
  await update(ref(db), up);
  after(list, s);
}
function after(list, s) {
  rememberPlayed(roomCode, s.ids);
  const friends = list.filter(p => p.friend);
  if (!friends.length) return;
  invite(friends);
  keepSeats(list, s.at);
}
// A friend who joins takes the last place; put them where they sit in the group, once each
let stopSeats = null;
function keepSeats(seats, keys) {
  if (stopSeats) stopSeats();
  const code = roomCode, left = new Set(seats.filter(p => p.friend).map(p => p.uid));
  const is = (p, s) => (s.me ? p.id === myId : s.friend ? !!p.authUid && p.authUid === s.uid : !!p.name && p.name.trim().toLowerCase() === s.name.trim().toLowerCase());
  const off = onValue(ref(db, 'rooms/' + code + '/players'), async snap => {
    if (roomCode !== code || !isHost || !snap.exists()) { stop(); return; }
    const list = buildOrderedPlayers(snap.val()), come = list.find(p => p.authUid && left.has(p.authUid));
    if (!come) return;
    left.delete(come.authUid);
    try { if ((await get(ref(db, 'rooms/' + code + '/status'))).val() !== 'lobby') { stop(); return; } } catch { return; }
    const at = seats.findIndex(s => is(come, s));
    if (!left.size) stop();
    // Square: once lobby-table.js has given them a seat, move them to the one kept for them (the turn order follows)
    if (squareRoom()) { setTimeout(() => { if (roomCode === code) seatFriend(come.id, keys[at]); }, 600); return; }
    const rest = list.filter(p => p !== come);
    let i = -1; // after the last person here who sits before them
    seats.slice(0, at).forEach(s => { const j = rest.findIndex(p => is(p, s)); if (j > i) i = j; });
    if (i < 0) { const next = rest.findIndex(p => seats.slice(at + 1).some(s => is(p, s))); i = next < 0 ? rest.length - 1 : next - 1; }
    rest.splice(i + 1, 0, come);
    const up = {};
    rest.forEach((p, n) => { if (p.order !== n) up['rooms/' + code + '/players/' + p.id + '/order'] = n; });
    if (Object.keys(up).length) update(ref(db), up).catch(() => {});
  }, () => {});
  const stop = () => { off(); if (stopSeats === stop) stopSeats = null; };
  stopSeats = stop;
}

// ── On to the three steps, and back ──────────
function note() {
  const g = groupById(holding), logo = $('create-logo'), was = $('create-group-note');
  if (was) was.remove();
  if (!g || !logo) return;
  const n = document.createElement('div');
  n.id = 'create-group-note'; n.className = 'create-game-note';
  n.innerHTML = '<span>With <strong>' + esc(g.name) + '</strong></span><button type="button" class="create-game-note-x" aria-label="Without ' + esc(g.name) + '">' + ic(X, 16) + '</button>';
  n.querySelector('button').addEventListener('click', () => { holding = ''; note(); });
  logo.insertAdjacentElement('afterend', n);
}
function setUp() {
  holding = st.group; st.back = true;
  if (st.tonight && st.game === '*') window._skPendingRoomGame = { ...st.tonight, at: Date.now() };
  else { window._skPendingRoomGame = null; const n = $('create-game-note'); if (n) n.remove(); }
  off(); note();
}
function forget() { off(); holding = ''; st.back = false; st.tonight = null; note(); }

// Host Room with someone or something already picked (Presets screen)
window.openHostStart = function (pick) {
  window.showCreateRoom();
  if (pick && pick.group) { st.group = pick.group; const g = groupById(pick.group); if (g && g.game) st.game = g.game; }
  if (pick && pick.game) st.game = pick.game;
  if (isOn()) draw();
};
// "Play this tonight" on a game page (library.js), right after it opened Host Room
window.skHostTonight = function (game) {
  st.tonight = game;
  const p = gamePresets().find(x => sameGame(x, game));
  st.game = p ? p.id : '*';
  if (isOn()) draw();
};

// ── Step 1 with nothing saved yet: what presets are ──
function intro() {
  const step = document.querySelector('#create-cards-area .create-step[data-step="1"]');
  if (!step) return;
  let box = step.querySelector('.hp-box');
  if (!signedIn() || useful() || (window.skInTour && window.skInTour())) { if (box) box.remove(); return; }
  if (box) return;
  box = document.createElement('div');
  box.className = 'hp-box';
  box.innerHTML = '<button type="button" class="hs-intro"><span class="ps-bolt">' + ic(BOLT, 20, 2) + '</span><span class="ps-text"><strong>Play together often?</strong><span>Save your players, games and groups, and host in one tap.</span></span>' + ic('<path d="M9 5l7 7-7 7"/>', 18) + '</button>';
  box.firstChild.addEventListener('click', () => window.openPresets('players'));
  step.appendChild(box);
}

function wire() {
  const { showCreateRoom, createRoom } = window;
  window.showCreateRoom = function () {
    forget();
    showCreateRoom.apply(this, arguments);
    const first = byUse(groups(), G)[0];
    st.group = first && usesOf(G)[first.id] ? first.id : '';
    st.game = first && st.group && presetById(first.game) ? first.game : '';
    if (useful()) on();
    intro();
    if (signedIn()) loadPeople();
  };
  window.createRoom = async function () {
    const g = groupById(holding), before = roomCode;
    await createRoom.apply(this, arguments);
    if (!roomCode || roomCode === before) return;
    forget();
    if (!g) return;
    count(G, g.id);
    // A new room turns to the Square table a moment after it opens (maybeDefaultSquare); lay the seats after that
    const wait = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 20 && !squareRoom(); i++) await wait(100);
    await wait(200);
    try { await seatGroup(peopleOf(g)); } catch { if (window.showToast) window.showToast('Could not add ' + g.name + '. Add them from Create Player.', true); }
  };
  // The three steps' back button returns to the first screen when that is where they came from
  document.addEventListener('click', e => {
    if (!st.back || !e.target.closest || !e.target.closest('#screen-create > .sk-back') || isOn()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    st.back = false; holding = ''; note(); on();
  }, true);
  const again = () => { if (!$('screen-create').classList.contains('active')) return; if (isOn()) draw(); else if (!st.back) intro(); };
  window.addEventListener('sk-people-changed', again);
  window.addEventListener('sk-presets-changed', again);
}
if (document.readyState === 'complete') wire(); else document.addEventListener('DOMContentLoaded', wire);
