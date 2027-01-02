// presets.js — Presets (v612): Profile → Presets, and Add Players in the lobby.
// Mockup: Design canvas "SideKick: health and points on the turn screen", page "Presets".
//
// A player is one person, a game is HOW it is played, a group is WHO plays.
//   Players  saved people who play from this phone (people.js)
//   Games    what used to be Preset Rooms: game, turn direction, features (profile-sync.js, voicePresets)
//   Groups   people in seat order plus a usual game (people.js)
// Full screen #presets-screen: home (three tabs) · game editor · group editor. Add Players is #add-players.
// The player editor is the Create Player card (#standin-player-overlay, info-overlays.js): this file wraps
// its window functions, so the lobby, Manage Players and Presets all use one card.
// Hosting lives in host-presets.js. Styles: css/presets.css. The old editor in tours.js
// (#voice-presets-overlay, #voice-preset-edit-overlay) is no longer opened.
import { ref, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { avatarHTML, isImageAvatar } from './avatars-profile.js';
import { FEATURE_DEFS_GRID, HIDDEN_FEATURES, enoughOn } from './feature-data.js?v=352';
import { haptic } from './haptics.js';
import { seatGroup } from './host-presets.js';
import { _standinAvatar, _standinColor, set__standinAvatar, set__standinColor, standinSub, updateStandinAvatarBtn, updateStandinColorBtn } from './info-overlays.js';
import { db, isCreator, isHost, localPlayers, roomCode, uid } from './main.js';
import { MOST_IN_GROUP, deleteGroup, deletePlayer, friendUids, groups, inRoom, lastPlayed, loadPeople, peopleOf, person, playerNamed, rememberPlayed, roomPlayer, saveGroup, savePlayer, savedPlayers, signedIn } from './people.js';
import { atLimit, limitNow, showLimit } from './tier.js';
import { page } from './pages.js';

export const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ic = (p, s = 20, w = 2.4) => '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const P = {
  back: '<path d="M15 18l-6-6 6-6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', ok: '<path d="M5 12.500l4.700 4.700L19 7.500"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>', up: '<path d="M6 15l6-6 6 6"/>', go: '<path d="M9 5l7 7-7 7"/>'
};
const BOLT = '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>';
const $ = id => document.getElementById(id);
const toast = m => { if (window.showToast) window.showToast(m); };
const ask = (m, o) => (window.showConfirm ? window.showConfirm(m, o) : Promise.resolve(confirm(m)));
const DIRS = [['cw', 'Left'], ['ccw', 'Right'], ['both', 'Both ways']];

export function face(p, size) {
  const s = size || 46, inner = isImageAvatar(p.avatar) ? avatarHTML(p.avatar, Math.round(s * 0.76)) : p.avatar && p.avatar !== '👤' ? esc(p.avatar) : '<b>' + esc((p.name.trim()[0] || '?').toUpperCase()) + '</b>';
  return '<span class="ps-face" style="--c:' + esc(p.color) + ';--sz:' + s + 'px">' + inner + '</span>';
}
export const facesHTML = (list, size) => '<span class="ps-faces">' + list.slice(0, 5).map(p => face(p, size)).join('') + (list.length > 5 ? '<span class="ps-face ps-extra" style="--sz:' + size + 'px"><b>+' + (list.length - 5) + '</b></span>' : '') + '</span>';
// A preset's game cover, or a bolt when it has no game
export const presetArt = (p, w) => '<span class="ps-art" style="--w:' + w + 'px">' + (p && p.boardGame && p.boardGame.name && window.skGameCover ? window.skGameCover(p.boardGame, w) : '<span class="ps-bolt">' + ic(BOLT, Math.round(w * 0.5), 2) + '</span>') + '</span>';
export const gamePresets = () => (signedIn() && window.getVoicePresets ? window.getVoicePresets().filter(p => p && p.id && p.name) : []);
export const presetById = id => gamePresets().find(p => p.id === id) || null;

export const shownFeatures = () => FEATURE_DEFS_GRID.filter(f => !HIDDEN_FEATURES.includes(f.key) && (!f.creatorOnly || isCreator));
export function counterText(c) {
  const list = c && c.list ? Object.entries(c.list) : [];
  if (!list.length) return '';
  if (list.length > 1) return list.length + ' counters';
  const [k, v] = list[0];
  return (k === 'own' ? v.name : { health: 'Health', points: 'Points', coins: 'Coins' }[k]) + ' ' + v.start;
}
const featureChips = p => shownFeatures().filter(f => f.key !== 'turns' && p.features && p.features[f.key]).map(f => (f.key === 'counters' ? '<span class="on">' + esc(counterText(p.features.counters) || 'Counters') + '</span>' : '<span>' + esc(f.name) + '</span>')).join('');
export const turnText = p => (p.features && p.features.turns === false ? 'Everyone plays at once' : {  cw: 'Turns go left', ccw: 'Turns go right', both: 'Turns go both ways' }[p.turn && p.turn.passDirection] || 'No turn direction');

// ═══════════════════════════════════════════
//  1. THE SCREEN
// ═══════════════════════════════════════════
const st = { open: false, stack: [], tab: 'players' };
const top = () => st.stack[st.stack.length - 1];
let box = null;
function root() {
  if (box) return box;
  box = document.createElement('div');
  box.id = 'presets-screen'; box.className = 'ps-root';
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Presets');
  box.addEventListener('click', onClick);
  box.addEventListener('input', onInput);
  document.body.appendChild(box);
  return box;
}
const head = t => '<header class="ps-head"><button type="button" class="ps-round" data-ps="back" aria-label="Back">' + ic(P.back, 22) + '</button><h1>' + esc(t) + '</h1><span class="ps-gap"></span></header>';
const lead = t => '<p class="ps-lead">' + t + '</p>';
const pen = (act, id, name) => '<button type="button" class="ps-pen" data-ps="' + act + '" data-id="' + esc(id) + '" aria-label="Edit ' + esc(name) + '">' + ic(P.pen, 18, 2.2) + '</button>';
const add = (act, t) => '<button type="button" class="ps-add" data-ps="' + act + '">' + ic(P.plus, 21, 2.8) + t + '</button>';

function homeView() {
  const tabs = [['players', 'Players'], ['games', 'Games'], ['groups', 'Groups']];
  let b = '', foot = '';
  if (st.tab === 'players') {
    b = lead('People who play on your phone. Tap them in the lobby to add them to a game.') + '<div class="ps-grid2">'
      + savedPlayers().map(p => '<button type="button" class="ps-person" data-ps="player" data-id="' + esc(p.id) + '" aria-label="Edit ' + esc(p.name) + '">' + face(person('p:' + p.id), 78) + '<span class="ps-name">' + esc(p.name) + '</span><i>' + ic(P.pen, 17, 2.2) + '</i></button>').join('')
      + '<button type="button" class="ps-person ps-new" data-ps="player-new"><span class="ps-plus">' + ic(P.plus, 26, 2.8) + '</span><span class="ps-name">New player</span></button></div>';
  } else if (st.tab === 'games') {
    const list = gamePresets();
    b = lead('How a game is played: the turn order and the features you use.')
      + list.map(p => '<section class="ps-card"><div class="ps-row">' + presetArt(p, 46) + '<div class="ps-text"><strong>' + esc(p.name) + '</strong><span>' + turnText(p) + '</span></div>' + pen('game', p.id, p.name) + '</div>'
        + '<div class="ps-row ps-under"><div class="ps-chips">' + featureChips(p) + '</div><button type="button" class="ps-small" data-ps="host-game" data-id="' + esc(p.id) + '" aria-label="Host ' + esc(p.name) + '">Host</button></div></section>').join('')
      + (list.length ? '' : '<div class="ps-empty">Do you play a game the same way every time? Save it once, then host it in one tap.</div>');
    foot = add('game-new', 'New game preset');
  } else {
    const list = groups();
    b = lead('Who plays together, in the order they sit.')
      + list.map(g => {
        const who = peopleOf(g), game = presetById(g.game);
        return '<section class="ps-card"><div class="ps-row"><strong class="ps-title">' + esc(g.name) + '</strong>' + pen('group', g.id, g.name) + '</div>'
          + '<div class="ps-row ps-who">' + facesHTML(who, 44) + '<span>' + esc(who.map(p => p.name).join(', ')) + '</span></div>'
          + '<div class="ps-row ps-btns">' + (game ? '<button type="button" class="ps-main" data-ps="play" data-id="' + esc(g.id) + '"><span>Play ' + esc(game.name) + '</span></button><button type="button" class="ps-second" data-ps="host-group" data-id="' + esc(g.id) + '">Other game</button>'
            : '<button type="button" class="ps-main" data-ps="host-group" data-id="' + esc(g.id) + '">Pick a game</button>') + '</div></section>';
      }).join('')
      + (list.length ? '' : '<div class="ps-empty">Save the people you play with, on your phone or with their own, and get them all into a room at once.</div>');
    foot = add('group-new', 'New group');
  }
  return head('Presets') + '<div class="ps-tabs" role="group" aria-label="Presets">' + tabs.map(([k, n]) => '<button type="button" data-ps="tab" data-id="' + k + '" aria-pressed="' + (st.tab === k) + '">' + n + '</button>').join('') + '</div>'
    + '<div class="ps-scroll">' + b + '</div>' + (foot ? '<footer class="ps-foot">' + foot + '</footer>' : '');
}

// ── Game preset ──────────────────────────────
function gameDraft(id, from) {
  const p = id ? presetById(id) : null;
  if (p) return { id, old: p, name: p.name, game: p.boardGame && p.boardGame.name ? p.boardGame : null, dir: (p.turn && p.turn.passDirection) || 'cw', f: { ...(p.features || {}), turns: !(p.features && p.features.turns === false), counters: window.skCleanCounters(p.features && p.features.counters) } };
  return { id: '', old: null, name: from ? from.name.slice(0, 40) : '', game: from || null, dir: 'cw', f: { turns: true, awards: false, counters: false } };
}
function gameView(v) {
  const d = v.d, g = d.game;
  return head(d.id ? 'Game Preset' : 'New Game Preset') + '<div class="ps-scroll">'
    + '<div class="ps-card ps-row ps-pick"><button type="button" data-ps="pick-game">' + (g ? presetArt({ boardGame: g }, 44) : '<span class="ps-plus ps-plus-sm">' + ic(P.plus, 22, 2.8) + '</span>')
    + '<span class="ps-text"><strong>' + (g ? esc(g.name) : 'Add a game') + '</strong><span>' + (g ? 'Set in the lobby for you' : 'Or pick one in the lobby') + '</span></span><b class="ps-act">' + (g ? 'Change' : ic(P.go, 18)) + '</b></button></div>'
    + '<div><label class="ps-label" for="ps-game-name">Preset name</label><input id="ps-game-name" class="ps-field" type="text" maxlength="40" placeholder="Name this preset" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="' + esc(d.name) + '"></div>'
    + '<div role="group" aria-labelledby="ps-l-feat"><div class="ps-label" id="ps-l-feat">Features</div><div class="ps-feats">' + shownFeatures().map(f => {
      const on = !!d.f[f.key], sub = f.key === 'counters' && on ? counterText(d.f.counters) : '';
      return '<button type="button" class="ps-opt ps-feat" data-ps="feat" data-id="' + f.key + '" aria-pressed="' + on + '"><span>' + esc(f.name) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + (on ? ic(P.ok, 20, 3.2) : '') + '</button>';
    }).join('') + '</div></div>'
    + (!d.f.turns ? '' : '<div role="group" aria-labelledby="ps-l-dir"><div class="ps-label" id="ps-l-dir">Turns go</div><div class="ps-dirs">' + DIRS.map(([k, n]) => '<button type="button" class="ps-opt" data-ps="dir" data-id="' + k + '" aria-pressed="' + (d.dir === k) + '">' + n + '</button>').join('') + '</div></div>')
    + (d.id ? '<button type="button" class="ps-delete" data-ps="game-delete">Delete this preset</button>' : '')
    + '</div><footer class="ps-foot"><button type="button" class="ps-main ps-save" data-ps="game-save"' + saveState(gameWhy(d)) + '</button></footer>';
}
const gameWhy = d => (!d.name.trim() ? 'Name it to save' : enoughOn(d.f) ? '' : 'Turn on a feature to save');
const saveState = why => (why ? ' aria-disabled="true">' + why : '>Save');
async function saveGame(v) {
  const d = v.d;
  if (gameWhy(d)) { const f = $('ps-game-name'); if (f && !d.name.trim()) f.focus(); return; }
  if (!d.id && limitMet('preset', gamePresets().length)) return;
  const name = d.name.trim(), f = {};
  FEATURE_DEFS_GRID.forEach(x => { f[x.key] = x.key === 'counters' ? window.skCleanCounters(d.f.counters) : !!d.f[x.key]; });
  const g = d.game, p = {
    id: d.id || 'vp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    name, phrase: window.normalizePhrase(name), gameName: name, voiceEnabled: false,
    boardGame: g ? { name: g.name, cid: g.cid || null, dbId: g.dbId || null } : null,
    turn: { turnMode: 'classic', passDirection: d.dir, speedMode: '' }, features: f,
    createdAt: (d.old && d.old.createdAt) || Date.now()
  };
  window.saveVoicePreset(p);
  window.dispatchEvent(new CustomEvent('sk-presets-changed'));
  if (v.done) v.done(p.id);
  pop();
}

// ── Group ────────────────────────────────────
function groupDraft(id) {
  const g = id ? groups().find(x => x.id === id) : null;
  return g ? { id, name: g.name, who: g.who.filter(k => !k.startsWith('p:') || person(k)), game: presetById(g.game) ? g.game : '' } : { id: '', name: '', who: ['me'], game: '' };
}
// d.who can hold a friend who isn't loaded yet (or anymore): kept, not shown
const groupWhy = d => (d.who.filter(person).length < 2 ? 'Add someone to save' : d.name.trim() ? '' : 'Name the group to save');
function groupView(v) {
  const d = v.d, game = presetById(d.game), full = d.who.length >= MOST_IN_GROUP;
  const rest = full ? [] : savedPlayers().map(p => 'p:' + p.id).concat(friendUids().map(u => 'f:' + u)).filter(k => !d.who.includes(k)).map(person).filter(Boolean);
  return head(d.id ? 'Group' : 'New Group') + '<div class="ps-scroll">'
    + '<div><label class="ps-label" for="ps-group-name">Group name</label><input id="ps-group-name" class="ps-field" type="text" maxlength="30" placeholder="Family night" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="' + esc(d.name) + '"></div>'
    + '<div><div class="ps-label">Who plays, in the order you sit</div><ol class="ps-seats">' + d.who.map(person).filter(Boolean).map((p, i) => '<li><b>' + (i + 1) + '</b>' + face(p, 42) + '<span class="ps-text"><strong>' + esc(p.name) + '</strong><span>' + (p.me ? 'You' : p.friend ? 'Gets an invite' : 'On your phone') + '</span></span>'
      + (i ? '<button type="button" class="ps-ghost" data-ps="up" data-id="' + esc(p.key) + '" aria-label="Move ' + esc(p.name) + ' up">' + ic(P.up, 20, 2.6) + '</button>' : '<span class="ps-ghost"></span>')
      + (p.me ? '<span class="ps-ghost"></span>' : '<button type="button" class="ps-ghost" data-ps="out" data-id="' + esc(p.key) + '" aria-label="Remove ' + esc(p.name) + '">' + ic(P.x, 17) + '</button>') + '</li>').join('') + '</ol></div>'
    + (full ? '' : '<div><div class="ps-label">Tap to add</div><div class="ps-strip">' + rest.map(p => '<button type="button" data-ps="in" data-id="' + esc(p.key) + '" aria-label="Add ' + esc(p.name) + '">' + face(p, 50) + '<span>' + esc(p.name) + '</span></button>').join('')
      + '<button type="button" data-ps="in-new"><span class="ps-plus ps-plus-dash">' + ic(P.plus, 21, 2.6) + '</span><span>New</span></button></div></div>')
    + '<div class="ps-card ps-row ps-pick"><button type="button" data-ps="pick-usual">' + (game ? presetArt(game, 38) : '<span class="ps-plus ps-plus-sm">' + ic(P.plus, 20, 2.8) + '</span>') + '<span class="ps-text ps-flip"><span>Usual game</span><strong>' + (game ? esc(game.name) : 'None yet') + '</strong></span><b class="ps-act">' + (game ? 'Change' : ic(P.go, 18)) + '</b></button></div>'
    + (d.id ? '<button type="button" class="ps-delete" data-ps="group-delete">Delete this group</button>' : '')
    + '</div><footer class="ps-foot"><button type="button" class="ps-main ps-save" data-ps="group-save"' + saveState(groupWhy(d)) + '</button></footer>' + (v.sheet ? usualSheet(d) : '');
}
function usualSheet(d) {
  const row = (id, art, name, sub) => '<button type="button" class="ps-choice" data-ps="usual" data-id="' + esc(id) + '" aria-pressed="' + (d.game === id) + '">' + art + '<span class="ps-text"><strong>' + esc(name) + '</strong>' + (sub ? '<span>' + sub + '</span>' : '') + '</span></button>';
  return '<div class="ps-veil" data-ps="sheet-close"></div><section class="ps-sheet" role="dialog" aria-label="Usual game"><div class="ps-sheet-head"><button type="button" class="ps-round" data-ps="sheet-close" aria-label="Close">' + ic(P.x, 19) + '</button><h2>Usual game</h2><span class="ps-gap"></span></div><div class="ps-sheet-body">'
    + gamePresets().map(p => row(p.id, presetArt(p, 38), p.name, turnText(p))).join('')
    + row('', '<span class="ps-plus ps-plus-sm">' + ic(P.x, 18) + '</span>', 'No usual game', 'Pick one each time') + '</div>' + add('usual-new', 'New game preset') + '</section>';
}
function saveGroupDraft(v) {
  const d = v.d, why = groupWhy(d);
  if (why) { const f = $('ps-group-name'); if (f && d.who.length > 1) f.focus(); return; }
  if (!d.id && limitMet('group', groups().length)) return;
  saveGroup(d);
  pop();
}

function limitMet(kind, n) { if (!atLimit(kind, n)) return false; showLimit(kind); return true; }

// ── Drawing and moving around ────────────────
function render(up) {
  if (!st.open) return;
  const el = root(), v = top(), old = el.querySelector('.ps-scroll'), y = !up && old ? old.scrollTop : 0, strip = el.querySelector('.ps-strip'), sx = strip ? strip.scrollLeft : 0;
  const f = document.activeElement, was = f && el.contains(f) ? (f.id ? '#' + f.id : f.dataset.ps ? '[data-ps="' + f.dataset.ps + '"]' + (f.dataset.id ? '[data-id="' + CSS.escape(f.dataset.id) + '"]' : '') : '') : '';
  el.innerHTML = '<div class="ps-screen">' + (v.v === 'game' ? gameView(v) : v.v === 'group' ? groupView(v) : homeView()) + '</div>';
  page(el, st.stack.length + ':' + v.v, st.stack.length);
  const s = el.querySelector('.ps-scroll'); if (s && y) s.scrollTop = y;
  const n = el.querySelector('.ps-strip'); if (n && sx) n.scrollLeft = sx;
  const b = was && el.querySelector(was); if (b) b.focus({ preventScroll: true });
}
function show(stack) {
  const was = st.open;
  st.open = true; st.stack = stack;
  root().classList.add('show');
  render(true);
  const b = box.querySelector('.ps-round'); if (b) b.focus({ preventScroll: true });
  if (was) return;
  loadPeople();
  if (window.skEnsureCollection && gamePresets().some(p => p.boardGame)) window.skEnsureCollection().then(() => render()).catch(() => {});
}
function push(v) { v.was = JSON.stringify(v.d); st.stack.push(v); render(true); }
function pop() { if (st.stack.length > 1) { st.stack.pop(); render(true); } else close(); }
export function closePresets() { close(); }
function close() { st.open = false; st.stack = []; if (box) { box.classList.remove('show'); box.innerHTML = ''; } }
async function back() {
  const v = top();
  if (v.sheet) { v.sheet = false; render(); return; }
  if (v.d && JSON.stringify(v.d) !== v.was && !(await ask('What you changed here won’t be saved.', { title: 'Leave Without Saving?', ok: 'Leave', cancel: 'Keep Editing', icon: 'leave', danger: true }))) return;
  if (st.open && top() === v) pop();
}
window.openPresets = function (tab) {
  if (!signedIn()) { toast('Sign in to save players, games and groups'); if (window.openAccountOverlay) window.openAccountOverlay(); return; }
  haptic(5);
  st.tab = ['players', 'games', 'groups'].includes(tab) ? tab : st.tab;
  show([{ v: 'home' }]);
};
function openGame(id, from, done) {
  if (!id && limitMet('preset', gamePresets().length)) return;
  const v = { v: 'game', d: gameDraft(id, from), done };
  if (st.open) push(v); else { v.was = JSON.stringify(v.d); show([v]); }
}

// From a game page in My Collection (library.js, through tours.js)
window.skEditPreset = (id, game) => openGame(id, game);
// From Host Room's Groups tab: a new group on its own, back to Host Room after
window.skEditGroup = id => {
  if (!id && limitMet('group', groups().length)) return;
  const v = { v: 'group', d: groupDraft(id) };
  if (st.open) push(v); else { v.was = JSON.stringify(v.d); show([v]); }
};

async function onClick(e) {
  const b = e.target.closest('[data-ps]');
  if (!b || !st.open) return;
  const a = b.dataset.ps, id = b.dataset.id || '', v = top(), d = v.d;
  haptic(5);
  switch (a) {
    case 'back': back(); return;
    case 'tab': st.tab = id; render(true); return;
    case 'player': openSaved(id); return;
    case 'player-new': openSaved(''); return;
    case 'game': openGame(id); return;
    case 'game-new': openGame(''); return;
    case 'group': push({ v: 'group', d: groupDraft(id) }); return;
    case 'group-new': if (!limitMet('group', groups().length)) push({ v: 'group', d: groupDraft('') }); return;
    case 'host-game': if (groups().length) close(); window.skHostPreset(id).then(ok => { if (ok) close(); }); return;
    case 'host-group': close(); window.openHostStart({ group: id }); return;
    case 'play': { const g = groups().find(x => x.id === id); if (g && await window.hostWith(g.game, g.id)) close(); return; }
    // Game preset
    case 'pick-game': window.openPresetGamePicker(d.game, g => {
      const old = d.game && d.game.name;
      if (g && (!d.name.trim() || d.name === old)) d.name = g.name.slice(0, 40);
      d.game = g; render();
    }); return;
    case 'dir': d.dir = id; render(); return;
    case 'feat':
      if (id === 'counters') window.openCounterSetup({ cfg: d.f.counters, done: c => { d.f.counters = c; render(); } }); // picking nothing there turns it off
      else { d.f[id] = !d.f[id]; render(); }
      return;
    case 'game-save': saveGame(v); return;
    case 'game-delete':
      if (!(await ask('Your room settings for it are gone after this.', { title: 'Delete ' + d.old.name + '?', ok: 'Delete', cancel: 'Keep', icon: 'trash', danger: true }))) return;
      window.deleteVoicePreset(d.id);
      window.dispatchEvent(new CustomEvent('sk-presets-changed'));
      if (st.open && top() === v) pop();
      return;
    // Group
    case 'in': if (d.who.length < MOST_IN_GROUP) d.who.push(id); render(); return;
    case 'in-new': openSaved('', p => { if (d.who.length < MOST_IN_GROUP) d.who.push('p:' + p.id); render(); }); return;
    case 'out': d.who = d.who.filter(k => k !== id); render(); return;
    case 'up': { const seen = d.who.filter(person), to = d.who.indexOf(seen[seen.indexOf(id) - 1]); if (to >= 0) { d.who.splice(d.who.indexOf(id), 1); d.who.splice(to, 0, id); } render(); return; }
    case 'pick-usual': if (gamePresets().length) { v.sheet = true; render(); } else openGame('', null, x => { d.game = x; }); return;
    case 'usual': d.game = id; v.sheet = false; render(); return;
    case 'usual-new': v.sheet = false; render(); openGame('', null, x => { d.game = x; }); return;
    case 'sheet-close': v.sheet = false; render(); return;
    case 'group-save': saveGroupDraft(v); return;
    case 'group-delete':
      if (!(await ask('The people in it stay saved.', { title: 'Delete This Group?', ok: 'Delete', cancel: 'Keep', icon: 'trash', danger: true }))) return;
      deleteGroup(d.id);
      if (st.open && top() === v) pop();
  }
}
function onInput(e) {
  const v = top();
  if (!v || !v.d || !/^ps-(game|group)-name$/.test(e.target.id)) return;
  v.d.name = e.target.value;
  const why = v.v === 'game' ? gameWhy(v.d) : groupWhy(v.d), b = box.querySelector('.ps-save');
  b.textContent = why || 'Save';
  if (why) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
}

// ═══════════════════════════════════════════
//  2. THE CREATE PLAYER CARD
// ═══════════════════════════════════════════
// form.mode  'room': a new player in this room · 'edit': a created player already in the room · 'saved': only in Presets
let form = { mode: 'room' };
const cardOpen = () => !!($('standin-player-overlay') && $('standin-player-overlay').classList.contains('show'));
function dressCard() {
  const saved = form.mode === 'saved', sub = $('standin-sub'), sw = $('standin-keep'), full = atLimit('player', savedPlayers().length);
  $('standin-title').textContent = form.mode === 'edit' || form.id ? 'Edit Player' : saved ? 'New Player' : 'Create Player';
  if (sub) sub.textContent = saved ? 'Saved for your games' : standinSub();
  if (saved) $('standin-save-btn').textContent = 'Save';
  if (sw) {
    sw.hidden = form.mode !== 'room' || !signedIn() || !!(window.skInTour && window.skInTour());
    form.keep = !sw.hidden && !full;
    sw.setAttribute('aria-checked', String(form.keep));
    sw.setAttribute('aria-disabled', String(full));
    $('standin-keep-note').textContent = full ? (limitNow('player') ? 'You have ' + savedPlayers().length + ' saved ' + (savedPlayers().length === 1 ? 'player' : 'players') + ', the most for this account' : 'This account can’t save players') : 'Only you can see your saved players';
  }
  $('standin-delete').hidden = !(saved && form.id);
  $('standin-player-overlay').classList.toggle('ps-over', st.open || addOpen);
}
window.flipStandinKeep = function () {
  if (!form.keep && atLimit('player', savedPlayers().length)) { showLimit('player'); return; }
  form.keep = !form.keep; haptic(5);
  $('standin-keep').setAttribute('aria-checked', String(form.keep));
};
window.deleteSavedStandin = async function () {
  const p = savedPlayers().find(x => x.id === form.id);
  if (!p || !(await ask('They also leave your groups. Games they already played stay in your history.', { title: 'Delete ' + p.name + '?', ok: 'Delete', cancel: 'Keep', icon: 'trash', danger: true }))) return;
  deletePlayer(p.id);
  window.closeStandinOverlay();
};
let openCard = null; // the card as info-overlays.js opens it
function openSaved(id, done) {
  if (!id && limitMet('player', savedPlayers().length)) return;
  const p = id ? savedPlayers().find(x => x.id === id) : null;
  openCard();
  if (p) {
    $('standin-name').value = p.name;
    set__standinColor(p.color); set__standinAvatar(p.avatar === '👤' ? '' : p.avatar);
    updateStandinColorBtn(); updateStandinAvatarBtn();
  }
  form = { mode: 'saved', id: p ? p.id : '', done };
  dressCard();
}
function openNew() { openCard(); form = { mode: 'room' }; dressCard(); }

function wire() {
  const { openStandinOverlay, createStandinPlayer } = window;
  openCard = openStandinOverlay;
  window.openStandinOverlay = function (id) {
    if (id) { openStandinOverlay(id); form = { mode: 'edit' }; dressCard(); return; }
    if (signedIn() && !(window.skInTour && window.skInTour()) && savedPlayers().length) openAdd(); else openNew();
  };
  window.createStandinPlayer = async function () {
    const name = $('standin-name').value.trim(), me = { name, color: _standinColor || '', avatar: _standinAvatar || '' };
    const fail = m => { const e = $('standin-error'); e.textContent = m; e.style.display = ''; };
    if (form.mode === 'saved') {
      if (!name) return fail('Enter a player name');
      if (playerNamed(name, form.id)) return fail('You already saved a player with that name');
      const p = savePlayer({ ...me, id: form.id }), done = form.done;
      window.closeStandinOverlay(); haptic(15);
      if (p && done) done(p);
      return;
    }
    const keep = form.mode === 'room' && form.keep;
    await createStandinPlayer();
    drawAdd();
    if (cardOpen() || !keep) return; // still open: something is missing, and the card says what
    const old = playerNamed(name), p = savePlayer({ ...me, id: old && old.id });
    if (p) rememberPlayed(roomCode, [p.id]);
  };
}
if (document.readyState === 'complete') wire(); else document.addEventListener('DOMContentLoaded', wire);

// ═══════════════════════════════════════════
//  3. ADD PLAYERS (lobby and Manage Players)
// ═══════════════════════════════════════════
let addOpen = false, sel = [], addBox = null;
// Last time, then every group: who of them can be added now
function sets() {
  const here = p => (p.me ? true : p.friend ? (localPlayers || []).some(x => x.authUid && x.authUid === p.uid) || inRoom(localPlayers, p) : inRoom(localPlayers, p));
  const list = lastPlayed(roomCode).length ? [{ id: 'last', name: 'Last time', keys: lastPlayed(roomCode).map(id => 'p:' + id) }] : [];
  groups().forEach(g => list.push({ id: g.id, name: g.name, keys: g.who, seats: g.who }));
  return list.map(s => ({ ...s, keys: s.keys.map(person).filter(p => p && !here(p)).map(p => p.key) })).filter(s => s.keys.length);
}
function openAdd() {
  if (!isHost || !roomCode) return;
  if (!addBox) {
    addBox = document.createElement('div');
    addBox.id = 'add-players'; addBox.className = 'ps-root ps-layer';
    addBox.addEventListener('click', addClick);
    document.body.appendChild(addBox);
  }
  addOpen = true; sel = []; haptic(5);
  drawAdd();
  addBox.classList.add('show');
  const x = addBox.querySelector('.ps-round'); if (x) x.focus({ preventScroll: true });
  loadPeople();
}
function closeAdd() { addOpen = false; if (addBox) { addBox.classList.remove('show'); addBox.innerHTML = ''; } }
function drawAdd() {
  if (!addOpen) return;
  const list = savedPlayers().map(p => person('p:' + p.id)), all = sets(), old = addBox.querySelector('.ps-sheet-body'), y = old ? old.scrollTop : 0, row = addBox.querySelector('.ps-sets'), sx = row ? row.scrollLeft : 0;
  sel = sel.filter(k => { const p = person(k); return p && !(p.friend ? false : inRoom(localPlayers, p)); });
  const friends = sel.map(person).filter(p => p.friend), n = sel.length - friends.length, names = friends.map(p => p.name).join(' and ');
  const label = !sel.length ? 'Tap who is playing' : (n ? 'Add ' + n + (n === 1 ? ' player' : ' players') + (friends.length ? ', invite ' + (friends.length === 1 ? names : friends.length) : '') : 'Invite ' + (friends.length < 3 ? names : friends.length + ' friends'));
  addBox.innerHTML = '<div class="ps-veil" data-add="close"></div><section class="ps-sheet" role="dialog" aria-modal="true" aria-label="Add Players"><div class="ps-sheet-head"><button type="button" class="ps-round" data-add="close" aria-label="Close">' + ic(P.x, 19) + '</button><div><h2>Add Players</h2><span>They play from your phone</span></div><span class="ps-gap"></span></div>'
    + (all.length ? '<div class="ps-sets" role="group" aria-label="Pick a whole group">' + all.map(s => '<button type="button" data-add="set" data-id="' + esc(s.id) + '" aria-pressed="' + (s.keys.length === sel.length && s.keys.every(k => sel.includes(k))) + '">' + esc(s.name) + '</button>').join('') + '</div>' : '')
    + '<div class="ps-sheet-body"><div class="ps-grid3">' + list.map(p => {
      const here = inRoom(localPlayers, p), on = sel.includes(p.key);
      return '<button type="button" class="ps-person ps-tap" data-add="tap" data-id="' + esc(p.key) + '" aria-pressed="' + on + '"' + (here ? ' disabled' : '') + '>' + face(p, 66) + '<span class="ps-name">' + esc(p.name) + '</span>' + (here ? '<em>In</em>' : on ? '<u>' + ic(P.ok, 17, 3.4) + '</u>' : '') + '</button>';
    }).join('') + '<button type="button" class="ps-person ps-new" data-add="new"><span class="ps-plus">' + ic(P.plus, 24, 2.8) + '</span><span class="ps-name">New player</span></button></div></div>'
    + '<button type="button" class="ps-main ps-save" data-add="go"' + (sel.length ? '' : ' aria-disabled="true"') + '><span>' + esc(label) + '</span></button></section>';
  const b = addBox.querySelector('.ps-sheet-body'); if (y) b.scrollTop = y;
  const r = addBox.querySelector('.ps-sets'); if (r && sx) r.scrollLeft = sx;
}
async function addClick(e) {
  const b = e.target.closest('[data-add]');
  if (!b) return;
  const a = b.dataset.add, id = b.dataset.id;
  if (a === 'close') { haptic(5); closeAdd(); return; }
  if (a === 'new') { openNew(); return; }
  haptic(5);
  if (a === 'tap') sel = sel.includes(id) ? sel.filter(k => k !== id) : sel.concat(id);
  if (a === 'set') { const s = sets().find(x => x.id === id), on = b.getAttribute('aria-pressed') === 'true'; sel = on || !s ? [] : s.keys; }
  if (a === 'go') { if (sel.length) { const go = sel, s = sets().find(x => x.keys.length === go.length && x.keys.every(k => go.includes(k))); closeAdd(); await addToRoom(go, s && s.seats); } return; }
  drawAdd();
  const f = addBox.querySelector('[data-add="' + a + '"][data-id="' + CSS.escape(id) + '"]'); if (f) f.focus({ preventScroll: true });
}
// Put these people in the room this phone hosts: created players at the end of the turn order, friends by
// invite. When only the host is there yet, they sit in the group's order (seats)
export async function addToRoom(keys, seats) {
  if (!isHost || !db || !roomCode) return;
  if ((localPlayers || []).length === 1 && $('screen-lobby').classList.contains('active')) {
    try { await seatGroup((seats || ['me'].concat(keys)).map(person).filter(Boolean).slice(0, MOST_IN_GROUP)); } catch { toast('Could not add them. Check your connection.'); }
    return;
  }
  const list = keys.map(person).filter(Boolean), now = localPlayers || [], up = {}, ids = [];
  let order = Math.max(-1, ...now.map(p => (Number.isFinite(p.order) && p.order < 900 ? p.order : -1))) + 1;
  list.filter(p => !p.friend && !p.me && !inRoom(now, p)).forEach(p => { up['rooms/' + roomCode + '/players/' + uid()] = roomPlayer(p, order++); ids.push(p.id); });
  try { if (ids.length) await update(ref(db), up); } catch { toast('Could not add them. Check your connection.'); return; }
  rememberPlayed(roomCode, ids);
  invite(list.filter(p => p.friend));
}
export function invite(friends) {
  friends.forEach(p => window.inviteFriendToRoom(p.uid));
  if (friends.length) toast('Invite sent to ' + friends.map(p => p.name).join(' and '));
}

window.addEventListener('sk-people-changed', () => { render(); drawAdd(); });
window.addEventListener('sk-presets-changed', () => render());
// Signed in (tier.js notices within a second): have the saved people ready before Host Room opens
window.addEventListener('sk-tier-changed', () => { if (signedIn()) loadPeople(); else { closeAdd(); close(); } });
// Escape, and the phone's Back button (back-nav.js): one step back
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || (!st.open && !addOpen)) return;
  if (['app-dialog-overlay', 'color-picker-overlay', 'room-avatar-overlay', 'counters-overlay', 'standin-player-overlay'].some(i => $(i) && $(i).classList.contains('show')) || $('pl-layer')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (addOpen) closeAdd(); else back();
}, true);
