// keyboard-space.js — keeps what you type in usable while a keyboard is up: the phone's own, or
// the app's number pad (keyboard.js). Android shrinks the page itself; iPhone lays the keyboard
// over it and may slide the page. Either way we measure what is really visible (visualViewport,
// less the pad) and give it to CSS as --vis-h (height left) and --vis-top (how far iPhone slid it).
//   body.kb-open   the phone's keyboard is up (Host Room / Join Room fit themselves to it)
//   .kb-fit        the full-screen layer holding the field, made exactly that visible part
//   .kb-fit-in     its card or sheet: never taller than the layer, scrolls inside
// So any pop-up works without rules of its own (v587). css/keyboard-space.css
const vv = window.visualViewport;
const root = document.documentElement;
const TYPES = /^(text|search|email|password|tel|url|number)$/;
// A field that brings up the phone's keyboard (the number pad's fields are readonly)
const isField = el => !!el && !el.readOnly && !el.disabled
  && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && TYPES.test(el.type) && el.inputMode !== 'none'));
const height = () => (vv ? vv.height : window.innerHeight);
const pad = () => { const b = document.getElementById('overlay-kb'); return b && b.style.display === 'block' ? b.offsetHeight : 0; };

let full = height(), width = window.innerWidth, open = false, raf = 0, fitted = [];
function measure() {
  raf = 0;
  const h = height(), field = document.activeElement;
  if (window.innerWidth !== width) { width = window.innerWidth; full = h; } // turned sideways
  if (h > full) full = h;
  const typing = isField(field), zoomed = !!vv && vv.scale > 1.05; // pinch zoom is not a keyboard
  const up = typing && full - h > 120 && !zoomed;
  if (!typing && h >= full - 120) full = h; // address bar came or went
  const padH = up ? 0 : pad();
  if (up || padH) {
    root.style.setProperty('--vis-h', Math.round(h - padH) + 'px');
    root.style.setProperty('--vis-top', Math.round(vv ? vv.offsetTop : 0) + 'px');
  }
  if (up !== open) { open = up; document.body.classList.toggle('kb-open', up); }
  fit(up || padH ? field : null);
}
function fit(field) {
  const want = [];
  if (field && field.closest) {
    // #vp-overlay makes room for the pad by itself (victory-points.js); .pl-layer has its own rule
    for (let el = field.parentElement, child = field; el && el !== document.body; child = el, el = el.parentElement) {
      if (el.id === 'vp-overlay' || el.classList.contains('pl-layer')) { want.length = 0; break; }
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' && (el.classList.contains('kb-fit') || el.offsetHeight >= window.innerHeight * 0.6)) {
        want.push([el, 'kb-fit']);
        if (child !== field) want.push([child, 'kb-fit-in']);
      } else if (cs.position === 'absolute' && el.contains(field) && el.offsetHeight > 120) want.push([el, 'kb-fit-in']);
    }
  }
  fitted.forEach(([el, c]) => { if (!want.some(w => w[0] === el && w[1] === c)) el.classList.remove(c); });
  want.forEach(([el, c]) => el.classList.add(c));
  const fresh = want.length && (!fitted.length || fitted[0][0] !== want[0][0]);
  fitted = want;
  if (field && (fresh || field !== shown)) { shown = field; setTimeout(show, 60); }
  if (!field) shown = null;
}
let shown = null;
const soon = () => { if (!raf) raf = requestAnimationFrame(measure); };
// The field being typed in stays in view inside whatever scrolls around it, with a little air
function show() {
  const f = document.activeElement;
  if (!f || f !== shown) return;
  for (let area = f.parentElement; area && area !== document.body; area = area.parentElement) {
    if (area.scrollHeight <= area.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(area).overflowY)) continue;
    const a = area.getBoundingClientRect(), r = f.getBoundingClientRect();
    if (r.bottom > a.bottom - 16) area.scrollTop += Math.min(r.bottom - a.bottom + 16, r.top - a.top - 8);
    else if (r.top < a.top + 16) area.scrollTop -= a.top + 16 - r.top;
  }
}
if (vv) { vv.addEventListener('resize', soon); vv.addEventListener('scroll', soon); }
window.addEventListener('resize', soon);
window.addEventListener('sk-pad', soon);
document.addEventListener('focusin', soon);
document.addEventListener('focusout', () => setTimeout(soon, 50));

// Done on the keyboard. A field with an answer of its own (search, sign in…) handles it first
document.addEventListener('keydown', e => {
  const f = e.target;
  if (e.key !== 'Enter' || e.isComposing || e.defaultPrevented || !f || f.tagName !== 'INPUT') return;
  if (f.id === 'app-dialog-input') { e.preventDefault(); f.blur(); document.getElementById('app-dialog-ok')?.click(); return; }
  if (f.id === 'st-name-input') { e.preventDefault(); if (f.value.trim()) window.stAddPlayer?.(); else f.blur(); return; } // next name
  if (isField(f) && !f.closest('form') && f.type !== 'password' && f.type !== 'email') f.blur();
});
// A tap on nothing in particular puts the keyboard away (iPhone doesn't by itself)
const NAMES = ['host-name', 'join-name'];
const BUSY = 'input, textarea, select, button, a, label, [role="button"], [onclick], [data-act], .custom-kb';
let down = null; // where the finger went down: a pad sliding up under it must not count as a tap elsewhere
document.addEventListener('pointerdown', e => { down = e.target; }, true);
document.addEventListener('click', e => {
  const f = document.activeElement, at = down || e.target;
  if (!f || at === f || e.target === f || !/^(INPUT|TEXTAREA)$/.test(f.tagName) || !at.closest) return;
  if ((NAMES.includes(f.id) && isField(f)) || !(at.closest(BUSY) || e.target.closest(BUSY))) f.blur();
});
// Closed its screen with a button while the field still had the focus: put the keyboard away too
document.addEventListener('click', () => setTimeout(() => {
  const f = document.activeElement;
  if (f && /^(INPUT|TEXTAREA)$/.test(f.tagName) && !f.getClientRects().length) f.blur();
  window.dispatchEvent(new CustomEvent('sk-pad-check'));
}, 150));
