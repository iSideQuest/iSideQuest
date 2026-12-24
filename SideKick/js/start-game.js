// start-game.js — Start Game (v619): the lobby becomes the turn screen, on every phone in the room.
// Mockup: Design canvas "SideKick – Screen movement ideas", "Start Game, on two phones" (Square).
//
// The turn screen opens out from the seat of whoever goes first, over the lobby, and the players move:
//   Square lobby → Square: the seat cards and the table strip become the turn screen's
//   Circle lobby → Circle: the whole dial (only with USE_TABLES = false in turn-tracker.js; since v623 each face flies to its seat)
//   the lobby's tables since v624, and anything else (Simple, or a view that isn't the lobby's shape): each face flies to wherever that
//   player is on the turn screen: the big face, the line-up, a seat, the dial, a Pass card
// Only from a lobby you are looking at. A phone that joins late, reopens the app or has "reduce motion"
// on gets the turn screen as before. The turn passing meanwhile ends the movement at once.
import { MOVE, calm, flyAll, land, take } from './cover-flight.js';
import { settle } from './pages.js';

let trip = null; // { to, under, over, root, look, id, held, hidden, flood, late }
let still = null; // the turn screen it ended on: its usual fade-in must not play again while it stays open
const FACE = '.sqt-face, .tdial-dot, .tt-face'; // .tt-face: the lobby's tables since v624, where the face itself has data-p
const faceOf = x => (x.matches(FACE) ? x : x.querySelector(FACE));
const seen = el => !!el && el.offsetWidth > 0;
const faceIn = (root, id) => { const q = ' .tt-face[data-p="' + CSS.escape(id) + '"]'; return root.querySelector('.tt-mid' + q) || root.querySelector('.tt-up' + q) || root.querySelector('.tt-act' + q); };

function finish() {
  const t = trip;
  if (!t) return;
  trip = null;
  clearTimeout(t.late);
  if (t.flood) { land(); t.flood.cancel(); }
  t.under.classList.remove('trip-under');
  // Without this, taking the class off starts the screen's own fade-in (.screen.active): a blink at the end (v620)
  still = t.over; still.style.animation = 'none';
  t.over.classList.remove('trip-over');
  t.hidden.forEach(x => { x.style.visibility = ''; });
}

// Called by showScreen (main.js) before it changes the screen
export function leaveLobby(id) {
  if (trip && trip.to !== id) finish();
  if (still && still.id !== 'screen-' + id) { still.style.animation = ''; still = null; }
  if (trip || (id !== 'active' && id !== 'waiting') || calm() || document.hidden) return;
  const under = document.querySelector('#screen-lobby.active, #screen-waiting-lobby.active');
  if (!under) return;
  settle();
  const over = document.getElementById('screen-' + id);
  under.classList.add('trip-under');
  over.classList.add('trip-over');
  trip = { to: id, under, over, held: new Set(), hidden: [], late: setTimeout(finish, MOVE + 150) };
}

// Called by turn-tracker.js each time it has drawn. id: whose turn it is. No root: the original turn screens are on
export function gameDrawn(root, id) {
  const t = trip;
  if (!t) return;
  if (!root) { finish(); return; }
  if (!t.root) { Object.assign(t, { root, id, look: root.className }); try { start(t); } catch (e) { console.error('[SK] start game', e); finish(); } return; }
  if (t.root !== root || t.id !== id || t.look !== root.className) { finish(); return; } // passed already, or another view
  t.held.forEach(get => { const x = get(); if (x) x.style.visibility = 'hidden'; }); // drawn again
}

function start(t) {
  const { under, over, root } = t;
  const moves = [];
  // get: finds the real one, also after the turn screen was drawn again
  const add = (key, old, get, skipOld, skipNew) => {
    const el = get(), from = seen(old) && seen(el) ? take(old, key, skipOld) : null;
    if (!from) return;
    t.hidden.push(old);
    moves.push({ from, el, skip: skipNew, hide: () => {
      t.held.add(get); el.style.visibility = 'hidden';
      return () => { t.held.delete(get); const x = get(); if (x) x.style.visibility = ''; };
    } });
  };
  const players = [...under.querySelectorAll('[data-p]')].filter(seen);
  const dial = [...under.querySelectorAll('.tdial')].find(seen);
  if (dial && root.querySelector('.tt-dial')) add('dial', dial, () => root.querySelector('.tt-dial'), '.tdial-name, .tdial-center > *');
  else {
    const cards = players.filter(x => x.classList.contains('sqt-card'));
    if (cards.length) add('wood', [...under.querySelectorAll('.sqt-table')].find(seen), () => root.querySelector('.tt-wood'));
    cards.forEach(x => { const id = x.dataset.p; add('card:' + id, x, () => { const f = faceIn(root, id); return f && f.closest('.tt-seat'); }, FACE + ', .sqt-txt', '.tt-face'); }); // one name at a time: the new card's
    players.forEach(x => { const id = x.dataset.p; add('face:' + id, faceOf(x), () => faceIn(root, id)); });
  }
  // Where the color opens from: the seat of whoever goes first
  const one = players.find(x => x.dataset.p === t.id), at = one && (faceOf(one) || one).getBoundingClientRect(), o = over.getBoundingClientRect();
  const x = at ? at.left + at.width / 2 - o.left : o.width / 2, y = at ? at.top + at.height / 2 - o.top : o.height / 2;
  const far = Math.hypot(Math.max(x, o.width - x), Math.max(y, o.height - y)), spot = ' at ' + x.toFixed(1) + 'px ' + y.toFixed(1) + 'px)';
  t.flood = over.animate([{ clipPath: 'circle(' + (at ? at.width / 3 : 0).toFixed(1) + 'px' + spot }, { clipPath: 'circle(' + Math.ceil(far) + 'px' + spot }], { duration: MOVE, easing: 'cubic-bezier(0.35, 0.1, 0.3, 1)' });
  t.flood.onfinish = () => under.classList.remove('trip-under');
  flyAll(moves);
  t.hidden.forEach(el => { el.style.visibility = 'hidden'; });
}
