// host-presets.js — presets inside Host Room (v570). Host Preset Room left the Home screen; its presets
// now show under the Create Player card on Host Room's first step ("Or host a preset").
// One tap hosts a preset (createRoomFromPresetId in tours.js), skipping steps 2 and 3.
// "See all" opens the same Preset Rooms list as before (openHostPresetGame → openVoicePresetsOverlay).
// Most-hosted presets come first: uses are counted on this phone (sk_preset_uses).
// Styles: css/log-game.css (.hp-*). Signed out, nothing is shown (presets need an account).
// v572: three cards per page; a swipe moves a whole page (scroll snap on every 3rd card), with page dots.
import { currentUser } from './main.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DIR = { cw: 'Left', ccw: 'Right', both: 'Both ways' };
const FEAT = { awards: 'Awards', nudge: 'Nudge', vp: 'VP', rounds: 'Rounds', timers: 'Timers' };
const BOLT = '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M13 3L5 14h6l-1 7 8-11h-6z"/></svg>';
const isImg = a => typeof a === 'string' && /(\.(png|jpe?g|svg|webp|gif)(\?|$))|^data:image|^https?:/i.test(a);
const signedIn = () => !!(currentUser && !currentUser.isAnonymous);

function uses() { try { return JSON.parse(localStorage.getItem('sk_preset_uses') || '{}') || {}; } catch { return {}; } }
function counted(id) { const u = uses(); u[id] = (u[id] || 0) + 1; try { localStorage.setItem('sk_preset_uses', JSON.stringify(u)); } catch {} }

function list() {
  if (!signedIn() || typeof window.getVoicePresets !== 'function' || (window.skIsLegendary && !window.skIsLegendary())) return []; // v578: presets are Legendary
  const u = uses();
  return window.getVoicePresets().slice().sort((a, b) => (u[b.id] || 0) - (u[a.id] || 0) || (b.createdAt || 0) - (a.createdAt || 0));
}

function card(p) {
  const prof = p.profile || {}, av = prof.avatar || '';
  const faceInner = isImg(av) ? '<img src="' + esc(av) + '" alt="">' : esc(av && av !== '👤' ? av : (prof.name || 'P').slice(0, 1).toUpperCase());
  const face = '<span class="hp-face" style="' + (prof.color ? 'background:' + esc(prof.color) : '') + '">' + faceInner + '</span>';
  const art = p.boardGame && p.boardGame.name && window.skGameCover ? window.skGameCover(p.boardGame, 54) : '<span class="hp-nogame">' + BOLT + '</span>';
  const feats = p.features ? Object.keys(p.features).filter(k => p.features[k] && FEAT[k]).map(k => FEAT[k]) : [];
  const meta = [p.turn && DIR[p.turn.passDirection], feats.slice(0, 2).join(', ')].filter(Boolean).join(' · ');
  return '<button type="button" class="hp-card" data-hp="' + esc(p.id) + '" aria-label="Host ' + esc(p.name) + '">'
    + '<span class="hp-art">' + art + face + '</span>'
    + '<span class="hp-text"><strong>' + esc(p.name) + '</strong><span>' + esc(p.boardGame && p.boardGame.name ? p.boardGame.name : 'No game') + (meta ? ' · ' + esc(meta) : '') + '</span></span>'
    + '<span class="hp-go">' + BOLT + 'Host</span></button>';
}

function render() {
  const step = document.querySelector('#create-cards-area .create-step[data-step="1"]');
  if (!step) return;
  let box = step.querySelector('.hp-box');
  if (!signedIn() || (window.skIsLegendary && !window.skIsLegendary())) { if (box) box.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    box.className = 'hp-box';
    step.appendChild(box);
    box.addEventListener('click', onClick);
  }
  const ps = list();
  let h = '<div class="hp-rule"><span></span><b>Or host a preset</b><span></span></div>';
  if (!ps.length) {
    h += '<div class="hp-empty">' + '<span class="hp-empty-ic">' + BOLT + '</span><span><strong>No presets yet</strong><span>Play the same way often? Save it as a preset and next time it’s one tap.</span></span></div>'
      + '<button type="button" class="hp-link hp-new" data-hp-act="all">+ New preset</button>';
  } else {
    h += '<div class="hp-top"><span>One tap and you’re hosting</span><button type="button" class="hp-link" data-hp-act="all">See all' + (ps.length > 1 ? ' (' + ps.length + ')' : '') + '</button></div>'
      + '<div class="hp-strip">' + ps.slice(0, MAX).map(card).join('') + (ps.length > 3 ? '<span class="hp-fill" aria-hidden="true"></span>'.repeat((3 - Math.min(ps.length, MAX) % 3) % 3) : '') + '</div>';
    const pages = Math.ceil(Math.min(ps.length, MAX) / 3);
    if (pages > 1) h += '<div class="hp-dots" role="group" aria-label="Preset pages">' + Array.from({ length: pages }, (_, i) => '<button type="button" class="hp-dot" data-hp-page="' + i + '" aria-label="Page ' + (i + 1) + ' of ' + pages + '"' + (i ? '' : ' aria-current="true"') + '></button>').join('') + '</div>';
  }
  if (box.dataset.h !== h) {
    box.innerHTML = h; box.dataset.h = h;
    const strip = box.querySelector('.hp-strip');
    if (strip) strip.addEventListener('scroll', () => { cancelAnimationFrame(strip._raf); strip._raf = requestAnimationFrame(() => markPage(box)); }, { passive: true });
  }
}
const MAX = 12;
// The page a card starts: 0 for cards 1–3, 1 for cards 4–6…
function pageStarts(strip) { return Array.from(strip.children).filter((c, i) => i % 3 === 0).map(c => c.offsetLeft - strip.firstElementChild.offsetLeft); }
function markPage(box) {
  const strip = box.querySelector('.hp-strip'), dots = box.querySelectorAll('.hp-dot');
  if (!strip || !dots.length) return;
  const starts = pageStarts(strip), x = strip.scrollLeft;
  let cur = 0;
  starts.forEach((s, i) => { if (Math.abs(s - x) < Math.abs(starts[cur] - x)) cur = i; });
  if (strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2) cur = starts.length - 1;
  dots.forEach((d, i) => { if (i === cur) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
}

function onClick(e) {
  const c = e.target.closest('[data-hp]');
  if (c) { counted(c.dataset.hp); if (window.createRoomFromPresetId) window.createRoomFromPresetId(c.dataset.hp); return; }
  const dot = e.target.closest('[data-hp-page]');
  if (dot) {
    const box = dot.closest('.hp-box'), strip = box && box.querySelector('.hp-strip');
    if (strip) strip.scrollTo({ left: pageStarts(strip)[+dot.dataset.hpPage] || 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return;
  }
  const a = e.target.closest('[data-hp-act="all"]');
  if (a && window.openHostPresetGame) window.openHostPresetGame();
}

// Draw when Host Room opens, when presets change, and when the account changes
const wrap = () => {
  if (typeof window.showCreateRoom !== 'function' || window.showCreateRoom._hp) return;
  const orig = window.showCreateRoom;
  const w = function() { const r = orig.apply(this, arguments); setTimeout(render, 0); setTimeout(render, 400); return r; };
  w._hp = true;
  window.showCreateRoom = w;
};
window.addEventListener('sk-presets-changed', () => setTimeout(render, 0));
let lastUid = null;
setInterval(() => {
  wrap();
  const uid = signedIn() ? currentUser.uid : null;
  const screen = document.getElementById('screen-create');
  if (uid !== lastUid || (screen && screen.classList.contains('active'))) { lastUid = uid; render(); }
}, 1500);
wrap();
