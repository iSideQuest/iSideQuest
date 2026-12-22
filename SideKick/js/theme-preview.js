// theme-preview.js (v586) — what a SideKick (free) account sees when it taps a Legendary theme:
// a pop-up with swipeable screenshots of that theme, and that it needs a Legendary account.
// Opened by the locked tiles in the Themes menu (themes-plus.js). Styles: css/tier.css (#theme-peek).
// Screenshots: img/themes/<theme>-<shot>.webp, 585 × 1266. Take new ones when a theme changes.
const THEMES = [['arcane', 'Arcane'], ['retro', 'Retro'], ['cozy', 'Cozy']];
const SHOTS = [['home', 'Home'], ['lobby', 'Player Lobby'], ['create', 'Create Player']];
const X = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
let theme = 'arcane';
const box = () => document.getElementById('theme-peek');

function draw() {
  const name = THEMES.find(t => t[0] === theme)[1];
  box().innerHTML = '<div class="sk-has-x tk-card" role="dialog" aria-modal="true" aria-label="' + name + ' theme">'
    + '<button type="button" class="sk-x" data-tk="close" aria-label="Close">' + X + '</button>'
    + '<div class="tk-title">Legendary themes</div>'
    + '<div class="tk-tabs" role="group" aria-label="Theme">' + THEMES.map(([id, n]) => '<button type="button" data-tk="theme" data-v="' + id + '" aria-pressed="' + (id === theme) + '">' + n + '</button>').join('') + '</div>'
    + '<div class="tk-track" tabindex="0" aria-label="Screenshots of ' + name + '">' + SHOTS.map(([id, label]) => '<img src="img/themes/' + theme + '-' + id + '.webp" width="585" height="1266" alt="' + name + ' theme: ' + label + '" draggable="false">').join('') + '</div>'
    + '<div class="tk-dots">' + SHOTS.map(([, label], i) => '<button type="button" data-tk="shot" data-v="' + i + '" aria-label="' + label + '"' + (i ? '' : ' aria-current="true"') + '></button>').join('') + '</div>'
    + '<p>Upgrade to Legendary to use ' + name + '.</p>'
    + '<button type="button" class="tk-ok" data-tk="close">Got it</button></div>';
  const track = box().querySelector('.tk-track'), dots = [...box().querySelectorAll('.tk-dots button')];
  track.addEventListener('scroll', () => {
    const mid = track.scrollLeft + track.clientWidth / 2;
    let at = 0, best = Infinity;
    [...track.children].forEach((im, i) => { const d = Math.abs(im.offsetLeft + im.offsetWidth / 2 - mid); if (d < best) { best = d; at = i; } });
    dots.forEach((d, i) => { if (i === at) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
  }, { passive: true });
}
function close() { box()?.classList.remove('show'); }
window.openThemePreview = function(id) {
  if (!THEMES.some(t => t[0] === id)) return;
  if (!box()) {
    const b = document.createElement('div'); b.id = 'theme-peek'; document.body.append(b);
    b.addEventListener('click', e => {
      if (e.target === b) return close();
      const t = e.target.closest('[data-tk]'); if (!t) return;
      if (t.dataset.tk === 'close') close();
      else if (t.dataset.tk === 'theme') { theme = t.dataset.v; draw(); }
      else {
        const track = b.querySelector('.tk-track'), im = track.children[+t.dataset.v];
        track.scrollTo({ left: im.offsetLeft + im.offsetWidth / 2 - track.clientWidth / 2, behavior: 'smooth' });
      }
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && b.classList.contains('show')) { e.stopPropagation(); close(); } }, true);
  }
  theme = id; draw(); box().classList.add('show');
};
// Made Legendary while it is open: nothing to sell any more
window.addEventListener('sk-tier-changed', () => { if (document.body.classList.contains('tier-legendary')) close(); });
