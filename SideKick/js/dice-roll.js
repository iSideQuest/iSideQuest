// dice-roll.js — dice really thrown over the screen (v641), used by dice.js.
// The whole throw is worked out first: speed, gravity, bounces off the edges and off each other, rolling.
// Then the turning is worked out BACKWARDS from the number that was rolled, so every die rolls out
// naturally and still ends on it. Last, the dice slide to their places (the tray, or the middle of the table).
import { FULL, clack, dieAt, facing, mul, restFor, rotAbout } from './dice-throw.js';

const STEP = 1 / 120, G = 4200, REST = 0.3, GATHER = 0.36; // seconds: lying still, then sliding to their places
const between = (a, b) => a + Math.random() * (b - a);
const TURN = Math.PI * 2;

// dice: [{ s, v }], r: how big they roll, area: { x0, y0, x1, y1 } the edges they bounce off,
// from: { x, y, a, speed } where the hand is, the direction (angle) and px per second. 'edges': from all sides
function plan(dice, r, area, from) {
  const n = dice.length, cx = (area.x0 + area.x1) / 2, cy = (area.y0 + area.y1) / 2, hits = [];
  const D = dice.map((d, i) => {
    const R = r * (d.s === 6 ? 0.86 : 1), edge = from === 'edges';
    const a0 = edge ? between(0, TURN) : from.a, side = (i - (n - 1) / 2);
    const x = edge ? cx - Math.cos(a0) * (cx - area.x0 + 40) : from.x - Math.sin(a0) * side * R * 1.5 - Math.cos(a0) * (i % 2) * R * 1.6;
    const y = edge ? cy - Math.sin(a0) * (cy - area.y0 + 40) : from.y + Math.cos(a0) * side * R * 1.5 - Math.sin(a0) * (i % 2) * R * 1.6;
    const a = a0 + between(-0.22, 0.22), v = (edge ? between(900, 1400) : from.speed * between(0.85, 1.15));
    return { ...d, R, x, y, z: between(50, 90), vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: between(120, 420), spin: between(-7, 7), inside: false, path: [] };
  });
  let t = 0;
  for (let k = 0; k < 2.2 / STEP; k++, t += STEP) {
    let moving = false;
    const slow = 950 + Math.max(0, t - 0.9) * 2600; // the longer it takes, the more the table holds them
    for (const d of D) {
      const ground = d.z <= 0 && d.vz <= 0;
      if (!ground) {
        d.vz -= G * STEP; d.z += d.vz * STEP;
        if (d.z <= 0) {
          d.z = 0;
          const hard = -d.vz;
          if (hard > 130) hits.push({ t, v: Math.min(1, hard / 900) });
          d.vz = hard > 190 ? hard * 0.42 : 0;
          d.vx *= 0.9; d.vy *= 0.9; d.spin = d.spin * 0.6 + between(-3, 3);
        }
      } else {
        const v = Math.hypot(d.vx, d.vy), w = v - slow * STEP;
        d.z = d.vz = 0;
        if (w < 75) { d.vx = d.vy = d.spin = 0; } else { d.vx *= w / v; d.vy *= w / v; d.spin *= 0.985; }
      }
      d.x += d.vx * STEP; d.y += d.vy * STEP;
      if (!d.inside) d.inside = d.x > area.x0 + d.R && d.x < area.x1 - d.R && d.y > area.y0 + d.R && d.y < area.y1 - d.R;
      // The edges. A die still on its way in may pass them, in its own direction only
      const wall = (p, vp, lo, hi) => {
        if (d[p] < lo + d.R && (d[vp] < 0 || (d.inside || Math.abs(d[vp]) < 75))) { d[p] = d.inside ? lo + d.R : Math.max(d[p], lo + d.R); return 1; }
        if (d[p] > hi - d.R && (d[vp] > 0 || (d.inside || Math.abs(d[vp]) < 75))) { d[p] = d.inside ? hi - d.R : Math.min(d[p], hi - d.R); return -1; }
        return 0;
      };
      for (const [p, vp, lo, hi] of [['x', 'vx', area.x0, area.x1], ['y', 'vy', area.y0, area.y1]]) {
        const w = wall(p, vp, lo, hi);
        if (w && d[vp] * w < 0) {
          const hard = Math.abs(d[vp]);
          if (hard > 120) { hits.push({ t, v: Math.min(1, hard / 1400), edge: true }); if (d.z <= 0) d.vz = Math.min(260, hard * 0.22); }
          d[vp] = -d[vp] * 0.58; d.spin += between(-4, 4);
        }
      }
    }
    // Off each other
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = D[i], b = D[j], dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 0.01, gap = a.R + b.R - dist;
      if (gap <= 0 || Math.abs(a.z - b.z) > r * 1.3) continue;
      const ux = dx / dist, uy = dy / dist, rel = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
      a.x -= ux * gap / 2; a.y -= uy * gap / 2; b.x += ux * gap / 2; b.y += uy * gap / 2;
      if (rel > 0) {
        const p = rel * 0.78;
        a.vx -= p * ux; a.vy -= p * uy; b.vx += p * ux; b.vy += p * uy;
        if (rel > 130) hits.push({ t, v: Math.min(1, rel / 1100), edge: true });
      }
    }
    for (const d of D) { d.path.push([d.x, d.y, d.z, d.vx, d.vy, d.spin]); if (d.z > 0 || d.vx || d.vy) moving = true; }
    if (!moving) break;
  }
  // Backwards: lying on its number, turned a little, and from there every bit of rolling undone
  for (const d of D) {
    d.yaw = between(-0.7, 0.7);
    d.rest = restFor(d.s, d.v);
    let M = mul(rotAbout([0, 0, 1], d.yaw), d.rest);
    d.turn = new Array(d.path.length);
    for (let k = d.path.length - 1; k >= 0; k--) {
      d.turn[k] = M;
      const [, , z, vx, vy, spin] = d.path[k], v = Math.hypot(vx, vy);
      if (v > 1) {
        // On the table a die is slow off a flat side and falls fast on to the next one
        const tip = z > 0 || d.s === 4 ? 1 : 0.6 + 1.1 * Math.min(1, facing(d.s, M) / 0.6);
        M = mul(rotAbout([vy / v, vx / v, 0], -v * STEP / (r * 0.82) * tip), M);
      }
      if (spin) M = mul(rotAbout([0, 0, 1], -spin * STEP), M);
    }
  }
  return { D, hits, len: D[0].path.length * STEP };
}

// root: what the dice roll on (they are drawn over it). places(): where each die goes at the end, [{ x, y, px }] or null,
// measured in root and only when needed, as the screen can change meanwhile. Gives { stop } back
export function throwDice({ root, dice, r, area, from, places, quiet, onHit, onStill, onDone }) {
  const box = root.getBoundingClientRect(), dpr = Math.min(dice.length > 12 ? 1.5 : 2, window.devicePixelRatio || 1);
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  cv.className = 'dr-throw'; cv.setAttribute('aria-hidden', 'true');
  cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr);
  root.appendChild(cv);
  const P = plan(dice, r, area, from), still = P.len + REST, total = still + GATHER, t0 = performance.now();
  if (!quiet) clack(P.hits);
  const taps = [];
  if (onHit) P.hits.forEach(h => { if (h.v > 0.25 && (!taps.length || h.t - taps.last > 0.09) && taps.length < 9) { taps.last = h.t; taps.push(setTimeout(() => onHit(h.v), h.t * 1000)); } });
  let to = null, over = false, raf = 0;
  const order = P.D.slice();
  const frame = () => {
    if (over) return;
    const t = (performance.now() - t0) / 1000;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    if (t >= still && !to) { to = places() || []; if (onStill) onStill(); }
    const k = Math.min(P.D[0].path.length - 1, Math.floor(t / STEP)), g = Math.min(1, Math.max(0, (t - still) / GATHER)), e = g < 0.5 ? 2 * g * g : 1 - Math.pow(2 - 2 * g, 2) / 2;
    const now = d => {
      const [x, y, z] = d.path[k], i = P.D.indexOf(d), p = e && to && to[i];
      return p ? { x: x + (p.x - x) * e, y: y + (p.y - y) * e, z: 30 * Math.sin(Math.PI * e), r: r + (p.px * 0.36 * FULL[d.s] - r) * e, M: mul(rotAbout([0, 0, 1], d.yaw * (1 - e)), d.rest) } : { x, y, z, r, M: d.turn[k] };
    };
    const all = order.map(d => ({ d, ...now(d) }));
    // Shadows first, then the dice, the highest last
    for (const a of all) {
      const h = a.z / 100, R = a.d.R / r * a.r;
      ctx.globalAlpha = Math.max(0.12, 0.46 - h * 0.25) * (1 - e * 0.9);
      const x = (a.x + 5 + h * 22) * dpr, y = (a.y + 9 + h * 40) * dpr, s = R * (1.16 + h * 0.35) * dpr;
      const f = ctx.createRadialGradient(x, y, s * 0.45, x, y, s);
      f.addColorStop(0, '#05040b'); f.addColorStop(1, 'rgba(5,4,11,0)');
      ctx.fillStyle = f; ctx.fillRect(x - s, y - s, 2 * s, 2 * s);
    }
    ctx.globalAlpha = 1;
    all.sort((a, b) => a.z - b.z).forEach(a => dieAt(ctx, a.d.s, a.M, a.x * dpr, (a.y - a.z * 0.25) * dpr, a.r * (1 + a.z / 520) * dpr));
    raf = requestAnimationFrame(frame);
  };
  const stop = () => { if (over) return; over = true; cancelAnimationFrame(raf); clearTimeout(end); taps.forEach(clearTimeout); cv.remove(); if (onDone) onDone(); };
  const end = setTimeout(stop, total * 1000); // also when the page draws no frames
  frame();
  return { stop, canvas: cv, ms: total * 1000 };
}
