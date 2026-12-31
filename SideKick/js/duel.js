// duel.js — Duel for first player (full screen, same look as Friends/Library).
//
// How it stays fair without syncing phones:
//  • The host only creates the duel: rooms/<code>/duel = { v:2, type, opt, seed, roster, status:'open' }.
//  • Each player taps Start on their own phone. All timing happens locally with
//    performance.now(), so network lag and phone clocks never matter.
//  • The shared `seed` makes every phone generate the same random parts
//    (Quick Draw delays, Bullseye speeds), so everyone gets the same challenge.
//  • Each phone writes one result to duel/entries/<playerId>. Results stay
//    hidden until everyone is done; then the host writes the winner.
// Styles: css/duel.css plus the shared fr-* pieces in css/friends.css.
import { onValue, ref, remove, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { mover } from './cover-flight.js';
import { haptic } from './haptics.js';
import { renderLobbyList } from './lobby-render.js';
import { avatarHTML } from './avatars-profile.js';
import { db, esc, isHost, localPlayers, myId, myName, roomCode, set_firstPlayerOption, set_roomTapFirstId, set_tapFirstId, showErrorToast, updateStartButton } from './main.js';

// ── Exported state (read by main.js, lobby-render.js, lobby-table.js) ──
export let duelWinnerId = null;
export let duelListenUnsub = null;
export let duelStateVersion = 0; // kept for main.js; no longer used here
export let duelResultsUnsub = null; // kept for main.js; no longer used here

const ICON = {
  back: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  chevron: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  check: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  play: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
  redo: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/></svg>',
  grid: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>',
};

// ── Seeded random: same seed → same numbers on every phone ──
function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Best time for a tap: the event's own timestamp (same clock as performance.now()).
function tapTime(e) {
  const now = performance.now();
  const ts = e && e.timeStamp;
  return (ts && ts > 0 && ts <= now + 5 && now - ts < 1000) ? ts : now;
}
const secs = ms => (ms / 1000).toFixed(2) + 's';

// ── Question lists (all ages) ──
// Random Question: everyone answers out loud, the host picks the winner.
const RANDOM_QUESTIONS = [
  'Who was the last person to go on a walk?',
  'Who most recently ate a vegetable?',
  'Who woke up the earliest today?',
  'Who went to bed the latest last night?',
  'Who was the last person to read a book?',
  'Who most recently drank a glass of water?',
  'Who was the last person to sing out loud?',
  'Who has the most letters in their full name?',
  'Who was the last person to ride a bike?',
  'Who most recently visited a zoo or aquarium?',
  'Who was the last person to make their bed?',
  'Who most recently ate pizza?',
  'Who was the last person to dance?',
  'Who has the birthday coming up soonest?',
  'Who was the last person to bake something?',
  'Who most recently saw a rainbow?',
  'Who was the last person to go swimming?',
  'Who has traveled the farthest from home?',
  'Who most recently went to a movie theater?',
  'Who was the last person to plant something?',
  'Who most recently wrote a letter or card by hand?',
  'Who was the last person to pet a dog?',
  'Who was the last person to pet a cat?',
  'Who most recently climbed a tree?',
  'Who was the last person to laugh so hard they cried?',
  'Who most recently built something with blocks or LEGO?',
  'Who was the last person to go camping?',
  'Who most recently ate ice cream?',
  'Who was the last person to clean their room?',
  'Who has the most siblings?',
  'Who most recently learned a new word?',
  'Who was the last person to watch a sunrise?',
  'Who most recently went to a library?',
  'Who was the last person to draw a picture?',
  'Who most recently played outside in the rain?',
  'Who was the last person to tie their shoes?',
  'Who most recently had a picnic?',
  'Who was the last person to win a game?',
  'Who most recently ate breakfast for dinner?',
  'Who was the last person to go bowling?',
  'Who most recently saw a shooting star?',
  'Who was the last person to fly in an airplane?',
  'Who most recently rode a train or bus?',
  'Who was the last person to visit a farm?',
  'Who most recently made someone else laugh?',
  'Who was the last person to give someone a hug?',
  'Who most recently tried a new food?',
  'Who was the last person to go to a beach?',
  'Who most recently built a snowman or sandcastle?',
  'Who was the last person to whistle a tune?',
  'Who most recently played a musical instrument?',
  'Who was the last person to feed a pet?',
  'Who most recently went down a slide?',
  'Who was the last person to jump on a trampoline?',
  'Who most recently helped cook a meal?',
  'Who was the last person to see a deer?',
  'Who most recently caught a fish?',
  'Who was the last person to fly a kite?',
  'Who most recently did a puzzle?',
  'Who was the last person to wash a car?',
  'Who most recently went to a birthday party?',
  'Who was the last person to lose a tooth?',
  'Who most recently got a haircut?',
  'Who was the last person to wear a costume?',
  'Who most recently went to a museum?',
  'Who was the last person to roast a marshmallow?',
  'Who most recently played a sport?',
  'Who was the last person to do a cartwheel?',
  'Who most recently sent a thank-you note?',
  'Who was the last person to eat a piece of fruit?',
  'Who most recently watched the clouds?',
  'Who was the last person to go to a park?',
  'Who most recently heard a funny joke?',
  'Who was the last person to wear something orange?',
  'Who most recently found a coin on the ground?',
  'Who was the last person to visit a grandparent?',
  'Who most recently did a good deed?',
  'Who was the last person to catch a bug?',
  'Who most recently ate a sandwich?',
  'Who was the last person to go ice skating or roller skating?',
  'Who most recently picked a flower?',
  'Who was the last person to ride a horse?',
  'Who most recently stayed up past midnight?',
  'Who was the last person to take a nap?',
  'Who most recently watched a cartoon?',
  'Who was the last person to sneeze?',
  'Who most recently got a new pair of shoes?',
  'Who was the last person to go to a fair or carnival?',
  'Who most recently splashed in a puddle?',
  'Who was the last person to play this game?',
  'Who most recently made a paper airplane?',
  'Who was the last person to see a frog?',
  'Who most recently played hide and seek?',
  'Who was the last person to eat popcorn?',
  'Who most recently got a letter in the mail?',
  'Who was the last person to go on a boat?',
  'Who most recently said something nice to a stranger?',
  'Who was the last person to try a new hobby?',
  'Who most recently walked a dog?',
  'Who was the last person to eat cereal?',
];
// Popular Vote: everyone votes in secret for the player who fits best.
const VOTE_QUESTIONS = [
  'Who is most likely to be the life of the party?',
  'Who is most likely to win a dance-off?',
  'Who is most likely to become famous?',
  'Who is most likely to adopt ten pets?',
  'Who is most likely to laugh at their own joke?',
  'Who is most likely to win a pie-eating contest?',
  'Who is most likely to get lost in a grocery store?',
  'Who is most likely to become a superhero?',
  'Who is most likely to sing in the shower?',
  'Who is most likely to forget their own birthday?',
  'Who is most likely to win a game show?',
  'Who is most likely to travel the whole world?',
  'Who is most likely to write a best-selling book?',
  'Who is most likely to start a band?',
  'Who is most likely to fall asleep during a movie?',
  'Who is most likely to make everyone smile?',
  'Who is most likely to survive on a desert island?',
  'Who is most likely to invent something amazing?',
  'Who is most likely to eat dessert first?',
  'Who is most likely to be late to their own party?',
  'Who is most likely to win a staring contest?',
  'Who is most likely to talk to animals?',
  'Who is most likely to become an astronaut?',
  'Who is most likely to cry at a happy movie?',
  'Who is most likely to win a spelling bee?',
  'Who is most likely to have the best costume?',
  'Who is most likely to get the hiccups?',
  'Who is most likely to break a world record?',
  'Who is most likely to cook the best dinner?',
  'Who is most likely to start a water balloon fight?',
  'Who is most likely to know the answer to anything?',
  'Who is most likely to wear mismatched socks?',
  'Who is most likely to win a race?',
  'Who is most likely to make a new friend anywhere?',
  'Who is most likely to tell the best story?',
  'Who is most likely to build the best fort?',
  'Who is most likely to be a game show host?',
  'Who is most likely to remember everyone’s name?',
  'Who is most likely to try the spiciest food?',
  'Who is most likely to give the best hugs?',
  'Who is most likely to become a famous chef?',
  'Who is most likely to win the lottery and give it all away?',
  'Who is most likely to sleep in the latest?',
  'Who is most likely to be the first one up in the morning?',
  'Who is most likely to win at hide and seek?',
  'Who is most likely to make up a new game?',
  'Who is most likely to have the loudest laugh?',
  'Who is most likely to climb a mountain?',
  'Who is most likely to become a teacher?',
  'Who is most likely to keep a secret?',
  'Who is most likely to win a pillow fight?',
  'Who is most likely to be a movie star?',
  'Who is most likely to always have snacks?',
  'Who is most likely to win a talent show?',
  'Who is most likely to get the giggles at the wrong time?',
  'Who is most likely to explore a haunted house?',
  'Who is most likely to become a detective?',
  'Who is most likely to plan the best vacation?',
  'Who is most likely to be the best at charades?',
  'Who is most likely to stay calm in a crisis?',
  'Who is most likely to win a video game tournament?',
  'Who is most likely to have the most creative ideas?',
  'Who is most likely to start a business?',
  'Who is most likely to fix anything that breaks?',
  'Who is most likely to win a baking contest?',
  'Who is most likely to break into song randomly?',
  'Who is most likely to become a zookeeper?',
  'Who is most likely to win at rock, paper, scissors?',
  'Who is most likely to wear a crazy hat?',
  'Who is most likely to be the bravest?',
  'Who is most likely to cheer everyone up?',
  'Who is most likely to win a sandcastle contest?',
  'Who is most likely to read the instructions first?',
  'Who is most likely to skip the instructions completely?',
  'Who is most likely to sneak an extra cookie?',
  'Who is most likely to be a pirate in another life?',
  'Who is most likely to be a wizard in another life?',
  'Who is most likely to win a trivia night?',
  'Who is most likely to forget where they parked?',
  'Who is most likely to do a happy dance after winning?',
  'Who is most likely to name their pet something funny?',
  'Who is most likely to become a famous artist?',
  'Who is most likely to win a hula hoop contest?',
  'Who is most likely to win a paper airplane contest?',
  'Who is most likely to have a secret talent?',
  'Who is most likely to win a whistling contest?',
  'Who is most likely to be the best babysitter?',
  'Who is most likely to win at this game tonight?',
  'Who is most likely to take the longest turn?',
  'Who is most likely to make the best sandwich?',
  'Who is most likely to win a tickle fight?',
  'Who is most likely to become a pro athlete?',
  'Who is most likely to give the best advice?',
  'Who is most likely to have the cleanest room?',
  'Who is most likely to go on a treasure hunt?',
  'Who is most likely to be a great inventor?',
  'Who is most likely to make the best pancakes?',
  'Who is most likely to win a funny face contest?',
  'Who is most likely to always be smiling?',
  'Who is most likely to rule the world one day?',
];
// Pick a question the host's phone hasn't seen recently.
function pickQuestion(type, len) {
  const key = 'sk_duel_recent_' + type;
  let recent = [];
  try { recent = JSON.parse(localStorage.getItem(key) || '[]'); if (!Array.isArray(recent)) recent = []; } catch {}
  const pool = [];
  for (let i = 0; i < len; i++) if (!recent.includes(i)) pool.push(i);
  const q = pool.length ? pool[Math.floor(Math.random() * pool.length)] : Math.floor(Math.random() * len);
  recent.push(q);
  try { localStorage.setItem(key, JSON.stringify(recent.slice(-Math.floor(len * 0.6)))); } catch {}
  return q;
}

// ── The duels ──
const DUELS = {
  blind: {
    icon: '⏱️', name: 'Blind Timer', len: o => '~' + (o + 6) + 's',
    opt: { label: 'Target', values: [5, 10, 15, 20], def: 10, fmt: v => v + 's' },
    blurb: o => 'Stop the clock at ' + o + '.00 s',
    rules: o => 'After 3‑2‑1 the clock starts, then hides after 3 seconds. Tap when you think ' + o + ' seconds have passed. Closest wins.',
    better: 'low',
    show: (e, o) => ({ main: e.dq ? 'Too late' : secs(e.detail), note: e.dq ? 'No tap' : ((e.detail >= o * 1000 ? '+' : '−') + secs(Math.abs(e.detail - o * 1000))) }),
    mine: (e, o) => e.dq ? 'You didn’t stop in time' : 'You stopped at ' + secs(e.detail) + ' (' + (e.detail >= o * 1000 ? '+' : '−') + secs(Math.abs(e.detail - o * 1000)) + ')',
    play: playBlind,
  },
  quickdraw: {
    icon: '⚡', name: 'Quick Draw', len: () => '~15s',
    blurb: () => 'Tap the instant it turns green',
    rules: () => 'Wait for green, then tap as fast as you can. 3 rounds, your average counts. Tapping too soon adds a 1 second penalty.',
    better: 'low',
    show: e => ({ main: Math.round(e.score) + ' ms', note: e.fouls ? e.fouls + ' too soon' : 'average' }),
    mine: e => 'Your average: ' + Math.round(e.score) + ' ms' + (e.fouls ? ' (' + e.fouls + ' too soon)' : ''),
    play: playQuickDraw,
  },
  bullseye: {
    icon: '🎯', name: 'Bullseye', len: () => '~12s',
    blurb: () => 'Stop the slider dead center',
    rules: () => 'A marker slides back and forth. Tap to stop it in the middle. 3 shots, best average accuracy wins.',
    better: 'high',
    show: e => ({ main: e.score.toFixed(1) + '%', note: 'accuracy' }),
    mine: e => 'Your accuracy: ' + e.score.toFixed(1) + '%',
    play: playBullseye,
  },
  unique: {
    icon: '🔢', name: 'Lowest Unique', len: () => 'No timer', inline: true,
    blurb: () => 'Lowest lone number wins',
    rules: () => 'Pick a number from 1 to 10 in secret. The lowest number nobody else picked wins.',
    better: 'unique',
    show: (e, o, row) => ({ main: '#' + e.score, note: row && row.shared ? 'Shared' : 'Unique' }),
    mine: e => 'You picked ' + e.score,
  },
  frenzy: {
    icon: '👆', name: 'Tap Frenzy', len: o => '~' + (o + 4) + 's',
    opt: { label: 'Seconds', values: [5, 10], def: 5, fmt: v => v + 's' },
    blurb: o => 'Most taps in ' + o + ' seconds',
    rules: o => 'After 3‑2‑1, tap as fast as you can for ' + o + ' seconds. Most taps wins.',
    better: 'high',
    show: e => ({ main: String(e.score), note: 'taps' }),
    mine: e => 'You tapped ' + e.score + ' times',
    play: playFrenzy,
  },
  // Everyone answers out loud; the host taps the winner. Nothing to play on the phone.
  question: {
    icon: '💬', name: 'Random Question', len: () => 'No timer', hostPick: true,
    questions: RANDOM_QUESTIONS,
    blurb: () => 'Host picks the best answer',
    rules: () => 'A random question pops up on every phone. Everyone answers out loud, then the host taps the winner.',
    better: 'host',
  },
  // Everyone votes in secret for one player; most votes wins, a tie is settled by the die.
  vote: {
    icon: '🗳️', name: 'Popular Vote', len: () => 'No timer', inline: true,
    questions: VOTE_QUESTIONS,
    blurb: () => 'Most votes goes first',
    rules: () => 'A random question pops up. Everyone votes in secret for the player who fits it best. Most votes goes first; a tie is settled by a roll of the die.',
    better: 'votes',
    mine: (e, _o, d) => 'You voted for ' + (((d && d.roster) || {})[e.vote] || {}).name,
  },
};
const ORDER = ['blind', 'quickdraw', 'bullseye', 'unique', 'frenzy', 'question', 'vote'];
const questionOf = d => { const def = DUELS[d && d.type]; return def && def.questions ? (def.questions[d.q] || def.questions[0]) : ''; };
function optFor(type) {
  const def = DUELS[type];
  if (!def || !def.opt) return 0;
  let v = def.opt.def;
  try { const s = parseInt(localStorage.getItem('sk_duel_opt_' + type), 10); if (def.opt.values.includes(s)) v = s; } catch {}
  return v;
}

// ── Screen state ──
const S = {
  open: false,
  view: 'pick',   // 'pick' (host chooses) | 'duel' (open or finished)
  sheet: null,    // duel type being set up (host)
  sheetOpt: 0,
  d: null,        // latest duel data from Firebase
  playing: null,  // { pid, name, stop() } while a game runs on this phone
  local: {},      // pid → result written from this phone (shown before Firebase echoes it)
  pick: null,     // Lowest Unique: selected number
  finalized: '',  // duel id the host already finalized
  revealed: '',   // duel id whose results reveal already played
  shown: '',      // the screen that is drawn (screenKey)
  listTop: 0,     // how far the list of duels was scrolled
  making: false,  // a duel is on its way to Firebase
};
const root = () => document.getElementById('duel-screen');
const move = mover(root);

function showScreen() {
  const el = root();
  if (!el) return;
  if (!el.dataset.wired) { el.dataset.wired = '1'; el.addEventListener('click', onClick); }
  S.open = true;
  el.classList.add('show');
  el.setAttribute('aria-hidden', 'false');
}
function hideScreen() {
  stopPlaying();
  move.stop();
  S.open = false; S.sheet = null; S.pick = null; S.shown = '';
  const el = root();
  if (el) { el.classList.remove('show'); el.setAttribute('aria-hidden', 'true'); el.innerHTML = ''; }
}
// v636: this phone's player was removed from the room (main.js)
export function leaveDuel() {
  if (duelListenUnsub) { duelListenUnsub(); duelListenUnsub = null; }
  S.d = null;
  hideScreen();
}
function stopPlaying() {
  if (S.playing) { try { S.playing.stop(); } catch {} S.playing = null; }
}

// ── Firebase ──
const duelPath = () => `rooms/${roomCode}/duel`;
function listenDuel() {
  if (!db || !roomCode) return;
  if (duelListenUnsub) duelListenUnsub();
  duelListenUnsub = onValue(ref(db, duelPath()), snap => {
    const d = snap.exists() ? snap.val() : null;
    if (!d || d.v !== 2) {
      // Duel removed (Continue / cancel / host picked another one)
      S.d = null;
      stopPlaying();
      if (duelListenUnsub) { duelListenUnsub(); duelListenUnsub = null; }
      if (!(isHost && S.open && S.view === 'pick')) hideScreen();
      return;
    }
    const newDuel = !S.d || S.d.id !== d.id;
    if (newDuel) { stopPlaying(); S.local = {}; S.pick = null; }
    S.d = d;
    S.view = 'duel'; S.sheet = null;
    if (d.status === 'finished') {
      stopPlaying();
      duelWinnerId = d.winnerId || null;
      renderLobbyList(localPlayers);
      updateStartButton();
    } else if (isHost) {
      maybeFinalize();
    }
    if (!S.open) showScreen();
    if (S.playing) return; // never redraw over a running game
    render();
  });
}

function rosterIds(d) {
  const ids = Object.keys((d && d.roster) || {});
  const here = new Set((localPlayers || []).map(p => p.id));
  // Players who left the room no longer hold everyone up
  const still = ids.filter(id => here.has(id));
  return still.length ? still : ids;
}
const entryOf = (d, pid) => (d.entries && d.entries[pid]) || S.local[pid] || null;
const isDone = (d, pid) => { const e = entryOf(d, pid); return !!(e && e.state === 'done'); };

async function writeEntry(pid, entry) {
  if (!db || !roomCode || !S.d || S.d.status !== 'open') return;
  try { await update(ref(db), { [`${duelPath()}/entries/${pid}`]: entry }); } catch {}
}

// Rank results. Works the same on every phone, so everyone sees the same table.
function rank(d) {
  const def = DUELS[d.type];
  const roster = d.roster || {};
  if (def.better === 'host') {
    // Random Question: the host's pick is the result
    const list = Object.keys(roster).map(id => ({ id, p: roster[id], e: null }));
    list.sort((a, b) => (b.id === d.winnerId) - (a.id === d.winnerId));
    return { list, winnerId: d.winnerId || null, tie: false, none: !d.winnerId };
  }
  if (def.better === 'votes') return rankVotes(d);
  const rows = Object.keys(roster).map(id => ({ id, p: roster[id], e: entryOf(d, id) }));
  const scored = rows.filter(r => r.e && r.e.state === 'done' && !r.e.dq && typeof r.e.score === 'number');
  const out = rows.filter(r => !scored.includes(r));
  let winnerId = null, tie = false, none = false;
  if (def.better === 'unique') {
    const count = {};
    scored.forEach(r => { count[r.e.score] = (count[r.e.score] || 0) + 1; });
    scored.forEach(r => { r.shared = count[r.e.score] > 1; });
    scored.sort((a, b) => (a.shared - b.shared) || (a.e.score - b.e.score));
    const first = scored.find(r => !r.shared);
    if (first) winnerId = first.id; else none = true;
  } else {
    scored.sort((a, b) => def.better === 'low' ? a.e.score - b.e.score : b.e.score - a.e.score);
    if (!scored.length) none = true;
    else if (scored.length > 1 && scored[0].e.score === scored[1].e.score) tie = true;
    else winnerId = scored[0].id;
  }
  // Rank numbers (equal scores share a rank)
  let last = null, n = 0;
  scored.forEach((r, i) => { if (!last || r.e.score !== last.e.score || r.shared !== last.shared) n = i + 1; r.rank = n; last = r; });
  return { list: scored.concat(out), winnerId, tie, none };
}

// Popular Vote: count the secret votes. Every player is a candidate, voted or not.
// A tie is settled by the shared seed, so every phone shows the same winner.
function rankVotes(d) {
  const roster = d.roster || {};
  const ids = Object.keys(roster);
  const votes = {};
  ids.forEach(id => { votes[id] = 0; });
  let cast = 0;
  ids.forEach(id => {
    const e = entryOf(d, id);
    if (e && e.state === 'done' && e.vote && votes[e.vote] != null) { votes[e.vote]++; cast++; }
  });
  const list = ids.map(id => ({ id, p: roster[id], e: entryOf(d, id), votes: votes[id] }));
  list.sort((a, b) => b.votes - a.votes || String(a.p.name || '').localeCompare(String(b.p.name || '')));
  let n = 0, last = null;
  list.forEach((r, i) => { if (last === null || r.votes !== last) n = i + 1; r.rank = r.votes ? n : null; last = r.votes; });
  if (!cast) return { list, winnerId: null, tie: false, none: true, cast };
  const top = list.filter(r => r.votes === list[0].votes).map(r => r.id).sort();
  const winnerId = top.length === 1 ? top[0] : top[Math.floor(rng((d.seed || 1) + 99)() * top.length)];
  return { list, winnerId, tie: false, none: false, cast, tiedIds: top.length > 1 ? top : null };
}

// Random Question: the host taps the winner
function crownWinner(pid) {
  const d = S.d;
  if (!isHost || !d || d.status !== 'open' || !(d.roster || {})[pid]) return;
  S.finalized = d.id;
  duelWinnerId = pid;
  haptic([20, 40, 20]);
  update(ref(db), {
    [`${duelPath()}/status`]: 'finished',
    [`${duelPath()}/winnerId`]: pid,
    [`${duelPath()}/winnerName`]: d.roster[pid].name || 'Player',
    [`rooms/${roomCode}/lastActivity`]: Date.now(),
  }).catch(() => showErrorToast('Couldn’t save the winner. Check your connection.'));
}

function maybeFinalize(force) {
  const d = S.d;
  if (!isHost || !d || d.status !== 'open' || S.finalized === d.id) return;
  if ((DUELS[d.type] || {}).hostPick) return; // only crownWinner() finishes a Random Question
  const ids = rosterIds(d);
  if (!force && !ids.every(id => isDone(d, id))) return;
  S.finalized = d.id;
  const r = rank(d);
  const w = r.winnerId ? (d.roster[r.winnerId] || {}).name || 'Player' : null;
  duelWinnerId = r.winnerId || null;
  update(ref(db), {
    [`${duelPath()}/status`]: 'finished',
    [`${duelPath()}/winnerId`]: r.winnerId || null,
    [`${duelPath()}/winnerName`]: w,
    [`rooms/${roomCode}/lastActivity`]: Date.now(),
  }).catch(() => {});
}

async function createDuel(type, opt) {
  if (!db || !roomCode || S.making) return;
  if ((localPlayers || []).length < 2) { showErrorToast('There needs to be 2 or more players in order to duel.'); return; }
  const roster = {};
  localPlayers.forEach(p => { roster[p.id] = { name: p.name || 'Player', avatar: p.avatar || '👤', color: p.color || null, standin: !!p.standin }; });
  const now = Date.now();
  duelWinnerId = null;
  set_tapFirstId(null);
  set_roomTapFirstId(null);
  S.local = {}; S.pick = null;
  const data = { v: 2, id: String(now), type, opt: opt || 0, seed: Math.floor(Math.random() * 2147483646) + 1, status: 'open', roster, createdAt: now };
  const qs = DUELS[type] && DUELS[type].questions;
  if (qs) data.q = pickQuestion(type, qs.length);
  S.making = true;
  try {
    await update(ref(db), {
      [`rooms/${roomCode}/tapFirstId`]: null,
      [duelPath()]: data,
      [`rooms/${roomCode}/lastActivity`]: now,
    });
  } catch { showErrorToast('Couldn’t start the duel. Check your connection.'); return; } finally { S.making = false; }
  try { localStorage.setItem('sk_duel_last', type); } catch {}
  renderLobbyList(localPlayers);
  updateStartButton();
  listenDuel();
}

// ── Opening / closing (called from the lobby) ──
window.openDuelSetup = function() {
  if (!isHost) return;
  if ((localPlayers || []).length < 2) { showErrorToast('There needs to be 2 or more players in order to duel.'); return; }
  S.view = 'pick'; S.sheet = null; S.listTop = 0;
  showScreen();
  render();
};
window.cancelDuelSetup = function() {
  hideScreen();
  set_firstPlayerOption(null);
  duelWinnerId = null;
  ['spot1', 'random', 'duel'].forEach(o => { const b = document.getElementById('first-opt-' + o); if (b) b.classList.remove('selected'); });
  updateStartButton();
  renderLobbyList(localPlayers);
};
window.duelContinue = async function() {
  if (isHost && S.d && S.d.status === 'open') maybeFinalize(true);
  if (duelListenUnsub) { duelListenUnsub(); duelListenUnsub = null; }
  hideScreen();
  S.d = null;
  if (db && roomCode) remove(ref(db, duelPath())).catch(() => {});
  renderLobbyList(localPlayers);
  updateStartButton();
};
// Old names some markup may still call
window.closeDuelModeSelect = window.cancelDuelSetup;
window.closeDuelSetup = () => {};
window.closeDuelScore = () => {};

// main.js calls this when it sees a duel in the room (non-host, or host after a reload)
export function handleDuelState(d) {
  if (!d || d.v !== 2) return;
  if (!duelListenUnsub) listenDuel();
}

// ── Taps ──
function onClick(e) {
  const t = e.target.closest('[data-act]');
  if (!t || !root().contains(t)) return;
  const act = t.dataset.act;
  const d = S.d;
  if (act === 'close') { window.cancelDuelSetup(); return; }
  if (act === 'hide') { hideScreen(); return; } // non-host: reopens on the next duel update
  if (act === 'pick') { S.sheet = t.dataset.t; S.sheetOpt = optFor(S.sheet); haptic(8); render(); return; }
  if (act === 'sheet-close') { S.sheet = null; render(); return; }
  if (act === 'opt') {
    S.sheetOpt = parseInt(t.dataset.v, 10);
    try { localStorage.setItem('sk_duel_opt_' + S.sheet, String(S.sheetOpt)); } catch {}
    haptic(5); render(); return;
  }
  if (act === 'create') { const type = S.sheet; haptic(15); createDuel(type, DUELS[type].opt ? S.sheetOpt : 0); return; }
  if (act === 'change') {
    // Host backs out of the current duel: Back goes to how it was set up, New duel (results) to the list
    S.view = 'pick'; S.sheet = null; stopPlaying();
    if (d && d.status === 'open' && DUELS[d.type]) { S.sheet = d.type; S.sheetOpt = d.opt || optFor(d.type); }
    if (db && roomCode) remove(ref(db, duelPath())).catch(() => {});
    render(); return;
  }
  if (!d) return;
  if (act === 'go') { startPlaying(myId, myName); return; }
  if (act === 'playas') { const r = (d.roster || {})[t.dataset.pid]; if (r) startPlaying(t.dataset.pid, r.name); return; }
  if (act === 'num') { S.pick = parseInt(t.dataset.v, 10); haptic(8); render(); return; }
  if (act === 'crown') { crownWinner(t.dataset.pid); return; }
  if (act === 'vpick') { S.pick = t.dataset.pid; haptic(8); render(); return; }
  if (act === 'vlock') {
    if (!S.pick || !(d.roster || {})[S.pick]) return;
    const pid = t.dataset.pid || myId;
    const entry = { state: 'done', vote: S.pick, name: ((d.roster || {})[pid] || {}).name || myName };
    S.local[pid] = entry; S.pick = null; S.unique = null; haptic(20);
    writeEntry(pid, entry);
    if (isHost) maybeFinalize();
    render(); return;
  }
  if (act === 'lock') {
    if (!S.pick) return;
    const pid = t.dataset.pid || myId;
    const entry = { state: 'done', score: S.pick, name: ((d.roster || {})[pid] || {}).name || myName };
    S.local[pid] = entry; S.pick = null; haptic(20);
    writeEntry(pid, entry);
    if (isHost) maybeFinalize();
    render(); return;
  }
  if (act === 'endnow') { maybeFinalize(true); return; }
  if (act === 'rematch') { createDuel(d.type, d.opt); return; }
  if (act === 'continue') { window.duelContinue(); return; }
}

function startPlaying(pid, name) {
  const d = S.d;
  if (!d || d.status !== 'open' || S.playing) return;
  const def = DUELS[d.type];
  if (def.inline) { S.unique = pid; S.pick = null; render(); return; }
  writeEntry(pid, { state: 'playing', name: name || 'Player' });
  haptic(15);
  move.stop(); // nothing else moves during a game
  S.playing = { pid, name, stop: () => {} };
  render(); // draws the stage
  const stage = document.getElementById('dl-stage');
  const r = rng((d.seed || 1) + 7);
  const finish = result => {
    if (!S.playing || S.playing.pid !== pid) return;
    S.playing = null;
    const entry = Object.assign({ state: 'done', name: name || 'Player' }, result);
    S.local[pid] = entry;
    haptic(30);
    writeEntry(pid, entry);
    if (isHost) maybeFinalize();
    setTimeout(render, 900); // let the final number sit for a moment
  };
  S.playing.stop = def.play(stage, d.opt, r, finish) || (() => {});
}

// ── Mini-game helpers ──
function countdown(stage, then) {
  let n = 3, timer = null;
  const big = document.createElement('div');
  big.className = 'dl-big dl-count';
  stage.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'dl-meter';
  wrap.appendChild(big);
  const sub = document.createElement('div');
  sub.className = 'dl-sub'; sub.textContent = 'Get ready…';
  wrap.appendChild(sub);
  stage.appendChild(wrap);
  const step = () => {
    if (n === 0) { then(); return; }
    big.textContent = n; big.classList.remove('dl-tick'); void big.offsetWidth; big.classList.add('dl-tick');
    haptic(10); n--;
    timer = setTimeout(step, 750);
  };
  step();
  return () => clearTimeout(timer);
}
function el(html) { const t = document.createElement('div'); t.innerHTML = html.trim(); return t.firstChild; }

// Blind Timer: clock hides after 3 s; tap when you think the target has passed.
function playBlind(stage, target, _r, done) {
  let raf = 0, t0 = 0, dqTimer = 0, over = false;
  const stopCd = countdown(stage, () => {
    stage.innerHTML = '';
    const meter = el('<div class="dl-meter"><div class="dl-big">0.00</div><div class="dl-sub">Target ' + target + '.00 s</div></div>');
    const pad = el('<div class="dl-pad accent" role="button" aria-label="Stop the clock">Tap to stop</div>');
    stage.append(meter, pad);
    const big = meter.firstChild;
    t0 = performance.now();
    const tick = () => {
      const ms = performance.now() - t0;
      if (ms < 3000) big.textContent = (ms / 1000).toFixed(2);
      else if (!big.classList.contains('dl-hidden')) { big.textContent = '?.??'; big.classList.add('dl-hidden'); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    pad.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (over) return;
      over = true;
      const ms = Math.round(tapTime(e) - t0);
      cancelAnimationFrame(raf); clearTimeout(dqTimer);
      big.classList.remove('dl-hidden');
      big.textContent = (ms / 1000).toFixed(2);
      pad.classList.remove('accent'); pad.textContent = 'Locked in';
      done({ score: Math.abs(ms - target * 1000), detail: ms });
    });
    dqTimer = setTimeout(() => {
      if (over) return;
      over = true; cancelAnimationFrame(raf);
      big.classList.remove('dl-hidden'); big.textContent = 'Too late';
      done({ dq: true });
    }, (target + 6) * 1000);
  });
  return () => { over = true; stopCd(); cancelAnimationFrame(raf); clearTimeout(dqTimer); };
}

// Quick Draw: 3 rounds; the waits come from the shared seed.
function playQuickDraw(stage, _o, r, done) {
  const ROUNDS = 3, PENALTY = 1000;
  const waits = Array.from({ length: ROUNDS }, () => 1500 + Math.round(r() * 2500));
  const times = []; let fouls = 0, round = 0, state = 'wait', t0 = 0, timer = 0, over = false;
  stage.innerHTML = '';
  const meter = el('<div class="dl-meter"><div class="dl-sub dl-round"></div><div class="dl-big dl-mid">—</div></div>');
  const pad = el('<div class="dl-pad dl-pad-tall" role="button" aria-label="Tap when green"></div>');
  stage.append(meter, pad);
  const label = meter.querySelector('.dl-round'), big = meter.querySelector('.dl-big');
  const next = () => {
    if (round >= ROUNDS) {
      over = true;
      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      big.textContent = Math.round(avg) + ' ms'; pad.className = 'dl-pad dl-pad-tall'; pad.textContent = 'Average';
      done({ score: Math.round(avg), detail: times, fouls });
      return;
    }
    label.textContent = 'Round ' + (round + 1) + ' of ' + ROUNDS;
    state = 'wait'; pad.className = 'dl-pad dl-pad-tall wait'; pad.textContent = 'Wait for green…';
    timer = setTimeout(() => { state = 'go'; pad.className = 'dl-pad dl-pad-tall go'; pad.textContent = 'TAP!'; t0 = performance.now(); haptic(10); }, waits[round]);
  };
  pad.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (over || state === 'rest') return;
    if (state === 'wait') {
      clearTimeout(timer); fouls++; times.push(PENALTY);
      big.textContent = 'Too soon!'; pad.className = 'dl-pad dl-pad-tall'; pad.textContent = '+1.000 s';
      haptic([30, 40, 30]);
    } else {
      const ms = Math.max(0, Math.round(tapTime(e) - t0));
      times.push(ms); big.textContent = ms + ' ms'; pad.className = 'dl-pad dl-pad-tall'; pad.textContent = 'Nice';
    }
    state = 'rest'; round++;
    timer = setTimeout(next, 1100);
  });
  timer = setTimeout(next, 400);
  return () => { over = true; clearTimeout(timer); };
}

// Bullseye: 3 shots; sweep speeds come from the shared seed. Position is worked
// out from the tap's timestamp, so frame rate never changes the result.
function playBullseye(stage, _o, r, done) {
  const SHOTS = 3;
  const periods = Array.from({ length: SHOTS }, () => 650 + Math.round(r() * 450));
  const shots = []; let shot = 0, t0 = 0, raf = 0, timer = 0, moving = false, over = false;
  stage.innerHTML = '';
  const meter = el('<div class="dl-meter"><div class="dl-sub dl-round"></div><div class="dl-big dl-mid">—</div></div>');
  const track = el('<div class="dl-track"><div class="dl-mark"></div></div>');
  const dots = el('<div class="dl-shots">' + periods.map(() => '<span class="dl-shot">—</span>').join('') + '</div>');
  const pad = el('<div class="dl-pad accent" role="button" aria-label="Stop the marker">Stop</div>');
  stage.append(meter, track, dots, pad);
  const label = meter.querySelector('.dl-round'), big = meter.querySelector('.dl-big'), mark = track.firstChild;
  const posAt = t => { const ph = ((t - t0) / periods[shot]) % 2; return (ph < 1 ? ph : 2 - ph) * 100; };
  const loop = () => { mark.style.left = posAt(performance.now()) + '%'; raf = requestAnimationFrame(loop); };
  const begin = () => {
    if (shot >= SHOTS) {
      over = true;
      const avg = shots.reduce((a, b) => a + b, 0) / shots.length;
      big.textContent = avg.toFixed(1) + '%'; label.textContent = 'Average accuracy';
      pad.classList.remove('accent'); pad.textContent = 'Locked in';
      done({ score: Math.round(avg * 10) / 10, detail: shots });
      return;
    }
    label.textContent = 'Shot ' + (shot + 1) + ' of ' + SHOTS;
    big.textContent = '—'; pad.classList.add('accent'); pad.textContent = 'Stop';
    t0 = performance.now(); moving = true; raf = requestAnimationFrame(loop);
  };
  pad.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (over || !moving) return;
    moving = false; cancelAnimationFrame(raf);
    const pos = posAt(tapTime(e));
    mark.style.left = pos + '%';
    const acc = Math.max(0, 100 - Math.abs(pos - 50) * 2);
    shots.push(Math.round(acc * 10) / 10);
    big.textContent = acc.toFixed(1) + '%';
    dots.children[shot].textContent = acc.toFixed(0) + '%';
    dots.children[shot].classList.add('on');
    pad.classList.remove('accent'); pad.textContent = acc >= 97 ? 'Bullseye!' : 'Nice';
    haptic(acc >= 97 ? [20, 30, 20] : 15);
    shot++;
    timer = setTimeout(begin, 1000);
  });
  timer = setTimeout(begin, 500);
  return () => { over = true; cancelAnimationFrame(raf); clearTimeout(timer); };
}

// Tap Frenzy: most taps in N seconds, timed on this phone.
function playFrenzy(stage, seconds, _r, done) {
  let raf = 0, t0 = 0, taps = 0, live = false, over = false;
  const stopCd = countdown(stage, () => {
    stage.innerHTML = '';
    const meter = el('<div class="dl-meter"><div class="dl-big">0</div><div class="dl-sub">taps</div></div>');
    const bar = el('<div class="dl-bar"><i></i></div>');
    const pad = el('<div class="dl-pad dl-pad-tall accent" role="button" aria-label="Tap">TAP!</div>');
    stage.append(meter, bar, pad);
    const big = meter.firstChild, fill = bar.firstChild;
    t0 = performance.now(); live = true;
    const end = t0 + seconds * 1000;
    const tick = () => {
      const now = performance.now();
      fill.style.width = Math.max(0, (end - now) / (seconds * 1000) * 100) + '%';
      if (now >= end) {
        live = false; over = true;
        pad.classList.remove('accent'); pad.textContent = 'Time!';
        done({ score: taps });
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    pad.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (!live || tapTime(e) > end) return;
      taps++; big.textContent = taps; haptic(4);
    });
  });
  return () => { over = true; live = false; stopCd(); cancelAnimationFrame(raf); };
}

// ── Drawing ──
function avatar(p, size) {
  const ring = (p && p.color) || 'var(--accent, #7c5cbf)';
  return '<span class="fr-avatar" style="--ring:' + esc(ring) + ';--sz:' + size + 'px">' + avatarHTML((p && p.avatar) || '👤', Math.round(size * 0.62)) + '</span>';
}
// type: the duel, whose icon and name sit here once it has started (they travel here from the setup page)
function header(title, sub, back, type) {
  return '<header class="fr-head">'
    + (back ? '<button class="fr-icon" data-act="' + back + '" aria-label="Back">' + ICON.back + '</button>' : type ? '' : '<span class="dl-head-ic">⚔️</span>')
    + (type ? '<span class="dl-ic dl-ic-head dl-fly-ic">' + DUELS[type].icon + '</span>' : '')
    + '<div class="fr-title' + (type ? ' dl-title' : '') + '"><h1' + (type ? ' class="dl-fly-name"' : '') + '>' + esc(title) + '</h1><span>' + esc(sub) + '</span></div></header>';
}

// ── The duel you tap travels: list ↔ setup ↔ its header (v618, cover-flight.js) ──
const screenKey = () => (S.view === 'pick' || !S.d ? (S.sheet ? 'setup:' + S.sheet : 'pick') : (S.d.status === 'finished' ? 'results:' : 'duel:' + S.d.type + ':') + S.d.id);
const rowOf = type => '.fr-row-tap[data-t="' + type + '"] ';
const HERE = { ic: '.dl-fly-ic', name: '.dl-fly-name' };
const spotsOn = key => { const [view, type] = key.split(':'); return view === 'pick' ? null : view === 'setup' || view === 'duel' ? { view, type } : undefined; };
function travel(elRoot, key) {
  const was = spotsOn(S.shown), next = spotsOn(key);
  if (was === undefined || next === undefined || !(was || next) || (was && next && (was.type !== next.type || was.view === next.view))) return false;
  const type = (next || was).type, at = (s, part) => (s ? HERE[part] : rowOf(type) + (part === 'ic' ? '.dl-ic' : 'strong'));
  const on = elRoot.firstElementChild;
  if (!on) return false;
  const inward = !was || (next && next.view === 'duel');
  return move.go(['ic', 'name'].map(part => ({ key: part, from: on.querySelector(at(was, part)), to: at(next, part) })), inward ? 'trip-in' : 'trip-back', () => { S.shown = key; draw(elRoot); });
}
function render() {
  const elRoot = root();
  if (!elRoot || !S.open) return;
  const key = screenKey(), same = key === S.shown && !!elRoot.firstElementChild;
  if (S.shown === 'pick') { const sc = elRoot.querySelector('.fr-scroll'); if (sc) S.listTop = sc.scrollTop; }
  if (!same) {
    if (travel(elRoot, key)) return;
    move.stop();
  }
  S.shown = key;
  elRoot.classList.toggle('dl-still', same);
  draw(elRoot);
  if (same) move.again();
}
function draw(elRoot) {
  let h = '<div class="fr-screen">';
  if (S.view === 'pick' || !S.d) h += renderPick();
  else if (S.d.status === 'finished') h += renderResults(S.d);
  else h += renderOpen(S.d);
  h += '</div>';
  elRoot.innerHTML = h;
  if (S.shown === 'pick' && S.listTop) elRoot.querySelector('.fr-scroll').scrollTop = S.listTop;
}

function renderPick() {
  if (S.sheet) return renderSetup(S.sheet, S.sheetOpt);
  let h = header('Duel', 'Winner goes first', 'close');
  h += '<div class="fr-scroll">';
  h += '<div class="fr-banner"><strong>Everyone plays on their own phone</strong><span>Each player taps Start when ready. Results show once everyone is done.</span></div>';
  h += '<section class="fr-section"><h2>Pick a duel</h2><div class="fr-card">';
  ORDER.forEach(type => {
    const def = DUELS[type], o = optFor(type);
    h += '<div class="fr-row fr-row-tap" role="button" tabindex="0" data-act="pick" data-t="' + type + '">'
      + '<span class="dl-ic">' + def.icon + '</span>'
      + '<span class="fr-row-text"><strong>' + esc(def.name) + '</strong><span>' + esc(def.blurb(o)) + '</span></span>'
      + '<span class="dl-len">' + esc(def.len(o)) + '</span><span class="fr-chev">' + ICON.chevron + '</span></div>';
  });
  h += '</div></section></div>';
  return h;
}

// One duel, before it starts: what it is, its option, Start
function renderSetup(type, o) {
  const def = DUELS[type];
  let h = '<header class="fr-head"><button class="fr-icon" data-act="sheet-close" aria-label="Back to all duels">' + ICON.back + '</button></header>'
    + '<div class="fr-scroll dl-setup"><span class="dl-ic dl-ic-hero dl-fly-ic">' + def.icon + '</span><h1 class="dl-fly-name">' + esc(def.name) + '</h1><p>' + esc(def.rules(o)) + '</p>';
  if (def.opt) {
    h += '<div class="dl-opt"><span>' + esc(def.opt.label) + '</span><div class="dl-chips">'
      + def.opt.values.map(v => '<button class="dl-chip' + (v === o ? ' on' : '') + '" data-act="opt" data-v="' + v + '" aria-pressed="' + (v === o) + '">' + esc(def.opt.fmt(v)) + '</button>').join('')
      + '</div></div>';
  }
  return h + '</div><div class="dl-foot"><button class="fr-primary dl-wide" data-act="create">⚔️ Start duel</button></div>';
}

function statusPill(d, pid) {
  const e = entryOf(d, pid);
  if (e && e.state === 'done') return '<span class="dl-st done">' + ICON.check + 'Done</span>';
  if (e && e.state === 'playing') return '<span class="dl-st play">Playing</span>';
  return '<span class="dl-st">Waiting</span>';
}

function renderOpen(d) {
  const def = DUELS[d.type] || DUELS.blind;
  const ids = rosterIds(d);
  const roster = d.roster || {};
  const doneCount = ids.filter(id => isDone(d, id)).length;
  const playing = S.playing;
  const forName = playing && playing.pid !== myId ? playing.name : '';
  let h = header(def.name, forName ? 'Playing for ' + forName + ' · hand them the phone' : def.blurb(d.opt), isHost && !playing ? 'change' : null, d.type in DUELS ? d.type : 'blind');
  h += '<div class="fr-scroll">';

  if (playing) {
    h += '<div class="dl-stage" id="dl-stage"></div></div>';
    return h;
  }

  if (def.hostPick) return h + renderHostPick(d, ids) + '</div>';
  if (def.better === 'votes') return h + renderVoteOpen(d, ids, doneCount) + '</div>';

  const inMine = !!roster[myId];
  const myEntry = inMine ? entryOf(d, myId) : null;
  const uniquePid = def.inline ? (S.unique && roster[S.unique] && !isDone(d, S.unique) ? S.unique : (inMine && !isDone(d, myId) ? myId : null)) : null;

  if (def.inline && uniquePid) {
    const who = uniquePid === myId ? 'Pick your number' : 'Pick for ' + (roster[uniquePid] || {}).name;
    h += '<div class="fr-card fr-pad dl-ready"><h2>' + esc(who) + '</h2><p>' + esc(def.rules(d.opt)) + '</p>'
      + '<div class="dl-nums">' + Array.from({ length: 10 }, (_, i) => i + 1).map(n => '<button class="dl-num' + (S.pick === n ? ' on' : '') + '" data-act="num" data-v="' + n + '">' + n + '</button>').join('') + '</div>'
      + '<button class="fr-primary dl-wide" data-act="lock" data-pid="' + esc(uniquePid) + '"' + (S.pick ? '' : ' disabled') + '>Lock in</button></div>';
  } else if (inMine && !(myEntry && myEntry.state === 'done')) {
    h += '<div class="fr-card fr-pad dl-ready"><p>' + esc(def.rules(d.opt)) + '</p>'
      + '<button class="fr-primary dl-wide" data-act="go">' + ICON.play + ' Start when ready</button></div>';
  } else if (myEntry && myEntry.state === 'done') {
    h += '<div class="fr-banner dl-locked"><strong>' + ICON.check + ' Locked in</strong><span>' + esc(def.mine(myEntry, d.opt, d)) + ' · results show when everyone is done.</span></div>';
  }

  h += '<section class="fr-section"><h2>Players <b>' + doneCount + '/' + ids.length + '</b></h2><div class="fr-card">';
  ids.forEach(pid => {
    const p = roster[pid] || {};
    const mine = pid === myId;
    const canPlayFor = isHost && p.standin && !isDone(d, pid);
    h += '<div class="fr-row dl-row">' + avatar(p, 44)
      + '<span class="fr-row-text"><strong>' + esc(p.name || 'Player') + '' + '</strong>'
      + (p.standin ? '<span>Plays on the host’s phone</span>' : '') + '</span>'
      + (canPlayFor ? '<button class="fr-pill fr-pill-accent" data-act="playas" data-pid="' + esc(pid) + '">' + ICON.play + 'Play</button>' : statusPill(d, pid))
      + '</div>';
  });
  h += '</div></section>';
  if (isHost && doneCount > 0 && doneCount < ids.length) {
    h += '<button class="fr-link dl-endnow" data-act="endnow">Finish now · unfinished players sit out</button>';
  }
  h += '</div>';
  return h;
}

function questionCard(d) {
  const def = DUELS[d.type];
  return '<div class="dl-q"><span class="dl-q-label">' + def.icon + ' ' + esc(def.name) + '</span><p>' + esc(questionOf(d)) + '</p></div>';
}

// Random Question, before the host picks: the question big, then the players.
function renderHostPick(d, ids) {
  const roster = d.roster || {};
  let h = questionCard(d);
  if (isHost) {
    h += '<section class="fr-section"><h2>Who wins? Tap them</h2><div class="fr-card">';
    ids.forEach(pid => {
      const p = roster[pid] || {};
      h += '<div class="fr-row fr-row-tap dl-row" role="button" tabindex="0" data-act="crown" data-pid="' + esc(pid) + '">' + avatar(p, 44)
        + '<span class="fr-row-text"><strong>' + esc(p.name || 'Player') + '</strong></span>'
        + '<span class="dl-st dl-crown-pill">👑 Goes first</span></div>';
    });
    h += '</div></section>'
      + '<button class="fr-secondary dl-wide" data-act="rematch">' + ICON.redo + 'Different question</button>';
  } else {
    h += '<div class="fr-banner"><strong>Say your answer out loud</strong><span>The host picks the winner, who goes first.</span></div>';
    h += '<section class="fr-section"><h2>Players</h2><div class="fr-card">';
    ids.forEach(pid => {
      const p = roster[pid] || {};
      h += '<div class="fr-row dl-row">' + avatar(p, 44) + '<span class="fr-row-text"><strong>' + esc(p.name || 'Player') + '</strong></span></div>';
    });
    h += '</div></section>';
  }
  return h;
}

// Popular Vote, while votes come in.
function renderVoteOpen(d, ids, doneCount) {
  const def = DUELS[d.type];
  const roster = d.roster || {};
  const inMine = !!roster[myId];
  const voter = S.unique && roster[S.unique] && !isDone(d, S.unique) ? S.unique : (inMine && !isDone(d, myId) ? myId : null);
  let h = questionCard(d);
  if (voter) {
    const who = voter === myId ? 'Cast your vote' : 'Vote for ' + (roster[voter] || {}).name;
    h += '<div class="fr-card fr-pad dl-ready"><h2>' + esc(who) + '</h2><p>Votes are secret. Only the totals are shown.</p><div class="dl-vote">';
    ids.forEach(pid => {
      const p = roster[pid] || {};
      h += '<button class="dl-vote-btn' + (S.pick === pid ? ' on' : '') + '" data-act="vpick" data-pid="' + esc(pid) + '" aria-pressed="' + (S.pick === pid) + '">'
        + avatar(p, 40) + '<span>' + esc(p.name || 'Player') + '</span></button>';
    });
    h += '</div><button class="fr-primary dl-wide" data-act="vlock" data-pid="' + esc(voter) + '"' + (S.pick ? '' : ' disabled') + '>Lock in vote</button></div>';
  } else if (inMine && isDone(d, myId)) {
    h += '<div class="fr-banner dl-locked"><strong>' + ICON.check + ' Vote locked in</strong><span>' + esc(def.mine(entryOf(d, myId), d.opt, d)) + ' · results show when everyone has voted.</span></div>';
  }
  h += '<section class="fr-section"><h2>Votes in <b>' + doneCount + '/' + ids.length + '</b></h2><div class="fr-card">';
  ids.forEach(pid => {
    const p = roster[pid] || {};
    const canVoteFor = isHost && p.standin && !isDone(d, pid) && pid !== voter;
    h += '<div class="fr-row dl-row">' + avatar(p, 44)
      + '<span class="fr-row-text"><strong>' + esc(p.name || 'Player') + '</strong>'
      + (p.standin ? '<span>Votes on the host’s phone</span>' : '') + '</span>'
      + (canVoteFor ? '<button class="fr-pill fr-pill-accent" data-act="playas" data-pid="' + esc(pid) + '">Vote</button>'
        : (isDone(d, pid) ? '<span class="dl-st done">' + ICON.check + 'Voted</span>' : '<span class="dl-st">Waiting</span>'))
      + '</div>';
  });
  h += '</div></section>';
  if (isHost && doneCount > 0 && doneCount < ids.length) {
    h += '<button class="fr-link dl-endnow" data-act="endnow">Count votes now · missing votes don’t count</button>';
  }
  return h;
}

function renderResults(d) {
  const def = DUELS[d.type] || DUELS.blind;
  const roster = d.roster || {};
  const r = rank(d);
  const winner = d.winnerId ? roster[d.winnerId] : null;
  const firstReveal = S.revealed !== d.id;
  if (firstReveal) { S.revealed = d.id; haptic([20, 60, 40]); }
  let h = header('Results', def.name + (def.opt ? ' · ' + def.opt.fmt(d.opt) : ''), isHost ? null : 'hide');
  h += '<div class="fr-scroll">';
  if (winner) {
    let why = 'Winner of ' + def.name;
    if (def.hostPick) why = 'Picked by the host';
    else if (def.better === 'votes') {
      const wv = (r.list.find(x => x.id === d.winnerId) || {}).votes || 0;
      why = r.tiedIds
        ? 'Tied at ' + wv + (wv === 1 ? ' vote' : ' votes') + ' · the die picked ' + winner.name
        : wv + ' of ' + r.cast + (r.cast === 1 ? ' vote' : ' votes');
    }
    h += '<div class="dl-win"><span class="dl-crown">👑</span>' + avatar(winner, 92) + '<h1>' + esc(winner.name) + ' goes first!</h1><span>' + esc(why) + '</span></div>';
  } else {
    const msg = r.tie ? 'It’s a tie!' : (def.better === 'unique' && r.list.some(x => x.e && x.e.state === 'done')) ? 'No unique number!' : 'No winner';
    h += '<div class="dl-win"><span class="dl-ic dl-ic-big">🤝</span><h1>' + msg + '</h1><span>' + (isHost ? 'Run it back to settle it.' : 'Waiting for the host to run it back.') + '</span></div>';
  }
  if (def.questions) h += questionCard(d);
  if (def.better === 'votes') {
    h += '<section class="fr-section"><h2>Votes</h2><div class="fr-card">';
    r.list.forEach((row, i) => {
      const p = roster[row.id] || {};
      const isW = row.id === d.winnerId;
      const medal = row.rank === 1 ? ' g' : row.rank === 2 ? ' s' : row.rank === 3 ? ' b' : '';
      const tied = r.tiedIds && r.tiedIds.includes(row.id);
      h += '<div class="fr-row dl-row' + (isW ? ' dl-row-win' : '') + (firstReveal ? ' dl-row-in' : '') + '"' + (firstReveal ? ' style="animation-delay:' + (0.15 + i * 0.12) + 's"' : '') + '>'
        + '<span class="dl-rank' + medal + '">' + (row.rank || '–') + '</span>' + avatar(p, 40)
        + '<span class="fr-row-text"><strong>' + esc(p.name || 'Player') + '</strong>' + (tied ? '<span>' + (isW ? 'Won the tie-break' : 'Tied') + '</span>' : '') + '</span>'
        + '<span class="dl-score' + (isW ? ' win' : '') + '">' + row.votes + (row.votes === 1 ? ' vote' : ' votes') + '</span></div>';
    });
    h += '</div></section>';
  }
  if (!def.questions) {
  h += '<section class="fr-section"><h2>Standings</h2><div class="fr-card">';
  r.list.forEach((row, i) => {
    const p = roster[row.id] || {};
    const e = row.e;
    const ok = e && e.state === 'done' && !e.dq && typeof e.score === 'number';
    const shown = ok ? def.show(e, d.opt, row) : (e && e.dq ? def.show(e, d.opt, row) : { main: '—', note: 'Didn’t finish' });
    const medal = ok ? (row.rank === 1 ? ' g' : row.rank === 2 ? ' s' : row.rank === 3 ? ' b' : '') : '';
    const isW = row.id === d.winnerId;
    h += '<div class="fr-row dl-row' + (isW ? ' dl-row-win' : '') + (firstReveal ? ' dl-row-in' : '') + '"' + (firstReveal ? ' style="animation-delay:' + (0.15 + i * 0.12) + 's"' : '') + '>'
      + '<span class="dl-rank' + medal + '">' + (ok ? row.rank : '–') + '</span>' + avatar(p, 40)
      + '<span class="fr-row-text"><strong>' + esc(p.name || 'Player') + '' + '</strong><span>' + esc(shown.note) + '</span></span>'
      + '<span class="dl-score' + (isW ? ' win' : '') + '">' + esc(shown.main) + '</span></div>';
  });
  h += '</div></section>';
  }
  h += '</div>';
  h += '<div class="dl-foot">';
  if (isHost) {
    if (winner) h += '<button class="fr-primary" data-act="continue">Continue ' + ICON.chevron + '</button>';
    h += '<div class="fr-two"><button class="' + (winner ? 'fr-secondary' : 'fr-primary') + '" data-act="rematch">' + ICON.redo + (def.questions ? 'New question' : 'Rematch') + '</button>'
      + '<button class="fr-secondary" data-act="change">' + ICON.grid + 'New duel</button></div>';
  } else {
    h += '<div class="dl-wait">Waiting for the host to continue…</div>';
  }
  h += '</div>';
  return h;
}

// Setters so other modules can update this module's state
export function set_duelWinnerId(v) { return (duelWinnerId = v); }
export function set_duelListenUnsub(v) { return (duelListenUnsub = v); }
export function set_duelStateVersion(v) { return (duelStateVersion = v); }
export function set_duelResultsUnsub(v) { return (duelResultsUnsub = v); }
