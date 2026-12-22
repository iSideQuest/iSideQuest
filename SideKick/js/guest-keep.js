// guest-keep.js (v584) — Game Over asks a player without an account to make a free one, and
// brings what they earned with them.
//   • While signed out, trophies wait in localStorage.sk_awards_guest (timers-ceremony.js)
//     and games in sk_plays_guest (play-log.js).
//   • Tapping the button remembers who asked (sk_guest_claim: name, room's play id, time) and
//     opens Sign Up. Email sign-up needs a link from the inbox first, so it can take a while.
//   • The first sign-in on this phone within CLAIM_DAYS moves that name's trophies and games
//     into the account. They are kept even on the free level (`kept`).
import { get, ref, set } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { currentUser, db, myId, roomCode } from './main.js';
import { keepPlays } from './play-log.js';

const CLAIM_DAYS = 14;
const CLAIM = 'sk_guest_claim', AWARDS = 'sk_awards_guest', PLAYS = 'sk_plays_guest';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch { return d; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const signedIn = () => !!(currentUser && !currentUser.isAnonymous);
function claimWaiting() {
  const c = read(CLAIM, null);
  if (!c) return null;
  if (Date.now() - c.at < CLAIM_DAYS * 86400000) return c;
  write(CLAIM, null);
  return null;
}

// The card on Game Over, or '' when this player is signed in
export function keepOfferHTML(room) {
  if (signedIn() || !room) return '';
  const me = (room.players || {})[myId];
  if (!me) return '';
  const play = 'r' + (room.startedAt || 0) + '_' + roomCode;
  const claim = claimWaiting();
  const won = read(AWARDS, []).filter(a => a && a.play === play && a.name === me.name).length;
  const game = !!(room.result && room.boardGame && room.boardGame.name);
  if (claim && claim.play === play) {
    return '<div class="go-keep"><strong>Almost there</strong><span>Finish signing in on this phone. ' + (won || game ? 'What you earned tonight is waiting for you.' : 'Your next game will be saved.') + '</span><button type="button" data-keep="login">Log in</button></div>';
  }
  const title = won ? 'You won ' + plural(won, 'trophy', 'trophies') + '!' : game ? 'Keep this game' : 'Save your next game';
  const text = won ? 'Create a free account to keep ' + (won === 1 ? 'it' : 'them') + ' in your Display Case.' : game ? 'Create a free account to start your play history.' : 'A free account keeps your trophies, stats and friends.';
  return '<div class="go-keep"><strong>' + title + '</strong><span>' + text + '</span><button type="button" data-keep="signup" data-name="' + esc(me.name) + '" data-play="' + esc(play) + '">Create free account</button></div>';
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-keep]');
  if (!b) return;
  if (b.dataset.keep === 'signup') write(CLAIM, { name: b.dataset.name, play: b.dataset.play, at: Date.now() });
  if (window.openAccountOverlay) window.openAccountOverlay(b.dataset.keep);
  // The form's own line is about hosting rooms
  const sub = document.getElementById('account-modal-subtitle');
  if (sub) sub.textContent = 'It’s free. What you earn is saved to it.';
});

let since = 0, busy = false;
async function tick() {
  if (!signedIn()) { since = 0; return; }
  if (!since) since = Date.now();
  // A moment for the account's own trophies to load first (profile-sync.js)
  if (busy || Date.now() - since < 3000) return;
  const c = claimWaiting();
  if (!c) return;
  busy = true;
  try { await bring(c, currentUser.uid); } catch (e) { console.warn('[SK] guest-keep', e); }
  busy = false;
}
async function bring(c, uid) {
  const allPlays = read(PLAYS, []), allAwards = read(AWARDS, []);
  const mineP = p => { const me = p && p.players && p.players[p.me]; return !!me && me.name === c.name; };
  const mineA = a => a && a.name === c.name;
  const plays = allPlays.filter((p, i) => mineP(p) && allPlays.findIndex(x => x && x.id === p.id) === i), awards = allAwards.filter(mineA);
  if (awards.length) {
    // Add to what the account already has. If that can't be read, try again later
    const old = db ? (await get(ref(db, `users/${uid}/awards`))).val() : null;
    const list = (Array.isArray(old) ? old : Object.values(old || {})).filter(Boolean);
    awards.forEach(a => { if (!list.some(x => x.key === a.key && x.play === a.play && x.date === a.date)) { const { name, ...rec } = a; list.push(Object.assign(rec, { kept: true })); } });
    if (db) await set(ref(db, `users/${uid}/awards`), list);
    write('sk_awards_' + uid, list);
  }
  if (plays.length) {
    await keepPlays(plays.map(p => Object.assign({}, p, { players: Object.assign({}, p.players, { [p.me]: Object.assign({}, p.players[p.me], { uid }) }) })));
  }
  write(AWARDS, allAwards.filter(a => !mineA(a)));
  write(PLAYS, allPlays.filter(p => !mineP(p)));
  write(CLAIM, null);
  const card = document.getElementById('go-keep');
  const got = [awards.length && plural(awards.length, 'trophy', 'trophies'), plays.length && plural(plays.length, 'game', 'games')].filter(Boolean).join(' and ');
  if (card) { card._go = null; card.innerHTML = ''; }
  if (window.showToast) window.showToast(got ? 'Saved to your account: ' + got : 'You’re signed in. Your next game will be saved');
}
setInterval(tick, 1000);
