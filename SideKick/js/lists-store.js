// lists-store.js — Favorites, Top 10 and custom game lists.
//
// A list is { id, name, kind: 'fav'|'top10'|'custom', ranked, style, tiers, public, games: [gameId…], createdAt }.
// style (v596): 'ranked' (numbers), 'tier' (S to F, tiers = { gameId: 'S' }), 'order' (your order, no numbers), '' (made before v596),
// or one of the ready-made lists of special-lists.js: 'shame', 'challenge', 'bag', 'loan' (always private; `extra` holds what they track).
// Every list starts private. Where it is saved decides who can read it:
//   private → privatePhotos/<uid>/_lists/<id>  (only you; that path's rule is owner-only)
//   public  → users/<uid>/lists/<id>           (you and your friends)
// Switching "Show on my profile" moves the list from one place to the other.
// Guests (and offline use) keep lists on this device only.
import { getStoreServices } from './collection-store.js?v=353';

export const TOP10_MAX = 10;
const READY_MADE = ['shame', 'challenge', 'bag', 'loan'];
export const TIERS = ['S', 'A', 'B', 'C', 'D', 'F'];
export const listsState = { lists: [], loaded: false, order: [] };

const DEFAULTS = () => [
  { id: 'fav', name: 'Favorites', kind: 'fav', ranked: false, public: false, games: [], createdAt: 1 },
  { id: 'top10', name: 'Top 10', kind: 'top10', ranked: true, public: false, games: [], createdAt: 2 },
];

function svc() { return getStoreServices(); }
function user() { const u = svc().getCurrentUser(); return u && u.uid ? u : null; }
function uid() { const u = user(); return u ? u.uid : 'guest'; }
function localKey() { return 'sk_lists_' + uid(); }
function clean(l) {
  const c = cleanBase(l), tiers = {};
  c.style = c.ranked ? 'ranked' : l.style === 'tier' || l.style === 'order' || READY_MADE.includes(l.style) ? l.style : '';
  if (READY_MADE.includes(c.style)) { c.public = false; c.extra = cleanExtra(c.style, l.extra || {}, c.games); }
  if (l.tiers && typeof l.tiers === 'object') c.games.forEach(id => { if (TIERS.includes(l.tiers[id])) tiers[id] = l.tiers[id]; });
  c.tiers = tiers;
  return c;
}
function cleanExtra(style, x, games) {
  const marks = (m, only) => { const o = {}; Object.keys(m && typeof m === 'object' ? m : {}).forEach(id => { if (m[id] && (!only || games.includes(id))) o[id] = true; }); return o; };
  if (style === 'shame') return { played: marks(x.played) };
  if (style === 'challenge') return { goal: Number(x.goal) === 5 ? 5 : 10, start: Number(x.start) || Date.now() };
  if (style === 'bag') return { packed: marks(x.packed, true), back: marks(x.back, true), home: !!x.home };
  const to = {};
  games.forEach(id => { const t = x.to && x.to[id]; to[id] = { n: String((t && t.n) || 'Someone').slice(0, 24), at: Number(t && t.at) || Date.now() }; });
  return { to };
}
function cleanBase(l) {
  return {
    id: String(l.id), name: String(l.name || 'List').slice(0, 40),
    kind: l.kind === 'fav' || l.kind === 'top10' ? l.kind : 'custom',
    ranked: !!l.ranked, public: !!l.public,
    games: Array.isArray(l.games) ? l.games.filter(Boolean).map(String) : (l.games && typeof l.games === 'object' ? Object.values(l.games).map(String) : []),
    createdAt: Number(l.createdAt) || Date.now(),
  };
}
function withDefaults(lists) {
  const out = lists.map(clean);
  DEFAULTS().forEach(d => { if (!out.some(l => l.id === d.id)) out.push(d); });
  return out.sort((a, b) => a.createdAt - b.createdAt);
}
function saveLocal() {
  try { localStorage.setItem(localKey(), JSON.stringify(listsState.lists)); } catch {}
}
function loadLocal() {
  try { return JSON.parse(localStorage.getItem(localKey()) || '[]'); } catch { return []; }
}

// The order the lists appear in (v603): their ids, group tier lists ('gt:…') too, saved at privatePhotos/<uid>/_listOrder
// (owner-only, no rule change) and on this device. A list that isn't in it yet goes at the end.
const orderKey = () => 'sk_list_order_' + uid();
const cleanOrder = v => [...new Set((Array.isArray(v) ? v : Object.values(v && typeof v === 'object' ? v : {})).filter(x => typeof x === 'string' && x))].slice(0, 200);
export function inOrder(lists) {
  const at = new Map(listsState.order.map((id, i) => [id, i])), end = listsState.order.length;
  return lists.map((l, i) => [l, at.has(l.id) ? at.get(l.id) : end + i]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
}
export async function saveListOrder(ids) {
  // Lists that aren't on screen (a free account's Top 10, a group list still loading) keep their place after the one before them
  const next = cleanOrder(ids), was = listsState.order;
  was.forEach((id, i) => { if (!next.includes(id)) next.splice(i ? next.indexOf(was[i - 1]) + 1 : 0, 0, id); });
  listsState.order = next;
  try { localStorage.setItem(orderKey(), JSON.stringify(next)); } catch {}
  const u = user(), s = svc(), db = s.getDb && s.getDb();
  if (u && db && s.set) { try { await s.set(s.ref(db, 'privatePhotos/' + u.uid + '/_listOrder'), next); } catch {} }
}

export async function loadLists() {
  let lists = loadLocal();
  try { listsState.order = cleanOrder(JSON.parse(localStorage.getItem(orderKey()) || '[]')); } catch { listsState.order = []; }
  const u = user(), db = svc().getDb && svc().getDb();
  if (u && db && svc().get) {
    try {
      const [pub, priv, order] = await Promise.all([
        svc().get(svc().ref(db, 'users/' + u.uid + '/lists')),
        svc().get(svc().ref(db, 'privatePhotos/' + u.uid + '/_lists')),
        svc().get(svc().ref(db, 'privatePhotos/' + u.uid + '/_listOrder')).catch(() => null),
      ]);
      const saved = order && order.val ? order.val() : null;
      if (saved) { listsState.order = cleanOrder(saved); try { localStorage.setItem(orderKey(), JSON.stringify(listsState.order)); } catch {} }
      const remote = [];
      const add = (snap, isPublic) => { const v = snap && snap.val ? snap.val() : null; if (v) Object.keys(v).forEach(k => remote.push(Object.assign({}, v[k], { id: k, public: isPublic }))); };
      add(pub, true); add(priv, false);
      if (remote.length) lists = remote;
      else if (lists.length) lists.forEach(l => saveRemote(clean(l))); // first sign-in on this device: upload
    } catch {}
  }
  listsState.lists = withDefaults(lists);
  listsState.loaded = true;
  saveLocal();
  return listsState.lists;
}

async function saveRemote(list) {
  const u = user(), db = svc().getDb && svc().getDb();
  if (!u || !db) return null;
  const pubPath = 'users/' + u.uid + '/lists/' + list.id, privPath = 'privatePhotos/' + u.uid + '/_lists/' + list.id;
  const rec = { name: list.name, kind: list.kind, ranked: list.ranked, games: list.games, createdAt: list.createdAt, style: list.style || null, tiers: list.tiers || null, extra: list.extra || null };
  try {
    const updates = {};
    updates[list.public ? pubPath : privPath] = rec;
    updates[list.public ? privPath : pubPath] = null;
    await svc().update(svc().ref(db), updates);
    return null;
  } catch (e) { return e; }
}

export function getList(id) { return listsState.lists.find(l => l.id === id) || null; }
export function listsWith(gameId) { return listsState.lists.filter(l => l.games.includes(String(gameId))); }
export function isFavorite(gameId) { const f = getList('fav'); return !!(f && f.games.includes(String(gameId))); }

export async function saveList(list) {
  const i = listsState.lists.findIndex(l => l.id === list.id);
  const c = clean(list);
  if (i >= 0) listsState.lists[i] = c; else listsState.lists.push(c);
  saveLocal();
  return saveRemote(c);
}

// Returns { ok, full } — Top 10 refuses an 11th game.
export async function toggleInList(listId, gameId) {
  const l = getList(listId);
  if (!l) return { ok: false };
  const id = String(gameId);
  const has = l.games.includes(id);
  if (!has && l.kind === 'top10' && l.games.length >= TOP10_MAX) return { ok: false, full: true };
  if (!has && l.style === 'challenge' && l.games.length >= l.extra.goal) return { ok: false, full: true };
  const next = Object.assign({}, l, { games: has ? l.games.filter(g => g !== id) : l.games.concat(id) });
  await saveList(next);
  return { ok: true, added: !has };
}
export function toggleFavorite(gameId) { return toggleInList('fav', gameId); }

export async function moveInList(listId, from, to) {
  const l = getList(listId);
  if (!l || from === to || from < 0 || to < 0 || from >= l.games.length || to >= l.games.length) return;
  const games = l.games.slice();
  const [g] = games.splice(from, 1);
  games.splice(to, 0, g);
  await saveList(Object.assign({}, l, { games }));
}

// A tier list's games in groups: [['S', [id…]], … , ['', [ids not placed yet]]], each in list order
export function tierGroups(ids, tiers) {
  return TIERS.concat('').map(t => [t, ids.filter(id => ((tiers || {})[id] || '') === t)]);
}

export async function createList(name, style, more) {
  if (typeof style !== 'string') style = style ? 'ranked' : 'order';
  const list = { id: 'l_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: String(name || '').trim() || 'New list', kind: 'custom', ranked: style === 'ranked', style, public: false, games: [], createdAt: Date.now() };
  if (more) Object.assign(list, more); // a fixed id, or extra
  await saveList(list);
  return getList(list.id);
}

export async function deleteList(id) {
  const l = getList(id);
  if (!l || l.kind !== 'custom') return;
  listsState.lists = listsState.lists.filter(x => x.id !== id);
  saveLocal();
  const u = user(), db = svc().getDb && svc().getDb();
  if (u && db) {
    const updates = {};
    updates['users/' + u.uid + '/lists/' + id] = null;
    updates['privatePhotos/' + u.uid + '/_lists/' + id] = null;
    try { await svc().update(svc().ref(db), updates); } catch {}
  }
}

// A game left the collection: take it out of every list too.
export async function forgetGame(gameId) {
  const id = String(gameId);
  for (const l of listsState.lists.filter(x => x.games.includes(id))) {
    await saveList(Object.assign({}, l, { games: l.games.filter(g => g !== id) }));
  }
}

// A friend's profile data → their public lists (only public ones are stored there).
export function publicListsOf(profile) {
  const obj = profile && profile.lists && typeof profile.lists === 'object' ? profile.lists : {};
  return Object.keys(obj).map(k => clean(Object.assign({}, obj[k], { id: k, public: true })))
    .sort((a, b) => a.createdAt - b.createdAt);
}
