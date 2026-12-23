// group-tiers.js — group tier lists (v597): friends rank the same games, each on their own phone.
// Stored once and shared by everyone in it (rules: groupTiers, userGroupTiers):
//   groupTiers/<id> = { name, by, at, games: { <key>: { n: name, c: color, p: pattern } },
//                       members: { <uid>: { name, avatar, color, tiers: { <key>: 'S' }, at } } }
//   userGroupTiers/<uid>/<id> = true      which ones a person is in
// Each person writes only their own tiers. The maker adds games and friends, and can delete it.
// The index is followed all the time (it is tiny, and shows the badge); the lists only while My Collection is open.
import { onValue, ref, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { getFriendsData, getFriendProfile, friendName, friendAvatar } from './friends.js';
import { getSavedName, getSavedAvatar, getSavedColor } from './account.js';
import { TIERS } from './lists-store.js';
import { currentUser, db } from './main.js';

export const GROUP_GAMES_MAX = 40, GROUP_FRIENDS_MAX = 11;
const st = { uid: null, ids: [], raw: {}, subs: {}, index: null, open: false, tell: () => {} };
export const myUid = () => (currentUser && !currentUser.isAnonymous && currentUser.uid) || '';
const readJSON = (k, or) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || or; } catch { return or; } };
const seenKey = () => 'sk_gt_seen_' + myUid(), cacheKey = () => 'sk_gt_' + myUid();
const keyOf = name => 'k_' + String(name || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 60);
const hex = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#7c5cbf');
const face = (name, avatar, color) => { const a = String(avatar || ''); return { name: String(name || 'Player').trim().slice(0, 30) || 'Player', avatar: a.length <= 300 ? a : '', color: hex(color) }; };
export const friendList = () => Object.entries(getFriendsData() || {}).filter(([, v]) => v && v.status === 'accepted')
  .map(([uid]) => Object.assign({ uid }, face(friendName(uid), friendAvatar(uid), (getFriendProfile(uid) || {}).color))).sort((a, b) => a.name.localeCompare(b.name));

function badge() {
  const btn = document.getElementById('pm-collection-btn'); if (!btn) return;
  const seen = readJSON(seenKey(), []), n = st.uid ? st.ids.filter(id => !seen.includes(id)).length : 0;
  let b = btn.querySelector('.pm-rv-badge');
  if (!n) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('span'); b.className = 'pm-rv-badge'; btn.appendChild(b); }
  b.textContent = n; b.setAttribute('aria-label', n + (n === 1 ? ' new group tier list' : ' new group tier lists'));
}
export const isNew = gid => !readJSON(seenKey(), []).includes(gid);
export function markSeen(gid) {
  const seen = readJSON(seenKey(), []); if (seen.includes(gid)) return;
  try { localStorage.setItem(seenKey(), JSON.stringify(seen.concat(gid).slice(-100))); } catch {}
  badge();
}
function changed() { try { localStorage.setItem(cacheKey(), JSON.stringify(st.raw)); } catch {} st.tell(); }
function unsub(id) { if (st.subs[id]) { try { st.subs[id](); } catch {} delete st.subs[id]; } }
function subscribe() {
  Object.keys(st.subs).forEach(id => { if (!st.open || !st.ids.includes(id)) unsub(id); });
  if (!st.open || !db) return;
  const uid = st.uid;
  st.ids.slice(0, 30).forEach(id => {
    if (st.subs[id]) return;
    st.subs[id] = onValue(ref(db, 'groupTiers/' + id), s => {
      if (st.uid !== uid) return;
      const v = s.val();
      if (v && v.members && v.members[uid] && v.games) st.raw[id] = v; else delete st.raw[id];
      changed();
    }, () => { delete st.raw[id]; unsub(id); changed(); });
  });
}
function follow() {
  const uid = myUid();
  if (uid === st.uid) return;
  if (st.index) { try { st.index(); } catch {} st.index = null; }
  Object.keys(st.subs).forEach(unsub);
  Object.assign(st, { uid, ids: [], raw: {} });
  badge();
  if (!uid || !db) return;
  st.raw = readJSON(cacheKey(), {}); st.ids = Object.keys(st.raw);
  st.index = onValue(ref(db, 'userGroupTiers/' + uid), s => {
    if (st.uid !== uid) return;
    st.ids = Object.keys(s.val() || {});
    Object.keys(st.raw).forEach(id => { if (!st.ids.includes(id)) delete st.raw[id]; });
    badge(); subscribe(); changed();
  }, () => {});
}
setInterval(follow, 1200); setTimeout(follow, 0); // on a timer like tier.js: main.js may still be loading
window.addEventListener('sk-profile-shown', badge);
// library.js: follow the lists while My Collection is open, and redraw when one changes
export function watchGroups(on, tell) { st.open = on; if (tell) st.tell = tell; follow(); subscribe(); }

// ── As lists for library.js ('gt:<id>') ──
export const isGroupId = id => String(id || '').startsWith('gt:');
export function groupList(id) {
  const gid = String(id).slice(3), raw = st.raw[gid], me = raw && raw.members[st.uid];
  if (!me) return null;
  const items = Object.keys(raw.games).map(k => ({ id: k, name: raw.games[k].n, coverColor: raw.games[k].c, coverPattern: raw.games[k].p, coverMode: 'designed', categories: [] })).sort((a, b) => a.name.localeCompare(b.name));
  return { id: 'gt:' + gid, gid, name: raw.name, kind: 'group', ranked: false, style: 'tier', public: false, tiers: Object.assign({}, me.tiers), games: items.map(g => g.id), items, group: raw, mine: raw.by === st.uid };
}
export const groupLists = () => st.ids.filter(id => st.raw[id]).map(id => groupList('gt:' + id)).filter(Boolean).sort((a, b) => a.group.at - b.group.at);

// ── Saving ──
const save = paths => (db ? update(ref(db), paths) : Promise.reject(new Error('offline')));
export function whyNot(e) {
  const denied = /permission/i.test(String((e && (e.code || e.message)) || ''));
  return denied ? 'That couldn’t be saved. Group tier lists need the new database rules, and they may not be published yet.' : 'That couldn’t be saved. Check your connection and try again.';
}
const packGames = list => { const o = {}; list.forEach(g => { const k = keyOf(g.name); if (k.length > 2) o[k] = { n: String(g.name).slice(0, 80), c: hex(g.color), p: g.pattern }; }); return o; };
export async function createGroup(name, games, friends) {
  const uid = myUid(), id = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const members = { [uid]: face(getSavedName(), getSavedAvatar(), getSavedColor()) };
  friends.forEach(f => { members[f.uid] = face(f.name, f.avatar, f.color); });
  const raw = { name: String(name).slice(0, 40), by: uid, at: Date.now(), games: packGames(games), members }, paths = { ['groupTiers/' + id]: raw };
  Object.keys(members).forEach(u => { paths['userGroupTiers/' + u + '/' + id] = true; });
  await save(paths);
  markSeen(id);
  if (!st.ids.includes(id)) st.ids.push(id);
  st.raw[id] = raw; subscribe();
  return 'gt:' + id;
}
export function saveMyTiers(L, tiers) {
  const raw = st.raw[L.gid]; if (!raw) return Promise.resolve();
  const mine = {}; Object.keys(tiers).forEach(k => { if (raw.games[k] && TIERS.includes(tiers[k])) mine[k] = tiers[k]; });
  Object.assign(raw.members[st.uid], { tiers: mine, at: Date.now() });
  const p = 'groupTiers/' + L.gid + '/members/' + st.uid;
  return save({ [p + '/tiers']: mine, [p + '/at']: Date.now() });
}
export const addToGroup = (L, games, friends) => {
  const paths = {}, more = packGames(games);
  Object.keys(more).forEach(k => { if (!L.group.games[k]) paths['groupTiers/' + L.gid + '/games/' + k] = more[k]; });
  friends.forEach(f => { paths['groupTiers/' + L.gid + '/members/' + f.uid] = face(f.name, f.avatar, f.color); paths['userGroupTiers/' + f.uid + '/' + L.gid] = true; });
  return Object.keys(paths).length ? save(paths) : Promise.resolve();
};
export function endGroup(L) { // the maker deletes it for everyone; anyone else just leaves
  const paths = L.mine ? { ['groupTiers/' + L.gid]: null } : { ['groupTiers/' + L.gid + '/members/' + st.uid]: null };
  (L.mine ? Object.keys(L.group.members) : [st.uid]).forEach(u => { paths['userGroupTiers/' + u + '/' + L.gid] = null; });
  return save(paths);
}
export const hasGame = (L, name) => !!L.group.games[keyOf(name)];

// ── What the group thinks ──
export function groupStats(L) {
  const ms = Object.entries(L.group.members), at = t => TIERS.indexOf(t);
  const per = L.items.map(g => {
    const votes = ms.map(([uid, m]) => ({ uid, name: m.name, color: m.color, t: (m.tiers || {})[g.id] })).filter(v => at(v.t) >= 0);
    const n = votes.length, avg = n ? votes.reduce((s, v) => s + at(v.t), 0) / n : null;
    return { g, votes, avg, tier: n ? TIERS[Math.round(avg)] : '', spread: n > 1 ? Math.max(...votes.map(v => at(v.t))) - Math.min(...votes.map(v => at(v.t))) : -1 };
  });
  const ranked = ms.filter(([, m]) => Object.keys(m.tiers || {}).length).length;
  // Who sees games the way you do: average distance over games you both placed
  const mine = L.tiers, near = ms.filter(([uid]) => uid !== st.uid).map(([, m]) => {
    const both = Object.keys(mine).filter(k => at((m.tiers || {})[k]) >= 0);
    return { name: m.name, n: both.length, d: both.length ? both.reduce((s, k) => s + Math.abs(at(mine[k]) - at(m.tiers[k])), 0) / both.length : 9 };
  }).filter(x => x.n > 1).sort((a, b) => a.d - b.d);
  return { per, ranked, people: ms.length, near };
}
