// haptics.js — Haptic feedback + tap/awards preferences
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { ref, set } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { currentUser, db } from './main.js';

// ── HAPTIC FEEDBACK ──────────────────────────
const VIBRATE_KEY = 'sk_vibrate_mode';
export function getVibrateMode() {
  try {
    const v = localStorage.getItem(VIBRATE_KEY);
    if (!v) return 'on';
    if (v === 'off') return 'off';
    // Legacy: 'all'/'progress' map to 'on'
    return v === 'off' ? 'off' : 'on';
  } catch { return 'on'; }
}
function setVibrateMode(mode) {
  const norm = mode === 'off' ? 'off' : 'on';
  try { localStorage.setItem(VIBRATE_KEY, norm); } catch {}
  const uid = currentUser?.uid;
  if (uid && db) set(ref(db, `users/${uid}/vibrateMode`), norm).catch(()=>{});
  updateTapFeedbackUI(norm);
}
export function updateTapFeedbackUI(mode) {
  const yesBtn = document.getElementById('tap-feedback-yes');
  const noBtn = document.getElementById('tap-feedback-no');
  if (!yesBtn || !noBtn) return;
  if (mode === 'on') {
    yesBtn.style.background = 'var(--accent)';
    yesBtn.style.color = 'var(--on-accent, #fff)';
    yesBtn.style.borderColor = 'var(--accent)';
    noBtn.style.background = 'rgba(255,255,255,0.04)';
    noBtn.style.color = 'var(--text)';
    noBtn.style.borderColor = 'var(--border)';
  } else {
    noBtn.style.background = 'var(--accent)';
    noBtn.style.color = 'var(--on-accent, #fff)';
    noBtn.style.borderColor = 'var(--accent)';
    yesBtn.style.background = 'rgba(255,255,255,0.04)';
    yesBtn.style.color = 'var(--text)';
    yesBtn.style.borderColor = 'var(--border)';
  }
}
// Tap Feedback button wiring (role=div avoids mobile onclick issues in overlays)
(function() {
  const y = document.getElementById('tap-feedback-yes');
  const n = document.getElementById('tap-feedback-no');
  if (y) y.addEventListener('click', () => setVibrateMode('on'), { passive: true });
  if (n) n.addEventListener('click', () => setVibrateMode('off'), { passive: true });
})();
// Show Awards setting
const SHOW_AWARDS_KEY = 'sk_show_awards';
export function getShowAwards() {
  try { return localStorage.getItem(SHOW_AWARDS_KEY) !== 'no'; } catch { return true; }
}
function setShowAwards(val) {
  const norm = val ? 'yes' : 'no';
  try { localStorage.setItem(SHOW_AWARDS_KEY, norm); } catch {}
  const uid = currentUser?.uid;
  if (uid && db) set(ref(db, `users/${uid}/showAwards`), norm).catch(()=>{});
  updateShowAwardsUI(norm);
  updateProfileTrophy();
}
export function updateShowAwardsUI(val) {
  const y = document.getElementById('show-awards-yes');
  const n = document.getElementById('show-awards-no');
  if (!y || !n) return;
  if (val === 'yes') {
    y.style.background = 'var(--accent)'; y.style.color = 'var(--on-accent, #fff)'; y.style.borderColor = 'var(--accent)';
    n.style.background = 'rgba(255,255,255,0.04)'; n.style.color = 'var(--text)'; n.style.borderColor = 'var(--border)';
  } else {
    n.style.background = 'var(--accent)'; n.style.color = 'var(--on-accent, #fff)'; n.style.borderColor = 'var(--accent)';
    y.style.background = 'rgba(255,255,255,0.04)'; y.style.color = 'var(--text)'; y.style.borderColor = 'var(--border)';
  }
}
// Show Stats setting (games played / win rate / in collection on the Profile card)
const SHOW_STATS_KEY = 'sk_show_stats';
export function getShowStats() {
  try { return localStorage.getItem(SHOW_STATS_KEY) !== 'no'; } catch { return true; }
}
function setShowStats(val) {
  const norm = val ? 'yes' : 'no';
  try { localStorage.setItem(SHOW_STATS_KEY, norm); } catch {}
  const uid = currentUser?.uid;
  if (uid && db) set(ref(db, `users/${uid}/showStats`), norm).catch(()=>{});
  updateShowStatsUI(norm);
  if (window.renderProfileStats) window.renderProfileStats();
}
export function updateShowStatsUI(val) {
  const y = document.getElementById('show-stats-yes');
  const n = document.getElementById('show-stats-no');
  if (!y || !n) return;
  const on = val === 'yes', a = on ? y : n, b = on ? n : y;
  a.style.background = 'var(--accent)'; a.style.color = 'var(--on-accent, #fff)'; a.style.borderColor = 'var(--accent)';
  b.style.background = 'rgba(255,255,255,0.04)'; b.style.color = 'var(--text)'; b.style.borderColor = 'var(--border)';
}
(function() {
  const y = document.getElementById('show-stats-yes');
  const n = document.getElementById('show-stats-no');
  if (y) y.addEventListener('click', () => setShowStats(true), { passive: true });
  if (n) n.addEventListener('click', () => setShowStats(false), { passive: true });
})();
export function updateProfileTrophy() {
  const el = document.getElementById('profile-awards-trophy');
  if (el) el.style.display = getShowAwards() ? 'block' : 'none';
}
(function() {
  const y = document.getElementById('show-awards-yes');
  const n = document.getElementById('show-awards-no');
  if (y) y.addEventListener('click', () => setShowAwards(true), { passive: true });
  if (n) n.addEventListener('click', () => setShowAwards(false), { passive: true });
})();
function shouldVibrateForElement(el) {
  return getVibrateMode() !== 'off';
}
export function haptic(ms, el) {
  if (getVibrateMode() === 'off') return;
  try { navigator.vibrate && navigator.vibrate(ms || 10); } catch {}
}
// Global haptic for all interactive elements — single vibrate per tap (no double)
(function() {
  const sel = 'button, [onclick], [role="button"], .btn, .tool-list-btn, .avatar-option, .color-swatch, .feature-card, .dir-option, .player-item, .theme-option, input[type="checkbox"], input[type="radio"], .neo-toggle, .step-collapse-btn, .manage-card, .profile-menu-item';
  let lastAt = 0;
  let lastTarget = null;
  const handler = (e) => {
    const t = e.target.closest(sel);
    if (!t || t.disabled || t.closest('[disabled]')) return;
    if (t.closest('.custom-kb')) return; // custom keyboard vibrates explicitly per key
    // Sound controls use sound.js's explicit short haptic; avoid a second global tap buzz.
    if (t.matches('#sound-toggle, #active-sound-btn, #active-sound-btn-wait') || t.closest('#sound-mode-menu')) return;
    window._lastHapticTarget = t;
    // Respect vibrate mode
    if (!shouldVibrateForElement(t)) return;
    // Skip if this element's onclick already calls haptic() explicitly — let that handle it
    const onclick = t.getAttribute('onclick') || '';
    if (onclick.includes('haptic(')) return;
    // Skip drag-control areas that buzz explicitly per step (e.g. rating scrub)
    if (t.closest('#ce-rating-stars') && window._suppressGlobalHapticUntil && Date.now() < window._suppressGlobalHapticUntil) return;
    // Debounce: same target within 120ms = double-fire (touch+click) — skip second
    const now = Date.now();
    if (t === lastTarget && now - lastAt < 200) return;
    lastAt = now;
    lastTarget = t;
    try { navigator.vibrate && navigator.vibrate(10); } catch {}
  };
  document.addEventListener('click', handler, { capture: true, passive: true });
})();
