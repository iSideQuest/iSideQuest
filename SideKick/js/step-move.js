// step-move.js — Join Room: from "you" (step 1) to the room code (step 2) and back, in one movement (v625).
//
// main.js switches the steps in one go, and on phones the header gets smaller at the same moment (keyboard-space.css
// holds the room for the number pad), so everything used to jump. Now each part is measured before and after, and
// travels from where it was to where it is:
//   the title            moves and changes size
//   the player's card    folds into its one line with ✓ and Edit (or unfolds)
//   the next card        rises from under it, or sinks away
//   the line and the bar under the title fade
// Only looks: the screen itself has switched already, so a tap or the number pad works right away.
// Plain switch for "reduce motion", in the guided tour, and when the code came in by QR.
import { calm } from './cover-flight.js';

const TIME = 520, EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'; // pages.js moves like this too
const $ = s => document.querySelector(s);
const step = n => $('#join-cards-area > .join-step[data-step="' + n + '"]');
const shown = el => !!el && el.getClientRects().length > 0;
const rect = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, z: el.offsetWidth ? r.width / el.offsetWidth : 1 }; };
const boxOf = s => (s ? [...s.children].find(shown) : null); // the card, or its one line

let now = null; // { anims, extra }
function settle() {
  const n = now;
  if (!n) return;
  now = null;
  clearTimeout(n.late);
  n.anims.forEach(a => a.cancel());
  n.extra.forEach(x => x.remove());
  const area = $('#join-cards-area');
  area.removeAttribute('data-moving'); // first: fit-screen.js looks again when the style changes
  area.style.overflow = '';
}
function run(el, frames, o) { const a = el.animate(frames, { duration: TIME, easing: EASE, fill: 'both', ...o }); now.anims.push(a); return a; }

// A copy that can stay where the original was
function copy(el) {
  const r = rect(el), cs = getComputedStyle(el), c = el.cloneNode(true);
  const wrap = document.createElement('div');
  if (el.parentElement.matches('.join-step')) { wrap.className = el.parentElement.className; wrap.dataset.step = el.parentElement.dataset.step; }
  wrap.classList.add('step-ghost');
  wrap.inert = true; wrap.setAttribute('aria-hidden', 'true');
  wrap.style.cssText = 'left:' + r.x + 'px;top:' + r.y + 'px;width:' + el.offsetWidth + 'px;height:' + el.offsetHeight + 'px;transform-origin:0 0;transform:scale(' + r.z + ')';
  // The new step has other paddings (keyboard-space.css); the copy keeps the ones it had
  ['padding', 'gap'].forEach(k => c.style.setProperty(k, cs[k], 'important'));
  const from = el.querySelectorAll('input'), to = c.querySelectorAll('input');
  to.forEach((x, i) => { x.value = from[i].value; });
  wrap.append(c);
  return { r, wrap };
}
function look() {
  const s1 = step(1), s2 = step(2), get = el => (shown(el) ? { el, ...copy(el) } : null);
  const t = $('#screen-join .sv2-title');
  return { one: get(boxOf(s1)), two: get(boxOf(s2)), title: shown(t) ? rect(t) : null, tag: get($('#screen-join .sv2-tag')), bar: get($('#screen-join .sv2-bar')), folded: !!s1 && s1.classList.contains('collapsed') };
}

function play(a) {
  const screen = $('#screen-join'), s1 = step(1), s2 = step(2);
  if (!screen || !screen.classList.contains('active') || !s1 || s1.classList.contains('collapsed') === a.folded) return;
  settle();
  now = { anims: [], extra: [] };
  // While things travel outside their places the page isn't cut off, and fit-screen.js doesn't measure it
  const area = $('#join-cards-area');
  area.dataset.moving = '';
  if (area.scrollHeight <= area.clientHeight + 1) area.style.setProperty('overflow', 'visible', 'important');
  const me = now, end = () => { if (now === me) settle(); };
  now.late = setTimeout(end, TIME + 300);
  const add = g => { screen.appendChild(g.wrap); now.extra.push(g.wrap); return g.wrap; };

  // main.js zooms a card in on its own (a transition it sets on the card): not on top of this
  [s1, s2].forEach(s => { const c = s && s.querySelector(':scope > .card'); if (c) { c.style.transition = 'none'; c.style.transform = ''; c.classList.remove('step-enter'); c.getAnimations().forEach(x => x.cancel()); } });

  const title = $('#screen-join .sv2-title');
  if (a.title && shown(title)) {
    const b = rect(title), z = a.title.h / b.h;
    run(title, [{ transform: 'translate(' + (a.title.x + a.title.w / 2 - b.x - b.w / 2) / b.z + 'px,' + (a.title.y + a.title.h / 2 - b.y - b.h / 2) / b.z + 'px) scale(' + z + ')' }, { transform: 'none' }]).onfinish = end;
  }
  [['tag', '.sv2-tag'], ['bar', '.sv2-bar']].forEach(([k, s]) => {
    const el = $('#screen-join ' + s);
    if (shown(el)) { // stays (a computer), or comes back
      const b = rect(el), g = a[k];
      run(el, g ? [{ transform: 'translateY(' + (g.r.y - b.y) / b.z + 'px)' }, { transform: 'none' }] : [{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }]);
    } else if (a[k]) run(add(a[k]), [{ opacity: 1 }, { opacity: 0 }], { duration: TIME * 0.3 });
  });

  // The player's card: the old one changes to the size of the new one while what is in it changes over
  const one = boxOf(s1), old = a.one;
  let from = null, to = null;
  if (old && one) {
    from = old.r; to = rect(one);
    const g = add(old), inner = g.firstElementChild, folding = !a.folded, z = to.z;
    inner.style.setProperty('height', '100%', 'important'); inner.style.setProperty('min-height', '0', 'important');
    inner.style.setProperty('box-sizing', 'border-box', 'important'); inner.style.setProperty('overflow', 'hidden', 'important');
    const radius = getComputedStyle(one).borderRadius;
    run(g, [{ left: from.x + 'px', top: from.y + 'px', width: from.w / from.z + 'px', height: from.h / from.z + 'px', transform: 'scale(' + from.z + ')' },
      { left: to.x + 'px', top: to.y + 'px', width: to.w / z + 'px', height: to.h / z + 'px', transform: 'scale(' + z + ')' }]);
    run(inner, [{ borderRadius: getComputedStyle(inner).borderRadius }, { borderRadius: radius }]);
    [...inner.children].forEach(x => run(x, [{ opacity: 1 }, { opacity: 0 }], { duration: TIME * (folding ? 0.32 : 0.2), easing: 'linear' }));
    run(g, [{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { easing: 'linear' });
    // the new one travels along underneath. Unfolding, it is only seen as far as the old one has grown
    const start = 'translate(' + (from.x + from.w / 2 - to.x - to.w / 2) / z + 'px,' + (from.y - to.y) / z + 'px)';
    run(one, [{ transform: start }, { transform: 'none' }]);
    run(one, folding ? [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.8 }, { opacity: 1 }] : [{ opacity: 0 }, { opacity: 0, offset: 0.12 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }], { easing: 'linear' });
    if (!folding) run(one, [{ clipPath: 'inset(0 0 ' + Math.max(0, (to.h - from.h) / z) + 'px 0 round ' + radius + ')' }, { clipPath: 'inset(0 0 0px 0 round ' + radius + ')' }]);
  } else if (old) { // small phones: no room for the line, so the card goes up and out, and the other one takes its place
    run(add(old), [{ transform: 'scale(' + old.r.z + ')', opacity: 1 }, { transform: 'translateY(-28px) scale(' + old.r.z + ')', opacity: 0 }], { duration: TIME * 0.45 });
  } else if (one) {
    run(one, [{ transform: 'translateY(-28px)', opacity: 0 }, { transform: 'translateY(-24px)', opacity: 0, offset: 0.15 }, { transform: 'none', opacity: 1 }]);
  }

  // The room code card stays right under it all the way
  const two = boxOf(s2), under = r => r.y + r.h;
  if (two && !a.two) {
    const b = rect(two), d = from ? under(from) - under(to) : 40;
    run(two, [{ transform: 'translateY(' + d / b.z + 'px)' }, { transform: 'none' }]);
    run(two, [{ opacity: 0 }, { opacity: 0, offset: 0.12 }, { opacity: 1, offset: 0.62 }, { opacity: 1 }], { easing: 'linear' });
  } else if (!two && a.two) {
    const d = from ? under(to) - under(from) : 40;
    const g = add(a.two);
    run(g, [{ transform: 'scale(' + a.two.r.z + ')' }, { transform: 'translateY(' + d + 'px) scale(' + a.two.r.z + ')' }]);
    run(g, [{ opacity: 1 }, { opacity: 0 }], { duration: TIME * 0.4, easing: 'linear' });
  }
}

const inTour = () => { const c = document.getElementById('tutorial-coach'); return !!c && c.style.display !== 'none'; };
function wrap(name) {
  const go = window[name];
  if (typeof go !== 'function') return;
  window[name] = function (...args) {
    let a = null;
    try { if (!calm() && !inTour() && document.body.classList.contains('sk-setup-v2') && $('#screen-join.active')) { settle(); a = look(); } } catch {}
    const r = go.apply(this, args);
    // After fit-screen.js has made the new step fit (it waits for a frame too, and is asked first)
    if (a) queueMicrotask(() => requestAnimationFrame(() => { try { play(a); } catch (e) { settle(); console.error('[SK] join step', e); } }));
    return r;
  };
}
['joinNextStep', 'expandJoinStep'].forEach(wrap);
