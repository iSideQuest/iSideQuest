// library.js — the Library: one place for a player's board game collection.
// Browse (Tonight filters) and Shelf (covers only) show whole covers in
// pages you swipe between; covers are generated from the game's details
// unless the owner picks their own photo. Uses the existing collection
// store, game database search, barcode scanner and editor; see MODULES.md.
import { collectionState, loadCollection, saveCollectionRecord, deleteCollectionRecord } from './collection-store.js?v=353';
import { loadGameDatabase } from './collection-discovery.js?v=353';
import { haptic } from './haptics.js';

// ── Cover design ──
const COVER_COLORS = [
  ['#2d6b58', 'Forest'], ['#1d5f7a', 'Lagoon'], ['#24508f', 'Cobalt'], ['#5a3c8c', 'Violet'],
  ['#8a1f33', 'Garnet'], ['#a4502a', 'Rust'], ['#7a6a14', 'Brass'], ['#4b3a5e', 'Dusk'],
];
const COVER_PATTERNS = {
  stripes: 'repeating-linear-gradient(135deg, rgba(255,255,255,0.09) 0 10px, transparent 10px 24px)',
  circles: 'radial-gradient(circle at 78% 22%, rgba(255,255,255,0.16) 0 26%, transparent 26.5%), radial-gradient(circle at 98% 48%, rgba(255,255,255,0.10) 0 34%, transparent 34.5%)',
  dots: 'radial-gradient(rgba(255,255,255,0.18) 2px, transparent 2.6px) 0 0 / 14px 14px',
  grid: 'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px) 0 0 / 18px 18px, linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px) 0 0 / 18px 18px',
};
const PATTERN_FOR_TYPE = { coop: 'circles', party: 'dots', teams: 'grid', solo: 'grid', competitive: 'stripes', '': 'stripes' };
const TYPE_LABEL = { coop: 'Co-op', party: 'Party', teams: 'Teams', solo: 'Solo', competitive: 'Versus', '': '' };
const CATS = [['coop', 'Co-op'], ['competitive', 'Competitive'], ['teams', 'Teams'], ['solo', 'Solo'], ['party', 'Party']];
const MECHS = [['engine-building', 'Engine building'], ['deck-builder', 'Deck building'], ['drafting', 'Drafting'], ['worker-placement', 'Worker placement'], ['area-control', 'Area control'], ['card-game', 'Card game'], ['dice', 'Dice'], ['deduction', 'Deduction']];

function hashName(name) {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}
function gameType(g) {
  const c = g.categories || [];
  if (c.includes('coop')) return 'coop';
  if (c.includes('party')) return 'party';
  if (c.includes('teams')) return 'teams';
  if (c.includes('competitive')) return 'competitive';
  if (c.includes('solo')) return 'solo';
  return '';
}
// "40-70 min" → {min:40,max:70}; "2 hours" → {min:120,max:120}
function parseTime(t) {
  const s = String(t || '').toLowerCase();
  const nums = (s.match(/\d+(\.\d+)?/g) || []).map(Number);
  if (!nums.length) return null;
  const mult = /h(ou)?r/.test(s) && !/min/.test(s) ? 60 : 1;
  return { min: nums[0] * mult, max: nums[nums.length - 1] * mult };
}
function timeLabel(g) {
  const t = parseTime(g.playTime);
  if (!t) return '';
  const f = m => m > 60 && m % 30 === 0 ? (m / 60) + 'h' : m + 'm';
  if (t.min === t.max) return t.max === 60 ? '1h' : f(t.max);
  // Hours only when both ends are whole or half hours above an hour: 60–120 → 1–2h
  if (t.min >= 60 && t.min % 30 === 0 && t.max % 30 === 0) return (t.min / 60) + '–' + (t.max / 60) + 'h';
  return t.min + '–' + t.max + 'm';
}
function playersLabel(g) {
  const a = g.minPlayers || 0, b = g.maxPlayers || a;
  if (!a && !b) return '';
  return a === b ? a + 'p' : a + '–' + b + 'p';
}
function coverColor(g) { return g.coverColor || COVER_COLORS[hashName(g.name) % COVER_COLORS.length][0]; }
function coverPattern(g) { return g.coverPattern && COVER_PATTERNS[g.coverPattern] ? g.coverPattern : PATTERN_FOR_TYPE[gameType(g)]; }
// A photo shows when the owner chose it, or for older games that already had one.
function usesPhoto(g) { return !!g.photo && g.coverMode !== 'designed'; }

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function coverHTML(g, opts = {}) {
  const type = gameType(g);
  const chips = [playersLabel(g), timeLabel(g)].filter(Boolean).map(x => '<span class="lib-chip">' + esc(x) + '</span>').join('');
  const cls = 'lib-cover' + (opts.big ? ' lib-cover-big' : '') + (opts.picked ? ' lib-picked' : '');
  if (usesPhoto(g)) {
    return '<div class="' + cls + ' lib-cover-photo"><img src="' + esc(g.photo) + '" alt=""><div class="lib-cover-shade"></div>'
      + '<span class="lib-cover-name">' + esc(g.name) + '</span><div class="lib-chips">' + chips + '</div></div>';
  }
  const bg = COVER_PATTERNS[coverPattern(g)] + ', ' + coverColor(g);
  return '<div class="' + cls + '" style="background:' + bg + '">'
    + '<span class="lib-cover-type">' + esc(TYPE_LABEL[type]) + '</span>'
    + '<span class="lib-cover-name">' + esc(g.name) + '</span><div class="lib-chips">' + chips + '</div></div>';
}

// ── State ──
const st = {
  open: false, view: 'browse', page: 0,
  players: 0, time: 0, type: 'all', search: '', searching: false,
  cats: new Set(), mechs: new Set(), favorites: false,
  picked: null, gameId: null,
  add: null, // { step:'search'|'confirm'|'done', query, results, draft, coverMode }
  edit: null, // { id, draft, error }
  filtersOpen: false,
};
const PREF_KEY = 'sk_library_view';

function games() { return collectionState.games || []; }
function filtered() {
  const all = games();
  if (st.view === 'shelf') return all;
  const q = st.search.trim().toLowerCase();
  let list = all.filter(g => {
    if (q && !String(g.name || '').toLowerCase().includes(q)) return false;
    if (st.players) {
      const a = g.minPlayers || 1, b = g.maxPlayers || a;
      if (st.players >= 6 ? b < 6 : (st.players < a || st.players > b)) return false;
    }
    if (st.time) { const t = parseTime(g.playTime); if (t && t.max > st.time) return false; }
    if (st.type !== 'all') { const ty = gameType(g); if (st.type === 'competitive' ? !(ty === 'competitive' || ty === '') : ty !== st.type) return false; }
    if (st.cats.size && ![...st.cats].some(c => (g.categories || []).includes(c))) return false;
    if (st.mechs.size && ![...st.mechs].some(m => (g.mechanics || []).includes(m))) return false;
    if (st.favorites && !((g.rating || 0) >= 8)) return false;
    return true;
  });
  if (st.picked) list = list.slice().sort((a, b) => (b.id === st.picked) - (a.id === st.picked));
  return list;
}
function moreFilterCount() { return st.cats.size + st.mechs.size + (st.favorites ? 1 : 0); }

// ── Rendering ──
function root() { return document.getElementById('library'); }
const ICON = {
  back: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  search: '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  plus: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  filters: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>',
  grid: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
  close: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  die: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/></svg>',
  barcode: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7V5a1 1 0 011-1h2M17 4h2a1 1 0 011 1v2M20 17v2a1 1 0 01-1 1h-2M7 20H5a1 1 0 01-1-1v-2M8 8v8M11 8v8M14 8v8M17 8v8"/></svg>',
  pencil: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  camera: '<svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  gallery: '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg>',
  paste: '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h4"/></svg>',
  check: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L19 7"/></svg>',
};
function pills(list, current, act) {
  return list.map(([v, l]) => '<button class="lib-pill' + (current === v ? ' on' : '') + '" aria-pressed="' + (current === v) + '" data-act="' + act + '" data-v="' + v + '">' + l + '</button>').join('');
}

function render() {
  const el = root();
  if (!el) return;
  if (st.edit) { el.innerHTML = renderEditor(); afterEditor(); return; }
  if (st.add) { el.innerHTML = renderAdd(); afterAdd(); return; }
  if (st.gameId) { el.innerHTML = renderGame(); return; }
  const shelf = st.view === 'shelf';
  const all = games();
  const list = filtered();
  let h = '<div class="lib-screen">';
  h += '<header class="lib-head">'
    + '<button class="lib-icon" data-act="close" aria-label="Back">' + ICON.back + '</button>';
  if (st.searching && !shelf) {
    h += '<label class="lib-search"><span class="lib-sr">Search your games</span>' + ICON.search
      + '<input id="lib-search-input" type="search" placeholder="Search your games" value="' + esc(st.search) + '" autocomplete="off"></label>'
      + '<button class="lib-icon" data-act="search-close" aria-label="Close search">' + ICON.close + '</button>';
  } else {
    h += '<div class="lib-title"><h1>' + (shelf ? 'My Shelf' : 'Library') + '</h1><span>' + all.length + (all.length === 1 ? ' game' : ' games') + '</span></div>';
    if (!shelf) h += '<button class="lib-icon" data-act="search" aria-label="Search your games">' + ICON.search + '</button>';
    h += '<button class="lib-icon lib-icon-accent" data-act="add" aria-label="Add a game">' + ICON.plus + '</button>';
    h += '<div class="lib-toggle" role="group" aria-label="View">'
      + '<button data-act="view" data-v="browse" aria-label="Browse with filters" aria-pressed="' + !shelf + '" class="' + (shelf ? '' : 'on') + '">' + ICON.filters + '</button>'
      + '<button data-act="view" data-v="shelf" aria-label="Shelf, covers only" aria-pressed="' + shelf + '" class="' + (shelf ? 'on' : '') + '">' + ICON.grid + '</button></div>';
  }
  h += '</header>';
  if (!shelf) {
    h += '<section class="lib-tonight" aria-label="Tonight filters">'
      + '<div class="lib-row"><span>Players</span><div>' + pills([[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6+']], st.players, 'players') + '</div></div>'
      + '<div class="lib-row"><span>Time</span><div>' + pills([[0, 'Any'], [30, '30m'], [60, '1h'], [120, '2h']], st.time, 'time') + '</div></div>'
      + '<div class="lib-row"><span>Type</span><div>' + pills([['all', 'All'], ['coop', 'Co-op'], ['competitive', 'Versus'], ['party', 'Party']], st.type, 'type') + '</div></div>'
      + '</section>';
    const more = moreFilterCount();
    h += '<div class="lib-fit"><span>' + (list.length === all.length ? (all.length ? 'All ' + all.length + ' games' : '') : list.length + ' of ' + all.length + ' fit tonight') + '</span>'
      + '<button data-act="clear">Clear</button><button data-act="filters">More filters' + (more ? ' (' + more + ')' : '') + '</button></div>';
  }
  h += '<div class="lib-pager" id="lib-pager"></div><div class="lib-dots" id="lib-dots"></div>';
  if (!shelf) h += '<div class="lib-foot"><button class="lib-pick" data-act="pick">' + ICON.die + '<span>' + (st.picked ? 'Tonight: ' + esc((all.find(g => g.id === st.picked) || {}).name || '') : 'Pick one for us') + '</span></button></div>';
  else h += '<div class="lib-foot-space"></div>';
  h += '</div>';
  if (st.filtersOpen) h += renderFilters(list.length);
  el.innerHTML = h;
  layoutPages();
  const input = document.getElementById('lib-search-input');
  if (input && st.searching) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
}

// Whole covers only: work out how many fit on one page, then build pages.
let pageCount = 0;
let pagerObserver = null, observedPager = null, lastPagerSize = '';
function watchPager(pager) {
  if (typeof ResizeObserver === 'undefined' || observedPager === pager) return;
  if (pagerObserver) pagerObserver.disconnect();
  observedPager = pager;
  lastPagerSize = pager.clientWidth + 'x' + pager.clientHeight;
  pagerObserver = new ResizeObserver(() => {
    const size = pager.clientWidth + 'x' + pager.clientHeight;
    if (size === lastPagerSize || !document.body.contains(pager)) return;
    lastPagerSize = size;
    layoutPages();
  });
  pagerObserver.observe(pager);
}
function layoutPages() {
  const pager = document.getElementById('lib-pager');
  if (!pager) return;
  const list = filtered();
  const all = games();
  if (!list.length) {
    watchPager(pager);
    pageCount = 0;
    pager.innerHTML = all.length
      ? '<div class="lib-empty"><strong>Nothing fits tonight</strong><span>Try fewer filters, or a longer time.</span><button data-act="clear">Clear filters</button></div>'
      : '<div class="lib-empty"><strong>Your shelf is empty</strong><span>Add your first game and it gets its own cover.</span><button data-act="add">Add a game</button></div>';
    renderDots();
    return;
  }
  const W = pager.clientWidth, H = pager.clientHeight;
  if (!W || !H) return; // not laid out yet; the resize observer calls again
  // Same page on every device: 2 columns x 3 rows, covers stretched to fill.
  // Only a very short screen (e.g. a phone on its side) drops to fewer rows.
  const padX = 20, padY = 4, gap = 10, cols = 2, minTileH = 84;
  const rows = Math.max(1, Math.min(3, Math.floor((H - padY * 2 + gap) / (minTileH + gap))));
  const tileW = (W - padX * 2 - gap * (cols - 1)) / cols;
  const tileH = (H - padY * 2 - gap * (rows - 1)) / rows;
  const perPage = rows * cols;
  const pages = [];
  for (let i = 0; i < list.length; i += perPage) pages.push(list.slice(i, i + perPage));
  pageCount = pages.length;
  const tpl = 'grid-template-columns:repeat(' + cols + ',' + tileW.toFixed(1) + 'px);grid-auto-rows:' + tileH.toFixed(1) + 'px;gap:' + gap + 'px;padding:' + padY + 'px ' + padX + 'px;';
  watchPager(pager);
  pager.innerHTML = pages.map((pg, i) => '<div class="lib-page" style="' + tpl + '" aria-label="Page ' + (i + 1) + ' of ' + pages.length + '">'
    + pg.map(g => '<button class="lib-tile" data-act="game" data-id="' + esc(g.id) + '" aria-label="' + esc(g.name) + '">' + coverHTML(g, { picked: g.id === st.picked }) + '</button>').join('')
    + '</div>').join('');
  st.page = Math.min(st.page, pages.length - 1);
  pager.scrollLeft = st.page * pager.clientWidth;
  renderDots();
}
function renderDots() {
  const dots = document.getElementById('lib-dots');
  if (!dots) return;
  if (pageCount < 2) { dots.innerHTML = ''; return; }
  let h = '';
  for (let i = 0; i < pageCount; i++) h += '<button class="lib-dot' + (i === st.page ? ' on' : '') + '" data-act="page" data-v="' + i + '" aria-label="Page ' + (i + 1) + ' of ' + pageCount + '"' + (i === st.page ? ' aria-current="true"' : '') + '></button>';
  dots.innerHTML = h;
}
function goToPage(i, smooth) {
  const pager = document.getElementById('lib-pager');
  st.page = Math.max(0, Math.min(i, pageCount - 1));
  if (pager) pager.scrollTo({ left: st.page * pager.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
  renderDots();
}

function renderFilters(count) {
  const chip = (on, act, v, label) => '<button class="lib-pill lib-pill-wide' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-act="' + act + '" data-v="' + v + '">' + label + '</button>';
  return '<div class="lib-sheet-back" data-act="filters-close"></div>'
    + '<section class="lib-sheet" role="dialog" aria-modal="true" aria-label="More filters"><div class="lib-grip"></div>'
    + '<div class="lib-sheet-head"><h2>More filters</h2><button data-act="filters-reset">Reset</button></div>'
    + '<h3>How you play</h3><div class="lib-wrap">' + CATS.map(([v, l]) => chip(st.cats.has(v), 'cat', v, l)).join('') + '</div>'
    + '<h3>Style of game</h3><div class="lib-wrap">' + MECHS.map(([v, l]) => chip(st.mechs.has(v), 'mech', v, l)).join('') + '</div>'
    + '<h3>Show only</h3><div class="lib-wrap">' + chip(st.favorites, 'fav', '1', 'Favorites (4+ stars)') + '</div>'
    + '<button class="lib-primary" data-act="filters-close">' + (count === 1 ? 'Show 1 game' : 'Show ' + count + ' games') + '</button></section>';
}

function renderGame() {
  const g = games().find(x => x.id === st.gameId);
  if (!g) { st.gameId = null; return ''; }
  const photoMode = usesPhoto(g);
  const tags = (g.categories || []).map(c => (CATS.find(x => x[0] === c) || [0, c])[1])
    .concat((g.mechanics || []).map(m => (MECHS.find(x => x[0] === m) || [0, m])[1]));
  let h = '<div class="lib-screen lib-slide">';
  h += '<header class="lib-head"><button class="lib-icon" data-act="game-back" aria-label="Back to Library">' + ICON.back + '</button><div class="lib-title"></div>'
    + '<button class="lib-text-btn" data-act="edit">Edit</button></header>';
  h += '<div class="lib-game-scroll">';
  h += '<div class="lib-game-top">' + coverHTML(g, { big: true })
    + '<div class="lib-game-info"><h1>' + esc(g.name) + '</h1>' + ratingHTML(starsOf(g), 'game', true)
    + (tags.length ? '<div class="lib-tags">' + tags.slice(0, 4).map(t => '<span>' + esc(t) + '</span>').join('') + '</div>' : '') + '</div></div>';
  h += '<section class="lib-card"><div class="lib-seg">'
    + '<button class="' + (photoMode ? '' : 'on') + '" data-act="cover-mode" data-v="designed">Designed cover</button>'
    + '<button class="' + (photoMode ? 'on' : '') + '" data-act="cover-mode" data-v="photo">My photo</button></div>';
  if (!photoMode) {
    h += '<div class="lib-swatch-row"><span>Color</span><div>' + COVER_COLORS.map(([c, l]) => '<button class="lib-swatch' + (coverColor(g) === c ? ' on' : '') + '" style="background:' + c + '" data-act="cover-color" data-v="' + c + '" aria-label="' + l + '"></button>').join('') + '</div></div>';
    h += '<div class="lib-swatch-row"><span>Pattern</span><div>' + Object.keys(COVER_PATTERNS).map(k => '<button class="lib-swatch lib-swatch-wide' + (coverPattern(g) === k ? ' on' : '') + '" style="background:' + COVER_PATTERNS[k] + ', ' + coverColor(g) + '" data-act="cover-pattern" data-v="' + k + '" aria-label="' + k + ' pattern"></button>').join('') + '</div></div>';
  } else {
    h += '<p class="lib-note">Your photo is used everywhere this game appears. <button class="lib-link" data-act="edit">Change photo</button></p>';
  }
  h += '</section>';
  h += '<div class="lib-stats">'
    + '<div><span>Players</span><strong>' + esc(playersLabel(g).replace('p', '') || '–') + '</strong></div>'
    + '<div><span>Time</span><strong>' + esc(timeLabel(g) || '–') + '</strong></div>'
    + '<div><span>Type</span><strong>' + esc(TYPE_LABEL[gameType(g)] || '–') + '</strong></div></div>';
  if (g.notes) h += '<section class="lib-card"><span class="lib-label">Your notes</span><p class="lib-notes">' + esc(g.notes) + '</p></section>';
  h += '<button class="lib-danger" data-act="remove">Remove from my collection</button>';
  h += '</div></div>';
  return h;
}

function renderAdd() {
  const a = st.add;
  let h = '<div class="lib-screen lib-slide">';
  const heading = a.step === 'search' ? 'Add a game' : a.step === 'confirm' ? 'Looks right?' : 'Added';
  h += '<header class="lib-head">'
    + (a.step === 'confirm' ? '<button class="lib-icon" data-act="add-back" aria-label="Back to search">' + ICON.back + '</button>' : '')
    + '<div class="lib-title"><h1>' + heading + '</h1></div><button class="lib-icon" data-act="add-close" aria-label="Close">' + ICON.close + '</button></header>';
  if (a.step === 'search') {
    h += '<div class="lib-add">'
      + '<label class="lib-search lib-search-big"><span class="lib-sr">Game name</span>' + ICON.search + '<input id="lib-add-input" type="search" placeholder="Type a game’s name" value="' + esc(a.query) + '" autocomplete="off"></label>'
      + '<div class="lib-two"><button class="lib-option" data-act="scan">' + ICON.barcode + 'Scan barcode</button><button class="lib-option" data-act="by-hand">' + ICON.pencil + 'Add by hand</button></div>'
      + '<span class="lib-label" id="lib-add-label"></span><div class="lib-results" id="lib-add-results"></div></div>';
  } else if (a.step === 'confirm') {
    const d = a.draft;
    h += '<div class="lib-add"><div class="lib-center">' + (a.coverMode === 'photo'
      ? '<button class="lib-photo-drop" data-act="add-photo">' + ICON.camera + '<span>You can add a photo of your box right after adding</span></button>'
      : coverHTML(d, { big: true })) + '</div>'
      + '<div class="lib-seg"><button class="' + (a.coverMode === 'photo' ? '' : 'on') + '" data-act="add-cover" data-v="designed">Designed cover</button><button class="' + (a.coverMode === 'photo' ? 'on' : '') + '" data-act="add-cover" data-v="photo">My photo</button></div>';
    if (a.coverMode !== 'photo') h += '<div class="lib-swatches-center">' + COVER_COLORS.slice(0, 6).map(([c, l]) => '<button class="lib-swatch' + (coverColor(d) === c ? ' on' : '') + '" style="background:' + c + '" data-act="add-color" data-v="' + c + '" aria-label="' + l + '"></button>').join('') + '</div>';
    h += '<div class="lib-stats"><div><span>Players</span><strong>' + esc(playersLabel(d).replace('p', '') || '–') + '</strong></div><div><span>Time</span><strong>' + esc(timeLabel(d) || '–') + '</strong></div><div><span>Type</span><strong>' + esc(TYPE_LABEL[gameType(d)] || '–') + '</strong></div></div>'
      + '<p class="lib-note lib-center-text">You can change any detail later from the game’s page.</p><div class="lib-grow"></div>'
      + '<button class="lib-primary" data-act="add-save">Add to my shelf</button></div>';
  } else {
    const d = a.draft;
    h += '<div class="lib-add lib-done"><div class="lib-land">' + coverHTML(d, { big: true }) + '<span class="lib-badge">' + ICON.check + '</span></div>'
      + '<strong class="lib-done-title">' + esc(d.name) + ' is on your shelf</strong><span class="lib-note">That makes ' + games().length + ' games in your collection.</span><div class="lib-grow"></div>'
      + '<div class="lib-two"><button class="lib-secondary" data-act="add-again">Add another</button><button class="lib-primary" data-act="add-shelf">See my shelf</button></div></div>';
  }
  return h + '</div>';
}

// Search results are rendered on their own so typing never rebuilds the input.
let dbCache = null;
async function renderAddResults() {
  const a = st.add;
  if (!a || a.step !== 'search') return;
  const box = document.getElementById('lib-add-results'), label = document.getElementById('lib-add-label');
  if (!box) return;
  if (!dbCache) { try { dbCache = await loadGameDatabase(); } catch { dbCache = []; } }
  const q = a.query.trim().toLowerCase();
  const owned = new Set(games().map(g => String(g.name || '').toLowerCase()));
  let list = dbCache || [];
  if (q) list = list.filter(g => String(g.name || '').toLowerCase().includes(q))
    .sort((x, y) => (String(x.name).toLowerCase().startsWith(q) ? 0 : 1) - (String(y.name).toLowerCase().startsWith(q) ? 0 : 1));
  list = list.slice(0, 30);
  if (label) label.textContent = !q ? (list.length ? 'Games you might have' : '') : (list.length ? list.length + (list.length === 30 ? '+' : '') + ' matches' : 'No matches. Try Add by hand.');
  box.innerHTML = list.map(g => {
    const draft = draftFromDb(g);
    const isOwned = owned.has(String(g.name || '').toLowerCase());
    const meta = [playersLabel(draft), timeLabel(draft), TYPE_LABEL[gameType(draft)]].filter(Boolean).join(' · ');
    return '<button class="lib-result" data-act="add-pick" data-id="' + esc(g.id) + '"' + (isOwned ? ' aria-disabled="true"' : '') + '>'
      + '<span class="lib-mini" style="background:' + COVER_PATTERNS[coverPattern(draft)] + ', ' + coverColor(draft) + '"></span>'
      + '<span class="lib-result-text"><strong>' + esc(g.name) + '</strong><span>' + esc(meta) + '</span></span>'
      + (isOwned ? '<span class="lib-owned">On shelf</span>' : '<span class="lib-result-add">' + ICON.plus + '</span>') + '</button>';
  }).join('');
}
function afterAdd() {
  const input = document.getElementById('lib-add-input');
  if (input) {
    input.addEventListener('input', () => { st.add.query = input.value; renderAddResults(); });
    if (!st.add.query) setTimeout(() => input.focus(), 50);
  }
  renderAddResults();
}
// Game database entry → collection record (same mapping the editor uses)
function draftFromDb(g) {
  const catMap = { 'cooperative': 'coop', 'co-op': 'coop', 'competitive': 'competitive', 'party': 'party', 'solo': 'solo', 'teams': 'teams' };
  const mechMap = { 'deck-building': 'deck-builder', 'deck builder': 'deck-builder', 'worker-placement': 'worker-placement', 'worker placement': 'worker-placement', 'area-control': 'area-control', 'area control': 'area-control', 'drafting': 'drafting', 'card-game': 'card-game', 'card game': 'card-game', 'dice': 'dice', 'engine-building': 'engine-building', 'engine building': 'engine-building', 'deduction': 'deduction' };
  const cats = new Set(), mechs = new Set();
  (g.categories || []).forEach(c => { const k = String(c).toLowerCase(); if (catMap[k]) cats.add(catMap[k]); if (mechMap[k]) mechs.add(mechMap[k]); });
  return {
    name: g.name || 'New game', minPlayers: g.minPlayers || 2, maxPlayers: g.maxPlayers || g.minPlayers || 4,
    playTime: g.playTime || '', notes: '', categories: [...cats], mechanics: [...mechs], rating: 0,
    ...(g.upc ? { upc: String(g.upc) } : {}),
  };
}

// ── Opening, closing and data ──
let hooked = false;
function hookEditor() {
  if (hooked) return;
  hooked = true;
  // Barcode matches and database picks land on the Library's confirm step.
  const origAdd = window.addGameFromDatabase;
  window.addGameFromDatabase = function(game) {
    if (st.open && st.add) { startConfirm(draftFromDb(game || {})); return; }
    return origAdd && origAdd.apply(this, arguments);
  };
  const origDetail = window.openCollectionDetail;
  window.openCollectionDetail = function(id) {
    if (st.open) { st.add = null; st.gameId = id; render(); return; }
    return origDetail && origDetail.apply(this, arguments);
  };
  const origEdit = window.openCollectionEdit;
  window.openCollectionEdit = function(id) {
    if (st.open) { openEditor(id || null); return; }
    return origEdit && origEdit.apply(this, arguments);
  };
  // After the old editor saves or closes, refresh whatever the Library shows.
  const origClose = window.closeCollectionEdit;
  window.closeCollectionEdit = function() {
    const r = origClose && origClose.apply(this, arguments);
    if (st.open) {
      if (st.add) st.add = null;
      render();
    }
    return r;
  };
}

// Loot Shelf kept its own list on this device. Bring those games into the
// synced collection once (matching by name), leaving the old list untouched.
async function migrateLootShelf() {
  try {
    if (localStorage.getItem('sk_loot_migrated') === '1') return;
    const loot = JSON.parse(localStorage.getItem('sk_loot_shelf') || '[]');
    const have = new Set(games().map(g => String(g.name || '').trim().toLowerCase()));
    for (const item of loot) {
      const name = String(item && item.name || '').trim();
      if (!name || have.has(name.toLowerCase())) continue;
      const game = { id: 'cg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8), name, minPlayers: 2, maxPlayers: 4, playTime: '', notes: '', categories: [], mechanics: [], rating: item.rating || 0, addedAt: item.createdAt || Date.now() };
      if (item.photo) game.photo = item.photo;
      await saveCollectionRecord(game, item.photo || '');
      have.add(name.toLowerCase());
    }
    localStorage.setItem('sk_loot_migrated', '1');
  } catch (e) { console.warn('[Library] Loot Shelf import skipped', e); }
}

let returnFocus = null;
export async function openLibrary() {
  hookEditor();
  returnFocus = document.activeElement;
  const el = root();
  if (!el) return;
  try { st.view = localStorage.getItem(PREF_KEY) === 'shelf' ? 'shelf' : 'browse'; } catch {}
  st.open = true; st.gameId = null; st.add = null; st.edit = null; st.filtersOpen = false; st.page = 0; st.picked = null;
  el.classList.add('show');
  el.setAttribute('aria-hidden', 'false');
  document.body.classList.add('lib-open');
  el.innerHTML = '<div class="lib-screen"><div class="lib-loading">Loading your games…</div></div>';
  try { await loadCollection(); } catch {}
  await migrateLootShelf();
  render();
}
export function closeLibrary() {
  const el = root();
  st.open = false;
  if (el) { el.classList.remove('show'); el.setAttribute('aria-hidden', 'true'); el.innerHTML = ''; }
  document.body.classList.remove('lib-open');
  if (returnFocus && returnFocus.focus) try { returnFocus.focus(); } catch {}
}
function startAdd() { st.add = { step: 'search', query: '', draft: null, coverMode: 'designed' }; render(); }
function startConfirm(draft) { st.add = st.add || { query: '' }; st.add.step = 'confirm'; st.add.draft = draft; st.add.coverMode = 'designed'; render(); }

async function updateGame(id, patch) {
  const g = games().find(x => x.id === id);
  if (!g) return;
  const next = Object.assign({}, g, patch);
  const err = await saveCollectionRecord(next, next.photo || '');
  if (err && window.showAlert) window.showAlert('Could not sync this change to your account. It is saved on this device only.');
}

// ── Rating: 5 stars in half steps; stored on the collection's 0–10 scale ──
function starsOf(g) { return Math.round(Math.max(0, Math.min(10, Number(g && g.rating) || 0))) / 2; }
const STAR_PATH = 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z';
function ratingStarsInner(v) {
  let h = '';
  for (let i = 1; i <= 5; i++) {
    const fill = Math.max(0, Math.min(1, v - (i - 1)));
    h += '<span class="lib-rstar"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + STAR_PATH + '"/></svg>'
      + '<span class="lib-rstar-fill" style="width:' + (fill * 100) + '%"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + STAR_PATH + '"/></svg></span></span>';
  }
  return h;
}
function ratingText(v) { return v ? (v % 1 ? v.toFixed(1) : String(v)) + ' / 5' : 'No rating'; }
// Swipe or tap across the stars; every half-star change gives a small buzz.
function ratingHTML(v, target, compact) {
  return '<div class="lib-rating' + (compact ? ' lib-rating-compact' : '') + '" data-rating-for="' + target + '" data-value="' + v + '" role="slider" tabindex="0"'
    + ' aria-label="Your rating" aria-valuemin="0" aria-valuemax="5" aria-valuenow="' + v + '" aria-valuetext="' + ratingText(v) + '">'
    + '<div class="lib-rating-stars">' + ratingStarsInner(v) + '</div><span class="lib-rating-num">' + ratingText(v) + '</span></div>';
}
function setRatingDisplay(el, v) {
  el.setAttribute('data-value', v);
  el.setAttribute('aria-valuenow', v);
  el.setAttribute('aria-valuetext', ratingText(v));
  el.querySelector('.lib-rating-stars').innerHTML = ratingStarsInner(v);
  el.querySelector('.lib-rating-num').textContent = ratingText(v);
}
let ratingDrag = null;
function ratingValueAt(el, clientX) {
  const r = el.querySelector('.lib-rating-stars').getBoundingClientRect();
  if (!r.width) return Number(el.getAttribute('data-value')) || 0;
  const x = Math.min(Math.max(0, clientX - r.left), r.width);
  return Math.round(x / r.width * 10) / 2; // 0, 0.5 … 5
}
function ratingMove(el, clientX) {
  const v = ratingValueAt(el, clientX);
  if (v !== Number(el.getAttribute('data-value'))) {
    setRatingDisplay(el, v);
    try { haptic(8); } catch {}
  }
}
async function ratingCommit(el) {
  const v = Number(el.getAttribute('data-value')) || 0;
  if (el.getAttribute('data-rating-for') === 'editor') { if (st.edit) st.edit.draft.rating = v * 2; return; }
  if (st.gameId) await updateGame(st.gameId, { rating: v * 2 });
}
function onRatingDown(e) {
  const el = e.target.closest && e.target.closest('.lib-rating');
  if (!el || !root().contains(el)) return;
  e.preventDefault();
  ratingDrag = { el, id: e.pointerId };
  try { el.setPointerCapture(e.pointerId); } catch {}
  ratingMove(el, e.clientX);
}
function onRatingMove(e) { if (ratingDrag && e.pointerId === ratingDrag.id) ratingMove(ratingDrag.el, e.clientX); }
function onRatingUp(e) {
  if (!ratingDrag || e.pointerId !== ratingDrag.id) return;
  const el = ratingDrag.el; ratingDrag = null;
  ratingCommit(el);
}
function onRatingKey(e) {
  const el = e.target.closest && e.target.closest('.lib-rating');
  if (!el) return false;
  const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.5 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.5 : 0;
  if (!step) return false;
  e.preventDefault();
  const v = Math.max(0, Math.min(5, (Number(el.getAttribute('data-value')) || 0) + step));
  setRatingDisplay(el, v);
  try { haptic(8); } catch {}
  ratingCommit(el);
  return true;
}

// ── Editor: add by hand, edit a game, change its photo ──
function openEditor(id, opts) {
  const g = id ? games().find(x => x.id === id) : null;
  const draft = g ? JSON.parse(JSON.stringify(g)) : { name: '', minPlayers: 2, maxPlayers: 4, playTime: '', notes: '', categories: [], mechanics: [], rating: 0 };
  if (!draft.coverMode) draft.coverMode = draft.photo ? 'photo' : 'designed';
  if (opts && opts.coverMode) draft.coverMode = opts.coverMode;
  st.edit = { id: id || null, draft, error: '', fromAdd: !!st.add };
  render();
}
function editorCoverPreview(d) {
  const show = Object.assign({}, d, { name: d.name || 'Your game' });
  if (d.coverMode === 'photo' && !d.photo) show.coverMode = 'designed';
  if (d.coverMode !== 'photo') { show.coverMode = 'designed'; }
  return coverHTML(show, { big: true });
}
function stepperHTML(label, key, value) {
  return '<div class="lib-stepper"><span>' + label + '</span><div>'
    + '<button data-act="ed-step" data-k="' + key + '" data-v="-1" aria-label="Fewer ' + label.toLowerCase() + '">−</button>'
    + '<strong id="ed-' + key + '">' + value + '</strong>'
    + '<button data-act="ed-step" data-k="' + key + '" data-v="1" aria-label="More ' + label.toLowerCase() + '">+</button></div></div>';
}
function renderEditor() {
  const e = st.edit, d = e.draft, isNew = !e.id;
  const photo = d.coverMode === 'photo';
  const chip = (on, act, v, label) => '<button class="lib-pill lib-pill-wide' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-act="' + act + '" data-v="' + v + '">' + label + '</button>';
  let h = '<div class="lib-screen lib-slide">';
  h += '<header class="lib-head"><button class="lib-icon" data-act="ed-cancel" aria-label="Cancel">' + ICON.close + '</button>'
    + '<div class="lib-title"><h1>' + (isNew ? 'Add a game' : 'Edit game') + '</h1></div></header>';
  h += '<div class="lib-edit" id="lib-edit-scroll">';
  h += '<div class="lib-edit-top"><div id="ed-cover">' + editorCoverPreview(d) + '</div>'
    + '<div class="lib-edit-name"><label for="ed-name">Name</label><input id="ed-name" type="text" autocomplete="off" placeholder="Game name" value="' + esc(d.name) + '">'
    + '<span class="lib-error" id="ed-error" role="alert">' + esc(e.error) + '</span>'
    + '<span class="lib-label">Your rating</span>' + ratingHTML(starsOf(d), 'editor') + '</div></div>';
  h += '<section class="lib-card"><div class="lib-seg">'
    + '<button class="' + (photo ? '' : 'on') + '" data-act="ed-cover-mode" data-v="designed">Designed cover</button>'
    + '<button class="' + (photo ? 'on' : '') + '" data-act="ed-cover-mode" data-v="photo">My photo</button></div>';
  if (!photo) {
    h += '<div class="lib-swatch-row"><span>Color</span><div>' + COVER_COLORS.map(([c, l]) => '<button class="lib-swatch' + (coverColor(d) === c ? ' on' : '') + '" style="background:' + c + '" data-act="ed-color" data-v="' + c + '" aria-label="' + l + '"></button>').join('') + '</div></div>';
    h += '<div class="lib-swatch-row"><span>Pattern</span><div>' + Object.keys(COVER_PATTERNS).map(k => '<button class="lib-swatch lib-swatch-wide' + (coverPattern(d) === k ? ' on' : '') + '" style="background:' + COVER_PATTERNS[k] + ', ' + coverColor(d) + '" data-act="ed-pattern" data-v="' + k + '" aria-label="' + k + ' pattern"></button>').join('') + '</div></div>';
  } else {
    h += '<div class="lib-photo-actions">'
      + '<button class="lib-option" data-act="ed-photo" data-v="camera">' + ICON.camera + 'Camera</button>'
      + '<button class="lib-option" data-act="ed-photo" data-v="gallery">' + ICON.gallery + 'Gallery</button>'
      + '<button class="lib-option" data-act="ed-photo" data-v="paste">' + ICON.paste + 'Paste</button></div>'
      + (d.photo ? '<button class="lib-link lib-center-text" data-act="ed-photo-remove">Remove photo</button>' : '<p class="lib-note lib-center-text">Take a photo of the box, or pick one you already have.</p>');
  }
  h += '</section>';
  h += '<section class="lib-card"><span class="lib-label">Players</span><div class="lib-two">'
    + stepperHTML('Min', 'minPlayers', d.minPlayers || 1) + stepperHTML('Max', 'maxPlayers', d.maxPlayers || d.minPlayers || 1) + '</div>'
    + '<label class="lib-label" for="ed-time">Play time</label>'
    + '<input id="ed-time" class="lib-input" type="text" inputmode="text" autocomplete="off" placeholder="45-90 min" value="' + esc(d.playTime || '') + '">'
    + '<div class="lib-wrap">' + [['15 min', '15m'], ['30 min', '30m'], ['45 min', '45m'], ['60 min', '1h'], ['60-90 min', '1–1.5h'], ['120 min', '2h']].map(([v, l]) => '<button class="lib-pill lib-pill-small" data-act="ed-time" data-v="' + v + '">' + l + '</button>').join('') + '</div></section>';
  h += '<section class="lib-card"><span class="lib-label">How you play</span><div class="lib-wrap">' + CATS.map(([v, l]) => chip((d.categories || []).includes(v), 'ed-cat', v, l)).join('') + '</div>'
    + '<span class="lib-label">Style of game</span><div class="lib-wrap">' + MECHS.map(([v, l]) => chip((d.mechanics || []).includes(v), 'ed-mech', v, l)).join('') + '</div></section>';
  h += '<section class="lib-card"><label class="lib-label" for="ed-notes">Notes</label><textarea id="ed-notes" class="lib-input lib-textarea" rows="3" placeholder="House rules, which expansions to add, who wins too often…">' + esc(d.notes || '') + '</textarea></section>';
  h += '</div><div class="lib-edit-foot"><button class="lib-primary" data-act="ed-save">' + (isNew ? 'Add to my shelf' : 'Save changes') + '</button></div>';
  h += '<input type="file" id="ed-file-camera" accept="image/*" capture="environment" hidden><input type="file" id="ed-file-gallery" accept="image/*" hidden>';
  return h + '</div>';
}
function afterEditor() {
  const name = document.getElementById('ed-name');
  if (name) {
    name.addEventListener('input', () => {
      st.edit.draft.name = name.value;
      const n = document.querySelector('#ed-cover .lib-cover-name');
      if (n) n.textContent = name.value || 'Your game';
      if (st.edit.error) { st.edit.error = ''; document.getElementById('ed-error').textContent = ''; }
    });
    if (!st.edit.id && !st.edit.draft.name) setTimeout(() => name.focus(), 60);
  }
  const time = document.getElementById('ed-time');
  if (time) time.addEventListener('input', () => { st.edit.draft.playTime = time.value; refreshEditorCover(); });
  const notes = document.getElementById('ed-notes');
  if (notes) notes.addEventListener('input', () => { st.edit.draft.notes = notes.value; });
  ['camera', 'gallery'].forEach(k => {
    const f = document.getElementById('ed-file-' + k);
    if (f) f.addEventListener('change', async () => { const file = f.files && f.files[0]; f.value = ''; if (file) await useEditorPhoto(file); });
  });
}
function refreshEditorCover() {
  const box = document.getElementById('ed-cover');
  if (box) box.innerHTML = editorCoverPreview(st.edit.draft);
}
// Shrink a photo to at most 900px on its longest side (keeps saves small).
function photoToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}
async function useEditorPhoto(blob) {
  try {
    st.edit.draft.photo = await photoToDataUrl(blob);
    st.edit.draft.coverMode = 'photo';
    keepEditorScroll(render);
  } catch (err) {
    if (window.showAlert) window.showAlert('That image could not be used. Try another photo.');
  }
}
async function pasteEditorPhoto() {
  try {
    if (!navigator.clipboard || !navigator.clipboard.read) throw new Error('no clipboard');
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = item.types.find(t => t.startsWith('image/'));
      if (type) { await useEditorPhoto(await item.getType(type)); return; }
    }
    if (window.showAlert) window.showAlert('There is no picture on your clipboard. Copy a photo first, then tap Paste.');
  } catch {
    if (window.showAlert) window.showAlert('Pasting pictures is not available here. Use Camera or Gallery instead.');
  }
}
function keepEditorScroll(fn) {
  const sc = document.getElementById('lib-edit-scroll');
  const top = sc ? sc.scrollTop : 0;
  fn();
  const sc2 = document.getElementById('lib-edit-scroll');
  if (sc2) sc2.scrollTop = top;
}
async function saveEditor() {
  const e = st.edit, d = e.draft;
  d.name = String(d.name || '').trim();
  if (!d.name) {
    e.error = 'Give the game a name first.';
    const err = document.getElementById('ed-error'); if (err) err.textContent = e.error;
    const name = document.getElementById('ed-name'); if (name) name.focus();
    return;
  }
  const a = Math.max(1, Number(d.minPlayers) || 1), b = Math.max(a, Number(d.maxPlayers) || a);
  const pendingUPC = !e.id && window._skPendingUPC ? String(window._skPendingUPC) : '';
  const game = Object.assign({}, d, {
    id: e.id || ('cg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)),
    minPlayers: a, maxPlayers: b,
    playTime: String(d.playTime || '').trim(),
    notes: String(d.notes || '').trim(),
    rating: Math.max(0, Math.min(10, Math.round(Number(d.rating) || 0))),
  });
  if (!e.id) game.addedAt = Date.now();
  if (pendingUPC && !game.upc) game.upc = pendingUPC;
  window._skPendingUPC = '';
  if (game.coverMode === 'photo' && !game.photo) game.coverMode = 'designed';
  if (!game.photo) delete game.photo;
  const err = await saveCollectionRecord(game, game.photo || '');
  if (err && window.showAlert) window.showAlert('Could not sync this game to your account. It is saved on this device only.');
  try { haptic(20); } catch {}
  st.edit = null;
  if (!e.id) { st.add = { step: 'done', query: '', draft: game, coverMode: game.coverMode }; st.gameId = null; }
  else { st.add = null; st.gameId = game.id; }
  render();
}
async function onEditorClick(t, act, v) {
  const d = st.edit.draft;
  switch (act) {
    case 'ed-cancel': {
      const back = st.edit; st.edit = null;
      if (back.id) st.gameId = back.id;
      render(); return true;
    }
    case 'ed-save': await saveEditor(); return true;
    case 'ed-step': {
      const k = t.getAttribute('data-k');
      d[k] = Math.max(1, Math.min(99, (Number(d[k]) || 1) + Number(v)));
      if (k === 'minPlayers' && d.maxPlayers < d.minPlayers) d.maxPlayers = d.minPlayers;
      if (k === 'maxPlayers' && d.minPlayers > d.maxPlayers) d.minPlayers = d.maxPlayers;
      document.getElementById('ed-minPlayers').textContent = d.minPlayers;
      document.getElementById('ed-maxPlayers').textContent = d.maxPlayers;
      try { haptic(5); } catch {}
      refreshEditorCover(); return true;
    }
    case 'ed-time': {
      d.playTime = v;
      const time = document.getElementById('ed-time'); if (time) time.value = v;
      refreshEditorCover(); return true;
    }
    case 'ed-cat': case 'ed-mech': {
      const key = act === 'ed-cat' ? 'categories' : 'mechanics';
      const list = d[key] = (d[key] || []).slice();
      const i = list.indexOf(v);
      if (i >= 0) list.splice(i, 1); else list.push(v);
      t.classList.toggle('on', i < 0); t.setAttribute('aria-pressed', String(i < 0));
      refreshEditorCover(); return true;
    }
    case 'ed-cover-mode': d.coverMode = v; keepEditorScroll(render); return true;
    case 'ed-color': d.coverColor = v; keepEditorScroll(render); return true;
    case 'ed-pattern': d.coverPattern = v; keepEditorScroll(render); return true;
    case 'ed-photo':
      if (v === 'paste') { await pasteEditorPhoto(); return true; }
      { const f = document.getElementById('ed-file-' + v); if (f) f.click(); }
      return true;
    case 'ed-photo-remove': delete d.photo; keepEditorScroll(render); return true;
  }
  return false;
}

// ── Events ──
async function onClick(e) {
  const t = e.target.closest('[data-act]');
  if (!t || !root().contains(t)) return;
  const act = t.getAttribute('data-act'), v = t.getAttribute('data-v');
  if (st.edit && act.startsWith('ed-')) { await onEditorClick(t, act, v); return; }
  const num = v != null && v !== '' && !isNaN(v) ? Number(v) : v;
  const resetPages = () => { st.page = 0; st.picked = null; };
  switch (act) {
    case 'close': closeLibrary(); return;
    case 'view': st.view = v; st.page = 0; st.searching = false; try { localStorage.setItem(PREF_KEY, v); } catch {} break;
    case 'search': st.searching = true; break;
    case 'search-close': st.searching = false; st.search = ''; resetPages(); break;
    case 'players': st.players = st.players === num ? 0 : num; resetPages(); break;
    case 'time': st.time = num; resetPages(); break;
    case 'type': st.type = v; resetPages(); break;
    case 'clear': st.players = 0; st.time = 0; st.type = 'all'; st.search = ''; st.cats.clear(); st.mechs.clear(); st.favorites = false; resetPages(); break;
    case 'filters': st.filtersOpen = true; break;
    case 'filters-close': st.filtersOpen = false; st.page = 0; break;
    case 'filters-reset': st.cats.clear(); st.mechs.clear(); st.favorites = false; break;
    case 'cat': st.cats.has(v) ? st.cats.delete(v) : st.cats.add(v); resetPages(); break;
    case 'mech': st.mechs.has(v) ? st.mechs.delete(v) : st.mechs.add(v); resetPages(); break;
    case 'fav': st.favorites = !st.favorites; resetPages(); break;
    case 'page': goToPage(num, true); return;
    case 'pick': {
      const list = filtered().filter(g => g.id !== st.picked);
      const pool = list.length ? list : filtered();
      if (!pool.length) return;
      st.picked = pool[Math.floor(Math.random() * pool.length)].id; st.page = 0;
      try { haptic(15); } catch {}
      break;
    }
    case 'game': st.gameId = t.getAttribute('data-id'); try { haptic(5); } catch {} break;
    case 'game-back': st.gameId = null; break;
    case 'edit': openEditor(st.gameId); return;
    case 'cover-mode': {
      const g = games().find(x => x.id === st.gameId);
      if (v === 'photo' && g && !g.photo) { openEditor(st.gameId, { coverMode: 'photo' }); return; }
      await updateGame(st.gameId, { coverMode: v });
      break;
    }
    case 'cover-color': await updateGame(st.gameId, { coverColor: v, coverMode: 'designed' }); break;
    case 'cover-pattern': await updateGame(st.gameId, { coverPattern: v, coverMode: 'designed' }); break;
    case 'remove': {
      const g = games().find(x => x.id === st.gameId);
      const ok = window.showConfirm ? await window.showConfirm('Remove ' + (g ? g.name : 'this game') + ' from your collection?') : true;
      if (!ok) return;
      const err = await deleteCollectionRecord(st.gameId);
      if (err && window.showAlert) window.showAlert('Could not remove this game from your account. It was removed on this device only.');
      st.gameId = null;
      break;
    }
    case 'add': startAdd(); return;
    case 'add-close': st.add = null; break;
    case 'add-back': st.add.step = 'search'; break;
    case 'scan': if (window.openBarcodeScanner) window.openBarcodeScanner(); return;
    case 'by-hand': openEditor(null); return;
    case 'add-pick': {
      if (t.getAttribute('aria-disabled') === 'true') { const g = games().find(x => String(x.name).toLowerCase() === t.querySelector('strong').textContent.toLowerCase()); if (g) { st.add = null; st.gameId = g.id; break; } return; }
      const g = (dbCache || []).find(x => String(x.id) === t.getAttribute('data-id'));
      if (g) startConfirm(draftFromDb(g));
      return;
    }
    case 'add-cover': st.add.coverMode = v; break;
    case 'add-color': st.add.draft.coverColor = v; break;
    case 'add-photo': return;
    case 'add-save': {
      const d = st.add.draft;
      const game = Object.assign({ id: 'cg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8), addedAt: Date.now(), coverMode: st.add.coverMode === 'photo' ? 'photo' : 'designed' }, d);
      const err = await saveCollectionRecord(game, '');
      if (err && window.showAlert) window.showAlert('Could not sync this game to your account. It is saved on this device only.');
      try { haptic(20); } catch {}
      if (st.add.coverMode === 'photo') { st.add = null; st.gameId = game.id; render(); openEditor(game.id, { coverMode: 'photo' }); return; }
      st.add.draft = game; st.add.step = 'done';
      break;
    }
    case 'add-again': startAdd(); return;
    case 'add-shelf': st.add = null; st.view = 'shelf'; st.page = 0; try { localStorage.setItem(PREF_KEY, 'shelf'); } catch {} break;
    default: return;
  }
  render();
}

function onInput(e) {
  if (e.target && e.target.id === 'lib-search-input') {
    st.search = e.target.value; st.page = 0; st.picked = null;
    // Refresh only the pages and the count, so typing never loses focus.
    const fit = root().querySelector('.lib-fit span');
    const all = games(), list = filtered();
    if (fit) fit.textContent = list.length === all.length ? 'All ' + all.length + ' games' : list.length + ' of ' + all.length + ' fit tonight';
    layoutPages();
  }
}
let scrollRaf = 0;
function onScroll(e) {
  if (!e.target || e.target.id !== 'lib-pager') return;
  cancelAnimationFrame(scrollRaf);
  scrollRaf = requestAnimationFrame(() => {
    const p = e.target;
    const i = Math.round(p.scrollLeft / Math.max(1, p.clientWidth));
    if (i !== st.page) { st.page = i; renderDots(); }
  });
}
function onKey(e) {
  if (!st.open) return;
  if (e.key === 'Escape') {
    if (document.querySelector('.tools-overlay.show')) return; // let editor/scanner close first
    if (st.filtersOpen) st.filtersOpen = false;
    else if (st.edit) st.edit = null;
    else if (st.add) st.add = null;
    else if (st.gameId) st.gameId = null;
    else { closeLibrary(); return; }
    render();
  } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !st.add && !st.edit && !st.gameId && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) {
    goToPage(st.page + (e.key === 'ArrowRight' ? 1 : -1), true);
  }
}
let resizeT = 0;
function setup() {
  const el = root();
  if (!el || el._libReady) return;
  el._libReady = true;
  el.addEventListener('click', onClick);
  el.addEventListener('pointerdown', onRatingDown);
  el.addEventListener('pointermove', onRatingMove);
  el.addEventListener('pointerup', onRatingUp);
  el.addEventListener('pointercancel', onRatingUp);
  el.addEventListener('keydown', e => { if (onRatingKey(e)) e.stopPropagation(); });
  el.addEventListener('input', onInput);
  el.addEventListener('scroll', onScroll, true);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (st.open && !st.add && !st.edit && !st.gameId) layoutPages(); }, 120); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();

window.openLibrary = () => { setup(); return openLibrary(); };
window.closeLibrary = closeLibrary;
