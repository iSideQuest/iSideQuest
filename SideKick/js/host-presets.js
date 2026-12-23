// host-presets.js — Host Room's tabs (v613): New | Games | Groups, like the ones in Presets.
// Mockup: Design canvas "SideKick: health and points on the turn screen", page "Host Room".
//
//   New     the three steps as they always were; the tabs show on step 1 only
//   Games   saved game presets: Host opens the room (createRoomFromPresetId in tours.js), just the host in it
//   Groups  saved groups: Play <usual game>, or Other game (a sheet: the presets, or set up a new game)
// A group's created players are in the room from the start, in seat order; its friends get their invites.
// "Set up a new game" goes to step 2 with the group held (tag on top, Back returns to Groups).
// Opens on the tab this account last hosted from. Signed out, on the tour or in a quick game's guide: no tabs, just the steps.
// #host-start holds the title, the tabs and the lists; #screen-create gets .hs-tabs (tabs shown) and
// .hs-on (a list tab: the steps are hidden). Most-used groups and presets come first (counted on this phone).
// Styles: css/presets.css (.hs-*).
import { get, onValue, ref, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { seatFriend, squareRoom, tableForSeats } from './lobby-table.js';
import { currentUser, db, isHost, myId, roomCode, uid } from './main.js';
import { groups, inRoom, loadPeople, peopleOf, person, rememberPlayed, roomPlayer, savedPlayers, signedIn } from './people.js';
import { counterText, esc, facesHTML, gamePresets, ic, invite, presetArt, presetById, shownFeatures, turnText } from './presets.js';

const $ = id => document.getElementById(id);
const X = '<path d="M6 6l12 12M18 6L6 18"/>', PLUS = '<path d="M12 5v14M5 12h14"/>', BOLT = '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>';
const TABS = [['new', 'New'], ['games', 'Games'], ['groups', 'Groups']];
// open: Host Room was opened to make a new room · sheet: the group picking another game · tonight: "Play this tonight"
const st = { open: false, tab: 'new', sheet: '', tonight: null, busy: false };
let holding = ''; // the group that joins the room the three steps make

const usesOf = k => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } };
function count(k, id) { if (!id) return; const u = usesOf(k); u[id] = (u[id] || 0) + 1; try { localStorage.setItem(k, JSON.stringify(u)); } catch {} }
const G = 'sk_group_uses', PU = 'sk_preset_uses';
const byUse = (list, k) => { const u = usesOf(k); return list.slice().sort((a, b) => (u[b.id] || 0) - (u[a.id] || 0)); };
const groupById = id => groups().find(g => g.id === id) || null;
const withTabs = () => signedIn() && !(window.skInTour && window.skInTour()) && !(window.skInQuickGuide && window.skInQuickGuide());
const tabKey = () => 'sk_host_tab_' + (currentUser ? currentUser.uid : '');
function lastTab(set) {
  try {
    if (set) { if (signedIn()) localStorage.setItem(tabKey(), set); return set; }
    const t = localStorage.getItem(tabKey());
    return TABS.some(([k]) => k === t) ? t : 'new';
  } catch { return 'new'; }
}

// ── The screen ───────────────────────────────
function el() {
  let box = $('host-start');
  if (!box) {
    box = document.createElement('div');
    box.id = 'host-start'; box.className = 'ps-root';
    box.addEventListener('click', onClick);
    $('screen-create').insertBefore(box, $('scaler-create'));
  }
  return box;
}
const step1 = () => document.querySelector('#create-cards-area .create-step[data-step="1"]');
function draw(top) {
  const scr = $('screen-create'), list = st.open && !holding && st.tab !== 'new';
  // On the steps the tabs belong to step 1; a held group came from the Groups tab, so its steps have none
  const tabs = list || (st.open && !holding && !step1().classList.contains('collapsed'));
  scr.classList.toggle('hs-tabs', tabs);
  scr.classList.toggle('hs-on', list);
  scr.classList.toggle('hs-sheet', !!(list && st.sheet));
  if (!tabs) { if ($('host-start')) $('host-start').innerHTML = ''; return; }
  const box = el(), old = box.querySelector('.ps-scroll'), y = !top && old ? old.scrollTop : 0;
  const f = document.activeElement, at = f && box.contains(f) && f.dataset.hs ? f.dataset.hs + '|' + (f.dataset.id || '') : '';
  box.innerHTML = '<header class="hs-head"><h1>Host Room</h1></header><div class="ps-tabs hs-tabbar" role="group" aria-label="How to host">'
    + TABS.map(([k, n]) => '<button type="button" data-hs="tab" data-id="' + k + '" aria-pressed="' + (st.tab === k) + '">' + n + '</button>').join('') + '</div>'
    + (st.tab === 'games' ? gamesTab() : st.tab === 'groups' ? groupsTab() : '') + (list && st.sheet ? sheet() : '');
  const s = box.querySelector('.ps-scroll'); if (s && y) s.scrollTop = y;
  if (at) { const n = [...box.querySelectorAll('[data-hs]')].find(q => q.dataset.hs + '|' + (q.dataset.id || '') === at); if (n) n.focus({ preventScroll: true }); }
}
const features = p => shownFeatures().filter(f => p.features && p.features[f.key]).map(f => (f.key === 'counters' && counterText(p.features.counters)) || f.name).join(', ');
const add = (act, t) => '<footer class="ps-foot"><button type="button" class="ps-add" data-hs="' + act + '">' + ic(PLUS, 21, 2.8) + t + '</button></footer>';
const empty = (art, title, text, act, label) => '<div class="ps-scroll"><section class="ps-card hs-empty">' + art + '<h2>' + title + '</h2><p>' + text + '</p><button type="button" class="ps-main ps-save" data-hs="' + act + '">' + label + '</button></section></div>';
const sameGame = (p, g) => { const b = p.boardGame; return !!(b && b.name && g && ((b.cid && b.cid === g.cid) || (b.dbId && g.dbId && String(b.dbId) === String(g.dbId)) || b.name.trim().toLowerCase() === g.name.trim().toLowerCase())); };
// The presets, tonight's game first
function games() { const list = byUse(gamePresets(), PU); return st.tonight ? list.filter(p => sameGame(p, st.tonight)).concat(list.filter(p => !sameGame(p, st.tonight))) : list; }
const presetForTonight = () => (st.tonight ? gamePresets().find(p => sameGame(p, st.tonight)) : null);

function gamesTab() {
  const list = games();
  if (!list.length) return empty('<span class="ps-bolt">' + ic(BOLT, 28, 2) + '</span>', 'Play a game the same way every time?', 'Save it once, then host it with one tap.', 'new-game', 'New game preset');
  return '<div class="ps-scroll"><p class="ps-lead">One tap opens the room, ready to play.</p>'
    + list.map(p => '<section class="ps-card hs-game">' + presetArt(p, 50) + '<div class="ps-text"><strong>' + esc(p.name) + '</strong><span>' + turnText(p) + (features(p) ? '<br>' + esc(features(p)) : '') + '</span></div><button type="button" class="ps-small" data-hs="host" data-id="' + esc(p.id) + '" aria-label="Host ' + esc(p.name) + '">Host</button></section>').join('')
    + '</div>' + add('new-game', 'New game preset');
}
function groupsTab() {
  const list = byUse(groups(), G);
  if (!list.length) return empty(facesHTML([person('me')].concat(savedPlayers().slice(0, 3).map(p => person('p:' + p.id))), 58), 'Play with the same people?', 'Save them as a group and get everyone into the room with one tap.', 'new-group', 'New group');
  return '<div class="ps-scroll">' + list.map(g => {
    const who = peopleOf(g), game = st.tonight ? presetForTonight() || st.tonight : presetById(g.game);
    return '<section class="ps-card"><strong class="ps-title">' + esc(g.name) + '</strong><div class="ps-row ps-who">' + facesHTML(who, 44) + '<span>' + esc(who.map(p => p.name).join(', ')) + '</span></div><div class="ps-row ps-btns">'
      + (game ? '<button type="button" class="ps-main" data-hs="play" data-id="' + esc(g.id) + '"><span>Play ' + esc(game.name) + '</span></button><button type="button" class="ps-second" data-hs="other" data-id="' + esc(g.id) + '">Other game</button>'
        : '<button type="button" class="ps-main" data-hs="other" data-id="' + esc(g.id) + '">Pick a game</button>') + '</div></section>';
  }).join('') + '</div>' + add('new-group', 'New group');
}
function sheet() {
  const g = groupById(st.sheet);
  return '<div class="ps-veil" data-hs="shut"></div><section class="ps-sheet" role="dialog" aria-modal="true" aria-label="Pick a game"><div class="ps-sheet-head"><button type="button" class="ps-round" data-hs="shut" aria-label="Close">' + ic(X, 19) + '</button><div><h2>Pick a game</h2><span>' + esc(g ? g.name : '') + ' comes along</span></div><span class="ps-gap"></span></div><div class="ps-sheet-body">'
    + games().map(p => '<button type="button" class="ps-choice" data-hs="with" data-id="' + esc(p.id) + '">' + presetArt(p, 40) + '<span class="ps-text"><strong>' + esc(p.name) + '</strong><span>' + esc(features(p) || turnText(p)) + '</span></span><b class="ps-act">Play</b></button>').join('')
    + '</div><button type="button" class="ps-second" data-hs="setup">Set up a new game</button></section>';
}

function onClick(e) {
  const b = e.target.closest('[data-hs]');
  if (!b || st.busy) return;
  const a = b.dataset.hs, id = b.dataset.id || '';
  haptic(5);
  switch (a) {
    case 'tab': st.tab = id; draw(true); return;
    case 'host': window.hostWith(id, ''); return;
    case 'play': {
      const g = groupById(id), p = st.tonight ? presetForTonight() : g && presetById(g.game);
      if (p) window.hostWith(p.id, id); else if (st.tonight) setUp(id, true);
      return;
    }
    case 'other': pickFor(id); return;
    case 'with': window.hostWith(id, st.sheet); return;
    case 'setup': setUp(st.sheet, false); return;
    case 'shut': shut(); return;
    case 'new-game': window.skEditPreset(''); return;
    case 'new-group': window.skEditGroup('');
  }
}
function pickFor(id) {
  if (!gamePresets().length) { setUp(id, false); return; } // nothing to pick from
  st.sheet = id; draw();
  const x = $('host-start').querySelector('.ps-sheet .ps-round'); if (x) x.focus({ preventScroll: true });
}
function shut() {
  const id = st.sheet; st.sheet = ''; draw();
  const b = [...$('host-start').querySelectorAll('[data-hs="other"]')].find(q => q.dataset.id === id); if (b) b.focus({ preventScroll: true });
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
  lastTab(g ? 'groups' : 'games');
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

// ── A group on the three steps ───────────────
function note() {
  const g = groupById(holding), logo = $('create-logo'), was = $('create-group-note');
  if (was) was.remove();
  if (!g || !logo) return;
  const n = document.createElement('div');
  n.id = 'create-group-note'; n.className = 'create-game-note';
  n.innerHTML = facesHTML(peopleOf(g).filter(p => !p.me), 28) + '<span>With <strong>' + esc(g.name) + '</strong></span><button type="button" class="create-game-note-x" aria-label="Without ' + esc(g.name) + '">' + ic(X, 16) + '</button>';
  n.querySelector('button').addEventListener('click', () => { holding = ''; st.tab = 'new'; note(); draw(); });
  logo.insertAdjacentElement('afterend', n);
}
// The steps, with this group. The host's own player is known, so step 1 is only shown when something is missing there
function setUp(id, tonight) {
  holding = id; st.sheet = '';
  if (tonight && st.tonight) window._skPendingRoomGame = { ...st.tonight, at: Date.now() };
  else { window._skPendingRoomGame = null; const n = $('create-game-note'); if (n) n.remove(); }
  draw(); note();
  window.createNextStep();
}
function forget() { st.open = false; st.sheet = ''; st.tonight = null; holding = ''; note(); draw(); }

// Host Room with a group already picked: its games (Presets screen, "Other game")
window.openHostStart = function (pick) {
  window.showCreateRoom();
  if (!st.open || !pick || !groupById(pick.group)) return;
  st.tab = 'groups'; draw(true); pickFor(pick.group);
};
// "Play this tonight" on a game page (library.js), right after it opened Host Room
window.skHostTonight = function (game) {
  if (!st.open) return;
  st.tonight = game;
  st.tab = lastTab() === 'groups' && groups().length ? 'groups' : presetForTonight() ? 'games' : 'new';
  draw(true);
};

function wire() {
  const { showCreateRoom, createRoom } = window;
  window.showCreateRoom = function () {
    forget();
    showCreateRoom.apply(this, arguments);
    if (!withTabs()) return;
    st.open = true; st.tab = lastTab();
    draw(true);
    loadPeople();
    if (window.skEnsureCollection && gamePresets().some(p => p.boardGame)) window.skEnsureCollection().then(() => { if (st.open && st.tab === 'games') draw(); }).catch(() => {});
  };
  window.createRoom = async function () {
    const g = groupById(holding), before = roomCode;
    await createRoom.apply(this, arguments);
    if (!roomCode || roomCode === before) return;
    if (st.open) lastTab(g ? 'groups' : 'new');
    forget();
    if (!g) return;
    count(G, g.id);
    // A new room turns to the Square table a moment after it opens (maybeDefaultSquare); lay the seats after that
    const wait = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 20 && !squareRoom(); i++) await wait(100);
    await wait(200);
    try { await seatGroup(peopleOf(g)); } catch { if (window.showToast) window.showToast('Could not add ' + g.name + '. Add them from Create Player.', true); }
  };
  // Back: closes the sheet, or takes a held group from the steps to the Groups tab
  document.addEventListener('click', e => {
    if (!st.open || (!st.sheet && !holding) || !e.target.closest || !e.target.closest('#screen-create > .sk-back')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (st.sheet) { shut(); return; }
    holding = ''; st.tab = 'groups';
    window.expandCreateStep(1);
    note(); draw(true);
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && st.open && st.sheet) { e.preventDefault(); e.stopImmediatePropagation(); shut(); } }, true);
  new MutationObserver(() => { if (st.open && st.tab === 'new') draw(); }).observe(step1(), { attributes: true, attributeFilter: ['class'] });
  const again = () => { if (st.open && $('screen-create').classList.contains('active')) draw(); };
  window.addEventListener('sk-people-changed', again);
  window.addEventListener('sk-presets-changed', again);
}
if (document.readyState === 'complete') wire(); else document.addEventListener('DOMContentLoaded', wire);
