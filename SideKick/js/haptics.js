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
// v594: Settings switches (role="switch" rows in index.html)
function setSwitch(id, on) {
  const el = document.getElementById(id);
  if (el) el.setAttribute('aria-checked', String(!!on));
}
function wireSwitch(id, get, set) {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', () => set(!get()));
}
export function updateTapFeedbackUI(mode) { setSwitch('tap-feedback-switch', mode !== 'off'); }
wireSwitch('tap-feedback-switch', () => getVibrateMode() !== 'off', on => setVibrateMode(on ? 'on' : 'off'));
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
export function updateShowAwardsUI(val) { setSwitch('show-awards-switch', val === 'yes'); }
wireSwitch('show-awards-switch', getShowAwards, setShowAwards);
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
export function updateShowStatsUI(val) { setSwitch('show-stats-switch', val === 'yes'); }
wireSwitch('show-stats-switch', getShowStats, setShowStats);
export function updateProfileTrophy() {
  const el = document.getElementById('profile-awards-trophy');
  if (el) el.style.display = getShowAwards() ? 'block' : 'none';
}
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
