// host-presets.js — Host Room's first screen (v614): "Choose How To Host", then the choice as a tab.
// Mockups: Design canvas "SideKick: health and points on the turn screen", pages "Host Room, joined up"
// and "Playtest fixes". A playtest showed that people never saw the v613 tabs: it opened on Create Player.
//
//   New Room       the three steps as they always were; the tabs show on step 1 only
//   Preset Games   saved game presets. Host asks "Who's playing?" (a group, or a new lobby) when there are groups
//   Preset Groups  saved groups: Play <usual game>, or Other game / Pick a game: presets, My Collection, or a typed name
// Every opening starts with the three big buttons (.hs-choose). They are the same elements as the tabs, so
// CSS moves them to the top when one is tapped: never redraw .hs-picks. Back goes tab → choice → Home.
// A preset opens the room at once. A game without one goes to step 2 with the group and the game held.
// A group's created players are in the room from the start, in seat order; its friends get their invites.
// Signed out, on the tour or in a quick game's guide: just the steps.
// #screen-create gets .hs-tabs (title and choices shown) and .hs-on (the steps are hidden).
// Most-used groups and presets come first (counted on this phone). Styles: css/presets.css (.hs-*).
import { get, onValue, ref, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { collectionState, ensureCollection } from './collection-store.js?v=353';
import { fly, take } from './cover-flight.js';
import { haptic } from './haptics.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { seatFriend, squareRoom, tableForSeats } from './lobby-table.js';
import { currentUser, db, isHost, myId, roomCode, uid } from './main.js';
import { groups, inRoom, loadPeople, peopleOf, person, rememberPlayed, roomPlayer, savedPlayers, signedIn } from './people.js';
import { counterText, esc, facesHTML, gamePresets, ic, invite, presetArt, presetById, shownFeatures, turnText } from './presets.js';

const $ = id => document.getElementById(id);
const X = '<path d="M6 6l12 12M18 6L6 18"/>', PLUS = '<path d="M12 5v14M5 12h14"/>', BOLT = '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>';
const SEARCH = '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>';
const SHOWN = 60; // collection games listed before searching
// open: Host Room was opened to make a new room · tab: '' = the three choices · group / game: what a sheet is open for · tonight: "Play this tonight"
const st = { open: false, tab: '', group: '', game: '', q: '', tonight: null, busy: false };
let holding = ''; // the group that joins the room the three steps make

const usesOf = k => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } };
function count(k, id) { if (!id) return; const u = usesOf(k); u[id] = (u[id] || 0) + 1; try { localStorage.setItem(k, JSON.stringify(u)); } catch {} }
const G = 'sk_group_uses', PU = 'sk_preset_uses';
const byUse = (list, k) => { const u = usesOf(k); return list.slice().sort((a, b) => (u[b.id] || 0) - (u[a.id] || 0)); };
const groupById = id => groups().find(g => g.id === id) || null;
const withTabs = () => signedIn() && !(window.skInTour && window.skInTour()) && !(window.skInQuickGuide && window.skInQuickGuide());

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
const face1 = n => '<img src="img/avatars/sidekick-set/png/sk-' + n + '.png" alt="">';
// a function: presets.js and this file import each other, so ic() isn't there yet while this file loads
const picks = () => [
  ['new', 'New Room', 'Set up a room from scratch', '<span class="hs-plus">' + ic(PLUS, 40, 2.8) + '</span>'],
  ['games', 'Preset Games', 'Play a game you saved', '<span class="hs-fan"><i></i><i></i><i>' + ic(BOLT, 32, 2) + '</i></span>'],
  ['groups', 'Preset Groups', 'Play with people you saved', '<span class="hs-trio"><i>' + face1('witch') + '</i><i>' + face1('robot') + '</i><i>' + face1('knight') + '</i></span>']
];
function frame() {
  const box = el();
  if (box.firstChild) return box;
  box.innerHTML = '<header class="hs-head"><h1>Host Room</h1></header><div class="hs-ask"><strong>Choose How To Host</strong><span></span></div>'
    + '<div class="hs-picks" role="group" aria-label="Choose how to host">' + picks().map(([k, n, sub, art]) => '<button type="button" class="hs-pick" data-hs="tab" data-id="' + k + '"><span class="hs-art" aria-hidden="true">' + art + '</span><b>' + n + '</b><small>' + sub + '</small></button>').join('') + '</div>'
    + '<div class="hs-body"></div><div class="hs-over"></div>';
  box.querySelector('.hs-over').addEventListener('input', e => { if (e.target.id === 'hs-search') { st.q = e.target.value; box.querySelector('.hs-found').innerHTML = found(); } });
  return box;
}
function draw(top) {
  const scr = $('screen-create');
  // On the steps the tabs belong to step 1; a held group came from Preset Groups, so its steps have none
  const tabs = st.open && !holding && (st.tab !== 'new' || !step1().classList.contains('collapsed')), list = tabs && st.tab !== 'new';
  scr.classList.toggle('hs-tabs', tabs);
  scr.classList.toggle('hs-on', list);
  scr.classList.toggle('hs-sheet', !!(list && (st.group || st.game)));
  if (!tabs) return;
  const box = frame(), body = box.querySelector('.hs-body'), over = box.querySelector('.hs-over'), old = body.querySelector('.ps-scroll'), y = !top && old ? old.scrollTop : 0;
  const f = document.activeElement, at = f && body.contains(f) && f.dataset.hs ? f.dataset.hs + '|' + (f.dataset.id || '') : '';
  box.classList.toggle('hs-choose', !st.tab);
  box.querySelectorAll('.hs-pick').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === st.tab)));
  box.classList.toggle('hs-tonight', !!st.tonight);
  const ask = box.querySelector('.hs-ask span'), what = st.tonight ? forTonight() : '';
  if (ask._what !== what) { ask._what = what; ask.innerHTML = what; } // a cover may be on its way to it: leave it alone
  body.innerHTML = (what && st.tab && st.tab !== 'new' ? '<p class="hs-for">' + what + '</p>' : '') + (st.tab === 'games' ? gamesTab() : st.tab === 'groups' ? groupsTab() : '');
  const s = body.querySelector('.ps-scroll');
  if (s && top) s.parentElement.classList.add('hs-rise'); else if (s) { s.parentElement.classList.remove('hs-rise'); s.scrollTop = y; }
  if (!over.querySelector('#hs-search') || !st.group) over.innerHTML = st.group ? gameSheet() : st.game ? whoSheet() : '';
  else over.querySelector('.hs-found').innerHTML = found();
  if (at) { const n = [...body.querySelectorAll('[data-hs]')].find(q => q.dataset.hs + '|' + (q.dataset.id || '') === at); if (n) n.focus({ preventScroll: true }); }
}
// Play this tonight: the game, with its cover. The cover travels with you: game page, the choice, the tab (v617)
const forTonight = () => (window.skGameCover ? window.skGameCover(st.tonight, 28) : '') + '<span>for ' + esc(st.tonight.name) + '</span>';
const coverHere = () => $('host-start') && st.tonight && st.open ? (!st.tab ? $('host-start').querySelector('.hs-ask .sk-gcover') : st.tab === 'new' ? document.querySelector('#create-game-note .sk-gcover') : $('host-start').querySelector('.hs-for .sk-gcover')) : null;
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
  return '<div class="ps-scroll"><p class="ps-lead">Saved with your turn direction and features.</p>'
    + list.map(p => '<section class="ps-card hs-game">' + presetArt(p, 50) + '<div class="ps-text"><strong>' + esc(p.name) + '</strong><span>' + turnText(p) + (features(p) ? '<br>' + esc(features(p)) : '') + '</span></div><button type="button" class="ps-small" data-hs="ask" data-id="' + esc(p.id) + '" aria-label="Host ' + esc(p.name) + '">Host</button></section>').join('')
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
const sheetHTML = (title, sub, inner) => '<div class="ps-veil" data-hs="shut"></div><section class="ps-sheet" role="dialog" aria-modal="true" aria-label="' + title + '"><div class="ps-sheet-head"><button type="button" class="ps-round" data-hs="shut" aria-label="Close">' + ic(X, 19) + '</button><div><h2>' + title + '</h2><span>' + esc(sub) + '</span></div><span class="ps-gap"></span></div>' + inner + '</section>';
// Preset Games → Host
function whoSheet() {
  const p = presetById(st.game);
  return sheetHTML('Who’s playing?', p ? p.name : '', '<div class="ps-sheet-body">' + byUse(groups(), G).map(g => {
    const who = peopleOf(g);
    return '<button type="button" class="ps-choice" data-hs="who" data-id="' + esc(g.id) + '"><span class="ps-text"><strong>' + esc(g.name) + '</strong><span>' + esc(who.filter(x => !x.me).map(x => x.name).join(', ')) + '</span></span>' + facesHTML(who, 36) + '</button>';
  }).join('') + '</div><button type="button" class="ps-second hs-lobby" data-hs="who" data-id="">Start a new lobby<small>Just you, then invite people</small></button>');
}
// Preset Groups → Other game / Pick a game: every preset, then the rest of My Collection
function gameSheet() {
  const g = groupById(st.group);
  return sheetHTML('Pick a game', (g ? g.name : '') + ' comes along', '<label class="hs-search">' + ic(SEARCH, 20) + '<input id="hs-search" type="search" class="ps-field" placeholder="Search or type a game" aria-label="Search your games" autocomplete="off" enterkeyhint="search" value="' + esc(st.q) + '"></label><div class="ps-sheet-body hs-found">' + found() + '</div>');
}
const key = t => String(t || '').trim().toLowerCase();
const owned = () => (collectionState.games || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
function found() {
  const q = key(st.q), has = (...t) => !q || t.some(x => key(x).includes(q));
  const pre = games(), mine = owned().map(g => ({ name: String(g.name || ''), cid: g.id, dbId: g.dbId || null }));
  const presets = pre.filter(p => has(p.name, p.boardGame && p.boardGame.name)), rest = mine.filter(g => has(g.name) && !pre.some(p => sameGame(p, g)));
  const row = (act, id, art, name, sub, label) => '<button type="button" class="ps-choice" data-hs="' + act + '" data-id="' + esc(id) + '">' + art + '<span class="ps-text"><strong>' + esc(name) + '</strong>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</span><b class="ps-act">' + label + '</b></button>';
  const plus = '<span class="ps-plus ps-plus-sm">' + ic(PLUS, 20, 2.8) + '</span>';
  let h = presets.length ? '<h3>Game presets</h3>' + presets.map(p => row('with', p.id, presetArt(p, 40), p.name, features(p) || turnText(p), 'Play')).join('') : '';
  if (rest.length) h += '<h3>My Collection</h3>' + rest.slice(0, SHOWN).map(g => row('own', g.cid, presetArt({ boardGame: g }, 34), g.name, '', 'Set up')).join('') + (rest.length > SHOWN ? '<p class="ps-lead">Search to find the other ' + (rest.length - SHOWN) + '.</p>' : '');
  if (q && !mine.some(g => key(g.name) === q) && !pre.some(p => key(p.name) === q)) h += row('typed', '', plus, 'Use “' + st.q.trim() + '”', 'A game that isn’t in your collection', 'Set up');
  if (!q) h += (pre.length || mine.length ? '' : '<p class="ps-lead">Type the name of the game you’re playing.</p>') + row('setup', '', plus, 'No game yet', 'Pick one in the lobby', 'Set up');
  return h;
}

function onClick(e) {
  const b = e.target.closest('[data-hs]');
  if (!b || st.busy) return;
  const a = b.dataset.hs, id = b.dataset.id || '';
  haptic(5);
  switch (a) {
    case 'tab': pickTab(id); return;
    case 'ask': askWho(id); return;
    case 'who': window.hostWith(st.game, id); return;
    case 'play': {
      const g = groupById(id), p = st.tonight ? presetForTonight() : g && presetById(g.game);
      if (p) window.hostWith(p.id, id); else if (st.tonight) setUp(id, st.tonight);
      return;
    }
    case 'other': pickFor(id); return;
    case 'with': window.hostWith(id, st.group); return;
    case 'own': { const g = (collectionState.games || []).find(x => x.id === id); if (g) setUp(st.group, { name: String(g.name || '').slice(0, 60), cid: g.id, dbId: g.dbId || null }); return; }
    case 'typed': if (st.q.trim()) setUp(st.group, { name: st.q.trim().slice(0, 60), cid: null, dbId: null }); return;
    case 'setup': setUp(st.group, null); return;
    case 'shut': shut(); return;
    case 'new-game': window.skEditPreset(''); return;
    case 'new-group': window.skEditGroup('');
  }
}
function pickTab(id) {
  if (id === st.tab) return;
  const from = take(coverHere());
  st.tab = id;
  // Back cleared "Tonight" on the steps (library.js); it still holds here
  if (id === 'new' && st.tonight) { window._skPendingRoomGame = { ...st.tonight, at: Date.now() }; if (window.skHostGameNote) window.skHostGameNote(st.tonight.name); }
  draw(true);
  fly(from, coverHere());
}
const focusSheet = () => { const x = $('host-start').querySelector('.ps-sheet .ps-round'); if (x) x.focus({ preventScroll: true }); };
function askWho(id) {
  if (!groups().length) { window.hostWith(id, ''); return; }
  st.game = id; draw(); focusSheet();
}
function pickFor(id) {
  st.group = id; st.q = ''; draw(); focusSheet();
  ensureCollection().then(() => { if (st.open && st.group === id) draw(); }).catch(() => {});
}
function shut() {
  const act = st.group ? 'other' : 'ask', id = st.group || st.game;
  st.group = ''; st.game = ''; draw();
  const b = [...$('host-start').querySelectorAll('[data-hs="' + act + '"]')].find(q => q.dataset.id === id); if (b) b.focus({ preventScroll: true });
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

// ── A group on the three steps ───────────────
function note() {
  const g = groupById(holding), logo = $('create-logo'), was = $('create-group-note');
  if (was) was.remove();
  if (!g || !logo) return;
  const n = document.createElement('div'), game = window._skPendingRoomGame;
  n.id = 'create-group-note'; n.className = 'create-game-note' + (game ? ' hs-both' : ''); // with a game: one card for both
  if (game) n.innerHTML = presetArt({ boardGame: game }, 34) + '<span class="ps-text"><strong>' + esc(game.name) + '</strong><span>With ' + esc(g.name) + '</span></span>' + facesHTML(peopleOf(g), 30) + '<button type="button" class="create-game-note-x" aria-label="Without ' + esc(g.name) + '">' + ic(X, 16) + '</button>';
  else n.innerHTML = facesHTML(peopleOf(g).filter(p => !p.me), 28) + '<span>With <strong>' + esc(g.name) + '</strong></span><button type="button" class="create-game-note-x" aria-label="Without ' + esc(g.name) + '">' + ic(X, 16) + '</button>';
  n.querySelector('button').addEventListener('click', () => { holding = ''; st.tab = 'new'; note(); draw(); });
  logo.insertAdjacentElement('afterend', n);
}
// The steps, with this group. The host's own player is known, so step 1 is only shown when something is missing there
// game: { name, cid, dbId } or null (picked in the lobby)
function setUp(id, game) {
  holding = id; st.group = '';
  if (game) { window._skPendingRoomGame = { ...game, at: Date.now() }; if (window.skHostGameNote) window.skHostGameNote(game.name); }
  else if (window.skClearHostGame) window.skClearHostGame();
  draw(); note();
  window.createNextStep();
}
function forget() { st.open = false; st.tab = ''; st.group = ''; st.game = ''; st.q = ''; st.tonight = null; holding = ''; note(); draw(); }

// Host Room with a group or a game preset already picked (Presets screen): straight to its question
window.openHostStart = function (pick) {
  window.showCreateRoom();
  if (!st.open || !pick) return;
  if (groupById(pick.group)) { st.tab = 'groups'; draw(true); pickFor(pick.group); }
  else if (presetById(pick.game)) { st.tab = 'games'; draw(true); askWho(pick.game); }
};
// Host a preset from somewhere else (Presets, a game page): asks who is playing when there are groups. True if the room is there
window.skHostPreset = async function (id) {
  if (!groups().length) return window.hostWith(id, '');
  window.openHostStart({ game: id });
  return false;
};
// "Play this tonight" on a game page (library.js), right after it opened Host Room
window.skHostTonight = function (game) {
  if (!st.open) return;
  st.tonight = game; draw();
};
// ...and its cover comes along from the game page. Without the choices (tour, quick game) it goes to the note on step 1
let enterT = 0;
window.skCoverToHost = function (from) {
  if (!from) return;
  const box = $('host-start');
  if (st.open && box) { box.classList.add('hs-enter'); clearTimeout(enterT); enterT = setTimeout(() => box.classList.remove('hs-enter'), 1000); }
  fly(from, coverHere() || document.querySelector('#create-game-note .sk-gcover'));
};

function wire() {
  const { showCreateRoom, createRoom } = window;
  window.showCreateRoom = function () {
    forget();
    showCreateRoom.apply(this, arguments);
    if (!withTabs()) return;
    st.open = true;
    draw(true);
    loadPeople();
    if (window.skEnsureCollection && gamePresets().some(p => p.boardGame)) window.skEnsureCollection().then(() => { if (st.open && st.tab === 'games') draw(); }).catch(() => {});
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
  // Back: closes a sheet; a held group goes to Preset Groups; a tab goes to the three choices. From there: Home
  let backFrom = null; // taken on window, before library.js clears the note its cover is on
  window.addEventListener('click', e => { backFrom = st.open && e.target.closest && e.target.closest('#screen-create > .sk-back') ? take(coverHere()) : null; }, true);
  document.addEventListener('click', e => {
    if (!st.open || !e.target.closest || !e.target.closest('#screen-create > .sk-back')) return;
    if (!st.tab && !holding) { // the choices: Home, or the game page that "Play this tonight" was tapped on (v617)
      const g = st.tonight, from = backFrom;
      if (!g || !g.cid || !window.skBackToGame || !window.skBackToGame(g.cid, from)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (window.skClearHostGame) window.skClearHostGame();
      window.goHome(); // under the game page
      return;
    }
    e.preventDefault(); e.stopImmediatePropagation();
    if (st.group || st.game) { shut(); return; }
    const was = holding, from = was ? null : backFrom;
    holding = ''; st.tab = was ? 'groups' : '';
    window.expandCreateStep(1);
    note(); draw(true);
    fly(from, coverHere());
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && st.open && (st.group || st.game) && !document.querySelector('#presets-screen.show')) { e.preventDefault(); e.stopImmediatePropagation(); shut(); } }, true);
  new MutationObserver(() => { if (st.open && st.tab === 'new') draw(); }).observe(step1(), { attributes: true, attributeFilter: ['class'] });
  const again = () => { if (st.open && $('screen-create').classList.contains('active')) draw(); };
  window.addEventListener('sk-people-changed', again);
  window.addEventListener('sk-presets-changed', again);
}
if (document.readyState === 'complete') wire(); else document.addEventListener('DOMContentLoaded', wire);
