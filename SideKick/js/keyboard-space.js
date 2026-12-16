// keyboard-space.js — keeps the screen usable while the phone's own keyboard is up.
// Android shrinks the page itself; iPhone lays the keyboard over it and may slide the
// page. Either way we measure what is really visible (visualViewport) and give it to
// CSS as --vis-h (height left) and --vis-top (how far iPhone slid the page).
// body.kb-open is on while the keyboard is up. css/keyboard-space.css then fits the
// Host Room / Join Room step and the game picker sheet into that space.
const vv = window.visualViewport;
const root = document.documentElement;
const TYPES = /^(text|search|email|password|tel|url|number)$/;
// A field that brings up the phone's keyboard (the app's own number pad uses readonly fields)
const isField = el => !!el && !el.readOnly && !el.disabled
  && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && TYPES.test(el.type) && el.inputMode !== 'none'));
const height = () => (vv ? vv.height : window.innerHeight);

let full = height(), width = window.innerWidth, open = false, raf = 0;
function measure() {
  raf = 0;
  const h = height(), field = document.activeElement;
  if (window.innerWidth !== width) { width = window.innerWidth; full = h; } // turned sideways
  if (h > full) full = h;
  const typing = isField(field);
  const up = typing && full - h > 120 && !(vv && vv.scale > 1.05); // pinch zoom is not a keyboard
  if (!typing && h >= full - 120) full = h; // address bar came or went
  if (up) {
    root.style.setProperty('--vis-h', Math.round(h) + 'px');
    root.style.setProperty('--vis-top', Math.round(vv ? vv.offsetTop : 0) + 'px');
  }
  if (up !== open) {
    open = up;
    document.body.classList.toggle('kb-open', up);
    if (up) setTimeout(show, 60);
  }
}
const soon = () => { if (!raf) raf = requestAnimationFrame(measure); };
// The field being typed in stays in view inside its own scrolling area
function show() {
  const f = document.activeElement;
  if (!open || !isField(f)) return;
  const area = f.closest('#create-cards-area, #join-cards-area');
  if (!area) return;
  const a = area.getBoundingClientRect(), r = f.getBoundingClientRect();
  if (r.bottom > a.bottom - 8) area.scrollTop += r.bottom - a.bottom + 8;
  else if (r.top < a.top + 8) area.scrollTop -= a.top + 8 - r.top;
}
if (vv) { vv.addEventListener('resize', soon); vv.addEventListener('scroll', soon); }
window.addEventListener('resize', soon);
document.addEventListener('focusin', soon);
document.addEventListener('focusout', () => setTimeout(soon, 50));

// Host Room / Join Room name: Done on the keyboard, or a tap anywhere else, puts it away
const NAMES = ['host-name', 'join-name'];
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing && e.target && NAMES.includes(e.target.id)) { e.preventDefault(); e.target.blur(); }
});
document.addEventListener('click', e => {
  const f = document.activeElement;
  if (f && NAMES.includes(f.id) && isField(f) && e.target !== f) f.blur();
});
