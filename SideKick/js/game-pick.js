// game-pick.js — Game Night Pick: the table votes on a game, using only the
// games that are physically here tonight.
//
// rooms/<code>/pick = {
//   v: 1, id, status: 'bring' | 'vote' | 'final' | 'done',
//   bring:  { <playerId>: { state: 'none' | 'some' | 'all', games: { <key>: game }, bag?: true } }
//           bag: filled in by that player's Game Night Bag list (v597); they can still change it
//   pool:   { <key>: game }            games at the table that fit the player count
//   voters: [playerId…]                everyone in the room when voting started
//   votes:  { <voterId>: { <key>: true } }   round 1, up to 5 each
//   finalists: [key…], final: { <voterId>: key }
//   winner: key, result: { counts, how, tie, voters }
// }
// The host's phone moves the vote along and votes for stand-in players.
// The winner becomes the room's board game, so play history logs it.
// Lobby listeners call renderPick(room) on every room update.
import { ref, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { collectionState, loadCollection } from './collection-store.js?v=353';
import { coverHTML, fitCoverNames } from './library.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { closeSheet } from './play-log.js';
import { currentUser, db, isHost, myId, roomCode } from './main.js';
import { getList, loadLists } from './lists-store.js';

const MAX_PICKS = 5;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
const keyOf = g => { const n = norm(g && g.name); return n ? 'k_' + n.slice(0, 60) : null; };
const X_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const CHECK = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const LAST_KEY = 'sk_pick_last_brought';

const st = {
  room: null, pick: null, pickId: null, status: null, open: false,
  bringMode: null, bringSel: new Set(), bringSearch: '', editingBring: false,
  voteSel: {},   // voterId -> Set of keys (round 1, before sending)
  finalSel: {},  // voterId -> key
  voterTab: null, busy: false, advancing: null,
};

// ── Small helpers ────────────────────────────────────
function players() { return buildOrderedPlayers((st.room && st.room.players) || {}); }
function nameOf(id) { const p = ((st.room && st.room.players) || {})[id]; return (p && p.name) || 'Player'; }
function colorOf(id) { const p = ((st.room && st.room.players) || {})[id]; return (p && p.color) || '#7c5cbf'; }
function isStandin(id) { const p = ((st.room && st.room.players) || {})[id]; return !!(p && p.standin); }
function myVoters() { // the voters this phone votes for
  const vs = (st.pick && st.pick.voters) || [];
  return vs.filter(id => id === myId || (isHost && isStandin(id)));
}
function packGame(g, owner) {
  const out = { name: String(g.name || '').slice(0, 80), owner, ownerName: nameOf(owner).slice(0, 20) };
  if (g.dbId) out.dbId = g.dbId;
  if (g.id) out.cid = g.id;
  ['minPlayers', 'maxPlayers', 'playTime', 'coverColor', 'coverPattern'].forEach(k => { if (g[k] != null && g[k] !== '') out[k] = g[k]; });
  if (Array.isArray(g.categories) && g.categories.length) out.categories = g.categories.slice(0, 3);
  return out;
}
function packMany(list, owner) { const o = {}; list.forEach(g => { const k = keyOf(g); if (k && !o[k]) o[k] = packGame(g, owner); }); return o; }
const asGame = g => ({ name: g.name, categories: g.categories || [], coverColor: g.coverColor, coverPattern: g.coverPattern, minPlayers: g.minPlayers, maxPlayers: g.maxPlayers, playTime: g.playTime });
function infoLine(g) {
  const bits = [];
  if (g.minPlayers && g.maxPlayers) bits.push((g.minPlayers === g.maxPlayers ? g.minPlayers : g.minPlayers + '–' + g.maxPlayers) + ' players');
  if (g.playTime) bits.push(g.playTime + 'm');
  return bits.join(' · ');
}
function myGames() { return (collectionState.games || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name))); }
// v597: a player's Game Night Bag (special-lists.js) answers "What did you bring?" for them.
// null: no bag, or nothing in it. Games that are lent out aren't here either way.
async function loadBag() { if (currentUser && !currentUser.isAnonymous && (!window.skIsLegendary || window.skIsLegendary())) try { await loadLists(); } catch {} }
const usable = () => !!(currentUser && !currentUser.isAnonymous) && (!window.skIsLegendary || window.skIsLegendary());
const lentIds = () => { const L = usable() && getList('l_loan'); return new Set(L ? L.games : []); };
function bagEntry() {
  const L = usable() && getList('l_bag'), lent = lentIds(), list = L ? myGames().filter(g => L.games.includes(g.id) && !lent.has(g.id)) : [];
  return list.length ? { state: 'some', bag: true, games: packMany(list, myId) } : null;
}
function atHome() { const lent = lentIds(); return myGames().filter(g => !lent.has(g.id)); }
async function bringBag(id) { // guests: once per vote, and only while they haven't answered
  await loadBag();
  const p = st.pick, entry = bagEntry();
  if (!entry || !p || p.id !== id || p.status !== 'bring' || isHost || (p.bring && p.bring[myId]) || st.bringMode === 'none' || st.bringTouched) return;
  p.bring = Object.assign({}, p.bring, { [myId]: entry });
  st.bringMode = null; draw();
  await write('bring/' + myId, entry);
}
async function write(path, value) { try { await set(ref(db, 'rooms/' + roomCode + '/pick' + (path ? '/' + path : '')), value); } catch (e) { console.error('[SK] pick write', e); } }

// ── Screen element + lobby banner ────────────────────
function screen() {
  let el = document.getElementById('pick-screen');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pick-screen';
    el.className = 'pk-screen';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Game Night Pick');
    document.body.appendChild(el);
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
  }
  return el;
}
function banner(pick) {
  ['lobby-game-btn', 'wl-game'].forEach(anchorId => {
    const anchor = document.getElementById(anchorId);
    if (!anchor) return;
    let b = document.getElementById('pick-banner-' + anchorId);
    if (!b) {
      b = document.createElement('button');
      b.type = 'button'; b.id = 'pick-banner-' + anchorId; b.className = 'pk-banner';
      b.addEventListener('click', () => { st.open = true; draw(); });
      anchor.insertAdjacentElement('afterend', b);
    }
    const show = !!pick && !st.open;
    b.style.display = show ? '' : 'none';
    if (show) {
      const label = { bring: 'Who brought what?', vote: 'Voting now', final: 'Final vote', done: 'We have a winner' }[pick.status] || '';
      b.innerHTML = '<span aria-hidden="true">🗳️</span><strong>Game Night Pick</strong><span class="pk-banner-sub">' + label + '</span><span class="pk-banner-act">Open</span>';
    }
  });
}

// ── Entry: host starts it (from the "What are we playing?" sheet) ──
window.startGameNightPick = async function() {
  if (!isHost || !db || !roomCode) return;
  closeSheet();
  try { await loadCollection(); } catch {}
  await loadBag();
  const bring = {};
  bring[myId] = bagEntry() || (atHome().length ? { state: 'all', games: packMany(atHome(), myId) } : { state: 'none' }); // v616: a host with no games brings none
  players().forEach(p => { if (p.standin) bring[p.id] = { state: 'none' }; });
  st.open = true;
  await write('', { v: 1, id: Date.now(), status: 'bring', bring });
};

// ── Called with every lobby snapshot ─────────────────
export function renderPick(room) {
  st.room = room;
  const pick = room && room.pick;
  if (!pick) {
    st.pick = null; st.pickId = null; st.status = null; st.open = false;
    const el = document.getElementById('pick-screen'); if (el) el.classList.remove('show');
    banner(null);
    return;
  }
  if (pick.id !== st.pickId) {
    st.pickId = pick.id; st.status = null; st.open = true;
    st.bringMode = null; st.bringSel = new Set(); st.bringSearch = ''; st.editingBring = false;
  }
  if (pick.status !== st.status) {
    st.status = pick.status; st.open = true;
    st.voteSel = {}; st.finalSel = {}; st.voterTab = null; st.advancing = null;
    if (pick.status === 'bring') { st.bringTouched = false; loadCollection().then(() => { if (st.status !== 'bring') return; draw(); return bringBag(pick.id); }).catch(() => {}); }
  }
  st.pick = pick;
  if (isHost) hostAdvance(pick);
  draw();
}

// ── Host: move the vote along ────────────────────────
function hostAdvance(pick) {
  const voters = pick.voters || [];
  if (pick.status === 'vote' && voters.length && voters.every(id => pick.votes && pick.votes[id])) finishRound1(pick);
  if (pick.status === 'final' && voters.length && voters.every(id => pick.final && pick.final[id])) finishFinal(pick);
}
function tally(entries) { const c = {}; entries.forEach(keys => keys.forEach(k => { c[k] = (c[k] || 0) + 1; })); return c; }
async function finishRound1(pick) {
  if (st.advancing === 'r1:' + pick.id) return; st.advancing = 'r1:' + pick.id;
  const pool = pick.pool || {};
  const ballots = Object.values(pick.votes || {}).map(v => Object.keys(v || {}).filter(k => pool[k]));
  const voted = ballots.filter(b => b.length).length;
  const counts = tally(ballots);
  const keys = Object.keys(counts);
  const everyone = voted ? keys.filter(k => counts[k] === voted) : [];
  if (everyone.length === 1) return finish(pick, everyone[0], { counts, how: 'unanimous', voters: voted });
  if (everyone.length >= 2) return write('', Object.assign({}, pick, { status: 'final', finalists: everyone, final: null, round1: counts }));
  if (!keys.length) { const all = Object.keys(pool); if (!all.length) return; return finish(pick, all[Math.floor(Math.random() * all.length)], { counts, how: 'random', voters: voted }); }
  const top = keys.sort((a, b) => (counts[b] - counts[a]) || String(pool[a].name).localeCompare(String(pool[b].name))).slice(0, 3);
  if (top.length === 1) return finish(pick, top[0], { counts, how: 'most', voters: voted });
  return write('', Object.assign({}, pick, { status: 'final', finalists: top, final: null, round1: counts }));
}
async function finishFinal(pick) {
  if (st.advancing === 'f:' + pick.id) return; st.advancing = 'f:' + pick.id;
  const fin = pick.finalists || [];
  const counts = {}; fin.forEach(k => { counts[k] = 0; });
  Object.values(pick.final || {}).forEach(k => { if (k in counts) counts[k]++; });
  const max = Math.max.apply(null, Object.values(counts).concat(0));
  const tied = fin.filter(k => counts[k] === max);
  const winner = tied[Math.floor(Math.random() * tied.length)];
  return finish(pick, winner, { counts, how: 'final', tie: tied.length > 1, voters: Object.keys(pick.final || {}).length });
}
async function finish(pick, winner, result) {
  const g = (pick.pool || {})[winner];
  if (!g) return;
  await write('', Object.assign({}, pick, { status: 'done', winner, result }));
  // The winner is tonight's game, so play history logs it
  const game = { name: g.name, cid: g.owner === myId ? (g.cid || null) : null, dbId: g.dbId || null };
  try { await set(ref(db, 'rooms/' + roomCode + '/boardGame'), game); } catch {}
}
function forceFinish() {
  const pick = st.pick; if (!pick || !isHost) return;
  if (pick.status === 'vote') finishRound1(pick);
  else if (pick.status === 'final') finishFinal(pick);
}

async function startVoting() {
  const pick = st.pick; if (!pick || !isHost) return;
  const ps = players();
  const count = ps.length;
  const all = {};
  Object.entries(pick.bring || {}).forEach(([pid, b]) => {
    if (!b || !b.games || (b.state !== 'some' && b.state !== 'all')) return;
    Object.entries(b.games).forEach(([k, g]) => { if (!all[k]) all[k] = g; });
  });
  const fits = g => !count || ((Number(g.minPlayers) || 1) <= count && count <= (Number(g.maxPlayers) || 99));
  let pool = {};
  Object.entries(all).forEach(([k, g]) => { if (fits(g)) pool[k] = g; });
  if (!Object.keys(pool).length) pool = all;
  if (!Object.keys(pool).length) { if (window.showAlert) window.showAlert('Nobody has marked any games yet. Ask the table what they brought, or add games to your collection.'); return; }
  await write('', Object.assign({}, pick, { status: 'vote', pool, voters: ps.map(p => p.id), votes: null, final: null, finalists: null, winner: null, result: null }));
}

// ── Drawing ──────────────────────────────────────────
function steps(active) {
  return '<div class="pk-steps">' + [['bring', '1 · Games here'], ['vote', '2 · Vote'], ['final', '3 · Final']].map(([k, l], i) => {
    const idx = ['bring', 'vote', 'final', 'done'].indexOf(active);
    return '<span class="pk-step' + (k === active ? ' on' : i < idx ? ' done' : '') + '">' + l + '</span>';
  }).join('') + '</div>';
}
function header(title, sub) {
  return '<header class="pk-head"><button class="sk-x pk-x" data-act="minimize" aria-label="Close">' + X_ICON + '</button>'
    + '<div class="pk-titles"><h1>' + esc(title) + '</h1>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</div>'
    + (isHost ? '<button class="pk-stop" data-act="stop">Stop</button>' : '') + '</header>';
}
function tile(g, key, on, extra) {
  return '<button class="pk-tile' + (on ? ' on' : '') + '" data-act="' + extra.act + '" data-k="' + esc(key) + '" role="checkbox" aria-checked="' + on + '" aria-label="' + esc(g.name + (extra.owner ? ', brought by ' + extra.owner : '')) + '">'
    + '<span class="lib-tile pk-cover">' + coverHTML(asGame(g), { bare: true }) + '</span>'
    + '<span class="pk-check" aria-hidden="true">' + CHECK + '</span>'
    + (extra.ownerId ? '<span class="pk-owner" aria-hidden="true" style="background:' + esc(colorOf(extra.ownerId)) + '">' + esc(nameOf(extra.ownerId).slice(0, 1).toUpperCase()) + '</span>' : '')
    + '</button>';
}
function voterTabs(sentMap) {
  const mine = myVoters();
  if (mine.length < 2) return '';
  return '<div class="pk-tabs" role="tablist" aria-label="Voting for">' + mine.map(id => '<button role="tab" class="pk-tab' + (id === st.voterTab ? ' on' : '') + '" aria-selected="' + (id === st.voterTab) + '" data-act="tab" data-v="' + esc(id) + '">' + esc(nameOf(id)) + (sentMap && sentMap[id] ? ' ✓' : '') + '</button>').join('') + '</div>';
}
function whoIsDone(sentMap) {
  const vs = (st.pick.voters || []);
  const done = vs.filter(id => sentMap && sentMap[id]);
  const left = vs.filter(id => !(sentMap && sentMap[id]));
  if (!left.length) return 'Everyone’s in';
  const names = l => l.map(nameOf).slice(0, 3).join(', ') + (l.length > 3 ? ' +' + (l.length - 3) : '');
  return (done.length ? names(done) + (done.length === 1 ? ' is' : ' are') + ' done · ' : '') + left.length + ' still picking';
}

function draw() {
  const el = screen();
  const pick = st.pick;
  banner(pick);
  if (!pick || !st.open) { el.classList.remove('show'); return; }
  const scroller = el.querySelector('.pk-scroll');
  const keepScroll = scroller ? scroller.scrollTop : 0;
  const focusId = document.activeElement && document.activeElement.id;
  let h = '';
  if (pick.status === 'bring') h = drawBring();
  else if (pick.status === 'vote') h = drawVote();
  else if (pick.status === 'final') h = drawFinal();
  else if (pick.status === 'done') h = drawDone();
  el.innerHTML = '<div class="pk-inner pk-st-' + esc(pick.status) + '">' + h + '</div>';
  el.classList.add('show');
  const sc = el.querySelector('.pk-scroll'); if (sc) sc.scrollTop = keepScroll;
  if (focusId) { const f = document.getElementById(focusId); if (f) { f.focus(); if (f.setSelectionRange && f.value) f.setSelectionRange(f.value.length, f.value.length); } }
  fitCoverNames(el);
}

// Step 1: what's at the table
function drawBring() {
  const pick = st.pick, mine = (pick.bring || {})[myId];
  const choosing = (!isHost && !mine) || st.editingBring;
  if (choosing) return drawChooser(mine);
  const ps = players();
  const rows = ps.map(p => {
    const b = (pick.bring || {})[p.id];
    let what, badge, cls;
    if (p.standin) { what = 'Plays on the host’s phone'; badge = '—'; cls = 'quiet'; }
    else if (!b) { what = 'Choosing what they brought…'; badge = 'Choosing'; cls = 'wait'; }
    else {
      const n = Object.keys(b.games || {}).length;
      what = b.bag ? (p.id === myId ? 'From your' : 'From their') + ' Game Night Bag · ' + n + (n === 1 ? ' game' : ' games') : b.state === 'none' ? 'Brought nothing tonight' : b.state === 'all' ? (p.id === myId && isHost ? 'Host · whole collection (' + n + ')' : 'Brought all ' + n + ' of their games') : 'Brought ' + n + (n === 1 ? ' game' : ' games');
      badge = 'Ready'; cls = 'ok';
    }
    return '<div class="pk-row"><span class="pk-dot" style="background:' + esc(p.color || '#7c5cbf') + '" aria-hidden="true">' + esc((p.name || '?').slice(0, 1).toUpperCase()) + '</span>'
      + '<span class="pk-row-text"><strong>' + esc(p.name || 'Player') + '</strong><span>' + esc(what) + '</span></span>'
      + (p.id === myId ? '<button class="pk-link" data-act="edit-bring">Edit</button>' : '') + '<span class="pk-badge ' + cls + '">' + badge + '</span></div>';
  }).join('');
  const waiting = ps.filter(p => !p.standin && !(pick.bring || {})[p.id]);
  const all = {}; Object.values(pick.bring || {}).forEach(b => Object.keys((b && b.games) || {}).forEach(k => { all[k] = b.games[k]; }));
  const count = ps.length, total = Object.keys(all).length;
  const fit = Object.values(all).filter(g => (Number(g.minPlayers) || 1) <= count && count <= (Number(g.maxPlayers) || 99)).length;
  let h = header('Game Night Pick', 'Room ' + roomCode + ' · ' + count + (count === 1 ? ' player' : ' players')) + steps('bring')
    + '<div class="pk-scroll"><h2 class="pk-h2">What’s at the table?</h2><div class="pk-card">' + rows + '</div>'
    + '<div class="pk-sum"><strong>' + fit + '</strong><span>of the ' + total + ' games here play with <b>' + count + ' players</b>. Only these go to the vote.</span></div></div>';
  if (isHost) {
    h += '<div class="pk-foot">' + (waiting.length
      ? '<button class="pk-primary" disabled>Waiting for ' + esc(waiting.map(p => p.name).slice(0, 2).join(' & ')) + (waiting.length > 2 ? ' +' + (waiting.length - 2) : '') + '…</button><button class="pk-secondary" data-act="start-vote">Start voting without their games</button>'
      : '<button class="pk-primary" data-act="start-vote">Start voting</button>') + '</div>';
  } else {
    h += '<div class="pk-foot"><p class="pk-wait">Waiting for the host to start the vote…</p></div>';
  }
  return h;
}
function drawChooser(mine) {
  const list = myGames(), here = atHome().length; // lent games aren't here
  if (!st.bringMode) {
    st.bringMode = mine ? mine.state : (isHost ? 'all' : 'some');
    if (mine && mine.games) st.bringSel = new Set(Object.keys(mine.games));
    else if (!isHost) { try { st.bringSel = new Set(JSON.parse(localStorage.getItem(LAST_KEY) || '[]')); } catch {} }
  }
  const mode = st.bringMode;
  let last = [];
  try { last = JSON.parse(localStorage.getItem(LAST_KEY) || '[]'); } catch {}
  const lastNames = list.filter(g => last.includes(keyOf(g))).map(g => g.name);
  const nq = norm(st.bringSearch);
  const shown = list.filter(g => !nq || norm(g.name).includes(nq));
  const n = mode === 'all' ? here : mode === 'none' ? 0 : [...st.bringSel].filter(k => list.some(g => keyOf(g) === k)).length;
  let h = header(isHost ? 'Your games tonight' : 'What did you bring?', isHost ? 'Untick any that are lent out' : 'Tap the games you have with you')
    + '<div class="pk-seg" role="radiogroup" aria-label="Games I brought">'
    + [['none', 'None'], ['some', 'Some'], ['all', 'All of them']].map(([v, l]) => '<button role="radio" aria-checked="' + (mode === v) + '" class="' + (mode === v ? 'on' : '') + '" data-act="bring-mode" data-v="' + v + '">' + l + '</button>').join('') + '</div>';
  if (mode === 'some') {
    h += '<label class="pk-search"><span class="pl-sr">Search my games</span><input id="pk-search" type="search" placeholder="Search my ' + list.length + ' games" value="' + esc(st.bringSearch) + '" autocomplete="off"></label>'
      + (lastNames.length && !nq ? '<p class="pk-note">Last time you brought: ' + esc(lastNames.slice(0, 4).join(', ')) + '</p>' : '')
      + '<div class="pk-scroll"><div class="pk-grid">' + (shown.length ? shown.map(g => { const k = keyOf(g); return k ? tile(g, k, st.bringSel.has(k), { act: 'bring-toggle' }) : ''; }).join('') : '<p class="pk-note">' + (list.length ? 'No game by that name.' : 'Your collection is empty, so choose None.') + '</p>') + '</div></div>';
  } else {
    h += '<div class="pk-scroll pk-center"><p class="pk-big">' + (mode === 'all' ? (here < list.length ? here + ' of your games are here. ' + (list.length - here) + (list.length - here === 1 ? ' is' : ' are') + ' lent out.' : 'All ' + here + ' of your games are here.') : 'No games from you tonight. That’s fine!') + '</p></div>';
  }
  const label = mode === 'none' ? 'I didn’t bring any games' : mode === 'all' ? (isHost ? 'Use all ' + here + ' games' : 'I brought all ' + here) : 'I brought ' + (n === 1 ? 'this 1' : 'these ' + n);
  h += '<div class="pk-foot"><button class="pk-primary" data-act="bring-send"' + (mode === 'some' && !n ? ' disabled' : '') + '>' + label + '</button>'
    + '</div>';
  return h;
}

// Step 2: everyone taps up to 5 games
function drawVote() {
  const pick = st.pick, pool = pick.pool || {}, sent = pick.votes || {};
  const mine = myVoters();
  if (!st.voterTab || !mine.includes(st.voterTab)) st.voterTab = mine.find(id => !sent[id]) || mine[0] || null;
  const who = st.voterTab;
  const keys = Object.keys(pool).sort((a, b) => String(pool[a].name).localeCompare(String(pool[b].name)));
  const count = players().length;
  let h = header('Pick up to ' + MAX_PICKS, 'Tap every game you’d happily play') + steps('vote') + voterTabs(sent);
  if (!who) return h + '<div class="pk-scroll pk-center"><p class="pk-big">You joined after voting started. Hang tight!</p></div>' + hostFoot(sent);
  if (sent[who]) {
    const picked = Object.keys(sent[who]).filter(k => pool[k]).map(k => pool[k].name);
    return h + '<div class="pk-scroll pk-center"><p class="pk-big">✓ ' + esc(who === myId ? 'Your' : nameOf(who) + '’s') + ' picks are in</p><p class="pk-note">' + esc(picked.join(', ')) + '</p><p class="pk-note">' + esc(whoIsDone(sent)) + '</p></div>' + hostFoot(sent, true);
  }
  const sel = st.voteSel[who] || (st.voteSel[who] = new Set());
  const owners = [...new Set(keys.map(k => pool[k].owner))];
  h += '<div class="pk-legend"><span>' + keys.length + ' games here fit ' + count + ' players</span>' + owners.slice(0, 4).map(o => '<span class="pk-leg"><i style="background:' + esc(colorOf(o)) + '"></i>' + esc(nameOf(o)) + '</span>').join('') + '</div>'
    + '<div class="pk-scroll"><div class="pk-grid">' + keys.map(k => tile(pool[k], k, sel.has(k), { act: 'vote-toggle', ownerId: pool[k].owner, owner: pool[k].ownerName })).join('') + '</div></div>'
    + '<div class="pk-foot"><p class="pk-wait">' + esc(whoIsDone(sent)) + '</p><button class="pk-primary" data-act="vote-send"' + (sel.size ? '' : ' disabled') + '>' + (sel.size ? 'Done · ' + sel.size + ' of ' + MAX_PICKS + ' picked' : 'Pick at least 1') + '</button>'
    + (isHost && Object.keys(sent).length ? '<button class="pk-secondary" data-act="force">Finish now (skip anyone not done)</button>' : '') + '</div>';
  return h;
}
function hostFoot(sent, waitingLine) {
  if (!isHost) return '<div class="pk-foot"><p class="pk-wait">' + (waitingLine ? 'Waiting for everyone else…' : '') + '</p></div>';
  const any = Object.keys(sent || {}).length;
  return '<div class="pk-foot">' + (any ? '<button class="pk-secondary" data-act="force">Finish now (skip anyone not done)</button>' : '') + '</div>';
}

// Step 3: one vote each
function drawFinal() {
  const pick = st.pick, pool = pick.pool || {}, sent = pick.final || {}, fin = (pick.finalists || []).filter(k => pool[k]);
  const mine = myVoters();
  if (!st.voterTab || !mine.includes(st.voterTab)) st.voterTab = mine.find(id => !sent[id]) || mine[0] || null;
  const who = st.voterTab;
  const r1 = pick.round1 || {}, voted = Object.keys(pick.votes || {}).length;
  const allIn = fin.every(k => r1[k] === voted && voted);
  let h = header(allIn ? 'Everyone’s in for ' + fin.length : 'The top ' + fin.length, 'Pick one. Most votes wins.') + steps('final') + voterTabs(sent);
  if (!who) return h + '<div class="pk-scroll pk-center"><p class="pk-big">Watching the final vote…</p></div>' + hostFoot(sent);
  if (sent[who]) return h + '<div class="pk-scroll pk-center"><p class="pk-big">✓ Vote in for ' + esc((pool[sent[who]] || {}).name || '') + '</p><p class="pk-note">' + esc(whoIsDone(sent).replace('still picking', 'still voting')) + ' · results stay hidden</p></div>' + hostFoot(sent, true);
  const cur = st.finalSel[who];
  h += '<div class="pk-scroll"><div class="pk-finals" role="radiogroup" aria-label="Final vote">' + fin.map(k => {
    const g = pool[k], on = cur === k;
    return '<button class="pk-final' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-act="final-pick" data-k="' + esc(k) + '">'
      + '<span class="lib-tile pk-final-cover">' + coverHTML(asGame(g), { bare: true }) + '</span>'
      + '<span class="pk-final-text"><strong>' + esc(g.name) + '</strong><span>' + esc(infoLine(g)) + '</span><span class="pk-from">' + esc(g.owner === myId ? 'Your game' : (g.ownerName || 'Someone') + ' brought it') + '</span></span>'
      + '<span class="pk-radio" aria-hidden="true"></span></button>';
  }).join('') + '</div></div>'
    + '<div class="pk-foot"><p class="pk-wait">' + esc(whoIsDone(sent).replace('still picking', 'still voting')) + ' · results stay hidden</p><button class="pk-primary" data-act="final-send"' + (cur ? '' : ' disabled') + '>' + (cur ? 'Vote for ' + esc(pool[cur].name) : 'Pick one') + '</button>'
    + (isHost && Object.keys(sent).length ? '<button class="pk-secondary" data-act="force">Finish now (skip anyone not done)</button>' : '') + '</div>';
  return h;
}

// The winner
function drawDone() {
  const pick = st.pick, pool = pick.pool || {}, g = pool[pick.winner];
  if (!g) return header('Game Night Pick', '') + '<div class="pk-scroll pk-center"><p class="pk-big">Something went wrong. Vote again?</p></div>' + (isHost ? '<div class="pk-foot"><button class="pk-primary" data-act="again">Vote again</button></div>' : '');
  const r = pick.result || {}, counts = r.counts || {}, n = r.voters || 0;
  const note = r.how === 'unanimous' ? 'Everyone picked it in round 1!' : r.how === 'random' ? 'Nobody picked anything, so the die chose.' : r.tie ? 'It was a tie, so the die decided.' : (counts[pick.winner] || 0) + ' of ' + n + (n === 1 ? ' vote' : ' votes');
  const rows = (r.how === 'final' ? (pick.finalists || []) : []).filter(k => pool[k]).sort((a, b) => (counts[b] || 0) - (counts[a] || 0));
  let h = '<header class="pk-head"><button class="sk-x pk-x" data-act="minimize" aria-label="Close">' + X_ICON + '</button><div class="pk-titles"></div></header>'
    + '<div class="pk-scroll pk-win"><span class="pk-kicker">Tonight you’re playing</span>'
    + '<span class="lib-tile pk-win-cover">' + coverHTML(asGame(g), { bare: true }) + '</span>'
    + '<h2 class="pk-win-name">' + esc(g.name) + '</h2><p class="pk-note">' + esc(note) + ' · ' + esc(g.owner === myId ? 'your game' : (g.ownerName || 'Someone') + ' brought it') + '</p>';
  if (rows.length > 1) {
    const max = Math.max(1, n);
    h += '<div class="pk-card pk-results">' + rows.map(k => '<div class="pk-res"><span>' + esc(pool[k].name) + '</span><span class="pk-bar"><i style="width:' + Math.round((counts[k] || 0) / max * 100) + '%"' + (k === pick.winner ? ' class="win"' : '') + '></i></span><span>' + (counts[k] || 0) + (counts[k] === 1 ? ' vote' : ' votes') + '</span></div>').join('') + '</div>';
  }
  h += '</div><div class="pk-foot">' + (isHost
    ? '<button class="pk-primary" data-act="play">Play ' + esc(g.name) + '</button><button class="pk-secondary" data-act="again">Vote again</button>'
    : '<button class="pk-primary" data-act="minimize">Close</button>') + '</div>';
  return h;
}

// ── Events ───────────────────────────────────────────
function onInput(e) {
  if (e.target.id === 'pk-search') { st.bringSearch = e.target.value; draw(); }
}
async function onClick(e) {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act, v = t.dataset.v, k = t.dataset.k;
  const pick = st.pick; if (!pick) return;
  try { if (window.haptic) window.haptic(5); } catch {}
  switch (act) {
    case 'minimize': st.open = false; draw(); return;
    case 'stop': {
      const ok = window.showConfirm ? await window.showConfirm('Stop Game Night Pick for everyone?') : true;
      if (ok) await write('', null);
      return;
    }
    case 'edit-bring': st.editingBring = true; st.bringMode = null; draw(); return;
    case 'bring-mode': st.bringMode = v; st.bringTouched = true; draw(); return;
    case 'bring-toggle': st.bringTouched = true; if (st.bringSel.has(k)) st.bringSel.delete(k); else st.bringSel.add(k); draw(); return;
    case 'bring-send': {
      if (st.busy) return; st.busy = true;
      const list = st.bringMode === 'all' ? atHome() : myGames(), mode = st.bringMode;
      const chosen = mode === 'all' ? list : mode === 'some' ? list.filter(g => st.bringSel.has(keyOf(g))) : [];
      const entry = { state: mode };
      if (chosen.length) entry.games = packMany(chosen, myId);
      if (mode === 'some') { try { localStorage.setItem(LAST_KEY, JSON.stringify([...st.bringSel])); } catch {} }
      st.editingBring = false; st.bringMode = null; st.bringSearch = '';
      // Show "What's at the table?" right away; the room update follows
      if (st.pick) { st.pick.bring = Object.assign({}, st.pick.bring, { [myId]: entry }); draw(); }
      await write('bring/' + myId, entry);
      st.busy = false;
      return;
    }
    case 'start-vote': await startVoting(); return;
    case 'tab': st.voterTab = v; draw(); return;
    case 'vote-toggle': {
      const sel = st.voteSel[st.voterTab] || (st.voteSel[st.voterTab] = new Set());
      if (sel.has(k)) sel.delete(k);
      else if (sel.size >= MAX_PICKS) { if (window.showToast) window.showToast('Pick up to ' + MAX_PICKS + ' games'); return; }
      else sel.add(k);
      draw(); return;
    }
    case 'vote-send': {
      const who = st.voterTab, sel = st.voteSel[who];
      if (!who || !sel || !sel.size) return;
      const o = {}; [...sel].slice(0, MAX_PICKS).forEach(x => { o[x] = true; });
      await write('votes/' + who, o);
      st.voterTab = null; return;
    }
    case 'final-pick': st.finalSel[st.voterTab] = k; draw(); return;
    case 'final-send': { const who = st.voterTab, pickK = st.finalSel[who]; if (!who || !pickK) return; await write('final/' + who, pickK); st.voterTab = null; return; }
    case 'force': forceFinish(); return;
    case 'again': await write('', Object.assign({}, pick, { status: 'vote', votes: null, final: null, finalists: null, winner: null, result: null, round1: null })); return;
    case 'play': await write('', null); return;
  }
}
document.addEventListener('keydown', e => {
  const el = document.getElementById('pick-screen');
  if (e.key === 'Escape' && el && el.classList.contains('show') && !document.getElementById('pl-layer')) { st.open = false; draw(); }
});
