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
import { currentUser, db } from './main.js';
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

function apply() {
  const t = tier(), b = document.body;
  if (!b) return;
  ['guest', 'sidekick', 'legendary', 'creator'].forEach(k => b.classList.toggle('tier-' + k, k === t || (k === 'legendary' && t === 'creator')));
  const named = (() => { try { return localStorage.getItem('sk_named_theme'); } catch { return ''; } })();
  if (t !== 'legendary' && t !== 'creator' && ['arcane', 'retro', 'cozy'].includes(named) && typeof window.selectTheme === 'function') window.selectTheme('default');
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

window.skTier = tier;
window.skCollectionLimit = collectionLimit;
window.skIsLegendary = isLegendary;
window.skAnyLegendary = anyLegendary;
