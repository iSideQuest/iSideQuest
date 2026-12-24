// back-nav.js — the phone's Back gesture / Back button goes back one step
// inside SideKick instead of closing the app.
//
// How: the page keeps one extra "guard" entry in the browser history. A Back
// gesture removes it (a popstate event); we then do what the top-left Back
// button of whatever is on top would do, and add the guard again.
// Chrome on Android ignores history entries a page adds without a tap, so the
// guard is (re)added on the next tap as well as right after each Back.
//
// What Back does, top layer first:
//  • a confirm dialog → Cancel
//  • Library / Friends / Rivalries / Display Case / Roleplaying → one step back (same as their Escape key)
//  • Duel → closes its sheet, else its top-left Back button
//  • any other pop-up → its Back / Cancel / Close / Done button
//  • a screen → the screen's own Back/Home button (Room Settings, Join, Profile…)
//  • Home and in-game turn screens → nothing, so the app and the game stay open
// Choices that need an answer (room invites, friend requests) are left alone.

const GUARD = { skGuard: 1 };
const isGuard = s => !!(s && s.skGuard);

function arm() {
  try { if (!isGuard(history.state)) history.pushState(GUARD, ''); } catch {}
}

// Layers that must not be closed by Back (they need a real answer, or are not pop-ups)
const SKIP = new Set(['room-invite-popup', 'friend-request-popup', 'overlay-kb', 'shared-reveal-overlay']);

// What each screen's Back does (the button's onclick, matched loosely)
const SCREEN_BACK = {
  create: /goHome\(/,
  join: /goHome\(/,
  lobby: /goBackToCreate\(/,
  'waiting-lobby': /confirmLeaveRoom\(/,
  profile: /backToHomeFromProfile\(/,
  'collection-shelf': /closeCollectionShelf\(/,
  'loot-shelf': /closeLootShelf\(/,
};
const STAY = new Set(['home', 'active', 'waiting', 'buzz', 'reconfiguring']);

const visible = el => {
  if (!el || !el.isConnected) return false;
  const cs = getComputedStyle(el);
  // Not opacity: pop-ups fade in from 0. Faded-out layers also drop pointer-events, checked in openLayers.
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
const zOf = el => { const z = parseInt(getComputedStyle(el).zIndex, 10); return isNaN(z) ? 0 : z; };

// Open layers, top first (highest z-index; if equal, later in the page)
function openLayers() {
  const all = [...document.body.children];
  return all.filter(el => el.id && !el.classList.contains('screen')
      && getComputedStyle(el).position === 'fixed' && getComputedStyle(el).pointerEvents !== 'none' && visible(el))
    .sort((a, b) => (zOf(b) - zOf(a)) || (all.indexOf(b) - all.indexOf(a)));
}

function pressEscape() {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

// Find a layer's way out, preferring "go back one step" over "close"
const LABELS = [/^(◀\s*)?back\b/i, /^cancel\b/i, /^(✕\s*)?close\b/i, /^(✓\s*)?done\b/i, /^no, go back/i, /^[✕×]$/];
function exitButton(layer) {
  // The top-left close button every pop-up now has
  const x = [...layer.querySelectorAll('.sk-x')].find(visible);
  if (x) return x;
  const btns = [...layer.querySelectorAll('button, [role="button"], [onclick]')].filter(visible);
  for (const re of LABELS) {
    const b = btns.find(x => re.test((x.textContent || '').trim()));
    if (b) return b;
  }
  return btns.find(x => /^(close|cancel|hide)\w*\(/i.test((x.getAttribute('onclick') || '').trim())) || null;
}

// Returns true when this layer handled Back (or must keep it), false to look further down
function backFromLayer(layer) {
  const id = layer.id;
  if (SKIP.has(id)) return id !== 'overlay-kb'; // needs an answer: Back does nothing
  if (id === 'app-dialog-overlay') { const c = document.getElementById('app-dialog-cancel'); if (c && visible(c)) c.click(); return true; }
  if (id === 'library' || id === 'friends-screen' || id === 'trophy-case' || id === 'rivalries-screen' || id === 'rpg-screen' || id === 'lg-screen' || id === 'presets-screen' || id === 'add-players' || id === 'ms-screen') { pressEscape(); return true; }
  if (id === 'duel-screen') {
    const b = layer.querySelector(':scope > .fr-screen .fr-head [data-act]'); // not the one on a screen that is still fading out
    if (b) b.click();
    return true; // no Back button while a game is running: stay put
  }
  const b = exitButton(layer);
  if (b) { b.click(); return true; }
  return false; // e.g. a toast: not a pop-up
}

function backFromScreen() {
  const s = document.querySelector('.screen.active');
  const id = s && s.id ? s.id.replace(/^screen-/, '') : 'home';
  if (STAY.has(id)) {
    if (id !== 'home' && window.showToast) window.showToast('Use Exit Room to leave the game');
    return;
  }
  // The screen's top-left back button
  const top = s.querySelector(':scope > .sk-back');
  if (top) { top.click(); return; }
  const re = SCREEN_BACK[id];
  const btns = [...s.querySelectorAll('[onclick]')];
  const b = (re && btns.find(x => re.test(x.getAttribute('onclick') || '') && visible(x)))
    || (re && btns.find(x => re.test(x.getAttribute('onclick') || '')));
  if (b) b.click();
}

function onBack() {
  try {
    for (const layer of openLayers()) { if (backFromLayer(layer)) return; }
    backFromScreen();
  } catch (e) { console.error('[SK] back', e); }
}

export function initBackNav() {
  if (window._skBackNav) return;
  window._skBackNav = true;
  try { if (!history.state) history.replaceState({ skBase: 1 }, ''); } catch {}
  arm(); // may be ignored by Chrome until the first tap; the tap below re-arms
  document.addEventListener('pointerdown', arm, true);
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') arm(); }, true);
  window.addEventListener('popstate', () => {
    if (isGuard(history.state)) return; // moved forward onto the guard
    onBack();
    arm();
  });
}

initBackNav();
