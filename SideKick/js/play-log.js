// play-log.js — Play history.
// A room can name the board game it is playing (rooms/<code>/boardGame, set by
// the host in the lobby). When the game ends the host records who won, the
// result goes to rooms/<code>/result, and every signed-in player's phone saves
// its own copy to privatePhotos/<uid>/_plays/<id> (owner-only, like lists).
// Guests who are not signed in keep their plays in localStorage.
// Plays logged by hand from a game page are stored the same way.
// The Library's game page shows the history (playHistoryHTML).
import { get, ref, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { collectionState, loadCollection, ensureCollection, collectionIsCurrent } from './collection-store.js?v=353';
import { buildOrderedPlayers } from './lobby-render.js';
import { currentUser, db, isHost, myId, myName, roomCode, serverNow } from './main.js';
import { getSavedName } from './account.js';
import { drawGameOver, pickerHTML } from './game-over.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
const X_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

// Library registers a small cover drawer so lists here look like the Library.
let miniCover = g => '<span class="pl-mini" aria-hidden="true">' + esc((g.name || '?').slice(0, 1)) + '</span>';
export function playCover(g) { return miniCover(g); }
export function setMiniCover(fn) { if (typeof fn === 'function') miniCover = fn; }

// ── Stored plays ─────────────────────────────────────
const plays = { list: [], uid: undefined, loading: null };
const localKey = () => 'sk_plays_' + (currentUser ? currentUser.uid : 'guest');
function readLocal() { try { return JSON.parse(localStorage.getItem(localKey()) || '[]') || []; } catch { return []; } }
function writeLocal() { try { localStorage.setItem(localKey(), JSON.stringify(plays.list)); } catch {} }
function playsPath(uid, id) { return 'privatePhotos/' + uid + '/_plays' + (id ? '/' + id : ''); }

// Everything loaded so far (the Display Case counts these)
export function allPlays() { return plays.list; }

// Loads once per signed-in user; resolves true when the list changed.
export function loadPlays() {
  const uid = currentUser ? currentUser.uid : null;
  if (plays.uid === uid && !plays.loading) return Promise.resolve(false);
  if (plays.loading) return plays.loading;
  plays.uid = uid;
  plays.list = readLocal();
  const job = (async () => {
    if (db && uid) {
      try {
        const snap = await get(ref(db, playsPath(uid)));
        const obj = (snap && snap.val()) || {};
        const byId = {};
        plays.list.forEach(p => { if (p && p.id) byId[p.id] = p; });
        // Plays saved while offline go up now
        for (const p of plays.list) if (p && p.id && !obj[p.id]) { try { await set(ref(db, playsPath(uid, p.id)), p); } catch {} }
        Object.keys(obj).forEach(k => { byId[k] = Object.assign({ id: k }, obj[k]); });
        plays.list = Object.values(byId);
        writeLocal();
      } catch {}
    }
    return true;
  })();
  plays.loading = job;
  job.then(() => { if (plays.loading === job) plays.loading = null; });
  return job;
}

// Is this play's game on my shelf?
async function onMyShelf(game) {
  if (!game) return false;
  try { await ensureCollection(); } catch {}
  const n = norm(game.name);
  return (collectionState.games || []).some(g => (game.cid && g.id === game.cid) || (game.dbId && g.dbId && String(g.dbId) === String(game.dbId)) || (n && norm(g.name) === n));
}
window.skOnMyShelf = onMyShelf;
// A free SideKick account keeps a play when the game is on its shelf (v583), a Legendary
// player was in it, or it counts in one of their rivalries. Legendary and Creator keep all.
async function mayKeep(play) {
  if (!currentUser || currentUser.isAnonymous || !window.skTier) return true;
  const t = window.skTier();
  if (t !== 'sidekick') return true;
  if (window.skCountsInRivalry && window.skCountsInRivalry(play)) return true;
  if (await onMyShelf(play.game)) return true;
  const others = Object.values(play.players || {}).map(x => x && x.uid).filter(u => u && u !== currentUser.uid);
  try { return others.length ? await window.skAnyLegendary(others) : false; } catch { return false; }
}
const notKept = new Set(); // plays a free account couldn't keep: Game Over says so (v579)
async function storePlay(play) {
  if (!play || !play.id) return false;
  await loadPlays();
  if (plays.list.some(p => p.id === play.id)) return false;
  if (!(await mayKeep(play))) { notKept.add(play.id); return false; }
  if (plays.list.some(p => p.id === play.id)) return false; // two room updates at once
  notKept.delete(play.id);
  plays.list.push(play);
  writeLocal();
  if (db && currentUser) { try { await set(ref(db, playsPath(currentUser.uid, play.id)), play); } catch {} }
  window.dispatchEvent(new CustomEvent('sk-plays-changed', { detail: { added: play } }));
  return true;
}

// Log a Game (log-game.js) saves its plays here too
export function savePlay(play) { return storePlay(play); }

// Games from before the account existed (guest-keep.js). Kept on every level
export async function keepPlays(list) {
  await loadPlays();
  for (const p of list) {
    notKept.delete(p.id);
    if (db && currentUser) await set(ref(db, playsPath(currentUser.uid, p.id)), p);
    if (!plays.list.some(x => x.id === p.id)) plays.list.push(p);
  }
  writeLocal();
  window.dispatchEvent(new CustomEvent('sk-plays-changed'));
}

export async function deletePlay(id) {
  await loadPlays();
  plays.list = plays.list.filter(p => p.id !== id);
  writeLocal();
  if (db && currentUser) { try { await set(ref(db, playsPath(currentUser.uid, id)), null); } catch {} }
  window.dispatchEvent(new CustomEvent('sk-plays-changed'));
}

// Delete several plays at once (only this person's own copies)
export async function deletePlays(ids) {
  await loadPlays();
  const gone = new Set(ids);
  plays.list = plays.list.filter(p => !gone.has(p.id));
  writeLocal();
  if (db && currentUser && ids.length) {
    const u = {};
    ids.forEach(id => { u[id] = null; });
    try { await update(ref(db, playsPath(currentUser.uid)), u); } catch {}
  }
  window.dispatchEvent(new CustomEvent('sk-plays-changed'));
}

// Profile → Settings → Erase all play history
window.erasePlayHistory = async function() {
  await loadPlays();
  const n = plays.list.length;
  if (!n) { if (window.showAlert) window.showAlert('Your play history is already empty.'); return; }
  const msg = 'Erase all ' + n + (n === 1 ? ' play' : ' plays') + ' from your play history? This can\u2019t be undone. Friends you played with keep their own history.';
  const ok = window.showConfirm ? await window.showConfirm(msg) : confirm(msg);
  if (!ok) return;
  plays.list = [];
  writeLocal();
  if (db && currentUser) { try { await set(ref(db, playsPath(currentUser.uid)), null); } catch {} }
  window.dispatchEvent(new CustomEvent('sk-plays-changed'));
  if (window.showAlert) window.showAlert('Your play history has been erased.');
};

// ── Matching plays to a collection game ──────────────
export function playsFor(g) {
  if (!g) return [];
  const n = norm(g.name);
  return plays.list.filter(p => p && p.game && (
    (p.game.cid && p.game.cid === g.id) ||
    (p.game.dbId && g.dbId && p.game.dbId === g.dbId) ||
    (n && norm(p.game.name) === n)
  )).sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0));
}

// ── Profile card stats (v529): games played · win rate · games in collection ──
// Win rate counts games with a recorded result: you were among the winners,
// or a co-op game everyone won. Games logged with no winner don't count.
export function myPlayStats() {
  let played = 0, decided = 0, wins = 0;
  plays.list.forEach(p => {
    if (!p) return;
    played++;
    const coop = p.outcome === 'coop-won' || p.outcome === 'coop-lost';
    const winners = Array.isArray(p.winners) ? p.winners : [];
    if (!coop && !winners.length) return;
    decided++;
    if (p.outcome === 'coop-won' || (p.me && winners.includes(p.me))) wins++;
  });
  return { played, decided, wins };
}
const hasShelf = () => !window.skTier || window.skTier() !== 'guest';
function drawProfileStats() {
  const s = myPlayStats();
  const put = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  put('pstat-played', String(s.played));
  put('pstat-win', s.decided ? Math.round(s.wins / s.decided * 100) + '%' : '–');
  // Without an account there is no collection, so the third number is friends
  const leg = hasShelf(), lab = document.getElementById('pstat-coll-label');
  if (lab) lab.textContent = leg ? 'In collection' : 'Friends';
  put('pstat-coll', String(leg ? (collectionState.games || []).length : (window.skFriendCount ? window.skFriendCount() : 0)));
}
window.renderProfileStats = async function() {
  const box = document.getElementById('profile-stats');
  if (!box) return;
  let show = true;
  try { show = localStorage.getItem('sk_show_stats') !== 'no'; } catch {}
  box.hidden = !show;
  if (!show) return;
  // The collection in memory may belong to the account used before: count this account's games
  if (collectionIsCurrent()) drawProfileStats();
  else { drawProfileStats(); const el = document.getElementById('pstat-coll'); if (el && hasShelf()) el.textContent = '–'; }
  try { await loadPlays(); } catch {}
  try { await ensureCollection(); } catch {}
  drawProfileStats();
};
window.addEventListener('sk-plays-changed', () => { if (document.getElementById('profile-stats') && !document.getElementById('profile-stats').hidden) drawProfileStats(); });
window.addEventListener('sk-tier-changed', () => { if (document.getElementById('profile-stats')) drawProfileStats(); }); // v578: In collection ↔ Friends
setInterval(() => { const l = document.getElementById('pstat-coll-label'), leg = hasShelf(); if (l && (l.textContent === 'Friends') === leg) drawProfileStats(); }, 2000);

// Your own name as you set it in your profile (older plays saved "You")
function myDisplayName() { try { return (getSavedName() || myName || '').trim() || 'Me'; } catch { return myName || 'Me'; } }
function winnerNames(p) {
  if (p.outcome === 'coop-won') return ['Everyone'];
  if (Array.isArray(p.winnerNames)) return p.winnerNames.map(n => n === 'You' ? myDisplayName() : n);
  const ps = p.players || {};
  return (p.winners || []).map(id => (ps[id] && ps[id].name) || (id === p.me ? myDisplayName() : 'Someone'));
}
function playerCount(p) { return p.count || (p.players ? Object.keys(p.players).length : 0); }
function minutesOf(p) {
  if (p.minutes) return p.minutes;
  if (p.startedAt && p.endedAt) { const m = Math.round((p.endedAt - p.startedAt) / 60000); if (m >= 3 && m <= 600) return m; }
  return 0;
}
export function fmtMinutes(m) { return m >= 60 ? Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '') : m + 'm'; }
// "How long?" choices, shared with log-game.js (v595). Custom opens hours and minutes (keyboard.js NUM).
export const TIME_CHOICES = [[30, '30m'], [45, '45m'], [60, '1h'], [90, '1.5h'], [120, '2h']];
export function customTimeHTML(id, m) {
  const f = (k, v, l) => '<label><input id="' + id + k + '" class="pl-input" type="text" inputmode="numeric" maxlength="2" autocomplete="off" placeholder="0" value="' + (v || '') + '"><span>' + l + '</span></label>';
  return '<div class="pl-time">' + f('-h', Math.floor(m / 60), 'hours') + f('-m', m % 60, 'minutes') + '</div>';
}
export function readCustomTime(id) {
  const n = k => parseInt((document.getElementById(id + k) || {}).value, 10) || 0;
  return n('-h') * 60 + n('-m');
}
function sinceLabel(ts) {
  const days = Math.floor((Date.now() - ts) / 86400000);
  if (days < 1) return ['Today', 'last played'];
  if (days < 14) return [days + (days === 1 ? ' day' : ' days'), 'since last play'];
  if (days < 60) return [Math.round(days / 7) + ' wks', 'since last play'];
  if (days < 365) return [Math.round(days / 30) + ' mo', 'since last play'];
  return [(days / 365).toFixed(days < 730 ? 1 : 0).replace('.0', '') + ' yr', 'since last play'];
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BAR_COLORS = ['var(--accent, #7c5cbf)', '#2d8a6e', '#c0662f', '#2f6fb0', '#a3477a'];

// The game page section. showAll lists every play instead of the latest 3.
export function playHistoryHTML(g, showAll) {
  const list = playsFor(g);
  let h = '<section class="lib-card pl-history" aria-label="Play history"><div class="pl-head"><h2>Play history</h2>'
    + '<button class="lib-link" data-act="log-play">+ Log a Game</button></div>';
  if (!list.length) {
    return h + '<p class="lib-note">No plays yet. Pick this game in a room’s lobby and SideKick logs it when the game ends, or log one by hand.</p></section>';
  }
  const mins = list.map(minutesOf).filter(Boolean);
  const since = sinceLabel(list[0].endedAt || Date.now())[0];
  h += '<p class="pl-sum">' + [list.length + (list.length === 1 ? ' play' : ' plays'), 'last one ' + (since === 'Today' ? 'today' : since + ' ago'),
    mins.length ? 'about ' + fmtMinutes(Math.round(mins.reduce((a, b) => a + b, 0) / mins.length)) : ''].filter(Boolean).join(' · ') + '</p>';
  if (showAll) h += whoWinsHTML(list);
  h += '<ul class="pl-rows">' + (showAll ? list : list.slice(0, 3)).map(p => {
    const c = playerCount(p);
    return '<li><button class="pl-row" data-act="play-open" data-v="' + esc(p.id) + '"><span><strong>' + esc(playTitle(p)) + '</strong>' + (c ? ' · ' + c + (c === 1 ? ' player' : ' players') : '') + '</span><time>' + playDate(p) + '</time></button></li>';
  }).join('') + '</ul>';
  if (list.length > 3) h += '<button class="lib-link pl-all" data-act="plays-all">' + (showAll ? 'Show less' : 'See all ' + list.length + ' plays and who wins') + '</button>';
  return h + '</section>';
}
function playTitle(p) {
  const w = winnerNames(p);
  return p.outcome === 'coop-won' ? 'Everyone won' : p.outcome === 'coop-lost' ? 'Everyone lost' : w.length ? w.join(' & ') + ' won' : 'No winner recorded';
}
function playDate(p) {
  const d = new Date(p.endedAt || Date.now());
  return MON[d.getMonth()] + ' ' + d.getDate() + (d.getFullYear() === new Date().getFullYear() ? '' : ', ' + d.getFullYear());
}
function whoWinsHTML(list) {
  let h = '';
  // Who wins
  const wins = {};
  list.forEach(p => { if (p.outcome === 'win') winnerNames(p).forEach(n => { const k = n.toLowerCase(); wins[k] = wins[k] || { name: n, n: 0 }; wins[k].n++; }); });
  const top = Object.values(wins).sort((a, b) => b.n - a.n).slice(0, 4);
  const coop = list.filter(p => p.outcome === 'coop-won' || p.outcome === 'coop-lost');
  if (top.length) {
    const max = top[0].n;
    h += '<div class="pl-wins"><span class="pl-sub">Who wins</span>' + top.map((w, i) => '<div class="pl-win-row"><span class="pl-dot" style="background:' + BAR_COLORS[i] + '" aria-hidden="true">' + esc(w.name.slice(0, 1).toUpperCase()) + '</span><span class="pl-win-name">' + esc(w.name) + '</span>'
      + '<span class="pl-bar"><span style="width:' + Math.round(w.n / max * 100) + '%;background:' + BAR_COLORS[i] + '"></span></span><span class="pl-win-n">' + w.n + (w.n === 1 ? ' win' : ' wins') + '</span></div>').join('') + '</div>';
  }
  if (coop.length) {
    const won = coop.filter(p => p.outcome === 'coop-won').length;
    h += '<p class="pl-coop">Team record: <strong>' + won + ' won</strong> · ' + (coop.length - won) + ' lost</p>';
  }
  return h;
}

// ── Sheet helper (own layer above the Library) ───────
function openSheet(html, onClick, onInput) {
  closeSheet();
  const el = document.createElement('div');
  el.id = 'pl-layer';
  el.className = 'pl-layer';
  el.innerHTML = '<div class="pl-scrim" data-pl="close"></div><div class="pl-sheet sk-has-x" role="dialog" aria-modal="true">' + html + '</div>';
  document.body.appendChild(el);
  el.addEventListener('click', e => { const t = e.target.closest('[data-pl]'); if (!t) return; if (t.dataset.pl === 'close') { closeSheet(); return; } onClick(t.dataset.pl, t.dataset.v, t); });
  if (onInput) el.addEventListener('input', onInput);
  const first = el.querySelector('input, button.sk-x');
  if (first) setTimeout(() => { try { first.focus(); } catch {} }, 60);
  return el;
}
export function closeSheet() { const el = document.getElementById('pl-layer'); if (el) el.remove(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.getElementById('pl-layer')) { e.stopPropagation(); closeSheet(); } }, true);

// ── Lobby: which game is this room playing? ──────────
let roomGame = null;
// "Play this tonight" on a game page (library.js) leaves the game in
// window._skPendingRoomGame and opens Create Room. The first lobby update of the
// room the host creates after that saves it as the room's game.
function usePendingGame(room) {
  const p = window._skPendingRoomGame;
  if (!p || !isHost || !db || !roomCode || !room || room.status !== 'lobby') return room;
  const me = room.players && room.players[myId];
  if (!me || !(Number(me.joinedAt) >= p.at)) return room; // an older room, not the one just created
  window._skPendingRoomGame = null;
  const note = document.getElementById('create-game-note');
  if (note) note.remove();
  if (Date.now() - p.at > 30 * 60 * 1000 || (room.boardGame && room.boardGame.name)) return room;
  const game = { name: p.name, cid: p.cid || null, dbId: p.dbId || null };
  set(ref(db, 'rooms/' + roomCode + '/boardGame'), game).catch(() => {});
  // Change the room object itself: the lobby checklist (lobby-v2) draws from this
  // same object right after, so it shows the game straight away.
  room.boardGame = game;
  room.gameSkipped = null;
  return room;
}
export function renderRoomGame(room) {
  room = usePendingGame(room);
  roomGame = (room && room.boardGame && room.boardGame.name) ? room.boardGame : null;
  const btn = document.getElementById('lobby-game-btn');
  if (btn) {
    btn.classList.toggle('set', !!roomGame);
    btn.innerHTML = roomGame
      ? '<span class="pl-row-label">Playing</span><strong>' + esc(roomGame.name) + '</strong><span class="pl-row-act">Change</span>'
      : '<span class="pl-row-icon" aria-hidden="true">🎲</span><strong>What are we playing?</strong><span class="pl-row-act">Pick</span>';
  }
  const wl = document.getElementById('wl-game');
  if (wl) { wl.style.display = roomGame ? '' : 'none'; wl.innerHTML = roomGame ? 'Tonight: <strong>' + esc(roomGame.name) + '</strong>' : ''; }
}

const gameMeta = g => [g.minPlayers && g.maxPlayers ? (g.minPlayers === g.maxPlayers ? g.minPlayers : g.minPlayers + '–' + g.maxPlayers) + ' players' : '', g.playTime ? g.playTime + (/[a-z]/i.test(String(g.playTime)) ? '' : 'm') : ''].filter(Boolean).join(' · ');

// Preset editor: which game does this preset host? onPick gets { name, cid, dbId } or null.
window.skEnsureCollection = ensureCollection;
window.openPresetGamePicker = async function(current, onPick) {
  try { await ensureCollection(); } catch {}
  const all = (collectionState.games || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const isCur = g => !!current && (current.cid ? current.cid === g.id : norm(current.name) === norm(g.name));
  const listHTML = q => {
    const nq = norm(q);
    let h = all.filter(g => !nq || norm(g.name).includes(nq)).slice(0, 60).map(g => '<button class="pl-pick-row' + (isCur(g) ? ' on' : '') + '" data-pl="pick" data-v="' + esc(g.id) + '"' + (isCur(g) ? ' aria-current="true"' : '') + '>' + miniCover(g)
      + '<span class="pl-pick-text"><strong>' + esc(g.name) + '</strong><span>' + esc(gameMeta(g)) + '</span></span>' + (isCur(g) ? '<span class="pl-fit">✓</span>' : '') + '</button>').join('');
    if (q.trim() && !all.some(g => norm(g.name) === nq)) h += '<button class="pl-pick-row pl-pick-other" data-pl="other"><span class="pl-mini pl-mini-plus" aria-hidden="true">+</span><span class="pl-pick-text"><strong>Use “' + esc(q.trim()) + '”</strong><span>A game that isn’t in your collection</span></span></button>';
    return h || '<p class="lib-note pl-empty">Your collection is empty. Type the game’s name to use it.</p>';
  };
  openSheet('<button class="sk-x" data-pl="close" aria-label="Close">' + X_ICON + '</button>'
    + '<h2 class="pl-title">Choose a game</h2><p class="pl-hint">From My Collection</p>'
    + '<label class="pl-search"><span class="pl-sr">Search your games</span><input id="pl-search" type="search" placeholder="Search or type a game" autocomplete="off"></label>'
    + '<div class="pl-pick-list" id="pl-pick-list">' + listHTML('') + '</div>'
    + '<button class="pl-secondary" data-pl="none">No game, pick in the lobby</button>',
  (act, v) => {
    let game = null;
    if (act === 'pick') { const g = all.find(x => x.id === v); if (!g) return; game = { name: String(g.name || '').slice(0, 60), cid: g.id, dbId: g.dbId || null }; }
    else if (act === 'other') { const q = ((document.getElementById('pl-search') || {}).value || '').trim(); if (!q) return; game = { name: q.slice(0, 60), cid: null, dbId: null }; }
    else if (act !== 'none') return;
    closeSheet();
    onPick(game);
  },
  e => { if (e.target.id === 'pl-search') document.getElementById('pl-pick-list').innerHTML = listHTML(e.target.value); });
};

window.openRoomGamePicker = async function() {
  if (!isHost || !db || !roomCode) return;
  try { await loadCollection(); } catch {}
  let count = 0, owners = [];
  try { const s = await get(ref(db, 'rooms/' + roomCode + '/players')), ps = Object.values(s.val() || {}); count = ps.length; owners = ps.filter(p => p && p.authUid); } catch {}
  const mine = !!(currentUser && !currentUser.isAnonymous); // v616: without an account there is no collection to speak of
  const all = (collectionState.games || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const fits = g => count && (g.minPlayers || 1) <= count && count <= (g.maxPlayers || 99);
  const listHTML = q => {
    const nq = norm(q);
    const match = all.filter(g => !nq || norm(g.name).includes(nq));
    const ordered = match.filter(fits).concat(match.filter(g => !fits(g)));
    let h = ordered.slice(0, 60).map(g => '<button class="pl-pick-row" data-pl="pick" data-v="' + esc(g.id) + '">' + miniCover(g)
      + '<span class="pl-pick-text"><strong>' + esc(g.name) + '</strong><span>' + esc(gameMeta(g)) + '</span></span>'
      + (fits(g) ? '<span class="pl-fit">Fits ' + count + '</span>' : '') + '</button>').join('');
    if (q.trim() && !all.some(g => norm(g.name) === nq)) h += '<button class="pl-pick-row pl-pick-other" data-pl="other"><span class="pl-mini pl-mini-plus" aria-hidden="true">+</span><span class="pl-pick-text"><strong>Use “' + esc(q.trim()) + '”</strong><span>' + (mine ? 'A game that isn’t in your collection' : 'Tap to play this game') + '</span></span></button>';
    if (!h) h = '<p class="lib-note pl-empty">' + (all.length ? 'No game by that name. Type the full name to use it anyway.' : !mine ? 'Type the game’s name' + (owners.length ? ', or let everyone vote on the games they brought.' : '.') : 'Your collection is empty. Type the game’s name to use it.') + '</p>';
    return h;
  };
  const el = openSheet('<button class="sk-x" data-pl="close" aria-label="Close">' + X_ICON + '</button>'
    + '<h2 class="pl-title">What are we playing?</h2><p class="pl-hint">' + (count ? count + (count === 1 ? ' player' : ' players') + ' in the room' + (all.length ? ' · games that fit come first' : '') : 'Pick from your collection') + '</p>'
    + (window.startGameNightPick && (mine || owners.length) ? '<button class="pl-vote-row" data-pl="vote"><span class="pl-vote-icon" aria-hidden="true">\uD83D\uDDF3\uFE0F</span><span class="pl-pick-text"><strong>Let everyone vote</strong><span>Game Night Pick: only games at the table</span></span></button>' : '')
    + '<label class="pl-search"><span class="pl-sr">' + (mine ? 'Search your games' : 'Name of the game') + '</span><input id="pl-search" type="search" placeholder="' + (mine ? 'Search or type a game' : 'Type the game’s name') + '" autocomplete="off"></label>'
    + '<div class="pl-pick-list" id="pl-pick-list">' + listHTML('') + '</div>'
    + (roomGame ? '<button class="pl-secondary" data-pl="clear">Don’t log this game</button>' : ''),
  async (act, v) => {
    if (act === 'vote') { closeSheet(); window.startGameNightPick(); return; }
    let game = null;
    if (act === 'pick') { const g = all.find(x => x.id === v); if (g) game = { name: g.name, cid: g.id, dbId: g.dbId || null }; }
    else if (act === 'other') { const q = (document.getElementById('pl-search') || {}).value || ''; if (q.trim()) game = { name: q.trim().slice(0, 60), cid: null, dbId: null }; }
    else if (act !== 'clear') return;
    try { await set(ref(db, 'rooms/' + roomCode + '/boardGame'), game); } catch {}
    renderRoomGame({ boardGame: game });
    closeSheet();
  },
  e => { if (e.target.id === 'pl-search') document.getElementById('pl-pick-list').innerHTML = listHTML(e.target.value); });
  return el;
};

// Called with the room data when a new game starts (host) — fresh clock, no old result.
export function startUpdates(code) {
  const u = {};
  u['rooms/' + code + '/startedAt'] = serverNow();
  u['rooms/' + code + '/result'] = null;
  return u;
}

// ── Game over ────────────────────────────────────────
function vpWinners(room, players) {
  const vp = room.vpScores || {};
  if (!Object.keys(vp).length) return null;
  // "Lowest score wins" games: compare the other way round (v563)
  const flip = room.features && room.features.vpHighestWins === false ? -1 : 1;
  let best = -Infinity, ids = [];
  players.forEach(p => { const s = (Number(vp[p.id]) || 0) * flip; if (s > best) { best = s; ids = [p.id]; } else if (s === best) ids.push(p.id); });
  return ids;
}
function buildResult(room, outcome, winners) {
  const players = buildOrderedPlayers(room.players || {});
  const ps = {};
  players.forEach(p => { ps[p.id] = { name: p.name || 'Player', uid: ((room.players || {})[p.id] || {}).authUid || null }; }); // buildOrderedPlayers drops authUid
  const host = players.find(p => p.id === myId);
  const hostName = String((host && host.name) || myName || '').slice(0, 20);
  const res = {
    id: 'r' + (room.startedAt || Date.now()) + '_' + roomCode,
    game: { name: room.boardGame.name, cid: room.boardGame.cid || null, dbId: room.boardGame.dbId || null },
    startedAt: room.startedAt || null,
    endedAt: serverNow(),
    place: hostName ? hostName + '’s' : null,
    players: ps,
    winners: winners || [],
    outcome,
  };
  if (room.vpScores) res.scores = room.vpScores;
  return res;
}
async function writeResult(room, outcome, winners) {
  if (!db || !roomCode || !room || !room.boardGame) return;
  const res = buildResult(room, outcome, winners);
  try { await set(ref(db, 'rooms/' + roomCode + '/result'), res); } catch {}
  savePlayCopy(res);
}

// Every phone: keep my own copy of a finished room's result.
export function savePlayCopy(res) {
  if (!res || !res.id || !res.game) return;
  const ps = res.players || {};
  let me = null;
  if (currentUser) me = Object.keys(ps).find(id => ps[id] && ps[id].uid === currentUser.uid) || null;
  if (!me && ps[myId]) me = myId;
  if (!me) return;
  const copy = Object.assign({}, res, { me });
  storePlay(copy).then(added => { if (added) showSavedNote(res); else if (notKept.has(res.id)) showNotKeptNote(); });
}
// Signed out it is only on this phone, and guest-keep.js offers an account instead
function savedNote() { return currentUser ? '<p class="pl-saved">✓ Saved to your play history</p>' : ''; }
function showSavedNote(res) {
  const box = document.getElementById('pl-gameover');
  if (box) box.innerHTML = savedNote();
}

const NOT_KEPT = '<p class="pl-saved pl-notkept">Not saved to your history<span>SideKick accounts keep plays of the games in their collection, games with a Legendary player in them, and rivalry games.</span></p>';
function showNotKeptNote() {
  const box = document.getElementById('pl-gameover');
  if (localStorage.getItem('sk_guest_claim')) return; // just signed up from Game Over: guest-keep.js is saving it
  if (box && !box.querySelector('.pl-notkept')) box.innerHTML = NOT_KEPT;
}

let askedFor = null;
// listenGameState calls this on every room update while the status is gameover.
export function onGameOver(room) {
  const box = document.getElementById('pl-gameover');
  if (!box || !room) return;
  const players = buildOrderedPlayers(room.players || {});
  const game = room.boardGame && room.boardGame.name;
  if (room.result) savePlayCopy(room.result);
  // With Victory Points on, the scores already say who won
  const vpw = !room.result ? vpWinners(room, players) : null;
  const ask = !!(isHost && game && !room.result && !(vpw && vpw.length));
  // v616: no game picked means nothing to record, but the scores still name the winner
  const scored = !game && vpw && Object.values(room.vpScores).some(s => Number(s)) ? vpw : [];
  drawGameOver(room, players, ask, scored);
  if (room.result) { box.onclick = null; box._ask = null; if (plays.list.some(p => p && p.id === room.result.id)) box.innerHTML = savedNote(); else if (notKept.has(room.result.id)) showNotKeptNote(); else if (!box.querySelector('.pl-saved')) box.innerHTML = ''; return; } // v578: only once it's really kept
  if (!ask) {
    box.innerHTML = '';
    if (isHost && game && vpw && vpw.length && askedFor !== room.startedAt) { askedFor = room.startedAt; writeResult(room, 'win', vpw); }
    return;
  }
  // Host picks the winner. Leave the buttons alone on later updates, so a tap isn't lost
  const html = pickerHTML(players);
  if (box._ask !== html || !box.firstChild) { box._ask = html; box.innerHTML = html; }
  box.onclick = e => {
    const b = e.target.closest('[data-win]'); if (!b) return;
    const v = b.dataset.win;
    box.onclick = null;
    if (v === '@coop-won') writeResult(room, 'coop-won', []);
    else if (v === '@coop-lost') writeResult(room, 'coop-lost', []);
    else if (v === '@none') writeResult(room, 'none', []);
    else writeResult(room, 'win', [v]);
  };
}

// Before Play Again / Close Room: log the play even if nobody picked a winner.
export async function finishUnrecorded() {
  if (!isHost || !db || !roomCode) return;
  try {
    const s = await get(ref(db, 'rooms/' + roomCode));
    const room = s.val();
    if (!room || !room.boardGame || room.result || !room.startedAt) return;
    const players = buildOrderedPlayers(room.players || {});
    const vpw = vpWinners(room, players);
    await writeResult(room, vpw && vpw.length ? 'win' : 'none', vpw || []);
  } catch {}
}

// Clear one game's history (the game page's ⋯ menu)
export async function clearGameHistory(g) {
  const list = playsFor(g);
  if (!list.length) return;
  const msg = 'Clear all ' + list.length + (list.length === 1 ? ' play' : ' plays') + ' of ' + g.name + ' from your history? This can\u2019t be undone. Friends you played with keep theirs.';
  const ok = window.showConfirm ? await window.showConfirm(msg) : confirm(msg);
  if (ok) await deletePlays(list.map(p => p.id));
}

// One play, tapped in the history: its details, and Delete
export function openPlay(id) {
  const p = plays.list.find(x => x.id === id);
  if (!p) return;
  const d = new Date(p.endedAt || Date.now()), m = minutesOf(p), c = playerCount(p);
  const names = Object.values(p.players || {}).map(x => x && x.name).filter(Boolean).map(n => n === 'You' ? myDisplayName() : n);
  const line = (k, v) => v ? '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>' : '';
  openSheet('<button class="sk-x" data-pl="close" aria-label="Close">' + X_ICON + '</button>'
    + '<h2 class="pl-title">' + esc(playTitle(p)) + '</h2><p class="pl-hint">' + esc((p.game && p.game.name) || '') + '</p>'
    + '<dl class="pl-details">' + line('When', d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))
    + line('Players', names.length ? names.join(', ') : c ? String(c) : '') + line('Length', m ? fmtMinutes(m) : '') + line('Where', p.place) + line('Logged', p.manual ? 'By hand' : '') + '</dl>'
    + '<button class="pl-danger" data-pl="delete">Delete this play</button>'
    + '<p class="pl-hint pl-hint-small">Only your own history changes. Friends you played with keep theirs.</p>',
  async act => {
    if (act !== 'delete') return;
    closeSheet();
    const ok = window.showConfirm ? await window.showConfirm('Delete this play from your history? This can\u2019t be undone.') : true;
    if (ok) await deletePlay(id);
  });
}

// ── Log a play by hand (from a game page) ────────────
export function openLogPlay(g) {
  if (!g) return;
  const st = { date: new Date().toISOString().slice(0, 10), count: Math.max(2, Number(g.minPlayers) || 2), win: 'me', other: '', minutes: 0 };
  const draw = () => {
    const chip = (on, act, v, label) => '<button class="pl-chip' + (on ? ' on' : '') + '" data-pl="' + act + '" data-v="' + v + '" aria-pressed="' + on + '">' + label + '</button>';
    return '<button class="sk-x" data-pl="close" aria-label="Close">' + X_ICON + '</button>'
      + '<h2 class="pl-title">Log a Game</h2><p class="pl-hint">' + esc(g.name) + '</p>'
      + '<label class="pl-field"><span>When</span><input id="pl-date" type="date" value="' + st.date + '" max="' + new Date().toISOString().slice(0, 10) + '"></label>'
      + '<div class="pl-field"><span>Players</span><div class="pl-chips">' + [1, 2, 3, 4, 5, 6, 7, 8].map(n => chip(st.count === n, 'count', n, n === 8 ? '8+' : String(n))).join('') + '</div></div>'
      + '<div class="pl-field"><span>Who won?</span><div class="pl-chips">' + chip(st.win === 'me', 'win', 'me', esc(myDisplayName())) + chip(st.win === 'other', 'win', 'other', 'Someone else') + chip(st.win === 'coop-won', 'win', 'coop-won', 'We all won') + chip(st.win === 'coop-lost', 'win', 'coop-lost', 'We all lost') + chip(st.win === 'none', 'win', 'none', 'Skip') + '</div>'
      + (st.win === 'other' ? '<input id="pl-other" class="pl-input" type="text" maxlength="20" placeholder="Winner’s name" value="' + esc(st.other) + '">' : '') + '</div>'
      + '<div class="pl-field"><span>How long? <em>optional</em></span><div class="pl-chips">' + TIME_CHOICES.map(([v, l]) => chip(!st.ownTime && st.minutes === v, 'min', v, l)).join('') + chip(!!st.ownTime, 'min-own', '', 'Custom') + '</div>' + (st.ownTime ? customTimeHTML('pl', st.minutes) : '') + '</div>'
      + '<button class="pl-primary" data-pl="save">Save play</button>';
  };
  const el = openSheet(draw(), async (act, v) => {
    const keep = () => { const d = document.getElementById('pl-date'); if (d && d.value) st.date = d.value; const o = document.getElementById('pl-other'); if (o) st.other = o.value; if (st.ownTime) st.minutes = readCustomTime('pl'); };
    keep();
    if (act === 'count') st.count = Number(v);
    else if (act === 'win') st.win = v;
    else if (act === 'min') { st.minutes = !st.ownTime && st.minutes === Number(v) ? 0 : Number(v); st.ownTime = false; }
    else if (act === 'min-own') { st.ownTime = !st.ownTime; st.minutes = 0; }
    else if (act === 'save') {
      const day = new Date(st.date + 'T20:00:00');
      const ts = isNaN(day) ? Date.now() : Math.min(day.getTime(), Date.now());
      const outcome = st.win === 'me' || st.win === 'other' ? 'win' : st.win;
      const names = st.win === 'me' ? [myDisplayName()] : st.win === 'other' && st.other.trim() ? [st.other.trim().slice(0, 20)] : [];
      const play = { id: 'm' + Date.now(), manual: true, game: { name: g.name, cid: g.id, dbId: g.dbId || null }, endedAt: ts, count: st.count, outcome: names.length || outcome !== 'win' ? outcome : 'none', winnerNames: names };
      if (st.minutes) play.minutes = st.minutes;
      await storePlay(play);
      closeSheet();
      return;
    }
    const sheet = el.querySelector('.pl-sheet');
    if (sheet) sheet.innerHTML = draw();
    if (act === 'min-own' && st.ownTime) { const h = document.getElementById('pl-h'); if (h) { h.focus(); h.scrollIntoView({ block: 'nearest' }); } }
  });
}
