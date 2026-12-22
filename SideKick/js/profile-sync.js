// profile-sync.js — Firebase profile sync + voice presets
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { applyFullTheme } from './theme.js?v=359';
import { get, ref, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { updateAccountButtonUI } from './avatars-profile.js';
import { applyUIMode, hasChosenUIMode, markUIModeChosen } from './ui-mode.js';
import { currentUser, db, set_uiMode, uiMode } from './main.js';

// ── FIREBASE USER PROFILE SYNC ───────────────────
// Saves per-user data to Firebase so it survives uninstall/reinstall
export function syncProfileToFirebase(uid, data) {
  if (!db || !uid) return;
  update(ref(db, `users/${uid}`), data).catch(() => {});
}

async function loadProfileFromFirebase(uid) {
  if (!db || !uid) return null;
  try {
    const snap = await get(ref(db, `users/${uid}`));
    return snap.exists() ? snap.val() : null;
  } catch { return null; }
}

// Call on login to pull Firebase data into localStorage
export async function syncProfileFromFirebase() {
  const uid = currentUser?.uid;
  if (!uid) return;
  const profile = await loadProfileFromFirebase(uid);
  // If Firebase has data, pull it into localStorage
  if (profile) {
    if (profile.preferredName) localStorage.setItem('sk_preferred_name_' + uid, profile.preferredName);
    if (profile.avatar) localStorage.setItem('sk_avatar_' + uid, profile.avatar);
    if (profile.color) localStorage.setItem('sk_color_' + uid, profile.color);
    if (profile.vibrateMode && !localStorage.getItem('sk_vibrate_mode')) localStorage.setItem('sk_vibrate_mode', profile.vibrateMode);
    if (profile.showAwards && !localStorage.getItem('sk_show_awards')) localStorage.setItem('sk_show_awards', profile.showAwards);
    if (profile.showStats && !localStorage.getItem('sk_show_stats')) localStorage.setItem('sk_show_stats', profile.showStats);
    // Only a view the player actually picked follows them between devices.
    // Older profiles saved Circle automatically, so a saved Circle without
    // uiModeChosen is treated as "no pick" and the host's choice applies.
    const _profileUIPicked = profile.uiModeChosen === true || profile.uiMode === 'table' || profile.uiMode === 'classic';
    if (_profileUIPicked && (profile.uiMode === 'classic' || profile.uiMode === 'wheel' || profile.uiMode === 'table')) {
      localStorage.setItem('sk_ui_mode', profile.uiMode);
      markUIModeChosen();
      set_uiMode(profile.uiMode);
      try { applyUIMode(); } catch {}
    }
    if (profile.hostedCount != null) localStorage.setItem('sk_hosted_count', String(profile.hostedCount));
    if (profile.roomsCount != null) localStorage.setItem('sk_rooms_count', String(profile.roomsCount));
    if (profile.awards) localStorage.setItem('sk_awards_' + uid, JSON.stringify(profile.awards));
    if (profile.awardCase) localStorage.setItem('sk_case_' + uid, JSON.stringify(profile.awardCase)); // order in the Display Case
    if (profile.title != null) localStorage.setItem('sk_title_' + uid, profile.title || '');
    // Theme: use timestamp to decide which is newer (local vs Firebase)
    const localTs = parseInt(localStorage.getItem('sk_theme_ts') || '0', 10);
    const firebaseTs = profile.themeTs || 0;
    if (firebaseTs > localTs) {
      // Firebase is newer — pull from Firebase
      if (profile.theme) localStorage.setItem('sk_theme', profile.theme);
      if (profile.namedTheme) localStorage.setItem('sk_named_theme', profile.namedTheme);
      if (profile.namedTheme || profile.theme) {
        applyFullTheme(profile.namedTheme || 'default', profile.theme === 'light');
      }
    } else if (localTs > 0) {
      // Local is newer — push to Firebase
      const localTheme = localStorage.getItem('sk_theme');
      const localNamed = localStorage.getItem('sk_named_theme') || 'default';
      if (localTheme) set(ref(db, `users/${uid}/theme`), localTheme).catch(() => {});
      if (localNamed) set(ref(db, `users/${uid}/namedTheme`), localNamed).catch(() => {});
      set(ref(db, `users/${uid}/themeTs`), localTs).catch(() => {});
      if (localNamed || localTheme) {
        applyFullTheme(localNamed, localTheme === 'light');
      }
    } else if (profile.namedTheme || profile.theme) {
      // No timestamps — fall back to Firebase data
      if (profile.theme) localStorage.setItem('sk_theme', profile.theme);
      if (profile.namedTheme) localStorage.setItem('sk_named_theme', profile.namedTheme);
      applyFullTheme(profile.namedTheme || 'default', profile.theme === 'light');
    }
  }
  // Migrate legacy localStorage data to Firebase if Firebase is empty
  if (!profile || (!profile.preferredName && !profile.avatar)) {
    const legacyName = localStorage.getItem('sk_preferred_name') || '';
    const legacyAvatar = localStorage.getItem('sk_avatar') || '';
    const legacyColor = localStorage.getItem('sk_color') || '';
    if (legacyName || legacyAvatar || legacyColor) {
      const data = {};
      if (legacyName) { data.preferredName = legacyName; localStorage.setItem('sk_preferred_name_' + uid, legacyName); }
      if (legacyAvatar) { data.avatar = legacyAvatar; localStorage.setItem('sk_avatar_' + uid, legacyAvatar); }
      if (legacyColor) { data.color = legacyColor; localStorage.setItem('sk_color_' + uid, legacyColor); }
      syncProfileToFirebase(uid, data);
    }
  }
  // Refresh UI now that localStorage is populated
  updateAccountButtonUI();
  loadVoicePresetsFromFirebase();
  // Push this device's picked view to the profile if the profile has none yet
  try { if (uid && !(profile && profile.uiMode) && uiMode && hasChosenUIMode()) syncProfileToFirebase(uid, { uiMode, uiModeChosen: true }); } catch {}
}

// ── VOICE PRESETS (explicit save, voice toggle) ──
const VOICE_PRESETS_LS = 'sk_voicePresets';
function loadVoicePresetsLocal() {
  try { return JSON.parse(localStorage.getItem(VOICE_PRESETS_LS) || '[]'); } catch { return []; }
}
function saveVoicePresetsLocal(list) {
  try { localStorage.setItem(VOICE_PRESETS_LS, JSON.stringify(list)); } catch {}
}
export function getVoicePresets() { return loadVoicePresetsLocal(); }
export async function loadVoicePresetsFromFirebase() {
  const uid = currentUser?.uid;
  if (!uid || !db) return;
  try {
    const snap = await get(ref(db, `users/${uid}/voicePresets`));
    if (snap.exists()) {
      const data = snap.val();
      const list = Array.isArray(data) ? data : Object.values(data);
      saveVoicePresetsLocal(list);
    } else {
      // Presets on this phone may be from the account used before: don't hand them to this one
      const owner = localStorage.getItem(VOICE_PRESETS_LS + '_uid');
      if (owner && owner !== uid) saveVoicePresetsLocal([]);
    }
    localStorage.setItem(VOICE_PRESETS_LS + '_uid', uid);
  } catch {}
}
async function saveVoicePresetsToFirebase(list) {
  const uid = currentUser?.uid;
  if (!uid || !db) return;
  try { await set(ref(db, `users/${uid}/voicePresets`), list); } catch {}
}
export function normalizePhrase(s) {
  return (s||'').toLowerCase().replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' ').trim();
}
export async function saveVoicePreset(preset) {
  const list = getVoicePresets();
  const idx = list.findIndex(p => p.id === preset.id);
  if (idx < 0 && window.skAtLimit && window.skAtLimit('preset', list.length)) return; // last stop; tours.js asks first
  if (idx >= 0) list[idx] = preset; else list.push(preset);
  saveVoicePresetsLocal(list);
  await saveVoicePresetsToFirebase(list);
}
export async function deleteVoicePreset(id) {
  const list = getVoicePresets().filter(p => p.id !== id);
  saveVoicePresetsLocal(list);
  await saveVoicePresetsToFirebase(list);
}
