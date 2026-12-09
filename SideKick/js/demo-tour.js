// demo-tour.js — "Try the Tour": Dante's demo account (creator-only for now).
//
// What it is: Dante's sample account, drawn with the app's real Profile and
// My Collection markup, that the player can tap through. A gold DEMO bar stays
// on top. Everything lives in this module's memory: nothing is written to
// Firebase or localStorage, and it resets every time it opens.
//
// Who sees it: creator accounts only (creators.js). For everyone else the Home
// Tour button keeps its old label and behaviour (openSidekickInfo, which shows
// "Coming Soon..." to non-creators).
//
// To switch back to the old Tour for creators too, set USE_DEMO_TOUR = false.
// The old Tour is also one tap away from the welcome sheet ("Open the old Tour").

import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { auth, isCreator } from './main.js';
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
const DANTE = { name: 'Dante', stats: { played: 112, win: '47%' } };
const BASE_GAMES = [
  ['7 Wonders', ['competitive']], ['Azul', ['competitive']], ['Carcassonne', ['competitive']],
  ['Catan', ['competitive']], ['Codenames', ['party']], ['Gloomhaven', ['coop']],
  ['Just One', ['party']], ['Pandemic', ['coop']], ['Spirit Island', ['coop']],
  ['Splendor', ['competitive']], ['Terraforming Mars', ['competitive']], ['Ticket to Ride', ['competitive']],
  ['Wingspan', ['competitive']], ['Root', ['competitive']], ['Dixit', ['party']],
  ['The Crew', ['coop']], ['Patchwork', ['competitive']], ['King of Tokyo', ['competitive']],
  ['Hanabi', ['coop']], ['Love Letter', ['competitive']], ['Sushi Go!', ['party']],
  ['Everdell', ['competitive']], ['Forbidden Island', ['coop']], ['Wavelength', ['party']],
];
const NEW_GAME = ['Cascadia', ['competitive']];
const toGame = ([name, categories], i) => ({ id: 'demo-' + i, name, categories });

// ── State (reset on every open) ──
let s = null;
function freshState() {
  return {
    page: 'profile',   // profile | shelf | end
    intro: true,       // welcome sheet on the profile
    tips: false,       // Dante's step-by-step tips
    added: false,      // Cascadia added to the shelf
    games: BASE_GAMES.map(toGame),
    shelfPage: 0,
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
  friends: "In your own account, this is where your game group lives.",
  themes: 'Legendary unlocks all 16 themes.',
  features: 'Game Features work the same in your own account.',
  settings: "Dante's settings stay as they are in the demo.",
  updates: "You're on the latest SideKick.",
};
const STEPS = ['Look around my profile', 'Add a game to my shelf', 'See what Legendary unlocks'];

// ── Bar, Dante, tips ──
function barHTML() {
  return '<div class="dt-bar"><span class="dt-tag">DEMO</span><span class="dt-bar-text">Dante’s account · nothing is saved</span>'
    + '<button type="button" class="dt-exit" data-act="exit">Exit</button></div>';
}
const danteImg = (cls) => '<span class="' + cls + '" aria-hidden="true"><img src="' + DANTE_IMG + '" alt=""></span>';
function coachHTML(label, text, nextAct, nextLabel) {
  return '<div class="dt-coach" role="status">' + danteImg('dt-coach-face')
    + '<div class="dt-coach-bubble"><span class="dt-coach-label">' + esc(label) + '</span><span class="dt-coach-text">' + esc(text) + '</span>'
    + '<span class="dt-coach-row"><button type="button" class="dt-coach-skip" data-act="tips-off">Hide tips</button>'
    + (nextAct ? '<button type="button" class="dt-coach-next" data-act="' + nextAct + '">' + esc(nextLabel || 'Next') + '</button>' : '')
    + '</span></div></div>';
}

// ── Profile (the real #screen-profile markup, with Dante's data) ──
function profileHTML() {
  const hot = s.tips && !s.intro;
  let h = '<div class="dt-page dt-profile">'
    + '<button type="button" class="sk-x dt-back" data-act="exit" aria-label="Leave the Tour">' + SVG.back + '</button>'
    + '<div class="screen-content-scaler">'
    + '<div class="profile-hero profile-hero-tap" style="width:min(23.75rem,92vw); margin-bottom:0.75rem;" role="button" tabindex="0" aria-label="Edit profile" data-act="note" data-v="Tapping your card opens Edit Profile.">'
    + '<div class="profile-avatar-ring"><div class="profile-avatar-inner"><img src="' + DANTE_IMG + '" alt="Dante"></div>'
    + '<span class="profile-edit-badge" aria-hidden="true">' + SVG.pencil + '</span></div>'
    + '<div class="profile-display-name">' + esc(DANTE.name) + '</div>'
    + '<div class="profile-badge dt-legend-badge"><span class="profile-badge-dot"></span><span>Legendary</span></div>'
    + '<div class="profile-hero-stats">'
    + '<div class="profile-hero-stat"><strong>' + DANTE.stats.played + '</strong><span>Games played</span></div>'
    + '<div class="profile-hero-stat"><strong>' + DANTE.stats.win + '</strong><span>Win rate</span></div>'
    + '<div class="profile-hero-stat"><strong>' + s.games.length + '</strong><span>In collection</span></div>'
    + '</div></div>'
    + '<div class="profile-menu" style="width:min(23.75rem,92vw); margin-bottom:0.75rem;">'
    + MENU.map(([key, label, icon]) => '<button type="button" class="profile-menu-item pm-row' + (hot && key === 'collection' ? ' dt-hot' : '') + '" data-act="menu" data-v="' + key + '">'
      + '<span class="pm-icon"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + icon + '</svg></span>'
      + '<span class="profile-menu-title">' + esc(label) + '</span></button>').join('')
    + '</div>'
    + '<div class="profile-footer" style="width:min(23.75rem,92vw);"><button type="button" class="profile-signout-link" data-act="note" data-v="This is Dante’s account, so there’s nothing to sign out of. Use Exit at the top.">Sign Out</button></div>'
    + '</div></div>';
  if (hot) h += coachHTML('STEP 1 OF ' + STEPS.length, 'This is my profile: my stats up top, everything else below. Tap My Collection to see my shelf.');
  if (s.intro) h += introHTML();
  return h;
}
function introHTML() {
  return '<div class="dt-sheet-back"></div>'
    + '<section class="dt-sheet" role="dialog" aria-labelledby="dt-hi">'
    + '<span class="dt-grip" aria-hidden="true"></span>'
    + '<div class="dt-hello">' + danteImg('dt-hello-face') + '<div><h2 id="dt-hi">Hi, I’m Dante!</h2><p>This is my real account. Tap anything you like. Nothing you do here is saved.</p></div></div>'
    + '<ol class="dt-steps">' + STEPS.map((t, i) => '<li><span>' + (i + 1) + '</span>' + esc(t) + '</li>').join('') + '</ol>'
    + '<div class="dt-two"><button type="button" class="dt-btn-ghost" data-act="look">Just look around</button><button type="button" class="dt-btn-gold" data-act="start">Show me</button></div>'
    + '<button type="button" class="dt-old" data-act="old-tour">Open the old Tour</button>'
    + '</section>';
}

// ── My Collection: Display Shelf (the real Library markup and cover art) ──
function shelfHTML() {
  const n = s.games.length;
  let h = '<div class="dt-page dt-shelf"><div class="lib-screen">'
    + '<header class="lib-head">'
    + '<button type="button" class="lib-icon sk-x dt-libback" data-act="to-profile" aria-label="Back">' + SVG.libBack + '</button>'
    + '<div class="lib-title"><h1>My Collection</h1><span>' + n + ' games</span></div>'
    + '<button type="button" class="lib-icon lib-icon-accent' + (s.tips && !s.added ? ' dt-hot-btn' : '') + '" data-act="add" aria-label="Add a game">' + SVG.plus + '</button>'
    + '</header>'
    + '<div class="lib-views" role="group" aria-label="View">'
    + '<button type="button" data-act="note" data-v="Find a Game filters your shelf by players and time. It works in your own account." aria-pressed="false">' + SVG.filters + '<span>Find a Game</span></button>'
    + '<button type="button" class="on" aria-pressed="true">' + SVG.grid + '<span>Display Shelf</span></button></div>'
    + '<div class="lib-listbar"><div class="lib-listchips" role="tablist" aria-label="Lists">'
    + '<button type="button" class="lib-listchip on" role="tab" aria-selected="true">All games <span>' + n + '</span></button>'
    + '<button type="button" class="lib-listchip" role="tab" aria-selected="false" data-act="note" data-v="Favorites and Top 10 are lists you make yourself.">Favorites <span>6</span></button>'
    + '<button type="button" class="lib-listchip" role="tab" aria-selected="false" data-act="note" data-v="Favorites and Top 10 are lists you make yourself.">Top 10 <span>10</span></button>'
    + '<span class="lib-listchips-end"></span></div>'
    + '<button type="button" class="lib-icon lib-icon-small" data-act="note" data-v="Sort by name, newest, most played and more." aria-label="Sort">' + SVG.sort + '</button></div>'
    + '<div class="lib-pager" id="dt-pager"></div><div class="lib-dots" id="dt-dots"></div><div class="lib-foot-space"></div>'
    + '</div></div>';
  if (s.tips) {
    h += s.added
      ? coachHTML('STEP 2 OF ' + STEPS.length, 'Cascadia is on my shelf, with its own cover. With Legendary, this is your shelf, on every device.', 'to-end', 'Next')
      : coachHTML('STEP 2 OF ' + STEPS.length, 'Tap + (top right) to add a game. In your own account you can scan the box, or a whole stack.');
  }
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
  const per = rows * cols;
  const pages = [];
  for (let i = 0; i < s.games.length; i += per) pages.push(s.games.slice(i, i + per));
  const tpl = 'grid-template-columns:repeat(' + cols + ',' + tileW.toFixed(1) + 'px);grid-auto-rows:' + tileH.toFixed(1) + 'px;gap:' + gap + 'px;padding:' + padY + 'px ' + padX + 'px;';
  pager.innerHTML = pages.map((pg, i) => '<div class="lib-page" style="' + tpl + '" aria-label="Page ' + (i + 1) + ' of ' + pages.length + '">'
    + pg.map(g => '<button type="button" class="lib-tile' + (g.isNew ? ' dt-new-tile lib-land' : '') + '" data-act="game" data-v="' + esc(g.name) + '" aria-label="' + esc(g.name) + '">'
      + coverHTML(g, { bare: true }) + (g.isNew ? '<span class="dt-new">NEW</span>' : '') + '</button>').join('')
    + '</div>').join('');
  fitCoverNames(pager);
  s.pageCount = pages.length;
  s.shelfPage = Math.min(s.shelfPage, pages.length - 1);
  pager.scrollLeft = s.shelfPage * pager.clientWidth;
  renderDots();
  pager.onscroll = () => {
    const p = Math.round(pager.scrollLeft / Math.max(1, pager.clientWidth));
    if (p !== s.shelfPage) { s.shelfPage = p; renderDots(); }
  };
}
function renderDots() {
  const dots = document.getElementById('dt-dots');
  if (!dots) return;
  if ((s.pageCount || 0) < 2) { dots.innerHTML = ''; return; }
  let h = '';
  for (let i = 0; i < s.pageCount; i++) h += '<button type="button" class="lib-dot' + (i === s.shelfPage ? ' on' : '') + '" data-act="page" data-v="' + i + '" aria-label="Page ' + (i + 1) + ' of ' + s.pageCount + '"></button>';
  dots.innerHTML = h;
}

// ── The end: what you tried → Go Legendary ──
function endHTML() {
  const tried = ['Looked around a Legendary profile', s.added ? 'Added a game to a shelf' : 'Saw a Display Shelf', 'Met Dante'];
  const plan = (k, label, price, sub, badge) => '<button type="button" role="radio" aria-checked="' + (s.plan === k) + '" class="dt-plan' + (s.plan === k ? ' on' : '') + '" data-act="plan" data-v="' + k + '">'
    + (badge ? '<span class="dt-plan-badge">' + badge + '</span>' : '')
    + '<span class="dt-plan-name">' + label + '</span><strong>' + price + '</strong><span class="dt-plan-sub">' + sub + '</span></button>';
  return '<div class="dt-page dt-end">'
    + '<button type="button" class="sk-x dt-back" data-act="to-shelf" aria-label="Back">' + SVG.back + '</button>'
    + '<div class="dt-end-in">'
    + '<div class="dt-hello">' + danteImg('dt-hello-face dt-big-face') + '<div><h2>That’s Legendary.</h2><p>Want this for your own games?</p></div></div>'
    + '<section class="dt-card" aria-label="What you tried"><span class="dt-card-label">YOU TRIED</span>'
    + tried.map(t => '<div class="dt-tried"><span class="dt-tick">' + SVG.check + '</span>' + esc(t) + '</div>').join('')
    + '<p class="dt-card-note">Your own shelf starts empty. Scan a stack of boxes and it fills in minutes.</p></section>'
    + '<div class="dt-plans" role="radiogroup" aria-label="Legendary plan">'
    + plan('year', 'Yearly', '$9<small> / year</small>', '75¢ a month · save 25%', 'BEST VALUE')
    + plan('month', 'Monthly', '$1<small> / month</small>', 'cancel anytime')
    + '</div>'
    + '<div class="dt-end-foot">'
    + '<button type="button" class="dt-btn-gold dt-cta" data-act="buy">Go Legendary · ' + PRICE[s.plan] + '</button>'
    + '<div class="dt-end-links"><button type="button" data-act="explore">Keep exploring</button><button type="button" data-act="exit">Not now</button></div>'
    + '</div></div></div>';
}

// ── Render + actions ──
function render() {
  const el = root();
  if (!el) return;
  const body = s.page === 'shelf' ? shelfHTML() : s.page === 'end' ? endHTML() : profileHTML();
  el.innerHTML = barHTML() + body;
  if (s.page === 'shelf') requestAnimationFrame(layoutShelf);
}
function go(page) { s.page = page; render(); haptic(5); }

function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !root().contains(b)) return;
  const act = b.dataset.act, v = b.dataset.v;
  switch (act) {
    case 'exit': closeDemoTour(); break;
    case 'old-tour': closeDemoTour(); if (oldOpenSidekickInfo) oldOpenSidekickInfo(); break;
    case 'start': s.intro = false; s.tips = true; render(); haptic(10); break;
    case 'look': s.intro = false; s.tips = false; render(); haptic(5); break;
    case 'tips-off': s.tips = false; render(); break;
    case 'note': toast(v); haptic(5); break;
    case 'menu':
      if (v === 'collection') go('shelf');
      else { toast(MENU_NOTE[v] || ''); haptic(5); }
      break;
    case 'to-profile': go('profile'); break;
    case 'to-shelf': go('shelf'); break;
    case 'to-end': go('end'); break;
    case 'explore': s.tips = false; go('profile'); break;
    case 'add':
      if (s.added) { toast('In your own account, + opens Add a game: search, scan a box or scan a stack.'); break; }
      s.added = true;
      s.games.unshift({ ...toGame(NEW_GAME, 99), isNew: true });
      s.shelfPage = 0;
      render();
      haptic(15);
      break;
    case 'game': toast('In your own account, this opens ' + v + '’s page: plays, lists, Play this tonight.'); haptic(5); break;
    case 'page': {
      const pager = document.getElementById('dt-pager');
      s.shelfPage = Number(v) || 0;
      if (pager) pager.scrollTo({ left: s.shelfPage * pager.clientWidth, behavior: 'smooth' });
      renderDots();
      break;
    }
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
  if (s.intro) { closeDemoTour(); return; }
  if (s.page === 'end') go('shelf');
  else if (s.page === 'shelf') go('profile');
  else closeDemoTour();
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
    window.addEventListener('resize', () => { if (s && s.page === 'shelf') layoutShelf(); });
  }
  s = freshState();
  render();
  el.classList.add('show');
  document.body.classList.add('dt-open');
  haptic(5);
}
export function closeDemoTour() {
  const el = root();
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
