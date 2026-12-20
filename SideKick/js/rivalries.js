// rivalries.js — Rivalries between friends (v561). Second tab of the Friends screen.
// Styles: css/rivalries.css (plus the fr-* classes of css/friends.css).
//
// Stored once and shared by everyone in it (rules: rivalries, userRivalries):
//   rivalries/<id>  { name, kind: duel|teams|group, goal: 0 (no end) or 1–999 wins, game?: one game's name (v576), since, createdBy, createdAt,
//                     members: { <uid>: { name, color, avatar, side: a|b|s, left?, pending?, declined? } },
// v575: friends you add start as pending: true. They get a request (a pop-up right away, and at the top
// of Rivalries) to Accept (pending removed) or Decline (declined: true, and it leaves their list).
// Declined people are dropped when the rivalry is read; if too few are left, the maker's phone deletes it.
//                     games:   { <play id>: { at, game, by, winners: { <uid>: true }, off? } } }
//   userRivalries/<uid>/<id> = true      which rivalries a person is in
//
// Nobody can read another player's history, so each member's phone adds the games it
// knows about. The play id is the same on every phone, so a game counts once.
// Scores and seasons are never stored: tally() works them out from the games.
import { onValue, ref, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { allPlays, loadPlays, playCover } from './play-log.js';
import { getFriendsData, getFriendProfile, friendName, friendAvatar } from './friends.js';
import { avatarHTML } from './avatars-profile.js';
import { getSavedName, getSavedAvatar } from './account.js';
import { trophySVG, gameIsQuiet } from './display-case.js';
import { haptic } from './haptics.js';
import { currentUser, db } from './main.js';
import { collectionState, ensureCollection } from './collection-store.js?v=353';

const MAX_RIVALRIES = 20, MAX_PEOPLE = 10, NAME_MAX = 30, GAME_MAX = 80;
// v576: a rivalry can be about one game. Names match without case, spaces or punctuation ("Ticket to Ride" = "ticket-to-ride").
const gameKey = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
const rightGame = (r, name) => !r.game || gameKey(r.game) === gameKey(name);
const TEAM = { a: '#3f8cff', b: '#f0703a' };

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (p, w = 2.2, s = 20) => '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const ICON = {
  back: icon('<path d="M15 18l-6-6 6-6"/>', 2.2, 22), x: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>', 2.4, 22), edit: icon('<path d="M4 20l1-4L16.500 4.500a2 2 0 0 1 3 3L8 19z"/>'.replace(/\.500/g, '.5'), 2.2, 18),
};
const myUid = () => (currentUser && currentUser.uid) || '';
const clean = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

// ── Shared data ──────────────────────────────────────
const data = { uid: null, list: {}, ready: false, plays: false, subs: {}, unIndex: null, sent: {}, news: [] };
const cacheKey = () => 'sk_rivalries_' + myUid();
function readJSON(k, or) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? or : v; } catch { return or; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

function stopListening() {
  if (data.unIndex) { try { data.unIndex(); } catch {} }
  Object.values(data.subs).forEach(f => { try { f(); } catch {} });
  Object.assign(data, { unIndex: null, subs: {}, list: {}, ready: false, plays: false, sent: {}, news: [] });
}
// Follows the signed-in account. Cheap to call again.
function listen() {
  const uid = myUid();
  if (data.uid === uid) return;
  stopListening();
  if (st.open && data.uid) closeRivalries();
  data.uid = uid;
  if (!uid || !db) return;
  data.list = readJSON(cacheKey(), {}) || {};
  data.unIndex = onValue(ref(db, 'userRivalries/' + uid), snap => {
    if (data.uid !== uid) return;
    const ids = Object.keys(snap.val() || {});
    data.ready = true;
    Object.keys(data.subs).forEach(id => { if (!ids.includes(id)) { try { data.subs[id](); } catch {} delete data.subs[id]; } });
    Object.keys(data.list).forEach(id => { if (!ids.includes(id)) delete data.list[id]; });
    ids.slice(0, 60).forEach(id => {
      if (data.subs[id]) return;
      data.subs[id] = onValue(ref(db, 'rivalries/' + id), s => got(uid, id, s.val()), () => drop(uid, id));
    });
    changed();
  }, () => { data.ready = true; changed(); });
}
const isPending = (r, u) => !!(r && r.members[u] && r.members[u].pending);
const waitingOn = r => Object.keys(r.members).filter(u => r.members[u].pending);
function withoutDeclined(raw) {
  const m = {};
  Object.keys(raw.members || {}).forEach(u => { if (raw.members[u] && !raw.members[u].declined) m[u] = raw.members[u]; });
  return Object.assign({}, raw, { members: m });
}
function viable(r) {
  const ids = Object.keys(r.members);
  if (ids.length < 2) return false;
  return !isTeams(r) || ['a', 'b'].every(s => ids.some(u => r.members[u].side === s));
}
function got(uid, id, raw) {
  if (data.uid !== uid) return;
  if (!raw || !raw.members || !raw.members[uid] || raw.members[uid].declined) { drop(uid, id); return; }
  const r = withoutDeclined(raw);
  const first = !data.list[id];
  data.list[id] = r;
  if (first && r.createdBy !== uid) { if (isPending(r, uid)) askAnswer(id, r); else tellNew(id, r); }
  if (r.createdBy === uid) checkDeclines(id, raw, r);
  changed();
  if (isPending(r, uid)) return; // nothing counts from this phone until they say yes
  addMyGames(id);
  freshenMe(id, r);
}
// The maker hears who said no; when too few are left, the rivalry is called off
function checkDeclines(id, raw, r) {
  const no = Object.keys(raw.members).filter(u => raw.members[u] && raw.members[u].declined);
  if (!no.length) return;
  const k = 'sk_rivalry_no_' + myUid(), told = readJSON(k, []), fresh = no.filter(u => !told.includes(id + u));
  const names = list(no.map(u => (raw.members[u] && raw.members[u].name) || friendName(u) || 'A friend'));
  if (!viable(r)) {
    const p = { ['rivalries/' + id]: null };
    Object.keys(raw.members).forEach(u => { if (!raw.members[u].declined) p['userRivalries/' + u + '/' + id] = null; });
    save(p).catch(() => {});
    if (fresh.length) queue({ art: trophySVG('shield', 'silver'), title: names + ' said no', sub: r.name + ' was called off', id: 'no' + id, go: () => window.openRivalries() });
  } else if (fresh.length) {
    queue({ art: trophySVG('shield', 'silver'), title: list(fresh.map(u => (raw.members[u] && raw.members[u].name) || 'A friend')) + ' said no', sub: r.name + ' goes on without them', id: 'no' + id, go: () => window.openRivalry(id) });
  }
  if (fresh.length) writeJSON(k, told.concat(fresh.map(u => id + u)).slice(-200));
}
// Deleted by the person who made it: forget it here too
function drop(uid, id) {
  if (data.uid !== uid) return;
  delete data.list[id];
  if (data.subs[id]) { try { data.subs[id](); } catch {} delete data.subs[id]; }
  changed();
}
function requests() { const me = myUid(); return Object.keys(data.list).filter(id => isPending(data.list[id], me)); }
function badge() {
  const btn = document.getElementById('pm-rivalries-btn');
  if (!btn) return;
  const n = requests().length;
  let b = btn.querySelector('.pm-rv-badge');
  if (n && !b) { b = document.createElement('span'); b.className = 'pm-rv-badge'; btn.appendChild(b); }
  if (b) { if (n) { b.textContent = n; b.setAttribute('aria-label', n + (n === 1 ? ' rivalry request' : ' rivalry requests')); } else b.remove(); }
}
function changed() {
  badge();
  if (ask0 && !(data.list[ask0.id] && isPending(data.list[ask0.id], myUid()))) closeAsk();
  writeJSON(cacheKey(), data.list);
  if (st.open && st.view !== 'new' && !st.won) render(true);
}
const save = paths => (db ? update(ref(db), paths) : Promise.reject(new Error('offline')));

// Keep my own name, color and avatar current for members who aren't my friends
function meNow() {
  const uid = myUid(), color = localStorage.getItem('sk_color_' + uid) || '';
  let name = '', av = '';
  try { name = clean(getSavedName()); av = String(getSavedAvatar() || ''); } catch {}
  return { name: name || 'Player', color: goodColor(color), avatar: av.length <= 300 ? av : '' };
}
const goodColor = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#7c5cbf');
const freshened = new Set();
function freshenMe(id, r) {
  const uid = myUid(), k = uid + id;
  if (freshened.has(k) || r.members[uid].left) return;
  freshened.add(k);
  const me = meNow(), old = r.members[uid];
  if (me.name === 'Player' || (me.name === old.name && me.color === old.color && me.avatar === (old.avatar || ''))) return;
  save({ ['rivalries/' + id + '/members/' + uid]: Object.assign({ side: old.side }, me) }).catch(() => {});
}

// ── Which games count ────────────────────────────────
// Everyone in the rivalry played, signed in, and someone won. Co-op games don't count.
function entryFor(r, p) {
  if (!p || !p.id || !p.game || !p.game.name || p.outcome !== 'win' || !Array.isArray(p.winners) || !p.winners.length) return null;
  if (!rightGame(r, p.game.name)) return null;
  const at = p.endedAt || 0;
  if (!at || at < (r.since || 0)) return null;
  const ps = p.players || {}, there = new Set(Object.keys(ps).map(k => ps[k] && ps[k].uid).filter(Boolean));
  const ids = Object.keys(r.members);
  if (ids.length < 2 || ids.some(u => r.members[u].left || !there.has(u))) return null;
  const winners = {};
  p.winners.forEach(w => { const u = ps[w] && ps[w].uid; if (u && r.members[u]) winners[u] = true; });
  const e = { at, game: String(p.game.name).slice(0, 80), by: myUid() };
  if (Object.keys(winners).length) e.winners = winners;
  return e;
}
// Games finished before v563 were saved without account ids. Each phone still knows
// which player it was, so every member says "I was there, and I won / didn't win":
//   rivalries/<id>/was/<play id>/<uid> = true / false
// Nothing else is shared, so games the others weren't in stay private. When everyone
// has answered for the same play, a phone that has it adds the game like any other.
function claimFor(r, p) {
  const uid = myUid(), ps = (p && p.players) || {};
  if (!p || !p.id || !goodId(p.id) || p.manual || !p.me || !ps[p.me] || !p.game || !p.game.name || p.outcome !== 'win' || !(p.winners || []).length) return null;
  if (!rightGame(r, p.game.name)) return null;
  if (Object.keys(ps).some(k => ps[k] && ps[k].uid) || !p.endedAt || p.endedAt < (r.since || 0)) return null;
  if (Object.keys(ps).length < Object.keys(r.members).length || Object.values(r.members).some(m => m.left)) return null;
  if ((r.games && r.games[p.id]) || (r.was && r.was[p.id] && r.was[p.id][uid] != null)) return null;
  return { won: p.winners.includes(p.me) };
}
function confirmed(r) {
  const out = {}, ids = Object.keys(r.members);
  Object.keys(r.was || {}).forEach(pid => {
    const w = r.was[pid], p = allPlays().find(x => x && x.id === pid);
    if (!p || !p.game || !p.game.name || (r.games && r.games[pid]) || !goodId(pid) || ids.some(u => w[u] == null)) return;
    const e = { at: p.endedAt, game: String(p.game.name).slice(0, 80), by: myUid() }, won = ids.filter(u => w[u] === true);
    if (won.length) e.winners = Object.fromEntries(won.map(u => [u, true]));
    out[pid] = e;
  });
  return out;
}
const goodId = id => /^[A-Za-z0-9_-]{1,60}$/.test(id);
function missing(id, r) {
  const out = {};
  allPlays().forEach(p => {
    if (!p || !goodId(p.id) || (r.games && r.games[p.id]) || data.sent[id + p.id]) return;
    const e = entryFor(r, p);
    if (e) out[p.id] = e;
  });
  return out;
}
async function addMyGames(id) {
  const uid = myUid();
  try { await loadPlays(); } catch {}
  const r = data.list[id];
  if (!r || uid !== myUid()) return;
  const add = Object.assign(missing(id, r), confirmed(r)), keys = Object.keys(add).filter(k => !data.sent[id + k]);
  const paths = {}, claims = [];
  if (!r.members[uid].left) allPlays().forEach(p => {
    const c = p && !data.sent['was' + id + p.id] && claimFor(r, p);
    if (c) { paths['rivalries/' + id + '/was/' + p.id + '/' + uid] = c.won; claims.push('was' + id + p.id); }
  });
  if (!keys.length && !claims.length) return;
  claims.forEach(k => { data.sent[k] = true; });
  keys.forEach(k => { paths['rivalries/' + id + '/games/' + k] = add[k]; data.sent[id + k] = true; });
  try { await save(paths); } catch { keys.forEach(k => { delete data.sent[id + k]; }); claims.forEach(k => { delete data.sent[k]; }); }
}

// ── Score ────────────────────────────────────────────
const isTeams = r => r.kind === 'teams';
const sidesOf = r => (isTeams(r) ? ['a', 'b'] : Object.keys(r.members).sort((x, y) => (y === myUid()) - (x === myUid()) || String(r.members[x].name).localeCompare(String(r.members[y].name))));
const sideOfUid = (r, uid) => (isTeams(r) ? (r.members[uid] || {}).side : uid);
// My team first, so "us" is always on the left
function shownSides(r) {
  const s = sidesOf(r);
  return isTeams(r) && sideOfUid(r, myUid()) === 'b' ? ['b', 'a'] : s;
}
function tally(r, without) {
  const sides = sidesOf(r), zero = () => Object.fromEntries(sides.map(s => [s, 0]));
  const t = { sides, score: zero(), all: zero(), seasons: [], together: 0, decided: [], games: [] };
  const list = Object.keys(r.games || {}).filter(k => k !== without && r.games[k]).map(k => Object.assign({ id: k }, r.games[k]))
    .sort((a, b) => (a.at - b.at) || (a.id < b.id ? -1 : 1));
  let start = 0;
  list.forEach(g => {
    g.won = [...new Set(Object.keys(g.winners || {}).map(u => sideOfUid(r, u)).filter(s => sides.includes(s)))];
    // Teams: you win when either partner wins. A winner on both sides is a draw.
    if (sides.length === 2 && g.won.length > 1) g.won = [];
    t.games.push(g);
    if (g.off) return;
    t.together++;
    if (!g.won.length) return;
    t.decided.push(g);
    g.won.forEach(s => { t.score[s]++; t.all[s]++; });
    const champs = r.goal ? sides.filter(s => t.score[s] >= r.goal) : [];
    if (champs.length) {
      t.seasons.push({ champs, score: t.score, at: g.at, id: g.id, n: t.decided.length - start });
      start = t.decided.length;
      t.score = zero();
    }
  });
  t.now = t.decided.slice(start); // decided games of the running season
  return t;
}

// ── Words ────────────────────────────────────────────
function person(r, uid) {
  const m = r.members[uid] || {}, me = uid === myUid(), friend = !me && getFriendProfile(uid);
  const mine = me ? meNow() : null;
  return {
    name: me ? (mine.name !== 'Player' ? mine.name : m.name) : friend ? friendName(uid) : m.name || 'Player',
    avatar: me ? mine.avatar || m.avatar : friend ? friendAvatar(uid) : m.avatar,
    color: goodColor(me ? mine.color : (friend && friend.color) || m.color),
  };
}
const teamUids = (r, s) => (isTeams(r) ? Object.keys(r.members).filter(u => r.members[u].side === s).sort((x, y) => (y === myUid()) - (x === myUid())) : [s]);
const sideName = (r, s) => teamUids(r, s).map(u => person(r, u).name).join(' + ');
const many = (r, s) => teamUids(r, s).length > 1;
function sideColor(r, s) {
  if (isTeams(r)) return TEAM[s];
  const c = person(r, s).color, o = sidesOf(r);
  if (r.kind === 'duel' && s === o[1] && person(r, o[0]).color.toLowerCase() === c.toLowerCase()) return TEAM.b;
  return c;
}
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const plural = (n, one, more) => n + ' ' + (n === 1 ? one : more);
function ranked(t, score) { return t.sides.slice().sort((a, b) => score[b] - score[a]); }
function streak(games) {
  if (!games.length) return null;
  const last = games[games.length - 1];
  if (last.won.length !== 1) return null;
  let n = 0;
  for (let i = games.length - 1; i >= 0 && games[i].won.length === 1 && games[i].won[0] === last.won[0]; i--) n++;
  return { side: last.won[0], n };
}
function leadLine(r, t) {
  const order = ranked(t, t.score), top = order[0], gap = t.score[top] - t.score[order[1]];
  if (!t.now.length) return t.seasons.length ? 'Season ' + (t.seasons.length + 1) + ' starts now' : t.together ? 'No wins yet' : 'No games yet';
  if (!gap) return 'All tied up';
  return sideName(r, top) + (many(r, top) ? ' lead by ' : ' leads by ') + gap;
}
function statusLine(r, t) {
  const wait = waitingOn(r);
  if (wait.includes(myUid())) return 'Waiting for you to accept';
  if (wait.length) return 'Waiting for ' + list(wait.map(u => person(r, u).name)) + ' to accept';
  if (Object.keys(r.members).some(u => r.members[u].left)) return 'Stopped: ' + list(Object.keys(r.members).filter(u => r.members[u].left).map(u => person(r, u).name)) + ' left';
  if (!t.together) return 'Play a game together to start the score';
  if (r.goal) {
    const close = t.sides.filter(s => t.score[s] === r.goal - 1);
    if (close.length) return list(close.map(s => sideName(r, s))) + (close.length > 1 || many(r, close[0]) ? ' are' : ' is') + ' one win from the cup';
  }
  const k = streak(t.decided);
  if (k && k.n >= 3) return sideName(r, k.side) + (many(r, k.side) ? ' have' : ' has') + ' won ' + k.n + ' in a row';
  return leadLine(r, t);
}
const dayOf = ts => {
  const d = new Date(ts), o = { month: 'short', day: 'numeric' };
  if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
  return d.toLocaleDateString(undefined, o);
};
function perGame(t) {
  const m = new Map();
  t.decided.forEach(g => {
    const k = g.game.toLowerCase().replace(/[^a-z0-9]+/g, '') || g.game;
    if (!m.has(k)) m.set(k, { name: g.game, n: 0, list: [], score: Object.fromEntries(t.sides.map(s => [s, 0])) });
    const e = m.get(k);
    e.name = g.game; e.n++; e.list.push(g);
    g.won.forEach(s => { e.score[s]++; });
  });
  return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
// Up to three true lines worth teasing each other about
function brags(r, t, games) {
  const out = [], has = s => (many(r, s) ? ' have' : ' has');
  games.forEach(g => {
    const k = streak(g.list);
    if (k && k.n >= 3 && k.n < g.n) out.push([k.n, sideName(r, k.side) + has(k.side) + ' won the last ' + k.n + ' games of ' + g.name + '.']);
    if (t.sides.length === 2 && g.n >= 3) t.sides.forEach((s, i) => {
      const o = t.sides[1 - i];
      if (!g.score[s]) out.push([g.n + 0.5, sideName(r, s) + has(s) + ' never beaten ' + sideName(r, o) + ' at ' + g.name + '.']);
    });
  });
  if (t.sides.length > 2) t.sides.forEach(s => { if (!t.all[s] && t.decided.length >= 5) out.push([2, sideName(r, s) + ' is still waiting for a first win.']); });
  let best = null, run = 0, prev = null;
  t.decided.forEach(g => { const s = g.won.length === 1 ? g.won[0] : null; run = s && s === prev ? run + 1 : 1; prev = s; if (s && (!best || run > best.n)) best = { s, n: run }; });
  if (best && best.n >= 3) out.push([best.n - 0.5, 'Longest winning streak: ' + sideName(r, best.s) + ', ' + best.n + ' in a row.']);
  return out.sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);
}

// ── Pieces ───────────────────────────────────────────
function face(p, size, label) {
  return '<span class="rv-face" style="--sz:' + size + 'px;--ring:' + p.color + '"' + (label ? ' role="img" aria-label="' + esc(p.name) + '"' : ' aria-hidden="true"') + '>' + avatarHTML(esc(p.avatar || ''), size - 6) + '</span>';
}
const faces = (r, s, size, label) => { const u = teamUids(r, s); return '<span class="rv-faces">' + u.slice(0, 3).map(x => face(person(r, x), size, label)).join('') + (u.length > 3 ? '<span class="rv-more" style="--sz:' + size + 'px">+' + (u.length - 3) + '</span>' : '') + '</span>'; };
function bar(r, sides, score) {
  const total = sides.reduce((n, s) => n + score[s], 0);
  return '<span class="rv-bar" aria-hidden="true">' + (total ? sides.filter(s => score[s]).map(s => '<span style="flex:' + score[s] + ';background:' + sideColor(r, s) + '"></span>').join('') : '') + '</span>';
}
const card = (title, right, body) => '<section class="rv-card">' + (title ? '<div class="rv-card-head"><h2>' + title + '</h2><span>' + right + '</span></div>' : '') + body + '</section>';
const tabs = on => '<div class="rv-seg" role="tablist" aria-label="Friends"><button type="button" role="tab" aria-selected="' + (on === 'friends') + '" data-act="tab-friends">Friends</button><button type="button" role="tab" aria-selected="' + (on === 'rivalries') + '" data-act="tab-rivalries">Rivalries</button></div>';
window.rivalryTabs = tabs; // friends-screen.js draws the same switch

// ── Views ────────────────────────────────────────────
const st = { open: false, alone: false, view: 'list', id: null, sheet: false, won: null, busy: false, draft: null };
let box = null;
function root() {
  if (box) return box;
  box = document.createElement('div');
  box.id = 'rivalries-screen';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Rivalries');
  document.body.appendChild(box);
  box.addEventListener('click', onClick);
  box.addEventListener('input', e => {
    if (e.target.id === 'rv-name') st.draft.name = e.target.value;
    if (e.target.id === 'rv-game') {
      // Redraw the suggestions and the hint around the box, but keep the box itself (no lost keyboard)
      st.draft.gameText = e.target.value;
      const field = root().querySelector('#rv-gamefield'), tmp = document.createElement('div');
      tmp.innerHTML = gameField(st.draft);
      const fresh = tmp.firstElementChild, spot = fresh && fresh.querySelector('#rv-game');
      if (field && spot) { spot.replaceWith(e.target); field.replaceWith(fresh); e.target.focus({ preventScroll: true }); }
      const go = root().querySelector('[data-act="create"]'), bad = draftProblem(st.draft);
      if (go && !st.busy) { go.disabled = !!bad; go.textContent = bad || 'Start rivalry'; }
    }
    if (e.target.id === 'rv-goal') { // typing a number: keep it 1–99 without redrawing under the finger
      const n = parseInt(e.target.value.replace(/\D/g, ''), 10);
      if (e.target.value !== e.target.value.replace(/\D/g, '')) e.target.value = e.target.value.replace(/\D/g, '');
      if (n >= 1) st.draft.goal = Math.min(GOAL_MAX, n);
    }
  });
  box.addEventListener('focusout', e => { if (e.target.id === 'rv-goal' && st.draft) render(true); });
  return box;
}
const canStart = () => !window.skIsLegendary || window.skIsLegendary(); // v578: starting a rivalry is Legendary
const accepted = () => Object.entries(getFriendsData()).filter(([, v]) => v && v.status === 'accepted').map(([u]) => u).sort((a, b) => friendName(a).localeCompare(friendName(b)));

const goalWords = r => (r.game ? r.game + ' · ' : '') + (r.goal ? 'First to ' + r.goal + ' wins' : 'No end');
const gameTag = r => (r.game ? '<span class="rv-gametag">' + esc(r.game) + ' only</span>' : '');
const kindWords = r => (r.kind === 'duel' ? '1 on 1' : r.kind === 'teams' ? 'Teams' : 'Group');
function requestCard(id, r) {
  const s = shownSides(r), maker = person(r, r.createdBy);
  return '<section class="rv-card rv-request" aria-label="Rivalry request: ' + esc(r.name) + '">'
    + '<span class="rv-req-top">' + face(maker, 40) + '<span><strong>' + esc(maker.name) + ' challenged you</strong><span class="rv-soft">' + esc(kindWords(r) + ' · ' + goalWords(r)) + '</span></span></span>'
    + '<span class="rv-name">' + esc(r.name) + '</span>'
    + (s.length === 2 ? '<span class="rv-versus">' + faces(r, s[0], 42, 1) + '<strong class="rv-vs">vs</strong>' + faces(r, s[1], 42, 1) + '</span>' : '<span class="rv-places">' + s.slice(0, 6).map(x => '<span>' + face(person(r, x), 42, 1) + '</span>').join('') + '</span>')
    + '<span class="rv-req-btns"><button type="button" class="fr-secondary" data-act="rv-no" data-id="' + esc(id) + '">Decline</button><button type="button" class="fr-primary" data-act="rv-yes" data-id="' + esc(id) + '">Accept</button></span></section>';
}
function listView() {
  const asks = requests();
  const ids = Object.keys(data.list).filter(id => !asks.includes(id)).map(id => ({ id, r: data.list[id], t: tally(data.list[id]) }))
    .sort((a, b) => lastAt(b) - lastAt(a));
  let h = '<div class="fr-screen"><header class="fr-head"><button type="button" class="fr-icon" data-act="close" aria-label="Back">' + ICON.back + '</button><div class="fr-title"><h1>Rivalries</h1><span>' + (ids.length ? plural(ids.length, 'rivalry', 'rivalries') : 'Keep score with friends') + '</span></div>' + (canStart() ? '<button type="button" class="fr-icon fr-icon-accent" data-act="new" aria-label="New rivalry">' + ICON.plus + '</button>' : '<span class="rv-gap"></span>') + '</header><div class="fr-scroll rv-scroll">';
  if (asks.length) h += '<div class="rv-label">' + (asks.length === 1 ? 'Request' : asks.length + ' requests') + '</div>' + asks.map(id => requestCard(id, data.list[id])).join('');
  if (asks.length && ids.length) h += '<div class="rv-label">Your rivalries</div>';
  ids.forEach(({ id, r, t }) => {
    const s = shownSides(r);
    h += '<button type="button" class="rv-card rv-tap" data-act="open" data-id="' + esc(id) + '"><span class="rv-name">' + esc(r.name) + '</span>' + gameTag(r);
    if (s.length === 2) h += '<span class="rv-versus">' + faces(r, s[0], 46, 1) + '<span class="rv-score"><b>' + t.score[s[0]] + '</b><i>–</i><b>' + t.score[s[1]] + '</b></span>' + faces(r, s[1], 46, 1) + '</span>' + bar(r, s, t.score);
    else h += '<span class="rv-places">' + ranked(t, t.score).slice(0, 5).map(x => '<span>' + face(person(r, x), 46, 1) + '<b>' + t.score[x] + '</b></span>').join('') + '</span>';
    h += '<span class="rv-foot">' + esc(statusLine(r, t)) + '</span></button>';
  });
  if (!ids.length && !asks.length && !data.ready && db) h += '<p class="rv-hint">Loading…</p>';
  else if (!ids.length && !asks.length) {
    const some = accepted().length;
    if (!canStart()) h += '<div class="fr-empty"><span class="rv-empty-art">' + trophySVG('shield', 'gold') + '</span><h2>Who wins more?</h2><p>When a Legendary friend starts a rivalry with you, it shows up here. SideKick keeps the score every time you play together.</p>' + (some ? '' : '<button type="button" class="fr-primary" data-act="add-friend">Add a friend</button>') + '</div>';
    else h += '<div class="fr-empty"><span class="rv-empty-art">' + trophySVG('shield', 'gold') + '</span><h2>Who wins more?</h2><p>' + (some ? 'Pick a friend, two teams or a whole group. SideKick keeps the score every time you play together.' : 'Rivalries are between you and your friends. Add a friend first, then start one.') + '</p>'
      + (some ? '<button type="button" class="fr-primary" data-act="new">Start a rivalry</button>' : '<button type="button" class="fr-primary" data-act="add-friend">Add a friend</button>') + '</div>';
  }
  return h + '</div></div>';
}
const lastAt = x => Math.max(x.r.createdAt || 0, x.t.games.length ? x.t.games[x.t.games.length - 1].at : 0);

function dots(n, of, color, label) {
  if (of > 15) return '<span class="rv-dots rv-dots-bar" role="img" aria-label="' + esc(label) + ', ' + n + ' of ' + of + ' wins"><span style="width:' + Math.min(100, Math.round(n / of * 100)) + '%;background:' + color + '"></span><b>' + n + '/' + of + '</b></span>';
  return '<span class="rv-dots" role="img" aria-label="' + esc(label) + ', ' + n + ' of ' + of + ' wins">' + Array.from({ length: of }, (_, i) => '<span' + (i < n ? ' style="background:' + color + '" class="on"' : '') + '></span>').join('') + '</span>';
}
function needs(r, t) {
  const o = ranked(t, t.score), tops = o.filter(s => t.score[s] === t.score[o[0]]), left = r.goal - t.score[o[0]];
  if (!t.now.length) return 'Every win counts from the next game.';
  return tops.length > 1 ? 'The leaders need ' + left + ' more.' : sideName(r, o[0]) + ' needs ' + left + ' more.';
}
function detailView() {
  const r = data.list[st.id], t = tally(r), s = shownSides(r), games = perGame(t), two = s.length === 2;
  let h = '<div class="fr-screen"><header class="fr-head"><button type="button" class="fr-icon" data-act="back" aria-label="Back">' + ICON.back + '</button><h1 class="rv-title">' + esc(r.name) + '</h1><button type="button" class="fr-icon" data-act="sheet" aria-label="Rivalry options">' + ICON.edit + '</button></header><div class="fr-scroll rv-scroll">';
  if (r.game) h += '<p class="rv-gameline">' + gameTag(r) + '</p>';
  if (isPending(r, myUid())) h += requestCard(st.id, r);
  else if (waitingOn(r).length) h += '<p class="rv-note rv-wait">' + esc(statusLine(r, t)) + '. Games you play together still count.</p>';
  if (two) {
    const side = x => '<span class="rv-side">' + faces(r, x, many(r, x) ? 60 : 78) + '<strong>' + esc(sideName(r, x)) + '</strong></span>';
    h += '<div class="rv-hero">' + side(s[0]) + '<span class="rv-score rv-score-big"><b>' + t.score[s[0]] + '</b><i>–</i><b>' + t.score[s[1]] + '</b></span>' + side(s[1]) + '</div>' + bar(r, s, t.score) + '<p class="rv-lead">' + esc(leadLine(r, t)) + '</p>';
  } else {
    const order = ranked(t, t.score), top = order[0], clear = t.score[top] > t.score[order[1]];
    if (clear) h += '<div class="rv-first">' + face(person(r, top), 104) + '</div>';
    h += '<p class="rv-lead rv-lead-big">' + esc(leadLine(r, t)) + '</p>';
  }
  if (statusLine(r, t).startsWith('Stopped')) h += '<p class="rv-note">' + esc(statusLine(r, t).slice(9)) + ', so new games don’t count any more.</p>';
  if (r.goal) {
    h += '<section class="rv-card rv-cup">' + trophySVG('shield', 'gold') + '<div><h2>' + (t.seasons.length ? 'Season ' + (t.seasons.length + 1) + ': first' : 'First') + ' to ' + r.goal + ' takes the cup</h2>' + (two ? s.map(x => dots(t.score[x], r.goal, sideColor(r, x), sideName(r, x))).join('') : '<p>' + esc(needs(r, t)) + '</p>') + '</div></section>';
  }
  if (!two) {
    const max = Math.max(1, ...s.map(x => t.score[x]));
    h += '<section class="rv-card rv-board">' + ranked(t, t.score).map(x => {
      const p = person(r, x), fav = games.filter(g => g.score[x]).sort((a, b) => b.score[x] - a.score[x])[0];
      return '<div>' + face(p, 44) + '<span class="rv-board-text"><span><strong>' + esc(p.name) + '</strong><b>' + plural(t.score[x], 'win', 'wins') + '</b></span><span class="rv-bar"><span style="width:' + Math.round(t.score[x] / max * 100) + '%;background:' + p.color + '"></span></span>' + (fav ? '<span class="rv-soft">Best game: ' + esc(fav.name) + ', ' + plural(fav.score[x], 'win', 'wins') + '</span>' : '') + '</span></div>';
    }).join('') + '</section>';
  }
  if (two && games.length) {
    h += card('By game', plural(t.together, 'game', 'games') + ' together', games.slice(0, 12).map(g => '<div class="rv-game">' + playCover({ name: g.name }) + '<span class="rv-game-text"><span><strong>' + esc(g.name) + '</strong><b aria-label="' + g.score[s[0]] + ' to ' + g.score[s[1]] + '">' + g.score[s[0]] + '–' + g.score[s[1]] + '</b></span>' + bar(r, s, g.score) + '</span></div>').join(''));
  }
  const lines = brags(r, t, games);
  if (lines.length) h += card('Worth bragging about', '', lines.map(l => '<p class="rv-brag">' + esc(l) + '</p>').join(''));
  if (t.games.length) {
    h += card('Latest games', '', t.games.slice(-12).reverse().map(g => {
      const who = g.off ? 'Not counted' : g.won.length ? list(g.won.map(x => sideName(r, x))) + ' won' : (two && Object.keys(g.winners || {}).length ? 'A draw' : 'Someone else won');
      return '<button type="button" class="rv-row' + (g.off ? ' off' : '') + '" data-act="game" data-id="' + esc(g.id) + '">' + (g.won.length && !g.off ? faces(r, g.won[0], 30) : '<span class="rv-dash"></span>') + '<span><strong>' + esc(g.game) + '</strong><span class="rv-soft">' + esc(who) + '</span></span><span class="rv-soft">' + esc(dayOf(g.at)) + '</span></button>';
    }).join('') + '<p class="rv-tip">Wrong result? Tap a game to leave it out.</p>');
  } else {
    h += '<div class="rv-none"><strong>No games yet</strong><span>Pick a game in the lobby, play with everyone here signed in, and choose who won at the end.</span></div>';
  }
  if (t.seasons.length) h += card('Cups won', '', t.seasons.slice().reverse().slice(0, 12).map((x, i) => '<div class="rv-season">' + trophySVG('shield', 'gold') + '<span><strong>' + esc(list(x.champs.map(c => sideName(r, c)))) + '</strong><span class="rv-soft">Season ' + (t.seasons.length - i) + ' · ' + (two ? s.map(y => x.score[y]).join('–') : plural(x.score[x.champs[0]], 'win', 'wins')) + ' · ' + esc(dayOf(x.at)) + '</span></span></div>').join(''));
  // Older games: say what is going on until everyone's phone has answered
  const answered = new Set(Object.values(r.was || {}).flatMap(x => Object.keys(x)));
  if (answered.size && Object.keys(r.members).some(u => !answered.has(u)) && Date.now() - r.createdAt < 14 * 86400000) h += '<p class="rv-tip">Games you played before are added once everyone here opens the updated app.</p>';
  h += '<p class="rv-rule">' + (r.game ? 'A game of ' + esc(r.game) : 'A game') + ' counts when ' + (two && !isTeams(r) ? 'you both play' : 'everyone here plays') + '.' + (isTeams(r) ? ' A team wins when anyone on it wins.' : '') + '</p></div>';
  if (st.sheet) {
    const mine = r.createdBy === myUid();
    h += '<div class="fr-sheet-back" data-act="sheet-close"></div><div class="fr-sheet rv-sheet" role="dialog" aria-label="Rivalry options"><div class="fr-grab"></div><h2>' + esc(r.name) + '</h2>'
      + (mine ? '<button type="button" class="fr-secondary" data-act="rename">Change the name</button><button type="button" class="fr-danger" data-act="delete">Delete for everyone</button>' : '<p>Leaving stops the score for everyone in this rivalry.</p><button type="button" class="fr-danger" data-act="leave">Leave rivalry</button>')
      + '<button type="button" class="fr-secondary" data-act="sheet-close">Cancel</button></div>';
  }
  return h + '</div>';
}

// New rivalry
const KINDS = [['duel', '1 on 1'], ['teams', 'Teams'], ['group', 'Group']];
const GOAL_MAX = 999;
// Which games count: any game, or one game picked from your collection or typed in
function gameField(d) {
  const all = (collectionState.games || []).filter(g => g && g.name), q = gameKey(d.gameText);
  const picks = d.gameMode === 'one' ? all.filter(g => !q || gameKey(g.name).includes(q)).sort((a, b) => String(a.name).localeCompare(String(b.name))).slice(0, 8) : [];
  const chosen = d.gameMode === 'one' && clean2(d.gameText);
  return '<div class="rv-field" id="rv-gamefield"><span>Which games count</span>'
    + '<div class="rv-seg" role="radiogroup" aria-label="Which games count"><button type="button" role="radio" aria-checked="' + (d.gameMode !== 'one') + '" data-act="game-mode" data-v="any">Any game</button><button type="button" role="radio" aria-checked="' + (d.gameMode === 'one') + '" data-act="game-mode" data-v="one">One game</button></div>'
    + (d.gameMode === 'one'
      ? '<input id="rv-game" type="text" maxlength="' + GAME_MAX + '" autocomplete="off" enterkeyhint="done" placeholder="' + (all.length ? 'Search your collection or type a game' : 'Type the name of the game') + '" aria-label="Game name" value="' + esc(d.gameText) + '">'
        + (picks.length ? '<div class="rv-gamepicks" aria-label="From your collection">' + picks.map(g => '<button type="button" class="rv-gamepick' + (gameKey(g.name) === q ? ' on' : '') + '" data-act="game-pick" data-v="' + esc(g.name) + '" aria-pressed="' + (gameKey(g.name) === q) + '">' + esc(g.name) + '</button>').join('') + '</div>' : '')
        + '<p class="rv-soft">' + (chosen ? 'Only games of <b>' + esc(chosen) + '</b> count in this rivalry.' : all.length ? 'Tap one of your games, or type any game, even one you don’t own.' : 'Type any game, even one you don’t own.') + '</p>'
      : '<p class="rv-soft">Every game you play together counts.</p>')
    + '</div>';
}
const clean2 = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, GAME_MAX);
function autoName(d) {
  const b = Object.keys(d.side).filter(u => d.side[u]);
  if (d.kind === 'duel') return b.length ? clean(meNow().name + ' vs ' + friendName(b[0])) : 'Name this rivalry';
  return d.kind === 'teams' ? 'Team Cup' : 'Group of ' + (b.length + 1);
}
function draftProblem(d) {
  if (d.gameMode === 'one' && !clean2(d.gameText)) return 'Name the game';
  const a = Object.values(d.side).filter(x => x === 'a').length, b = Object.values(d.side).filter(x => x === 'b').length;
  if (d.kind === 'duel') return b ? '' : 'Pick a friend';
  if (d.kind === 'group') return b >= 2 ? '' : b ? 'Pick one more friend' : 'Pick at least 2 friends';
  return !b ? 'Pick the other team' : a + b < 2 ? 'Pick one more friend' : '';
}
function newView() {
  const d = st.draft, all = accepted(), bad = draftProblem(d), mine = Object.assign(meNow());
  const radios = (items, cur, act, label) => '<div class="rv-seg" role="radiogroup" aria-label="' + label + '">' + items.map(([k, l]) => '<button type="button" role="radio" aria-checked="' + (cur === k) + '" data-act="' + act + '" data-v="' + k + '">' + l + '</button>').join('') + '</div>';
  const fr = u => ({ name: friendName(u), avatar: friendAvatar(u), color: goodColor((getFriendProfile(u) || {}).color || localStorage.getItem('sk_color_' + u)) });
  const mini = ps => ps.slice(0, 4).map(p => '<span class="rv-mini">' + face(p, ps.length > 2 ? 38 : 48) + '<span>' + esc(p.name) + '</span></span>').join('') + (ps.length > 4 ? '<span class="rv-mini rv-plus">+' + (ps.length - 4) + '</span>' : '');
  const on = k => all.filter(u => d.side[u] === k).map(fr);
  let h = '<div class="fr-screen"><header class="fr-head"><button type="button" class="fr-icon" data-act="back" aria-label="Close">' + ICON.x + '</button><h1 class="rv-title">New rivalry</h1><span class="rv-gap"></span></header><div class="fr-scroll rv-scroll rv-new">' + radios(KINDS, d.kind, 'kind', 'Kind of rivalry');
  if (d.kind === 'group') h += '<div class="rv-box rv-box-all">' + mini([mine, ...on('b')]) + '</div>';
  else h += '<div class="rv-boxes"><div class="rv-box" style="--c:' + TEAM.a + '">' + mini([mine, ...(d.kind === 'teams' ? on('a') : [])]) + '</div><strong>vs</strong><div class="rv-box" style="--c:' + TEAM.b + '">' + (on('b').length ? mini(on('b')) : '<span class="rv-soft">Who?</span>') + '</div></div>';
  h += '<p class="rv-hint">' + (d.kind === 'teams' ? 'Tap a friend to switch sides.' : d.kind === 'duel' ? 'Tap the friend you want to beat.' : 'Tap everyone in the group. It’s each player for themselves.') + '</p><div class="rv-pick">'
    + all.map(u => { const k = d.side[u] || '', p = fr(u); return '<button type="button" data-act="pick" data-id="' + esc(u) + '" class="' + (k ? 'on' : '') + '" style="--c:' + (k === 'a' ? TEAM.a : d.kind === 'group' ? 'var(--accent-light, #a07ee0)' : TEAM.b) + '" aria-pressed="' + !!k + '" aria-label="' + esc(p.name + (!k ? '' : d.kind === 'teams' ? (k === 'a' ? ', on your team' : ', on the other team') : ', picked')) + '">' + face(p, 50) + '<span>' + esc(p.name) + '</span></button>'; }).join('') + '</div>'
    + '<label class="rv-field"><span>Name</span><input id="rv-name" type="text" maxlength="' + NAME_MAX + '" autocomplete="off" enterkeyhint="done" placeholder="' + esc(autoName(d)) + '" value="' + esc(d.name) + '"></label>'
    + gameField(d)
    + '<div class="rv-field"><span>Play to</span>' + radios([['win', 'A number of wins'], ['none', 'No end']], d.goal ? 'win' : 'none', 'goal-mode', 'Play to')
    + (d.goal ? '<div class="rv-goal"><button type="button" class="rv-step" data-act="goal-step" data-v="-1" aria-label="One fewer win"' + (d.goal <= 1 ? ' disabled' : '') + '>−</button>'
      + '<label class="rv-goal-n"><input id="rv-goal" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" enterkeyhint="done" aria-label="Wins to take the cup" value="' + d.goal + '"><span>' + (d.goal === 1 ? 'win' : 'wins') + '</span></label>'
      + '<button type="button" class="rv-step" data-act="goal-step" data-v="1" aria-label="One more win"' + (d.goal >= GOAL_MAX ? ' disabled' : '') + '>+</button></div>' : '')
    + '<p class="rv-soft">' + (d.goal ? 'First to ' + d.goal + (d.goal === 1 ? ' win' : ' wins') + ' takes a cup for the Display Case. Then a new season starts.' : 'No cup. The score just keeps going.') + '</p></div>'
    + '<button type="button" class="rv-switch" role="switch" aria-checked="' + d.past + '" data-act="past"><span>Count games you’ve already played</span><i></i></button></div>'
    + '<footer class="rv-footer"><button type="button" class="fr-primary" data-act="create"' + (bad || st.busy ? ' disabled' : '') + '>' + (st.busy ? 'Starting…' : bad || 'Start rivalry') + '</button></footer></div>';
  return h;
}
const BITS = [[9, 12, 0], [84, 15, 1], [18, 27, 2], [89, 31, 0], [7, 43, 3], [81, 45, 2], [26, 8, 3], [70, 7, 1], [93, 57, 3], [5, 60, 1]];
function wonView() {
  const { r, t, season: x, n } = st.won, s = shownSides(r), mine = x.champs.includes(sideOfUid(r, myUid()));
  return '<div class="fr-screen rv-won">' + BITS.map(([l, y, c], i) => '<span class="rv-bit" style="left:' + l + '%;top:' + y + '%;background:' + ['#f5c451', '#f0703a', '#ffffff', '#3f8cff'][c] + ';transform:rotate(' + (i * 47 % 180) + 'deg)"></span>').join('')
    + '<header class="fr-head"><button type="button" class="fr-icon" data-act="won-close" aria-label="Close">' + ICON.x + '</button></header><div class="rv-won-mid"><span class="rv-won-top">' + esc(r.name) + ' · Season ' + n + '</span><span class="dc-drop">' + trophySVG('shield', 'gold') + '</span><h1>' + esc(list(x.champs.map(c => sideName(r, c)))) + (x.champs.length > 1 || many(r, x.champs[0]) ? ' take the cup!' : ' takes the cup!') + '</h1>'
    + (s.length === 2 ? '<div class="rv-versus rv-versus-mid">' + faces(r, s[0], 50) + '<span class="rv-score"><b>' + x.score[s[0]] + '</b><i>–</i><b>' + x.score[s[1]] + '</b></span>' + faces(r, s[1], 50) + '</div>' : '')
    + '<p>' + (mine ? 'The cup is in your display case.' : 'The cup goes in their display case' + (x.champs.length > 1 || many(r, x.champs[0]) ? 's.' : '.')) + ' Season ' + (n + 1) + ' starts at 0–0.</p></div><footer class="rv-footer"><button type="button" class="fr-primary" data-act="won-next">See the rivalry</button></footer></div>';
}
function render(keep) {
  if (!st.open) return;
  if (st.view === 'detail' && !data.list[st.id] && !st.won) {
    if (st.alone) { closeRivalries(); return; }
    st.view = 'list'; st.sheet = false;
  }
  const el = root(), old = el.querySelector('.fr-scroll'), y = keep && old ? old.scrollTop : 0;
  el.innerHTML = st.won ? wonView() : { list: listView, detail: detailView, new: newView }[st.view]();
  const sc = el.querySelector('.fr-scroll');
  if (sc && y) sc.scrollTop = y;
}
function focusOn(sel) { const b = root().querySelector(sel); if (b) b.focus({ preventScroll: true }); }

// ── Open and close ───────────────────────────────────
function show(view, id, alone) {
  listen();
  Object.assign(st, { open: true, alone: !!alone, view, id: id || null, sheet: false, busy: false });
  const el = root();
  el.classList.toggle('alone', !!alone);
  el.classList.add('show');
  render();
}
window.openRivalries = () => { st.won = null; show('list'); focusOn('[aria-selected="true"]'); };
window.openRivalry = id => { if (!data.list[id]) return; st.won = null; show('detail', id, true); focusOn('.fr-icon'); };
function closeRivalries() {
  st.open = false; st.won = null; st.draft = null;
  root().classList.remove('show');
  root().innerHTML = '';
}
function back() {
  if (st.won) { const w = st.won; st.won = null; if (w.after) render(); else closeRivalries(); return; }
  if (st.sheet) st.sheet = false;
  else if (st.view === 'list') { closeRivalries(); return; } // v573: opened from Profile, Friends is not underneath
  else if (st.alone) { closeRivalries(); return; }
  else { st.view = 'list'; st.draft = null; }
  render();
  focusOn('.fr-icon');
}
// Friends is open underneath and also listens for Escape: ours goes first
document.addEventListener('keydown', e => {
  if (!st.open || e.key !== 'Escape') return;
  const dlg = document.getElementById('app-dialog-overlay');
  if (dlg && dlg.classList.contains('show')) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  back();
}, true);

const oops = e => {
  const denied = /permission/i.test(String((e && (e.code || e.message)) || ''));
  if (window.showAlert) window.showAlert(denied ? 'That couldn’t be saved. Rivalries need the new database rules, and they may not be published yet.' : 'That couldn’t be saved. Check your connection and try again.');
};
const ask = msg => (window.showConfirm ? window.showConfirm(msg) : Promise.resolve(confirm(msg)));

async function create() {
  const d = st.draft, uid = myUid();
  if (st.busy || draftProblem(d) || !uid) return;
  if (Object.keys(data.list).length >= MAX_RIVALRIES) { window.showAlert('You can have up to ' + MAX_RIVALRIES + ' rivalries. Delete or leave one first.'); return; }
  const id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), now = Date.now();
  const side = k => (d.kind === 'teams' ? k : 's');
  const members = { [uid]: Object.assign({ side: side('a') }, meNow()) };
  Object.keys(d.side).filter(u => d.side[u]).forEach(u => {
    const av = String(friendAvatar(u) || ''), p = getFriendProfile(u) || {};
    members[u] = { side: side(d.side[u]), name: clean(friendName(u)) || 'Player', color: goodColor(p.color || localStorage.getItem('sk_color_' + u)), avatar: av.length <= 300 ? av : '', pending: true }; // v575: they Accept or Decline
  });
  const goal = d.goal ? Math.max(1, Math.min(GOAL_MAX, Math.round(d.goal))) : 0;
  const game = d.gameMode === 'one' ? clean2(d.gameText) : '';
  const r = { name: clean(d.name) || autoName(d), kind: d.kind, goal, ...(game ? { game } : {}), since: d.past ? 0 : now, createdBy: uid, createdAt: now, members };
  try { await loadPlays(); } catch {}
  const games = missing(id, r);
  if (Object.keys(games).length) r.games = games;
  const paths = { ['rivalries/' + id]: r };
  Object.keys(members).forEach(u => { paths['userRivalries/' + u + '/' + id] = true; });
  st.busy = true; render(true);
  try {
    await save(paths);
    if (uid !== myUid()) return;
    data.list[id] = r;
    haptic(20);
    st.draft = null; st.busy = false; st.view = 'detail'; st.id = id;
    changed(); render(); focusOn('.fr-icon');
    addMyGames(id);
  } catch (e) { delete data.list[id]; st.busy = false; if (st.open && st.draft) render(true); oops(e); }
}

async function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const v = b.getAttribute('data-v'), id = b.getAttribute('data-id'), d = st.draft, r = data.list[st.id], path = 'rivalries/' + st.id;
  const again = sel => { render(true); focusOn(sel); };
  switch (b.getAttribute('data-act')) {
    case 'close': closeRivalries(); return;
    case 'back': case 'won-close': back(); return;
    case 'tab-friends': closeRivalries(); return;
    case 'tab-rivalries': return;
    case 'add-friend': closeRivalries(); if (window.openFriendsOverlay) window.openFriendsOverlay(); setTimeout(() => { const a = document.querySelector('#friends-screen [data-act="add"]'); if (a) a.click(); }, 80); return;
    case 'open': st.view = 'detail'; st.id = id; render(); focusOn('.fr-icon'); return;
    case 'new':
      if (!canStart()) return;
      if (!accepted().length) { window.showAlert('Rivalries are between you and your friends. Add a friend first.'); return; }
      st.draft = { kind: 'duel', side: {}, name: '', goal: 10, past: true, gameMode: 'any', gameText: '' };
      ensureCollection().then(() => { if (st.open && st.view === 'new') render(true); }).catch(() => {});
      st.view = 'new'; render(); focusOn('.fr-icon'); return;
    case 'kind': {
      // Keep who was picked when it still makes sense
      const on = Object.keys(d.side).filter(u => d.side[u]);
      d.side = {}; (v === 'duel' ? on.slice(0, 1) : on).forEach(u => { d.side[u] = 'b'; });
      d.kind = v; again('[data-act="kind"][data-v="' + v + '"]'); return;
    }
    case 'pick': {
      const now = d.side[id] || '';
      if (d.kind === 'duel') d.side = now ? {} : { [id]: 'b' };
      else {
        if (!now && Object.values(d.side).filter(Boolean).length >= MAX_PEOPLE - 1) { window.showAlert('A rivalry can have up to ' + MAX_PEOPLE + ' people.'); return; }
        d.side[id] = d.kind === 'group' ? (now ? '' : 'b') : now === '' ? 'a' : now === 'a' ? 'b' : '';
      }
      haptic(8); again('[data-act="pick"][data-id="' + CSS.escape(id) + '"]'); return;
    }
    case 'goal-mode': if (v === 'none') { if (d.goal) d.last = d.goal; d.goal = 0; } else d.goal = d.last || 10; again('[data-act="goal-mode"][data-v="' + v + '"]'); return;
    case 'goal-step': d.goal = Math.max(1, Math.min(GOAL_MAX, (d.goal || 10) + Number(v))); haptic(5); again('[data-act="goal-step"][data-v="' + v + '"]'); return;
    case 'game-mode': d.gameMode = v; again('[data-act="game-mode"][data-v="' + v + '"]'); if (v === 'one' && !d.gameText) focusOn('#rv-game'); return;
    case 'game-pick': d.gameText = v; haptic(5); again('[data-act="game-pick"][data-v="' + CSS.escape(v) + '"]'); return;
    case 'rv-yes': case 'rv-no': answer(id, b.getAttribute('data-act') === 'rv-yes'); return;
    case 'past': d.past = !d.past; again('[data-act="past"]'); return;
    case 'create': create(); return;
    case 'sheet': st.sheet = true; render(true); focusOn('.fr-sheet button'); return;
    case 'sheet-close': st.sheet = false; render(true); return;
    case 'game': {
      const g = r && r.games && r.games[id];
      if (!g) return;
      if (!await ask(g.off ? 'Count this game of ' + g.game + ' again?' : 'Leave this game of ' + g.game + ' out of the score? It changes for everyone in this rivalry.')) return;
      save({ [path + '/games/' + id + '/off']: g.off ? null : true }).catch(oops); return;
    }
    case 'rename': {
      const name = clean(window.showPrompt ? await window.showPrompt('New name', r.name) : prompt('New name', r.name));
      st.sheet = false; render(true);
      if (name && name !== r.name) save({ [path + '/name']: name }).catch(oops);
      return;
    }
    case 'leave': case 'delete': {
      const del = b.getAttribute('data-act') === 'delete', rid = st.id, me = myUid();
      if (!await ask(del ? 'Delete ' + r.name + ' for everyone? The score, games and cups in it are gone for good.' : 'Leave ' + r.name + '? New games stop counting for everyone in it, and any cup you won there leaves your display case.')) return;
      const p = del ? { ['rivalries/' + rid]: null } : { ['rivalries/' + rid + '/members/' + me + '/left']: true, ['userRivalries/' + me + '/' + rid]: null };
      if (del) Object.keys(r.members).forEach(u => { p['userRivalries/' + u + '/' + rid] = null; });
      try { await save(p); drop(me, rid); st.sheet = false; if (st.alone) closeRivalries(); else { st.view = 'list'; render(); } } catch (err) { oops(err); }
      return;
    }
    case 'won-next': { const w = st.won; st.won = null; st.view = 'detail'; st.id = w.id; render(); focusOn('.fr-icon'); return; }
  }
}

// ── After a game, and when a friend starts one ───────
window.addEventListener('sk-plays-changed', async e => {
  const p = e.detail && e.detail.added;
  if (!p || !myUid()) return;
  const hits = [];
  Object.keys(data.list).forEach(id => {
    const r = data.list[id], g = (r.games && r.games[p.id]) || entryFor(r, p);
    if (!g) return;
    // Another phone may have added it already: compare with and without it
    const full = Object.assign({}, r, { games: Object.assign({}, r.games, { [p.id]: g }) });
    const before = tally(full, p.id), after = tally(full), now = after.decided.find(x => x.id === p.id);
    if (now) hits.push({ id, r: full, t: after, n: after.seasons.length, season: after.seasons.length > before.seasons.length ? after.seasons[after.seasons.length - 1] : null });
    addMyGames(id);
  });
  if (!hits.length) return;
  const h = hits.find(x => x.season) || hits[0], s = shownSides(h.r);
  if (h.season) queue({ art: trophySVG('shield', 'gold'), title: list(h.season.champs.map(c => sideName(h.r, c))) + (h.season.champs.length > 1 || many(h.r, h.season.champs[0]) ? ' take the cup!' : ' takes the cup!'), sub: h.r.name, id: h.id, go: () => { st.won = h; show('detail', h.id, true); haptic(25); focusOn('.fr-primary'); } });
  else queue({ art: s.length === 2 ? '<b class="rv-card-score">' + h.t.score[s[0]] + '–' + h.t.score[s[1]] + '</b>' : trophySVG('shield', 'silver'), title: h.r.name, sub: statusLine(h.r, h.t) + (hits.length > 1 ? ' · ' + (hits.length - 1) + ' more' : ''), id: h.id, go: () => window.openRivalry(h.id) });
});
// A card once per rivalry, on the phones of the people who were added
function tellNew(id, r) {
  const k = 'sk_rivalry_seen_' + myUid(), seen = readJSON(k, []);
  if (seen.includes(id)) return;
  writeJSON(k, seen.concat(id).slice(-100));
  if (Date.now() - (r.createdAt || 0) > 14 * 86400000) return;
  queue({ art: trophySVG('shield', 'gold'), title: person(r, r.createdBy).name + ' started a rivalry', sub: r.name, id, go: () => window.openRivalry(id) });
}
// ── Rivalry requests (v575) ──────────────────────────
async function answer(id, yes) {
  const me = myUid(), r = data.list[id];
  if (!r || !me || !isPending(r, me)) return;
  if (!yes && !await (window.showConfirm ? window.showConfirm(person(r, r.createdBy).name + ' will see that you said no.', { title: 'Decline ' + r.name + '?', ok: 'Decline', cancel: 'Go Back', icon: 'leave', danger: true }) : Promise.resolve(true))) return;
  const base = 'rivalries/' + id + '/members/' + me;
  const p = yes ? { [base + '/pending']: null } : { [base + '/pending']: null, [base + '/declined']: true, ['userRivalries/' + me + '/' + id]: null };
  closeAsk();
  try {
    await save(p);
    haptic(yes ? 20 : 10);
    if (yes) {
      const m = Object.assign({}, r.members[me]); delete m.pending;
      data.list[id] = Object.assign({}, r, { members: Object.assign({}, r.members, { [me]: m }) });
      changed(); addMyGames(id); freshenMe(id, data.list[id]);
      if (st.open && st.view === 'list') render(true);
      else if (!st.open) window.openRivalry(id);
    } else {
      drop(me, id);
      if (st.open && st.view === 'detail' && st.id === id) { if (st.alone) closeRivalries(); else { st.view = 'list'; render(); } }
    }
  } catch (e) { oops(e); }
}
// A pop-up as soon as the request arrives (after the game if one is running)
let ask0 = null, askWait = 0;
const askQueue = [];
function askAnswer(id, r) {
  const k = 'sk_rivalry_asked_' + myUid(), seen = readJSON(k, []);
  if (seen.includes(id)) return;
  writeJSON(k, seen.concat(id).slice(-100));
  askQueue.push(id);
  showAsk();
}
function showAsk() {
  if (ask0 || askWait) return;
  askWait = setInterval(() => {
    while (askQueue.length && !(data.list[askQueue[0]] && isPending(data.list[askQueue[0]], myUid()))) askQueue.shift();
    if (!askQueue.length) { clearInterval(askWait); askWait = 0; return; }
    if (st.open || !gameIsQuiet() || document.querySelector('#app-dialog-overlay.show')) return; // Rivalries shows it at the top anyway
    clearInterval(askWait); askWait = 0;
    openAsk(askQueue.shift());
  }, 700);
}
function openAsk(id) {
  const r = data.list[id];
  if (!r) return;
  ask0 = { id };
  let el = document.getElementById('rv-ask');
  if (!el) {
    el = document.createElement('div');
    el.id = 'rv-ask'; el.className = 'tools-overlay skc-layer';
    el.addEventListener('click', e => {
      if (e.target === el) { closeAsk(); return; }
      const b = e.target.closest('[data-ra]'); if (!b || !ask0) return;
      const a = b.getAttribute('data-ra'), rid = ask0.id;
      if (a === 'later') { closeAsk(); return; }
      if (a === 'see') { closeAsk(); window.openRivalry(rid); return; }
      answer(rid, a === 'yes');
    });
    document.body.appendChild(el);
  }
  const s = shownSides(r), maker = person(r, r.createdBy);
  el.innerHTML = '<div class="sk-has-x skc-card rv-ask-card" role="dialog" aria-modal="true" aria-labelledby="rv-ask-title">'
    + '<button type="button" class="sk-x" data-ra="later" aria-label="Decide later">' + ICON.x + '</button>'
    + '<div class="skc-head"><h2 id="rv-ask-title">Rivalry Request</h2><div class="skc-sub">' + esc(maker.name) + ' challenged you</div></div>'
    + '<span class="rv-ask-art">' + trophySVG('shield', 'gold') + '</span>'
    + '<strong class="rv-ask-name">' + esc(r.name) + '</strong>'
    + (s.length === 2 ? '<span class="rv-versus rv-ask-vs">' + faces(r, s[0], 52, 1) + '<strong class="rv-vs">vs</strong>' + faces(r, s[1], 52, 1) + '</span>' : '<span class="rv-places rv-ask-vs">' + s.slice(0, 6).map(x => '<span>' + face(person(r, x), 44, 1) + '</span>').join('') + '</span>')
    + '<p class="rv-ask-line">' + esc(kindWords(r) + ' · ' + goalWords(r)) + (r.goal ? ' takes the cup' : '') + '</p>' + (r.game ? '<p class="rv-ask-line">Only games of ' + esc(r.game) + ' count.</p>' : '')
    + '<button type="button" class="skc-primary" data-ra="yes">Accept</button>'
    + '<button type="button" class="rv-ask-no" data-ra="no">Decline</button>'
    + '<button type="button" class="rv-ask-later" data-ra="later">Decide later</button></div>';
  el.classList.add('show');
  haptic(15);
  const b = el.querySelector('[data-ra="yes"]'); if (b) b.focus({ preventScroll: true });
}
function closeAsk() { ask0 = null; const el = document.getElementById('rv-ask'); if (el) { el.classList.remove('show'); el.innerHTML = ''; } showAsk(); }
document.addEventListener('keydown', e => { if (ask0 && e.key === 'Escape' && !document.querySelector('#app-dialog-overlay.show')) { e.preventDefault(); e.stopImmediatePropagation(); closeAsk(); } }, true);
window.addEventListener('sk-profile-shown', badge);

const cards = [];
let cardTimer = 0;
function queue(c) {
  for (let i = cards.length - 1; i >= 0; i--) if (cards[i].id === c.id) cards.splice(i, 1); // the newest score wins
  cards.push(Object.assign({ uid: myUid() }, c));
  if (cardTimer) return;
  cardTimer = setInterval(() => {
    while (cards.length && cards[0].uid !== myUid()) cards.shift();
    if (!cards.length) { clearInterval(cardTimer); cardTimer = 0; return; }
    if (st.open || !gameIsQuiet()) return;
    const c0 = cards.shift(), el = document.createElement('button');
    el.type = 'button'; el.id = 'dc-card';
    el.innerHTML = c0.art + '<span><strong>' + esc(c0.title) + '</strong><span>' + esc(c0.sub) + '</span></span>' + icon('<path d="M9 6l6 6-6 6"/>');
    const end = setTimeout(() => el.remove(), 10000);
    el.addEventListener('click', () => { clearTimeout(end); el.remove(); c0.go(); });
    document.body.appendChild(el);
  }, 900);
}

// ── For the Display Case: one cup per rivalry that has an end ──
window.rivalryCups = function() {
  if (data.uid !== myUid()) return [];
  return Object.keys(data.list).filter(id => data.list[id].goal).map(id => {
    const r = data.list[id], t = tally(r), mine = sideOfUid(r, myUid());
    return { id, name: r.name, won: t.seasons.filter(x => x.champs.includes(mine)).length, have: t.score[mine] || 0, goal: r.goal };
  }).sort((a, b) => b.won - a.won || b.have - a.have);
};

// Same switch on the Friends list (drawn there with window.rivalryTabs)
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('#friends-screen [data-act="tab-rivalries"]');
  if (b) window.openRivalries();
});
// For Log a Game (v570, log-game.js): the rivalries this person is in, read-only.
// Games are still added the usual way, from play history (entryFor).
// v578 (play-log.js): would this play count in one of my rivalries?
window.skCountsInRivalry = play => Object.keys(data.list).some(id => { try { return !!entryFor(data.list[id], Object.assign({}, play, { me: play.me })); } catch { return false; } });
window.skRivalries = function() {
  if (data.uid !== myUid()) return [];
  return Object.keys(data.list).map(id => {
    const r = data.list[id], t = tally(r);
    return {
      id, name: r.name, kind: r.kind, game: r.game || '', since: r.since || 0, status: statusLine(r, t), uids: Object.keys(r.members),
      stopped: Object.keys(r.members).some(u => r.members[u].left),
      names: Object.fromEntries(Object.keys(r.members).map(u => [u, person(r, u).name])),
      sides: shownSides(r).map(k => ({ key: k, name: sideName(r, k), color: sideColor(r, k), uids: teamUids(r, k), score: t.score[k] || 0 })),
      at: lastAt({ r, t }),
    };
  }).sort((a, b) => b.at - a.at);
};
setInterval(listen, 2500);
listen();
