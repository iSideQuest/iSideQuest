// dice-throw.js — a 3D die (d4, d6, d8, d10, d12, d20) thrown across the screen.
// Same throw as Bank or Bust (quick-game.js): in from the bottom, tumble, bounce,
// land at 1.15 s, the number pops up underneath, gone at 2.05 s.
// The shapes are drawn on a canvas: each solid is worked out from its corner
// points, so the die always lands showing the number that was rolled.
// Used by Tools → Random Number (tools.js), on the host's phone and, in a room,
// on every player's phone. Styles: css/dice-throw.css.
import { getAudioContext, soundModeEnabled } from './sound.js?v=346';
import { haptic } from './haptics.js';

const REDUCED = (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
const T_LAND = REDUCED ? 120 : 1150;
const T_DONE = REDUCED ? 1100 : 2050;
const INK = '#2a2438', RED = '#d0353b';

// ── Small vector helpers ──
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = a => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
// Matrices are three rows
const apply = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
export const mul = (a, b) => { const c = [0, 1, 2].map(i => [b[0][i], b[1][i], b[2][i]]); return a.map(r => c.map(k => dot(r, k))); };
const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
const RAD = Math.PI / 180;
// A turn round any (unit) line, for js/dice-roll.js
export function rotAbout([x, y, z], a) { const c = Math.cos(a), s = Math.sin(a), k = 1 - c; return [[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]]; }

// ── The solids ──
function corners(sides) {
  const P = (1 + Math.sqrt(5)) / 2, q = 1 / P, s = [-1, 1], v = [];
  if (sides === 4) return [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
  if (sides === 8) return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  if (sides === 10) {
    const h = 0.1056, c = Math.cos(36 * RAD);
    for (let i = 0; i < 10; i++) v.push([Math.cos(i * 36 * RAD), i % 2 ? h : -h, Math.sin(i * 36 * RAD)]);
    const H = h * (1 + c) / (1 - c); // makes the kites flat
    return v.concat([[0, H, 0], [0, -H, 0]]);
  }
  if (sides === 20) { for (const a of s) for (const b of s) v.push([0, a, b * P], [a, b * P, 0], [b * P, 0, a]); return v; }
  for (const a of s) for (const b of s) for (const c of s) v.push([a, b, c]); // cube
  if (sides === 12) for (const a of s) for (const b of s) v.push([0, a * q, b * P], [a * q, b * P, 0], [a * P, 0, b * q]);
  return v;
}
const SIZE = { 4: 1.22, 6: 1.02, 8: 1.12, 10: 1.12, 12: 1.04, 20: 1.1 }; // so they all look about as big
const built = {};
function solid(sides) {
  if (built[sides]) return built[sides];
  const V = corners(sides).map(p => scale(unit(p), SIZE[sides] * (sides === 10 ? Math.hypot(p[0], p[1], p[2]) : 1)));
  const faces = [];
  // Every plane with all corners on one side is a face
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) for (let k = j + 1; k < V.length; k++) {
    let n = cross(sub(V[j], V[i]), sub(V[k], V[i]));
    if (Math.hypot(n[0], n[1], n[2]) < 1e-6) continue;
    n = unit(n); let d = dot(n, V[i]);
    if (d < 0) { n = scale(n, -1); d = -d; }
    if (V.some(p => dot(n, p) > d + 1e-4) || faces.some(f => dot(f.n, n) > 0.9999)) continue;
    const ids = V.map((p, x) => x).filter(x => Math.abs(dot(n, V[x]) - d) < 1e-3);
    const c = scale(ids.reduce((a, x) => add(a, V[x]), [0, 0, 0]), 1 / ids.length);
    // "Up" for the number: towards a corner (the pole on a d10, an edge on a d6)
    const top = sides === 10 ? ids.find(x => x > 9) : ids[0];
    let up = sub(V[top], c);
    if (sides === 6) up = add(V[ids[0]], V[ids.find(x => x !== ids[0] && Math.abs(dot(sub(V[x], c), sub(V[ids[0]], c))) < 1e-6)]).map((x, y) => x / 2 - c[y]);
    up = unit(up);
    const right = cross(up, n);
    const ang = x => { const p = sub(V[x], c); return Math.atan2(dot(p, up), dot(p, right)); };
    ids.sort((a, b) => ang(a) - ang(b));
    faces.push({ n, c, up, right, ids, num: 0 });
  }
  // Opposite faces add up to sides + 1, like real dice
  if (sides !== 4) {
    let k = 0;
    const order = []; for (let i = 1; i <= sides / 2; i++) order.push(i);
    order.sort((a, b) => (a * 7) % 11 - (b * 7) % 11);
    faces.forEach(f => {
      if (f.num) return;
      const o = faces.find(g => dot(g.n, f.n) < -0.999), lo = order[k], flip = k % 2;
      f.num = flip ? sides + 1 - lo : lo; o.num = sides + 1 - f.num; k++;
    });
  }
  return (built[sides] = { V, faces });
}

// The turn that shows `value`: its face straight at you and upright (v631). A d4 is read at
// its top corner, so that corner points up instead. `turned`: a little to the side, for the still dice on buttons.
export function restFor(sides, value, turned) {
  const S = solid(sides);
  if (sides === 4) {
    const up = unit(S.V[value - 1]);
    const f = S.faces.find(x => x.ids.includes(value - 1));
    const front = unit(sub(f.n, scale(up, dot(f.n, up))));
    const flat = [cross(up, front), up, front];
    return turned ? mul(mul(rotX(14 * RAD), rotY(-42 * RAD)), flat) : flat;
  }
  const f = S.faces.find(x => x.num === value);
  if (!turned) return [f.right, f.up, f.n];
  const tilt = { 6: [12, -14], 8: [9, -9], 10: [0, -7], 12: [7, -8], 20: [5, -6] }[sides];
  return mul(mul(rotX(tilt[0] * RAD), rotY(tilt[1] * RAD)), [f.right, f.up, f.n]);
}

// ── Drawing ──
const PIPS = { 1: [[0, 0]], 2: [[-1, 1], [1, -1]], 3: [[-1, 1], [0, 0], [1, -1]], 4: [[-1, 1], [1, 1], [-1, -1], [1, -1]], 5: [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]], 6: [[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]] };
const LIGHT = unit([-0.45, 0.75, 0.8]);
const NUM_SIZE = { 4: 0.46, 8: 0.62, 10: 0.5, 12: 0.5, 20: 0.4 };
function draw(canvas, sides, R, zoom = 1) {
  const W = canvas.width, ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, W);
  dieAt(ctx, sides, R, W / 2, W / 2, W * 0.36 * zoom);
}
// How far (radians) the side facing you is from lying flat
export const facing = (sides, R) => Math.acos(Math.min(1, Math.max(...solid(sides).faces.map(f => dot(R[2], f.n)))));
// One die on any canvas, its middle at cx, cy
export function dieAt(ctx, sides, R, cx, cy, r) {
  const S = solid(sides), far = 7.5;
  const proj = p => { const k = far / (far - p[2]); return [cx + p[0] * r * k, cy - p[1] * r * k]; };
  const V = S.V.map(p => apply(R, p)), P = V.map(proj);
  ctx.lineJoin = 'round';
  const path = ids => { ctx.beginPath(); ids.forEach((x, i) => ctx[i ? 'lineTo' : 'moveTo'](P[x][0], P[x][1])); ctx.closePath(); };
  const seen = S.faces.filter(f => { const n = apply(R, f.n), c = apply(R, f.c); return dot(n, [-c[0], -c[1], far - c[2]]) > 0; });
  // Round the outer corners: a wide soft line behind the faces
  ctx.lineWidth = r * (sides === 6 ? 0.24 : 0.1); ctx.strokeStyle = '#d9d2c1';
  seen.forEach(f => { path(f.ids); ctx.stroke(); });
  seen.forEach(f => {
    const n = apply(R, f.n), lit = Math.max(0, dot(n, LIGHT));
    const L = 70 + 27 * lit;
    path(f.ids);
    ctx.fillStyle = 'hsl(42 ' + Math.round(24 + 18 * lit) + '% ' + L.toFixed(1) + '%)'; ctx.fill();
    ctx.lineWidth = r * (sides === 6 ? 0.16 : 0.035); ctx.strokeStyle = sides === 6 ? ctx.fillStyle : 'hsl(42 45% ' + Math.min(99, L + 6).toFixed(1) + '%)'; ctx.stroke();
  });
  // Numbers and pips lie flat on their face
  const onFace = (at, right, up, size, paint) => {
    const o = proj(apply(R, at)), x = proj(apply(R, add(at, scale(right, size)))), y = proj(apply(R, add(at, scale(up, -size))));
    ctx.setTransform((x[0] - o[0]) / 100, (x[1] - o[1]) / 100, (y[0] - o[0]) / 100, (y[1] - o[1]) / 100, o[0], o[1]);
    paint(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  };
  const label = n => () => {
    ctx.font = '900 100px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = INK;
    ctx.fillText(String(n), 0, 36);
    if (sides > 8 && (n === 6 || n === 9)) ctx.fillRect(-26, 46, 52, 9);
  };
  seen.forEach(f => {
    if (sides === 6) {
      PIPS[f.num].forEach(([a, b]) => onFace(add(f.c, add(scale(f.right, a * 0.31), scale(f.up, b * 0.31))), f.right, f.up, f.num === 1 ? 0.16 : 0.115, () => {
        ctx.beginPath(); ctx.arc(0, 0, 100, 0, 7); ctx.fillStyle = f.num === 1 ? RED : INK; ctx.fill();
      }));
    } else if (sides === 4) {
      f.ids.forEach(x => { const up = unit(sub(S.V[x], f.c)); onFace(add(f.c, scale(sub(S.V[x], f.c), 0.5)), cross(up, f.n), up, NUM_SIZE[4], label(x + 1)); });
    } else onFace(sides === 10 ? add(f.c, scale(f.up, -0.06)) : f.c, f.right, f.up, NUM_SIZE[sides], label(f.num));
  });
}

// A still die for a button: shows its highest number
export function drawDie(canvas, sides, value) { draw(canvas, sides, restFor(sides, value || sides, true)); }

// ── Several dice at once (js/dice.js, v640) ──
// A die that lies still fills its canvas; while it turns it needs room for its corners
export const FULL = { 4: 1.02, 6: 1.72, 8: 1.06, 10: 1.1, 12: 1.16, 20: 1.1 };
function fitCanvas(c) { const px = Math.round((c.clientWidth || 40) * Math.min(3, window.devicePixelRatio || 1)); if (c.width !== px || c.height !== px) c.width = c.height = px; }
export function paintDie(canvas, sides, value) { if (!isDie(sides, value)) return; fitCanvas(canvas); draw(canvas, sides, restFor(sides, value), FULL[sides]); }
// Turns every canvas (data-s = sides, data-v = value) until it lies on its value
export function tumble(list, ms, onLand) {
  const all = list.filter(c => isDie(Number(c.dataset.s), Number(c.dataset.v))).map((c, i) => ({ c, s: Number(c.dataset.s), rest: restFor(Number(c.dataset.s), Number(c.dataset.v)), ax: (i % 2 ? 1 : -1) * (540 + 360 * Math.random()) * RAD, ay: (i % 3 ? -1 : 1) * (720 + 360 * Math.random()) * RAD }));
  const end = () => { all.forEach(d => { fitCanvas(d.c); draw(d.c, d.s, d.rest, FULL[d.s]); }); };
  end();
  if (!REDUCED) {
    const t0 = performance.now();
    const frame = now => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms)), left = Math.pow(1 - t, 2.4);
      if (t >= 1) { end(); return; }
      all.forEach(d => draw(d.c, d.s, mul(mul(rotX(d.ax * left), rotY(d.ay * left)), d.rest), 0.95 + (FULL[d.s] - 0.95) * Math.pow(t, 6)));
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  setTimeout(() => { end(); if (onLand) onLand(); }, REDUCED ? 60 : ms); // also when the page draws no frames
}

// ── The throw ──
let box = null, raf = 0, tLand = 0, tDone = 0, count = 0, finish = null;
function ensure() {
  if (box) return box;
  box = document.createElement('div');
  box.id = 'dice-throw'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<div class="dt-dim"></div><div class="dt-who"></div><div class="dt-stage"><div class="dt-shadow"></div><div class="dt-fly"><canvas class="dt-die"></canvas></div><div class="dt-pop"></div></div>';
  document.body.appendChild(box);
  return box;
}
const restart = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
export const isDie = (sides, value) => [4, 6, 8, 10, 12, 20].includes(sides) && Number.isInteger(value) && value >= 1 && value <= sides;
export function stopThrow() {
  cancelAnimationFrame(raf); clearTimeout(tLand); clearTimeout(tDone);
  if (box) box.classList.remove('show', 'landed');
  const f = finish; finish = null; if (f) f();
}
// opts: who (line at the top), onLand, onDone (also called when a throw is cut short)
export function throwDie(sides, value, opts = {}) {
  if (!isDie(sides, value)) return false;
  stopThrow();
  const el = ensure(), cv = el.querySelector('.dt-die');
  const px = Math.round(cv.clientWidth * Math.min(3, window.devicePixelRatio || 1)) || 480;
  if (cv.width !== px) cv.width = cv.height = px;
  el.querySelector('.dt-who').textContent = opts.who || '';
  el.querySelector('.dt-pop').textContent = value;
  count++;
  el.classList.toggle('from-right', count % 2 === 1);
  el.classList.add('show');
  restart(el.querySelector('.dt-fly'), 'go'); restart(el.querySelector('.dt-shadow'), 'go');
  finish = opts.onDone || null;
  const rest = restFor(sides, value);
  if (REDUCED) draw(cv, sides, rest);
  else {
    const ax = (720 + 360 * Math.floor(Math.random() * 2)) * RAD, ay = (count % 2 ? 1 : -1) * (1080 + 360 * Math.floor(Math.random() * 2)) * RAD;
    const t0 = performance.now();
    const frame = now => {
      const t = Math.min(1, Math.max(0, (now - t0) / 1100)), left = Math.pow(1 - t, 2.6);
      draw(cv, sides, mul(mul(rotX(ax * left), rotY(ay * left)), rest));
      if (t < 1) raf = requestAnimationFrame(frame);
    };
    frame(t0);
  }
  sound();
  tLand = setTimeout(() => { draw(cv, sides, rest); el.classList.add('landed'); try { haptic(25); } catch {} if (opts.onLand) opts.onLand(); }, T_LAND);
  tDone = setTimeout(stopThrow, T_DONE + (opts.hold || 0));
  return true;
}

// Rattle while it tumbles, a soft thud as it lands (off when Sound is muted)
let noise = null;
export const diceSound = land => sound(land);
// A knock for every hit of a throw: on the table dull, against an edge or another die sharp
export function clack(hits) {
  let last = -1;
  sound(0, hits.filter(h => { if (h.v < 0.12 || h.t - last < 0.022) return false; last = h.t; return true; }).slice(0, 40));
}
function sound(land = T_LAND, hits) {
  try {
    if (!soundModeEnabled()) return;
    const ctx = getAudioContext();
    if (!noise) {
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const burst = (at, dur, freq, q, vol) => {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      src.connect(f); f.connect(g); g.connect(ctx.destination);
      src.start(at); src.stop(at + dur + 0.02);
    };
    const t0 = ctx.currentTime;
    if (hits) { hits.forEach(h => { burst(t0 + h.t, h.edge ? 0.04 : 0.07, h.edge ? 2300 + Math.random() * 1500 : 520 + Math.random() * 260, h.edge ? 5 : 1.4, 0.06 + 0.4 * h.v); if (!h.edge) burst(t0 + h.t, 0.03, 2900, 4, 0.02 + 0.12 * h.v); }); return; }
    if (!REDUCED && land > 800) for (let i = 0; i < 6; i++) burst(t0 + 0.1 + i * 0.13 + Math.random() * 0.05, 0.035, 2600 + Math.random() * 1600, 6, 0.22);
    burst(t0 + Math.max(0.03, land / 1000) - 0.02, 0.12, 420, 1.2, 0.5);
  } catch {}
}
