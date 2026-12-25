// tier.js — account levels (v578): No Account, SideKick (free) and Legendary.
// Where the level lives (database, written only by a Creator; rules: tiers):
//   tiers/default          'legendary' | 'sidekick'  what an account with no level of its own gets
//   tiers/users/<uid>      'legendary' | 'sidekick'  one account's level
// The Creator sets both from Profile → Account Levels (creator-only, account-levels.js),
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
// v583: every account has My Collection; a free one holds this many games. Someone who had
// more (they were Legendary) keeps them all and just can't add. Checked in library.js, with
// collection-store.js as the last stop.
export const FREE_GAMES = 10;
export const collectionLimit = () => (tier() === 'sidekick' ? FREE_GAMES : Infinity);
// v584: one of each of these on a free account (or the third number, v612). Joining friends' rivalries and campaigns has
// no limit, and ones made while Legendary stay. showLimit explains it when the limit is met.
export const FREE_ONE = {
  rivalry: ['One Rivalry at a Time', 'A SideKick account can start 1 rivalry, and join as many as friends invite you to. Delete yours to start another. Legendary accounts can start more.'],
  campaign: ['One Campaign at a Time', 'A SideKick account can run 1 campaign as Game Master, and join as many as you like. Delete yours to start another. Legendary accounts can run more.'],
  preset: ['One Game Preset at a Time', 'A SideKick account can save 1 game preset. Change it, or delete it to make another. Legendary accounts have no limit.'],
  player: ['Four Saved Players', 'A SideKick account can save 4 players. Change one, or delete one to save another. Legendary accounts have no limit.', 4],
  group: ['One Group at a Time', 'A SideKick account can save 1 group. Change it, or delete it to make another. Legendary accounts have no limit.'],
};
export const atLimit = (kind, count) => tier() === 'sidekick' && !!FREE_ONE[kind] && count >= (FREE_ONE[kind][2] || 1);
export function showLimit(kind) { const m = FREE_ONE[kind]; if (m && window.showAlert) window.showAlert(m[1], { title: m[0], ok: 'Got it', icon: 'info' }); }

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
function follow() {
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
window.skAnyLegendary = anyLegendary;
