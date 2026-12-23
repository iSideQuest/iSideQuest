// themes-plus.js — extra markup for the Arcane, Retro and Cozy themes (v550).
// Adds, once at startup:
//   • the tiles of the Themes menu after Purple: the other colors, then the Legendary themes
//   • #tp-ambient (stars / sparks / pixel stars / lamp dust) behind the app
//   • #tp-scan (CRT lines, Retro only)
//   • Home extras: portal rings inside Host Room (Arcane), "PRESS START" (Retro),
//     a box-lid wrapper around the logo + tagline with a die and a meeple (Cozy),
//     playing-card corners on Join Room (Cozy)
// Every extra is hidden by css/themes-plus.css unless its theme is active, and
// the box-lid wrapper is display:contents otherwise, so other themes look the same.

// v585: the other colors (every account) and the Legendary themes
const COLORS = ['Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Pink'].map(name => ({ id: name.toLowerCase(), name }));
const THEMES = [
  { id: 'arcane', name: 'Arcane' },
  { id: 'retro', name: 'Retro' },
  { id: 'cozy', name: 'Cozy' }
];
const $ = (id) => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const rnd = (a, b) => a + Math.random() * (b - a);

// v586: a free account sees the Legendary themes, grayed out; tapping one shows what it looks
// like (theme-preview.js). The gray and the lock are in css/tier.css
const LOCK = '<svg class="theme-lock" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9.5" rx="2.5"/><path d="M8 11V7.8a4 4 0 0 1 8 0V11"/></svg>';
window.skPickLegendaryTheme = function(id, e) {
  if (document.body.classList.contains('tier-legendary')) return window.selectTheme(id);
  if (e) e.preventDefault(); // keep the radio on the theme in use
  if (window.openThemePreview) window.openThemePreview(id);
};
function addPickerTiles() {
  const grid = document.querySelector('#themes-overlay .themes-grid');
  if (!grid || grid.querySelector('#theme-opt-arcane')) return;
  const tile = (t, art, own) => {
    const lab = el('label', 'theme-option');
    lab.id = 'theme-opt-' + t.id;
    lab.setAttribute('onclick', own ? "skPickLegendaryTheme('" + t.id + "', event)" : "selectTheme('" + t.id + "')");
    lab.innerHTML = '<input type="radio" name="sk-theme-choice" value="' + t.id + '" style="display:none;"><div class="theme-preview ' + art + '">' + (own ? '<img src="img/themes/' + t.id + '-home.webp" width="585" height="1266" alt="" loading="lazy" draggable="false">' : '') + '</div><div class="theme-option-name">' + t.name + '</div>' + (own ? LOCK : '');
    grid.append(lab);
  };
  COLORS.forEach(t => tile(t, 'ct-' + t.id));
  grid.append(el('div', 'themes-label', 'Legendary'));
  THEMES.forEach(t => tile(t, 'preview-' + t.id, true));
  // mark the saved one as selected if the menu was drawn before us
  try {
    const cur = localStorage.getItem('sk_named_theme');
    if (COLORS.concat(THEMES).some(t => t.id === cur)) {
      grid.querySelectorAll('.theme-option').forEach(o => o.classList.remove('selected'));
      const o = $('theme-opt-' + cur); if (o) { o.classList.add('selected'); const r = o.querySelector('input'); if (r) r.checked = true; }
    }
  } catch {}
}

function addAmbient() {
  if ($('tp-ambient')) return;
  const amb = el('div'); amb.id = 'tp-ambient'; amb.setAttribute('aria-hidden', 'true');
  const parts = [];
  for (let i = 0; i < 26; i++) parts.push('<span class="tp-p star" style="left:' + rnd(2, 98).toFixed(1) + '%;top:' + rnd(1, 75).toFixed(1) + '%;animation-duration:' + rnd(2.5, 6).toFixed(1) + 's;animation-delay:-' + rnd(0, 6).toFixed(1) + 's"></span>');
  const motes = ['#e2c178', '#9a7bff', '#5fe3d2', '#e2c178'];
  for (let i = 0; i < 16; i++) {
    const s = [3, 4, 5, 6][i % 4], c = motes[i % 4];
    parts.push('<span class="tp-p mote" style="left:' + rnd(3, 97).toFixed(1) + '%;bottom:' + rnd(-5, 45).toFixed(1) + '%;width:' + s + 'px;height:' + s + 'px;background:' + c + ';box-shadow:0 0 ' + (s * 3) + 'px ' + s + 'px ' + c + '88;animation-duration:' + rnd(7, 14).toFixed(1) + 's;animation-delay:-' + rnd(0, 14).toFixed(1) + 's"></span>');
  }
  const pix = ['#f4f1ff', '#f4f1ff', '#39e5ff', '#ff4fa3', '#ffd83d'];
  for (let i = 0; i < 30; i++) { const d = rnd(6, 16); parts.push('<span class="tp-p pix" style="left:' + rnd(1, 98).toFixed(1) + '%;background:' + pix[i % 5] + ';opacity:' + rnd(0.35, 0.95).toFixed(2) + ';animation-duration:' + d.toFixed(1) + 's;animation-delay:-' + rnd(0, d).toFixed(1) + 's"></span>'); }
  for (let i = 0; i < 12; i++) { const d = rnd(9, 16); parts.push('<span class="tp-p dust" style="left:' + rnd(10, 90).toFixed(1) + '%;top:' + rnd(8, 60).toFixed(1) + '%;animation-duration:' + d.toFixed(1) + 's;animation-delay:-' + rnd(0, d).toFixed(1) + 's"></span>'); }
  amb.innerHTML = parts.join('');
  document.body.prepend(amb);
  const scan = el('div'); scan.id = 'tp-scan'; scan.setAttribute('aria-hidden', 'true');
  document.body.append(scan);
}

const RUNES = 'ᚺᛟᛊᛏ ᚨ ᚱᛟᛟᛗ ᛫ ᚷᚨᛞᛖᚱ ᚦᛖ ᛈᚨᚱᛏᚤ ᛫ ᚺᛟᛊᛏ ᚨ ᚱᛟᛟᛗ ᛫ ᚷᚨᛞᛖᚱ ᚦᛖ ᛈᚨᚱᛏᚤ ᛫';
function decorateHome() {
  const home = $('screen-home'); if (!home || home.dataset.tp) return;
  home.dataset.tp = '1';
  const host = home.querySelector('.home-btn-host');
  if (host) {
    host.insertAdjacentHTML('afterbegin',
      '<svg class="tp-deco tp-ring a" aria-hidden="true" viewBox="0 0 200 200"><circle cx="100" cy="100" r="96" fill="none" stroke="#e2c178" stroke-width="1.2"/><circle cx="100" cy="100" r="88" fill="none" stroke="#e2c178" stroke-width=".6" stroke-dasharray="2 5"/><defs><path id="tp-ringpath" d="M100,100 m-80,0 a80,80 0 1,1 160,0 a80,80 0 1,1 -160,0"/></defs><text font-family="Noto Sans Runic, serif" font-size="11" fill="#e2c178" letter-spacing="5"><textPath href="#tp-ringpath">' + RUNES + '</textPath></text></svg>' +
      '<svg class="tp-deco tp-ring b" aria-hidden="true" viewBox="0 0 200 200"><g fill="none" stroke="#5fe3d2" stroke-width="1" opacity=".7"><polygon points="100,30 160,134 40,134"/><polygon points="100,170 40,66 160,66"/></g></svg>');
    host.insertAdjacentHTML('beforeend', '<span class="tp-deco tp-sub" aria-hidden="true">step through the portal</span>');
  }
  const join = home.querySelector('.home-btn-join');
  if (join) join.insertAdjacentHTML('beforeend', '<span class="tp-deco tp-card-ix tl" aria-hidden="true">J<br>&#9829;</span><span class="tp-deco tp-card-ix br" aria-hidden="true">J<br>&#9829;</span>');
  const card = home.querySelector('.home-card');
  if (card) card.insertAdjacentHTML('afterend', '<p class="tp-press" aria-hidden="true">PRESS START</p>');
  const logo = home.querySelector('.home-logo'), tag = home.querySelector('.home-tagline');
  if (logo && tag && logo.parentNode === tag.parentNode) {
    const lid = el('div', 'tp-lid');
    logo.before(lid); lid.append(logo, tag);
    lid.insertAdjacentHTML('beforeend',
      '<svg class="tp-deco tp-die" aria-hidden="true" viewBox="0 0 32 32"><rect x="1.5" y="1.5" width="29" height="29" rx="7" fill="#fffaf0" stroke="#d9c7a6"/><g fill="#2e1f14"><circle cx="9" cy="9" r="2.6"/><circle cx="23" cy="9" r="2.6"/><circle cx="16" cy="16" r="2.6"/><circle cx="9" cy="23" r="2.6"/><circle cx="23" cy="23" r="2.6"/></g></svg>' +
      '<svg class="tp-deco tp-meeple" aria-hidden="true" viewBox="0 0 32 32"><path d="M16 3.5c2.9 0 4.6 2 4.6 4.4 0 1.6-.6 2.8-1.6 3.7 4.8.8 9.3 2.3 9.3 4.7 0 1.8-2.5 2.4-5.6 2.4l4.4 8.2c.5 1-.2 2.1-1.3 2.1h-5.4L16 23.4 11.6 29h-5.4c-1.1 0-1.8-1.1-1.3-2.1l4.4-8.2c-3.1 0-5.6-.6-5.6-2.4 0-2.4 4.5-3.9 9.3-4.7-1-.9-1.6-2.1-1.6-3.7 0-2.4 1.7-4.4 4.6-4.4z" fill="#e3a93c" stroke="rgba(0,0,0,0.35)" stroke-width=".8"/></svg>');
  }
}

function init() {
  try { addAmbient(); } catch (e) { console.warn('themes-plus ambient', e); }
  try { addPickerTiles(); } catch (e) { console.warn('themes-plus picker', e); }
  try { decorateHome(); } catch (e) { console.warn('themes-plus home', e); }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
