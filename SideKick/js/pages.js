// pages.js — going from page to page: Step in (v621).
// Mockup: Design canvas "SideKick – Screen movement ideas", page "Page transitions", C at 0.6 s (Brian's choice).
//
// Going in: the page you leave grows a little and fades, the new one comes up from slightly smaller.
// Going back: the same, the other way round. Only transform and opacity change.
//
// Nothing has to call this. It watches which page is on top (a .screen, or one of the full pages in LAYERS)
// and moves whenever that changes, whoever changed it. A page that closes is usually emptied at once, so its
// content is put in a stand-in (.page-ghost) that fades out.
//   A new full page        → add its id to LAYERS
//   Pages inside a page    → page(el, key, depth) in its render(): a friend's profile inside Friends
//   Same depth             → no movement: tabs, steps
//   A screen that is left is shown as it was when you tapped, see picture()
// Not for: pop-ups with a dimmed page behind them, passing a turn, the ceremonies (QUIET), the guided tour
// (it points at things while they would be moving), "reduce motion". And where something you tapped travels
// (cover-flight.js, start-game.js, duel.js, display-case.js), that is the movement.
import { beforeTake, calm, flying } from './cover-flight.js';

export const STEP = 600; // ms
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const LAYERS = ['library', 'friends-screen', 'rivalries-screen', 'trophy-case', 'rpg-screen', 'lg-screen', 'ms-screen', 'presets-screen',
  'tier-screen', 'review-screen', 'duel-screen', 'edit-profile-overlay', 'account-settings-overlay', 'themes-overlay', 'tools-overlay', 'features-help-overlay', 'account-compare-overlay'];
// Full pages that open in their own way. Going from one of these back to a menu does step back
const QUIET = ['awards-standby', 'awards-reveal', 'awards-gameover', 'vp-standby', 'vp-reveal-winner', 'vp-reveal-spectator', 'vp-rankings', 'vp-overlay', 'buzz-complete', 'pick-screen', 'demo-tour'];
const DEPTH = { home: 0, profile: 1, create: 1, join: 1, 'collection-shelf': 2, 'loot-shelf': 2, lobby: 2, 'waiting-lobby': 2, reconfiguring: 2, active: 3, waiting: 3, buzz: 3 };
const GAME = ['active', 'waiting', 'buzz'];
// Entrances of their own that these pages had: not on top of this one
const OWN = ['lib-in', 'lib-slide', 'fr-in', 'ps-in', 'screenFadeIn'];

const IN = [{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 0, transform: 'scale(0.92)', offset: 0.12 }, { opacity: 1, transform: 'none' }];
const OUT = [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.06)', offset: 0.5 }, { opacity: 0, transform: 'scale(1.1)' }];
const backwards = f => f.slice().reverse().map(k => (k.offset == null ? k : { ...k, offset: 1 - k.offset }));

const isScreen = el => el.classList.contains('screen');
const nameOf = el => el.id.replace(/^screen-/, '');
const isGame = el => isScreen(el) && GAME.includes(nameOf(el));
const isQuiet = el => QUIET.includes(el.id);
const open = el => !!el && el.classList.contains('show') && !el.classList.contains('lib-away-now') && (el.id !== 'tools-overlay' || el.classList.contains('tools-full'));
const zOf = el => parseInt(getComputedStyle(el).zIndex, 10) || 0;

// How far things were scrolled: gone by the time a page is seen to have closed
const scrolled = new WeakMap();
document.addEventListener('scroll', e => { if (e.target !== document && e.target.scrollTop !== undefined) scrolled.set(e.target, [e.target.scrollLeft, e.target.scrollTop]); }, { capture: true, passive: true });
const all = n => [n, ...n.querySelectorAll('*')];
function rescroll(from, to) {
  const a = all(from), b = from === to ? a : all(to);
  a.forEach((x, i) => { const s = scrolled.get(x); if (s && b[i]) { b[i].scrollLeft = s[0]; b[i].scrollTop = s[1]; } });
}

export function page(el, key, depth) { el.dataset.depth = depth; el.dataset.page = key; }
const pageOf = el => ({ key: el.dataset.page, depth: Number(el.dataset.depth) || 0 });

let now = null; // what is moving: { anims, start, inner, enter, clean }
export function settle() {
  const n = now;
  if (!n) return;
  now = null;
  clearTimeout(n.late);
  n.clean.forEach(f => f());
  n.anims.forEach(a => a.cancel());
}
beforeTake.push(settle); // something is about to travel: it must be measured where it really is

function run(el, frames) {
  const a = el.animate(frames, { duration: STEP, easing: EASE, fill: 'both' });
  now.anims.push(a);
  return a;
}
function skipOwn(el) { el.getAnimations({ subtree: true }).forEach(a => { if (OWN.includes(a.animationName)) a.finish(); }); }

// A stand-in for a page that is gone. nodes: its content, when that was taken out
function ghost(el, nodes) {
  const g = el.cloneNode(!nodes);
  g.classList.add('page-ghost');
  if (!g.classList.contains('screen')) g.classList.add('show');
  g.inert = true; g.setAttribute('aria-hidden', 'true');
  if (nodes) g.append(...nodes);
  document.body.appendChild(g);
  if (nodes) nodes.forEach(n => { if (n.nodeType === 1) rescroll(n, n); }); else rescroll(el, g);
  now.clean.push(() => g.remove());
  return g;
}

// What a screen looked like when you tapped (v626). Leaving one often empties it for the next time (Join Room,
// Room Settings, the lobby) in the same moment, or while the room is being closed. That used to show: now this
// picture of it goes away instead. In a game only a tap outside the screen counts (a pop-up), so passing costs nothing.
const FRESH = 6000; // ms: closing a room waits for the internet
let last = null; // { el, copy, spots, at }
document.addEventListener('click', e => {
  last = null;
  const el = top, t = e.target;
  if (!el || !isScreen(el) || nameOf(el) === 'home' || !el.classList.contains('active') || calm() || !t.closest || !t.closest('button, a, [onclick], [role="button"], [data-act]')) return;
  if (isGame(el) && el.contains(t)) return;
  const copy = el.cloneNode(true), a = all(el), b = all(copy), spots = [];
  a.forEach((x, i) => {
    if (x.scrollTop || x.scrollLeft) spots.push([i, x.scrollLeft, x.scrollTop]);
    if (x.tagName === 'CANVAS' && x.width && x.height) try { b[i].getContext('2d').drawImage(x, 0, 0); } catch {}
  });
  copy.querySelectorAll('.step-ghost').forEach(x => x.remove());
  const mine = last = { el, copy, spots, at: performance.now() };
  setTimeout(() => { if (last === mine) last = null; }, FRESH);
}, true);
function picture(el) {
  const p = last;
  last = null;
  if (!p || p.el !== el) return null;
  p.copy.classList.remove('active');
  p.copy.classList.add('page-ghost', 'page-under');
  p.copy.inert = true; p.copy.setAttribute('aria-hidden', 'true');
  document.body.appendChild(p.copy);
  const scroll = () => { const a = all(p.copy); p.spots.forEach(([i, l, t]) => { if (a[i]) { a[i].scrollLeft = l; a[i].scrollTop = t; } }); };
  scroll();
  // Emptying goes by class (every .create-step in the page), so it can reach the picture too: put it back before it is seen
  const kept = p.copy.cloneNode(true);
  let times = 0;
  const guard = new MutationObserver(() => {
    if (++times > 3) return guard.disconnect();
    p.copy.replaceChildren(...kept.cloneNode(true).childNodes);
    scroll();
    guard.takeRecords();
  });
  guard.observe(p.copy, { subtree: true, childList: true, characterData: true, attributes: true });
  // (the movement itself is an animation: no attribute changes)
  now.clean.push(() => { guard.disconnect(); p.copy.remove(); });
  return p.copy;
}
const removedFrom = (recs, el) => {
  const r = recs.filter(x => x.type === 'childList' && x.target === el && [...x.removedNodes].some(n => n.nodeType === 1 && !n.isConnected)).pop();
  return r ? [...r.removedNodes].filter(n => !n.isConnected && !(n.nodeType === 1 && n.classList.contains('lib-leaving'))) : null;
};
function begin(inner) {
  settle();
  now = { anims: [], clean: [], start: performance.now(), inner, enter: null };
  const me = now, end = () => { if (now === me) settle(); };
  now.late = setTimeout(end, STEP + 400); // the app was put away meanwhile
  return end;
}

const inTour = () => { const c = document.getElementById('tutorial-coach'); return !!c && c.style.display !== 'none'; };
const busy = () => calm() || document.hidden || flying() || !!document.querySelector('.trip-over') || inTour();

function move(from, to, goingIn, recs) {
  const end = begin(null);
  let old = from;
  if (isScreen(from)) {
    if (from.classList.contains('active')) { /* a full page opens over it */ } else if ((old = picture(from))) { /* as it was */ } else { old = from; from.classList.add('page-under'); rescroll(from, from); now.clean.push(() => from.classList.remove('page-under')); }
  } else if (!open(from)) old = ghost(from, removedFrom(recs, from));
  skipOwn(to);
  run(old, goingIn ? OUT : backwards(IN));
  run(to, goingIn ? IN : backwards(OUT)).onfinish = end;
}
// Inside one page (a friend's profile): its background stays, what is on it moves
function moveInside(el, nodes, goingIn) {
  const end = begin(el);
  const g = ghost(el, nodes);
  g.style.background = 'none';
  now.enter = goingIn ? IN : backwards(OUT);
  enterInside(el);
  if (!now.anims.length) { settle(); return; }
  now.anims[0].onfinish = end;
  run(g, goingIn ? OUT : backwards(IN));
}
function enterInside(el) {
  skipOwn(el);
  [...el.children].forEach(c => {
    if (c.offsetWidth === undefined || c.getAnimations().some(a => now.anims.includes(a))) return;
    c.style.transformOrigin = (el.clientWidth / 2 - c.offsetLeft) + 'px ' + (el.clientHeight / 2 - c.offsetTop) + 'px';
    now.clean.push(() => { c.style.transformOrigin = ''; });
    run(c, now.enter).currentTime = Math.min(STEP, performance.now() - now.start);
  });
}

// ── What is on top ──
const seen = new WeakSet(), drawn = new WeakMap();
let top = null, shown = [], screen = null;
const watcher = new MutationObserver(look);
function watch() {
  LAYERS.concat(QUIET).forEach(id => {
    const el = document.getElementById(id); // some are made the first time they open
    if (!el || seen.has(el)) return;
    seen.add(el);
    watcher.observe(el, { attributes: true, attributeFilter: ['class', 'data-page'], childList: true });
  });
}
function look(recs) {
  watch();
  const layers = LAYERS.concat(QUIET).map(id => document.getElementById(id)).filter(open);
  const s = document.querySelector('.screen.active');
  const t = layers.reduce((a, b) => (!a || zOf(b) >= zOf(a) ? b : a), null) || s;
  const was = { top, shown, screen };
  top = t; shown = layers; screen = s;
  if (!t) return;
  const p = pageOf(t), before = drawn.get(t);
  drawn.set(t, p);
  if (t === was.top) {
    if (isScreen(t) || !p.key) return;
    if (before && before.key !== p.key && before.depth !== p.depth) {
      const gone = !busy() && !t.querySelector(':scope > .lib-leaving') && removedFrom(recs, t);
      if (gone) moveInside(t, gone, p.depth > before.depth); else settle();
    } else if (now && now.inner === t && recs.some(r => r.type === 'childList' && r.target === t)) enterInside(t); // drawn again meanwhile: carry on
    return;
  }
  const from = was.top;
  if (!from || busy() || isQuiet(t) || (isGame(t) && (isGame(from) || isQuiet(from)))) { settle(); return; }
  const deeper = was.screen && s && was.screen !== s ? (DEPTH[nameOf(s)] || 0) >= (DEPTH[nameOf(was.screen)] || 0) : false;
  move(from, t, isScreen(t) ? deeper && !isQuiet(from) : !was.shown.includes(t), recs);
}
document.querySelectorAll('.screen').forEach(el => watcher.observe(el, { attributes: true, attributeFilter: ['class'] }));
watcher.observe(document.body, { childList: true });
look([]);
