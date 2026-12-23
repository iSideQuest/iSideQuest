// people.js — saved players and groups (v612): the people an account plays with on its own phone.
// Mockup: Design canvas "SideKick: health and points on the turn screen", page "Presets".
//
//   privatePhotos/<uid>/_players/<id>  { name, color, avatar, at }
//   privatePhotos/<uid>/_groups/<id>   { name, who: [keys in seat order], game: <game preset id>, at }
// That path's rule is owner-only, so friends can't read it (they can read users/<uid>). These are often
// children's names: keep it to name, color and avatar. A copy stays on this phone (sk_people_<uid>).
//
// A person's key: 'me', 'p:<saved player id>' or 'f:<friend uid>'.
// The screens are in presets.js (Profile → Presets, Add Players) and host-presets.js (Host Room).
import { get, ref, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { getSavedAvatar, getSavedColor, getSavedName } from './account.js';
import { friendAvatar, friendName, getFriendProfile, getFriendsData, loadFriends } from './friends.js';
import { currentUser, db } from './main.js';

export const MOST_IN_GROUP = 10; // the Square table has 10 seats
const st = { uid: '', players: [], groups: [] };
const uidNow = () => (currentUser && !currentUser.isAnonymous && currentUser.uid) || '';
export const signedIn = () => !!uidNow();
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

const cleanPlayer = (id, v) => (v && typeof v === 'object' && String(v.name || '').trim() ? { id, name: String(v.name).trim().slice(0, 20), color: String(v.color || ''), avatar: String(v.avatar || ''), at: Number(v.at) || 0 } : null);
function cleanGroup(id, v) {
  if (!v || typeof v !== 'object') return null;
  const who = [...new Set((Array.isArray(v.who) ? v.who : Object.values(v.who || {})).filter(k => typeof k === 'string' && (k === 'me' || /^[pf]:[\w-]+$/.test(k))))];
  if (!who.includes('me')) who.unshift('me');
  return { id, name: String(v.name || '').trim().slice(0, 30) || 'Group', who: who.slice(0, MOST_IN_GROUP), game: String(v.game || ''), at: Number(v.at) || 0 };
}
function take(raw) {
  const list = (o, f) => Object.entries(o || {}).map(([id, v]) => f(id, v)).filter(Boolean).sort((a, b) => a.at - b.at);
  st.players = list(raw && raw.players, cleanPlayer);
  st.groups = list(raw && raw.groups, cleanGroup);
}
const bare = ({ id, ...v }) => v;
const byId = list => Object.fromEntries(list.map(x => [x.id, bare(x)]));
function keep() { try { localStorage.setItem('sk_people_' + st.uid, JSON.stringify({ players: byId(st.players), groups: byId(st.groups) })); } catch {} }
// The account on this phone changed: start from what was saved here
function follow() {
  const uid = uidNow();
  if (uid === st.uid) return;
  st.uid = uid;
  let raw = null;
  if (uid) try { raw = JSON.parse(localStorage.getItem('sk_people_' + uid) || 'null'); } catch {}
  take(raw);
}
const told = () => window.dispatchEvent(new CustomEvent('sk-people-changed'));

export function savedPlayers() { follow(); return st.players; }
export function groups() { follow(); return st.groups; }
export async function loadPeople() {
  follow();
  const uid = st.uid;
  if (!uid || !db) return;
  if (!friendUids().length) loadFriends().then(() => { if (friendUids().length) { told(); setTimeout(told, 700); } }).catch(() => {}); // their names come a moment later
  try {
    const [p, g] = await Promise.all(['_players', '_groups'].map(k => get(ref(db, 'privatePhotos/' + uid + '/' + k))));
    if (uid !== uidNow()) return;
    take({ players: p.val(), groups: g.val() });
    keep(); told();
  } catch {} // offline: the copy on this phone stays
}
const put = (path, v) => set(ref(db, 'privatePhotos/' + st.uid + '/' + path), v).catch(() => { try { window.showToast('Saved on this phone. It couldn’t reach your account.', true); } catch {} });

export const playerNamed = (name, notId) => savedPlayers().find(p => p.id !== notId && same(p.name, name));
export function savePlayer(p) {
  follow();
  const old = st.players.find(x => x.id === p.id), x = cleanPlayer(p.id || newId('pl_'), { ...p, at: old ? old.at : Date.now() });
  if (!x || !st.uid) return null;
  st.players = old ? st.players.map(o => (o.id === x.id ? x : o)) : st.players.concat(x);
  keep(); told();
  put('_players/' + x.id, bare(x));
  return x;
}
export function deletePlayer(id) {
  follow();
  const up = { ['_players/' + id]: null };
  st.players = st.players.filter(p => p.id !== id);
  st.groups.forEach(g => { if (g.who.includes('p:' + id)) { g.who = g.who.filter(k => k !== 'p:' + id); up['_groups/' + g.id + '/who'] = g.who; } });
  keep(); told();
  update(ref(db, 'privatePhotos/' + st.uid), up).catch(() => {});
}
export function saveGroup(g) {
  follow();
  const old = st.groups.find(x => x.id === g.id), x = cleanGroup(g.id || newId('gr_'), { ...g, at: old ? old.at : Date.now() });
  if (!x || !st.uid) return null;
  st.groups = old ? st.groups.map(o => (o.id === x.id ? x : o)) : st.groups.concat(x);
  keep(); told();
  put('_groups/' + x.id, bare(x));
  return x;
}
export function deleteGroup(id) { follow(); st.groups = st.groups.filter(g => g.id !== id); keep(); told(); put('_groups/' + id, null); }

// ── Who a key stands for (null: a deleted player, or no longer a friend) ──
export const friendUids = () => Object.entries(getFriendsData() || {}).filter(([, v]) => v && v.status === 'accepted').map(([u]) => u);
export function person(key) {
  if (key === 'me') return { key, me: true, name: getSavedName() || 'You', color: getSavedColor() || '#7c5cbf', avatar: getSavedAvatar() || '' };
  const id = String(key).slice(2);
  if (key.startsWith('p:')) { const p = savedPlayers().find(x => x.id === id); return p ? { key, id, name: p.name, color: p.color || '#7c5cbf', avatar: p.avatar } : null; }
  if (!friendUids().includes(id)) return null;
  const f = getFriendProfile(id);
  return { key, uid: id, friend: true, name: friendName(id), color: (f && f.color) || localStorage.getItem('sk_color_' + id) || '#7c5cbf', avatar: friendAvatar(id) || '' };
}
export const peopleOf = g => g.who.map(person).filter(Boolean);

// What a created player looks like in a room (the same record as createStandinPlayer in info-overlays.js)
export const roomPlayer = (p, order) => ({ name: p.name, order, joinedAt: Date.now() + order, knockedOut: false, color: p.color || null, avatar: p.avatar || '👤', authUid: null, standin: true });
export const inRoom = (list, p) => (list || []).some(x => same(x.name, p.name));

// "Last time": the saved players of the room before this one, on this phone
const lastKey = () => 'sk_last_players_' + uidNow();
function lastRaw() { try { return JSON.parse(localStorage.getItem(lastKey()) || '{}') || {}; } catch { return {}; } }
export function rememberPlayed(code, ids) {
  if (!ids.length || !signedIn()) return;
  const v = lastRaw(), n = v.code === code ? { code, now: [...new Set(v.now.concat(ids))], before: v.before || [] } : { code, now: ids, before: v.now || [] };
  try { localStorage.setItem(lastKey(), JSON.stringify(n)); } catch {}
}
export function lastPlayed(code) {
  const v = lastRaw(), ids = (v.code === code ? v.before : v.now) || [];
  return ids.filter(id => savedPlayers().some(p => p.id === id));
}
