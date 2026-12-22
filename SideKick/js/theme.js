// SideKick Theme System
// Extracted from index.html inline module.
// Dependencies (globals): currentUser, db, set, ref, t, localStorage, document, window

// v585: three kinds of theme, by account level (tier.js):
//   'default'  Purple. The only one without an account
//   COLOR_THEMES   The same look in another color (body.color-<name>, css/color-themes.css). Every account
//   LEGENDARY_THEMES   their own look (body.theme-<name>, css/themes-plus.css). Legendary
// Purple and the other colors come in Light and Dark; Legendary ones have one fixed look.
export const COLOR_THEMES = ['red','orange','yellow','green','teal','blue','pink'];
export const LEGENDARY_THEMES = ['arcane','retro','cozy'];
export const NAMED_THEMES = ['default', ...COLOR_THEMES, ...LEGENDARY_THEMES];
// Themes removed in v585: whoever had one gets the nearest color
const REMOVED = { cyberpunk: 'teal', fantasy: 'orange', forest: 'green', ocean: 'blue', sunset: 'orange', steampunk: 'yellow', vaporwave: 'pink', nord: 'blue', halloween: 'orange' };
export const themeName = n => (NAMED_THEMES.includes(n) ? n : REMOVED[n] || 'default');

export function applyTheme(isLight) {
  document.body.classList.toggle('light-mode', isLight);
  const knob = document.getElementById('theme-knob');
  if (knob) knob.style.transform = isLight ? 'translateX(2.5rem)' : 'translateX(0)';
  updateDirArrows();
}

export function updateDirArrows() {
  const isLight = document.body.classList.contains('light-mode');
  const prefix = isLight ? 'Black' : 'White';
  document.querySelectorAll('.dir-arrow').forEach(img => {
    const name = img.getAttribute('data-arrow');
    if (!name) return;
    const target = 'img/svg/' + prefix + name + '.svg';
    if (img.getAttribute('src') !== target) img.setAttribute('src', target);
  });
}

export function applyFullTheme(name, isLight) {
  const theme = themeName(name), own = LEGENDARY_THEMES.includes(theme);
  COLOR_THEMES.forEach(t => document.body.classList.toggle('color-' + t, t === theme));
  LEGENDARY_THEMES.forEach(t => document.body.classList.toggle('theme-' + t, t === theme));
  // v550: Cozy is a light theme (paper on a wooden table), so it runs on Light mode
  applyTheme(own ? theme === 'cozy' : isLight);
  const toggleBtn = document.getElementById('theme-toggle-btn');
  if (toggleBtn) toggleBtn.style.display = own ? 'none' : '';
}

export function toggleTheme() {
  const isLight = !document.body.classList.contains('light-mode');
  const ts = String(Date.now());
  try { localStorage.setItem('sk_theme', isLight ? 'light' : 'dark'); } catch {}
  try { localStorage.setItem('sk_theme_ts', ts); } catch {}
  const namedTheme = themeName(localStorage.getItem('sk_named_theme'));
  if (!LEGENDARY_THEMES.includes(namedTheme)) applyFullTheme(namedTheme, isLight);
  // Sync to Firebase
  const uid = (typeof currentUser !== 'undefined' && currentUser) ? currentUser.uid : null;
  const dbRef = (typeof db !== 'undefined') ? db : null;
  if (uid && dbRef && typeof set === 'function' && typeof ref === 'function') {
    set(ref(dbRef, `users/${uid}/theme`), isLight ? 'light' : 'dark').catch(() => {});
    set(ref(dbRef, `users/${uid}/namedTheme`), namedTheme).catch(() => {});
    set(ref(dbRef, `users/${uid}/themeTs`), Date.now()).catch(() => {});
  }
}

export function openThemesOverlay() {
  const current = themeName(localStorage.getItem('sk_named_theme'));
  document.querySelectorAll('.theme-option').forEach(el => el.classList.remove('selected'));
  const activeOpt = document.getElementById('theme-opt-' + current);
  if (activeOpt) {
    activeOpt.classList.add('selected');
    const radio = activeOpt.querySelector('input[type="radio"]');
    if (radio) radio.checked = true;
  }
  const overlay = document.getElementById('themes-overlay');
  if (overlay) overlay.classList.add('show');
}

export function closeThemesOverlay() {
  const overlay = document.getElementById('themes-overlay');
  if (overlay) overlay.classList.remove('show');
}

export function selectTheme(name) {
  const picked = themeName(name);
  try { localStorage.setItem('sk_named_theme', picked); } catch {}
  try { localStorage.setItem('sk_theme_ts', String(Date.now())); } catch {}
  // the saved Light/Dark choice, not the page (Cozy turns Light on by itself)
  const isLight = localStorage.getItem('sk_theme') === 'light';
  applyFullTheme(picked, isLight);
  document.querySelectorAll('.theme-option').forEach(el => el.classList.remove('selected'));
  const activeOpt = document.getElementById('theme-opt-' + picked);
  if (activeOpt) {
    activeOpt.classList.add('selected');
    const radio = activeOpt.querySelector('input[type="radio"]');
    if (radio) radio.checked = true;
  }
  // Sync to Firebase
  const uid = (typeof currentUser !== 'undefined' && currentUser) ? currentUser.uid : null;
  const dbRef = (typeof db !== 'undefined') ? db : null;
  if (uid && dbRef && typeof set === 'function' && typeof ref === 'function') {
    set(ref(dbRef, `users/${uid}/namedTheme`), picked).catch(() => {});
    set(ref(dbRef, `users/${uid}/themeTs`), Date.now()).catch(() => {});
  }
}

// Signed out. Without the time, the account's own theme comes back at the next sign-in instead of
// this Purple overwriting it (profile-sync.js keeps whichever is newer)
export function resetThemeToDefault() {
  try { localStorage.setItem('sk_named_theme', 'default'); localStorage.removeItem('sk_theme_ts'); } catch {}
  applyFullTheme('default', localStorage.getItem('sk_theme') === 'light');
}

// Apply saved theme on load
(function() {
  const saved = localStorage.getItem('sk_theme');
  const namedTheme = themeName(localStorage.getItem('sk_named_theme'));
  applyFullTheme(namedTheme, saved === 'light');
})();

export function openMyAwards() {
  const list = document.getElementById('awards-history-list');
  if (!list) return;
  list.innerHTML = '';
  const uid = (typeof currentUser !== 'undefined' && currentUser) ? currentUser.uid : '';
  const awards = uid ? JSON.parse(localStorage.getItem('sk_awards_' + uid) || '[]') : [];
  if (awards.length === 0) {
    list.innerHTML = '<div class="awards-history-empty">No awards yet — play a game with Achievement Awards enabled to earn some!</div>';
  } else {
    awards.slice().reverse().forEach(a => {
      const dateStr = a.date ? new Date(a.date).toLocaleDateString() : '';
      list.innerHTML += '<div class="awards-history-item">' +
        '<div class="awards-history-trophy">' + (a.trophy || '🏆') + '</div>' +
        '<div class="awards-history-info">' +
          '<div class="awards-history-category">' + esc(a.category || 'Award') + '</div>' +
          '<div class="awards-history-stat">' + esc(a.stat || '') + '</div>' +
        '</div>' +
        '<div class="awards-history-date">' + dateStr + '</div>' +
      '</div>';
    });
  }
  const overlay = document.getElementById('my-awards-overlay');
  if (overlay) overlay.classList.add('show');
}

export function closeMyAwards() {
  const overlay = document.getElementById('my-awards-overlay');
  if (overlay) overlay.classList.remove('show');
}

function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
