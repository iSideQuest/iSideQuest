// demo-tour.js — "Try the Tour": Dante's demo account with missions (creator-only for now).
//
// What it is: Dante's sample account, drawn with the app's real Profile and
// My Collection markup, plus six short missions that each end with a payoff:
//   shelf  · add a game            find   · Find tonight's game (filters)
//   pick   · Game Night Pick vote  stats  · log a game, stats + rival update
//   theme  · try a Legendary theme covers · style a game's cover
// A gold DEMO bar stays on top and counts the missions tried. The end screen
// lists everything in Legendary (tried ✓ / Try it ›) with the plans.
// Everything lives in this module's memory: nothing is written to Firebase or
// localStorage, and it resets every time it opens. The theme mission only swaps
// the body's theme class while you're on it, then puts yours back.
//
// Who sees it: creator accounts only (creators.js). For everyone else the Home
// Tour button keeps its old label and behaviour (openSidekickInfo, which shows
// "Coming Soon..." to non-creators).
//
// To switch back to the old Tour for creators too, set USE_DEMO_TOUR = false.
// The old Tour is also one tap away from the welcome sheet ("Open the old Tour").

import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { auth, isCreator } from './main.js';
import { getSavedName } from './account.js';
import { isCreatorUser, isCreatorByEmail } from './creators.js';
import { coverHTML, fitCoverNames } from './library.js';

const USE_DEMO_TOUR = true;
const DANTE_IMG = 'img/Dante2.png';
const PRICE = { year: '$9 a year', month: '$1 a month' };

// ── Who can see it ──
let creatorOk = false;
async function checkCreator() {
  let ok = false;
  try { ok = !!isCreator; } catch {}
  if (!ok) {
    const u = auth && auth.currentUser;
    if (u) ok = isCreatorUser(u) || await isCreatorByEmail(u);
  }
  creatorOk = ok;
  updateHomeLabel();
  return ok;
}
function demoOn() { return USE_DEMO_TOUR && creatorOk; }
function updateHomeLabel() {
  const el = document.getElementById('home-tour-label');
  if (!el) return;
  el.textContent = demoOn() ? 'Try the Tour' : 'Tour';
  // The longer label gets a little more room in the Home row (see demo-tour.css)
  const btn = el.closest('.home-start-btn');
  if (btn) btn.classList.toggle('dt-long', demoOn());
}

// The Home button calls openSidekickInfo(). Creators get the demo; everyone else,
// and every call from the old tours (they pass { quiet: true }), gets the old one.
const oldOpenSidekickInfo = window.openSidekickInfo;
window.openSidekickInfo = function (opts) {
  if (demoOn() && !(opts && opts.quiet)) { openDemoTour(); return; }
  return oldOpenSidekickInfo ? oldOpenSidekickInfo.apply(this, arguments) : undefined;
};
window.openDemoTour = openDemoTour;
window.closeDemoTour = closeDemoTour;

// ── Dante's sample data (in memory only) ──
// [name, categories, minPlayers, maxPlayers, playTime, rating 0–10]
const BASE_GAMES = [
  ['7 Wonders', ['competitive'], 2, 7, '30 min', 8], ['Azul', ['competitive'], 2, 4, '30-45 min', 9], ['Carcassonne', ['competitive'], 2, 5, '35 min', 7],
  ['Catan', ['competitive'], 3, 4, '60-120 min', 7], ['Codenames', ['party'], 4, 8, '15 min', 9], ['Gloomhaven', ['coop'], 1, 4, '60-120 min', 8],
  ['Just One', ['party', 'coop'], 3, 7, '20 min', 8], ['Pandemic', ['coop'], 2, 4, '45 min', 8], ['Spirit Island', ['coop'], 1, 4, '90-120 min', 9],
  ['Splendor', ['competitive'], 2, 4, '30 min', 7], ['Terraforming Mars', ['competitive'], 1, 5, '120 min', 9], ['Ticket to Ride', ['competitive'], 2, 5, '30-60 min', 8],
  ['Wingspan', ['competitive'], 1, 5, '40-70 min', 9], ['Root', ['competitive'], 2, 4, '60-90 min', 8], ['Dixit', ['party'], 3, 6, '30 min', 7],
  ['The Crew', ['coop'], 2, 5, '20 min', 8], ['Patchwork', ['competitive'], 2, 2, '15-30 min', 7], ['King of Tokyo', ['competitive'], 2, 6, '30 min', 7],
  ['Hanabi', ['coop'], 2, 5, '25 min', 7], ['Love Letter', ['competitive'], 2, 6, '20 min', 6], ['Sushi Go!', ['party'], 2, 5, '15 min', 7],
  ['Everdell', ['competitive'], 1, 4, '40-80 min', 8], ['Forbidden Island', ['coop'], 2, 4, '30 min', 7], ['Wavelength', ['party'], 2, 12, '30-45 min', 8],
];
const NEW_GAME = ['Cascadia', ['competitive'], 1, 4, '30-45 min', 9];
const toGame = ([name, categories, minPlayers, maxPlayers, playTime, rating], i) => ({ id: 'demo-' + i, name, categories, minPlayers, maxPlayers, playTime, rating });
const gameByName = (name) => s.games.find(g => g.name === name) || toGame(BASE_GAMES.find(x => x[0] === name) || NEW_GAME, 98);

const MISSIONS = [
  { id: 'shelf', title: 'Add a game', sub: 'Your collection, on every device', icon: '<path d="M4 5h4v14H4zM10 5h4v14h-4zM16 6l3 13"/>' },
  { id: 'pick', title: 'Game Night Pick', sub: 'The whole table picks together', icon: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/>' },
  { id: 'theme', title: '16 themes', sub: 'Change the whole look in a tap', icon: '<path d="M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.5 0-1.2-1-1.5-1-2.5s.8-1.5 1.8-1.5H17a4 4 0 0 0 4-4c0-4.7-4-8.5-9-8.5z"/>' },
  { id: 'find', title: 'Find tonight’s game', sub: 'Filter by players and time', icon: '<path d="M4 6h16M7 12h10M10 18h4"/>' },
  { id: 'stats', title: 'Stats + rivals', sub: 'Who really wins at your table?', icon: '<path d="M4 20V10M10 20V4M16 20v-7M2 20h20"/>' },
  { id: 'covers', title: 'Your own covers', sub: 'Style every box, or snap a photo', icon: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>' },
];
// What the end screen lists: the missions, then what's included without one
const END_LIST = [
  ['shelf', 'Your collection, on every device', 'Add, scan and show off your games'],
  ['pick', 'Game Night Pick', 'The whole table picks together'],
  ['theme', 'Every theme', '8 colors, plus Arcane, Retro and Cozy'],
  ['find', 'Find tonight’s game', 'Filter your collection by players and time'],
  ['stats', 'Stats + rivals', 'Win rates and head-to-head records'],
  ['covers', 'Your own covers', 'Designed covers or photos of your boxes'],
  ['', 'Friends + play history', 'Your crew and every game you’ve logged'],
];
// Free / Legendary line shown when each mission is done
const SPLIT = {
  shelf: ['Turn tracking, timers and dice', 'your collection, saved and synced'],
  pick: ['Passing turns, timers and dice', 'the whole table picks the game'],
  theme: ['8 colors, Dark and Light', 'also Arcane, Retro and Cozy'],
  find: ['Turn tracking', 'your collection filtered for tonight'],
  stats: ['Playing the game', 'every game logged, stats and rivals'],
  covers: ['Turn tracking', 'covers styled your way, or your own photos'],
};
// Game Night Pick: the three friends who already voted
const VOTERS = [['Maya', '#2d8a6e', 'Codenames'], ['Theo', '#c0662f', 'Wavelength'], ['Sam', '#5b8bd6', 'Azul']];
// Themes offered in the mission: Purple, other colors and two Legendary ones (theme.js)
const THEMES = [['default', 'Purple', '#7c5cbf', '#0a0a0f'], ['blue', 'Blue', '#3b6fd0', '#0a0a0f'], ['green', 'Green', '#2c8250', '#0a0a0f'],
  ['red', 'Red', '#a5182b', '#0a0a0f'], ['arcane', 'Arcane', '#e2c178', '#171230'], ['retro', 'Retro', '#ff4fa3', '#140b30']];
// Cover styles (same names as library.js COVER_COLORS / COVER_PATTERNS)
const COVER_COLORS = [['#2d6b58', 'Forest'], ['#1d5f7a', 'Lagoon'], ['#24508f', 'Cobalt'], ['#5a3c8c', 'Violet'], ['#8a1f33', 'Garnet'], ['#a4502a', 'Rust'], ['#7a6a14', 'Brass'], ['#4b3a5e', 'Dusk']];
const COVER_PATTERNS = [['stripes', 'Stripes'], ['circles', 'Circles'], ['dots', 'Dots'], ['grid', 'Grid']];

// ── State (reset on every open) ──
let s = null;
function freshState() {
  return {
    page: 'profile',   // profile | board | shelf | find | pick | stats | theme | covers | end
    intro: true,       // welcome sheet on the profile
    done: new Set(),   // missions finished
    added: false,      // Cascadia added to the shelf
    games: BASE_GAMES.map(toGame),
    shelfPage: 0, findPage: 0,
    players: 0, time: 0,           // Find tonight's game
    pick: null,                    // Game Night Pick: your vote
    logged: false,                 // Stats: tonight's game logged
    theme: 'default',              // Theme mission
    cover: { color: '#2f7a6a', pattern: 'circles', touched: false },
    plan: 'year',
  };
}

// ── Helpers ──
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = m => { if (window.showToast) window.showToast(m); };
const haptic = n => { try { if (navigator.vibrate) navigator.vibrate(n); } catch {} };
const root = () => document.getElementById('demo-tour');
const SVG = {
  back: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  libBack: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  plus: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  filters: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>',
  grid: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
  sort: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/></svg>',
  check: '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  camera: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  crew: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 19v-1a4 4 0 0 0-8 0v1M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M20 19v-1a3 3 0 0 0-2-2.8M4 19v-1a3 3 0 0 1 2-2.8"/></svg>',
};
// The real Profile menu, same icons and order (index.html #screen-profile)
const MENU = [
  ['friends', 'Friends', '<path d="M16 19v-1a4 4 0 0 0-8 0v1"/><circle cx="12" cy="8" r="3"/><path d="M20 19v-1a3 3 0 0 0-2-2.8M17 5.2a3 3 0 0 1 0 5.6"/>'],
  ['themes', 'Themes', '<path d="M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.5 0-1.2-1-1.5-1-2.5s.8-1.5 1.8-1.5H17a4 4 0 0 0 4-4c0-4.7-4-8.5-9-8.5z"/><circle cx="7.5" cy="11" r="1" fill="currentColor"/><circle cx="10.5" cy="7.5" r="1" fill="currentColor"/><circle cx="15" cy="7.5" r="1" fill="currentColor"/>'],
  ['collection', 'My Collection', '<rect x="4" y="4" width="4" height="16" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><path d="M16.5 5l3 14.5"/>'],
  ['features', 'Game Features', '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'],
  ['settings', 'Settings', '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'],
  ['updates', 'Check For Updates', '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>'],
];
const MENU_NOTE = {
  friends: 'In your own account, this is where your game group lives.',
  features: 'Game Features work the same in your own account.',
  settings: 'Dante’s settings stay as they are in the demo.',
  updates: 'You’re on the latest SideKick.',
};

// ── Shared pieces: bar, Dante, tips, mission header ──
function barHTML() {
  return '<div class="dt-bar"><span class="dt-tag">DEMO</span><span class="dt-bar-text">Dante’s account</span>'
    + '<span class="dt-count">' + s.done.size + ' of ' + MISSIONS.length + ' tried</span>'
    + '<button type="button" class="dt-exit" data-act="exit">Exit</button></div>';
}
const danteImg = (cls) => '<span class="' + cls + '" aria-hidden="true"><img src="' + DANTE_IMG + '" alt=""></span>';
// label, text, and optional: split (mission id → Free/Legendary box), next [act, label]
function coachHTML(label, text, opts = {}) {
  const split = opts.split && SPLIT[opts.split];
  return '<div class="dt-coach' + (opts.inline ? ' dt-coach-inline' : '') + '" role="status">' + danteImg('dt-coach-face')
    + '<div class="dt-coach-bubble"><span class="dt-coach-label">' + esc(label) + '</span><span class="dt-coach-text">' + esc(text) + '</span>'
    + (split ? '<span class="dt-split"><span>Free · ' + esc(split[0]) + '</span><span class="dt-split-gold">Legendary · ' + esc(split[1]) + '</span></span>' : '')
    + (opts.next ? '<span class="dt-coach-row"><button type="button" class="dt-coach-next" data-act="' + opts.next[0] + '">' + esc(opts.next[1]) + '</button></span>' : '')
    + '</div></div>';
}
function doneCoach(id, text) {
  return coachHTML('MISSION DONE · ' + s.done.size + ' OF ' + MISSIONS.length, text, { split: id, next: ['board', 'Back to missions'] });
}
function missionHead(title, sub) {
  return '<header class="dt-mhead"><button type="button" class="sk-x dt-mback" data-act="board" aria-label="Back to missions">' + SVG.libBack + '</button>'
    + '<div><h1>' + esc(title) + '</h1><span>' + esc(sub) + '</span></div></header>';
}
function finish(id) { if (!s.done.has(id)) { s.done.add(id); haptic(20); } }

// ── Profile (the real #screen-profile markup, with Dante's data) ──
function profileHTML() {
  let h = '<div class="dt-page dt-profile">'
    + '<button type="button" class="sk-x dt-back" data-act="exit" aria-label="Leave the Tour">' + SVG.back + '</button>'
    + '<div class="screen-content-scaler">' + heroHTML()
    + '<div class="profile-menu" style="width:min(23.75rem,92vw); margin-bottom:0.75rem;">'
    + MENU.map(([key, label, icon]) => '<button type="button" class="profile-menu-item pm-row" data-act="menu" data-v="' + key + '">'
      + '<span class="pm-icon"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + icon + '</svg></span>'
      + '<span class="profile-menu-title">' + esc(label) + '</span></button>').join('')
    + '</div>'
    + '<div class="profile-footer" style="width:min(23.75rem,92vw);"><button type="button" class="profile-signout-link" data-act="note" data-v="This is Dante’s account, so there’s nothing to sign out of. Use Exit at the top.">Sign Out</button></div>'
    + '</div></div>';
  if (!s.intro) h += '<button type="button" class="dt-fab" data-act="board">Missions · ' + s.done.size + ' of ' + MISSIONS.length + '</button>';
  if (s.intro) h += introHTML();
  return h;
}
function heroHTML() {
  const played = 112 + (s.logged ? 1 : 0);
  return '<div class="profile-hero profile-hero-tap" style="width:min(23.75rem,92vw); margin-bottom:0.75rem;" role="button" tabindex="0" aria-label="Edit profile" data-act="note" data-v="Tapping your card opens Edit Profile.">'
    + '<div class="profile-avatar-ring"><div class="profile-avatar-inner"><img src="' + DANTE_IMG + '" alt="Dante"></div>'
    + '<span class="profile-edit-badge" aria-hidden="true">' + SVG.pencil + '</span></div>'
    + '<div class="profile-display-name">Dante</div>'
    + '<div class="profile-badge dt-legend-badge"><span class="profile-badge-dot"></span><span>Legendary</span></div>'
    + '<div class="profile-hero-stats">'
    + '<div class="profile-hero-stat"><strong>' + played + '</strong><span>Games played</span></div>'
    + '<div class="profile-hero-stat"><strong>' + winRate() + '</strong><span>Win rate</span></div>'
    + '<div class="profile-hero-stat"><strong>' + s.games.length + '</strong><span>In collection</span></div>'
    + '</div></div>';
}
function introHTML() {
  return '<div class="dt-sheet-back"></div>'
    + '<section class="dt-sheet" role="dialog" aria-labelledby="dt-hi">'
    + '<span class="dt-grip" aria-hidden="true"></span>'
    + '<div class="dt-hello">' + danteImg('dt-hello-face') + '<div><h2 id="dt-hi">Hi, I’m Dante!</h2><p>This is my real account. Try a few missions, each about 30 seconds. Nothing you do here is saved.</p></div></div>'
    + '<div class="dt-two"><button type="button" class="dt-btn-ghost" data-act="look">Just look around</button><button type="button" class="dt-btn-gold" data-act="start">Show me</button></div>'
    + '<button type="button" class="dt-old" data-act="old-tour">Open the old Tour</button>'
    + '</section>';
}

// ── Mission board ──
function boardHTML() {
  const n = s.done.size, all = MISSIONS.length;
  const tile = (m) => {
    const done = s.done.has(m.id), fav = m.id === 'pick' && !done;
    return '<button type="button" class="dt-mtile' + (done ? ' done' : fav ? ' fav' : '') + '" data-act="mission" data-v="' + m.id + '">'
      + '<span class="dt-mtile-top"><span class="dt-mtile-icon"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + m.icon + '</svg></span>'
      + '<span class="dt-mtile-chip">' + (done ? 'Tried ✓' : fav ? 'Dante’s pick' : '30 sec') + '</span></span>'
      + '<strong>' + esc(m.title) + '</strong><span class="dt-mtile-sub">' + esc(m.sub) + '</span></button>';
  };
  const tip = n === all ? 'You tried them all! See everything Legendary gives you.'
    : n === 0 ? 'Start with Game Night Pick. It’s my favorite part of game night.'
    : 'Nice! ' + (all - n) + ' to go, or see the plans any time.';
  return '<div class="dt-page dt-board">'
    + '<header class="dt-mhead"><button type="button" class="sk-x dt-mback" data-act="to-profile" aria-label="Back to Dante’s profile">' + SVG.libBack + '</button>'
    + '<div><h1>What do you want to try?</h1><span>Each one takes about 30 seconds</span></div></header>'
    + '<div class="dt-progress" role="progressbar" aria-label="Missions tried" aria-valuemin="0" aria-valuemax="' + all + '" aria-valuenow="' + n + '"><span style="width:' + (n / all * 100).toFixed(1) + '%"></span></div>'
    + '<nav class="dt-mgrid" aria-label="Missions">' + MISSIONS.map(tile).join('') + '</nav>'
    + '<div class="dt-spacer"></div>'
    + coachHTML('DANTE', tip, { inline: true })
    + '<button type="button" class="' + (n === all ? 'dt-btn-gold' : 'dt-btn-line') + ' dt-wide" data-act="end">' + (n === all ? 'See everything in Legendary' : 'I’ve seen enough · See plans') + '</button>'
    + '</div>';
}

// ── Mission: Add a game (Display Shelf, the real Library markup and cover art) ──
function libHead(backAct) {
  return '<header class="lib-head">'
    + '<button type="button" class="lib-icon sk-x dt-libback" data-act="' + backAct + '" aria-label="Back">' + SVG.libBack + '</button>'
    + '<div class="lib-title"><h1>My Collection</h1><span>' + s.games.length + ' games</span></div>'
    + '<button type="button" class="lib-icon lib-icon-accent' + (s.page === 'shelf' && !s.added ? ' dt-hot-btn' : '') + '" data-act="add" aria-label="Add a game">' + SVG.plus + '</button>'
    + '</header>';
}
function viewsHTML(shelf) {
  return '<div class="lib-views" role="group" aria-label="View">'
    + '<button type="button" data-act="' + (shelf ? 'mission' : 'none') + '" data-v="find" aria-pressed="' + !shelf + '" class="' + (shelf ? '' : 'on') + '">' + SVG.filters + '<span>Find a Game</span></button>'
    + '<button type="button" data-act="' + (shelf ? 'none' : 'mission') + '" data-v="shelf" aria-pressed="' + shelf + '" class="' + (shelf ? 'on' : '') + '">' + SVG.grid + '<span>Display Shelf</span></button></div>';
}
function shelfHTML() {
  const n = s.games.length;
  let h = '<div class="dt-page dt-shelf"><div class="lib-screen">' + libHead('board') + viewsHTML(true)
    + '<div class="lib-listbar"><div class="lib-listchips" role="tablist" aria-label="Lists">'
    + '<button type="button" class="lib-listchip on" role="tab" aria-selected="true">All games <span>' + n + '</span></button>'
    + '<button type="button" class="lib-listchip" role="tab" aria-selected="false" data-act="note" data-v="Favorites and Top 10 are lists you make yourself.">Favorites <span>6</span></button>'
    + '<button type="button" class="lib-listchip" role="tab" aria-selected="false" data-act="note" data-v="Favorites and Top 10 are lists you make yourself.">Top 10 <span>10</span></button>'
    + '<span class="lib-listchips-end"></span></div>'
    + '<button type="button" class="lib-icon lib-icon-small" data-act="note" data-v="Sort by name, newest, most played and more." aria-label="Sort">' + SVG.sort + '</button></div>'
    + '<div class="lib-pager" id="dt-pager"></div><div class="lib-dots" id="dt-dots"></div><div class="lib-foot-space"></div>'
    + '</div></div>';
  h += s.added
    ? doneCoach('shelf', 'Cascadia is in my collection, with its own cover. With Legendary, this is your collection, on every device.')
    : coachHTML('TRY IT', 'Tap + (top right) to add a game. In your own account you can scan the box, or a whole stack.');
  return h;
}
function layoutShelf() {
  const pager = document.getElementById('dt-pager');
  if (!pager) return;
  const W = pager.clientWidth, H = pager.clientHeight;
  if (!W || !H) return;
  // Same sizing as the real Display Shelf (library.js layoutPages): 3 columns, up to 4 rows.
  const padX = 20, padY = 4, gap = 10, cols = 3, minTileH = 104;
  const tileW = (W - padX * 2 - gap * (cols - 1)) / cols;
  const rows = Math.max(1, Math.min(4, Math.floor((H - padY * 2 + gap) / (minTileH + gap))));
  const tileH = (H - padY * 2 - gap * (rows - 1)) / rows;
  const tpl = 'grid-template-columns:repeat(' + cols + ',' + tileW.toFixed(1) + 'px);grid-auto-rows:' + tileH.toFixed(1) + 'px;gap:' + gap + 'px;padding:' + padY + 'px ' + padX + 'px;';
  fillPager(pager, s.games, rows * cols, tpl, g => coverHTML(g, { bare: true }), 'shelfPage');
}
// Find a Game: the real Tonight filters and framed tiles (2 rows, like library.js browse)
function findList() {
  return s.games.filter(g => {
    if (s.players && !(g.minPlayers <= s.players && (s.players >= 6 ? g.maxPlayers >= 6 : g.maxPlayers >= s.players))) return false;
    if (s.time) {
      const nums = String(g.playTime).match(/\d+/g) || [];
      const max = Number(nums[nums.length - 1]) || 0;
      if (max > s.time) return false;
    }
    return true;
  });
}
const PLAYER_PILLS = [[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6+']];
const TIME_PILLS = [[0, 'Any'], [30, '30m'], [60, '1h'], [120, '2h']];
const pills = (list, cur, act) => list.map(([v, l]) => '<button type="button" class="lib-pill' + (cur === v ? ' on' : '') + '" aria-pressed="' + (cur === v) + '" data-act="' + act + '" data-v="' + v + '">' + l + '</button>').join('');
function findHTML() {
  const list = findList(), all = s.games.length;
  const set = s.players && s.time;
  let h = '<div class="dt-page dt-shelf"><div class="lib-screen">' + libHead('board') + viewsHTML(false)
    + '<section class="lib-tonight" aria-label="Tonight filters">'
    + '<div class="lib-row"><span>Players</span><div>' + pills(PLAYER_PILLS, s.players, 'f-players') + '</div></div>'
    + '<div class="lib-row"><span>Time</span><div>' + pills(TIME_PILLS, s.time, 'f-time') + '</div></div></section>'
    + '<div class="lib-fit"><span>' + (list.length === all ? 'All ' + all + ' games' : list.length + ' of ' + all + ' fit tonight') + '</span>'
    + (s.players || s.time ? '<button type="button" data-act="f-clear">Clear</button>' : '') + '</div>'
    + '<div class="lib-pager" id="dt-pager"></div><div class="lib-dots" id="dt-dots"></div><div class="lib-foot-space"></div>'
    + '</div></div>';
  h += set
    ? doneCoach('find', list.length + (list.length === 1 ? ' game fits' : ' games fit') + ' tonight. No more “what should we play?” at the shelf.')
    : coachHTML('TRY IT', 'Tonight there are 4 of you and about an hour. Tap 4 and 1h.');
  return h;
}
function layoutFind() {
  const pager = document.getElementById('dt-pager');
  if (!pager) return;
  const W = pager.clientWidth, H = pager.clientHeight;
  if (!W || !H) return;
  const padX = 20, padY = 4, gap = 10, cols = 3, ratio = 4 / 3;
  let tileW = (W - padX * 2 - gap * (cols - 1)) / cols;
  const frame = w => { const band = Math.round(Math.min(48, Math.max(32, w * 0.33))); return { band, h: w * ratio + band }; };
  const twoRowH = (H - padY * 2 - gap) / 2;
  const rows = twoRowH >= 110 ? 2 : 1;
  const maxH = rows === 2 ? twoRowH : H - padY * 2;
  while (tileW > 50 && frame(tileW).h > maxH) tileW -= 1;
  const ft = frame(tileW);
  const tpl = 'grid-template-columns:repeat(' + cols + ',' + tileW.toFixed(1) + 'px);grid-auto-rows:' + ft.h.toFixed(1) + 'px;gap:' + gap + 'px;padding:' + padY + 'px ' + padX + 'px;align-content:center;--lib-band:' + ft.band + 'px;';
  const list = findList();
  if (!list.length) { pager.innerHTML = '<div class="lib-empty"><strong>Nothing fits tonight</strong><span>Try fewer filters, or a longer time.</span></div>'; s.pageCount = 0; renderDots(); return; }
  fillPager(pager, list, rows * cols, tpl, g => coverHTML(g, { framed: true }), 'findPage');
}
function fillPager(pager, list, per, tpl, draw, pageKey) {
  const pages = [];
  for (let i = 0; i < list.length; i += per) pages.push(list.slice(i, i + per));
  pager.innerHTML = pages.map((pg, i) => '<div class="lib-page" style="' + tpl + '" aria-label="Page ' + (i + 1) + ' of ' + pages.length + '">'
    + pg.map(g => '<button type="button" class="lib-tile' + (g.isNew ? ' dt-new-tile lib-land' : '') + '" data-act="game" data-v="' + esc(g.name) + '" aria-label="' + esc(g.name) + '">'
      + draw(g) + (g.isNew ? '<span class="dt-new">NEW</span>' : '') + '</button>').join('')
    + '</div>').join('');
  fitCoverNames(pager);
  s.pageCount = pages.length;
  s.pageKey = pageKey;
  s[pageKey] = Math.max(0, Math.min(s[pageKey], pages.length - 1));
  pager.scrollLeft = s[pageKey] * pager.clientWidth;
  renderDots();
  pager.onscroll = () => {
    const p = Math.round(pager.scrollLeft / Math.max(1, pager.clientWidth));
    if (p !== s[pageKey]) { s[pageKey] = p; renderDots(); }
  };
}
function renderDots() {
  const dots = document.getElementById('dt-dots');
  if (!dots) return;
  if ((s.pageCount || 0) < 2) { dots.innerHTML = ''; return; }
  const cur = s[s.pageKey] || 0;
  let h = '';
  for (let i = 0; i < s.pageCount; i++) h += '<button type="button" class="lib-dot' + (i === cur ? ' on' : '') + '" data-act="page" data-v="' + i + '" aria-label="Page ' + (i + 1) + ' of ' + s.pageCount + '"></button>';
  dots.innerHTML = h;
}

// ── Mission: Game Night Pick (final round; your vote breaks a 3-way tie) ──
function myVoterName() { try { return (getSavedName() || '').trim() || 'Alex'; } catch { return 'Alex'; } }
function pickHTML() {
  const finalists = VOTERS.map(v => gameByName(v[2]));
  let h = '<div class="dt-page dt-mission' + (s.pick ? ' dt-glow-bg' : '') + '">' + missionHead('Game Night Pick', s.pick ? 'The table has decided' : 'Final round · one vote each');
  if (!s.pick) {
    h += '<div class="dt-gnp-steps"><span>1 · Games here</span><span>2 · Vote</span><span class="on">3 · Final</span></div>'
      + '<section class="dt-voters" aria-label="Who has voted">'
      + VOTERS.map(([name, color]) => '<span class="dt-voter"><span class="dt-voter-face" style="background:' + color + '">' + name[0] + '<i aria-hidden="true">✓</i></span><b>' + name + '</b><small>voted</small></span>').join('')
      + '<span class="dt-voter"><span class="dt-voter-face dt-voter-you">?<i aria-hidden="true">…</i></span><b>' + esc(myVoterName()) + '</b><small>your turn</small></span></section>'
      + '<div class="dt-finalists" role="radiogroup" aria-label="Finalists">'
      + finalists.map((g, i) => '<button type="button" role="radio" aria-checked="false" class="dt-finalist" data-act="vote" data-v="' + esc(g.name) + '">'
        + '<span class="dt-finalist-cover">' + coverHTML(g, { bare: true }) + '</span>'
        + '<span class="dt-finalist-votes"><i style="background:' + VOTERS[i][1] + '"></i>1 vote · ' + VOTERS[i][0] + '</span></button>').join('')
      + '</div>';
    h += '<div class="dt-spacer"></div></div>'
      + coachHTML('TRY IT', 'Maya, Theo and Sam all picked something different. Tap the game you’d play tonight. Your vote breaks the tie!');
    return h;
  }
  const win = gameByName(s.pick);
  const results = finalists.map(g => ({ g, n: g.name === s.pick ? 2 : 1 })).sort((a, b) => b.n - a.n);
  h += '<div class="dt-winner"><span class="dt-winner-kicker">Tonight you’re playing</span>'
    + '<div class="lib-land dt-winner-cover">' + coverHTML(win, { big: true }) + '</div>'
    + '<strong>' + esc(win.name) + '</strong><span>2 of 4 votes · your vote decided it</span></div>'
    + '<section class="dt-results" aria-label="Final votes">'
    + results.map(({ g, n }) => '<div class="dt-result"><span>' + esc(g.name) + '</span><span class="dt-bar-track"><span style="width:' + (n / 4 * 100) + '%' + (n === 2 ? ';background:var(--dt-gold)' : '') + '"></span></span><span>' + n + (n === 1 ? ' vote' : ' votes') + '</span></div>').join('')
    + '</section><button type="button" class="dt-link" data-act="vote-again">Vote again</button>'
    + '<div class="dt-spacer"></div></div>'
    + doneCoach('pick', 'That’s Game Night Pick. Everyone votes from their own phone, and guests never pay.');
  return h;
}

// ── Mission: Stats + rivals (log tonight's game and watch it add up) ──
function winRate() { return Math.round((53 + (s.logged ? 1 : 0)) / (112 + (s.logged ? 1 : 0)) * 100) + '%'; }
function statsHTML() {
  const L = s.logged;
  const plays = [
    ...(L ? [['Tonight', 'Catan', 'Dante won', true]] : []),
    ['Sat', 'Azul', 'Dante won'], ['Fri', 'Codenames', 'Team Sam won'], ['Last week', 'Catan', 'Sam won'],
  ].slice(0, 3);
  let h = '<div class="dt-page dt-mission">' + missionHead('Dante’s stats', 'Every game you log adds up')
    + '<div class="dt-scroll">' + heroHTML()
    + '<section class="dt-card dt-rival" aria-label="Rival">'
    + '<span class="dt-card-label">YOUR RIVAL</span>'
    + '<div class="dt-rival-row"><span class="dt-rival-face" style="background:#5b8bd6">S</span><b>Sam</b>'
    + '<strong class="dt-rival-score' + (L ? ' dt-pop' : '') + '">12 – ' + (L ? 10 : 9) + '</strong>'
    + '<b>Dante</b>' + danteImg('dt-rival-cat') + '</div>'
    + '<span class="dt-rival-note">' + (L ? 'Dante is catching up!' : 'Sam leads by 3') + '</span></section>'
    + '<section class="dt-card" aria-label="Highlights">'
    + '<div class="dt-hl"><span>Most played</span><strong>Catan</strong><em' + (L ? ' class="dt-pop"' : '') + '>' + (L ? 20 : 19) + ' plays</em></div>'
    + '<div class="dt-hl"><span>Best game</span><strong>Azul</strong><em>won 8 of 11</em></div></section>'
    + '<section class="dt-card" aria-label="Play history"><span class="dt-card-label">PLAY HISTORY</span>'
    + plays.map(([when, game, who, isNew]) => '<div class="dt-play' + (isNew ? ' dt-play-new' : '') + '"><span>' + esc(when) + '</span><strong>' + esc(game) + '</strong><em>' + esc(who) + '</em>' + (isNew ? '<i>NEW</i>' : '') + '</div>').join('')
    + '</section>'
    + '<div class="dt-coach-room"></div></div></div>';
  h += L
    ? doneCoach('stats', 'One game logged: games played, win rate, the rivalry and play history all updated.')
    : coachHTML('TRY IT', 'Games end in a room, and SideKick logs them. Dante just won tonight’s Catan. Log it and watch.', { next: ['log', 'Log tonight’s game'] });
  return h;
}

// ── Mission: Themes (swaps the app's real theme class while you're here) ──
let savedTheme = null; // the player's own body classes, put back on leave
function applyDemoTheme(name) {
  const b = document.body;
  if (!savedTheme) savedTheme = [...b.classList].filter(c => /^(theme|color)-/.test(c) || c === 'light-mode');
  [...b.classList].filter(c => /^(theme|color)-/.test(c) || c === 'light-mode').forEach(c => b.classList.remove(c));
  if (name && name !== 'default') b.classList.add((name === 'arcane' || name === 'retro' ? 'theme-' : 'color-') + name);
}
function restoreTheme() {
  if (!savedTheme) return;
  const b = document.body;
  [...b.classList].filter(c => /^(theme|color)-/.test(c) || c === 'light-mode').forEach(c => b.classList.remove(c));
  savedTheme.forEach(c => b.classList.add(c));
  savedTheme = null;
}
function themeChips() {
  return '<div class="dt-themes" role="radiogroup" aria-label="Theme">'
    + THEMES.map(([k, label, a, bg]) => '<button type="button" role="radio" aria-checked="' + (s.theme === k) + '" class="dt-theme-chip' + (s.theme === k ? ' on' : '') + '" data-act="theme" data-v="' + k + '"><i style="background:linear-gradient(135deg,' + a + ' 50%,' + bg + ' 50%)"></i>' + label + '</button>').join('')
    + '<span class="dt-more">+ 5 more</span></div>';
}
function themeHTML() {
  const done = s.theme !== 'default';
  let h = '<div class="dt-page dt-mission">' + missionHead('Themes', 'Tap one. The whole app changes.')
    + '<div class="dt-scroll">' + themeChips() + '<div class="dt-theme-preview">' + heroHTML()
    + '<div class="profile-menu" style="width:min(23.75rem,92vw);">'
    + MENU.slice(0, 4).map(([key, label, icon]) => '<span class="profile-menu-item pm-row"><span class="pm-icon"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + icon + '</svg></span><span class="profile-menu-title">' + esc(label) + '</span></span>').join('')
    + '</div></div>'
    + '<div class="dt-coach-room"></div></div></div>';
  h += done
    ? doneCoach('theme', 'Nice pick! In your own account, your theme follows you from Home to every game screen.')
    : coachHTML('TRY IT', 'Tap a theme below and watch my whole profile change.');
  return h;
}

// ── Mission: Your own covers (style Cascadia's cover) ──
function coversHTML() {
  const c = s.cover;
  const g = { ...gameByName('Cascadia'), name: 'Cascadia', coverColor: c.color, coverPattern: c.pattern, coverMode: 'designed' };
  let h = '<div class="dt-page dt-mission">' + missionHead('Your own covers', 'Every game gets a cover. Make it yours.')
    + '<div class="dt-scroll"><div class="dt-cover-stage"><div class="' + (c.touched ? 'lib-land ' : '') + 'dt-cover-big" data-k="' + esc(c.color + c.pattern) + '">' + coverHTML(g, { big: true }) + '</div></div>'
    + '<span class="dt-card-label dt-pad">COLOR</span><div class="dt-swatches" role="radiogroup" aria-label="Cover color">'
    + COVER_COLORS.map(([hex, name]) => '<button type="button" role="radio" aria-checked="' + (c.color === hex) + '" aria-label="' + name + '" class="dt-swatch' + (c.color === hex ? ' on' : '') + '" style="background:' + hex + '" data-act="c-color" data-v="' + hex + '"></button>').join('')
    + '</div><span class="dt-card-label dt-pad">PATTERN</span><div class="dt-patterns" role="radiogroup" aria-label="Cover pattern">'
    + COVER_PATTERNS.map(([k, name]) => '<button type="button" role="radio" aria-checked="' + (c.pattern === k) + '" class="lib-pill' + (c.pattern === k ? ' on' : '') + '" data-act="c-pattern" data-v="' + k + '">' + name + '</button>').join('')
    + '</div><button type="button" class="dt-btn-line dt-wide dt-photo" data-act="note" data-v="In your own account, this opens your camera so your collection shows your real box.">' + SVG.camera + 'Snap a photo of your box</button>'
    + '<div class="dt-coach-room"></div></div></div>';
  h += c.touched
    ? doneCoach('covers', 'That’s the cover in Dante’s collection now. In your own account, you can snap a photo of your real box too.')
    : coachHTML('TRY IT', 'Pick a color or a pattern for Cascadia’s cover.');
  return h;
}

// ── The end: everything in Legendary → Go Legendary ──
function endHTML() {
  const n = s.done.size;
  const plan = (k, label, price, sub, badge) => '<button type="button" role="radio" aria-checked="' + (s.plan === k) + '" class="dt-plan' + (s.plan === k ? ' on' : '') + '" data-act="plan" data-v="' + k + '">'
    + (badge ? '<span class="dt-plan-badge">' + badge + '</span>' : '')
    + '<span class="dt-plan-name">' + label + '</span><strong>' + price + '</strong><span class="dt-plan-sub">' + sub + '</span></button>';
  return '<div class="dt-page dt-end">'
    + '<button type="button" class="sk-x dt-back" data-act="board" aria-label="Back to missions">' + SVG.back + '</button>'
    + '<div class="dt-end-in">'
    + '<div class="dt-hello">' + danteImg('dt-hello-face dt-big-face') + '<div><h2>All of Legendary</h2><p>' + (n === 0 ? 'Here’s everything it gives you.' : n === MISSIONS.length ? 'You’ve tried it all.' : 'You’ve tried ' + n + '. Here’s the rest.') + '</p></div></div>'
    + '<section class="dt-card dt-list" aria-label="Legendary features">'
    + END_LIST.map(([id, title, sub]) => {
      const tried = id && s.done.has(id);
      const tag = id ? 'button type="button" data-act="mission" data-v="' + id + '"' : 'div';
      return '<' + tag + ' class="dt-feat"><span class="dt-feat-mark' + (tried ? ' on' : '') + '">' + (tried ? '✓' : '•') + '</span>'
        + '<span class="dt-feat-text"><strong>' + esc(title) + '</strong><small>' + esc(sub) + '</small></span>'
        + '<span class="dt-feat-act' + (tried ? ' on' : id ? ' try' : '') + '">' + (tried ? 'Tried' : id ? 'Try it ›' : 'Included') + '</span></' + (id ? 'button' : 'div') + '>';
    }).join('')
    + '</section>'
    + '<div class="dt-host">' + SVG.crew + '<span>One Legendary covers your whole table. Friends join your rooms free, always.</span></div>'
    + '<div class="dt-plans" role="radiogroup" aria-label="Legendary plan">'
    + plan('year', 'Yearly', '$9<small> / year</small>', '75¢ a month · save 25%', 'BEST VALUE')
    + plan('month', 'Monthly', '$1<small> / month</small>', 'cancel anytime')
    + '</div>'
    + '<div class="dt-end-foot">'
    + '<button type="button" class="dt-btn-gold dt-cta" data-act="buy">Go Legendary · ' + PRICE[s.plan] + '</button>'
    + '<div class="dt-end-links"><button type="button" data-act="board">Back to missions</button><button type="button" data-act="exit">Not now</button></div>'
    + '</div></div></div>';
}

// ── Render + actions ──
const PAGES = { profile: profileHTML, board: boardHTML, shelf: shelfHTML, find: findHTML, pick: pickHTML, stats: statsHTML, theme: themeHTML, covers: coversHTML, end: endHTML };
function render() {
  const el = root();
  if (!el || !s) return;
  if (s.page === 'theme') applyDemoTheme(s.theme); else restoreTheme();
  el.innerHTML = barHTML() + (PAGES[s.page] || profileHTML)();
  if (s.page === 'shelf') requestAnimationFrame(layoutShelf);
  if (s.page === 'find') requestAnimationFrame(layoutFind);
  const scroller = el.querySelector('.dt-scroll');
  if (scroller && s.scrollTop) { scroller.scrollTop = s.scrollTop; s.scrollTop = 0; }
}
function go(page) { s.page = page; render(); haptic(5); }
function keepScroll() { const sc = root() && root().querySelector('.dt-scroll'); s.scrollTop = sc ? sc.scrollTop : 0; }

function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !root().contains(b) || !s) return;
  const act = b.dataset.act, v = b.dataset.v;
  switch (act) {
    case 'none': break;
    case 'exit': closeDemoTour(); break;
    case 'old-tour': closeDemoTour(); if (oldOpenSidekickInfo) oldOpenSidekickInfo(); break;
    case 'start': s.intro = false; go('board'); break;
    case 'look': s.intro = false; render(); haptic(5); break;
    case 'note': toast(v); haptic(5); break;
    case 'board': go('board'); break;
    case 'to-profile': go('profile'); break;
    case 'end': go('end'); break;
    case 'mission': go(v); break;
    case 'menu':
      if (v === 'collection') go('shelf');
      else if (v === 'themes') go('theme');
      else { toast(MENU_NOTE[v] || ''); haptic(5); }
      break;
    // Add a game
    case 'add':
      if (s.added) { toast('In your own account, + opens Add a game: search, scan a box or scan a stack.'); break; }
      s.added = true;
      s.games.unshift({ ...toGame(NEW_GAME, 99), isNew: true });
      s.shelfPage = 0; s.findPage = 0;
      finish('shelf');
      if (s.page !== 'shelf') s.page = 'shelf';
      render();
      break;
    case 'game': toast('In your own account, this opens ' + v + '’s page: plays, lists, Play this tonight.'); haptic(5); break;
    case 'page': {
      const pager = document.getElementById('dt-pager');
      s[s.pageKey] = Number(v) || 0;
      if (pager) pager.scrollTo({ left: s[s.pageKey] * pager.clientWidth, behavior: 'smooth' });
      renderDots();
      break;
    }
    // Find tonight's game
    case 'f-players': s.players = s.players === Number(v) ? 0 : Number(v); s.findPage = 0; if (s.players && s.time) finish('find'); render(); haptic(5); break;
    case 'f-time': s.time = Number(v); s.findPage = 0; if (s.players && s.time) finish('find'); render(); haptic(5); break;
    case 'f-clear': s.players = 0; s.time = 0; render(); break;
    // Game Night Pick
    case 'vote': s.pick = v; finish('pick'); render(); break;
    case 'vote-again': s.pick = null; render(); break;
    // Stats
    case 'log': keepScroll(); s.logged = true; finish('stats'); render(); break;
    // Themes
    case 'theme': keepScroll(); s.theme = v; if (v !== 'default') finish('theme'); render(); haptic(5); break;
    // Covers
    case 'c-color': keepScroll(); s.cover.color = v; s.cover.touched = true; finish('covers'); render(); haptic(5); break;
    case 'c-pattern': keepScroll(); s.cover.pattern = v; s.cover.touched = true; finish('covers'); render(); haptic(5); break;
    // End
    case 'plan': s.plan = v === 'month' ? 'month' : 'year'; render(); haptic(5); break;
    case 'buy': toast('Legendary checkout isn’t built yet. This is where it will open.'); haptic(10); break;
  }
}
function onKey(e) {
  if (e.key !== 'Escape' || !root() || !root().classList.contains('show')) return;
  e.preventDefault();
  back();
}
// Back (Escape, or the phone's Back through back-nav.js pressing .sk-x)
function back() {
  if (!s || s.intro || s.page === 'profile') { closeDemoTour(); return; }
  go(s.page === 'board' ? 'profile' : 'board');
}

export function openDemoTour() {
  let el = root();
  if (!el) {
    el = document.createElement('div');
    el.id = 'demo-tour';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'SideKick Tour');
    el.addEventListener('click', onClick);
    document.body.appendChild(el);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', () => {
      if (s && s.page === 'shelf') layoutShelf();
      if (s && s.page === 'find') layoutFind();
    });
  }
  s = freshState();
  render();
  el.classList.add('show');
  document.body.classList.add('dt-open');
  haptic(5);
}
export function closeDemoTour() {
  const el = root();
  restoreTheme();
  if (el) { el.classList.remove('show'); el.innerHTML = ''; }
  document.body.classList.remove('dt-open');
  s = null;
}

// ── Keep the Home label right as accounts change ──
function watchAuth() {
  if (!auth) { setTimeout(watchAuth, 500); return; }
  try { onAuthStateChanged(auth, () => { checkCreator(); setTimeout(checkCreator, 1500); }); } catch {}
}
watchAuth();
checkCreator();
setTimeout(checkCreator, 1500);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkCreator(); });
