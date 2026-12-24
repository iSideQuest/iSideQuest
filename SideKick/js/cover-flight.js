// cover-flight.js — what you tap travels to the next screen: a game's cover (v617), a duel's icon and name, a trophy (v618).
// Mockup: Design canvas "SideKick – Screen movement ideas". What you tap doesn't disappear, it becomes
// part of the next screen. Used by library.js (shelf ↔ game page), host-presets.js (game page ↔ Host Room), duel.js and display-case.js (through `mover`), start-game.js (lobby → turn screen).
//   const from = take(el)   before the screen changes: a picture of the cover and where it is
//   fly(from, el)           once the next screen is drawn: moves it onto `el`, which stays hidden until it lands
// Two copies move together: the new cover, with the old one on top fading out early (their names differ in size, so not for long). Only transform and opacity
// change, so it stays smooth on slow phones. The copies are in .sk-fly on <body>; taps go through to the screen.
// A cover taken while it is still moving starts from where it is. With "reduce motion" on, nothing moves.
export const MOVE = 500; // ms. Also --move in css/library.css, css/duel.css and css/display-case.css, and --e in css/presets.css
const EASE = 'cubic-bezier(0.3, 0.9, 0.3, 1)';
export const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || !Element.prototype.animate;

// The copy is outside its screen, so everything its place there gave it is written onto it
const KEEP = ['display', 'position', 'top', 'right', 'bottom', 'left', 'width', 'height', 'margin', 'padding', 'border', 'borderRadius', 'boxSizing', 'background', 'color',
  'font', 'letterSpacing', 'textAlign', 'textShadow', 'textWrap', 'whiteSpace', 'flex', 'flexDirection', 'alignItems', 'justifyContent', 'gap', 'overflow', 'objectFit', 'opacity', 'boxShadow'];
let copies = 0;
// skip: selector of what is left out of the copy, because it moves by itself (the face on a seat card)
function copy(el, skip) {
  const node = el.cloneNode(true), a = [el, ...el.querySelectorAll('*')], b = [node, ...node.querySelectorAll('*')];
  a.forEach((x, i) => { if (!(x instanceof HTMLElement)) return; const cs = getComputedStyle(x); KEEP.forEach(k => { b[i].style[k] = cs[k]; }); b[i].style.animation = 'none'; b[i].style.transition = 'none'; b[i].removeAttribute('id'); });
  // A trophy's metal is a gradient found by id. The copy needs its own: the screen it came from goes away
  const n = '-fly' + (++copies);
  node.querySelectorAll('defs [id]').forEach(d => {
    const id = d.id;
    d.id = id + n;
    node.querySelectorAll('[fill="url(#' + id + ')"], [stroke="url(#' + id + ')"]').forEach(x => ['fill', 'stroke'].forEach(k => { if (x.getAttribute(k) === 'url(#' + id + ')') x.setAttribute(k, 'url(#' + d.id + ')'); }));
  });
  // Colors that its screen names for everything on it (turn-tracker.css); drawings inside the copy still ask for them
  const own = getComputedStyle(el);
  ['--gold', '--pill', '--ink2'].forEach(k => { const v = own.getPropertyValue(k); if (v) node.style.setProperty(k, v); });
  if (skip) node.querySelectorAll(skip).forEach(x => { x.style.visibility = 'hidden'; });
  Object.assign(node.style, { position: 'absolute', left: '0', top: '0', right: 'auto', bottom: 'auto', margin: '0', width: el.offsetWidth + 'px', height: el.offsetHeight + 'px', visibility: 'visible', opacity: '1', transformOrigin: '0 0' });
  return node;
}
const box = r => ({ x: r.left, y: r.top, w: r.width, h: r.height });
let now = null; // what is moving: { parts: [{ key, top }], end }

export const beforeTake = []; // pages.js: a page that is still coming in must be in its place first
// key: which one it is, when more than one thing moves (a duel's icon and its name)
export function take(el, key, skip) {
  if (!el || calm() || !el.offsetWidth) return null;
  beforeTake.forEach(f => f());
  const moving = now && now.parts.find(p => p.key === key);
  return { key, at: box((moving ? moving.top : el).getBoundingClientRect()), w: el.offsetWidth, h: el.offsetHeight, node: copy(el, skip) };
}
export const flying = () => !!now;
export function land() { if (now) now.end(); }

// Where they will be once the screen they are on has finished coming in
function resting(els) {
  const held = [], seen = new Set();
  els.forEach(el => {
    for (let p = el.parentElement; p && p !== document.body && !seen.has(p); p = p.parentElement) { seen.add(p); p.getAnimations().forEach(a => { if (a.animationName) held.push([a, a.currentTime]); }); }
  });
  held.forEach(([a]) => { a.currentTime = a.effect.getComputedTiming().endTime; });
  const r = els.map(el => box(el.getBoundingClientRect()));
  held.forEach(([a, t]) => { a.currentTime = t; });
  return r;
}
// hide: how to hide the real cover meanwhile, returning how to show it again (for a screen that redraws itself)
export const fly = (from, el, hide) => flyAll([{ from, el, hide }]);
export function flyAll(list) {
  land();
  const can = calm() ? [] : list.filter(m => m.from && m.el && m.el.offsetWidth), places = resting(can.map(m => m.el));
  const go = can.map((m, i) => ({ ...m, to: places[i] }))
    .filter(({ to }) => !(to.y > innerHeight || to.y + to.h < 0 || to.x > innerWidth || to.x + to.w < 0));
  if (!go.length) return false;
  const layer = document.createElement('div');
  layer.className = 'sk-fly'; layer.setAttribute('aria-hidden', 'true');
  // Above the screen it lands on
  let z = 0;
  for (let p = go[0].el; p && p !== document.body; p = p.parentElement) z = Math.max(z, parseInt(getComputedStyle(p).zIndex, 10) || 0);
  if (z >= 9550) layer.style.zIndex = z + 1;
  document.body.appendChild(layer);
  const put = (b, w, h) => 'translate(' + b.x + 'px, ' + b.y + 'px) scale(' + b.w / w + ', ' + b.h / h + ')';
  const path = (m, w, h) => [{ transform: put(m.from.at, w, h) }, { transform: put(m.to, w, h) }];
  // Everything is measured before anything changes, so the page is laid out once, not once for each
  go.forEach(m => { m.top = copy(m.el, m.skip); m.w = m.el.offsetWidth; m.h = m.el.offsetHeight; });
  go.forEach(m => {
    const { el, from } = m, next = m.top, old = from.node;
    layer.append(next, old);
    m.show = m.hide ? m.hide() : (el.style.visibility = 'hidden', () => { el.style.visibility = ''; });
    m.key = from.key;
    const run = (n, w, h) => n.animate(path(m, w, h), { duration: MOVE, easing: EASE, fill: 'both' });
    m.main = run(next, m.w, m.h); m.other = run(old, from.w, from.h);
    old.animate([{ opacity: 1 }, { opacity: 1, offset: 0.06 }, { opacity: 0, offset: 0.2 }, { opacity: 0 }], { duration: MOVE, fill: 'both' });
  });
  // A screen can still settle in its first frames (fit-screen.js makes it fit the phone): aim again
  let looks = 4;
  const aim = () => {
    if (now !== me) return;
    const on = go.filter(m => m.el.isConnected), places = resting(on.map(m => m.el));
    on.forEach((m, i) => {
      const t = places[i];
      if (Math.abs(t.x - m.to.x) + Math.abs(t.y - m.to.y) + Math.abs(t.w - m.to.w) > 1) { m.to = t; m.main.effect.setKeyframes(path(m, m.w, m.h)); m.other.effect.setKeyframes(path(m, m.from.w, m.from.h)); }
    });
    if (--looks) requestAnimationFrame(aim);
  };
  const me = { parts: go, end() { if (now !== me) return; now = null; clearTimeout(late); go.forEach(m => m.show()); layer.remove(); } };
  const late = setTimeout(() => me.end(), MOVE + 400); // the app was put away meanwhile
  go[0].main.onfinish = () => me.end();
  now = me;
  requestAnimationFrame(aim);
  return true;
}

// The screen being left, taken out so that it can fade over the new one. Call what it returns once that one is drawn
export function lift(el) {
  const old = el.firstElementChild;
  if (!old) return null;
  const at = [old, ...old.querySelectorAll('*')].filter(x => x.scrollLeft || x.scrollTop).map(x => [x, x.scrollLeft, x.scrollTop]);
  old.remove();
  [old, ...old.querySelectorAll('[id]')].forEach(x => { if (!x.closest('defs')) x.removeAttribute('id'); }); // a trophy's metal keeps its id
  return () => {
    const veil = document.createElement('div');
    veil.className = 'lib-leaving'; veil.setAttribute('aria-hidden', 'true'); veil.inert = true;
    veil.addEventListener('scroll', e => e.stopImmediatePropagation(), true); // putting the pages back must not turn the new shelf's page
    veil.appendChild(old); el.appendChild(veil);
    at.forEach(([x, l, t]) => { x.scrollLeft = l; x.scrollTop = t; });
    setTimeout(() => veil.remove(), MOVE * 0.4);
  };
}

// For a screen that draws itself with innerHTML (duel.js, display-case.js). root: () => its element.
//   go(parts, how, draw)  parts: [{ key, from: the element now, to: selector once drawn }], how: 'trip-in' going in, 'trip-back' coming back. False: nothing moved, draw as usual
//   again()               after drawing the same screen again: carries on instead of starting over
//   stop()                everything where it belongs, at once
export function mover(root) {
  const held = new Set();
  let since = 0, timer = 0;
  const see = (sel, v) => { const x = root() && root().querySelector(sel); if (x) x.style.visibility = v; };
  const hold = sel => () => { held.add(sel); see(sel, 'hidden'); return () => { held.delete(sel); see(sel, ''); }; };
  const clear = () => {
    clearTimeout(timer); since = 0;
    const el = root();
    if (el) { el.classList.remove('trip-in', 'trip-back'); el.style.removeProperty('--past'); }
  };
  return {
    go(parts, how, draw) {
      const el = root(), from = parts.map(p => take(p.from, p.key));
      if (!from[0]) return false;
      parts.forEach(p => { if (p.from) p.from.style.visibility = 'hidden'; });
      const fade = lift(el);
      clear();
      el.classList.add(how); since = Date.now();
      timer = setTimeout(clear, MOVE * 1.8);
      draw();
      flyAll(parts.map((p, i) => ({ from: from[i], el: el.querySelector(p.to), hide: hold(p.to) })));
      if (fade) fade();
      return true;
    },
    again() {
      if (since) root().style.setProperty('--past', Math.min(MOVE * 2, Date.now() - since) + 'ms');
      held.forEach(sel => see(sel, 'hidden'));
    },
    stop() { if (since || held.size) { clear(); land(); } },
  };
}
