// step-move.js — Join Room and Host Room: from one step to the next (and back, with Edit) in one movement (v625, v627, v628).
//
// main.js switches the steps in one go. In Join Room the header gets smaller at the same moment (keyboard-space.css
// holds the room for the number pad), in Host Room the choices at the top go (host-presets.js), so everything used
// to jump. Now each part is measured before and after, and travels from where it was to where it is:
//   the title        moves and changes size; other words fade over
//   a step's card    folds into its one line with ✓ and Edit, or unfolds
//   the next card    rises from under the step before it, or sinks away
//   the line and the bar under the title, and Host Room's choices: along, or they fade
// Only looks: the screen itself has switched already, so a tap or the number pad works right away.
// Plain switch for "reduce motion", in the guided tour, and when a step is set by something else than these buttons.
import { calm } from './cover-flight.js';
import { refit } from './fit-screen.js';

const TIME = 520, EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'; // pages.js moves like this too
const PLACES = {
  join: { screen: 'screen-join', area: 'join-cards-area', step: 'join-step', calls: ['joinNextStep', 'expandJoinStep'] },
  host: { screen: 'screen-create', area: 'create-cards-area', step: 'create-step', calls: ['createNextStep', 'expandCreateStep'] },
};
const byId = id => document.getElementById(id);
const shown = el => !!el && el.getClientRects().length > 0;
const rect = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, z: el.offsetWidth ? r.width / el.offsetWidth : 1 }; };
const stepsOf = p => [...byId(p.area).children].filter(s => s.classList.contains(p.step));
const boxOf = s => [...s.children].find(shown) || null; // the card, or its one line
const under = r => r.y + r.h;

let now = null; // { p, anims, extra }
function settle() {
  const n = now;
  if (!n) return;
  now = null;
  clearTimeout(n.late);
  n.anims.forEach(a => a.cancel());
  n.extra.forEach(x => x.remove());
  document.querySelectorAll('.step-lit').forEach(x => x.classList.remove('step-lit'));
  byId(n.p.screen).classList.remove('hs-leaving');
  const area = byId(n.p.area);
  area.removeAttribute('data-moving'); // first: fit-screen.js looks again when the style changes
  area.style.overflow = '';
}
function run(el, frames, o) { const a = el.animate(frames, { duration: TIME, easing: EASE, fill: 'both', ...o }); now.anims.push(a); return a; }
const fadeIn = (el, from, to) => run(el, [{ opacity: 0 }, { opacity: 0, offset: from }, { opacity: 1, offset: to }, { opacity: 1 }], { easing: 'linear' });

// A copy that can stay where the original was
function copy(el, p) {
  const r = rect(el), cs = getComputedStyle(el), c = el.cloneNode(true), up = el.parentElement;
  const wrap = document.createElement('div');
  if (up.classList.contains(p.step)) { wrap.className = up.className; wrap.dataset.step = up.dataset.step; }
  wrap.classList.add('step-ghost');
  wrap.inert = true; wrap.setAttribute('aria-hidden', 'true');
  wrap.style.cssText = 'left:' + r.x + 'px;top:' + r.y + 'px;width:' + r.w / r.z + 'px;height:' + r.h / r.z + 'px;transform-origin:0 0;transform:scale(' + r.z + ')';
  // The new step can have other sizes (keyboard-space.css, fit-screen.css); the copy keeps the ones it had
  ['padding', 'gap', 'font-size', 'text-align'].forEach(k => c.style.setProperty(k, cs.getPropertyValue(k), 'important'));
  const from = el.querySelectorAll('input'), to = c.querySelectorAll('input');
  to.forEach((x, i) => { x.value = from[i].value; });
  wrap.append(c);
  return { r, wrap };
}
const HEAD = ['.sv2-title', '.sv2-tag', '.sv2-bar'];
function look(p) {
  const get = el => (shown(el) ? { el, text: el.textContent, ...copy(el, p) } : null), scr = byId(p.screen);
  return { steps: stepsOf(p).map(s => get(boxOf(s))), head: HEAD.map(s => get(scr.querySelector(s))), top: shown(byId('host-start')) && p === PLACES.host };
}

function play(p, a) {
  const screen = byId(p.screen), area = byId(p.area), steps = stepsOf(p);
  if (!screen.classList.contains('active') || !shown(area)) return;
  if (steps.every((s, i) => (boxOf(s) || null) === (a.steps[i] ? a.steps[i].el : null))) return; // still the same step: something is missing
  settle();
  now = { p, anims: [], extra: [] };
  const me = now, end = () => { if (now === me) settle(); };
  now.late = setTimeout(end, TIME + 300);
  const add = g => { screen.appendChild(g.wrap); now.extra.push(g.wrap); return g.wrap; };
  // main.js zooms a card in on its own (a transition it sets on the card): not on top of this. Nor the rise that comes with the choices
  steps.forEach(s => { const c = s.querySelector(':scope > .card'); if (c) { c.style.transition = 'none'; c.style.transform = ''; c.classList.remove('step-enter'); c.getAnimations().forEach(x => x.cancel()); } });
  area.parentElement.getAnimations().forEach(x => { if (x.animationName) x.finish(); });
  refit(area); // only now is the new step its real size; later it would be fitted again after the movement, a small jerk
  // While things travel outside their places the page isn't cut off, and fit-screen.js doesn't measure it
  area.dataset.moving = '';
  if (area.scrollHeight <= area.clientHeight + 1) area.style.setProperty('overflow', 'visible', 'important');

  // Host Room's choices (New Room, Preset Games, Preset Groups) belong to step 1
  const top = byId('host-start');
  if (p === PLACES.host && top && a.top !== shown(top)) {
    if (a.top) {
      screen.classList.add('hs-leaving');
      run(top, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-26px)' }], { duration: TIME * 0.5 });
    } else run(top, [{ opacity: 0, transform: 'translateY(-26px)' }, { opacity: 0, transform: 'translateY(-14px)', offset: 0.2 }, { opacity: 1, transform: 'none' }]);
  }

  HEAD.forEach((s, i) => {
    const el = screen.querySelector(s), g = a.head[i], b = shown(el) ? rect(el) : null;
    if (b && g) {
      const d = (g.r.y + g.r.h / 2) - (b.y + b.h / 2), z = i ? 1 : g.r.h / b.h;
      const start = 'translate(' + (g.r.x + g.r.w / 2 - b.x - b.w / 2) / b.z + 'px,' + d / b.z + 'px) scale(' + z + ')';
      run(el, [{ transform: start }, { transform: 'none' }]);
      if (g.text !== el.textContent) { // other words, on the same way
        const old = add(g), at = 'scale(' + g.r.z + ')';
        run(old, [{ transform: at }, { transform: 'translateY(' + -d + 'px) ' + at }]);
        run(old, [{ opacity: 1 }, { opacity: 0 }], { duration: TIME * 0.36, easing: 'linear' });
        fadeIn(el, 0.2, 0.62);
      }
    } else if (b) fadeIn(el, 0.35, 1);
    else if (g) run(add(g), [{ opacity: 1 }, { opacity: 0 }], { duration: TIME * 0.3 });
  });

  // The steps, top to bottom. gap: how far the bottom of the step before this one still has to go
  let gap = null;
  steps.forEach((s, i) => {
    const old = a.steps[i], one = boxOf(s), from = old && old.r, to = one && rect(one);
    if (old && one && old.el === one) { // the same card or line, maybe somewhere else
      // and maybe a little smaller (fit-screen.js)
      if (['x', 'y', 'w', 'h'].some(k => Math.abs(from[k] - to[k]) > 0.3)) run(one, [{ transformOrigin: '0 0', transform: 'translate(' + (from.x - to.x) / to.z + 'px,' + (from.y - to.y) / to.z + 'px) scale(' + from.w / to.w + ',' + from.h / to.h + ')' }, { transformOrigin: '0 0', transform: 'none' }]);
    } else if (old && one) morph(add(old), old, one, to, one.classList.contains('step-collapse-btn'));
    else if (old) {
      const at = 'scale(' + from.z + ')', g = add(old), gone = i === 0 || gap == null; // small phones: no room for the line, so it goes up and out
      run(g, [{ transform: at }, { transform: 'translateY(' + (gone ? -28 : -gap) + 'px) ' + at }]);
      run(g, [{ opacity: 1 }, { opacity: 0 }], { duration: TIME * 0.4, easing: 'linear' });
    } else if (one) {
      const d = i === 0 ? -28 : gap == null ? 40 : gap;
      run(one, [{ transform: 'translateY(' + d / to.z + 'px)' }, { transform: 'none' }]);
      fadeIn(one, 0.12, 0.62);
    }
    if (old && one) gap = under(from) - under(to);
  });
  setTimeout(end, TIME + 20);
}
// A card changes to the size of its line (or back) while what is in it changes over
function morph(g, old, one, to, folding) {
  const from = old.r, inner = g.firstElementChild, z = to.z;
  [['height', '100%'], ['min-height', '0'], ['box-sizing', 'border-box'], ['overflow', 'hidden']].forEach(([k, v]) => inner.style.setProperty(k, v, 'important'));
  const radius = getComputedStyle(one).borderRadius;
  const size = [{ left: from.x + 'px', top: from.y + 'px', width: from.w / from.z + 'px', height: from.h / from.z + 'px', transform: 'scale(' + from.z + ')' },
    { left: to.x + 'px', top: to.y + 'px', width: to.w / z + 'px', height: to.h / z + 'px', transform: 'scale(' + z + ')' }];
  run(g, size);
  // The glow around a card (.card::after) would be cut off with what is in it: it gets a copy of its own
  const card = folding ? inner : one, shine = getComputedStyle(card, '::after');
  if (shine.display !== 'none' && shine.content !== 'none') { // some themes have none
    const glow = document.createElement('div'), lit = card.cloneNode(false);
    glow.className = 'step-ghost step-glow'; glow.inert = true;
    lit.style.cssText = 'background:none!important;border-color:transparent!important;border-image:none!important;box-shadow:none!important'; // whatever the theme says
    glow.append(lit); g.after(glow); now.extra.push(glow);
    card.classList.add('step-lit');
    run(glow, size);
    run(glow, folding ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], { easing: 'linear' });
  }
  run(inner, [{ borderRadius: getComputedStyle(inner).borderRadius }, { borderRadius: radius }]);
  [...inner.children].forEach(x => run(x, [{ opacity: 1 }, { opacity: 0 }], { duration: TIME * (folding ? 0.32 : 0.2), easing: 'linear' }));
  run(g, [{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { easing: 'linear' });
  // the new one travels along underneath. Unfolding, it is only seen as far as the old one has grown
  run(one, [{ transform: 'translate(' + (from.x + from.w / 2 - to.x - to.w / 2) / z + 'px,' + (from.y - to.y) / z + 'px)' }, { transform: 'none' }]);
  if (folding) fadeIn(one, 0.3, 0.8); else {
    fadeIn(one, 0.12, 0.6);
    // Cozy, Retro and Arcane have rings, corners or a shadow that stick out: there only the bottom is cut
    const cut = Math.max(0, (to.h - from.h) / z), out = card.classList.contains('step-lit') ? 0 : 24;
    const clip = low => ({ clipPath: 'inset(' + -out + 'px ' + -out + 'px ' + low + 'px ' + -out + 'px round ' + radius + ')' });
    run(one, [clip(cut), clip(-out)]);
  }
}

const inTour = () => { const c = byId('tutorial-coach'); return !!c && c.style.display !== 'none'; };
function wrap(p, name) {
  const go = window[name];
  if (typeof go !== 'function') return;
  window[name] = function (...args) {
    let a = null;
    try { if (!calm() && !inTour() && document.body.classList.contains('sk-setup-v2') && byId(p.screen).classList.contains('active') && shown(byId(p.area))) { settle(); a = look(p); } } catch {}
    const r = go.apply(this, args);
    // After fit-screen.js has made the new step fit (it waits for a frame too, and is asked first)
    if (a) queueMicrotask(() => requestAnimationFrame(() => { try { play(p, a); } catch (e) { settle(); console.error('[SK] step', e); } }));
    return r;
  };
}
Object.values(PLACES).forEach(p => p.calls.forEach(name => wrap(p, name)));
