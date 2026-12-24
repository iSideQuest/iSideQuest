// library.js — the Library: one place for a player's board game collection.
// Browse (Tonight filters) and Shelf (covers only) show whole covers in
// pages you swipe between; covers are generated from the game's details
// unless the owner picks their own photo. Uses the existing collection
// store, game database search, barcode scanner and editor; see MODULES.md.
import { collectionState, collectionIsCurrent, loadCollection, saveCollectionRecord, deleteCollectionRecord } from './collection-store.js?v=353';
import { loadGameDatabase, learnBarcode, shareHandAddedGame, findGameByName, findGameByBarcode, barcodeInfo, sendReport, markCommunityAdd } from './collection-discovery.js?v=353';
import { statusLabel, REPORT_REASONS } from './barcode-trust.js';
import { haptic } from './haptics.js';
import { clearGameHistory, loadPlays, openLogPlay, openPlay, playHistoryHTML, playsFor, setMiniCover } from './play-log.js';
import { tagsState, loadTags, allTags, gameHasTag, tagLabel, tagKey, addTag, removeTag, cleanTag, TAG_MAX, TAG_EXAMPLES } from './game-tags.js';
import { listsState, loadLists, getList, listsWith, isFavorite, toggleInList, toggleFavorite, createList, deleteList, saveList, forgetGame, TOP10_MAX, TIERS, tierGroups, inOrder, saveListOrder } from './lists-store.js';
import { SPECIALS, isSpecial, loanLine, loanOf, specialHTML, specialIds } from './special-lists.js';
import { GROUP_FRIENDS_MAX, GROUP_GAMES_MAX, addToGroup, createGroup, endGroup, friendList, groupList, groupLists, groupStats, hasGame, isGroupId, isNew, markSeen, saveMyTiers, watchGroups, whyNot } from './group-tiers.js';
import { listPicture } from './list-picture.js';
import { getSavedName } from './account.js';
import { MOVE, calm as stillMotion, fly, take } from './cover-flight.js';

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
const CATS = [['coop', 'Co-op'], ['competitive', 'Versus'], ['party', 'Party'], ['teams', 'Teams'], ['solo', 'Solo']];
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
// "40-70 min" → {min:40,max:70}; also "2 hours", "3h", "1-2h", "1h 30m". No unit means minutes.
function parseTime(t) {
  const parts = String(t || '').toLowerCase().split(/\s*(?:-|–|—|\bto\b)\s*/).map(p => {
    const bits = [...p.matchAll(/(\d+(?:\.\d+)?)\s*(h|m)?/g)];
    return bits.length ? { unit: bits.some(b => b[2] === 'h') ? 'h' : bits.some(b => b[2]) ? 'm' : '', bits } : null;
  }).filter(Boolean);
  if (!parts.length) return null;
  const last = parts[parts.length - 1].unit; // "1-2h": the unit at the end counts for both
  const mins = parts.map(p => Math.round(p.bits.reduce((n, b) => n + Number(b[1]) * ((b[2] || (p.unit ? 'm' : last)) === 'h' ? 60 : 1), 0)));
  return { min: mins[0], max: mins[mins.length - 1] };
}
// A typed time is saved the way the rest of the app reads it: "3h" → "180 min". Anything with other words stays as typed.
function cleanTime(t) {
  const raw = String(t || '').trim(), p = parseTime(raw);
  if (!p || !p.max || !/^(?:[\d.\s–—-]|h(?:ou)?rs?|h|min(?:ute)?s?|m|to)+$/i.test(raw)) return raw;
  const a = Math.min(p.min, p.max), b = Math.max(p.min, p.max);
  return (a === b ? b : a + '-' + b) + ' min';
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
// Photo framing: 'tall' (fills the tile, the default) or 'square' (black bars above and below).
function photoSquare(g) { return usesPhoto(g) && g.photoFrame === 'square'; }

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const HEART = '<svg class="lib-heart" role="img" aria-label="Favorite" width="13" height="13" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9.2-8.6C1.3 8.4 3 5 6.4 5c2 0 3.4 1.1 4.1 2.4h3C14.2 6.1 15.6 5 17.6 5 21 5 22.7 8.4 21.2 11.4 19 15.6 12 20 12 20z"/></svg>';
const STAR_SMALL = '<svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>';
function ratingNum(g) {
  const v = Math.round(Math.max(0, Math.min(10, Number(g && g.rating) || 0))) / 2;
  return v ? (v % 1 ? v.toFixed(1) : String(v)) : '';
}
// opts: big, picked, rank (number), fav (bool)
export function coverHTML(g, opts = {}) {
  const type = gameType(g);
  const chips = [playersLabel(g), timeLabel(g)].filter(Boolean).map(x => '<span class="lib-chip">' + esc(x) + '</span>').join('');
  const cls = 'lib-cover' + (opts.big ? ' lib-cover-big' : '') + (opts.picked ? ' lib-picked' : '');
  if (opts.bare) {
    // Shelf: the cover art on its own. Photos show only the photo; designed covers keep the name.
    const badge = opts.rank ? '<span class="lib-rank lib-rank-badge">#' + opts.rank + '</span>' : '';
    if (usesPhoto(g)) return '<div class="' + cls + ' lib-cover-photo lib-cover-bare' + (photoSquare(g) ? ' lib-photo-square' : '') + '"><img src="' + esc(g.photo) + '" alt="">' + badge + '</div>';
    return '<div class="' + cls + ' lib-cover-bare" style="background:' + COVER_PATTERNS[coverPattern(g)] + ', ' + coverColor(g) + '"><span class="lib-cover-mid"><span class="lib-cover-name">' + esc(g.name) + '</span></span>' + badge + '</div>';
  }
  const r = ratingNum(g);
  if (opts.framed) {
    // Find a Game tile: the picture fills the top and sides (name on the art,
    // rank top-left on ranked lists), black info band below it. No heart here:
    // favorites live in their own list.
    const marks = opts.rank ? '<span class="lib-rank lib-art-rank">#' + opts.rank + '</span>' : '';
    const name = marks + '<span class="lib-cover-mid"><span class="lib-cover-name">' + esc(g.name) + '</span></span>';
    const art = usesPhoto(g)
      ? '<div class="lib-art lib-cover-photo' + (photoSquare(g) ? ' lib-photo-square' : '') + '"><img src="' + esc(g.photo) + '" alt=""><div class="lib-cover-shade"></div>' + name + '</div>'
      : '<div class="lib-art" style="background:' + COVER_PATTERNS[coverPattern(g)] + ', ' + coverColor(g) + '">' + name + '</div>';
    const meta = [[ICON.person, playersLabel(g)], [ICON.clock, timeLabel(g)]].filter(x => x[1]).map(([icon, t]) => '<span>' + icon + esc(t) + '</span>').join('');
    // Band top line: the type stays centered; the player's rating, if any, sits at the right.
    const typeHTML = TYPE_LABEL[type] ? '<span class="lib-band-type"><i class="lib-dot-' + (type || 'none') + '"></i>' + esc(TYPE_LABEL[type]) + '</span>' : '<span></span>';
    const rateHTML = r ? '<span class="lib-band-rate" aria-label="Rated ' + r + ' of 5">' + STAR_SMALL + r + '</span>' : '';
    const top = TYPE_LABEL[type] || r ? '<span class="lib-band-top"><span></span>' + typeHTML + rateHTML + '</span>' : '';
    const band = '<div class="lib-band">' + top + (meta ? '<span class="lib-band-meta">' + meta + '</span>' : '') + '</div>';
    return '<div class="lib-cover lib-framed' + (opts.picked ? ' lib-picked' : '') + '">' + art + band + '</div>';
  }
  const top = '<div class="lib-cover-top">'
    + (opts.tier ? '<span class="lib-rank lib-t lib-t-' + opts.tier + '">' + opts.tier + '</span>' : opts.rank ? '<span class="lib-rank">#' + opts.rank + '</span>' : '<span class="lib-cover-type">' + esc(TYPE_LABEL[type]) + '</span>')
    + '<span class="lib-marks">' + (opts.fav ? HEART : '') + (r ? '<span class="lib-rate" aria-label="Rated ' + r + ' of 5">' + STAR_SMALL + r + '</span>' : '') + '</span></div>';
  const body = top + '<span class="lib-cover-mid"><span class="lib-cover-name">' + esc(g.name) + '</span></span><div class="lib-chips">' + chips + '</div>';
  if (usesPhoto(g)) return '<div class="' + cls + ' lib-cover-photo' + (photoSquare(g) ? ' lib-photo-square' : '') + '"><img src="' + esc(g.photo) + '" alt=""><div class="lib-cover-shade"></div>' + body + '</div>';
  return '<div class="' + cls + '" style="background:' + COVER_PATTERNS[coverPattern(g)] + ', ' + coverColor(g) + '">' + body + '</div>';
}

// A word too wide for its cover shrinks that cover's whole name until it fits.
let fitCtx = null;
export function fitCoverNames(scope) {
  if (!scope) return;
  const els = [...scope.querySelectorAll('.lib-cover-name')];
  if (!els.length) return;
  if (!fitCtx) { try { fitCtx = document.createElement('canvas').getContext('2d'); } catch { return; } }
  if (!fitCtx) return;
  els.forEach(el => { el.style.fontSize = ''; });
  const reads = els.map(el => { const cs = getComputedStyle(el); return { el, w: el.clientWidth, fs: parseFloat(cs.fontSize) || 15, weight: cs.fontWeight, family: cs.fontFamily }; });
  reads.forEach(({ el, w, fs, weight, family }) => {
    if (!w) return;
    fitCtx.font = weight + ' ' + fs + 'px ' + family;
    const widest = Math.max.apply(null, String(el.textContent || '').split(/\s+/).map(word => fitCtx.measureText(word).width));
    if (widest > w) el.style.fontSize = Math.max(9, Math.floor(fs * (w - 1) / widest * 2) / 2) + 'px';
  });
}

// ── State ──
const st = {
  open: false, view: 'browse', page: 0,
  players: 0, time: 0, type: 'all', search: '', searching: false,
  solo: false, mechs: new Set(), favorites: false,
  picked: null, gameId: null,
  add: null, // { step:'search'|'confirm'|'done', query, results, draft, coverMode }
  edit: null, // { id, draft, error }
  filtersOpen: false,
  fpick: null, // short phones: which Tonight filter's sheet is open
  list: 'all',        // Shelf: 'all' or a list id
  sortOpen: false,
  home: false,        // v604: the Lists tab's own page (a list open from it: view 'shelf' and list = its id)
  more: false,        // v604: the ⋯ menu of the shelf or a list
  show: false,        // v603: Showcase, only the games; showLook 'wall' | 'shelves'
  showLook: 'wall', showTop: 0,
  sorts: {},          // { browse, shelf, 'list:<id>' } → sort key
  saveSheet: false,   // game page: Save to lists
  report: null,       // game page: Something wrong? { reason, note }
  newList: null,      // { name, style, forGame, renameId }
  lend: null,         // v597: { id, name } while "Who has it?" is open
  gd: null,           // v597: a group tier list being made (or added to): { name, step, games: Set, friends: Set, gid }
  gtView: 'mine',     // v597: a group tier list shows 'mine' | 'group' | 'compare'
  share: null,        // v597: { title, url, blob } while a list's picture is shown
  tierFor: null,      // v596: a game id while its tier is being picked on Edit list
  listView: null,     // list settings / ranking screen
  tagSheet: null,     // v574: { text, err } while the Style tags sheet is open
  gameMenu: false,    // v592: the game page's ⋯ menu
  noteSheet: null,    // v595: { id, notes, noteParts } while a game's notes are open from its page
  pickFor: null,      // add games to a list
};
const PREF_KEY = 'sk_library_view';
const SORT_KEY = 'sk_library_sort';
const SHOW_KEY = 'sk_showcase_look';
const SORTS = [['az', 'A–Z', 'Alphabetical (A–Z)'], ['high', 'Top rated', 'Rating: high to low'], ['low', 'Low rated', 'Rating: low to high'], ['new', 'Newest', 'Recently added'], ['fav', 'Favorites', 'Favorites first']];

// v597: a list by id, a group tier list ('gt:…', group-tiers.js) included. A group list has its own games (items).
const findList = id => (isGroupId(id) ? groupList(id) : getList(id));
function keepList(L) {
  if (L.group) return saveMyTiers(L, L.tiers).catch(e => { if (window.showAlert) window.showAlert(whyNot(e)); });
  return saveList(L);
}
const itemsOf = L => (L && L.items) || games();
const spCtx = () => ({ games, playsFor, mini: miniHTML, esc, ICON });
const countOf = L => (L.group ? L.items.length : isSpecial(L) ? specialIds(L, spCtx()).length : L.games.filter(id => games().some(g => g.id === id)).length);
const miniHTML = g => '<span class="lib-mini" style="background:' + (usesPhoto(g) ? (photoSquare(g) ? 'url(' + esc(g.photo) + ') center/contain no-repeat #000' : 'url(' + esc(g.photo) + ') center/cover') : COVER_PATTERNS[coverPattern(g)] + ', ' + coverColor(g)) + '"></span>';
const canShare = L => !!L && !isSpecial(L) && countOf(L) > 0;
function currentList() { return st.view === 'shelf' && st.list !== 'all' ? findList(st.list) : null; }
// The three tabs along the bottom (v604): Shelf = every game, Lists = the lists page or one list, Find a Game
const tabOf = () => (st.view === 'browse' ? 'browse' : st.home || st.list !== 'all' ? 'lists' : 'shelf');
function goTab(tab) {
  st.view = tab === 'browse' ? 'browse' : 'shelf'; st.home = tab === 'lists'; st.list = 'all';
  st.page = 0; st.searching = false; st.homeTop = 0;
  try { localStorage.setItem(PREF_KEY, tab); } catch {}
}
function toLists() { st.list = 'all'; st.home = true; st.page = 0; } // out of a list, back to all of them
function openList(id) { st.view = 'shelf'; st.home = false; st.list = id; st.page = 0; st.gtView = 'mine'; try { localStorage.setItem(PREF_KEY, 'lists'); } catch {} }
function sortContext() { const L = currentList(); return st.view === 'browse' ? 'browse' : L ? 'list:' + L.id : 'shelf'; }
// Every list keeps its own order: numbers on a ranked list, S to F on a tier list, no marks on the others (v596)
const ORDER_SORT = { ranked: ['rank', 'Ranked', 'My ranking (#1 first)'], tier: ['rank', 'Tiers', 'My tiers (S first)'] };
const orderSort = L => ORDER_SORT[L.style] || ['rank', 'My order', 'My order'];
function sortOptions() { const L = currentList(); return L ? [orderSort(L)].concat(SORTS) : SORTS; }
function currentSort() {
  if ((currentList() || {}).group) return 'rank';
  const opts = sortOptions(), want = st.sorts[sortContext()];
  if (want && opts.some(o => o[0] === want)) return want;
  const L = currentList();
  return L && L.style ? 'rank' : 'az'; // Favorites and lists from before v596 stay A–Z until they are put in order
}
function addedOf(g, i) { return Number(g.addedAt) || (g.order != null ? Number(g.order) : i); }
function sortGames(list, key, L) {
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
  const idx = new Map(games().map((g, i) => [g.id, i]));
  const rankIdx = L ? new Map(L.games.map((id, i) => [id, i])) : null;
  const rate = g => Number(g.rating) || 0;
  const cmp = {
    rank: (a, b) => (rankIdx.get(a.id) ?? 999) - (rankIdx.get(b.id) ?? 999),
    az: byName,
    high: (a, b) => (rate(b) - rate(a)) || byName(a, b),
    low: (a, b) => ((rate(a) || 99) - (rate(b) || 99)) || byName(a, b),
    new: (a, b) => (addedOf(b, idx.get(b.id)) - addedOf(a, idx.get(a.id))) || byName(a, b),
    fav: (a, b) => ((isFavorite(b.id) ? 1 : 0) - (isFavorite(a.id) ? 1 : 0)) || byName(a, b),
  }[key] || byName;
  return list.slice().sort(cmp);
}
function rankOf(g) { const L = currentList(); return L && L.ranked ? L.games.indexOf(g.id) + 1 : 0; }

function games() { return collectionState.games || []; }

// ── Free SideKick accounts (v583): 10 games, designed covers, Favorites. Photos, Top 10
// and lists are Legendary, and are left out of the screens rather than shown locked.
const legendary = () => !window.skIsLegendary || window.skIsLegendary();
const limit = () => (window.skCollectionLimit ? window.skCollectionLimit() : Infinity);
const shelfFull = () => games().length >= limit();
const myLists = () => inOrder((legendary() ? listsState.lists : listsState.lists.filter(l => l.kind === 'fav')).concat(groupLists())); // a friend's group tier list is open to every account
// "7 of 10 games" while there is a limit; more than the limit (once Legendary) is just a number
function countLabel(n) { return n <= limit() && limit() !== Infinity ? n + ' of ' + limit() + ' games' : n + (n === 1 ? ' game' : ' games'); }
function showFull() {
  if (!window.showAlert) return;
  const n = games().length;
  window.showAlert(n > limit()
    ? 'All ' + n + ' of your games stay in your collection. A SideKick account can’t add new ones past ' + limit() + '. Legendary accounts have no limit.'
    : 'A SideKick account holds ' + limit() + ' games. Remove one to make room for another. Legendary accounts have no limit.', { title: 'Your Collection Is Full', ok: 'Got it', icon: 'info' });
}
// Every new game goes through here. False: the shelf is full, and the player has been told.
async function saveNew(game, photo) {
  if (shelfFull()) { showFull(); return false; }
  const err = await saveCollectionRecord(game, photo || '');
  if (err && err.full) { showFull(); return false; }
  if (err && window.showAlert) window.showAlert('Could not sync ' + game.name + ' to your account. It is saved on this device only.');
  return true;
}
function filtered() {
  const all = games();
  if (st.view === 'shelf') {
    const L = currentList();
    if (isSpecial(L)) return specialIds(L, spCtx()).map(id => all.find(g => g.id === id));
    const base = L ? L.games.map(id => itemsOf(L).find(g => g.id === id)).filter(Boolean) : all;
    return sortGames(base, currentSort(), L);
  }
  const q = st.search.trim().toLowerCase();
  let list = all.filter(g => {
    if (q && !String(g.name || '').toLowerCase().includes(q)) return false;
    if (st.players) {
      const a = g.minPlayers || 1, b = g.maxPlayers || a;
      if (st.players >= 6 ? b < 6 : (st.players < a || st.players > b)) return false;
    }
    if (st.time) { const t = parseTime(g.playTime); if (t && t.max > st.time) return false; }
    if (st.type !== 'all' && !(g.categories || []).includes(st.type) && !(st.type === 'competitive' && gameType(g) === '')) return false; // v592: any of the game's types counts
    if (st.solo && Number(g.minPlayers) !== 1 && !(g.categories || []).includes('solo')) return false;
    if (st.mechs.size && ![...st.mechs].some(m => gameHasTag(g, m))) return false; // v574: your own tags
    if (st.favorites && !isFavorite(g.id)) return false;
    return true;
  });
  list = sortGames(list, currentSort(), null);
  if (st.picked) list = list.slice().sort((a, b) => (b.id === st.picked) - (a.id === st.picked));
  return list;
}
function moreFilterCount() { return (st.solo ? 1 : 0) + st.mechs.size + (st.favorites ? 1 : 0); }

// ── Sort, lists and their sheets ──
function sortLabel(long) { const k = currentSort(); const o = sortOptions().find(x => x[0] === k) || SORTS[0]; return long ? o[2] : o[1]; }
function saveSorts() { try { localStorage.setItem(SORT_KEY, JSON.stringify(st.sorts)); } catch {} }
function sheetHead(title, act) { return '<div class="lib-sheet-back" data-act="' + act + '"></div><section class="lib-sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div class="lib-grip"></div><div class="lib-sheet-head"><h2>' + esc(title) + '</h2></div>'; }
// The three kinds of list, with a small picture of each
const styleArt = rows => '<span class="lib-style-art" aria-hidden="true">' + rows.map(([t, c]) => '<i><b' + (c ? ' class="lib-t lib-t-' + c + '"' : '') + '>' + t + '</b></i>').join('') + '</span>';
const LIST_STYLES = [
  ['order', 'Drag to reorder', 'Your order, no numbers', styleArt([['', ''], ['', ''], ['', '']])],
  ['ranked', 'Ranked', 'Numbered #1, #2, #3…', styleArt([['1', ''], ['2', ''], ['3', '']])],
  ['tier', 'S-Tier', 'Sort games into S, A, B, C, D and F', styleArt([['S', 'S'], ['A', 'A'], ['B', 'B']])],
];
const READY = ['shame', 'challenge', 'bag', 'loan', 'group'];
const READY_TEXT = k => (k === 'group' ? { name: 'Group Tier List', sub: 'Rank the same games with friends' } : SPECIALS[k] || {});
const styleWord = l => (l.ranked ? 'ranked' : l.style === 'tier' ? 'S-Tier' : '');
// The Lists page (v604): a card for every list. Hold a card and drag it to change the order (rd* below).
function listItems(L) {
  const all = games();
  return (isSpecial(L) ? specialIds(L, spCtx()) : L.games).map(id => itemsOf(L).find(g => g.id === id)).filter(Boolean);
}
function listCard(L) {
  const n = countOf(L), art = listItems(L).slice(0, 3);
  const more = L.group ? ' · ' + Object.keys(L.group.members).length + ' people' : L.public ? ' · on profile' : '';
  return '<li class="lib-listcard" data-id="' + esc(L.id) + '"><button class="lib-rank-text" data-act="list" data-v="' + esc(L.id) + '" data-id="' + esc(L.id) + '"' + (myLists().length > 1 ? ' aria-describedby="lib-lists-help"' : '') + '>'
    + '<span class="lib-card-art" aria-hidden="true">' + (art.length ? art.map(miniHTML).join('') : '<i>' + ICON.list + '</i>') + '</span>'
    + '<strong><span>' + esc(L.name) + '</span>' + (L.kind === 'fav' ? HEART : '') + (L.group && isNew(L.gid) ? '<i class="lib-chip-new" role="img" aria-label="New"></i>' : '') + '</strong>'
    + '<small>' + n + (L.kind === 'top10' ? ' of 10' : n === 1 ? ' game' : ' games') + more + '</small></button></li>';
}
function listsPageHTML() {
  const mine = myLists();
  return '<div class="lib-screen lib-tabbed"><header class="lib-head"><button class="lib-icon" data-act="close" aria-label="Back">' + ICON.back + '</button><div class="lib-title"><h1>Lists</h1><span>' + mine.length + (mine.length === 1 ? ' list' : ' lists · hold to move') + '</span></div></header>'
    + '<div class="lib-list-scroll lib-home"><ol class="lib-cards" id="lib-all-lists">' + mine.map(listCard).join('')
    + (legendary() ? '<li class="lib-card-new"><button data-act="new-list">' + ICON.plus + 'New list</button></li>' : '') + '</ol>'
    + (mine.length > 1 ? '<span class="lib-sr" id="lib-lists-help">Hold and drag to move, or use the arrow keys.</span>' : '') + '</div>' + tabsHTML() + '</div>';
}
function tabsHTML() {
  const on = tabOf(), dot = groupLists().some(l => isNew(l.gid));
  return '<nav class="lib-tabs" aria-label="My Collection">' + [['shelf', ICON.grid, 'Shelf'], ['lists', ICON.list, 'Lists'], ['browse', ICON.search, 'Find a Game']].map(([id, icon, name]) =>
    '<button data-act="view" data-v="' + id + '"' + (on === id ? ' class="on" aria-current="page"' : '') + '><span>' + icon + (id === 'lists' && dot && on !== 'lists' ? '<i class="lib-chip-new" role="img" aria-label="New"></i>' : '') + '</span>' + name + '</button>').join('') + '</nav>';
}
// ⋯ on the shelf or a list (v604)
function moreHTML() {
  const L = currentList(), row = (act, icon, title, sub) => '<button class="lib-check-row lib-game-act" data-act="' + act + '">' + icon + '<span><strong>' + title + '</strong>' + (sub ? '<span>' + sub + '</span>' : '') + '</span></button>';
  return sheetHead(L ? L.name : 'My Collection', 'more-close')
    + (L ? row('list-open', ICON.pencil, 'Edit list', L.group ? 'Games, friends and more' : 'Games, name and order') : '')
    + (L && (L.group || isSpecial(L)) ? '' : row('sort', ICON.sort, 'Sort', esc(sortLabel(true))))
    + (!L && canShow(L) ? row('show-open', ICON.expand, 'Showcase', 'Only your games, nothing else') : '')
    + (canShare(L) ? row('share-list', ICON.share, 'Share as a picture', '') : '') + '</section>';
}
function renderSheets() {
  if (st.more) return moreHTML();
  if (st.noteSheet) return notesSheetHTML(st.noteSheet, 'nt-close');
  if (st.gameMenu && st.gameId) {
    const g = games().find(x => x.id === st.gameId);
    if (!g) return '';
    const n = playsFor(g).length;
    const row = (act, icon, title, sub, cls) => '<button class="lib-check-row lib-game-act' + (cls || '') + '" data-act="' + act + '">' + icon + '<span><strong>' + title + '</strong>' + (sub ? '<span>' + sub + '</span>' : '') + '</span></button>';
    return sheetHead(g.name, 'game-menu-close')
      + row('preset-new', ICON.bolt, presetsFor(g).length ? 'Create another game preset' : 'Create a game preset', 'Save how you play it, then host it in one tap')
      + (!legendary() ? '' : loanOf(findList('l_loan'), g.id) ? row('sp-returned', ICON.hand, 'It’s back', loanOf(findList('l_loan'), g.id).n + ' gave it back') : row('lend-open', ICON.hand, 'Lend to someone', 'Remember who has it'))
      + (g.dbId || codesOf(g).length ? row('report-open', ICON.flag, 'Report a problem', 'Wrong barcode, name or details') : '')
      + (n ? row('plays-clear', ICON.history, 'Clear play history', n + (n === 1 ? ' play' : ' plays')) : '')
      + row('remove', ICON.trash, 'Remove from my collection', '', ' lib-danger-text')
      + '</section>';
  }
  if (st.newList) {
    const n = st.newList;
    const kinds = n.special ? '' : '<div class="lib-styles" role="radiogroup" aria-label="Kind of list">' + LIST_STYLES.map(([k, t, sub, art]) =>
      '<button class="lib-check-row lib-style" role="radio" aria-checked="' + (n.style === k) + '" data-act="new-style" data-v="' + k + '">' + art + '<span><strong>' + t + '</strong><span>' + sub + '</span></span><span class="lib-radio-dot"></span></button>').join('')
      + (n.renameId || n.forGame ? '' : '<h3>Ready-made</h3><div class="lib-ready">' + READY.filter(k => !(SPECIALS[k] && SPECIALS[k].id && findList(SPECIALS[k].id))).map(k => { const x = READY_TEXT(k); return '<button class="lib-style lib-ready-one" role="radio" aria-checked="' + (n.style === k) + '" data-act="new-style" data-v="' + k + '"><strong>' + x.name + '</strong><span>' + x.sub + '</span></button>'; }).join('') + '</div>') + '</div>';
    return sheetHead(n.special ? 'Rename list' : n.renameId ? 'Name and type' : 'New list', 'new-close')
      + '<label class="lib-label" for="lib-list-name">List name</label><input id="lib-list-name" class="lib-input" maxlength="40" autocomplete="off" placeholder="' + esc(READY_TEXT(n.style).name || 'Party night, Want to play…') + '" value="' + esc(n.name) + '">'
      + kinds + '<div class="lib-seg lib-goal" id="lib-goal"' + (n.style === 'challenge' && !n.renameId ? '' : ' hidden') + '>' + [[10, '10 × 10'], [5, '5 × 5']].map(([g, t]) => '<button class="' + (n.goal === g ? 'on' : '') + '" aria-pressed="' + (n.goal === g) + '" data-act="new-goal" data-v="' + g + '">' + t + '</button>').join('') + '</div>'
      + '<div class="lib-notes-done"><button class="lib-primary" data-act="new-save">' + (n.renameId ? 'Save' : n.style === 'group' ? 'Next: pick the games' : 'Create list') + '</button></div></section>';
  }
  if (st.lend) {
    const g = games().find(x => x.id === st.lend.id); if (!g) return '';
    const L = findList('l_loan'), past = L ? Object.values(L.extra.to).map(t => t.n) : [];
    const names = [...new Set(friendList().map(f => f.name).concat(past))].slice(0, 14);
    return sheetHead('Who has ' + g.name + '?', 'lend-close') + (names.length ? '<div class="lib-wrap">' + names.map(x => '<button class="lib-pill lib-pill-wide" data-act="lend-save" data-v="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' : '')
      + '<label class="lib-label" for="lib-lend-name">' + (names.length ? 'Or type a name' : 'Their name') + '</label><input id="lib-lend-name" class="lib-input" maxlength="24" autocomplete="off" placeholder="Aunt May" value="' + esc(st.lend.name) + '">'
      + '<button class="lib-primary" data-act="lend-save">Lend it</button></section>';
  }
  if (st.gd) return groupDraftHTML(st.gd);
  if (st.share) return sheetHead(st.share.title, 'share-close') + (st.share.url ? '<img class="lib-share-img" src="' + st.share.url + '" alt="Your list as a picture">' : '<div class="lib-loading">Making your picture…</div>')
    + '<div class="lib-two lib-share-acts"><button class="lib-secondary" data-act="share-save"' + (st.share.url ? '' : ' disabled') + '>Save picture</button><button class="lib-primary" data-act="share-go"' + (st.share.url ? '' : ' disabled') + '>Share</button></div></section>';
  if (st.tierFor) {
    const L = findList(st.listView || st.list), g = L && itemsOf(L).find(x => x.id === st.tierFor);
    if (!L || !g) return '';
    const cur = L.tiers[g.id] || '';
    return sheetHead(g.name, 'tier-close') + '<div class="lib-tier-picks">' + TIERS.map(t => '<button class="lib-t lib-t-' + t + '" aria-pressed="' + (cur === t) + '" aria-label="' + t + ' tier" data-act="tier-set" data-v="' + t + '">' + t + '</button>').join('') + '</div>'
      + (cur ? '<button class="lib-secondary" data-act="tier-set" data-v="">Take it out of ' + cur + ' tier</button>' : '') + '</section>';
  }
  if (st.fpick) {
    const row = TONIGHT.find(r => r[0] === st.fpick);
    if (row) return sheetHead(row[0] === 'time' ? 'Longest play time' : row[1], 'fpick-close')
      + '<div class="lib-sheet-pills">' + pills(row[2], st[row[0]], row[0]) + '</div>'
      + (row[0] === 'players' && st.players ? '<button class="lib-secondary" data-act="players" data-v="' + st.players + '">Any number of players</button>' : '')
      + (row[0] === 'time' && st.time ? '<button class="lib-secondary" data-act="time" data-v="' + st.time + '">Any length</button>' : '')
      + '</section>';
  }
  if (st.sortOpen) {
    const cur = currentSort();
    return sheetHead('Sort by', 'sort-close')
      + sortOptions().map(([k, , label]) => '<button class="lib-radio' + (cur === k ? ' on' : '') + '" role="radio" aria-checked="' + (cur === k) + '" data-act="sort-pick" data-v="' + k + '"><span>' + label + '</span><span class="lib-radio-dot"></span></button>').join('')
      + '<p class="lib-note lib-center-text">Remembered for this view.</p></section>';
  }
  if (st.saveSheet && st.gameId) {
    const g = games().find(x => x.id === st.gameId);
    if (!g) return '';
    return sheetHead('Save ' + g.name + ' to…', 'save-close')
      + inOrder(listsState.lists).filter(l => l.style !== 'shame' && l.style !== 'loan').map(l => {
        const on = l.games.includes(g.id);
        const sub = l.kind === 'fav' ? 'Your favorite games' : l.kind === 'top10' ? (on ? 'Ranked #' + (l.games.indexOf(g.id) + 1) : l.games.length >= TOP10_MAX ? 'Full — remove a game first' : l.games.length + ' of 10') : l.style === 'challenge' ? l.games.length + ' of ' + l.extra.goal + ' games' : l.games.length + (l.games.length === 1 ? ' game' : ' games') + (on && l.tiers[g.id] ? ' · in ' + l.tiers[g.id] + ' tier' : styleWord(l) ? ' · ' + styleWord(l) : '');
        return '<button class="lib-check-row" role="checkbox" aria-checked="' + on + '" data-act="save-toggle" data-v="' + esc(l.id) + '"><span class="lib-list-badge lib-badge-' + l.kind + '" aria-hidden="true">' + (l.kind === 'fav' ? ICON.heart : l.kind === 'top10' ? '10' : esc(l.name.slice(0, 1).toUpperCase())) + '</span>'
          + '<span><strong>' + esc(l.name) + '</strong><span>' + sub + (l.public ? ' · on profile' : '') + '</span></span><span class="lib-box' + (on ? ' on' : '') + '">' + (on ? ICON.check : '') + '</span></button>';
      }).join('')
      + '<button class="lib-check-row lib-new-row" data-act="new-list" data-v="game">' + ICON.plus + '<span><strong>New list</strong></span></button>'
      + '<button class="lib-primary" data-act="save-close">Done</button></section>';
  }
  if (st.report && st.gameId) {
    const g = games().find(x => x.id === st.gameId);
    if (!g) return '';
    const r = st.report;
    return sheetHead('Something wrong?', 'report-close')
      + '<p class="lib-note">What’s off with <strong>' + esc(g.name) + '</strong>?</p>'
      + '<div role="radiogroup" aria-label="What’s wrong">' + REPORT_REASONS.map(([k, label]) => '<button class="lib-radio' + (r.reason === k ? ' on' : '') + '" role="radio" aria-checked="' + (r.reason === k) + '" data-act="report-reason" data-v="' + k + '"><span>' + label + '</span><span class="lib-radio-dot"></span></button>').join('') + '</div>'
      + '<label class="lib-label" for="lib-report-note">Tell us more (optional)</label>'
      + '<textarea id="lib-report-note" class="lib-input lib-textarea" maxlength="300" placeholder="e.g. It’s the Seafarers expansion">' + esc(r.note) + '</textarea>'
      + '<p class="lib-note lib-center-text">Your own collection stays as it is. If enough players report a barcode, it goes back to “check this”.</p>'
      + '<button class="lib-primary" data-act="report-send"' + (r.reason ? '' : ' disabled') + '>Send report</button></section>';
  }
  if (st.pickFor) {
    const L = findList(st.pickFor);
    if (!L) return '';
    return sheetHead('Add to ' + L.name, 'pick-close')
      + '<div class="lib-pick-list">' + sortGames(games(), 'az', null).map(g => { const on = L.games.includes(g.id); return '<button class="lib-check-row" role="checkbox" aria-checked="' + on + '" data-act="pick-toggle" data-v="' + esc(g.id) + '"><span class="lib-mini" style="background:' + COVER_PATTERNS[coverPattern(g)] + ', ' + coverColor(g) + '"></span><span><strong>' + esc(g.name) + '</strong><span>' + esc([playersLabel(g), timeLabel(g)].filter(Boolean).join(' · ')) + '</span></span><span class="lib-box' + (on ? ' on' : '') + '">' + (on ? ICON.check : '') + '</span></button>'; }).join('') + '</div>'
      + '<button class="lib-primary" data-act="pick-close">Done</button></section>';
  }
  return '';
}
function afterSheets() {
  const note = document.getElementById('lib-report-note');
  if (note) note.addEventListener('input', () => { if (st.report) st.report.note = note.value; });
  const input = document.getElementById('lib-list-name');
  if (input) { input.addEventListener('input', () => { st.newList.name = input.value; }); if (st.newList.renameId) setTimeout(() => { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }, 60); }
  const who = document.getElementById('lib-lend-name');
  if (who) who.addEventListener('input', () => { if (st.lend) st.lend.name = who.value; });
}

// List settings: show on profile, ranking (drag to reorder), remove games, rename/delete.
function renderListScreen() {
  const L = findList(st.listView);
  if (!L) { st.listView = null; return ''; }
  if (L.group) return groupEditHTML(L);
  const own = !isSpecial(L), auto = L.style === 'shame' || L.style === 'loan';
  const all = games();
  const items = auto ? [] : L.games.map(id => all.find(g => g.id === id)).filter(Boolean);
  const tier = L.style === 'tier', movable = items.length > (tier ? 0 : 1);
  let h = '<div class="lib-screen lib-slide"><header class="lib-head"><button class="lib-icon" data-act="list-back" aria-label="Back to the list">' + ICON.back + '</button>'
    + '<div class="lib-title"><h1>Edit ' + esc(L.name) + '</h1><span>' + (auto ? countOf(L) : items.length) + (L.kind === 'top10' ? ' of 10' : countOf(L) === 1 ? ' game' : ' games') + (movable ? ' · hold a game to move it' : '') + '</span></div></header>';
  h += '<div class="lib-list-scroll">';
  if (!auto && !(L.kind === 'top10' && L.games.length >= TOP10_MAX) && !(L.style === 'challenge' && L.games.length >= L.extra.goal)) h += '<button class="lib-add-row" data-act="list-add">' + ICON.plus + 'Add games</button>';
  if (auto) h += '<p class="lib-note">' + (L.style === 'shame' ? 'This list fills itself with every game you haven’t played yet.' : 'Lend a game and take it back on the list itself.') + '</p>';
  else if (!items.length) h += '<div class="lib-empty lib-empty-inline"><strong>No games yet</strong><span>' + (L.kind === 'fav' ? 'You can also tap the heart on any game’s page.' : 'You can also add games from their own pages.') + '</span></div>';
  const row = (g, i) => { const t = L.tiers[g.id] || ''; return '<li class="lib-rank-row" data-id="' + esc(g.id) + '">'
    + (L.ranked ? '<span class="lib-rank-num" style="color:' + rankColor(i) + '">' + (i + 1) + '</span>' : tier ? '<button class="lib-tier-chip ' + (t ? 'lib-t lib-t-' + t : '') + '" data-act="tier-open" data-id="' + esc(g.id) + '" aria-label="' + esc(g.name) + ': ' + (t ? t + ' tier' : 'no tier yet') + '. Change">' + (t || '?') + '</button>' : '')
    + miniHTML(g)
    + '<button class="lib-rank-text" data-act="game" data-id="' + esc(g.id) + '"' + (movable ? ' aria-describedby="lib-move-help"' : '') + '><strong>' + esc(g.name) + '</strong><span>' + esc([ratingNum(g) ? '★ ' + ratingNum(g) : '', playersLabel(g), timeLabel(g)].filter(Boolean).join(' · ')) + '</span></button>'
    + '<button class="lib-rank-x" data-act="list-remove" data-id="' + esc(g.id) + '" aria-label="Remove ' + esc(g.name) + ' from ' + esc(L.name) + '">' + ICON.close + '</button></li>'; };
  const byId = new Map(items.map(g => [g.id, g]));
  h += '<ol class="lib-rank-list" id="lib-rank-list">' + (tier && items.length
    ? tierGroups(items.map(g => g.id), L.tiers).filter(([t, ids]) => t || ids.length).map(([t, ids]) => '<li class="lib-tier-head" data-tier="' + t + '">' + (t ? t + ' tier' : 'Not placed yet') + '</li>' + ids.map(id => row(byId.get(id), 0)).join('')).join('')
    : items.map(row).join('')) + '</ol>';
  if (movable) h += '<span class="lib-sr" id="lib-move-help">Hold and drag to move, or use the up and down arrow keys.</span>';
  if (own) h += '<button class="lib-check-row lib-public" role="switch" aria-checked="' + L.public + '" data-act="list-public"><span><strong>Show on my profile</strong><span>' + (L.public ? 'Friends can see this list' : 'Only you can see this list') + '</span></span><span class="lib-switch' + (L.public ? ' on' : '') + '"></span></button>';
  if (L.kind === 'custom') h += '<div class="lib-two lib-list-actions"><button class="lib-secondary" data-act="list-rename">' + (own ? 'Name and type' : 'Rename') + '</button><button class="lib-secondary lib-danger-text" data-act="list-delete">Delete list</button></div>';
  h += '</div></div>';
  return h;
}

// Edit list: hold a row anywhere and drag it (a mouse drags right away). On a tier list the rows move
// between the tier headings too. The rows really move in the page, so the end result is read from it.
const rankColor = i => ['#f2c14e', '#c9ccd6', '#d08a52'][i] || 'var(--muted, #9c9ab8)';
const ROW_HOLD_MS = 260;
let rd = null;
function rdDown(e) {
  if (rd || !(st.listView || (st.home && st.view === 'shelf')) || (e.button != null && e.button > 0) || !e.target.closest || e.target.closest('.lib-rank-x, .lib-tier-chip')) return;
  const li = e.target.closest('#lib-rank-list .lib-rank-row, #lib-all-lists > li[data-id]');
  if (!li || li.parentElement.children.length < 2) return;
  rd = { li, list: li.parentElement, cards: li.parentElement.id === 'lib-all-lists', x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, pid: e.pointerId, mouse: e.pointerType === 'mouse', active: false };
  if (!rd.mouse) rd.timer = setTimeout(rdStart, ROW_HOLD_MS);
}
function rdStart() {
  if (!rd) return;
  if (!rd.li.isConnected) { rd = null; return; }
  const r = rd.li.getBoundingClientRect(), ghost = rd.li.cloneNode(true);
  ghost.classList.add('lib-row-ghost'); ghost.setAttribute('aria-hidden', 'true');
  ghost.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;';
  root().appendChild(ghost);
  Object.assign(rd, { active: true, ghost, top: r.top, left: r.left, w: r.width, h: r.height, was: rowOrder(rd.list) });
  if (rd.cards) { // the places the cards can have, in the grid itself (the cards glide, the places don't)
    const g = rd.list.getBoundingClientRect();
    rd.slots = [...rd.list.querySelectorAll('li[data-id]')].map(x => { const b = x.getBoundingClientRect(); return [b.left - g.left + b.width / 2, b.top - g.top + b.height / 2]; });
  }
  rd.li.classList.add('lib-row-slot');
  try { haptic(18); } catch {}
  edgeScroll(rd.list.closest('.lib-list-scroll'), () => (rd && rd.active ? rd.ly : null), rdPlace);
  rdPlace();
}
function rdMove(x, y) {
  if (!rd) return;
  rd.lx = x; rd.ly = y;
  if (!rd.active) {
    if (Math.hypot(x - rd.x, y - rd.y) < 8) return;
    if (!rd.mouse) { clearTimeout(rd.timer); rd = null; return; } // scrolling
    rdStart(); if (!rd) return;
  }
  rdPlace();
}
function rdPlaceCard() {
  const { li, list, ghost, slots } = rd, dx = rd.lx - rd.x, dy = rd.ly - rd.y, g = list.getBoundingClientRect();
  ghost.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(1.04)';
  const cx = rd.left + dx + rd.w / 2 - g.left, cy = rd.top + dy + rd.h / 2 - g.top;
  let to = 0, best = Infinity;
  slots.forEach(([x, y], i) => { const d = Math.hypot(x - cx, y - cy); if (d < best) { best = d; to = i; } });
  const cards = [...list.querySelectorAll('li[data-id]')], at = cards.indexOf(li);
  if (to === at) return;
  slide(cards.filter(x => x !== li), () => list.insertBefore(li, to > at ? cards[to].nextSibling : cards[to]));
  try { haptic(6); } catch {}
}
function rdPlace() {
  if (rd.cards) { rdPlaceCard(); return; }
  const { li, list, ghost } = rd, dy = rd.ly - rd.y;
  ghost.style.transform = 'translateY(' + dy + 'px) scale(1.02)';
  const c = rd.top + dy + rd.h / 2 - list.getBoundingClientRect().top;
  const others = [...list.children].filter(x => x !== li);
  let ref = others.find(x => x.offsetTop + x.offsetHeight / 2 > c) || null;
  if (ref && ref === others[0] && ref.classList.contains('lib-tier-head')) ref = others[1] || null; // nothing goes above the first tier
  if (ref === li.nextElementSibling) return;
  slide(others, () => list.insertBefore(li, ref));
  try { haptic(6); } catch {}
  list.querySelectorAll('.lib-rank-num').forEach((n, i) => { n.textContent = i + 1; n.style.color = rankColor(i); });
  const num = ghost.querySelector('.lib-rank-num'), mine = li.querySelector('.lib-rank-num'); if (num) { num.textContent = mine.textContent; num.style.color = mine.style.color; }
}
async function rdEnd() {
  if (!rd) return;
  const d = rd; rd = null;
  clearTimeout(d.timer);
  if (!d.active) return;
  sdNoClick = Date.now();
  d.ghost.remove(); d.li.classList.remove('lib-row-slot');
  if (rowOrder(d.list) !== d.was) { saveRowOrder(d.list); try { haptic(10); } catch {} }
  render();
}
function rowOrder(list) { return [...list.children].map(x => x.dataset.id || '#' + x.dataset.tier).join('|'); }
// What the list shows now becomes the list. The save itself isn't waited for: it is on this phone already.
function saveRowOrder(list) {
  if (list.id === 'lib-all-lists') { saveListOrder([...list.querySelectorAll('li[data-id]')].map(x => x.dataset.id)); return; }
  const L = findList(st.listView); if (!L) return;
  let t = '';
  const order = [], tiers = Object.assign({}, L.tiers);
  [...list.children].forEach(x => {
    if (x.dataset.id == null) { t = x.dataset.tier; return; }
    order.push(x.dataset.id);
    if (L.style === 'tier') { if (t) tiers[x.dataset.id] = t; else delete tiers[x.dataset.id]; }
  });
  keepList(Object.assign({}, L, { games: order.concat(L.games.filter(id => !order.includes(id))), tiers }));
  if (!L.style) { st.sorts['list:' + L.id] = 'rank'; saveSorts(); } // so the shelf shows this order too
}
// Up and down arrows on a row do the same without dragging
function onDragKey(e) {
  const b = e.target.closest && e.target.closest('#lib-rank-list .lib-rank-text, #lib-all-lists .lib-rank-text');
  const card = b && b.closest('#lib-all-lists'); // cards sit side by side: left and right too
  if (!b || !(card ? /^Arrow/ : /^Arrow(Up|Down)$/).test(e.key)) return false;
  e.preventDefault();
  const li = b.closest('li'), list = li.parentElement, up = e.key === 'ArrowUp' || e.key === 'ArrowLeft', to = up ? li.previousElementSibling : li.nextElementSibling;
  if (!to || (card && !to.dataset.id) || (up && !to.previousElementSibling && to.classList.contains('lib-tier-head'))) return true;
  list.insertBefore(up ? li : to, up ? to : li);
  saveRowOrder(list); render();
  const again = [...document.querySelectorAll('#' + list.id + ' .lib-rank-text')].find(x => x.dataset.id === li.dataset.id);
  if (again) again.focus();
  return true;
}
// While something is dragged near the top or bottom of a scroller, keep scrolling it
function edgeScroll(box, at, moved) {
  const step = () => {
    const y = at(); if (y == null || !box || !box.isConnected) return;
    const r = box.getBoundingClientRect(), d = y < r.top + 56 ? y - r.top - 56 : y > r.bottom - 56 ? y - r.bottom + 56 : 0;
    if (d) { const was = box.scrollTop; box.scrollTop += Math.max(-9, Math.min(9, d / 5)); if (box.scrollTop !== was) moved(); }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ── Rendering ──
function root() { return document.getElementById('library'); }
const ICON = {
  expand: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg>',
  shelves: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11h18M3 20h18M7 11V5h3v6M14 11V7h3v4M7 20v-5h3v5M14 20v-6h3v6"/></svg>',
  wall: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M9.200 3.5v17M14.800 3.5v17M3.5 12h17"/></svg>',
  bolt: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 3L5 14h6l-1 7 8-11h-6z"/></svg>',
  back: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  search: '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  plus: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  filters: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>',
  grid: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
  close: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  rotate: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/></svg>',
  die: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/></svg>',
  barcode: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7V5a1 1 0 011-1h2M17 4h2a1 1 0 011 1v2M20 17v2a1 1 0 01-1 1h-2M7 20H5a1 1 0 01-1-1v-2M8 8v8M11 8v8M14 8v8M17 8v8"/></svg>',
  pencil: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  camera: '<svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  gallery: '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg>',
  paste: '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h4"/></svg>',
  sort: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/></svg>',
  heart: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 20s-7-4.4-9.2-8.6C1.3 8.4 3 5 6.4 5c2 0 3.4 1.1 4.1 2.4h3C14.2 6.1 15.6 5 17.6 5 21 5 22.7 8.4 21.2 11.4 19 15.6 12 20 12 20z"/></svg>',
  more: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  flag: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 21V4h11l-2 4 2 4H6"/></svg>',
  history: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4M12 8v4l3 2"/></svg>',
  trash: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
  list: '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor"/></svg>',
  share: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M8 7.5L12 3.500l4 4M6 11.500H5.500A1.500 1.500 0 0 0 4 13v6a1.500 1.500 0 0 0 1.500 1.500h13A1.500 1.500 0 0 0 20 19v-6a1.500 1.500 0 0 0-1.500-1.500H18"/></svg>'.replace(/\.500/g, '.5'),
  hand: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h13M13.5 4.5L17 8l-3.5 3.5M20 16H7M10.5 12.5L7 16l3.500 3.5"/></svg>'.replace('.500', '.5'),
  grip: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
  play: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12-7.5z"/></svg>',
  chevron: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  person: '<svg class="lib-band-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>',
  clock: '<svg class="lib-band-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  down: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  check: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L19 7"/></svg>',
};
// Tonight filters: [state key, label, [value, text] choices]
const TONIGHT = [
  ['players', 'Players', [[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6+']]],
  ['time', 'Up to', [[30, '30m'], [60, '1h'], [90, '1.5h'], [120, '2h']]],
  ['type', 'Type', [['all', 'All'], ['coop', 'Co-op'], ['competitive', 'Versus'], ['party', 'Party'], ['teams', 'Teams']]],
];
// Short screens get the one-row Tonight filters (see render).
function shortScreen() { return (window.innerHeight || 800) < 700; }
let wasShort = null; // what the filters on screen were drawn for
function tonightHTML() {
  wasShort = shortScreen();
  if (wasShort) {
    // Short phones: one row of buttons; each opens its choices in a sheet,
    // which leaves room for 2 rows of full-size tiles.
    return '<div class="lib-tonight-row" role="group" aria-label="Tonight filters">' + TONIGHT.map(([key, label, opts]) => {
      const cur = opts.find(o => o[0] === st[key]);
      const on = key === 'type' ? st.type !== 'all' : !!st[key];
      return '<button class="lib-drop' + (on ? ' on' : '') + '" data-act="fpick" data-v="' + key + '" aria-haspopup="dialog"><span>' + (key === 'time' && !cur ? 'Time' : label) + '</span>' + (cur ? cur[1] : 'Any') + ICON.down + '</button>';
    }).join('') + '</div>';
  }
  return '<section class="lib-tonight" aria-label="Tonight filters">'
      + TONIGHT.map(([key, label, opts]) => '<div class="lib-row lib-row-' + key + '"><span>' + label + '</span><div>' + pills(opts, st[key], key) + '</div></div>').join('')
      + '</section>';
}
window.addEventListener('resize', () => {
  const now = shortScreen();
  if (wasShort !== null && now !== wasShort) { if (st.open && !st.gameId && !st.add && !st.edit && st.view !== 'shelf') swapTonight(); }
});
// The phone's keyboard coming and going is a resize too, so only the filters change here (v598). Drawing the whole
// page put the cursor back in the search box, which opened the keyboard again, for ever.
function swapTonight() {
  const old = root().querySelector('.lib-tonight, .lib-tonight-row');
  if (!old) return;
  old.outerHTML = tonightHTML();
  layoutPages();
}
function pills(list, current, act) {
  return list.map(([v, l]) => '<button class="lib-pill' + (current === v ? ' on' : '') + '" aria-pressed="' + (current === v) + '" data-act="' + act + '" data-v="' + v + '">' + l + '</button>').join('');
}

// The game whose photo is being picked: the one in the editor, or the one on "Looks right?"
function photoDraft() { return st.edit ? st.edit.draft : st.add && st.add.step === 'confirm' ? st.add.draft : null; }
// Which screen is showing. Redrawing the same one keeps its place and skips the slide-in.
let shownKey = '';
function screenKey() {
  return st.crop && photoDraft() ? 'crop' : st.edit ? 'edit:' + (st.edit.id || 'new') : st.add ? 'add:' + st.add.step
    : st.gameId ? 'game:' + st.gameId : st.listView ? 'list' : st.show ? 'show' : st.view === 'shelf' && st.home ? 'lists' : 'main';
}
const SCROLLERS = '.lib-edit, .lib-add, .lib-game-scroll, .lib-list-scroll, .lib-board';
// ── Shelf ↔ game page: the cover you tap grows into the page's cover, and goes back to its place (v617, cover-flight.js) ──
const BIG = '.lib-game-top > .lib-cover';
let tapped = null, moveAt = 0, moveT = 0;
// The cover shown with a game's button: on a tile, or beside its name on a list
const coverOf = b => b && (b.querySelector('.lib-art') || b.querySelector('.lib-cover') || (b.closest('li') || b).querySelector('.lib-mini'));
// The page's own cover stays hidden until the moving one lands on it, also when the page is redrawn meanwhile
const holdBig = el => () => { el.classList.add('lib-landing'); return () => el.classList.remove('lib-landing'); };
// What comes in with the cover: 'lib-rise' the game page, 'lib-fade' the shelf
function comeIn(el, how) {
  clearTimeout(moveT);
  el.classList.remove('lib-rise', 'lib-fade'); el.style.removeProperty('--past');
  el.classList.add(how); moveAt = Date.now();
  // lib-still: without it the usual slide-in would play once these are gone
  moveT = setTimeout(() => { el.classList.add('lib-still'); el.classList.remove('lib-rise', 'lib-fade'); el.style.removeProperty('--past'); moveAt = 0; }, MOVE * 1.8);
}
// The screen being left, taken out so that it can fade over the new one
function lift(el) {
  const old = el.firstElementChild;
  if (!old) return null;
  const at = [old, ...old.querySelectorAll('*')].filter(x => x.scrollLeft || x.scrollTop).map(x => [x, x.scrollLeft, x.scrollTop]);
  old.remove();
  [old, ...old.querySelectorAll('[id]')].forEach(x => x.removeAttribute('id'));
  return () => {
    const veil = document.createElement('div');
    veil.className = 'lib-leaving'; veil.setAttribute('aria-hidden', 'true'); veil.inert = true;
    veil.addEventListener('scroll', e => e.stopImmediatePropagation(), true); // putting the pages back must not turn the new shelf's page
    veil.appendChild(old); el.appendChild(veil);
    at.forEach(([x, l, t]) => { x.scrollLeft = l; x.scrollTop = t; });
    setTimeout(() => veil.remove(), MOVE * 0.4);
  };
}
// Draws the next screen when it is one of these two trips. False: nothing special, draw as usual
function travel(el, key) {
  const btn = tapped; tapped = null;
  const into = /^game:/.test(key), out = /^game:/.test(shownKey);
  if (stillMotion() || into === out || /^(edit|add|crop)/.test(into ? shownKey : key) || !el.firstElementChild) return false;
  const src = into ? btn && el.contains(btn) && coverOf(btn) : el.querySelector(BIG), from = take(src);
  if (!from) return false;
  const id = shownKey.slice(5);
  src.style.visibility = 'hidden';
  const fade = lift(el);
  comeIn(el, into ? 'lib-rise' : 'lib-fade');
  el.classList.remove('lib-still');
  shownKey = key;
  draw(el);
  if (into) fly(from, el.querySelector(BIG), holdBig(el));
  else fly(from, coverOf([...el.querySelectorAll('[data-act="game"]')].find(b => b.dataset.id === id && onScreen(b))));
  if (fade) fade();
  return true;
}
const onScreen = b => { const r = b.getBoundingClientRect(); return r.left > -r.width / 2 && r.right < innerWidth + r.width / 2 && r.bottom > 0 && r.top < innerHeight; };
function render() {
  const el = root();
  if (!el || (rd && rd.active) || (sd && sd.active)) return; // never redraw under a finger that is moving a game
  const key = screenKey(), same = key === shownKey && !!el.firstElementChild;
  if (!same && travel(el, key)) return;
  if (same && moveAt) el.style.setProperty('--past', Math.min(MOVE * 2, Date.now() - moveAt) + 'ms'); // redrawn while it comes in: carry on, don't start over
  const old = same && el.querySelector(SCROLLERS), top = old ? old.scrollTop : 0;
  const sheetOf = () => { const all = el.querySelectorAll('.lib-sheet'); return all[all.length - 1] || null; };
  const sheetName = x => x && (x.getAttribute('aria-label') || x.getAttribute('aria-labelledby'));
  const was = same ? sheetOf() : null, wasName = sheetName(was), wasTop = was ? was.scrollTop : 0;
  const picks = was && was.querySelector('.lib-pick-list'), picksTop = picks ? picks.scrollTop : 0;
  shownKey = key;
  el.classList.toggle('lib-still', same);
  draw(el);
  const now = top ? el.querySelector(SCROLLERS) : null;
  if (now) now.scrollTop = top;
  // A pop-up that was already open stays where it is instead of sliding up again
  const sheet = wasName ? sheetOf() : null;
  if (sheet && sheetName(sheet) === wasName) {
    sheet.style.animation = 'none'; sheet.scrollTop = wasTop;
    const list = picksTop ? sheet.querySelector('.lib-pick-list') : null; if (list) list.scrollTop = picksTop;
  }
}
function draw(el) {
  stopStackCamera();
  if (st.crop && photoDraft()) { el.innerHTML = renderCrop(); afterCrop(); return; }
  if (st.edit) { el.innerHTML = renderEditor() + renderEditSheet() + renderTagSheet(); afterEditor(); afterTagSheet(); return; }
  if (st.add) { el.innerHTML = renderAdd(); afterAdd(); return; }
  if (st.gameId) { el.innerHTML = renderGame() + renderSheets(); afterSheets(); fitCoverNames(el); loadPlays().then(changed => { if (changed && st.open && st.gameId && !st.noteSheet) render(); }); return; }
  if (st.listView) { el.innerHTML = renderListScreen() + renderSheets(); afterSheets(); return; }
  if (st.show && st.view === 'shelf' && canShow(currentList())) { drawShowcase(el); return; }
  if (st.view === 'shelf' && st.home) { el.innerHTML = listsPageHTML() + renderSheets(); afterSheets(); const b = el.querySelector('.lib-home'); b.scrollTop = st.homeTop || 0; return; }
  const shelf = st.view === 'shelf';
  const L = currentList();
  const all = games();
  const list = filtered();
  let h = '<div class="lib-screen lib-tabbed' + (shelf ? ' lib-on-shelf' : '') + '">';
  h += '<header class="lib-head">'
    + '<button class="lib-icon" data-act="' + (L ? 'to-lists' : 'close') + '" aria-label="' + (L ? 'Back to your lists' : 'Back') + '">' + ICON.back + '</button>';
  if (st.searching && !shelf) {
    h += '<label class="lib-search"><span class="lib-sr">Search your games</span>' + ICON.search
      + '<input id="lib-search-input" type="search" placeholder="Search your games" value="' + esc(st.search) + '" autocomplete="off"></label>'
      + '<button class="lib-icon" data-act="search-close" aria-label="Close search">' + ICON.close + '</button>';
  } else {
    const n = L ? countOf(L) : all.length;
    h += '<div class="lib-title"><h1>' + (L ? esc(L.name) : shelf ? 'My Collection' : 'Find a Game') + '</h1><span>' + (!shelf ? 'What fits tonight?' : L ? n + (L.kind === 'top10' ? ' of 10' : n === 1 ? ' game' : ' games') : countLabel(n)) + (L && L.group ? ' · ' + Object.keys(L.group.members).length + ' people' : shelf && n > 1 && canArrange() ? ' · hold to move' : L && L.public ? ' · on profile' : L && styleWord(L) ? ' · ' + styleWord(L) : '') + '</span></div>';
    if (!shelf) h += '<button class="lib-icon" data-act="search" aria-label="Search your games">' + ICON.search + '</button>';
    else {
      if (L && canShow(L)) h += '<button class="lib-icon" data-act="show-open" aria-label="Showcase: only the games">' + ICON.expand + '</button>';
      if (L || n) h += '<button class="lib-icon" data-act="more" aria-label="' + (L ? 'Edit, sort and share' : 'Sort and Showcase') + '">' + ICON.more + '</button>';
      if (!L) h += '<button class="lib-icon lib-icon-accent" data-act="add" aria-label="Add a game">' + ICON.plus + '</button>';
    }
  }
  h += '</header>';
  if (!shelf) {
    h += tonightHTML();
    const more = moreFilterCount();
    h += '<div class="lib-fit"><span>' + (list.length === all.length ? (all.length ? 'All ' + all.length + ' games' : '') : list.length + ' of ' + all.length + ' fit tonight') + '</span>'
      + (st.players || st.time || st.type !== 'all' || st.search || more ? '<button data-act="clear">Clear</button>' : '')
      + '<button class="lib-sort-btn" data-act="sort" aria-label="Sort: ' + esc(sortLabel(true)) + '">' + ICON.sort + esc(sortLabel()) + '</button>'
      + '<button data-act="filters">More filters' + (more ? ' (' + more + ')' : '') + '</button></div>';
  }
  h += '<div class="lib-pager" id="lib-pager"></div><div class="lib-dots" id="lib-dots"></div>';
  if (!shelf) h += '<div class="lib-foot"><button class="lib-pick" data-act="pick">' + ICON.die + '<span>' + (st.picked ? 'Tonight: ' + esc((all.find(g => g.id === st.picked) || {}).name || '') : 'Pick one for us') + '</span></button></div>';
  h += tabsHTML() + '</div>';
  if (st.filtersOpen) h += renderFilters(list.length);
  h += renderSheets() + renderTagSheet();
  el.innerHTML = h;
  afterSheets();
  layoutPages();
  const input = document.getElementById('lib-search-input');
  // Only when the search was just opened: any other redraw must leave a keyboard you put away where it is
  if (input && st.searchFocus) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  st.searchFocus = false;
}

// ── Showcase (v603): only the games of the list you're on, and a way back. Two looks: covers edge to
// edge (wall), or standing on shelves. Scrolls up and down; st.showTop keeps the place while a game is open.
const canShow = L => (L ? !L.group && countOf(L) > 0 : games().length > 0); // a group list's games may not be yours
let lookT = 0;
function drawShowcase(el) {
  const L = currentList(), list = filtered(), shelves = st.showLook === 'shelves';
  const cell = g => '<li><button class="lib-tile" data-act="game" data-id="' + esc(g.id) + '" aria-label="' + esc(g.name) + '">' + coverHTML(g, { bare: true }) + '</button></li>';
  el.innerHTML = '<div class="lib-show lib-show-' + (shelves ? 'shelves' : 'wall') + '" style="--lib-shape:' + (tileShape.w / tileShape.h).toFixed(4) + '"><h1 class="lib-sr">' + esc(L ? L.name : 'My Collection') + '</h1><ul>' + list.map(cell).join('')
    + '<li class="lib-show-fill" aria-hidden="true"></li>'.repeat((3 - list.length % 3) % 3) + '</ul></div>'
    + '<button class="lib-show-btn" data-act="show-close" aria-label="Back">' + ICON.back + '</button>'
    + '<button class="lib-show-btn lib-show-look" data-act="show-look" aria-label="' + (shelves ? 'Show as a wall' : 'Show on shelves') + '">' + (shelves ? ICON.wall : ICON.shelves) + '</button>';
  el.querySelector('.lib-show').scrollTop = st.showTop;
  fitCoverNames(el);
  wakeLook();
}
// The look button goes faint after a few seconds; any touch or scroll brings it back
function wakeLook() {
  const b = root().querySelector('.lib-show-look'); if (!b) return;
  b.classList.remove('lib-away'); clearTimeout(lookT);
  lookT = setTimeout(() => { const x = root().querySelector('.lib-show-look'); if (x && x !== document.activeElement) x.classList.add('lib-away'); }, 4000);
}

// Find a Game tile for a tile this wide: the picture (photo crop shape) + black info band.
function framedTile(w, ratio) {
  const band = Math.round(Math.min(48, Math.max(32, w * 0.33)));
  return { band, h: w * ratio + band };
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
  if (sd && sd.active) return; // a game is being moved: sdArrange keeps the page as it is
  const special = currentList();
  if (isSpecial(special)) { layoutSpecial(pager, special); return; }
  if (special && special.group && st.gtView !== 'mine') { layoutGroup(pager, special); return; }
  const all = games(), list = filtered();
  if (!list.length) {
    watchPager(pager);
    pageCount = 0;
    pager.innerHTML = all.length
      ? '<div class="lib-empty"><strong>Nothing fits tonight</strong><span>Try fewer filters, or a longer time.</span><button data-act="clear">Clear filters</button></div>'
      : '<div class="lib-empty"><strong>Your collection is empty</strong><span>Add your first game and it gets its own cover.</span><button data-act="add">Add a game</button></div>';
    const L = currentList();
    if (L && all.length) pager.innerHTML = '<div class="lib-empty"><strong>' + esc(L.name) + ' is empty</strong><span>' + (L.kind === 'fav' ? 'Tap the heart on any game to add it here.' : 'Add games from here, or from any game’s page.') + '</span><button data-act="list-add">Add games</button></div>';
    renderDots();
    return;
  }
  const W = pager.clientWidth, H = pager.clientHeight;
  if (W && H && boardOn()) { layoutBoard(pager, list, W); return; }
  if (!W || !H) return; // not laid out yet; the resize observer calls again
  // Same page on every device: 3 columns. Find a Game shows 2 rows at the fixed
  // tile shape; the Shelf shows 4. A very short screen drops to fewer rows.
  const padX = 20, padY = 4, gap = 10, cols = 3, minTileH = 104;
  const browse = st.view !== 'shelf';
  let tileW = (W - padX * 2 - gap * (cols - 1)) / cols;
  let rows, tileH;
  if (browse) {
    // Find a Game keeps the tile shape photos are cropped to: 2 rows, centred.
    // On a short phone the tiles get a little smaller (same shape) to fit 2 rows.
    // Each tile = the picture (that shape) + black info band, so the
    // tile is taller than the picture; tiles narrow only when 2 rows won't fit.
    const ratio = tileShape.h / tileShape.w;
    const twoRowH = (H - padY * 2 - gap) / 2;
    rows = twoRowH >= 110 ? 2 : 1;
    const maxH = rows === 2 ? twoRowH : H - padY * 2;
    while (tileW > 50 && framedTile(tileW, ratio).h > maxH) tileW -= 1;
    tileH = framedTile(tileW, ratio).h;
  } else {
    // The Shelf fills its space with 4 rows.
    rows = Math.max(1, Math.min(4, Math.floor((H - padY * 2 + gap) / (minTileH + gap))));
    tileH = (H - padY * 2 - gap * (rows - 1)) / rows;
    rememberTileShape(tileW, tileH, st.view);
  }
  const perPage = rows * cols;
  // Top 10 in ranked order: #1 sits alone in the top middle, the rest follow
  // from the next row (10 games = exactly one 3 × 4 page).
  const L10 = currentList();
  const crown = !browse && cols === 3 && rows >= 2 && L10 && L10.kind === 'top10' && currentSort() === 'rank';
  const pages = [];
  // A list ends with its own "Add to…" tile (not while a game is being moved, or when nothing is left to add)
  const canAdd = L10 && list.length < all.length && !(L10.kind === 'top10' && L10.games.length >= TOP10_MAX);
  const items = canAdd ? list.concat([{ addTile: true }]) : list;
  for (let i = 0; i < items.length;) { const n = crown && !i ? perPage - 2 : perPage; pages.push(items.slice(i, i + n)); i += n; }
  pageCount = pages.length;
  const ft = browse ? framedTile(tileW, tileShape.h / tileShape.w) : null;
  const tpl = 'grid-template-columns:repeat(' + cols + ',' + tileW.toFixed(1) + 'px);grid-auto-rows:' + tileH.toFixed(1) + 'px;gap:' + gap + 'px;padding:' + padY + 'px ' + padX + 'px;'
    + (browse ? 'align-content:center;--lib-band:' + ft.band + 'px;' : '');
  watchPager(pager);
  pager.innerHTML = pages.map((pg, i) => '<div class="lib-page' + (browse && tileW >= 135 ? ' lib-page-icons' : '') + '" style="' + tpl + '" aria-label="Page ' + (i + 1) + ' of ' + pages.length + '">'
    + pg.map((g, j) => { const rk = g.addTile ? 0 : rankOf(g); const place = crown && !i ? (j === 0 ? ' style="grid-column:2"' : j === 1 ? ' style="grid-column-start:1"' : '') : ''; if (g.addTile) return '<button class="lib-tile lib-add-tile"' + place + ' data-act="list-add"><span>' + ICON.plus + '<b>Add to ' + esc(L10.name) + '</b></span></button>'; return '<button class="lib-tile"' + place + ' data-act="game" data-id="' + esc(g.id) + '" aria-label="' + esc((rk ? '#' + rk + ' ' : '') + g.name) + '">' + coverHTML(g, { picked: g.id === st.picked, rank: rk, fav: isFavorite(g.id), bare: st.view === 'shelf', framed: browse }) + '</button>'; }).join('')
    + '</div>').join('');
  fitCoverNames(pager);
  st.page = Math.min(st.page, pages.length - 1);
  pager.scrollLeft = st.page * pager.clientWidth;
  renderDots();
}
// A tier list on the shelf: one row per tier, covers side by side; hold a cover to move it (v596)
function boardOn() { const L = currentList(); return !!L && L.style === 'tier' && currentSort() === 'rank' && (!L.group || st.gtView === 'mine'); }
function boardTile(g, w, act) {
  return '<button class="lib-tile" style="width:' + w + 'px;height:' + Math.round(w * Math.min(1.42, tileShape.h / tileShape.w)) + 'px" data-act="' + act + '" data-id="' + esc(g.id) + '" aria-label="' + esc(g.name) + '">' + coverHTML(g, { bare: true }) + '</button>';
}
const boardTileW = W => Math.floor((W - 40 - 44 - 12 - 18) / 4);
const tierRow = (t, inside) => '<section class="lib-tier" data-tier="' + t + '" aria-label="' + (t ? t + ' tier' : 'Not placed yet') + '"><b class="lib-tier-name' + (t ? ' lib-t lib-t-' + t : '') + '">' + (t || '?') + '</b><div>' + inside + '</div></section>';
function putBoard(pager, html) {
  const old = pager.querySelector('.lib-board'), y = old ? old.scrollTop : 0;
  watchPager(pager);
  pageCount = 1; st.page = 0;
  pager.innerHTML = '<div class="lib-board">' + html + '</div>';
  pager.querySelector('.lib-board').scrollTop = y;
  pager.scrollLeft = 0;
  fitCoverNames(pager);
  renderDots();
}
function layoutBoard(pager, list, W) {
  const L = currentList(), byId = new Map(list.map(g => [g.id, g])), w = boardTileW(W);
  putBoard(pager, (L.group ? groupTabs(L) : '') + tierGroups(list.map(g => g.id), L.tiers).filter(([t, ids]) => t || ids.length).map(([t, ids]) =>
    tierRow(t, ids.map(id => boardTile(byId.get(id), w, L.group ? 'gt-tile' : 'game')).join('') + (t ? '' : '<span class="lib-tier-hint">Hold a game, then drag it into a tier' + (L.group ? ', or tap it' : '') + '</span>'))).join('')
    + (!L.group && list.length < games().length ? '<button class="lib-add-row" data-act="list-add">' + ICON.plus + 'Add games</button>' : ''));
}
// The ready-made lists (special-lists.js) are rows with a button, not covers
function layoutSpecial(pager, L) { putBoard(pager, specialHTML(L, spCtx())); }

// ── Group tier lists (v597, group-tiers.js) ──
const groupTabs = L => '<div class="lib-seg lib-gt-tabs">' + [['mine', 'My tiers'], ['group', 'The group'], ['compare', 'Compare']].map(([k, t]) => '<button class="' + (st.gtView === k ? 'on' : '') + '" aria-pressed="' + (st.gtView === k) + '" data-act="gt-view" data-v="' + k + '">' + t + '</button>').join('') + '</div>';
function layoutGroup(pager, L) {
  const S = groupStats(L), W = pager.clientWidth, wait = S.people - S.ranked;
  let h = groupTabs(L) + '<p class="lib-note lib-gt-note">' + (wait ? S.ranked + ' of ' + S.people + ' have ranked. ' + (wait === 1 ? '1 to go.' : wait + ' to go.') : 'Everyone has ranked.') + '</p>';
  if (st.gtView === 'group') {
    const w = boardTileW(W), by = t => S.per.filter(x => x.tier === t).sort((a, b) => a.avg - b.avg || a.g.name.localeCompare(b.g.name));
    h += TIERS.concat('').filter(t => t || by('').length).map(t => tierRow(t, by(t).map(x => boardTile(x.g, w, 'gt-who')).join('') + (t ? '' : '<span class="lib-tier-hint">Nobody has placed these yet</span>'))).join('');
  } else {
    const near = S.near;
    if (near.length) h += '<div class="lib-sp-top lib-gt-near"><span>You agree most with</span><strong>' + esc(near[0].name) + '</strong>' + (near.length > 1 ? '<span>and least with ' + esc(near[near.length - 1].name) + '</span>' : '') + '</div>';
    const word = x => (x.votes.length < 2 ? 'Waiting for more votes' : x.spread === 0 ? 'Everyone agrees' : x.spread >= 3 ? 'Big argument!' : x.spread === 2 ? 'Some disagree' : 'Close');
    h += S.per.slice().sort((a, b) => b.spread - a.spread || b.votes.length - a.votes.length || a.g.name.localeCompare(b.g.name)).map(x => '<div class="lib-gt-row" data-gt="' + esc(x.g.id) + '">' + miniHTML(x.g) + '<div class="lib-sp-text"><strong>' + esc(x.g.name) + '</strong><span>' + word(x) + '</span><div class="lib-gt-votes">'
      + x.votes.sort((a, b) => TIERS.indexOf(a.t) - TIERS.indexOf(b.t)).map(v => '<span><b class="lib-t lib-t-' + v.t + '">' + v.t + '</b>' + esc(v.name) + '</span>').join('') + '</div></div></div>').join('');
  }
  putBoard(pager, h);
}
function groupEditHTML(L) {
  const ms = Object.entries(L.group.members).sort((a, b) => (b[0] === L.group.by) - (a[0] === L.group.by) || a[1].name.localeCompare(b[1].name));
  return '<div class="lib-screen lib-slide"><header class="lib-head"><button class="lib-icon" data-act="list-back" aria-label="Back to the list">' + ICON.back + '</button><div class="lib-title"><h1>' + esc(L.name) + '</h1><span>' + L.items.length + ' games · ' + ms.length + ' people</span></div></header><div class="lib-list-scroll">'
    + (L.mine ? '<div class="lib-two"><button class="lib-secondary" data-act="gd-more" data-v="games">Add games</button><button class="lib-secondary" data-act="gd-more" data-v="friends">Add friends</button></div>' : '')
    + ms.map(([uid, m]) => { const n = Object.keys(m.tiers || {}).filter(k => L.group.games[k]).length; return '<div class="lib-gt-person">' + faceHTML(m) + '<span class="lib-sp-text"><strong>' + esc(m.name) + '</strong><span>' + (n >= L.items.length ? 'Ranked every game' : n ? 'Ranked ' + n + ' of ' + L.items.length : 'Hasn’t ranked yet') + (uid === L.group.by ? ' · made this list' : '') + '</span></span></div>'; }).join('')
    + '<button class="lib-secondary lib-danger-text" data-act="gt-end">' + (L.mine ? 'Delete for everyone' : 'Leave this list') + '</button></div></div>';
}
const faceHTML = m => '<span class="lib-gt-face" style="background:' + esc(m.color || '#7c5cbf') + '">' + (window.isImageAvatar && window.isImageAvatar(m.avatar) ? '<img src="' + esc(m.avatar) + '" alt="">' : esc((m.name || '?').slice(0, 1).toUpperCase())) + '</span>';
function groupDraftHTML(d) {
  const L = d.gid ? findList('gt:' + d.gid) : null, row = (act, id, on, art, name, sub) => '<button class="lib-check-row" role="checkbox" aria-checked="' + on + '" data-act="' + act + '" data-v="' + esc(id) + '">' + art + '<span><strong>' + esc(name) + '</strong><span>' + esc(sub) + '</span></span><span class="lib-box' + (on ? ' on' : '') + '">' + (on ? ICON.check : '') + '</span></button>';
  const go = (n, text, off) => '<button class="lib-primary" data-act="gd-go"' + (off || d.busy ? ' disabled' : '') + '>' + (d.busy ? 'Saving…' : text) + '</button></section>';
  if (d.step === 'games') {
    const list = sortGames(games(), 'az', null).filter(g => !L || !hasGame(L, g.name)), n = d.games.size;
    return sheetHead(L ? 'Add games' : 'Pick the games', 'gd-close') + '<p class="lib-note">Friends don’t need to own them.</p>'
      + '<div class="lib-pick-list">' + (list.map(g => row('gd-game', g.id, d.games.has(g.id), miniHTML(g), g.name, [playersLabel(g), timeLabel(g)].filter(Boolean).join(' · '))).join('') || '<p class="lib-note">Every game you own is in it.</p>') + '</div>'
      + go(n, L ? (n ? 'Add ' + n + (n === 1 ? ' game' : ' games') : 'Pick a game') : n < 2 ? 'Pick at least 2 games' : 'Next: pick friends · ' + n + ' games', L ? !n : n < 2);
  }
  const fr = friendList().filter(f => !L || !L.group.members[f.uid]), n = d.friends.size;
  return sheetHead(L ? 'Add friends' : 'Who’s ranking?', 'gd-close') + (fr.length ? '<p class="lib-note">It shows up in their My Collection. Everyone ranks on their own phone.</p>' : '<p class="lib-note">' + (L ? 'All your friends are in it.' : 'Add a friend first, from Friends on your Profile.') + '</p>')
    + '<div class="lib-pick-list">' + fr.map(f => row('gd-friend', f.uid, d.friends.has(f.uid), faceHTML(f), f.name, 'Friend')).join('') + '</div>'
    + go(n, !n ? 'Pick a friend' : L ? 'Add ' + n + (n === 1 ? ' friend' : ' friends') : 'Create with ' + n + (n === 1 ? ' friend' : ' friends'), !n);
}
async function groupGo() {
  const d = st.gd; if (!d || d.busy) return;
  if (d.step === 'games' && !d.gid) { d.step = 'friends'; render(); return; }
  const pick = games().filter(g => d.games.has(g.id)).map(g => ({ name: g.name, color: coverColor(g), pattern: coverPattern(g) })), who = friendList().filter(f => d.friends.has(f.uid));
  d.busy = true; render();
  try {
    if (d.gid) await addToGroup(findList('gt:' + d.gid), pick, who);
    else { const id = await createGroup(d.name, pick, who); openList(id); }
    st.gd = null; try { haptic(20); } catch {}
  } catch (e) { d.busy = false; if (window.showAlert) window.showAlert(whyNot(e)); }
  render();
}

// ── A list as a picture (v597, list-picture.js) ──
async function openShare() {
  const L = currentList(); if (!L) return;
  const title = L.name, mark = st.share = { title }; render();
  const list = L.games.map(id => itemsOf(L).find(g => g.id === id)).filter(Boolean), me = String(getSavedName() || '').trim();
  const look = g => ({ name: g.name, color: coverColor(g), pattern: coverPattern(g), photo: usesPhoto(g) ? g.photo : '', square: photoSquare(g) });
  let o = { title, look, by: (me ? me + '’s ' : 'My ') + (L.style === 'tier' ? 'tier list' : L.ranked ? 'ranking' : 'list') };
  if (L.group && st.gtView !== 'mine') {
    const S = groupStats(L); o.by = 'Ranked together by ' + Object.values(L.group.members).filter(m => Object.keys(m.tiers || {}).length).map(m => m.name).join(', ');
    o.rows = TIERS.map(t => [t, S.per.filter(x => x.tier === t).sort((a, b) => a.avg - b.avg).map(x => x.g)]);
  } else if (L.style === 'tier') o.rows = tierGroups(list.map(g => g.id), L.tiers).filter(([t]) => t).map(([t, ids]) => [t, ids.map(id => list.find(g => g.id === id))]);
  else { const sorted = filtered(); o.games = sorted.map(g => ({ g, n: L.ranked ? L.games.indexOf(g.id) + 1 : 0 })); }
  if (o.rows && !o.rows.some(x => x[1].length)) { st.share = null; render(); if (window.showAlert) window.showAlert('Put a game in a tier first, then share it.'); return; }
  try { const blob = await listPicture(o); if (st.share !== mark) return; st.share = { title, blob, url: URL.createObjectURL(blob) }; }
  catch { if (st.share !== mark) return; st.share = null; if (window.showAlert) window.showAlert('The picture could not be made. Try again.'); }
  render();
}
function closeShare() { if (st.share && st.share.url) URL.revokeObjectURL(st.share.url); st.share = null; }
function savePicture() {
  const a = document.createElement('a'); a.href = st.share.url; a.download = (st.share.title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'My list') + '.png';
  document.body.appendChild(a); a.click(); a.remove();
}
async function sharePicture() {
  const file = new File([st.share.blob], 'sidekick-list.png', { type: 'image/png' }), data = { files: [file], title: st.share.title };
  if (!(navigator.canShare && navigator.canShare(data))) { savePicture(); return; } // computers: save it instead
  try { await navigator.share(data); } catch (e) { if (e && e.name !== 'AbortError') savePicture(); }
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
  const row = (act, on, title) => '<button class="lib-check-row" role="switch" aria-checked="' + on + '" data-act="' + act + '"><span><strong>' + title + '</strong></span><span class="lib-switch' + (on ? ' on' : '') + '"></span></button>';
  return '<div class="lib-sheet-back" data-act="filters-close"></div>'
    + '<section class="lib-sheet" role="dialog" aria-modal="true" aria-label="More filters"><div class="lib-grip"></div>'
    + '<div class="lib-sheet-head"><h2>More filters</h2>' + (moreFilterCount() ? '<button data-act="filters-reset">Reset</button>' : '') + '</div>'
    + tagFilterHTML()
    + row('fav', st.favorites, 'Only my favorites') + row('solo', st.solo, 'Can be played solo')
    + '<button class="lib-primary" data-act="filters-close">' + (count === 1 ? 'Show 1 game' : 'Show ' + count + ' games') + '</button></section>';
}

// Game presets for this game (v557, v612). They live in profile-sync.js; presets.js edits them, tours.js hosts them.
function presetsFor(g) {
  if (!window.currentUser || !window.getVoicePresets) return [];
  const key = v => String(v || '').trim().toLowerCase();
  return window.getVoicePresets().filter(p => {
    const b = p && p.boardGame;
    if (!b || !b.name) return false;
    if (b.cid && games().some(x => x.id === b.cid)) return b.cid === g.id;
    return (b.dbId && g.dbId && String(b.dbId) === String(g.dbId)) || key(b.name) === key(g.name);
  });
}
function presetsHTML(g) {
  const list = presetsFor(g);
  if (!list.length) return ''; // made from the ⋯ menu
  const DIR = { cw: 'Left', ccw: 'Right', both: 'Both ways' }, FEAT = { nudge: 'Nudge', awards: 'Awards', vp: 'Victory Points' };
  return '<section class="lib-presets" aria-label="Game presets for ' + esc(g.name) + '">' + list.map(p => {
    const sub = [p.turn && DIR[p.turn.passDirection]].concat(Object.keys(FEAT).filter(k => p.features && p.features[k]).map(k => FEAT[k])).filter(Boolean).join(' · ');
    return '<div class="lib-preset-row"><button class="lib-preset-main" data-act="preset-edit" data-v="' + esc(p.id) + '" aria-label="Edit preset ' + esc(p.name) + '"><span class="lib-preset-face">' + ICON.bolt + '</span><span class="lib-lists-text"><strong>' + esc(p.name) + '</strong><span>' + esc(sub) + '</span></span></button>'
      + '<button class="lib-preset-host" data-act="preset-host" data-v="' + esc(p.id) + '" aria-label="Host ' + esc(p.name) + '">Host</button></div>';
  }).join('') + '</section>';
}

function renderGame() {
  const g = games().find(x => x.id === st.gameId);
  if (!g) { st.gameId = null; return ''; }
  const types = CATS.filter(c => (g.categories || []).includes(c[0])).map(c => c[1]);
  const tags = [...new Set((g.mechanics || []).map(tagLabel))].filter(Boolean);
  const a = g.minPlayers || g.maxPlayers || 0, b = Math.max(a, g.maxPlayers || 0);
  const facts = [[b ? (a === b ? b : a + '–' + b) + (b === 1 ? ' player' : ' players') : '', timeLabel(g)].filter(Boolean).join(' · '), types.join(' · ')].filter(Boolean);
  let h = '<div class="lib-screen lib-slide">';
  const fav = isFavorite(g.id);
  h += '<header class="lib-head"><button class="lib-icon" data-act="game-back" aria-label="Back to My Collection">' + ICON.back + '</button><div class="lib-title"></div>'
    + '<button class="lib-icon lib-fav' + (fav ? ' on' : '') + '" data-act="fav-game" aria-pressed="' + fav + '" aria-label="' + (fav ? 'Remove from favorites' : 'Add to favorites') + '">' + ICON.heart + '</button>'
    + '<button class="lib-text-btn" data-act="edit">Edit</button>'
    + '<button class="lib-icon" data-act="game-menu" aria-haspopup="dialog" aria-label="More options">' + ICON.more + '</button></header>';
  h += '<div class="lib-game-scroll">';
  h += '<div class="lib-game-top">' + coverHTML(g, { big: true, bare: true })
    + '<div class="lib-game-info"><h1>' + esc(g.name) + '</h1>' + (facts.length ? '<p class="lib-facts">' + facts.map(esc).join('<br>') + '</p>' : '') + ratingHTML(starsOf(g), 'game', true)
    + (tags.length ? '<div class="lib-tags">' + tags.slice(0, 6).map(t => '<span>' + esc(t) + '</span>').join('') + '</div>' : '') + '</div></div>';
  h += '<button class="lib-primary lib-play-btn" data-act="play-tonight">' + ICON.play + 'Play this tonight</button>';
  const lent = loanOf(findList('l_loan'), g.id);
  if (lent) h += '<div class="lib-lent">' + ICON.hand + '<span><strong>' + esc(lent.n) + ' has this game</strong><span>' + esc(loanLine(lent)) + '</span></span><button class="lib-sp-btn" data-act="sp-returned">It’s back</button></div>';
  h += presetsHTML(g);
  const inLists = listsWith(g.id).filter(l => l.kind !== 'fav' && l.style !== 'loan');
  if (legendary()) h += '<button class="lib-lists-row" data-act="save-sheet">' + ICON.list + '<strong>' + (inLists.length ? 'In ' + inLists.map(l => esc(l.name)).join(', ') : 'Save to a list') + '</strong><span>' + (inLists.length ? 'Change lists' : 'Choose') + '</span></button>';
  h += playHistoryHTML(g, st.playsAll);
  h += notesCardHTML(g);
  h += '</div></div>';
  return h;
}

function renderAdd() {
  const a = st.add;
  let h = '<div class="lib-screen lib-slide">';
  // A scanned barcode that players haven't confirmed yet: ask before trusting it
  const info = a.step === 'confirm' && a.upc && !a.unknownUpc ? barcodeInfo(a.upc) : null;
  const unsure = !!(info && !info.confirmed && a.draft && a.draft.dbId && String(info.id) === String(a.draft.dbId));
  const heading = a.step === 'search' ? 'Add a game' : a.step === 'confirm' ? (unsure ? 'Is this your game?' : 'Looks right?') : a.step === 'stack' ? 'Scan a stack' : a.step === 'needs' ? 'New barcodes' : 'Added';
  if (a.step === 'stack' || a.step === 'needs') {
    h += '<header class="lib-head"><button class="lib-icon" data-act="' + (a.step === 'stack' ? 'stack-close' : 'needs-close') + '" aria-label="' + (a.step === 'stack' ? 'Stop scanning' : 'Close') + '">' + ICON.close + '</button>'
      + '<div class="lib-title"><h1>' + heading + '</h1></div></header>';
    if (a.step === 'stack') {
      h += '<div class="lib-add lib-stack">'
        + '<div class="lib-stack-cam" id="lib-stack-cam"><span class="lib-stack-aim" aria-hidden="true"></span></div>'
        + '<p class="lib-stack-status" id="lib-stack-status" role="status" aria-live="polite"></p>'
        + '<div class="lib-results" id="lib-stack-list"></div></div>'
        + '<div class="lib-added-bar" id="lib-add-bar"></div>';
    } else {
      const left = a.needs || [];
      h += '<div class="lib-add"><p class="lib-note">SideKick doesn’t know ' + (left.length === 1 ? 'this barcode' : 'these barcodes') + ' yet. Find the game for each one and every player’s next scan of that box fills it in.</p>'
        + '<div class="lib-results">' + left.map(c => '<div class="lib-result-wrap"><div class="lib-result lib-result-quick lib-stack-row"><span class="lib-mini lib-mini-code" aria-hidden="true">' + ICON.barcode + '</span>'
          + '<span class="lib-result-text"><strong>New barcode</strong><span>' + esc(c) + '</span></span></div>'
          + '<button class="lib-find" data-act="needs-find" data-v="' + esc(c) + '">Find game</button></div>').join('') + '</div>'
        + '<div class="lib-grow"></div><button class="lib-secondary" data-act="needs-skip">Skip for now</button></div>';
    }
    return h + '</div>';
  }
  h += '<header class="lib-head">'
    + (a.step === 'confirm' ? '<button class="lib-icon" data-act="add-back" aria-label="Back to search">' + ICON.back + '</button>' : '<button class="lib-icon" data-act="add-close" aria-label="Close">' + ICON.close + '</button>')
    + '<div class="lib-title"><h1>' + heading + '</h1></div></header>';
  if (a.step === 'search') {
    // Search, Scan and Add by hand stay put; only the results scroll
    h += '<div class="lib-add-head"><div class="lib-add-find"><label class="lib-search lib-search-big"><span class="lib-sr">Game name</span>' + ICON.search + '<input id="lib-add-input" type="search" placeholder="Game name" value="' + esc(a.query) + '" autocomplete="off"></label>'
      + '<button class="lib-scan-btn" data-act="scan" aria-label="' + (a.unknownUpc ? 'Scan again' : 'Scan barcodes') + '">' + ICON.barcode + 'Scan</button></div>'
      + '<button class="lib-add-row lib-by-hand" data-act="by-hand">' + ICON.pencil + (a.unknownUpc ? 'Not listed? Create it' : 'Not listed? Add it by hand') + '</button></div><div class="lib-add">'
      + (a.unknownUpc
        ? '<div class="lib-new-code">' + ICON.barcode + '<div><strong>New barcode</strong><span>Pick the game below if it’s listed. If not, tap “Create it” above. Either way SideKick remembers this barcode, so the next scan by anyone fills everything in.</span></div></div>'
        : '')
      + '<span class="lib-label" id="lib-add-label"></span><div class="lib-results" id="lib-add-results"></div></div>'
      + '<div class="lib-added-bar" id="lib-add-bar" hidden></div>';
  } else if (a.step === 'confirm') {
    const d = a.draft;
    if (!legendary()) a.coverMode = 'designed';
    h += '<div class="lib-add"><div class="lib-center">' + (a.coverMode === 'photo' && !d.photo
      ? '<button class="lib-photo-drop" data-act="ed-photo" data-v="camera">' + ICON.camera + '<span>Tap to take a photo of the box</span></button>'
      : coverHTML(d, { big: true })) + '</div>'
      + (legendary() ? '<div class="lib-seg"><button class="' + (a.coverMode === 'photo' ? '' : 'on') + '" data-act="add-cover" data-v="designed">Designed cover</button><button class="' + (a.coverMode === 'photo' ? 'on' : '') + '" data-act="add-cover" data-v="photo">My photo</button></div>' : '');
    if (a.coverMode !== 'photo') h += '<div class="lib-swatches"><div class="lib-swatches-center">' + colorSwatches(d) + '</div><div class="lib-swatches-center">' + patternSwatches(d) + '</div></div>';
    else h += photoButtonsHTML(d) + (d.photo ? '' : '<p class="lib-note lib-center-text">Without a photo it gets a designed cover.</p>') + photoInputsHTML();
    h += '<div class="lib-stats"><div><span>Players</span><strong>' + esc(playersLabel(d).replace('p', '') || '–') + '</strong></div><div><span>Time</span><strong>' + esc(timeLabel(d) || '–') + '</strong></div><div><span>Type</span><strong>' + esc(TYPE_LABEL[gameType(d)] || '–') + '</strong></div></div>'
      + (unsure
        ? '<div class="lib-trust"><span class="lib-trust-chip">' + esc(statusLabel(info)) + '</span><p class="lib-note lib-center-text">This barcode isn’t confirmed yet. Check the box, then tell us. Your answer helps everyone who scans it.</p></div><div class="lib-grow"></div>'
          + '<button class="lib-primary" data-act="add-save">Yes, add ' + esc(d.name) + '</button><button class="lib-secondary" data-act="add-notit">No, find the right game</button></div>'
        : '<p class="lib-note lib-center-text">You can change any detail later from the game’s page.</p><div class="lib-grow"></div>'
          + '<button class="lib-primary" data-act="add-save">Add to my collection</button></div>');
  } else {
    const d = a.draft;
    h += '<div class="lib-add lib-done"><div class="lib-land">' + coverHTML(d, { big: true }) + '<span class="lib-badge">' + ICON.check + '</span></div>'
      + '<strong class="lib-done-title">' + esc(d.name) + ' is in your collection</strong><span class="lib-note">That makes ' + countLabel(games().length) + '.</span><div class="lib-grow"></div>'
      + '<div class="lib-two"><button class="lib-secondary" data-act="add-again">Add another</button><button class="lib-primary" data-act="add-shelf">See my collection</button></div></div>';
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
  if (!dbCache || !dbCache.length) { try { dbCache = await loadGameDatabase(); } catch { dbCache = []; } }
  if (st.add !== a || a.step !== 'search') return; // the screen changed while loading
  const q = normSearch(a.query);
  const owned = new Set(games().map(g => String(g.name || '').toLowerCase()));
  let list = dbCache || [];
  if (q) {
    const words = q.split(' ');
    list = list.map(g => {
      const names = [g.name].concat(g.aliases || []).map(normSearch);
      if (!names.some(n => words.every(w => n.includes(w)))) return null;
      // Best first: exact name, then names that start with the search, then the rest
      const score = names.some(n => n === q) ? 0 : names.some(n => n.startsWith(q)) ? 1 : names.some(n => (' ' + n).includes(' ' + q)) ? 2 : 3;
      return { g, score };
    }).filter(Boolean).sort((x, y) => x.score - y.score || (x.g.expansionOf ? 1 : 0) - (y.g.expansionOf ? 1 : 0) || (x.g.community ? 1 : 0) - (y.g.community ? 1 : 0) || x.g.name.length - y.g.name.length).map(x => x.g);
  } else {
    // Empty search: well-known games first
    list = list.filter(g => !g.expansionOf).sort((x, y) => (x.featured || 999) - (y.featured || 999));
  }
  list = list.slice(0, 30);
  if (label) label.textContent = !q ? (list.length ? (a.unknownUpc ? 'Which game is it?' : 'Games you might have · tap + to add') : '') : (list.length ? list.length + (list.length === 30 ? '+' : '') + (list.length === 1 ? ' match' : ' matches') : (a.unknownUpc ? 'No matches. Create it with the button above.' : 'No matches. Try another spelling, or add it by hand.'));
  box.innerHTML = list.map(g => {
    const draft = draftFromDb(g);
    const isOwned = owned.has(String(g.name || '').toLowerCase());
    const base = g.expansionOf ? (dbCache || []).find(x => x.id === g.expansionOf) : null;
    const meta = (base ? ['Expansion · ' + base.name] : g.community ? ['Added by players', playersLabel(draft)] : [playersLabel(draft), timeLabel(draft), TYPE_LABEL[gameType(draft)]]).filter(Boolean).join(' · ');
    const shownName = base ? shortExpansionName(g.name, base.name) : g.name;
    const just = (a.added || []).find(x => x.dbId === String(g.id));
    const quick = !a.unknownUpc && (just || !isOwned);
    const row = '<button class="lib-result' + (quick ? ' lib-result-quick' : '') + '" data-act="add-pick" data-id="' + esc(g.id) + '"' + (isOwned && !just ? ' data-owned="1"' + (a.unknownUpc ? '' : ' aria-disabled="true"') : '') + (just ? ' data-just="' + esc(just.id) + '"' : '') + '>'
      + '<span class="lib-mini" style="background:' + COVER_PATTERNS[coverPattern(draft)] + ', ' + coverColor(draft) + '"></span>'
      + '<span class="lib-result-text"><strong>' + esc(shownName) + '</strong><span>' + esc(meta) + '</span></span>'
      + (quick ? '' : isOwned ? '<span class="lib-owned' + (a.unknownUpc ? ' lib-owned-link' : '') + '">' + (a.unknownUpc ? 'Link barcode' : 'In collection') + '</span>' : '<span class="lib-result-add">' + ICON.plus + '</span>') + '</button>';
    if (!quick) return row;
    return '<div class="lib-result-wrap">' + row + (just
      ? '<button class="lib-quick on" data-act="add-unquick" data-v="' + esc(just.id) + '" aria-label="' + esc(shownName) + ' added. Tap to undo">' + ICON.check + '</button>'
      : '<button class="lib-quick" data-act="add-quick" data-id="' + esc(g.id) + '" aria-label="Add ' + esc(shownName) + ' to your collection">' + ICON.plus + '</button>') + '</div>';
  }).join('');
}
function renderAddBar() {
  const bar = document.getElementById('lib-add-bar'), a = st.add;
  if (!bar || !a) return;
  const n = (a.added || []).length;
  if (a.step === 'stack') {
    const checks = (a.stackItems || []).filter(x => x.kind === 'check').length;
    bar.hidden = false;
    bar.innerHTML = '<span class="lib-added-text">' + (n || checks ? [n ? n + (n === 1 ? ' game' : ' games') + ' added' + (limit() === Infinity ? '' : ' (' + games().length + ' of ' + limit() + ')') : '', checks ? checks + ' to check' : ''].filter(Boolean).join(' · ') : 'Scan a box to add it') + '</span>'
      + (n ? '<button class="lib-link" data-act="add-undo">Undo</button>' : '') + '<button class="lib-added-done" data-act="stack-done">Done</button>';
    return;
  }
  bar.hidden = !n;
  bar.innerHTML = n ? '<span class="lib-added-text" role="status">' + n + (n === 1 ? ' game' : ' games') + ' added' + (limit() === Infinity ? ' to your collection' : ' · ' + games().length + ' of ' + limit()) + '</span>'
    + '<button class="lib-link" data-act="add-undo">Undo</button><button class="lib-added-done" data-act="add-done">Done</button>' : '';
}

// ── Scan a stack (v525): the camera stays open; each box goes straight onto the shelf ──
const normCode = c => String(c || '').replace(/\D/g, '').replace(/^0+/, '');
// A game can have several barcodes (old and new printings): g.upc plus g.upcs
function codesOf(g) { return [g.upc].concat(g.upcs || []).filter(Boolean); }
function hasCode(g, code) { const k = normCode(code); return !!k && codesOf(g).some(c => normCode(c) === k); }
// EAN-13 / UPC-A / EAN-8 check digit: drops most one-digit misreads
function validCode(code) {
  const d = String(code || '').replace(/\D/g, '');
  if (![8, 12, 13].includes(d.length)) return false;
  const digits = d.split('').map(Number), check = digits.pop();
  let sum = 0;
  digits.reverse().forEach((n, i) => { sum += n * (i % 2 === 0 ? 3 : 1); });
  return (10 - (sum % 10)) % 10 === check;
}
const STACK_PAUSE = 2000; // after each box, wait before reading the next one
let stackCam = false, stackRead = { code: '', n: 0, t: 0 }, stackPauseUntil = 0, stackBusy = Promise.resolve(), beepCtx = null;
function setStackStatus(msg, kind) {
  const el = document.getElementById('lib-stack-status');
  if (el) { el.textContent = msg; el.className = 'lib-stack-status' + (kind ? ' ' + kind : ''); }
}
function stopStackCamera() {
  if (!stackCam) return;
  stackCam = false;
  try { window.Quagga.offDetected(onStackDetected); } catch {}
  try { window.Quagga.stop(); } catch {}
}
function fitStackVideo() {
  const vp = document.getElementById('lib-stack-cam');
  if (vp) vp.querySelectorAll('video,canvas').forEach(el => { el.style.position = 'absolute'; el.style.inset = '0'; el.style.width = '100%'; el.style.height = '100%'; el.style.objectFit = 'cover'; });
}
function startStackCamera() {
  const vp = document.getElementById('lib-stack-cam');
  if (!vp || stackCam) return;
  const Q = window.Quagga;
  if (!Q) { setStackStatus('The scanner needs internet the first time. Check your connection, or add games by name.', 'warn'); return; }
  setStackStatus('Starting camera…');
  try {
    Q.init({
      inputStream: { name: 'Live', type: 'LiveStream', target: vp, constraints: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } },
      decoder: { readers: ['ean_reader', 'upc_reader'] },
      locate: true
    }, err => {
      if (err) { setStackStatus('Camera unavailable. Allow camera access for SideKick, or add games by name.', 'warn'); return; }
      // The screen may have changed while the camera was starting
      if (!st.add || st.add.step !== 'stack' || document.getElementById('lib-stack-cam') !== vp) { try { Q.stop(); } catch {} return; }
      stackCam = true;
      try { Q.offDetected(onStackDetected); } catch {}
      Q.onDetected(onStackDetected);
      Q.start();
      fitStackVideo(); setTimeout(fitStackVideo, 500);
      setStackStatus('Point at a barcode. Scan one box after another.');
    });
  } catch (e) { setStackStatus('Camera unavailable. Allow camera access for SideKick, or add games by name.', 'warn'); }
}
function beep() {
  try {
    beepCtx = beepCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = beepCtx.createOscillator(), g = beepCtx.createGain();
    o.frequency.value = 1320; g.gain.value = 0.06;
    o.connect(g); g.connect(beepCtx.destination);
    o.start(); o.stop(beepCtx.currentTime + 0.08);
  } catch {}
}
// The camera reports the same code many times a second, and sometimes misreads one
// digit: a code counts once it is read twice in a row, and each box only once.
function onStackDetected(result) {
  const code = String((result && result.codeResult && result.codeResult.code) || '').replace(/\D/g, '');
  const a = st.add;
  if (!code || !a || a.step !== 'stack') return;
  const now = Date.now();
  if (now < stackPauseUntil) { stackRead = { code: '', n: 0, t: 0 }; return; } // pause after the last box
  if (!validCode(code)) return;
  if (stackRead.code === code && now - stackRead.t < 1500) stackRead.n++; else stackRead = { code, n: 1, t: now };
  stackRead.t = now;
  if (stackRead.n < 3) return; // the same code three times in a row
  stackRead = { code: '', n: 0, t: 0 };
  stackPauseUntil = now + STACK_PAUSE;
  const key = normCode(code);
  if (a.seen[key]) { setStackStatus('Already scanned that one. Next box in a moment…'); setTimeout(stackReady, STACK_PAUSE); return; }
  a.seen[key] = now;
  stackBusy = stackBusy.then(() => stackScanned(code)).then(() => setTimeout(stackReady, Math.max(0, stackPauseUntil - Date.now()))).catch(() => {});
}
function stackReady() {
  const a = st.add;
  if (!a || a.step !== 'stack' || Date.now() < stackPauseUntil) return;
  const el = document.getElementById('lib-stack-status');
  if (el && !/^Camera|^The scanner/.test(el.textContent)) setStackStatus('Ready for the next box.');
}
async function stackScanned(code) {
  const a = st.add;
  if (!a || a.step !== 'stack') return;
  try { haptic(25); } catch {}
  beep();
  const key = normCode(code);
  let item;
  const ownedByCode = games().find(g => hasCode(g, key));
  if (ownedByCode) item = { code, kind: 'owned', name: ownedByCode.name };
  else {
    try { await loadGameDatabase(); } catch {}
    const match = findGameByBarcode(code);
    const info = match ? barcodeInfo(code) : null;
    const ownedByName = match && games().find(g => g.dbId === String(match.id) || String(g.name || '').toLowerCase() === String(match.name || '').toLowerCase());
    if (match && info && !info.confirmed) { // players haven't confirmed this barcode: ask
      item = { code, kind: 'check', name: match.name, dbId: String(match.id), draft: draftFromDb(match), ownedId: ownedByName ? ownedByName.id : '', label: statusLabel(info) };
    } else if (ownedByName) { // another printing of a game you own: keep this barcode on it too
      await addCodeTo(ownedByName, code);
      item = { code, kind: 'owned', name: ownedByName.name, extra: true };
    } else if (match && shelfFull()) { // no room: say so on its row (undoing a game lets it be scanned again)
      item = { code, kind: 'full', name: match.name, draft: draftFromDb(match) };
      if (!a.toldFull) { a.toldFull = true; showFull(); }
    } else if (match) {
      const game = Object.assign({ id: 'cg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8), addedAt: Date.now(), coverMode: 'designed' }, draftFromDb(match), { upc: code });
      if (!(await saveNew(game))) return;
      if (st.add !== a) return;
      a.added = (a.added || []).concat([{ id: game.id, dbId: String(match.id) }]);
      markCommunityAdd(match.id);
      item = { code, kind: 'added', name: game.name, id: game.id, draft: game };
    } else item = { code, kind: 'new' };
  }
  if (st.add !== a) return;
  a.stackItems.unshift(item);
  setStackStatus(item.kind === 'added' ? 'Added ' + item.name + '. Next box!' : item.kind === 'owned' ? item.name + ' is already in your collection.' : item.kind === 'full' ? 'No room for ' + item.name + '. Your collection is full.' : item.kind === 'check' ? 'Is it ' + item.name + '? Tap Yes or No below.' : 'New barcode. You can name it when you tap Done.', item.kind === 'added' ? 'ok' : item.kind === 'check' || item.kind === 'full' ? 'warn' : '');
  renderStackList(); renderAddBar();
}
function renderStackList() {
  const box = document.getElementById('lib-stack-list'), a = st.add;
  if (!box || !a) return;
  // Boxes waiting for Yes / No come first
  const items = (a.stackItems || []).filter(x => x.kind === 'check').concat((a.stackItems || []).filter(x => x.kind !== 'check'));
  box.innerHTML = items.map(it => {
    const cover = it.draft && it.kind !== 'new' ? '<span class="lib-mini" style="background:' + COVER_PATTERNS[coverPattern(it.draft)] + ', ' + coverColor(it.draft) + '"></span>' : '<span class="lib-mini lib-mini-code" aria-hidden="true">' + ICON.barcode + '</span>';
    if (it.kind === 'check') {
      return '<div class="lib-result-wrap lib-stack-check"><div class="lib-result lib-stack-row">' + cover
        + '<span class="lib-result-text"><strong>' + esc(it.name) + '?</strong><span>' + esc(it.label || 'Not confirmed yet') + '</span></span></div>'
        + '<button class="lib-yesno lib-yes" data-act="stack-yes" data-v="' + esc(it.code) + '" aria-label="Yes, it is ' + esc(it.name) + '">Yes</button>'
        + '<button class="lib-yesno" data-act="stack-no" data-v="' + esc(it.code) + '" aria-label="No, it is not ' + esc(it.name) + '">No</button></div>';
    }
    const sub = it.kind === 'added' ? 'Added to your collection' : it.kind === 'undone' ? 'Taken off again' : it.kind === 'full' ? 'Not added · your collection is full' : it.kind === 'owned' ? (it.extra ? 'In your collection · this barcode saved too' : 'Already in your collection') : 'Name it when you tap Done';
    const right = it.kind === 'added' ? '<button class="lib-quick on" data-act="stack-undo" data-v="' + esc(it.id) + '" aria-label="' + esc(it.name) + ' added. Tap to undo">' + ICON.check + '</button>' : '';
    return '<div class="lib-result-wrap"><div class="lib-result lib-stack-row' + (right ? ' lib-result-quick' : '') + (it.kind === 'undone' ? ' lib-stack-off' : '') + '">' + cover
      + '<span class="lib-result-text"><strong>' + esc(it.kind === 'new' ? 'New barcode' : it.name || 'New barcode') + '</strong><span>' + esc(sub) + '</span></span></div>' + right + '</div>';
  }).join('');
}
async function undoAdded(id) {
  const a = st.add;
  if (!a || !id) return;
  a.added = (a.added || []).filter(x => x.id !== id);
  const it = (a.stackItems || []).find(x => x.id === id && x.kind === 'added');
  if (it) { it.kind = 'undone'; if (a.seen) delete a.seen[normCode(it.code)]; } // scanning it again adds it back
  // Boxes there was no room for can be scanned again now
  (a.stackItems || []).filter(x => x.kind === 'full').forEach(x => { if (a.seen) delete a.seen[normCode(x.code)]; });
  if (a.stackItems) a.stackItems = a.stackItems.filter(x => x.kind !== 'full');
  await deleteCollectionRecord(id);
  await forgetGame(id);
  try { haptic(8); } catch {}
}
// Save one more barcode on a game you own (first one goes in upc, the rest in upcs)
async function addCodeTo(g, code) {
  if (!g || !code || hasCode(g, code)) return;
  const patch = g.upc ? { upcs: (g.upcs || []).concat([String(code)]) } : { upc: String(code) };
  await updateGame(g.id, patch);
}
// Boxes still to name: new barcodes, and ones left unanswered (Yes / No)
function stackNeeds(a) { return (a.stackItems || []).filter(x => x.kind === 'new' || x.kind === 'check').map(x => x.code).reverse(); }
// Yes on a "check" row: add it (or save the barcode on your copy) and count your answer
async function stackAnswer(code, yes) {
  const a = st.add;
  const it = a && (a.stackItems || []).find(x => x.code === code && x.kind === 'check');
  if (!it) return;
  if (!yes) {
    it.kind = 'new';
    setStackStatus('OK. You can name that one when you tap Done.');
  } else {
    const mine = it.ownedId && games().find(g => g.id === it.ownedId);
    if (mine) {
      await addCodeTo(mine, code);
      Object.assign(it, { kind: 'owned', name: mine.name, extra: true });
    } else {
      const game = Object.assign({ id: 'cg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8), addedAt: Date.now(), coverMode: 'designed' }, it.draft, { upc: code });
      if (!(await saveNew(game))) return;
      if (st.add !== a) return;
      a.added = (a.added || []).concat([{ id: game.id, dbId: it.dbId }]);
      Object.assign(it, { kind: 'added', id: game.id, draft: game });
    }
    learnBarcode(code, it.dbId);
    markCommunityAdd(it.dbId);
    try { haptic(15); } catch {}
    setStackStatus('Thanks! ' + it.name + (it.kind === 'added' ? ' is in your collection.' : ' has this barcode now.'), 'ok');
  }
  renderStackList(); renderAddBar();
}
function toShelf() { st.add = null; window._skPendingUPC = ''; goTab('shelf'); }
function afterAdd() {
  if (st.add && st.add.step === 'stack') { renderStackList(); renderAddBar(); startStackCamera(); return; }
  if (st.add && st.add.step === 'needs') return;
  wirePhotoInputs();
  const input = document.getElementById('lib-add-input');
  if (input) {
    input.addEventListener('input', () => { st.add.query = input.value; renderAddResults(); });
    if (!st.add.query) setTimeout(() => input.focus(), 50);
  }
  renderAddResults();
  renderAddBar();
}
// "Root: The Riverfolk Expansion" → "The Riverfolk Expansion" (the base game is shown underneath)
function shortExpansionName(name, baseName) {
  const n = String(name || ''), b = String(baseName || '');
  if (b && n.toLowerCase().startsWith(b.toLowerCase())) {
    const rest = n.slice(b.length).replace(/^\s*[:–—-]\s*/, '').trim();
    if (rest) return rest;
  }
  return n;
}
// Search text: lower case, no accents or punctuation ("Pokémon" = "pokemon", "Tzolk'in" = "tzolkin")
function normSearch(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/['’!.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
// Game database entry → collection record (same mapping the editor uses)
function draftFromDb(g) {
  const CAT_IDS = CATS.map(c => c[0]), MECH_IDS = MECHS.map(m => m[0]);
  const draft = draftFromDbLegacy(g);
  // Current database: categories and mechanics already use the Library's names
  (g.categories || []).forEach(c => { if (CAT_IDS.includes(c) && !draft.categories.includes(c)) draft.categories.push(c); });
  (g.mechanics || []).forEach(m => { if (MECH_IDS.includes(m) && !draft.mechanics.includes(m)) draft.mechanics.push(m); });
  // v574: styles are your own tags, so a found game only gets the ones you already made
  const mine = allTags(games());
  draft.mechanics = [...new Set(draft.mechanics.map(m => mine.find(t => tagKey(t) === tagKey(tagLabel(m)))).filter(Boolean))];
  if (g.id) draft.dbId = String(g.id);
  ['year', 'publisher', 'bestPlayers', 'minAge', 'weight', 'expansionOf'].forEach(k => { if (g[k] !== undefined && g[k] !== '') draft[k] = g[k]; });
  return draft;
}
function draftFromDbLegacy(g) {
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
    if (st.open && st.add) {
      const upc = window._skPendingUPC ? String(window._skPendingUPC) : '';
      // Set the barcode first: the confirm step shows whether players have confirmed it
      st.add.upc = upc; st.add.unknownUpc = '';
      startConfirm(draftFromDb(game || {}));
      return;
    }
    return origAdd && origAdd.apply(this, arguments);
  };
  // A barcode nobody has taught SideKick yet: ask which game it is.
  // Picking one saves the barcode for everyone (learnBarcode on add).
  window._skLibUnknownBarcode = function(code) {
    if (!st.open) return false;
    st.edit = null; st.crop = null;
    st.add = { step: 'search', query: '', draft: null, coverMode: 'designed', upc: String(code), unknownUpc: String(code) };
    render();
    return true;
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
  if (limit() !== Infinity) return; // old Loot Shelf games come over once the account has room for all of them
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
  let tab = 'shelf'; try { tab = localStorage.getItem(PREF_KEY) || tab; } catch {}
  goTab(['shelf', 'lists', 'browse'].includes(tab) ? tab : 'shelf'); // the tab you were on last; the Lists tab opens on all of them
  st.open = true; st.gameId = null; st.add = null; st.edit = null; st.crop = null; st.filtersOpen = false; st.fpick = null; st.page = 0; st.picked = null;
  if (st.noteSheet) { saveNotes(); st.noteSheet = null; }
  st.more = false; st.show = false; st.showTop = 0;
  try { st.showLook = localStorage.getItem(SHOW_KEY) === 'shelves' ? 'shelves' : 'wall'; } catch {}
  st.sortOpen = false; st.saveSheet = false; st.report = null; st.newList = null; st.listView = null; st.pickFor = null; st.tierFor = null; st.lend = null; st.gd = null; closeShare(); st.gtView = 'mine'; st.gameMenu = false; st.tagSheet = null;
  try { st.sorts = JSON.parse(localStorage.getItem(SORT_KEY) || '{}') || {}; } catch { st.sorts = {}; }
  showRoot(el);
  el.innerHTML = '<div class="lib-screen"><div class="lib-loading">Loading your games…</div></div>';
  try { await loadCollection(); } catch {}
  await migrateLootShelf();
  try { await loadLists(); } catch {}
  try { await loadTags(); } catch {}
  watchGroups(true, redrawShelf);
  loadPlays().then(changed => { if (changed) redrawShelf(); }).catch(() => {});
  render();
}
// Something the shelf shows changed elsewhere (a friend ranked, a play was logged): redraw it unless a pop-up is open
function redrawShelf() {
  if (!st.open || st.add || st.edit || st.gameId || st.newList || st.gd || st.lend || st.share || st.tierFor || st.pickFor || st.sortOpen || st.more) return;
  if (st.list !== 'all' && !findList(st.list)) { if (isGroupId(st.list) && st.listView) st.listView = null; if (isGroupId(st.list)) toLists(); }
  if (st.view === 'shelf' || st.listView) render();
}
let awayT = 0;
function showRoot(el) {
  clearTimeout(awayT);
  el.classList.remove('lib-away-now', 'lib-landing', 'lib-plain');
  el.classList.add('show');
  el.setAttribute('aria-hidden', 'false');
  document.body.classList.add('lib-open');
}
// fade: the screen under it is ready, so let this one go gently (Play this tonight)
export function closeLibrary(fade) {
  watchGroups(false);
  stopStackCamera();
  const el = root();
  st.open = false;
  if (el) {
    const gone = () => { el.classList.remove('show', 'lib-away-now'); el.innerHTML = ''; };
    el.setAttribute('aria-hidden', 'true');
    clearTimeout(awayT);
    if (fade === true && !stillMotion()) { el.classList.add('lib-away-now'); awayT = setTimeout(gone, MOVE * 0.4); } else gone();
  }
  document.body.classList.remove('lib-open');
  if (returnFocus && returnFocus.focus) try { returnFocus.focus(); } catch {}
}
function startAdd() { if (shelfFull()) { showFull(); return; } window._skPendingUPC = ''; st.add = { step: 'search', query: '', draft: null, coverMode: 'designed', added: [] }; render(); }
// Put a scanned barcode on a game you own and teach it to SideKick
async function attachBarcode(id, rawCode, dbId) {
  const code = String(rawCode || '').replace(/\D/g, '');
  if (id === 'editor') { // scanning from the editor fills the field
    if (st.edit) { st.edit.draft.upc = code; keepEditorScroll(render); }
    return;
  }
  const g = games().find(x => x.id === id);
  if (!g || !code) return;
  const norm = c => String(c || '').replace(/\D/g, '').replace(/^0+/, '');
  const clash = games().find(x => x.id !== id && hasCode(x, code));
  if (clash) { if (window.showAlert) window.showAlert('That barcode is already on ' + clash.name + '.'); st.gameId = id; render(); return; }
  try { await loadGameDatabase(); } catch {}
  const known = findGameByBarcode(code);
  const target = dbId || g.dbId || (findGameByName(g.name) || {}).id;
  if (known && target && known.id !== target && window.showAlert) {
    window.showAlert('Heads up: SideKick already knows this barcode as ' + known.name + '. It is saved on your copy anyway.');
  }
  // A game can have several barcodes (old and new printings): keep the first, add this one
  const codePatch = !g.upc || norm(g.upc) === norm(code) ? { upc: code } : hasCode(g, code) ? {} : { upcs: (g.upcs || []).concat([code]) };
  await updateGame(id, Object.assign(codePatch, target && !g.dbId ? { dbId: target } : {}));
  if (target) learnBarcode(code, target);
  else shareHandAddedGame(Object.assign({}, g, { upc: code }), code).then(newId => { if (newId) updateGame(id, { dbId: newId }); }).catch(() => {});
  try { haptic(20); } catch {}
  st.add = null; st.gameId = id; render();
  if (window.showAlert && !(known && target && known.id !== target)) window.showAlert('Barcode saved. Scanning this box now finds ' + g.name + '.');
}
window._skLibAttachBarcode = (id, code) => attachBarcode(id, code);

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
      + '<span class="lib-rstar-fill" style="clip-path:inset(0 ' + (100 - fill * 100) + '% 0 0)"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + STAR_PATH + '"/></svg></span></span>';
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

// ── Notes (v595): a general note (g.notes) plus sections, g.noteParts = [{ t: 'Setup', x: 'text' }] ──
// The same sheet opens from the game page (saved when it closes) and inside Edit game (saved with the game).
const NOTE_TAGS = ['House Rules', 'Setup', 'Remember!', 'Scoring', 'Expansions', 'Teaching Tips'];
const NOTE_NAME_MAX = 24, NOTE_PARTS_MAX = 12;
function notePartsOf(g) { return Object.values((g && g.noteParts) || {}).filter(p => p && p.t); }
function cleanNoteParts(g) { const l = notePartsOf(g).map(p => ({ t: p.t, x: String(p.x || '').trim() })).filter(p => p.x); return l.length ? l : null; }
const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
function notesCardHTML(g) {
  const parts = notePartsOf(g);
  if (!g.notes && !parts.length) return '<button class="lib-lists-row" data-act="nt-open">' + ICON.pencil + '<strong>Notes</strong><span>Add</span></button>';
  const part = (v, t, x) => '<button class="lib-note-part" data-act="nt-open" data-v="' + v + '">' + (t ? '<strong>' + esc(t) + '</strong>' : '') + '<span class="lib-notes">' + esc(x) + '</span></button>';
  return '<section class="lib-card lib-notes-card" aria-label="Notes"><div class="pl-head"><h2>Notes</h2><button class="lib-link" data-act="nt-open" data-v="end">Edit</button></div>'
    + (g.notes ? part('main', '', g.notes) : '') + parts.map((p, i) => part(i, p.t, p.x)).join('') + '</section>';
}
function notesSheetHTML(d, close) {
  const parts = notePartsOf(d), used = t => parts.some(p => sameName(p.t, t));
  const field = (k, label, x, hint) => '<textarea class="lib-input lib-textarea lib-note-field" data-note="' + k + '" rows="3" maxlength="4000" aria-label="' + esc(label) + '" placeholder="' + esc(hint) + '">' + esc(x || '') + '</textarea>';
  // Names you made for other games are offered here too
  const mine = [];
  games().forEach(g => notePartsOf(g).forEach(p => { if (!NOTE_TAGS.some(t => sameName(t, p.t)) && !mine.some(t => sameName(t, p.t))) mine.push(p.t); }));
  const free = NOTE_TAGS.concat(mine.slice(0, 8)).filter(t => !used(t));
  return sheetHead('Notes', close) + field('main', 'General notes', d.notes, 'Anything about this game')
    + parts.map((p, i) => '<div class="lib-note-sec"><div class="lib-note-top"><h3>' + esc(p.t) + '</h3><button class="lib-note-x" data-act="nt-del" data-v="' + i + '" aria-label="Remove ' + esc(p.t) + '">' + ICON.close + '</button></div>' + field(i, p.t, p.x, 'Write here') + '</div>').join('')
    + (parts.length < NOTE_PARTS_MAX ? '<h3>Add a section</h3><div class="lib-wrap">' + free.map(t => '<button class="lib-pill lib-pill-wide" data-act="nt-add" data-v="' + esc(t) + '">' + esc(t) + '</button>').join('')
      + '<button class="lib-pill lib-pill-wide lib-note-own" data-act="nt-own">' + ICON.plus + 'Your own</button></div>' : '')
    + '<div class="lib-notes-done"><button class="lib-primary" data-act="' + close + '">Done</button></div></section>';
}
const noteDraft = () => st.noteSheet || (st.edit && st.edit.draft);
const noteField = k => root().querySelector('[data-note="' + k + '"]');
function growNote(f) { f.style.height = 'auto'; f.style.height = Math.max(76, f.scrollHeight + 2) + 'px'; }
function growNotes() { root().querySelectorAll('[data-note]').forEach(growNote); }
function typeNote(f) {
  const d = noteDraft(); if (!d) return;
  if (f.dataset.note === 'main') d.notes = f.value;
  else { const l = notePartsOf(d), p = l[Number(f.dataset.note)]; if (p) p.x = f.value; d.noteParts = l; }
  growNote(f);
}
function focusNote(k) {
  const f = noteField(k); if (!f) return;
  f.focus(); try { f.setSelectionRange(f.value.length, f.value.length); } catch {}
  f.scrollIntoView({ block: 'nearest' });
}
function saveNotes() { // only when something changed; the text is safe on this phone before the account answers
  const n = st.noteSheet, g = n && games().find(x => x.id === n.id); if (!g) return;
  const notes = String(n.notes || '').trim(), noteParts = cleanNoteParts(n);
  if (notes === String(g.notes || '').trim() && JSON.stringify(noteParts) === JSON.stringify(cleanNoteParts(g))) return;
  updateGame(g.id, { notes, noteParts });
}
function closeNotes() { saveNotes(); st.noteSheet = null; render(); }
document.addEventListener('visibilitychange', () => { if (document.hidden && st.noteSheet) saveNotes(); });
async function onNotesClick(t, act, v) {
  if (act === 'nt-close') { closeNotes(); return; }
  if (act === 'nt-open') {
    const g = games().find(x => x.id === st.gameId); if (!g) return;
    st.noteSheet = { id: g.id, notes: g.notes || '', noteParts: notePartsOf(g).map(p => ({ t: p.t, x: p.x || '' })) };
    render(); growNotes();
    if (v === 'main' || /^\d+$/.test(v || '')) focusNote(v); // tapped one note: straight into it
    return;
  }
  const d = noteDraft(); if (!d) return;
  const parts = notePartsOf(d);
  if (act === 'nt-del') {
    const p = parts[Number(v)]; if (!p) return;
    if (String(p.x || '').trim() && window.showConfirm && !(await window.showConfirm('Delete “' + p.t + '” and what you wrote in it?'))) return;
    d.noteParts = notePartsOf(d).filter(x => x.t !== p.t);
    render(); growNotes(); return;
  }
  let name = v;
  if (act === 'nt-own') name = window.showPrompt ? await window.showPrompt('Name this section', '') : prompt('Name this section');
  name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, NOTE_NAME_MAX);
  if (!name || noteDraft() !== d) return;
  let i = parts.findIndex(p => sameName(p.t, name));
  if (i < 0) { parts.push({ t: name, x: '' }); i = parts.length - 1; d.noteParts = parts; }
  try { haptic(8); } catch {}
  render(); growNotes(); focusNote(i);
}

// ── Editor: add by hand, edit a game, change its photo ──
function openEditor(id, opts) {
  if (!id && shelfFull()) { showFull(); return; }
  const g = id ? games().find(x => x.id === id) : null;
  const draft = g ? JSON.parse(JSON.stringify(g)) : { name: '', minPlayers: 2, maxPlayers: 4, playTime: '', notes: '', categories: [], mechanics: [], rating: 0 };
  if (!draft.coverMode) draft.coverMode = draft.photo ? 'photo' : 'designed';
  if (opts && opts.coverMode) draft.coverMode = opts.coverMode;
  st.edit = { id: id || null, draft, error: '', fromAdd: !!st.add, sheet: opts && opts.coverMode ? 'cover' : '', customTime: !!draft.playTime && !presetTime(draft.playTime) };
  st.gameMenu = false;
  render();
}
const TIMES = [['15 min', '15m'], ['30 min', '30m'], ['45 min', '45m'], ['60 min', '1h'], ['90 min', '1.5h'], ['120 min', '2h']];
function presetTime(t) { const p = parseTime(t); const f = p && p.min === p.max && TIMES.find(x => parseInt(x[0], 10) === p.max); return f ? f[0] : ''; }
function timeNote(t) {
  const l = timeLabel({ playTime: t });
  return l ? 'Shows as ' + l : 'Minutes or hours, like 45-90 min, 3h or 1h 30m';
}
function editorCoverPreview(d) {
  const show = Object.assign({}, d, { name: d.name || 'Your game' });
  if (d.coverMode === 'photo' && !d.photo) show.coverMode = 'designed';
  if (d.coverMode !== 'photo') { show.coverMode = 'designed'; }
  return coverHTML(show, { big: true, bare: true });
}
function stepperHTML(label, key, value) {
  return '<div class="lib-stepper"><span>' + label + '</span><div>'
    + '<button data-act="ed-step" data-k="' + key + '" data-v="-1" aria-label="' + label + ': one less">−</button>'
    + '<strong id="ed-' + key + '">' + value + '</strong>'
    + '<button data-act="ed-step" data-k="' + key + '" data-v="1" aria-label="' + label + ': one more">+</button></div></div>';
}
// Camera / Gallery / Paste, shared by the editor and "Looks right?"
function photoButtonsHTML(d) {
  return (!legendary() ? '' : '<div class="lib-photo-actions">'
    + '<button class="lib-option" data-act="ed-photo" data-v="camera">' + ICON.camera + 'Camera</button>'
    + '<button class="lib-option" data-act="ed-photo" data-v="gallery">' + ICON.gallery + 'Gallery</button>'
    + '<button class="lib-option" data-act="ed-photo" data-v="paste">' + ICON.paste + 'Paste</button></div>')
    + (d.photo ? '<div class="lib-photo-links"><button class="lib-link" data-act="ed-photo-adjust">Adjust fit</button><button class="lib-link" data-act="ed-photo-remove">Remove photo</button></div>' : '');
}
function photoInputsHTML() { return '<input type="file" id="ed-file-camera" accept="image/*" capture="environment" hidden><input type="file" id="ed-file-gallery" accept="image/*" hidden>'; }
function wirePhotoInputs() {
  ['camera', 'gallery'].forEach(k => {
    const f = document.getElementById('ed-file-' + k);
    if (f) f.addEventListener('change', async () => { const file = f.files && f.files[0]; f.value = ''; if (file) await useEditorPhoto(file); });
  });
}
// Every color and pattern, shared by the editor and "Looks right?"
function colorSwatches(d) {
  return COVER_COLORS.map(([c, l]) => '<button class="lib-swatch' + (coverColor(d) === c ? ' on' : '') + '" style="background:' + c + '" data-act="ed-color" data-v="' + c + '" aria-label="' + l + '"></button>').join('');
}
function patternSwatches(d) {
  return Object.keys(COVER_PATTERNS).map(k => '<button class="lib-swatch lib-swatch-wide' + (coverPattern(d) === k ? ' on' : '') + '" style="background:' + COVER_PATTERNS[k] + ', ' + coverColor(d) + '" data-act="ed-pattern" data-v="' + k + '" aria-label="' + k + ' pattern"></button>').join('');
}
// Color and pattern taps repaint the cover where it is; nothing else on the page is redrawn.
function repaintCover(d, tapped) {
  root().querySelectorAll(st.edit ? '#ed-cover .lib-cover, #ed-cover-big .lib-cover' : '.lib-center .lib-cover')
    .forEach(c => { c.style.background = COVER_PATTERNS[coverPattern(d)] + ', ' + coverColor(d); });
  tapped.parentElement.querySelectorAll('.lib-swatch').forEach(b => b.classList.toggle('on', b === tapped));
}
function renderEditor() {
  const e = st.edit, d = e.draft, isNew = !e.id;
  const chip = (on, act, v, label) => '<button class="lib-pill lib-pill-wide' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-act="' + act + '" data-v="' + v + '">' + label + '</button>';
  let h = '<div class="lib-screen lib-slide">';
  h += '<header class="lib-head"><button class="lib-icon" data-act="ed-cancel" aria-label="Cancel">' + ICON.close + '</button>'
    + '<div class="lib-title"><h1>' + (isNew ? 'Add a game' : 'Edit game') + '</h1></div></header>';
  h += '<div class="lib-edit" id="lib-edit-scroll">';
  h += '<div class="lib-edit-top"><div id="ed-cover">' + editorCoverPreview(d) + '</div>'
    + '<div class="lib-edit-name"><label for="ed-name">Name</label><input id="ed-name" type="text" autocomplete="off" placeholder="Game name" value="' + esc(d.name) + '">'
    + '<span class="lib-error" id="ed-error" role="alert">' + esc(e.error) + '</span>'
    + '<button class="lib-edit-btn" data-act="ed-sheet" data-v="cover">' + ICON.pencil + 'Change cover</button></div></div>';
  h += '<div class="lib-two">' + stepperHTML('Fewest players', 'minPlayers', d.minPlayers || 1) + stepperHTML('Most players', 'maxPlayers', d.maxPlayers || d.minPlayers || 1) + '</div>';
  const now = e.customTime ? '' : presetTime(d.playTime);
  h += '<div class="lib-field"><span class="lib-label">Play time</span><div class="lib-chips-row lib-chips-fill" id="ed-times">'
    + TIMES.map(([v, l]) => chip(now === v, 'ed-time', v, l)).join('') + chip(e.customTime, 'ed-time-custom', '', 'Custom') + '</div>'
    + '<div id="ed-time-box" class="lib-time-box"' + (e.customTime ? '' : ' hidden') + '><input id="ed-time" class="lib-input" type="text" autocomplete="off" maxlength="40" placeholder="45-90 min" aria-label="Custom play time" value="' + esc(d.playTime || '') + '"><p class="lib-note" id="ed-time-note">' + esc(timeNote(d.playTime)) + '</p></div></div>';
  h += '<div class="lib-field"><span class="lib-label">Type</span><div class="lib-chips-row lib-chips-fill">' + CATS.map(([v, l]) => chip((d.categories || []).includes(v), 'ed-cat', v, l)).join('') + '</div></div>';
  h += tagEditorHTML(d);
  const codes = codesOf(d).length, notes = [String(d.notes || '').trim().replace(/\s+/g, ' ')].concat(notePartsOf(d).map(p => p.t)).filter(Boolean).join(' · ');
  h += '<div class="lib-edit-rows"><button data-act="ed-sheet" data-v="notes"><strong>Notes</strong><span>' + (notes ? esc(notes) : 'Add') + '</span>' + ICON.chevron + '</button>'
    + '<button data-act="ed-sheet" data-v="barcode"><strong>Barcode</strong><span>' + (codes > 1 ? codes + ' saved' : codes ? 'Saved' : 'Add') + '</span>' + ICON.chevron + '</button></div>';
  h += '</div><div class="lib-edit-foot"><button class="lib-primary" data-act="ed-save">' + (isNew ? 'Add to my collection' : 'Save changes') + '</button></div>';
  h += photoInputsHTML();
  return h + '</div>';
}
// Cover, notes and barcode open over the editor
function renderEditSheet() {
  const e = st.edit, d = e.draft;
  const done = '<button class="lib-primary" data-act="ed-sheet-close">Done</button></section>';
  if (e.sheet === 'cover') {
    // A free account can't add photos, but one added while Legendary stays and can be adjusted or removed
    const photos = legendary() || !!d.photo, photo = photos && d.coverMode === 'photo';
    return sheetHead('Cover', 'ed-sheet-close') + '<div id="ed-cover-big">' + editorCoverPreview(d) + '</div>'
      + (photos ? '<div class="lib-seg"><button class="' + (photo ? '' : 'on') + '" data-act="ed-cover-mode" data-v="designed">Designed cover</button><button class="' + (photo ? 'on' : '') + '" data-act="ed-cover-mode" data-v="photo">My photo</button></div>' : '')
      + (photo ? photoButtonsHTML(d) + (d.photo ? '' : '<p class="lib-note lib-center-text">Take a photo of the box, or pick one you already have.</p>')
        : '<div class="lib-swatches"><div class="lib-swatches-center">' + colorSwatches(d) + '</div><div class="lib-swatches-center">' + patternSwatches(d) + '</div></div>')
      + done;
  }
  if (e.sheet === 'notes') return notesSheetHTML(d, 'ed-sheet-close');
  if (e.sheet === 'barcode') return sheetHead('Barcode', 'ed-sheet-close')
    + '<div class="lib-upc-row"><input id="ed-upc" class="lib-input" type="text" inputmode="numeric" autocomplete="off" aria-label="Barcode" placeholder="Numbers under the bars" value="' + esc(d.upc || '') + '">'
    + '<button class="lib-option lib-upc-scan" data-act="ed-scan" aria-label="Scan barcode">' + ICON.barcode + '</button></div>'
    + ((d.upcs || []).length ? '<p class="lib-note">Also saved for other printings: ' + d.upcs.map(esc).join(', ') + '</p>' : '')
    + '<p class="lib-note">Saved for everyone: the next scan of this box fills the game in.</p>' + done;
  return '';
}
function afterEditor() {
  ['ed-cover', 'ed-cover-big'].forEach(id => { const b = document.getElementById(id); if (b) fitCoverNames(b); });
  const name = document.getElementById('ed-name');
  if (name) {
    name.addEventListener('input', () => {
      st.edit.draft.name = name.value;
      if (st.edit.draft.coverMode !== 'photo') refreshEditorCover();
      if (st.edit.error) { st.edit.error = ''; document.getElementById('ed-error').textContent = ''; }
    });
    if (!st.edit.id && !st.edit.draft.name) setTimeout(() => name.focus(), 60);
  }
  const time = document.getElementById('ed-time');
  if (time) time.addEventListener('input', () => { st.edit.draft.playTime = time.value; const n = document.getElementById('ed-time-note'); if (n) n.textContent = timeNote(time.value); });
  growNotes();
  const upc = document.getElementById('ed-upc');
  if (upc) upc.addEventListener('input', () => { st.edit.draft.upc = upc.value.replace(/\D/g, '').slice(0, 14); });
  wirePhotoInputs();
}
function refreshEditorCover() {
  const box = document.getElementById('ed-cover');
  if (!box) return;
  box.innerHTML = editorCoverPreview(st.edit.draft);
  fitCoverNames(box);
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
// A new photo goes to the crop step first, so the owner frames exactly what
// the Library tile will show.
async function useEditorPhoto(blob) {
  try {
    const url = URL.createObjectURL(blob);
    try { await openCrop(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  } catch (err) {
    if (window.showAlert) window.showAlert('That image could not be used. Try another photo.');
  }
}

// ── Crop: a frame the shape of a Library tile, dragged over the photo ──
// The tile shape comes from the Browse grid on this phone (it is worked out
// from the screen size), so the frame matches what the Library really shows.
let tileShape = (() => {
  try { const t = JSON.parse(localStorage.getItem('sk_lib_tile') || 'null'); if (t && t.w > 40 && t.h > 40) return t; } catch {}
  return { w: 110, h: 156 };
})();
function rememberTileShape(w, h, view) {
  if (!(w > 40 && h > 40)) return;
  // The shape measured from the old 3-row Browse grid is kept for good; the
  // Shelf shape is only used on a phone that never measured Browse.
  if (tileShape.from === 'browse' || tileShape.from === 'shelf') return;
  tileShape = { w: Math.round(w), h: Math.round(h), from: view };
  try { localStorage.setItem('sk_lib_tile', JSON.stringify(tileShape)); } catch {}
}
const cropAspect = () => (st.crop && st.crop.shape === 'square') ? 1 : tileShape.w / tileShape.h;
function loadImage(src) {
  return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('bad image')); img.src = src; });
}
// Keep up to 1600px for cropping (enough detail; the saved cover is smaller).
async function openCrop(src, rotate, shape) {
  // shape: 'tall' (fits the tile) or 'square'; keeps the current one when not given
  shape = shape || (st.crop && st.crop.shape) || (photoDraft() || {}).photoFrame || 'tall';
  const img = await loadImage(src);
  if (!photoDraft()) return; // left the screen while the photo loaded
  const turn = (rotate || 0) % 360;
  const side = turn === 90 || turn === 270;
  const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
  const c = document.createElement('canvas');
  c.width = side ? h : w; c.height = side ? w : h;
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(turn * Math.PI / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  const iw = c.width, ih = c.height, a = shape === 'square' ? 1 : tileShape.w / tileShape.h;
  // Start with the biggest frame that fits, centred
  const fw = Math.min(iw, ih * a) * 0.92;
  st.crop = { shape, src: c.toDataURL('image/jpeg', 0.9), iw, ih, frame: { x: (iw - fw) / 2, y: (ih - fw / a) / 2, w: fw } };
  render();
}
function setCropShape(shape) {
  if (!st.crop || st.crop.shape === shape) return;
  const f = st.crop.frame, cx = f.x + f.w / 2, cy = f.y + f.w / cropAspect() / 2;
  st.crop.shape = shape;
  const a = cropAspect();
  f.w = Math.min(f.w, st.crop.iw, st.crop.ih * a);
  f.x = cx - f.w / 2; f.y = cy - f.w / a / 2;
  clampFrame(f);
  render();
}
function clampFrame(f) {
  const c = st.crop, a = cropAspect();
  const maxW = Math.min(c.iw, c.ih * a);
  const minW = Math.min(maxW, Math.max(c.iw * 0.12, 40));
  f.w = Math.max(minW, Math.min(maxW, f.w));
  const fh = f.w / a;
  f.x = Math.max(0, Math.min(c.iw - f.w, f.x));
  f.y = Math.max(0, Math.min(c.ih - fh, f.y));
  return f;
}
function renderCrop() {
  const d = photoDraft();
  const show = Object.assign({}, d, { name: d.name || 'Your game', photo: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', coverMode: 'photo', photoFrame: st.crop.shape });
  let h = '<div class="lib-screen lib-slide lib-crop">';
  h += '<header class="lib-head"><button class="lib-icon" data-act="ed-crop-cancel" aria-label="Cancel">' + ICON.close + '</button>'
    + '<div class="lib-title"><h1>Fit your photo</h1><span>Move the frame over the box</span></div>'
    + '<button class="lib-icon" data-act="ed-crop-rotate" aria-label="Rotate photo">' + ICON.rotate + '</button></header>';
  h += '<div class="lib-crop-stage" id="crop-stage"><div class="lib-crop-wrap" id="crop-wrap">'
    + '<img id="crop-img" src="' + st.crop.src + '" alt="Your photo" draggable="false">'
    + '<div class="lib-crop-frame" id="crop-frame"><i class="lib-crop-grid"></i>'
    + ['nw', 'ne', 'sw', 'se'].map(k => '<span class="lib-crop-h lib-crop-' + k + '" data-corner="' + k + '"></span>').join('')
    + '</div></div></div>';
  const sq = st.crop.shape === 'square';
  h += '<div class="lib-crop-foot"><div class="lib-seg" role="group" aria-label="Photo frame">'
    + '<button class="' + (sq ? '' : 'on') + '" aria-pressed="' + !sq + '" data-act="ed-crop-shape" data-v="tall">Tall</button>'
    + '<button class="' + (sq ? 'on' : '') + '" aria-pressed="' + sq + '" data-act="ed-crop-shape" data-v="square">Square</button></div>'
    + '<div class="lib-crop-preview">'
    + (() => { const ft = framedTile(tileShape.w, tileShape.h / tileShape.w); return '<div class="lib-crop-tile" id="crop-tile" style="width:' + tileShape.w + 'px;height:' + Math.round(ft.h) + 'px;--lib-band:' + ft.band + 'px">' + coverHTML(show, { framed: true }) + '</div>'; })()
    + '<div class="lib-crop-note"><strong>How it looks in your collection</strong><span>Drag to move. Drag a corner or pinch to resize.</span></div></div>'
    + '<div class="lib-two"><button class="lib-secondary" data-act="ed-crop-cancel">Cancel</button><button class="lib-primary" data-act="ed-crop-use">Use photo</button></div></div>';
  return h + '</div>';
}
let cropLayout = null; // { s } display pixels per image pixel
function layoutCrop() {
  const stage = document.getElementById('crop-stage'), wrap = document.getElementById('crop-wrap');
  if (!stage || !wrap || !st.crop) return;
  const c = st.crop;
  const s = Math.min((stage.clientWidth - 24) / c.iw, (stage.clientHeight - 24) / c.ih);
  wrap.style.width = Math.round(c.iw * s) + 'px';
  wrap.style.height = Math.round(c.ih * s) + 'px';
  cropLayout = { s };
  drawFrame();
}
let previewRaf = 0, previewCanvas = null, cropImgEl = null;
function drawFrame() {
  const fr = document.getElementById('crop-frame');
  if (!fr || !cropLayout || !st.crop) return;
  const f = st.crop.frame, s = cropLayout.s;
  fr.style.left = (f.x * s) + 'px';
  fr.style.top = (f.y * s) + 'px';
  fr.style.width = (f.w * s) + 'px';
  fr.style.height = (f.w / cropAspect() * s) + 'px';
  // Tile corners are 14px on a ~110px tile; scale them to the frame
  fr.style.borderRadius = Math.max(6, 14 * (f.w * s) / tileShape.w) + 'px';
  if (!previewRaf) previewRaf = requestAnimationFrame(() => { previewRaf = 0; drawPreview(); });
}
function cropToCanvas(outW) {
  const c = st.crop, f = c.frame, a = cropAspect();
  const cv = document.createElement('canvas');
  cv.width = Math.round(outW); cv.height = Math.round(outW / a);
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cropImgEl, f.x, f.y, f.w, f.w / a, 0, 0, cv.width, cv.height);
  return cv;
}
function drawPreview() {
  const img = document.querySelector('#crop-tile .lib-cover-photo img');
  if (!img || !cropImgEl || !cropImgEl.complete) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = tileShape.w * dpr, a = cropAspect();
  if (!previewCanvas) previewCanvas = document.createElement('canvas');
  previewCanvas.width = Math.round(w); previewCanvas.height = Math.round(w / a);
  const f = st.crop.frame;
  previewCanvas.getContext('2d').drawImage(cropImgEl, f.x, f.y, f.w, f.w / a, 0, 0, previewCanvas.width, previewCanvas.height);
  img.src = previewCanvas.toDataURL('image/jpeg', 0.8);
}
function afterCrop() {
  fitCoverNames(document.getElementById('crop-tile'));
  cropImgEl = document.getElementById('crop-img');
  const wrap = document.getElementById('crop-wrap');
  if (!wrap || !cropImgEl) return;
  const go = () => layoutCrop();
  if (cropImgEl.complete) go(); else cropImgEl.addEventListener('load', go, { once: true });
  // Gestures: one finger moves (or resizes from a corner), two fingers pinch
  const pts = new Map();
  let mode = null, start = null;
  const toImg = (cx, cy) => { const r = wrap.getBoundingClientRect(); return { x: (cx - r.left) / cropLayout.s, y: (cy - r.top) / cropLayout.s }; };
  const begin = () => {
    const f = st.crop.frame, list = [...pts.values()];
    if (list.length >= 2) {
      const dist = Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y);
      mode = 'pinch'; start = { dist, w: f.w, cx: f.x + f.w / 2, cy: f.y + f.w / cropAspect() / 2 };
    } else if (list.length === 1) {
      const p = list[0];
      if (p.corner) {
        const a = cropAspect(), right = p.corner.includes('e'), bottom = p.corner.includes('s');
        mode = 'resize';
        start = { ax: right ? f.x : f.x + f.w, ay: bottom ? f.y : f.y + f.w / a, right, bottom };
      } else {
        const q = toImg(p.x, p.y);
        mode = 'move'; start = { dx: q.x - f.x, dy: q.y - f.y };
      }
    }
  };
  wrap.addEventListener('pointerdown', e => {
    if (!cropLayout) return;
    e.preventDefault();
    try { wrap.setPointerCapture(e.pointerId); } catch {}
    const h = e.target.closest('[data-corner]');
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, corner: h ? h.getAttribute('data-corner') : null });
    begin();
  });
  wrap.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId) || !mode) return;
    e.preventDefault();
    const p = pts.get(e.pointerId); p.x = e.clientX; p.y = e.clientY;
    const f = st.crop.frame, a = cropAspect();
    if (mode === 'move') {
      const q = toImg(p.x, p.y);
      f.x = q.x - start.dx; f.y = q.y - start.dy;
    } else if (mode === 'resize') {
      const q = toImg(p.x, p.y);
      // Width follows whichever direction the finger moved further, aspect locked
      const w = Math.max(Math.abs(q.x - start.ax), Math.abs(q.y - start.ay) * a);
      const maxW = Math.min(start.right ? st.crop.iw - start.ax : start.ax, (start.bottom ? st.crop.ih - start.ay : start.ay) * a);
      f.w = Math.max(Math.min(st.crop.iw * 0.12, maxW), Math.min(w, maxW));
      f.x = start.right ? start.ax : start.ax - f.w;
      f.y = start.bottom ? start.ay : start.ay - f.w / a;
    } else if (mode === 'pinch') {
      const list = [...pts.values()];
      if (list.length < 2) return;
      const dist = Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y);
      f.w = start.w * dist / Math.max(1, start.dist);
      clampFrame(f);
      f.x = start.cx - f.w / 2; f.y = start.cy - f.w / a / 2;
    }
    clampFrame(f);
    drawFrame();
  });
  const end = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    mode = null;
    if (pts.size) begin(); // e.g. one finger lifts during a pinch → keep moving
  };
  wrap.addEventListener('pointerup', end);
  wrap.addEventListener('pointercancel', end);
  // Mouse wheel / trackpad resizes around the centre
  wrap.addEventListener('wheel', e => {
    e.preventDefault();
    const f = st.crop.frame, a = cropAspect();
    const cx = f.x + f.w / 2, cy = f.y + f.w / a / 2;
    f.w *= e.deltaY > 0 ? 1.06 : 1 / 1.06;
    clampFrame(f); f.x = cx - f.w / 2; f.y = cy - f.w / a / 2; clampFrame(f);
    drawFrame();
  }, { passive: false });
}
function useCrop() {
  if (!st.crop || !cropImgEl) return;
  // Save at up to 3x the tile's width on screen: sharp, but still small to sync
  const outW = Math.min(st.crop.frame.w, Math.max(360, tileShape.w * 3));
  const d = photoDraft();
  if (!d) return;
  if (!st.edit) st.add.coverMode = 'photo';
  d.photo = cropToCanvas(outW).toDataURL('image/jpeg', 0.84);
  d.coverMode = 'photo';
  d.photoFrame = st.crop.shape === 'square' ? 'square' : 'tall';
  st.crop = null;
  try { haptic(15); } catch {}
  keepEditorScroll(render);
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
  if (!e.id && shelfFull()) { showFull(); return; }
  d.name = String(d.name || '').trim();
  if (!d.name) {
    e.error = 'Give the game a name first.';
    const err = document.getElementById('ed-error'); if (err) err.textContent = e.error;
    const name = document.getElementById('ed-name'); if (name) name.focus();
    return;
  }
  const a = Math.max(1, Number(d.minPlayers) || 1), b = Math.max(a, Number(d.maxPlayers) || a);
  const pendingUPC = !e.id && window._skPendingUPC ? String(window._skPendingUPC) : '';
  const before = e.id ? games().find(x => x.id === e.id) : null;
  if (!d.upc) delete d.upc;
  const game = Object.assign({}, d, {
    id: e.id || ('cg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)),
    minPlayers: a, maxPlayers: b,
    playTime: cleanTime(d.playTime),
    notes: String(d.notes || '').trim(), noteParts: cleanNoteParts(d),
    rating: Math.max(0, Math.min(10, Math.round(Number(d.rating) || 0))),
  });
  if (!e.id) game.addedAt = Date.now();
  if (pendingUPC && !game.upc) game.upc = pendingUPC;
  window._skPendingUPC = '';
  const upcChanged = !!game.upc && (!before || String(before.upc || '') !== String(game.upc));
  if (upcChanged && game.dbId) learnBarcode(game.upc, game.dbId);
  // New game typed in by hand (or a barcode added to one): share it, or note it for the database
  else if ((!e.id && !game.dbId) || upcChanged) shareHandAddedGame(game, game.upc || '').then(id => {
    if (!id) return;
    const saved = games().find(x => x.id === game.id);
    if (saved && !saved.dbId) saveCollectionRecord(Object.assign({}, saved, { dbId: id }), saved.photo || '');
  }).catch(() => {});
  if (game.coverMode === 'photo' && !game.photo) game.coverMode = 'designed';
  if (!game.photo) delete game.photo;
  if (!e.id) { if (!(await saveNew(game, game.photo))) return; }
  else {
    const err = await saveCollectionRecord(game, game.photo || '');
    if (err && window.showAlert) window.showAlert('Could not sync this game to your account. It is saved on this device only.');
  }
  try { haptic(20); } catch {}
  st.edit = null;
  if (!e.id) { st.add = { step: 'done', query: '', draft: game, coverMode: game.coverMode }; st.gameId = null; }
  else { st.add = null; st.gameId = game.id; }
  render();
}
async function onEditorClick(t, act, v) {
  const d = photoDraft();
  switch (act) {
    case 'ed-cancel': {
      const back = st.edit; st.edit = null;
      if (back.id) st.gameId = back.id;
      render(); return true;
    }
    case 'ed-save': await saveEditor(); return true;
    case 'ed-scan': window._skBarcodeFor = 'editor'; if (window.openBarcodeScanner) window.openBarcodeScanner(); return true;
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
    case 'ed-sheet': st.edit.sheet = v; keepEditorScroll(render); return true;
    case 'ed-sheet-close': st.edit.sheet = ''; keepEditorScroll(render); return true;
    case 'ed-time': case 'ed-time-custom': {
      const custom = act === 'ed-time-custom', off = !custom && t.classList.contains('on'); // tapping the chosen one clears it
      st.edit.customTime = custom;
      if (!custom) d.playTime = off ? '' : v;
      t.parentElement.querySelectorAll('.lib-pill').forEach(b => { const on = b === t && !off; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      const box = document.getElementById('ed-time-box'), time = document.getElementById('ed-time');
      if (box) box.hidden = !custom;
      if (time) { time.value = d.playTime || ''; if (custom) { document.getElementById('ed-time-note').textContent = timeNote(time.value); time.focus(); time.select(); } }
      try { haptic(5); } catch {}
      return true;
    }
    case 'ed-mech': {
      const before = (d.mechanics || []).slice(), k = tagKey(v);
      const kept = before.filter(m => tagKey(tagLabel(m)) !== k), on = kept.length === before.length;
      d.mechanics = on ? kept.concat(v) : kept;
      t.classList.toggle('on', on); t.setAttribute('aria-pressed', String(on));
      try { haptic(5); } catch {}
      return true;
    }
    case 'ed-cat': {
      const key = act === 'ed-cat' ? 'categories' : 'mechanics';
      const list = d[key] = (d[key] || []).slice();
      const i = list.indexOf(v);
      if (i >= 0) list.splice(i, 1); else list.push(v);
      t.classList.toggle('on', i < 0); t.setAttribute('aria-pressed', String(i < 0));
      refreshEditorCover(); return true;
    }
    case 'ed-cover-mode': d.coverMode = v; keepEditorScroll(render); return true;
    case 'ed-color':
      d.coverColor = v;
      repaintCover(d, t);
      root().querySelectorAll('[data-act="ed-pattern"]').forEach(b => { b.style.background = COVER_PATTERNS[b.getAttribute('data-v')] + ', ' + v; });
      return true;
    case 'ed-pattern': d.coverPattern = v; repaintCover(d, t); return true;
    case 'ed-photo':
      if (v === 'paste') { await pasteEditorPhoto(); return true; }
      { const f = document.getElementById('ed-file-' + v); if (f) f.click(); }
      return true;
    case 'ed-photo-remove': delete d.photo; keepEditorScroll(render); return true;
    case 'ed-photo-adjust':
      if (d.photo) { try { await openCrop(d.photo); } catch { if (window.showAlert) window.showAlert('That photo could not be opened.'); } }
      return true;
    case 'ed-crop-cancel': st.crop = null; keepEditorScroll(render); return true;
    case 'ed-crop-rotate': if (st.crop) { try { await openCrop(st.crop.src, 90); } catch {} } return true;
    case 'ed-crop-use': useCrop(); return true;
    case 'ed-crop-shape': setCropShape(v === 'square' ? 'square' : 'tall'); return true;
  }
  return false;
}

// ── Events ──
async function onClick(e) {
  if (Date.now() - sdNoClick < 650) { e.preventDefault(); e.stopPropagation(); return; } // the tap that ended a press-and-hold
  const t = e.target.closest('[data-act]');
  if (!t || !root().contains(t)) return;
  const act = t.getAttribute('data-act'), v = t.getAttribute('data-v');
  if (act.startsWith('nt-')) { await onNotesClick(t, act, v); return; }
  if (act.startsWith('ed-') && photoDraft()) { await onEditorClick(t, act, v); return; }
  if (st.gameMenu && act !== 'game-menu') { st.gameMenu = false; render(); } // every choice in the ⋯ menu closes it first
  const num = v != null && v !== '' && !isNaN(v) ? Number(v) : v;
  const resetPages = () => { st.page = 0; st.picked = null; };
  if (st.more && act !== 'more') st.more = false; // every choice in it closes it first
  switch (act) {
    case 'close': closeLibrary(); return;
    case 'view': goTab(v); try { haptic(6); } catch {} break;
    case 'to-lists': toLists(); break;
    case 'more': st.more = true; break;
    case 'more-close': st.more = false; break;
    case 'search': st.searching = true; st.searchFocus = true; break;
    case 'search-close': st.searching = false; st.search = ''; resetPages(); break;
    case 'players': st.players = st.players === num ? 0 : num; st.fpick = null; resetPages(); break;
    case 'time': st.time = st.time === num ? 0 : num; st.fpick = null; resetPages(); break;
    case 'type': st.type = v; st.fpick = null; resetPages(); break;
    case 'fpick': st.fpick = v; break;
    case 'fpick-close': st.fpick = null; break;
    case 'clear': st.players = 0; st.time = 0; st.type = 'all'; st.search = ''; st.solo = false; st.mechs.clear(); st.favorites = false; resetPages(); break;
    case 'filters': st.filtersOpen = true; break;
    case 'tag-sheet': st.tagSheet = { text: '', err: '' }; tagRender(true); return;
    case 'tag-close': st.tagSheet = null; tagRender(); return;
    case 'tag-add': tagAdd(st.tagSheet && st.tagSheet.text); return;
    case 'tag-example': tagAdd(v); return;
    case 'tag-remove': tagRemove(v); return;
    case 'filters-close': st.filtersOpen = false; st.page = 0; break;
    case 'filters-reset': st.solo = false; st.mechs.clear(); st.favorites = false; break;
    case 'solo': st.solo = !st.solo; resetPages(); break;
    case 'mech': st.mechs.has(v) ? st.mechs.delete(v) : st.mechs.add(v); resetPages(); break;
    case 'fav': st.favorites = !st.favorites; resetPages(); break;
    case 'page': goToPage(num, true); return;
    case 'sort': st.sortOpen = true; break;
    case 'sort-close': st.sortOpen = false; break;
    case 'sort-pick': st.sorts[sortContext()] = v; st.sortOpen = false; st.page = 0; saveSorts(); try { haptic(8); } catch {} break;
    case 'show-open': st.show = true; st.showTop = 0; try { haptic(8); } catch {} break;
    case 'show-close': st.show = false; break;
    case 'show-look': st.showLook = st.showLook === 'shelves' ? 'wall' : 'shelves'; st.showTop = 0; try { localStorage.setItem(SHOW_KEY, st.showLook); haptic(8); } catch {} break;
    case 'list': openList(v); if (isGroupId(v)) markSeen(v.slice(3)); break;
    // Ready-made lists (v597)
    case 'sp-played': case 'sp-unmark': {
      const L = currentList(); if (!isSpecial(L)) return;
      if (act === 'sp-unmark' && window.showConfirm && !(await window.showConfirm('Put the games you marked as played back on this list?'))) return;
      saveList(Object.assign({}, L, { extra: { played: act === 'sp-unmark' ? {} : Object.assign({}, L.extra.played, { [v]: true }) } }));
      try { haptic(10); } catch {} break;
    }
    case 'sp-shame-pick': { const ids = specialIds(currentList(), spCtx()); st.gameId = ids[Math.floor(Math.random() * ids.length)]; st.playsAll = false; try { haptic([20, 60, 20]); } catch {} break; }
    case 'sp-log': { const g = games().find(x => x.id === v); if (window.openLogGame) window.openLogGame({ game: g }); else openLogPlay(g); return; }
    case 'sp-tick': {
      const L = currentList(); if (!isSpecial(L)) return;
      const k = L.extra.home ? 'back' : 'packed', m = Object.assign({}, L.extra[k]); if (m[v]) delete m[v]; else m[v] = true;
      const next = Object.assign({}, L, { extra: Object.assign({}, L.extra, { [k]: m }) });
      saveList(next); try { haptic(m[v] ? 14 : 6); } catch {}
      const out = specialIds(next, spCtx()).filter(id => next.extra.packed[id]), all = out.length ? out : specialIds(next, spCtx());
      if (next.extra.home && all.every(id => m[id])) {
        render();
        const empty = window.showConfirm ? await window.showConfirm('Every game is coming home! Empty the bag for next time?') : false;
        const now = findList(L.id); if (now) saveList(Object.assign({}, now, { games: empty ? [] : now.games, extra: { packed: {}, back: {}, home: false } }));
      }
      break;
    }
    case 'sp-home': { const L = currentList(); if (!isSpecial(L)) return; saveList(Object.assign({}, L, { extra: Object.assign({}, L.extra, { home: !L.extra.home, back: {} }) })); break; }
    case 'sp-returned': {
      const L = findList('l_loan'), id = v || st.gameId, t = loanOf(L, id), g = games().find(x => x.id === id); if (!t || !g) return;
      if (window.showConfirm && !(await window.showConfirm('Did ' + t.n + ' give ' + g.name + ' back?'))) return;
      const now = findList('l_loan'); saveList(Object.assign({}, now, { games: now.games.filter(x => x !== id) })); try { haptic(14); } catch {} break;
    }
    case 'lend-open': st.lend = { id: st.gameId, name: '' }; break;
    case 'lend-close': st.lend = null; break;
    case 'lend-save': {
      const name = String(v || st.lend.name || '').replace(/\s+/g, ' ').trim().slice(0, 24), id = st.lend.id;
      if (!name) { const i = document.getElementById('lib-lend-name'); if (i) i.focus(); return; }
      const L = findList('l_loan') || { id: 'l_loan', name: SPECIALS.loan.name, kind: 'custom', style: 'loan', games: [], extra: { to: {} }, createdAt: Date.now() };
      saveList(Object.assign({}, L, { games: L.games.filter(x => x !== id).concat(id), extra: { to: Object.assign({}, L.extra.to, { [id]: { n: name, at: Date.now() } }) } }));
      st.lend = null; try { haptic(14); } catch {} break;
    }
    // Group tier lists
    case 'gt-view': st.gtView = v; break;
    case 'gt-tile': st.tierFor = t.getAttribute('data-id'); break;
    case 'gt-who': st.gtView = 'compare'; render(); { const x = [...document.querySelectorAll('.lib-gt-row')].find(e => e.dataset.gt === t.getAttribute('data-id')); if (x) { x.scrollIntoView({ block: 'center' }); x.classList.add('lib-gt-flash'); } } return;
    case 'gd-close': st.gd = null; break;
    case 'gd-more': st.gd = { gid: findList(st.listView).gid, step: v, games: new Set(), friends: new Set() }; break;
    case 'gd-game': case 'gd-friend': {
      const set = act === 'gd-game' ? st.gd.games : st.gd.friends, L = st.gd.gid ? findList('gt:' + st.gd.gid) : null;
      const max = act === 'gd-game' ? GROUP_GAMES_MAX - (L ? L.items.length : 0) : GROUP_FRIENDS_MAX + 1 - (L ? Object.keys(L.group.members).length : 1);
      if (set.has(v)) set.delete(v); else if (set.size >= max) { if (window.showAlert) window.showAlert(act === 'gd-game' ? 'A group tier list holds up to ' + GROUP_GAMES_MAX + ' games.' : 'A group tier list holds up to ' + (GROUP_FRIENDS_MAX + 1) + ' people.'); return; } else set.add(v);
      try { haptic(6); } catch {} break;
    }
    case 'gd-go': await groupGo(); return;
    case 'gt-end': {
      const L = findList(st.listView); if (!L) return;
      if (window.showConfirm && !(await window.showConfirm(L.mine ? 'Delete “' + L.name + '” for everyone in it?' : 'Leave “' + L.name + '”? Your tiers in it are deleted.'))) return;
      try { await endGroup(L); st.listView = null; toLists(); } catch (e) { if (window.showAlert) window.showAlert(whyNot(e)); }
      break;
    }
    // A list as a picture
    case 'share-list': render(); openShare(); return;
    case 'share-close': closeShare(); break;
    case 'share-save': savePicture(); return;
    case 'share-go': sharePicture(); return;
    case 'list-open': st.listView = st.list; break;
    case 'list-back': st.listView = null; st.pickFor = null; break;
    case 'list-add': st.pickFor = st.listView || (currentList() || {}).id || null; if (!st.pickFor) return; break;
    case 'pick-close': st.pickFor = null; break;
    case 'pick-toggle': case 'save-toggle': {
      const listId = act === 'pick-toggle' ? st.pickFor : v, gameId = act === 'pick-toggle' ? v : st.gameId;
      const into = findList(listId);
      if (into && into.style === 'loan') { if (!into.games.includes(gameId)) { st.pickFor = null; st.lend = { id: gameId, name: '' }; } break; }
      const r = await toggleInList(listId, gameId);
      if (r.full) { if (window.showAlert) window.showAlert(into && into.style === 'challenge' ? 'This challenge has its ' + into.extra.goal + ' games. Remove one first.' : 'Your Top 10 is full. Remove a game from it first.'); return; }
      try { haptic(8); } catch {}
      break;
    }
    case 'fav-game': { await toggleFavorite(st.gameId); try { haptic(isFavorite(st.gameId) ? 18 : 8); } catch {} break; }
    case 'save-sheet': st.saveSheet = true; break;
    case 'save-close': st.saveSheet = false; break;
    case 'list-remove': {
      const id = t.getAttribute('data-id'), L = findList(st.listView), g = games().find(x => x.id === id);
      if (!L || !g) return;
      if (window.showConfirm && !(await window.showConfirm('Remove ' + g.name + ' from “' + L.name + '”? It stays in your collection.'))) return;
      if (findList(L.id) && findList(L.id).games.includes(id)) toggleInList(L.id, id);
      break;
    }
    case 'tier-open': st.tierFor = t.getAttribute('data-id'); break;
    case 'tier-close': st.tierFor = null; break;
    case 'tier-set': {
      const L = findList(st.listView || st.list), id = st.tierFor; st.tierFor = null;
      if (!L || !id) break;
      const tiers = Object.assign({}, L.tiers); if (v) tiers[id] = v; else delete tiers[id];
      keepList(Object.assign({}, L, { games: L.games.filter(x => x !== id).concat(id), tiers })); // last in its new tier
      try { haptic(10); } catch {}
      break;
    }
    case 'list-public': { const L = findList(st.listView); if (!L) return; const err = await keepList(Object.assign({}, L, { public: !L.public })); if (err && window.showAlert) window.showAlert('Could not update this list on your account. Check your connection.'); try { haptic(10); } catch {} break; }
    case 'new-list': st.newList = { name: '', style: 'order', goal: 10, forGame: v === 'game' ? st.gameId : null }; st.saveSheet = false; break;
    case 'new-close': { const back = st.newList && st.newList.forGame; st.newList = null; if (back) st.saveSheet = true; break; }
    case 'new-style': {
      const n = st.newList; n.style = v;
      root().querySelectorAll('.lib-style').forEach(x => x.setAttribute('aria-checked', String(x === t)));
      const i = document.getElementById('lib-list-name'), g = document.getElementById('lib-goal'), b = root().querySelector('[data-act="new-save"]');
      if (i) i.placeholder = READY_TEXT(v).name || 'Party night, Want to play…';
      if (g) g.hidden = v !== 'challenge' || !!n.renameId;
      if (b && !n.renameId) b.textContent = v === 'group' ? 'Next: pick the games' : 'Create list';
      try { haptic(6); } catch {} return;
    }
    case 'new-goal': st.newList.goal = Number(v); t.parentElement.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === t); x.setAttribute('aria-pressed', String(x === t)); }); return;
    case 'new-save': {
      const n = st.newList, name = String(n.name || '').trim() || (n.renameId ? '' : n.style === 'challenge' && n.goal === 5 ? '5×5 Challenge' : READY_TEXT(n.style).name || '');
      if (!name) { const i = document.getElementById('lib-list-name'); if (i) i.focus(); return; }
      if (n.renameId) { const L = findList(n.renameId); if (L) keepList(Object.assign({}, L, { name }, L.kind === 'custom' && !isSpecial(L) ? { ranked: n.style === 'ranked', style: n.style } : {})); st.newList = null; break; }
      if (n.style === 'group') { st.newList = null; st.gd = { name, step: 'games', games: new Set(), friends: new Set() }; break; }
      const sp = SPECIALS[n.style], more = !sp ? null : Object.assign(sp.id ? { id: sp.id } : {}, { extra: n.style === 'challenge' ? { goal: n.goal, start: Date.now() } : {} });
      const L = await createList(name, n.style, more);
      st.newList = null;
      if (n.forGame) { await toggleInList(L.id, n.forGame); st.saveSheet = true; }
      else openList(L.id);
      try { haptic(15); } catch {}
      break;
    }
    case 'list-rename': { const L = findList(st.listView); if (L) st.newList = { name: L.name, renameId: L.id, style: L.style || 'order', special: isSpecial(L) }; break; }
    case 'list-delete': {
      const L = findList(st.listView);
      if (!L) return;
      const ok = window.showConfirm ? await window.showConfirm('Delete the list “' + L.name + '”? The games stay in your collection.') : true;
      if (!ok) return;
      await deleteList(L.id);
      st.listView = null; toLists();
      break;
    }
    case 'pick': {
      const list = filtered().filter(g => g.id !== st.picked);
      const pool = list.length ? list : filtered();
      if (!pool.length) return;
      st.picked = pool[Math.floor(Math.random() * pool.length)].id; st.page = 0;
      try { haptic(15); } catch {}
      break;
    }
    case 'game': tapped = t; st.gameId = t.getAttribute('data-id'); st.saveSheet = false; st.report = null; st.gameMenu = false; st.playsAll = false; try { haptic(5); } catch {} break;
    case 'log-play': { const g = games().find(x => x.id === st.gameId); if (window.openLogGame) window.openLogGame({ game: g }); else openLogPlay(g); return; }
    case 'plays-all': st.playsAll = !st.playsAll; break;
    case 'game-menu': st.gameMenu = true; break;
    case 'game-menu-close': return;
    case 'plays-clear': clearGameHistory(games().find(x => x.id === st.gameId)); return;
    case 'play-open': openPlay(v); return;
    case 'game-back': st.gameId = null; st.saveSheet = false; st.report = null; break;
    case 'report-open': st.report = { reason: '', note: '' }; break;
    case 'report-close': st.report = null; break;
    case 'report-reason': if (!st.report) return; st.report.reason = v; break;
    case 'report-send': {
      const g = games().find(x => x.id === st.gameId), r = st.report;
      if (!g || !r || !r.reason) return;
      t.disabled = true;
      const ok = await sendReport(g, r.reason, r.note);
      if (ok === 'limit') { t.disabled = false; return; }
      if (!ok) { t.disabled = false; if (window.showAlert) window.showAlert('Could not send that. Make sure you’re signed in and online, then try again.'); return; }
      st.report = null;
      try { haptic(15); } catch {}
      if (window.showAlert) window.showAlert('Thanks! We’ll take a look. Your collection stays as it is.');
      break;
    }
    case 'edit': openEditor(st.gameId); return;
    case 'game-scan': window._skBarcodeFor = st.gameId; if (window.openBarcodeScanner) window.openBarcodeScanner(); return;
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
      await forgetGame(st.gameId);
      if (err && window.showAlert) window.showAlert('Could not remove this game from your account. It was removed on this device only.');
      st.gameId = null;
      break;
    }
    case 'add': startAdd(); return;
    case 'add-close':
      if (st.add && st.add.needs && st.add.needs.length) { st.add = { step: 'needs', needs: st.add.needs, added: [] }; window._skPendingUPC = ''; break; }
      st.add = null; window._skPendingUPC = ''; break;
    case 'add-back': st.add.step = 'search'; break;
    case 'add-notit': { // the scanned barcode is a different game: pick the right one
      const a = st.add, code = a && a.upc;
      if (!code) return;
      window._skPendingUPC = code;
      st.add = { step: 'search', query: '', draft: null, coverMode: 'designed', added: [], upc: code, unknownUpc: code, needs: a.needs };
      break;
    }
    case 'scan': {
      if (st.add && st.add.unknownUpc) { if (window.openBarcodeScanner) window.openBarcodeScanner(); return; }
      const a = st.add || {};
      st.add = { step: 'stack', query: '', draft: null, coverMode: 'designed', added: a.added || [], stackItems: [], seen: {} };
      stackRead = { code: '', n: 0, t: 0 }; stackPauseUntil = 0;
      break;
    }
    case 'by-hand': {
      const typed = st.add && st.add.query ? st.add.query.trim() : '';
      openEditor(null);
      if (typed && st.edit) { st.edit.draft.name = typed; render(); }
      return;
    }
    case 'add-quick': {
      const g = (dbCache || []).find(x => String(x.id) === t.getAttribute('data-id'));
      if (!g || !st.add) return;
      t.disabled = true;
      const game = Object.assign({ id: 'cg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8), addedAt: Date.now(), coverMode: 'designed' }, draftFromDb(g));
      if (!(await saveNew(game))) { t.disabled = false; return; }
      if (!st.add) return;
      st.add.added = (st.add.added || []).concat([{ id: game.id, dbId: String(g.id) }]);
      markCommunityAdd(g.id);
      try { haptic(15); } catch {}
      renderAddResults(); renderAddBar();
      return;
    }
    case 'add-unquick': case 'add-undo': case 'stack-undo': {
      const a = st.add;
      if (!a || !(a.added || []).length) return;
      const id = act === 'add-undo' ? a.added[a.added.length - 1].id : v;
      await undoAdded(id);
      if (a.step === 'stack') { renderStackList(); setStackStatus('Removed from your collection. Scan it again to add it back.'); } else renderAddResults();
      renderAddBar();
      return;
    }
    case 'stack-yes': case 'stack-no': await stackAnswer(v, act === 'stack-yes'); return;
    case 'stack-close': { // back to Add a game; what was added stays added
      const a = st.add;
      st.add = { step: 'search', query: '', draft: null, coverMode: 'designed', added: (a && a.added) || [] };
      break;
    }
    case 'stack-done': {
      const a = st.add, needs = a ? stackNeeds(a) : [];
      if (needs.length) { st.add = { step: 'needs', needs, added: [] }; break; }
      toShelf(); break;
    }
    case 'needs-close': case 'needs-skip': toShelf(); break;
    case 'needs-find': {
      const needs = (st.add && st.add.needs) || [];
      window._skPendingUPC = v;
      st.add = { step: 'search', query: '', draft: null, coverMode: 'designed', added: [], upc: v, unknownUpc: v, needs };
      break;
    }
    case 'add-done': toShelf(); break;
    case 'preset-new': {
      const g = games().find(x => x.id === st.gameId);
      if (!g || !window.openPresetForGame) return;
      try { haptic(8); } catch {}
      window.openPresetForGame({ name: g.name, cid: g.id, dbId: g.dbId || null });
      return;
    }
    case 'preset-edit': if (window.openVoicePresetEdit) window.openVoicePresetEdit(v); return;
    case 'preset-host': {
      if (!window.createRoomFromPresetId) return;
      closeLibrary();
      if (window.skHostPreset) window.skHostPreset(v); // v614: asks who is playing when there are groups
      else window.createRoomFromPresetId(v);
      return;
    }
    case 'play-tonight': {
      const g = games().find(x => x.id === st.gameId);
      if (!g || !window.showCreateRoom) return;
      const pending = { name: String(g.name || '').slice(0, 60), cid: g.id, dbId: g.dbId || null };
      try { haptic(15); } catch {}
      const big = root().querySelector(BIG), from = take(big);
      if (from) big.style.visibility = 'hidden';
      closeLibrary(true);
      window.showCreateRoom();
      pending.at = Date.now();
      window._skPendingRoomGame = pending; // play-log.js saves it on the new room
      showHostGameNote(pending.name);
      if (window.skHostTonight) window.skHostTonight(pending); // host-presets.js: the three choices, for this game
      if (window.skCoverToHost) window.skCoverToHost(from);
      return;
    }
    case 'add-pick': {
      if (t.getAttribute('data-just')) { st.add = null; st.gameId = t.getAttribute('data-just'); break; }
      const g = (dbCache || []).find(x => String(x.id) === t.getAttribute('data-id'));
      if (t.getAttribute('data-owned') === '1') {
        const mine = g && games().find(x => String(x.name).toLowerCase() === String(g.name).toLowerCase());
        if (!mine) return;
        const code = st.add.unknownUpc, rest = (st.add.needs || []).filter(c => c !== code);
        st.add = null; window._skPendingUPC = '';
        if (code) { // the barcode goes on the copy you own
          await attachBarcode(mine.id, code, g.id);
          if (rest.length) { st.gameId = null; st.add = { step: 'needs', needs: rest, added: [] }; render(); }
          return;
        }
        st.gameId = mine.id; break;
      }
      if (g) startConfirm(draftFromDb(g));
      return;
    }
    case 'add-cover': st.add.coverMode = st.add.draft.coverMode = v; break;
    case 'add-save': {
      const adding = st.add;
      if (adding.saving) return; // a second tap while the photo is being sent
      if (shelfFull()) { showFull(); return; }
      const d = st.add.draft;
      const game = Object.assign({ id: 'cg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8), addedAt: Date.now() }, d, { coverMode: st.add.coverMode === 'photo' && d.photo ? 'photo' : 'designed' });
      if (st.add.upc) {
        game.upc = st.add.upc;
        // Your answer for this barcode counts as a vote (new, unconfirmed or confirmed)
        if (d.dbId) learnBarcode(st.add.upc, d.dbId);
      }
      if (d.dbId) markCommunityAdd(d.dbId);
      window._skPendingUPC = '';
      const label = t.textContent;
      adding.saving = true; t.textContent = 'Adding…';
      // It is on this phone right away; don't hold the screen if the connection is slow or gone
      const saved = await Promise.race([saveNew(game, game.photo), new Promise(r => setTimeout(() => r(true), 8000))]);
      adding.saving = false; t.textContent = label;
      if (!saved || st.add !== adding) return;
      try { haptic(20); } catch {}
      if (st.add.needs) {
        const rest = st.add.needs.filter(c => c !== st.add.unknownUpc);
        if (rest.length) { st.add = { step: 'needs', needs: rest, added: [] }; break; }
        toShelf(); break;
      }
      st.add.draft = game; st.add.step = 'done';
      break;
    }
    case 'add-again': startAdd(); return;
    case 'add-shelf': toShelf(); break;
    default: return;
  }
  render();
}

function onInput(e) {
  if (e.target && e.target.dataset && e.target.dataset.note) { typeNote(e.target); return; }
  if (e.target && e.target.id === 'tag-new' && st.tagSheet) { st.tagSheet.text = e.target.value; st.tagSheet.err = ''; return; }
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
  const c = e.target && e.target.classList;
  if (c && c.contains('lib-home')) { st.homeTop = e.target.scrollTop; return; }
  if (c && c.contains('lib-show')) { st.showTop = e.target.scrollTop; wakeLook(); return; }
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
    if (st.noteSheet) { closeNotes(); return; }
    if (st.tagSheet) st.tagSheet = null;
    else if (st.filtersOpen) st.filtersOpen = false;
    else if (st.gameMenu) st.gameMenu = false;
    else if (st.newList) st.newList = null;
    else if (st.tierFor) st.tierFor = null;
    else if (st.lend) st.lend = null;
    else if (st.gd) st.gd = null;
    else if (st.share) closeShare();
    else if (st.sortOpen) st.sortOpen = false;
    else if (st.more) st.more = false;
    else if (st.fpick) st.fpick = null;
    else if (st.saveSheet) st.saveSheet = false;
    else if (st.report) st.report = null;
    else if (st.pickFor) st.pickFor = null;
    else if (st.crop) st.crop = null;
    else if (st.edit && st.edit.sheet) st.edit.sheet = '';
    else if (st.edit) st.edit = null;
    else if (st.listView && !st.gameId) st.listView = null; // a game opened from Edit list goes back to it
    else if (st.add) st.add = null;
    else if (st.gameId) st.gameId = null; // a game opened from Showcase goes back to it
    else if (st.show) st.show = false;
    else if (st.view === 'shelf' && st.list !== 'all') toLists();
    else { closeLibrary(); return; }
    render();
  } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !st.add && !st.edit && !st.gameId && !st.listView && !st.sortOpen && !st.show && !st.home && !st.more && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) {
    goToPage(st.page + (e.key === 'ArrowRight' ? 1 : -1), true);
  }
}
// ── Style tags (v574): your own words, no built-in list ──
function tagChip(on, act, t) { return '<button class="lib-pill lib-pill-wide' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-act="' + act + '" data-v="' + esc(t) + '">' + esc(t) + '</button>'; }
const TAG_PLUS = '<svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
function tagFilterHTML() {
  const tags = allTags(games());
  return '<h3>Your tags</h3>' + (tags.length ? '<div class="lib-wrap">' + tags.map(t => tagChip(st.mechs.has(t), 'mech', t)).join('') + '</div>' : '')
    + '<p class="lib-note">' + (tags.length ? 'You make and delete tags while editing a game.' : 'Make your own, like <b>Card Game</b> or <b>Dice</b>, while editing a game. Then find those games here.') + '</p>';
}
function tagEditorHTML(d) {
  const tags = allTags(games());
  return '<div class="lib-field"><span class="lib-label">Your tags</span>'
    + '<div class="lib-wrap lib-chips-row">' + tags.map(t => tagChip(gameHasTag(d, t), 'ed-mech', t)).join('') + '<button class="lib-pill lib-tag-new" data-act="tag-sheet">' + (tags.length ? 'Edit tags' : TAG_PLUS + 'Add a tag, like Card Game') + '</button></div></div>';
}
function renderTagSheet() {
  const s = st.tagSheet;
  if (!s) return '';
  const all = games(), tags = allTags(all);
  const ideas = TAG_EXAMPLES.filter(x => !tags.some(t => tagKey(t) === tagKey(x)));
  return '<div class="lib-sheet-back" data-act="tag-close"></div>'
    + '<section class="lib-sheet lib-tag-sheet" role="dialog" aria-modal="true" aria-labelledby="tag-sheet-title"><div class="lib-grip"></div>'
    + '<div class="lib-sheet-head"><h2 id="tag-sheet-title">Your tags</h2></div>'
    + '<p class="lib-note">A tag is your own word for the kind of game it is. Add one here, then tap it onto a game or use it in More filters to find games.</p>'
    + '<div class="lib-tag-add"><input id="tag-new" class="lib-input" type="text" maxlength="' + TAG_MAX + '" autocomplete="off" enterkeyhint="done" placeholder="Tag name, like Card Game" aria-label="New tag name" value="' + esc(s.text || '') + '">'
    + '<button class="lib-tag-go" data-act="tag-add">Add</button></div>'
    + (s.err ? '<p class="lib-tag-err" role="alert">' + esc(s.err) + '</p>' : '')
    + (ideas.length ? '<span class="lib-label">Ideas · tap to add</span><div class="lib-wrap">' + ideas.map(x => '<button class="lib-pill lib-tag-idea" data-act="tag-example" data-v="' + esc(x) + '">' + TAG_PLUS + esc(x) + '</button>').join('') + '</div>' : '')
    + (tags.length ? '<span class="lib-label">Tags you have</span><div class="lib-tag-list">' + tags.map(t => {
        const n = all.filter(g => gameHasTag(g, t)).length;
        return '<div class="lib-tag-row"><span><strong>' + esc(t) + '</strong><span>' + (n ? n + (n === 1 ? ' game' : ' games') : 'Not on a game yet') + '</span></span>'
          + '<button class="lib-tag-x" data-act="tag-remove" data-v="' + esc(t) + '" aria-label="Delete tag ' + esc(t) + '">' + ICON.close + '</button></div>';
      }).join('') + '</div>' : '')
    + '<button class="lib-primary" data-act="tag-close">Done</button></section>';
}
function afterTagSheet() {}
function tagRender(focus) {
  if (st.edit) keepEditorScroll(render); else render();
  if (focus) setTimeout(() => { const i = document.getElementById('tag-new'); if (i) i.focus(); }, 60);
}
async function tagAdd(name) {
  if (!st.tagSheet) return;
  const t = cleanTag(name);
  if (!t) { st.tagSheet.err = 'Type a name for the tag first.'; tagRender(true); return; }
  const had = allTags(games()).find(x => tagKey(x) === tagKey(t));
  const tag = had || await addTag(t);
  if (st.edit && tag && !gameHasTag(st.edit.draft, tag)) st.edit.draft.mechanics = (st.edit.draft.mechanics || []).concat(tag); // made while editing a game: it goes on that game
  st.tagSheet.text = ''; st.tagSheet.err = had && !st.edit ? '“' + had + '” is already one of your tags.' : '';
  try { haptic(10); } catch {}
  tagRender(true);
}
async function tagRemove(t) {
  const on = games().filter(g => gameHasTag(g, t));
  const ok = window.showConfirm ? await window.showConfirm(on.length ? 'It comes off ' + on.length + (on.length === 1 ? ' game' : ' games') + '. Your games stay in your collection.' : 'It isn’t on any of your games.', { title: 'Delete “' + t + '”?', ok: 'Delete Tag', icon: 'trash', danger: true }) : true;
  if (!ok) return;
  const k = tagKey(t);
  await removeTag(t);
  for (const g of on) { try { await saveCollectionRecord(Object.assign({}, g, { mechanics: (g.mechanics || []).filter(m => tagKey(tagLabel(m)) !== k) }), g.photo || ''); } catch {} }
  if (st.edit) st.edit.draft.mechanics = (st.edit.draft.mechanics || []).filter(m => tagKey(tagLabel(m)) !== k);
  [...st.mechs].forEach(m => { if (tagKey(m) === k) st.mechs.delete(m); });
  tagRender();
}

// ── Display Shelf: press and hold (v573) ─────────────
// On a ranked list (Top 10 or your own) in ranked order, hold a game to pick it up, drag it over
// another game to take its place, let go to save. Near the left or right edge it turns the page.
let sd = null, sdNoClick = 0;
const HOLD_MS = 380;
const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
function canArrange() {
  const L = currentList();
  return !!(L && !isSpecial(L) && (!L.group || st.gtView === 'mine') && st.view === 'shelf' && currentSort() === 'rank' && !st.gameId && !st.listView && !st.add && !st.edit && !st.sortOpen && !st.more && !st.newList && !st.pickFor);
}
function sdDown(e) {
  if (sd || (e.button != null && e.button > 0)) return;
  const t = e.target.closest && e.target.closest('#lib-pager .lib-tile[data-id]');
  if (!t || !canArrange()) return;
  sd = { id: t.dataset.id, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, pid: e.pointerId, active: false, edge: 0 };
  sd.timer = setTimeout(sdStart, HOLD_MS);
}
function tileFor(id) { return [...document.querySelectorAll('#lib-pager .lib-tile[data-id]')].find(t => t.dataset.id === id) || null; }
// v597: the page is not drawn again while a game moves. The same covers change places in it, and where the
// game goes is worked out from the fixed places (not from the covers, which are still sliding: asking what is
// under the finger made a game swap back and forth, and buzz, all the way).
function sdStart() {
  if (!sd) return;
  const t = tileFor(sd.id), pager = document.getElementById('lib-pager');
  if (!t || !pager) { sd = null; return; }
  const r = t.getBoundingClientRect(), board = boardOn() ? pager.querySelector('.lib-board') : null;
  // Its touch events reach it even while it changes places; without this the phone could start scrolling mid-move
  t.addEventListener('touchmove', e => { if (sd && sd.active) { e.preventDefault(); const p = e.touches[0]; if (p && sd.active !== 'done') sdMove(p.clientX, p.clientY); } }, { passive: false });
  t.addEventListener('touchend', () => { if (sd && sd.active === true) sdEnd(); });
  const ghost = t.cloneNode(true);
  ghost.className = 'lib-tile lib-drag-ghost';
  ghost.removeAttribute('data-id'); ghost.removeAttribute('data-act'); ghost.setAttribute('aria-hidden', 'true'); ghost.tabIndex = -1;
  ghost.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;';
  root().appendChild(ghost);
  Object.assign(sd, { active: true, ghost, tile: t, board, left: r.left, top: r.top, w: r.width, h: r.height });
  pager.classList.add('lib-arranging');
  t.classList.add('lib-tile-slot');
  if (board) {
    const hint = board.querySelector('.lib-tier-hint'); if (hint) hint.remove();
    if (!board.querySelector('.lib-tier[data-tier=""]')) { const last = [...board.querySelectorAll('.lib-tier')].pop(); last.insertAdjacentHTML('afterend', tierRow('', '')); }
    edgeScroll(board, () => (sd && sd.active === true ? sd.ly : null), () => sdMove(sd.lx, sd.ly));
  } else {
    sd.order = [...pager.querySelectorAll('.lib-tile[data-id]')].map(x => x.dataset.id);
    sd.slots = [...pager.querySelectorAll('.lib-tile[data-id]')].map(x => { const page = x.closest('.lib-page'), a = page.getBoundingClientRect(), b = x.getBoundingClientRect(); return { page, n: [...document.querySelectorAll('#lib-pager .lib-page')].indexOf(page), x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2, col: x.style.gridColumn, start: x.style.gridColumnStart }; });
  }
  sd.start = sdShape();
  try { haptic(18); } catch {}
  sdPlace(sd.lx, sd.ly);
}
// What the page shows, as text: to tell whether anything changed
function sdShape() { return sd.board ? [...sd.board.querySelectorAll('.lib-tier')].map(r => r.dataset.tier + ':' + [...r.querySelectorAll('.lib-tile')].map(x => x.dataset.id)).join('|') : sd.order.join('|'); }
function sdPlace(x, y) { if (sd && sd.ghost) sd.ghost.style.transform = 'translate3d(' + (x - sd.x) + 'px,' + (y - sd.y) + 'px,0) scale(1.08)'; }
function sdMove(x, y) {
  if (!sd) return;
  sd.lx = x; sd.ly = y;
  if (!sd.active) { if (Math.hypot(x - sd.x, y - sd.y) > 10) { clearTimeout(sd.timer); sd = null; } return; }
  sdPlace(x, y);
  // The middle of the picked-up cover decides, wherever on it the finger is
  const cx = sd.left + sd.w / 2 + x - sd.x, cy = sd.top + sd.h / 2 + y - sd.y;
  if (sd.board) { sdBoard(cx, cy); return; }
  const pager = document.getElementById('lib-pager');
  if (!pager) return;
  // Turn the page when held near an edge
  const pr = pager.getBoundingClientRect();
  const edge = x < pr.left + 30 && st.page > 0 ? -1 : x > pr.right - 30 && st.page < pageCount - 1 ? 1 : 0;
  if (edge !== sd.edge) {
    sd.edge = edge; clearTimeout(sd.flipT);
    if (edge) sd.flipT = setTimeout(() => { if (!sd || sd.edge !== edge) return; sd.edge = 0; goToPage(st.page + edge, true); sd.turning = true; setTimeout(() => { if (sd) { sd.turning = false; sdMove(sd.lx, sd.ly); } }, 420); }, 520);
  }
  if (sd.turning) return;
  const from = sd.order.indexOf(sd.id), here = sd.slots.filter(o => o.n === st.page);
  if (!here.length) return;
  const pg = here[0].page.getBoundingClientRect(), far = o => Math.hypot(o.x + pg.left - cx, o.y + pg.top - cy);
  const best = here.reduce((a, b) => (far(b) < far(a) ? b : a)), to = sd.slots.indexOf(best), now = sd.slots[from];
  // A little past halfway, so a finger resting between two places doesn't flip them
  if (to === from || (now.n === st.page && far(best) + 10 > far(now))) return;
  sd.order.splice(from, 1); sd.order.splice(to, 0, sd.id);
  try { haptic(6); } catch {}
  const tiles = new Map([...pager.querySelectorAll('.lib-tile[data-id]')].map(t => [t.dataset.id, t])), ranked = pager.querySelector('.lib-rank-badge');
  slide([...tiles.values()], () => sd.order.forEach((id, i) => {
    const t = tiles.get(id), o = sd.slots[i], k = i - sd.slots.findIndex(p => p.page === o.page);
    if (o.page.children[k] !== t) o.page.insertBefore(t, o.page.children[k] || null);
    t.style.gridColumn = o.col; if (!o.col) t.style.gridColumnStart = o.start;
    if (ranked) { const b = t.querySelector('.lib-rank-badge'); if (b) b.textContent = '#' + (i + 1); }
  }));
  if (ranked) { const b = sd.ghost.querySelector('.lib-rank-badge'); if (b) b.textContent = '#' + (to + 1); }
}
function sdBoard(cx, cy) {
  const rows = [...sd.board.querySelectorAll('.lib-tier')];
  const off = r => { const b = r.getBoundingClientRect(); return cy < b.top ? b.top - cy : cy > b.bottom ? cy - b.bottom : 0; };
  const row = rows.reduce((a, b) => (off(b) < off(a) ? b : a)), into = row.lastElementChild, L = currentList(), box = into.getBoundingClientRect();
  const others = [...into.children].filter(x => x !== sd.tile);
  let next;
  if (L && L.group) next = others.find(x => L.games.indexOf(x.dataset.id) > L.games.indexOf(sd.id)) || null; // a group keeps one order, only the tier is yours
  else next = others.find(x => { const X = box.left + x.offsetLeft - into.offsetLeft, Y = box.top + x.offsetTop - into.offsetTop; return cy < Y || (cy < Y + x.offsetHeight + 6 && cx < X + x.offsetWidth / 2); }) || null;
  if (sd.tile.parentElement === into && sd.tile.nextElementSibling === next) return;
  try { haptic(6); } catch {}
  slide([...sd.board.querySelectorAll('.lib-tile')], () => into.insertBefore(sd.tile, next));
}
// Move things in the page, and let each one glide from where it is now (even mid-glide) to its new place
function slide(els, change) {
  const old = els.map(x => x.getBoundingClientRect());
  change();
  if (calm()) return;
  els.forEach(x => { x.style.transition = 'none'; x.style.transform = ''; });
  const now = els.map(x => x.getBoundingClientRect());
  els.forEach((x, i) => {
    const dx = old[i].left - now[i].left, dy = old[i].top - now[i].top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) { x.style.transition = ''; return; }
    x.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    x.getBoundingClientRect(); // start from there
    x.style.transition = 'transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)'; x.style.transform = '';
  });
}
function sdEnd() {
  if (!sd) return;
  const d = sd;
  clearTimeout(d.timer); clearTimeout(d.flipT);
  if (!d.active) { sd = null; return; }
  const changed = sdShape() !== d.start, L = currentList();
  let tiers = L && L.tiers;
  if (d.board) { tiers = {}; d.order = []; d.board.querySelectorAll('.lib-tile').forEach(x => { const t = x.closest('.lib-tier').dataset.tier; d.order.push(x.dataset.id); if (t) tiers[x.dataset.id] = t; }); }
  sdNoClick = Date.now();
  const pager = document.getElementById('lib-pager');
  if (pager) pager.classList.remove('lib-arranging');
  // The picked-up game settles into its new spot
  const settle = d.tile.isConnected && !calm();
  if (settle) {
    const was = d.tile.style.transform; d.tile.style.transition = 'none'; d.tile.style.transform = '';
    const r = d.tile.getBoundingClientRect(); d.tile.style.transform = was;
    d.ghost.style.transition = 'transform 0.18s ease';
    d.ghost.style.transform = 'translate3d(' + (r.left - d.left) + 'px,' + (r.top - d.top) + 'px,0) scale(1)';
  }
  if (L && changed) { // on this phone at once; the account follows
    const order = d.order.concat(L.games.filter(id => !d.order.includes(id))); // games no longer in the collection stay at the end
    keepList(Object.assign({}, L, L.group ? { tiers } : { games: order, tiers }));
    try { haptic(10); } catch {}
  }
  setTimeout(() => { d.ghost.remove(); sd = null; if (st.open && !st.gameId && !st.listView) render(); }, settle ? 190 : 0);
  d.active = 'done'; // still true for render(), but no more moves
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
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'tag-new') { e.preventDefault(); tagAdd(e.target.value); } });
  el.addEventListener('keydown', async e => { if (onRatingKey(e)) { e.stopPropagation(); return; } if (onDragKey(e)) e.stopPropagation(); });
  el.addEventListener('pointerdown', rdDown);
  el.addEventListener('pointerdown', () => { if (st.show) wakeLook(); });
  window.addEventListener('pointermove', e => { if (rd && e.pointerId === rd.pid) rdMove(e.clientX, e.clientY); });
  window.addEventListener('pointerup', e => { if (rd && e.pointerId === rd.pid) rdEnd(); });
  window.addEventListener('pointercancel', e => { if (rd && e.pointerId === rd.pid) rdEnd(); });
  el.addEventListener('pointerdown', sdDown);
  el.addEventListener('pointermove', e => { if (sd && e.pointerId === sd.pid && sd.active !== 'done') sdMove(e.clientX, e.clientY); });
  el.addEventListener('pointerup', e => { if (sd && e.pointerId === sd.pid && sd.active !== 'done') sdEnd(); });
  el.addEventListener('pointercancel', e => { if (sd && e.pointerId === sd.pid && sd.active !== 'done') sdEnd(); });
  el.addEventListener('touchmove', e => { if (rd && rd.active) { e.preventDefault(); const t = e.touches[0]; if (t) rdMove(t.clientX, t.clientY); } if (sd && sd.active) { e.preventDefault(); const t = e.touches[0]; if (t && sd.active !== 'done') sdMove(t.clientX, t.clientY); } }, { passive: false });
  el.addEventListener('touchend', () => { if (sd && sd.active !== 'done') sdEnd(); if (rd) rdEnd(); });
  el.addEventListener('contextmenu', e => {
    if (sd || rd) { e.preventDefault(); return; }
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (st.open) fitCoverNames(el); });
  el.addEventListener('input', onInput);
  el.addEventListener('scroll', onScroll, true);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (st.open && st.crop) layoutCrop(); else if (st.open && !st.add && !st.edit && !st.gameId && !st.listView) layoutPages(); }, 120); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();

// "Play this tonight": a note on Create Room says which game the new room gets.
// Leaving Create Room, or starting a fresh Host New Room, forgets the game.
function clearPendingRoomGame() {
  window._skPendingRoomGame = null;
  const note = document.getElementById('create-game-note');
  if (note) note.remove();
}
function showHostGameNote(name) {
  const logo = document.getElementById('create-logo');
  if (!logo) return;
  let note = document.getElementById('create-game-note');
  if (!note) {
    note = document.createElement('div');
    note.id = 'create-game-note';
    note.className = 'create-game-note';
    logo.insertAdjacentElement('afterend', note);
  }
  note.innerHTML = window.skGameCover({ name }, 26) + '<span>Tonight: <strong>' + esc(name) + '</strong></span><button type="button" class="create-game-note-x" aria-label="Don’t set a game">' + ICON.close + '</button>';
  note.querySelector('button').addEventListener('click', clearPendingRoomGame);
}
window.skHostGameNote = showHostGameNote; // host-presets.js: a game picked for a group
window.skClearHostGame = clearPendingRoomGame;
document.addEventListener('click', e => {
  if (!window._skPendingRoomGame || !e.target || !e.target.closest) return;
  if (e.target.closest('#screen-create .sk-back, [onclick^="showCreateRoom"]')) clearPendingRoomGame();
}, true);

window.openLibrary = () => { if (window.skTier && window.skTier() === 'guest') return; setup(); return openLibrary(); }; // needs an account (v583: any account)
window.addEventListener('sk-tier-changed', e => {
  if (!st.open) return;
  if (e.detail && e.detail.tier === 'guest') { closeLibrary(); return; }
  if (st.list !== 'all' && !myLists().some(l => l.id === st.list)) toLists();
  if (!st.add && !st.edit) render(); // never throw away something being typed
});
window.closeLibrary = () => closeLibrary();
// Back from "Choose How To Host" after Play this tonight: the game's page again, as it was left. False: the game is gone
window.skBackToGame = (id, from) => {
  const el = root();
  if (!el || !collectionIsCurrent() || !games().some(g => g.id === id)) return false;
  st.open = true; st.gameId = id; st.add = null; st.edit = null; st.crop = null;
  el.innerHTML = ''; shownKey = 'game:' + id;
  showRoot(el); el.classList.add('lib-plain'); el.classList.remove('lib-still');
  if (from) comeIn(el, 'lib-rise');
  draw(el);
  if (from) fly(from, el.querySelector(BIG), holdBig(el));
  watchGroups(true, redrawShelf);
  return true;
};

// Play history (play-log.js): small covers in its lists, and refresh the game page when a play is saved.
setMiniCover(g => usesPhoto(g)
  ? '<span class="pl-mini" aria-hidden="true" style="background-image:url(\'' + String(g.photo).replace(/'/g, '%27') + '\')"></span>'
  : '<span class="pl-mini" aria-hidden="true" style="background:' + COVER_PATTERNS[coverPattern(g)] + ', ' + coverColor(g) + '">' + esc(String(g.name || '?').slice(0, 1)) + '</span>');
window.addEventListener('sk-presets-changed', () => { if (st.open && st.gameId && !st.edit) render(); });
// A small cover with the game's name for a preset's { name, cid, dbId } (tours.js).
// Falls back to a designed cover when the game isn't in the collection.
window.skGameCover = (b, w) => {
  const key = s => String(s || '').trim().toLowerCase();
  const g = games().find(x => b.cid && x.id === b.cid) || games().find(x => b.dbId && x.dbId && String(x.dbId) === String(b.dbId)) || games().find(x => key(x.name) === key(b.name)) || { name: b.name };
  const size = 'width:' + w + 'px;height:' + Math.round(w * 1.3) + 'px;';
  if (usesPhoto(g)) return '<span class="sk-gcover" aria-hidden="true" style="' + size + 'background-image:url(\'' + String(g.photo).replace(/'/g, '%27') + '\')"></span>';
  const longest = Math.max(1, ...String(g.name || '?').split(/\s+/).map(x => x.length));
  const font = Math.max(6.5, Math.min(11, (w - 6) / (longest * 0.64)));
  return '<span class="sk-gcover" aria-hidden="true" style="' + size + 'font-size:' + font.toFixed(1) + 'px;background:' + COVER_PATTERNS[coverPattern(g)] + ', ' + coverColor(g) + '"><span>' + esc(g.name || '?') + '</span></span>';
};
window.addEventListener('sk-plays-changed', () => { if (st.open && st.gameId && !st.edit) render(); else redrawShelf(); });
