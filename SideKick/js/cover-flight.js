// cover-flight.js — a game's cover travels from one screen to the next (v617).
// Mockup: Design canvas "SideKick – Screen movement ideas". What you tap doesn't disappear, it becomes
// part of the next screen. Used by library.js (shelf ↔ game page) and host-presets.js (game page ↔ Host Room).
//   const from = take(el)   before the screen changes: a picture of the cover and where it is
//   fly(from, el)           once the next screen is drawn: moves it onto `el`, which stays hidden until it lands
// Two copies move together: the new cover, with the old one on top fading out early (their names differ in size, so not for long). Only transform and opacity
// change, so it stays smooth on slow phones. The copies are in .sk-fly on <body>; taps go through to the screen.
// A cover taken while it is still moving starts from where it is. With "reduce motion" on, nothing moves.
export const MOVE = 500; // ms. Also --move in css/library.css and --e in css/presets.css
const EASE = 'cubic-bezier(0.3, 0.9, 0.3, 1)';
export const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || !Element.prototype.animate;

// The copy is outside its screen, so everything its place there gave it is written onto it
const KEEP = ['display', 'position', 'top', 'right', 'bottom', 'left', 'width', 'height', 'margin', 'padding', 'border', 'borderRadius', 'boxSizing', 'background', 'color',
  'font', 'letterSpacing', 'textAlign', 'textShadow', 'textWrap', 'whiteSpace', 'flex', 'flexDirection', 'alignItems', 'justifyContent', 'gap', 'overflow', 'objectFit', 'opacity'];
function copy(el) {
  const node = el.cloneNode(true), a = [el, ...el.querySelectorAll('*')], b = [node, ...node.querySelectorAll('*')];
  a.forEach((x, i) => { if (!(x instanceof HTMLElement)) return; const cs = getComputedStyle(x); KEEP.forEach(k => { b[i].style[k] = cs[k]; }); b[i].style.animation = 'none'; b[i].style.transition = 'none'; b[i].removeAttribute('id'); });
  Object.assign(node.style, { position: 'absolute', left: '0', top: '0', right: 'auto', bottom: 'auto', margin: '0', width: el.offsetWidth + 'px', height: el.offsetHeight + 'px', visibility: 'visible', opacity: '1', transformOrigin: '0 0' });
  return node;
}
const box = r => ({ x: r.left, y: r.top, w: r.width, h: r.height });
let now = null; // the cover that is moving

export function take(el) {
  if (!el || calm() || !el.offsetWidth) return null;
  return { at: box((now ? now.top : el).getBoundingClientRect()), w: el.offsetWidth, h: el.offsetHeight, node: copy(el) };
}
export const flying = () => !!now;
export function land() { if (now) now.end(); }

// Where el will be once the screen it is on has finished coming in
function resting(el) {
  const held = [];
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) p.getAnimations().forEach(a => { if (a.animationName) held.push([a, a.currentTime]); });
  held.forEach(([a]) => { a.currentTime = a.effect.getComputedTiming().endTime; });
  const r = box(el.getBoundingClientRect());
  held.forEach(([a, t]) => { a.currentTime = t; });
  return r;
}
// hide: how to hide the real cover meanwhile, returning how to show it again (for a screen that redraws itself)
export function fly(from, el, hide) {
  land();
  if (!from || !el || calm() || !el.offsetWidth) return false;
  let to = resting(el);
  if (to.y > innerHeight || to.y + to.h < 0 || to.x > innerWidth || to.x + to.w < 0) return false;
  const layer = document.createElement('div'), next = copy(el), old = from.node;
  layer.className = 'sk-fly'; layer.setAttribute('aria-hidden', 'true');
  layer.append(next, old);
  document.body.appendChild(layer);
  const show = hide ? hide() : (el.style.visibility = 'hidden', () => { el.style.visibility = ''; });
  const put = (b, w, h) => 'translate(' + b.x + 'px, ' + b.y + 'px) scale(' + b.w / w + ', ' + b.h / h + ')';
  const path = (w, h) => [{ transform: put(from.at, w, h) }, { transform: put(to, w, h) }];
  const go = (n, w, h) => n.animate(path(w, h), { duration: MOVE, easing: EASE, fill: 'both' });
  const w = el.offsetWidth, h = el.offsetHeight, main = go(next, w, h), other = go(old, from.w, from.h);
  // A screen can still settle in its first frames (fit-screen.js makes it fit the phone): aim again
  let looks = 4;
  const aim = () => {
    if (now !== me || !el.isConnected) return;
    const t = resting(el);
    if (Math.abs(t.x - to.x) + Math.abs(t.y - to.y) + Math.abs(t.w - to.w) > 1) { to = t; main.effect.setKeyframes(path(w, h)); other.effect.setKeyframes(path(from.w, from.h)); }
    if (--looks) requestAnimationFrame(aim);
  };
  old.animate([{ opacity: 1 }, { opacity: 1, offset: 0.06 }, { opacity: 0, offset: 0.2 }, { opacity: 0 }], { duration: MOVE, fill: 'both' });
  const me = { top: next, end() { if (now !== me) return; now = null; clearTimeout(late); show(); layer.remove(); } };
  const late = setTimeout(() => me.end(), MOVE + 400); // the app was put away meanwhile
  main.onfinish = () => me.end();
  now = me;
  requestAnimationFrame(aim);
  return true;
}
