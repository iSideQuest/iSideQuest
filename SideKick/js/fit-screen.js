// fit-screen.js — one system that makes screens fit the phone they are on (v615)
// FIT: screens that should be seen whole. If one is taller than its space, everything in it
//   (text, pictures, buttons, gaps) is made smaller together: the box is laid out larger
//   (100% / --fit) and then scaled down by the same amount, so it still fills the full width.
//   Not CSS `zoom`: Safari leaves rem sizes alone inside it, so on iPhone only the text shrinks.
//   Order: a little smaller (down to EASY) → class `fit-tight` (spare lines step aside, see
//   css/fit-screen.css) → smaller still, down to `min`. Below that text can't be read, so it
//   scrolls and `fit-more` keeps its main button in view.
// LISTS: things of any length. They scroll at full size; `sk-more` fades the edge while there is more below.
// `--fit` is the current size (1 = full); divide a max-width by it to keep that width.
const EASY = 0.92;
const FIT = [
  ['#create-cards-area', 0.7], ['#join-cards-area', 0.7], ['#scaler-profile', 0.7], ['#scaler-lobby', 0.35], ['#scaler-waiting-lobby', 0.35], // these two can't scroll
  ['#tools-overlay .skc-card', 0.8], ['#rng-overlay .rng-modal', 0.8], ['#mg-nudge-settings-overlay .manage-card', 0.8],
];
const LISTS = '.ps-scroll, .cs-body, .ep-body, #settings-body, .rp-scroll, .dc-scroll, #room-avatar-grid, #themes-overlay .set-body';

const over = el => el.scrollHeight > el.clientHeight + 1;
const size = (el, z) => { el.classList.toggle('fit-z', z !== 1); el.style.setProperty('--fit', z); };
// How tall what's inside is, so it is seen when it gets shorter too
const inner = el => { let h = 0; for (const c of el.children) h = Math.max(h, c.offsetTop + c.offsetHeight); return h; };
const mark = el => [el.clientWidth, el.clientHeight, el.scrollHeight, inner(el), el.className, el.style.getPropertyValue('--fit'), innerHeight].join();
const seen = new WeakMap();

// The biggest size between min and max that fits, or 0
function biggest(el, min, max) {
  size(el, max); if (!over(el)) return max;
  size(el, min); if (over(el)) return 0;
  let lo = min, hi = max;
  while (hi - lo > 0.01) { const m = (lo + hi) / 2; size(el, m); if (over(el)) hi = m; else lo = m; }
  lo = Math.floor(lo * 100) / 100;
  size(el, lo); return lo;
}
function fit(el, min) {
  if (!el.clientHeight || el.hasAttribute('data-moving') || el.closest('.page-ghost') || seen.get(el) === mark(el)) return; // data-moving: step-move.js, page-ghost: a picture of a page (pages.js)
  const at = el.scrollTop;
  el.classList.remove('fit-tight', 'fit-more', 'fit-free');
  if (!biggest(el, EASY, 1)) {
    el.classList.add('fit-tight');
    if (!biggest(el, min, 1)) { size(el, min); el.classList.add('fit-more'); }
  }
  if (!el.classList.contains('fit-more')) el.classList.add('fit-free'); // nothing to scroll: css/fit-screen.css doesn't cut off the cards' glow
  el.scrollTop = at;
  seen.set(el, mark(el));
}
// For step-move.js: right now, not in the next frame
export function refit(el) {
  const f = FIT.find(([s]) => el.matches(s));
  if (f && !document.body.classList.contains('kb-open')) fit(el, f[1]);
}
const more = el => el.classList.toggle('sk-more', el.scrollHeight - el.clientHeight - el.scrollTop > 6);

let raf = 0;
function run() {
  raf = 0;
  // While someone types, keyboard-space.js makes the room
  const typing = document.body.classList.contains('kb-open');
  for (const [sel, min] of FIT) document.querySelectorAll(sel).forEach(el => {
    if (!typing) return fit(el, min);
    if (seen.delete(el)) { size(el, 1); el.classList.remove('fit-tight', 'fit-more', 'fit-free'); }
  });
  document.querySelectorAll(LISTS).forEach(more);
}
const soon = () => { if (!raf) raf = requestAnimationFrame(run); };
new MutationObserver(soon).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
document.addEventListener('scroll', e => { if (e.target.matches && e.target.matches(LISTS)) more(e.target); }, { capture: true, passive: true });
['load', 'error', 'transitionend', 'animationend'].forEach(k => document.addEventListener(k, soon, true)); // a picture came in, a card finished opening
['resize', 'orientationchange', 'pageshow'].forEach(k => window.addEventListener(k, soon));
if (window.visualViewport) visualViewport.addEventListener('resize', soon);
if (document.fonts) { document.fonts.ready.then(soon); document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', soon); }
soon();
