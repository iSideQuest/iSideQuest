// list-picture.js — a list as a picture to share (v597). Drawn on a canvas from what the phone already has:
// nothing is uploaded. listPicture({ title, by, rows | games, look }) → a PNG Blob, 1080 px wide.
//   rows: [['S', [game…]] …]  a tier list      games: [{ g, n }]  any other list (n = its number, or 0)
//   look(g) → { name, color, pattern, photo, square }
const W = 1080, PAD = 48, INK = '#f4f1ff', SOFT = '#aaa6c8';
const TIER = { S: '#ff7b7b', A: '#ffb36b', B: '#ffdd6e', C: '#9bdc7d', D: '#7dbdff', F: '#c2a3ff' };
const font = (w, s) => w + ' ' + s + 'px Inter, system-ui, sans-serif';
const box = (x, X, Y, w, h, r) => { x.beginPath(); if (x.roundRect) x.roundRect(X, Y, w, h, r); else x.rect(X, Y, w, h); };
const load = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

function cut(x, t, w) { if (x.measureText(t).width <= w) return t; while (t.length > 1 && x.measureText(t + '…').width > w) t = t.slice(0, -1); return t.trim() + '…'; }
function lines(x, text, w, max) {
  const out = []; let cur = '';
  String(text).split(/\s+/).forEach(word => { const t = cur ? cur + ' ' + word : word; if (!cur || x.measureText(t).width <= w) cur = t; else { out.push(cur); cur = word; } });
  if (cur) out.push(cur);
  if (out.length > max) { out.length = max; out[max - 1] += '…'; }
  return out;
}
function pattern(x, kind, X, Y, w, h) {
  const s = w / 110;
  if (kind === 'circles') {
    [[0.78, 0.22, 0.42, 0.16], [0.98, 0.48, 0.55, 0.1]].forEach(([a, b, r, o]) => { x.fillStyle = 'rgba(255,255,255,' + o + ')'; x.beginPath(); x.arc(X + w * a, Y + h * b, w * r, 0, 7); x.fill(); });
  } else if (kind === 'dots') {
    x.fillStyle = 'rgba(255,255,255,0.18)';
    for (let a = 7 * s; a < w; a += 14 * s) for (let b = 7 * s; b < h; b += 14 * s) { x.beginPath(); x.arc(X + a, Y + b, 2.2 * s, 0, 7); x.fill(); }
  } else if (kind === 'grid') {
    x.fillStyle = 'rgba(255,255,255,0.09)';
    for (let a = 0; a < w; a += 18 * s) x.fillRect(X + a, Y, s, h);
    for (let b = 0; b < h; b += 18 * s) x.fillRect(X, Y + b, w, s);
  } else {
    x.strokeStyle = 'rgba(255,255,255,0.09)'; x.lineWidth = 10 * s;
    for (let a = -h; a < w + h; a += 34 * s) { x.beginPath(); x.moveTo(X + a, Y + h); x.lineTo(X + a + h, Y); x.stroke(); }
  }
}
function cover(x, L, X, Y, w, h) {
  x.save(); box(x, X, Y, w, h, w * 0.1); x.clip();
  x.fillStyle = L.img && L.square ? '#000' : L.color; x.fillRect(X, Y, w, h);
  if (L.img) {
    const k = (L.square ? Math.min : Math.max)(w / L.img.width, h / L.img.height), a = L.img.width * k, b = L.img.height * k;
    x.drawImage(L.img, X + (w - a) / 2, Y + (h - b) / 2, a, b);
  } else {
    pattern(x, L.pattern, X, Y, w, h);
    let fs = w * 0.17, ls;
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (;;) { x.font = font(900, fs); const wide = Math.max(...String(L.name).split(/\s+/).map(t => x.measureText(t).width)); ls = lines(x, L.name, w * 0.86, 4); if (wide <= w * 0.86 || fs < 12) break; fs -= 1; }
    ls.forEach((t, i) => x.fillText(cut(x, t, w * 0.9), X + w / 2, Y + h / 2 + (i - (ls.length - 1) / 2) * fs * 1.12));
  }
  x.restore();
}

export async function listPicture({ title, by, rows, games, look }) {
  const all = rows ? rows.flatMap(r => r[1]) : games.map(e => e.g), art = new Map();
  await Promise.all(all.map(async g => { const l = look(g); art.set(g, Object.assign(l, { img: l.photo ? await load(l.photo) : null })); }));
  try { await document.fonts.load(font(900, 40)); } catch {}
  const top = 208, foot = 104, gap = 14;
  const cols = rows ? 5 : games.length <= 4 ? 2 : games.length <= 12 ? 3 : 4, lab = rows ? 116 : 0;
  const cw = Math.floor((W - PAD * 2 - lab - (rows ? gap * 2 : 0) - gap * (cols - 1)) / cols), ch = Math.round(cw * 1.36);
  const shown = rows ? null : games.slice(0, 40), more = rows ? 0 : games.length - shown.length;
  const rowH = n => Math.max(1, Math.ceil(n / cols)) * (ch + gap) + gap;
  const H = top + (rows ? rows.reduce((s, r) => s + (r[1].length ? rowH(r[1].length) : 96) + 12, 0) : Math.ceil(shown.length / cols) * (ch + gap)) + (more > 0 ? 50 : 0) + foot;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const bg = x.createLinearGradient(0, 0, W * 0.4, H); bg.addColorStop(0, '#2a2045'); bg.addColorStop(0.4, '#14111f'); bg.addColorStop(1, '#0c0a13');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = INK;
  let ts = 76; x.font = font(900, ts); while (x.measureText(title).width > W - PAD * 2 && ts > 44) x.font = font(900, ts -= 2);
  x.fillText(cut(x, title, W - PAD * 2), PAD, 112);
  x.font = font(600, 32); x.fillStyle = SOFT; x.fillText(cut(x, by, W - PAD * 2), PAD, 162);
  let y = top;
  if (rows) rows.forEach(([t, list]) => {
    const h = list.length ? rowH(list.length) : 96;
    x.save(); box(x, PAD, y, W - PAD * 2, h, 24); x.clip();
    x.fillStyle = 'rgba(255,255,255,0.06)'; x.fillRect(PAD, y, W, h); x.fillStyle = TIER[t]; x.fillRect(PAD, y, lab, h); x.restore();
    x.fillStyle = '#17131f'; x.font = font(900, 58); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, PAD + lab / 2, y + h / 2 + 3);
    list.forEach((g, i) => cover(x, art.get(g), PAD + lab + gap + (i % cols) * (cw + gap), y + gap + Math.floor(i / cols) * (ch + gap), cw, ch));
    y += h + 12;
  }); else {
    shown.forEach(({ g, n }, i) => {
      const X = PAD + (i % cols) * (cw + gap), Y = y + Math.floor(i / cols) * (ch + gap);
      cover(x, art.get(g), X, Y, cw, ch);
      if (n) {
        x.font = font(900, 34); const w = Math.max(60, x.measureText('#' + n).width + 28);
        x.fillStyle = ['#f2c14e', '#d7dae4', '#dd9a62'][n - 1] || '#f0eeff'; box(x, X + 12, Y + 12, w, 54, 27); x.fill();
        x.fillStyle = '#1a1426'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('#' + n, X + 12 + w / 2, Y + 41);
      }
    });
    y += Math.ceil(shown.length / cols) * (ch + gap);
    if (more > 0) { x.fillStyle = SOFT; x.font = font(700, 30); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('and ' + more + ' more', W / 2, y + 22); }
  }
  x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillStyle = INK; x.font = font(900, 34); x.fillText('SideKick', PAD, H - 52);
  x.textAlign = 'right'; x.fillStyle = SOFT; x.font = font(600, 28); x.fillText('isidequest.com/SideKick', W - PAD, H - 52);
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('no picture'))), 'image/png'));
}
