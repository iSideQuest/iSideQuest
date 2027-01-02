// tier.js — account levels (v578): No Account, SideKick (free) and Legendary.
// Where the level lives (database, written only by a Creator; rules: tiers):
//   tiers/default          'legendary' | 'sidekick'  what an account with no level of its own gets
//   tiers/users/<uid>      'legendary' | 'sidekick'  one account's level
//   tiers/limits                                     how much each level can have (below)
// The Creator sets them from Profile → Account Levels (creator-only, account-levels.js),
// until a payment service writes them instead.
// tier() answers for this phone: 'guest' (not signed in), 'sidekick', 'legendary' or 'creator'
// (a Creator gets everything Legendary does). The body carries tier-guest / tier-sidekick /
// tier-legendary (Legendary and Creator) / tier-creator, so CSS hides what a level can't use
// (css/tier.css). 'sk-tier-changed' fires when the level changes.
import { onValue, ref, get, set } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { auth, currentUser, db } from './main.js';
import { isCreatorUser } from './creators.js';

export const LEVELS = ['sidekick', 'legendary'];
const good = v => (LEVELS.includes(v) ? v : null);
const st = { uid: null, mine: null, def: null, subs: [], last: '' };
const cache = {}; // uid -> { v, at } for other people's levels

const signedIn = () => !!(currentUser && !currentUser.isAnonymous);
export function tier() {
  if (!signedIn()) return 'guest';
  if (isCreatorUser(currentUser)) return 'creator';
  return st.mine || st.def || 'legendary'; // until tiers/default is read (or set), nobody loses anything
}
export const isLegendary = () => tier() === 'legendary' || tier() === 'creator';
export const hasAccount = () => tier() !== 'guest';
// ── Limits (v642) ──
// How much of something a level can have. The numbers here are the starting ones: a Creator changes them in
// Profile → Account Levels → Limits, and they are kept in the database, for everybody at once:
//   tiers/limits/<sidekick | legendary>/<kind>   a whole number, -1 = no limit. Only what differs from here is there
// Nothing is deleted when a limit goes down: who has more keeps it and just can't add. A Creator has no limits.
// Checked in the app where something is added (atLimit), not by the database.
// one, many: the words · can: what the limit is on · also: what has no limit · min, max: what a Creator can fill in · none: "No limit" is possible
export const LIMITS = {
  games: { name: 'Games in My Collection', one: 'game', many: 'games', can: 'hold', drop: 'Remove', sidekick: 10, legendary: Infinity, min: 1, max: 999, none: true },
  rivalry: { name: 'Rivalries they can start', one: 'rivalry', many: 'rivalries', can: 'start', also: ', and join as many as friends invite you to', sidekick: 1, legendary: 20, min: 0, max: 100 },
  campaign: { name: 'Campaigns they can run', one: 'campaign', many: 'campaigns', can: 'run', also: ' as Game Master, and join as many as you like', sidekick: 1, legendary: 20, min: 0, max: 100 },
  chars: { name: 'Roleplaying characters', one: 'character', many: 'characters', can: 'have', sidekick: 3, legendary: 20, min: 0, max: 100 },
  preset: { name: 'Game presets', one: 'game preset', many: 'game presets', can: 'save', sidekick: 1, legendary: Infinity, min: 0, max: 999, none: true },
  player: { name: 'Saved players', one: 'player', many: 'players', can: 'save', sidekick: 4, legendary: Infinity, min: 0, max: 999, none: true },
  group: { name: 'Saved groups', one: 'group', many: 'groups', can: 'save', sidekick: 1, legendary: Infinity, min: 0, max: 999, none: true },
  friends: { name: 'Friends', one: 'friend', many: 'friends', can: 'have', sidekick: 50, legendary: 100, min: 1, max: 500 },
};
const lim = { set: {}, state: 'loading' }; // state: loading, ok, or off (the database rule is not published)
try { lim.set = JSON.parse(localStorage.getItem('sk_limits') || '{}') || {}; } catch {} // what this phone saw last time
// What the database has for this limit, if it is a number that makes sense
function setLimit(kind, level) {
  const L = LIMITS[kind], v = lim.set && lim.set[level] && lim.set[level][kind];
  if (!Number.isInteger(v)) return null;
  return v === -1 ? (L.none ? Infinity : null) : Math.max(L.min, Math.min(L.max, v));
}
export const limitFor = (kind, level) => setLimit(kind, level) ?? LIMITS[kind][level];
// For this phone. Without an account only characters count (they are kept on the phone)
export function limitNow(kind) {
  const t = tier();
  if (t === 'creator') return Infinity;
  return t === 'guest' ? (kind === 'chars' ? limitFor(kind, 'sidekick') : Infinity) : limitFor(kind, t);
}
export const collectionLimit = () => limitNow('games');
const had = {}; // how many there were when a limit was met, for what showLimit says
export function atLimit(kind, count) { had[kind] = count; return !!LIMITS[kind] && count >= limitNow(kind); }
export function limitWords(kind, count) {
  const L = LIMITS[kind], n = limitNow(kind), level = tier() === 'legendary' ? 'legendary' : 'sidekick', more = limitFor(kind, 'legendary');
  const who = level === 'legendary' ? 'A Legendary account' : 'A SideKick account', some = v => v + ' ' + (v === 1 ? L.one : L.many);
  const up = level === 'legendary' || more <= n ? '' : more === Infinity ? ' Legendary accounts have no limit.' : ' Legendary accounts can ' + L.can + ' up to ' + more + '.';
  const Many = L.many.charAt(0).toUpperCase() + L.many.slice(1);
  if (!n) return { title: 'No ' + Many + ' on This Account', text: who + ' can’t ' + L.can + ' ' + L.many + '.' + (count ? ' What you have stays.' : '') + up };
  return { title: n === 1 ? 'One ' + L.one.replace(/(^| )[a-z]/g, c => c.toUpperCase()) + ' at a Time' : 'You Have ' + (count || n) + ' ' + Many.replace(/ [a-z]/g, c => c.toUpperCase()),
    text: who + ' can ' + L.can + ' ' + (n === 1 ? '' : 'up to ') + some(n) + (L.also || '') + '.' + (count > n ? ' All of yours stay, but you can’t add another.' : ' ' + (L.drop || 'Delete') + ' one to make room for another.') + up };
}
export function showLimit(kind) { if (!LIMITS[kind] || !window.showAlert) return; const w = limitWords(kind, had[kind]); window.showAlert(w.text, { title: w.title, ok: 'Got it', icon: 'info' }); }
let limitsOn = false;
export function watchLimits() {
  if (limitsOn || !db) return;
  limitsOn = true;
  onValue(ref(db, 'tiers/limits'), s => {
    const was = JSON.stringify(lim.set);
    lim.set = s.val() || {}; lim.state = 'ok';
    try { localStorage.setItem('sk_limits', JSON.stringify(lim.set)); } catch {}
    if (was !== JSON.stringify(lim.set)) window.dispatchEvent(new Event('sk-limits-changed'));
    window.dispatchEvent(new Event('sk-limits-read'));
  }, () => { limitsOn = false; lim.state = 'off'; window.dispatchEvent(new Event('sk-limits-read')); }); // asked again when Account Levels opens
}
export const limitsState = () => lim.state;
// Creator only (the database refuses anyone else). all: { sidekick: { games: 10, … }, legendary: { … } }, Infinity = no limit
export function saveLimits(all) {
  const out = {};
  LEVELS.forEach(l => Object.keys(LIMITS).forEach(k => { const v = all[l][k]; if (v !== LIMITS[k][l]) (out[l] = out[l] || {})[k] = v === Infinity ? -1 : v; }));
  return set(ref(db, 'tiers/limits'), Object.keys(out).length ? out : null);
}

// v630: until sign-in has answered, everyone looks like a guest. The body keeps the level this phone had last
// time (sk_level, put on <body> by the small script at the top of index.html), so nothing pops in at the start
let settled = false, tellSettled;
const settledOnce = new Promise(r => { tellSettled = r; });
// For a button that shows before sign-in has answered: wait for it, 5 s at the most
export const signInSettled = () => Promise.race([settledOnce, new Promise(r => setTimeout(r, 5000))]);

function apply() {
  const t = tier(), b = document.body;
  if (!b) return;
  if (!settled && t === 'guest') { st.last = st.last || t; return; }
  try { localStorage.setItem('sk_level', t); } catch {}
  ['guest', 'sidekick', 'legendary', 'creator'].forEach(k => b.classList.toggle('tier-' + k, k === t || (k === 'legendary' && t === 'creator')));
  // Signed out, friends.js puts Purple back; not here, because every phone is a 'guest' until sign-in
  // finishes, and a Legendary theme was lost on every start that way (fixed in v585)
  const named = (() => { try { return localStorage.getItem('sk_named_theme'); } catch { return ''; } })();
  if (t === 'sidekick' && ['arcane', 'retro', 'cozy'].includes(named) && typeof window.selectTheme === 'function') window.selectTheme('default');
  if (t !== st.last) {
    const was = st.last;
    st.last = t;
    if (was) try { window.dispatchEvent(new CustomEvent('sk-tier-changed', { detail: { tier: t, was } })); } catch {}
  }
}
let askedLimits = false;
function follow() {
  if (db && !askedLimits) { askedLimits = true; watchLimits(); }
  const uid = signedIn() ? currentUser.uid : null;
  if (uid === st.uid) { apply(); return; }
  st.subs.forEach(f => { try { f(); } catch {} });
  // Start from what this phone saw last time, so the screen doesn't change once the database answers
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('sk_tier_' + uid) || '{}') || {}; } catch {}
  Object.assign(st, { uid, mine: uid ? good(saved.mine) : null, def: uid ? good(saved.def) : st.def, subs: [] });
  const keep = () => { try { localStorage.setItem('sk_tier_' + uid, JSON.stringify({ mine: st.mine, def: st.def })); } catch {} };
  if (uid && db) {
    st.subs.push(onValue(ref(db, 'tiers/default'), s => { st.def = good(s.val()); keep(); apply(); }, () => {}));
    st.subs.push(onValue(ref(db, 'tiers/users/' + uid), s => { st.mine = good(s.val()); keep(); apply(); }, () => {}));
  }
  apply();
}
// Started on a timer, not at load: main.js may still be loading when this file runs
setInterval(follow, 1200);
setTimeout(follow, 0);
// and as soon as someone is signed in or out (the app's own listener hears it first and sets currentUser)
(function listen() {
  if (!auth) { setTimeout(listen, 50); return; }
  onAuthStateChanged(auth, () => setTimeout(() => { const first = !settled; settled = window._skSignInKnown = true; follow(); if (first) window.dispatchEvent(new Event('sk-signin-known')); tellSettled(); }, 0));
})();

// Someone else's level (for "was a Legendary player in this game?"). Cached for 5 minutes.
export async function tierOf(uid) {
  if (!uid) return 'guest';
  if (signedIn() && uid === currentUser.uid) return isLegendary() ? 'legendary' : tier();
  const c = cache[uid];
  if (c && Date.now() - c.at < 300000) return c.v;
  let v = null;
  try { v = good((await get(ref(db, 'tiers/users/' + uid))).val()); } catch {}
  if (!v) { try { v = good((await get(ref(db, 'tiers/default'))).val()); } catch {} }
  v = v || 'legendary';
  cache[uid] = { v, at: Date.now() };
  return v;
}
export async function anyLegendary(uids) {
  const list = [...new Set((uids || []).filter(Boolean))];
  const got = await Promise.all(list.map(tierOf));
  return got.some(v => v === 'legendary');
}

// Creator only (the database refuses anyone else)
export function setTierFor(uid, level) { delete cache[uid]; return set(ref(db, 'tiers/users/' + uid), level ? good(level) : null); }
export function setDefaultTier(level) { return set(ref(db, 'tiers/default'), good(level)); }
export const defaultTier = () => st.def;

window.skSignInSettled = signInSettled;
window.skTier = tier;
window.skCollectionLimit = collectionLimit;
window.skAtLimit = atLimit;
window.skShowLimit = showLimit;
window.skIsLegendary = isLegendary;
window.skLimitNow = limitNow;
window.skAnyLegendary = anyLegendary;
