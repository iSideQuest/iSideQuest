// display-case.js — the Display Case (v560): your awards as trophies on lit shelves.
// Opens from the trophy on the Profile card (openMyAwards). Styles: css/display-case.css.
//
// Nine trophies: six won at the end of a game (the Achievement Awards) and three
// milestones worked out from play history and My Collection. Each has four levels:
// bronze, silver, gold, crystal. Nothing about levels is stored; they are counted from
//   • users/<uid>/awards      every award won (timers-ceremony.js)
//   • play history            games played and won (play-log.js)
//   • My Collection           games owned (collection-store.js)
// Only the order on the shelves is saved: users/<uid>/awardCase.
//
// To go back to the old list pop-up set USE_DISPLAY_CASE = false, or
// localStorage.sk_awards_classic = '1' on one phone.
import { ref, set } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { collectionState, collectionIsCurrent, ensureCollection } from './collection-store.js?v=353';
import { allPlays, loadPlays, myPlayStats, playCover } from './play-log.js';
import { mover } from './cover-flight.js';
import { haptic } from './haptics.js';
import { currentUser, db } from './main.js';
import { page } from './pages.js';

const USE_DISPLAY_CASE = true;

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const svgIcon = (p, w = 2.2) => '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const ICON = {
  back: svgIcon('<path d="M15 18l-6-6 6-6"/>', 2.4),
  x: svgIcon('<path d="M6 6l12 12M18 6L6 18"/>', 2.4),
  arrange: svgIcon('<path d="M8 5v14M5 8l3-3 3 3M16 19V5M13 16l3 3 3-3"/>'),
  share: svgIcon('<path d="M12 15V3M7.5 7.5L12 3l4.5 4.5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'),
  chevron: svgIcon('<path d="M9 6l6 6-6 6"/>'),
};

// ── Trophies ─────────────────────────────────────────
// steps = what bronze, silver, gold and crystal take
const WINS = [1, 3, 5, 10];
const TROPHIES = [
  { id: 'most-time',    art: 'turtle', name: 'The Tortoise', how: 'Take the most time',             label: 'Most Time Taken',      steps: WINS },
  { id: 'least-nudged', art: 'halo',   name: 'The Angel',    how: 'Get nudged the least',           label: 'Least Nudged Player',  steps: WINS },
  { id: 'most-vp',      art: 'cup',    name: 'Top Score',    how: 'Score the most victory points',  label: 'Most Victory Points',  steps: WINS },
  { id: 'most-nudged',  art: 'clock',  name: 'Wake-Up Call', how: 'Get nudged the most',            label: 'Most Nudged Player',   steps: WINS },
  { id: 'most-sent',    art: 'bell',   name: 'Town Crier',   how: 'Send the most nudges',           label: 'Most Nudges Sent',     steps: WINS },
  { id: 'least-time',   art: 'bolt',   name: 'Lightning',    how: 'Take the least time',            label: 'Least Time Taken',     steps: WINS },
  { id: 'wins',         art: 'd20',    name: 'Winner',       how: 'Win games',                      milestone: true, unit: ['win', 'wins'],   steps: [1, 5, 10, 25],  said: n => plural(n, 'game won', 'games won') },
  { id: 'played',       art: 'meeple', name: 'Table Legend', how: 'Play games',                     milestone: true, unit: ['game', 'games'], steps: [5, 10, 25, 50], said: n => plural(n, 'game played', 'games played') },
  { id: 'shelf',        art: 'boxes',  name: 'Full Collection',   how: 'Add games to My Collection',     milestone: true, unit: ['game', 'games'], steps: [5, 10, 25, 50], said: n => plural(n, 'game in your collection', 'games in your collection') },
];
const byId = id => TROPHIES.find(t => t.id === id);
const trophyList = () => TROPHIES.filter(t => t.id !== 'shelf' || !window.skTier || window.skTier() !== 'guest'); // no Full Shelf without a collection
const LEVELS = ['lock', 'bronze', 'silver', 'gold', 'crystal'];
const START_ORDER = ['most-time', 'played', 'wins', 'least-nudged', 'shelf', 'most-vp', 'most-nudged', 'most-sent', 'least-time'];
const levelOf = (t, n) => t.steps.filter(s => n >= s).length;
const unitOf = t => t.unit || ['win', 'wins'];

// Rivalry cups (v561): one for every rivalry played to 5 or 10 wins (rivalries.js)
const cups = () => { try { return (window.rivalryCups && window.rivalryCups()) || []; } catch { return []; } };
const cupMetal = c => (!c.won ? 'lock' : c.won >= 3 ? 'crystal' : 'gold');
const cupLine = c => (c.won ? (c.won === 1 ? 'Won once' : 'Won ' + c.won + ' times') : c.have + ' of ' + plural(c.goal, 'win', 'wins'));

// ── The drawings (viewBox 0 0 100 120, on a plinth) ──
const METAL = {
  bronze: ['#5a2c14', '#c9783f', '#f6c79b', '#a8592a', '#4a220e', '#3a1a0a'],
  silver: ['#4d5566', '#b4bece', '#ffffff', '#8e9ab0', '#434b5c', '#2b3140'],
  gold: ['#7a4c0c', '#eebc46', '#fff6c9', '#d4931f', '#6b400a', '#4d2d05'],
  crystal: ['#4a2f9e', '#a98bf5', '#f7f2ff', '#7fd3f2', '#4b2fa6', '#2a1870'],
  lock: ['#3a3647', '#524d63', '#625c76', '#474257', '#332f40', '#1d1a26'],
};
const ART = {
  cup: ({ F, S, L, H, ink, lock }) => `<path ${S} stroke-width="5.5" d="M30 22H17c0 18 7 27 19 28M70 22h13c0 18-7 27-19 28"/><path ${F} d="M27 12h46c0 29-5 45-18 51v12h10v15H35V75h10V63C32 57 27 41 27 12z"/><path ${L} stroke-width="1.6" d="M27 19h46M45 75h10"/><path ${H} d="M33 23h5c0 14 1 23 5 30-7-6-10-17-10-30z"/>`,
  turtle: ({ F, S, L, H, ink, lock }) => `<path ${F} d="M70 70c4-8 5-22 15-24 9-1 13 6 11 13-2 8-12 8-14 17l-6 6z"/><path ${F} d="M20 76h15v14H19zM57 76h15l1 14H58zM14 76L4 82l12 2z"/><path ${F} d="M12 75c0-28 13-45 32-45s32 17 32 45z"/><path ${F} stroke="${ink}" stroke-opacity="0.4" d="M9 72h70c2 0 3 8-2 8H11c-5 0-4-8-2-8z"/><path ${L} stroke-width="2" d="M34 45h20l8 13-9 13H35l-9-13zM34 45l-6-10M54 45l6-10M26 58H15M62 58h12"/><circle cx="88" cy="54" r="2" fill="${ink}"/><path ${H} d="M22 52c3-9 8-14 14-17-4 6-7 11-8 18z"/>`,
  halo: ({ F, S, L, H, ink, lock }) => `<ellipse ${S} cx="50" cy="13" rx="19" ry="6" stroke-width="4.5"/><path ${F} d="M40 56C24 55 11 45 8 30c14 1 28 8 34 18zM60 56c16-1 29-11 32-26-14 1-28 8-34 18z"/><path ${L} stroke-width="1.6" d="M38 50C28 47 20 42 15 36M62 50c10-3 18-8 23-14"/><path ${F} d="M41 50h18c0 18 8 27 13 40H28c5-13 13-22 13-40z"/><circle ${F} cx="50" cy="38" r="14"/><path ${L} stroke-width="1.8" d="M40 53h20"/><ellipse ${H} cx="45" cy="33" rx="4" ry="5"/>`,
  clock: ({ F, S, L, H, ink, lock }) => `<path ${S} stroke-width="6" stroke-linecap="round" d="M33 80l-6 9M67 80l6 9"/><path ${S} stroke-width="5" d="M50 26V14M43 13h14"/><path ${F} d="M17 36a15 15 0 0124-17zM83 36a15 15 0 00-24-17z"/><circle ${F} cx="50" cy="57" r="31"/><circle cx="50" cy="57" r="23" fill="${lock ? '#211f29' : '#fffaf0'}"/><path stroke="${ink}" stroke-width="3.6" stroke-linecap="round" fill="none" d="M50 43v14l10 6"/><path stroke="${ink}" stroke-opacity="0.6" stroke-width="2.4" stroke-linecap="round" d="M50 38v1M50 75v1M31 57h1M68 57h1"/>`,
  bell: ({ F, S, L, H, ink, lock }) => `<circle ${F} cx="50" cy="14" r="7"/><circle ${F} cx="50" cy="83" r="8"/><path ${F} d="M50 18c-19 0-24 15-24 32 0 14-4 19-11 26v5h70v-5c-7-7-11-12-11-26 0-17-5-32-24-32z"/><path ${L} stroke-width="1.8" d="M22 68h56M27 45h46"/><path ${H} d="M35 34c1-5 4-8 8-9-3 6-4 14-4 24h-5c0-6 0-10 1-15z"/>`,
  bolt: ({ F, S, L, H, ink, lock }) => `<path ${F} stroke="${ink}" stroke-opacity="0.35" d="M61 6L24 54h20l-9 36 41-49H54z"/><path ${H} d="M56 16L33 49h8z"/>`,
  d20: ({ F, S, L, H, ink, lock }) => `<path ${F} d="M50 8l37 21v42L50 92 13 71V29z"/><path fill="#fff" fill-opacity="${lock ? 0.03 : 0.28}" d="M50 8L27 34h46z"/><path fill="${ink}" fill-opacity="0.22" d="M50 92L13 71l14-37 23 40zM87 29v42L73 34z"/><path ${L} stroke-width="1.8" d="M50 8L27 34h46zM27 34L13 29M27 34L13 71M27 34l23 40 23-40M50 74L13 71M50 74l37-3M50 74v18M73 34l14-5M73 34l14 37"/><text x="50" y="56" text-anchor="middle" font-family="Inter,sans-serif" font-size="17" font-weight="900" fill="${ink}" fill-opacity="${lock ? 0.3 : 0.9}">20</text>`,
  meeple: ({ F, S, L, H, ink, lock }) => `<path ${F} d="M50 10a14 14 0 0114 14c0 3-1 5-2 7 10 3 24 8 28 16 2 5-1 8-6 8H69c2 10 10 19 14 30 1 3-1 5-4 5H58l-8-15-8 15H21c-3 0-5-2-4-5 4-11 12-20 14-30H16c-5 0-8-3-6-8 4-8 18-13 28-16-1-2-2-4-2-7a14 14 0 0114-14z"/><ellipse ${H} cx="45" cy="20" rx="4" ry="5"/><path ${H} d="M36 38c-7 2-13 4-17 8h9c3-2 5-4 8-8z"/>`,
  boxes: ({ F, S, L, H, ink, lock }) => `<rect ${F} x="16" y="68" width="68" height="22" rx="3"/><rect ${F} x="22" y="45" width="60" height="22" rx="3"/><rect ${F} x="18" y="22" width="56" height="22" rx="3"/><path ${L} stroke-width="1.8" d="M16 73h68M22 50h60M18 27h56M30 78v7M70 78v7M36 56h30M30 35h30"/><rect ${H} x="22" y="30" width="4" height="11"/><rect ${H} x="26" y="53" width="4" height="11"/>`,
  shield: ({ F, S, L, H, ink, lock }) => `<path ${S} stroke-width="6" stroke-linecap="round" d="M14 14l72 66M86 14L14 80M10 70l14 16M90 70L76 86"/><path ${F} stroke="${ink}" stroke-opacity="0.35" d="M50 14l27 9c0 32-6 50-27 65-21-15-27-33-27-65z"/><path ${L} stroke-width="2" d="M50 22l19 6c0 24-5 39-19 50-14-11-19-26-19-50z"/><path fill="${ink}" fill-opacity="0.65" d="M50 35l4.5 9 10 1.4-7.2 7 1.7 10L50 57.700l-9 4.7 1.7-10-7.2-7 10-1.400z"/><path ${H} d="M34 31l10-4c-4 12-5 24-3 36-5-9-7-20-7-32z"/>`,
};
let artN = 0;
window.trophyArt = (art, metal) => trophySVG(art, metal); // Game Over draws one
export function trophySVG(art, metal) {
  const m = METAL[metal] || METAL.lock, lock = metal === 'lock', id = 'dcm' + (++artN), ink = m[5];
  const parts = {
    ink, lock,
    F: 'fill="url(#' + id + ')"',
    S: 'stroke="url(#' + id + ')" fill="none"',
    L: 'stroke="' + ink + '" stroke-opacity="0.55" fill="none" stroke-linecap="round" stroke-linejoin="round"',
    H: lock ? 'fill="none"' : 'fill="#fff" fill-opacity="0.5"',
  };
  const stops = [0, 0.24, 0.42, 0.66, 1].map((o, i) => '<stop offset="' + o + '" stop-color="' + m[i] + '"/>').join('');
  return '<svg class="dc-art" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="100" height="120" viewBox="0 0 100 120"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="0.35">' + stops + '</linearGradient></defs>'
    + ART[art](parts)
    + '<path fill="#3b2a35" d="M24 90h52l3 9H21z"/><path fill="#271b25" d="M16 99h68l3 19H13z"/><path fill="#fff" fill-opacity="0.12" d="M24 90h52l.6 1.8H23.4zM16 99h68l.3 1.8H15.7z"/>'
    + '<rect x="32" y="104" width="36" height="8" rx="1.5" fill="' + (lock ? '#4a4558' : '#d8b25a') + '"/></svg>';
}

// ── What you have won ────────────────────────────────
const myUid = () => (currentUser && currentUser.uid) || '';
function readJSON(key, or) { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? or : v; } catch { return or; } }
function writeJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} }

const keyOf = a => a.key || (TROPHIES.find(t => t.label === a.category) || {}).id || '';
// Newest first. Before v560 one win could be saved twice in a row: count it once.
function cleanAwards(list) {
  const seen = {};
  return (Array.isArray(list) ? list : Object.values(list || {})).filter(a => a && typeof a === 'object')
    .sort((a, b) => (a.date || 0) - (b.date || 0))
    .filter(a => {
      const k = keyOf(a), last = seen[k];
      seen[k] = a;
      return !(last && last.stat === a.stat && Math.abs((a.date || 0) - (last.date || 0)) < 12000);
    }).reverse();
}
const freeLevel = () => !!(window.skTier && window.skTier() === 'sidekick');
// v578: a free account's case holds only awards from games it kept
const myAwards = () => (myUid() ? cleanAwards(readJSON('sk_awards_' + myUid(), [])).filter(a => !freeLevel() || a.kept || !!playOf(a)) : []);
const winsOf = (t, awards) => awards.filter(a => keyOf(a) === t.id);

function countsNow() {
  const awards = myAwards(), s = myPlayStats(), c = {};
  trophyList().forEach(t => { if (!t.milestone) c[t.id] = winsOf(t, awards).length; });
  c.wins = s.wins;
  c.played = s.played;
  c.shelf = collectionIsCurrent() ? (collectionState.games || []).length : 0;
  return c;
}

// The play an award came from. Newer awards carry its id; older ones are matched by
// time, because a phone is only ever in one room at a time.
function playOf(a) {
  const list = allPlays();
  if (a.play) { const p = list.find(x => x && x.id === a.play); if (p) return p; }
  if (!a.date) return null;
  const slack = 5 * 60000;
  return list.find(p => p && p.startedAt && p.endedAt && a.date >= p.startedAt - slack && a.date <= p.endedAt + slack) || null;
}

// ── State ────────────────────────────────────────────
const st = { open: false, view: 'case', from: 'case', id: null, arrange: false, sel: null, counts: {}, moments: [], busy: false };
let box = null, lastFocus = null;
function root() {
  if (box) return box;
  box = document.createElement('div');
  box.id = 'trophy-case';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Display Case');
  document.body.appendChild(box);
  box.addEventListener('click', onClick);
  box.addEventListener('pointerdown', onDown);
  return box;
}

function order() {
  const saved = readJSON('sk_case_' + myUid(), []);
  const ids = (Array.isArray(saved) ? saved : Object.values(saved || {})).filter((id, i, all) => byId(id) && all.indexOf(id) === i);
  return ids.concat(START_ORDER.filter(id => !ids.includes(id)));
}
function saveOrder(ids) {
  writeJSON('sk_case_' + myUid(), ids);
  if (db && myUid()) { try { set(ref(db, 'users/' + myUid() + '/awardCase'), ids).catch(() => {}); } catch {} }
}
function swap(a, b) {
  const ids = order(), i = ids.indexOf(a), j = ids.indexOf(b);
  if (i < 0 || j < 0 || i === j) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  saveOrder(ids);
  haptic(10);
}

// ── Words ────────────────────────────────────────────
function subLine(t, n) {
  if (t.milestone) return n >= t.steps[0] ? plural(n, ...t.unit) : n + ' of ' + plural(t.steps[0], ...t.unit);
  return n ? (n === 1 ? 'Won once' : 'Won ' + n + ' times') : 'Not won yet';
}
function nextLine(t, n) {
  const lv = levelOf(t, n);
  if (lv >= 4) return t.milestone ? t.said(n) + '. You’ve reached crystal.' : subLine(t, n) + '. You’ve reached crystal.';
  const left = t.steps[lv] - n;
  const have = t.milestone ? t.said(n) : subLine(t, n);
  return have + '. ' + left + ' more for ' + LEVELS[lv + 1] + '.';
}
// The trophy closest to its next level
function closest(c) {
  let best = null;
  trophyList().forEach(t => {
    const n = c[t.id] || 0, lv = levelOf(t, n);
    if (!n || lv >= 4) return;
    const r = n / t.steps[lv];
    if (!best || r > best.r) best = { t, lv, r };
  });
  if (!best) return '';
  return best.t.name + (best.lv ? ' turns ' : ' is yours in ') + (best.lv ? LEVELS[best.lv + 1] + ' at ' : 'bronze at ') + plural(best.t.steps[best.lv], ...unitOf(best.t));
}

// ── Views ────────────────────────────────────────────
function head(title, act, label, icon, right) {
  return '<header class="dc-head"><button type="button" class="dc-icon" data-act="' + act + '" aria-label="' + label + '">' + icon + '</button><h1>' + title + '</h1>' + (right || '<span class="dc-icon-gap"></span>') + '</header>';
}
function caseView() {
  const c = st.counts, ids = order();
  const spot = id => {
    const t = byId(id), n = c[id] || 0, lv = levelOf(t, n);
    return '<button type="button" class="dc-spot' + (lv ? '' : ' locked') + (st.sel === id ? ' sel' : '') + '" data-act="spot" data-id="' + id + '"' + (st.arrange ? ' aria-pressed="' + (st.sel === id) + '"' : '') + '>'
      + '<span class="dc-stand">' + trophySVG(t.art, LEVELS[lv]) + '</span><span class="dc-plate"><strong>' + esc(t.name) + '</strong><span>' + (lv ? '<span class="dc-sr">' + LEVELS[lv] + ', </span>' : '') + esc(subLine(t, n)) + '</span></span></button>';
  };
  const got = trophyList().filter(t => levelOf(t, c[t.id] || 0)).length;
  let note = closest(c);
  if (!myUid()) note = 'Sign in to keep the trophies you win';
  else if (!got && !note) note = 'Play a game with Awards on to win one';
  return '<div class="dc-screen">'
    + (st.arrange
      ? head('Arrange', 'arrange-done', 'Back to the Display Case', ICON.back)
      : head('Display Case', 'close', 'Back', ICON.back, '<button type="button" class="dc-icon" data-act="arrange" aria-label="Arrange the shelves">' + ICON.arrange + '</button>'))
    + '<div class="dc-scroll"><div class="dc-cabinet' + (st.arrange ? ' arranging' : '') + '"><div class="dc-inner">'
    + [0, 3, 6].map(i => '<div class="dc-shelf"><span class="dc-lamp"></span><div class="dc-row">' + ids.slice(i, i + 3).map(spot).join('') + '</div></div>').join('')
    + (st.arrange ? '' : cupShelves())
    + '</div></div>'
    + (st.arrange ? '<p class="dc-hint" role="status">' + (st.sel ? 'Now tap where ' + esc(byId(st.sel).name) + ' should go.' : 'Drag a trophy to a new spot, or tap two to swap them.') + '</p>'
      : '<div class="dc-sum"><strong>' + got + ' of ' + trophyList().length + ' trophies</strong><span>' + esc(note) + '</span></div>')
    + '</div><footer class="dc-foot">'
    + (st.arrange ? '<button type="button" class="dc-main" data-act="arrange-done">Done</button>'
      : '<button type="button" class="dc-main" data-act="all">All trophies</button><button type="button" class="dc-icon dc-share" data-act="share" aria-label="Share my display case">' + ICON.share + '</button>')
    + '</footer></div>';
}

function cupShelves() {
  const all = cups();
  let h = '';
  for (let i = 0; i < all.length; i += 3) {
    h += '<div class="dc-shelf"><span class="dc-lamp"></span><div class="dc-row dc-cups">' + all.slice(i, i + 3).map(c => '<button type="button" class="dc-spot' + (c.won ? '' : ' locked') + '" data-act="cup" data-id="' + esc(c.id) + '"><span class="dc-stand">' + trophySVG('shield', cupMetal(c)) + '</span><span class="dc-plate"><strong>' + esc(c.name) + '</strong><span>' + esc(cupLine(c)) + '</span></span></button>').join('') + '</div></div>';
  }
  return h;
}

const shortStat = s => String(s || '').replace(/ total turn time$/, '').replace(/ (received|sent)$/, '');
const dayOf = ts => {
  const d = new Date(ts), o = { month: 'short', day: 'numeric' };
  if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
  return d.toLocaleDateString(undefined, o);
};
function othersIn(p) {
  const ps = p.players || {};
  return Object.keys(ps).filter(id => id !== p.me && !(ps[id] && ps[id].uid && ps[id].uid === myUid())).map(id => (ps[id] && ps[id].name) || 'Player');
}
function historyRows(t) {
  const row = (game, when, p, right) => {
    const who = p ? othersIn(p) : [];
    const name = (game && game.name) || '';
    return '<div class="dc-win">' + (name ? playCover(game) : '<span class="dc-nogame">' + trophySVG(t.art, 'bronze') + '</span>')
      + '<span class="dc-win-text"><strong>' + esc(name || t.label) + '</strong><span>' + esc((when ? dayOf(when) : '') + (who.length ? ' · with ' + who.join(', ') : '')) + '</span></span>' + (right ? '<b>' + esc(right) + '</b>' : '') + '</div>';
  };
  if (!t.milestone) {
    return winsOf(t, myAwards()).slice(0, 25).map(a => { const p = playOf(a); return row((p && p.game) || (a.game ? { name: a.game } : null), a.date, p, shortStat(a.stat)); }).join('');
  }
  if (t.id === 'shelf') return '';
  return allPlays().filter(p => p && p.game && (t.id === 'played' || p.outcome === 'coop-won' || (p.me && (p.winners || []).includes(p.me))))
    .sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0)).slice(0, 25).map(p => row(p.game, p.endedAt, p, '')).join('');
}
function infoView() {
  const t = byId(st.id), n = st.counts[t.id] || 0, lv = levelOf(t, n), rows = historyRows(t);
  const extra = { 'most-time': 'Total turn time', 'least-time': 'Total turn time' }[t.id] || '';
  return '<div class="dc-screen dc-info">' + head('', 'info-back', 'Back', ICON.back)
    + '<div class="dc-scroll"><div class="dc-hero"><span class="dc-stand">' + trophySVG(t.art, LEVELS[lv]) + '</span><h2>' + esc(t.name) + '</h2><p>' + esc(t.how) + '</p></div>'
    + '<section class="dc-card"><div class="dc-levels">' + t.steps.map((s, i) => '<span class="' + (lv > i ? '' : 'todo') + '">' + trophySVG(t.art, LEVELS[i + 1]) + '<span>' + plural(s, ...unitOf(t)) + '</span></span>').join('') + '</div><p class="dc-next">' + esc(nextLine(t, n)) + '</p></section>'
    + (rows ? '<section class="dc-card"><div class="dc-card-head"><h3>' + (t.id === 'played' ? 'Latest games' : 'Latest wins') + '</h3><span>' + extra + '</span></div>' + rows + '</section>' : '')
    + '</div><footer class="dc-foot"><button type="button" class="dc-main" data-act="move">Move to another spot</button></footer></div>';
}
function allView() {
  const item = t => {
    const n = st.counts[t.id] || 0, lv = levelOf(t, n), next = t.steps[Math.min(lv, 3)];
    const line = t.milestone ? t.said(n) + (lv < 4 ? ' · ' + LEVELS[lv + 1] + ' at ' + next : ' · crystal') : t.how;
    return '<button type="button" class="dc-item" data-act="open" data-id="' + t.id + '"><span class="dc-stand">' + trophySVG(t.art, LEVELS[lv]) + '</span><span class="dc-item-text"><strong>' + esc(t.name) + '</strong><span>' + esc(line) + '</span>'
      + (t.milestone && lv < 4 ? '<span class="dc-bar"><span style="width:' + Math.max(3, Math.min(100, Math.round(n / next * 100))) + '%"></span></span>' : '') + '</span>' + (t.milestone ? '' : '<b>' + (n ? n + '×' : '') + '</b>') + ICON.chevron + '</button>';
  };
  return '<div class="dc-screen">' + head('All trophies', 'all-back', 'Back to the Display Case', ICON.back)
    + '<div class="dc-scroll"><h2 class="dc-h2">Won at the table</h2><p class="dc-under">Turn on Awards when you host. Time trophies also need Timers, nudge trophies need Nudge.</p><div class="dc-card dc-list">' + trophyList().filter(t => !t.milestone).map(item).join('') + '</div>'
    + '<h2 class="dc-h2">Milestones</h2><div class="dc-card dc-list">' + trophyList().filter(t => t.milestone).map(item).join('') + '</div>'
    + '<h2 class="dc-h2">Rivalry cups</h2>' + (cups().length
      ? '<div class="dc-card dc-list">' + cups().map(c => '<button type="button" class="dc-item" data-act="cup" data-id="' + esc(c.id) + '">' + trophySVG('shield', cupMetal(c)) + '<span class="dc-item-text"><strong>' + esc(c.name) + '</strong><span>' + esc((c.won ? cupLine(c) + ' · ' : '') + 'this season ' + c.have + ' of ' + c.goal) + '</span></span>' + ICON.chevron + '</button>').join('') + '</div>'
      : '<p class="dc-under">Start a rivalry in Friends and play to 5 or 10 wins. The winner gets a cup here.</p>')
    + '</div></div>';
}
function momentView() {
  const m = st.moments[0], t = byId(m.id), n = t.steps[m.level - 1];
  let line;
  if (t.milestone) line = t.said(n) + '.';
  else {
    const a = winsOf(t, myAwards())[0], p = a && playOf(a), game = (p && p.game && p.game.name) || (a && a.game) || '';
    line = (a && a.stat ? a.stat.replace(/!$/, '') + (game ? ' in ' + game : '') + '. ' : '') + (n === 1 ? 'That’s your first win.' : 'That’s ' + n + ' wins.');
  }
  return '<div class="dc-screen dc-moment"><header class="dc-head"><button type="button" class="dc-icon" data-act="moment-skip" aria-label="Close">' + ICON.x + '</button></header>'
    + '<div class="dc-moment-mid"><span class="dc-moment-top">' + (m.level === 1 ? 'You won a new trophy' : 'Your trophy turned ' + LEVELS[m.level]) + '</span><span class="dc-drop">' + trophySVG(t.art, LEVELS[m.level]) + '</span><h2>' + esc(t.name) + '</h2><p>' + esc(line) + '</p></div>'
    + '<footer class="dc-foot"><button type="button" class="dc-main" data-act="moment-next">Put it in my display case</button></footer></div>';
}
// ── The trophy you tap travels: its place ↔ its page (v618, cover-flight.js) ──
const move = mover(root);
let drawn = '', tops = {}; // the screen that is drawn, and how far the case and the list were scrolled
const screenKey = () => (st.moments.length ? 'moment' : st.view === 'info' ? 'info:' + st.id : st.view);
const placeOf = (key, id) => (key === 'info:' + id ? '.dc-hero .dc-stand' : (key === 'all' ? '.dc-item[data-act="open"]' : '.dc-spot[data-act="spot"]') + '[data-id="' + id + '"] .dc-stand');
function render(keep) {
  if (!st.open) return;
  const el = root(), key = screenKey(), was = drawn, sc = el.querySelector('.dc-scroll'), top = sc ? sc.scrollTop : 0;
  const into = key.startsWith('info:'), out = was.startsWith('info:'), same = key === was;
  if (was === 'case' || was === 'all') tops[was] = top;
  // Leaving a trophy, or the list, puts you back where you were
  const y = keep && same ? top : out || (key === 'case' && was === 'all') ? tops[key] || 0 : 0;
  drawn = key;
  if (!same) {
    const id = (into ? key : was).slice(5), on = el.firstElementChild;
    if (into !== out && was && was !== 'moment' && key !== 'moment' && on
      && move.go([{ key: 'trophy', from: on.querySelector(placeOf(was, id)), to: placeOf(key, id) }], into ? 'trip-in' : 'trip-back', () => draw(y))) return;
    move.stop();
  }
  draw(y);
  if (same) move.again();
}
function draw(y) {
  const el = root();
  el.innerHTML = (st.moments.length ? momentView : { case: caseView, info: infoView, all: allView }[st.view])();
  if (!st.moments.length) page(el, st.view, { case: 0, all: 1, info: 2 }[st.view]);
  const sc = el.querySelector('.dc-scroll');
  if (sc && y) sc.scrollTop = y;
}
function focusOn(sel) { const b = root().querySelector(sel); if (b) b.focus({ preventScroll: true }); }

// ── Open and close ───────────────────────────────────
export async function openDisplayCase() {
  const uid = myUid();
  lastFocus = document.activeElement;
  drawn = ''; tops = {};
  Object.assign(st, { open: true, view: 'case', from: 'case', id: null, arrange: false, sel: null });
  st.moments = takePending();
  st.counts = countsNow();
  hideCard();
  root().classList.add('show');
  render();
  focusOn('.dc-icon');
  try { await Promise.all([loadPlays(), ensureCollection()]); } catch {}
  if (!st.open || uid !== myUid()) return;
  const fresh = countsNow();
  // Only redraw when something changed, so a tap or drag isn't interrupted
  if (JSON.stringify(fresh) !== JSON.stringify(st.counts)) { st.counts = fresh; if (!drag) render(true); }
}
export function closeDisplayCase() {
  endDrag();
  move.stop();
  drawn = '';
  st.open = false;
  st.moments = [];
  root().classList.remove('show');
  root().innerHTML = '';
  try { if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true }); } catch {}
}
function back() {
  if (st.moments.length) st.moments = [];
  else if (st.arrange) { if (st.sel) st.sel = null; else st.arrange = false; }
  else if (st.view === 'info') st.view = st.from;
  else if (st.view === 'all') st.view = 'case';
  else { closeDisplayCase(); return; }
  render();
  focusOn('.dc-icon');
}
document.addEventListener('keydown', e => { if (st.open && e.key === 'Escape') { e.preventDefault(); back(); } });

function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = b.getAttribute('data-id');
  switch (b.getAttribute('data-act')) {
    case 'close': case 'info-back': case 'all-back': case 'moment-skip': back(); return;
    case 'arrange': st.arrange = true; st.sel = null; render(true); return;
    case 'arrange-done': st.arrange = false; st.sel = null; render(true); return;
    case 'all': st.view = 'all'; render(); focusOn('.dc-icon'); return;
    case 'open': st.from = 'all'; st.id = id; st.view = 'info'; render(); focusOn('.dc-icon'); return;
    case 'move': st.view = 'case'; st.arrange = true; st.sel = st.id; render(); return;
    case 'cup': if (window.openRivalry) window.openRivalry(id); return;
    case 'share': shareCase(b); return;
    case 'moment-next': st.moments.shift(); haptic(15); render(); focusOn('.dc-main'); return;
    case 'spot':
      if (dragged) { dragged = false; return; }
      if (!st.arrange) { st.from = 'case'; st.id = id; st.view = 'info'; render(); focusOn('.dc-icon'); return; }
      if (!st.sel) st.sel = id;
      else { swap(st.sel, id); st.sel = null; }
      render(true);
      focusOn('.dc-spot[data-id="' + id + '"]');
  }
}

// ── Drag a trophy onto another spot (Arrange) ────────
let drag = null, dragged = false;
function onDown(e) {
  dragged = false;
  const s = st.arrange && e.target.closest('.dc-spot');
  if (!s || drag || (e.button != null && e.button > 0)) return;
  move.stop(); // it was still on its way to this shelf
  drag = { id: s.getAttribute('data-id'), el: s, art: s.querySelector('.dc-stand'), x: e.clientX, y: e.clientY, pid: e.pointerId, on: false, over: null };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', endDrag);
}
function onMove(e) {
  if (!drag || e.pointerId !== drag.pid) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.on) {
    if (Math.hypot(dx, dy) < 8) return;
    drag.on = true;
    drag.el.classList.add('dragging');
    haptic(8);
  }
  drag.art.style.transform = 'translate(' + dx + 'px,' + (dy - 14) + 'px) scale(1.1)';
  const at = document.elementFromPoint(e.clientX, e.clientY);
  const over = at && at.closest('#trophy-case .dc-spot');
  if (over !== drag.over) {
    if (drag.over) drag.over.classList.remove('over');
    drag.over = over && over !== drag.el ? over : null;
    if (drag.over) drag.over.classList.add('over');
  }
}
function onUp(e) {
  if (!drag || e.pointerId !== drag.pid) return;
  const d = drag;
  endDrag();
  if (!d.on) return; // a tap: the click does it
  dragged = true;
  setTimeout(() => { dragged = false; }, 60);
  if (d.over) swap(d.id, d.over.getAttribute('data-id'));
  st.sel = null;
  render(true);
}
function endDrag() {
  if (!drag) return;
  drag.art.style.transform = '';
  drag.el.classList.remove('dragging');
  if (drag.over) drag.over.classList.remove('over');
  drag = null;
  window.removeEventListener('pointermove', onMove);
  window.removeEventListener('pointerup', onUp);
  window.removeEventListener('pointercancel', endDrag);
}

// ── Share the case as a picture ──────────────────────
async function casePicture() {
  const won = cups().filter(c => c.won).slice(0, 3), rows = won.length ? 4 : 3;
  const W = 1080, H = 1500 + (rows - 3) * 383, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const fill = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect(x, y, w, h); };
  const round = (x, y, w, h, r, f) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fillStyle = f; g.fill(); };
  const lin = (x0, y0, x1, y1, ...c) => { const l = g.createLinearGradient(x0, y0, x1, y1); c.forEach((k, i) => l.addColorStop(i / (c.length - 1), k)); return l; };
  const text = (s, x, y, size, weight, color, max) => { g.font = weight + ' ' + size + 'px Inter, system-ui, sans-serif'; g.fillStyle = color; g.textAlign = 'center'; g.fillText(s, x, y, max); };
  fill(0, 0, W, H, lin(0, 0, 0, H, '#1d1630', '#0a0a0f'));
  const who = (document.getElementById('profile-name') || {}).textContent || '';
  text(who && who !== 'Guest' ? who + '’s Display Case' : 'My Display Case', W / 2, 118, 62, 900, '#f0eeff', W - 100);
  const X = 50, Y = 170, CW = W - 100, CH = 60 + rows * (1150 / 3), SH = 1150 / 3;
  round(X, Y, CW, CH, 56, lin(X, Y, X + CW, Y + CH, '#5b3b34', '#37221f', '#4d302a'));
  round(X + 30, Y + 30, CW - 60, CH - 60, 30, lin(0, Y, 0, Y + CH, '#251a2e', '#17111f'));
  const ids = order();
  const items = ids.slice(0, 9).map(id => { const t = byId(id), n = st.counts[id] || 0, lv = levelOf(t, n); return { art: t.art, metal: LEVELS[lv], name: t.name, line: subLine(t, n), lv }; })
    .concat(won.map(c => ({ art: 'shield', metal: cupMetal(c), name: c.name, line: cupLine(c), lv: 1 })));
  for (let i = 0; i < items.length; i++) {
    const r = Math.floor(i / 3), c = i % 3, t = items[i], lv = t.lv;
    const sy = Y + 30 + r * SH, sx = X + 30, sw = CW - 60, cx = sx + sw * (c + 0.5) / 3;
    if (!c) {
      const glow = g.createRadialGradient(W / 2, sy, 10, W / 2, sy, sw * 0.46);
      glow.addColorStop(0, 'rgba(255,219,150,0.42)'); glow.addColorStop(1, 'rgba(255,219,150,0)');
      g.save(); g.beginPath(); g.rect(sx, sy, sw, SH); g.clip(); fill(sx, sy, sw, SH, glow); g.restore();
      fill(sx + sw * 0.24, sy, sw * 0.52, 8, '#ffe9bd');
      fill(sx, sy + SH - 92, sw, 92 - (r === rows - 1 ? 12 : 0), 'rgba(0,0,0,0.3)');
      fill(sx, sy + SH - 104, sw, 12, lin(0, sy + SH - 104, 0, sy + SH - 92, 'rgba(214,240,255,0.85)', 'rgba(150,190,220,0.3)'));
    }
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(trophySVG(t.art, t.metal).replace('width="100" height="120"', 'width="500" height="600"'));
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; });
    g.drawImage(img, cx - 105, sy + SH - 104 - 248, 210, 252);
    text(t.name, cx, sy + SH - 54, 30, 800, lv ? '#fff4dc' : '#b3aec4', sw / 3 - 14);
    text(t.line, cx, sy + SH - 20, 25, 600, lv ? '#d5c3a4' : '#a09bb2', sw / 3 - 14);
  }
  text('SideKick', W / 2, H - 48, 40, 900, '#a58be8');
  return new Promise((ok, no) => cv.toBlob(b => (b ? ok(b) : no(new Error('no picture'))), 'image/png'));
}
async function shareCase(btn) {
  if (st.busy) return;
  st.busy = true; btn.disabled = true;
  try {
    const blob = await casePicture();
    const file = new File([blob], 'SideKick Display Case.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { if (!e || e.name !== 'AbortError') throw e; }
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = file.name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      if (window.showToast) window.showToast('Picture saved');
    }
  } catch {
    if (window.showAlert) window.showAlert('The picture could not be made. Please try again.');
  }
  st.busy = false; btn.disabled = false;
}

// ── A trophy reached a new level ─────────────────────
// Kept per account until seen: first as a card after the game, then in the case.
const pendingKey = () => 'sk_case_new_' + myUid();
function takePending() {
  if (!myUid()) return [];
  const list = readJSON(pendingKey(), []);
  try { localStorage.removeItem(pendingKey()); } catch {}
  return (Array.isArray(list) ? list : []).filter(m => m && byId(m.id) && m.level >= 1 && m.level <= 4);
}
function check(id, before, after) {
  const t = byId(id);
  if (!t || !myUid()) return 0;
  const lv = levelOf(t, after);
  if (lv <= levelOf(t, before)) return 0;
  const list = readJSON(pendingKey(), []).filter(m => m.id !== id);
  list.push({ id, level: lv });
  writeJSON(pendingKey(), list);
  waitForCard();
  return lv;
}

const shown = id => { const el = document.getElementById(id); return !!(el && el.classList.contains('show')); };
let cardTimer = 0, hideTimer = 0, cardUid = '';
// Not during the ceremony, a turn, or while adding games
export function gameIsQuiet() {
  if (document.getElementById('dc-card')) return false; // one card at a time
  if (['rivalries-screen', 'awards-reveal', 'awards-standby', 'vp-standby', 'vp-rankings', 'library', 'trophy-case', 'app-dialog-overlay'].some(shown)) return false;
  return shown('awards-gameover') || !document.body.classList.contains('in-game');
}
function waitForCard() {
  if (cardTimer) return;
  cardUid = myUid();
  cardTimer = setInterval(() => {
    if (cardUid !== myUid() || !readJSON(pendingKey(), []).length) { clearInterval(cardTimer); cardTimer = 0; return; }
    if (!gameIsQuiet()) return;
    clearInterval(cardTimer); cardTimer = 0;
    showCard();
  }, 900);
}
function showCard() {
  const list = readJSON(pendingKey(), []).filter(m => byId(m.id));
  if (!list.length) return;
  hideCard();
  const m = list[0], t = byId(m.id), c = document.createElement('button');
  c.type = 'button'; c.id = 'dc-card';
  c.innerHTML = trophySVG(t.art, LEVELS[m.level]) + '<span><strong>' + (list.length > 1 ? list.length + ' new trophies' : esc(t.name) + (m.level === 1 ? ' is yours' : ' turned ' + LEVELS[m.level])) + '</strong><span>Tap to see ' + (list.length > 1 ? 'them' : 'it') + '</span></span>' + ICON.chevron;
  c.addEventListener('click', () => openDisplayCase());
  document.body.appendChild(c);
  hideTimer = setTimeout(hideCard, 12000);
}
function hideCard() { clearTimeout(hideTimer); const c = document.getElementById('dc-card'); if (c) c.remove(); }

// timers-ceremony.js: the winner's phone shows the award. isNew = it was just saved.
// other: a created player's award, shown on the host's phone. A free account's trophy only
// counts once the game is kept, so until then it has no level or win count to show.
window.trophyForReveal = function(award, isNew, other) {
  const t = byId(award && award.key);
  if (!t || !USE_DISPLAY_CASE) return null;
  const n = myUid() && !other ? winsOf(t, myAwards()).length : 1;
  const up = isNew ? check(t.id, n - 1, n) : 0;
  return {
    svg: trophySVG(t.art, LEVELS[Math.max(1, levelOf(t, n))]),
    line: !myUid() || other || !n ? t.name : t.name + (up === 1 ? ' · new trophy' : up ? ' · now ' + LEVELS[up] : ' · ' + plural(n, 'win', 'wins')),
  };
};
window.addEventListener('sk-plays-changed', e => {
  if (!(e.detail && e.detail.added)) return;
  const p = e.detail.added, s = myPlayStats();
  check('played', s.played - 1, s.played);
  if (p.outcome === 'coop-won' || (p.me && (p.winners || []).includes(p.me))) check('wins', s.wins - 1, s.wins);
});
window.addEventListener('sk-collection-added', e => check('shelf', e.detail.count - 1, e.detail.count));

// The trophy on the Profile card opens the case instead of the old list
const oldList = window.openMyAwards;
let classic = !USE_DISPLAY_CASE;
try { classic = classic || localStorage.getItem('sk_awards_classic') === '1'; } catch {}
if (!classic) window.openMyAwards = openDisplayCase;
else if (!oldList) console.warn('[SK] old awards list not found');
