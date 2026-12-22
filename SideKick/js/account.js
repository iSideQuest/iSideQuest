// account.js — Account overlay, sign-in/up, local profile getters/setters
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { get, ref, remove, set } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { GoogleAuthProvider, createUserWithEmailAndPassword, fetchSignInMethodsForEmail, linkWithCredential, linkWithPopup, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { updateAccountButtonUI } from './avatars-profile.js';
import { clearAccountState } from './friends.js';
import { auth, currentUser, db, isCreator, myId, requireDb, roomCode, set_currentUser, set_isCreator, showScreen, status, t } from './main.js';

// ── ACCOUNT UI ───────────────────────────────────
let accountMode = 'login'; // 'login' | 'signup'

window.openAccountOverlay = function(mode) {
  if (!requireDb()) return;
  accountMode = mode || 'login';
  document.getElementById('account-email').value = '';
  document.getElementById('account-password').value = '';
  status('account-status', '');

  if (currentUser) {
    document.getElementById('account-form-step').style.display = 'none';
    document.getElementById('account-signedin-step').style.display = 'block';
    document.getElementById('account-signedin-email').textContent = currentUser.email || '';
    const hasGoogle = (currentUser.providerData || []).some(p => p.providerId === 'google.com');
    const linkBtn = document.getElementById('google-link-btn');
    if (linkBtn) linkBtn.style.display = hasGoogle ? 'none' : '';
  } else {
    document.getElementById('account-form-step').style.display = 'block';
    document.getElementById('account-signedin-step').style.display = 'none';
    renderAccountMode();
  }
  document.getElementById('account-overlay').classList.add('show');
};
window.closeAccountOverlay = function() {
  document.getElementById('account-overlay').classList.remove('show');
};

export function renderAccountMode() {
  const isLogin = accountMode === 'login';
  document.getElementById('account-modal-title').textContent = isLogin ? t('welcomeBack') : t('createAccount');
  document.getElementById('account-modal-subtitle').textContent = isLogin ? t('welcomeSub') : t('createAccountSub');
  document.getElementById('account-submit-btn').textContent = isLogin ? t('logIn') : t('signUpFree');
  const forgotRow = document.getElementById('auth-forgot-link');
  if (forgotRow) forgotRow.style.display = isLogin ? '' : 'none';
  document.getElementById('auth-tab-login').classList.toggle('active', isLogin);
  document.getElementById('auth-tab-signup').classList.toggle('active', !isLogin);
}
window.setAccountTab = function(tab) {
  accountMode = tab;
  status('account-status', '');
  renderAccountMode();
};

document.getElementById('account-email').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); submitAccountForm(); }
});
document.getElementById('account-password').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); submitAccountForm(); }
});

window.submitAccountForm = async function() {
  if (!auth) { status('account-status', 'Not connected to Firebase yet.', 'error'); return; }
  const email = document.getElementById('account-email').value.trim();
  const password = document.getElementById('account-password').value;
  if (!email || !password) { status('account-status', 'Enter an email and password.', 'error'); return; }
  if (password.length < 6) { status('account-status', 'Password must be at least 6 characters.', 'error'); return; }

  try {
    if (accountMode === 'signup') {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      // Require email verification before account is usable
      try { await sendEmailVerification(cred.user); } catch {}
      await signOut(auth);
      status('account-status', 'Verification email sent — check your inbox and click the link, then log in.', '');
      return;
    } else {
      await signInWithEmailAndPassword(auth, email, password);
      // Block login if email not yet verified (password accounts only; Google is pre-verified)
      const u = auth.currentUser;
      if (u && !u.emailVerified && u.providerData.some(p => p.providerId === 'password')) {
        try { await sendEmailVerification(u); } catch {}
        await signOut(auth);
        status('account-status', 'Email not verified — verification email resent. Click the link in your inbox, then log in.', 'error');
        return;
      }
    }
    // If the user started with Google but that email already had a password
    // account, signInWithPopup returned an error carrying a pending credential.
    // Now that they've proven ownership via password, link Google so both
    // sign-in methods point to the same account.
    if (pendingGoogleCredential && auth.currentUser) {
      try {
        await linkWithCredential(auth.currentUser, pendingGoogleCredential);
      } catch (e) {
        // Already linked or linking failed — still signed in, don't block.
      } finally {
        pendingGoogleCredential = null;
      }
    }
    closeAccountOverlay();
  } catch (err) {
    // If signup failed because the email already belongs to a Google account,
    // tell the user to use Google instead of a confusing "email already in use."
    if (accountMode === 'signup' && err && (err.code === 'auth/email-already-in-use')) {
      try {
        const methods = await fetchSignInMethodsForEmail(auth, email);
        if (methods && methods.includes('google.com')) {
          status('account-status', 'That email is already linked to a Google account — tap "Continue with Google" to sign in.', 'error');
          return;
        }
      } catch (e) {}
    }
    status('account-status', friendlyAuthError(err), 'error');
  }
};

let pendingGoogleCredential = null;

window.continueWithGoogle = async function() {
  if (!auth) { status('account-status', 'Not connected to Firebase yet.', 'error'); return; }
  status('account-status', '');
  const btn = document.getElementById('google-signin-btn');
  if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
  try {
    const provider = new GoogleAuthProvider();
    const result = await signInWithPopup(auth, provider);
    closeAccountOverlay();
  } catch (err) {
    const code = err && err.code || '';
    if (code === 'auth/account-exists-with-different-credential') {
      // A password account already exists for this Google email. Save the
      // Google credential and ask the user to sign in with their password —
      // submitAccountForm links the two together on success.
      pendingGoogleCredential = err.credential || null;
      const email = err.email || '';
      if (email) document.getElementById('account-email').value = email;
      setAccountTab('login');
      status('account-status', 'An account already exists with ' + email + '. Sign in with your password to link your Google account.', 'error');
    } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      status('account-status', '');
    } else {
      status('account-status', friendlyAuthError(err), 'error');
    }
  } finally {
    if (btn) { btn.disabled = false; btn.style.opacity = ''; }
  }
};

window.linkGoogleAccount = async function() {
  if (!auth || !currentUser) return;
  status('account-status', '');
  const btn = document.getElementById('google-link-btn');
  if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
  try {
    await linkWithPopup(currentUser, new GoogleAuthProvider());
    showAlert('Google account linked. You can now sign in with either method.');
  } catch (err) {
    const code = err && err.code || '';
    if (code === 'auth/credential-already-in-use') {
      showAlert('That Google account is already linked to another SideKick account.');
    } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      // cancelled — do nothing
    } else {
      showAlert('Could not link Google: ' + friendlyAuthError(err));
    }
  } finally {
    if (btn) { btn.disabled = false; btn.style.opacity = ''; }
  }
};

function friendlyAuthError(err) {
  const code = err && err.code || '';
  if (code.includes('email-already-in-use')) return 'That email already has an account — try logging in instead.';
  if (code.includes('invalid-email')) return 'That email address looks invalid.';
  if (code.includes('user-not-found') || code.includes('wrong-password') || code.includes('invalid-credential')) return 'Incorrect email or password.';
  if (code.includes('weak-password')) return 'Password must be at least 6 characters.';
  if (code.includes('network-request-failed')) return 'Network error — check your connection and try again.';
  if (code.includes('popup-blocked')) return 'Popup was blocked — allow popups for this site, or use email instead.';
  if (code.includes('unauthorized-domain')) return 'Google sign-in is not enabled for this domain yet. Enable it in Firebase console ▶ Authentication ▶ Sign-in method ▶ Google ▶ Authorized domains.';
  return (err && err.message) ? err.message : 'Something went wrong. Please try again.';
}

window.resetPassword = async function() {
  if (!auth) { status('account-status', 'Not connected to Firebase yet.', 'error'); return; }
  const email = document.getElementById('account-email').value.trim();
  if (!email) { status('account-status', 'Enter your email above, then click Forgot password.', 'error'); return; }
  try {
    await sendPasswordResetEmail(auth, email);
    status('account-status', 'Reset link sent — check your inbox.', '');
  } catch (err) {
    const code = err && err.code || '';
    if (code.includes('user-not-found')) { status('account-status', 'No account found with that email.', 'error'); return; }
    status('account-status', friendlyAuthError(err), 'error');
  }
};
window.resetPasswordForCurrentUser = async function() {
  if (!auth || !currentUser || !currentUser.email) { showAlert('No account email found — log in again.'); return; }
  try {
    await sendPasswordResetEmail(auth, currentUser.email);
    showAlert('Password reset email sent to ' + currentUser.email + ' — check your inbox and click the link to create a new password.');
  } catch (err) {
    showAlert(friendlyAuthError(err));
  }
};
window.confirmChangePassword = async function() {
  const email = currentUser?.email || '';
  const ok = await showConfirm('Send a password reset email to ' + (email || 'your email') + '? Check your inbox and click the link to create a new password.');
  if (ok) resetPasswordForCurrentUser();
};

window.doSignOut = async function() {
  if (!auth) return;
  try {
    const uid = currentUser?.uid;
    const sid = window._mySessionId;
    if (uid && sid && db) {
      try {
        const snap = await get(ref(db, `users/${uid}/activeSession`));
        if (snap.val() === sid) await remove(ref(db, `users/${uid}/activeSession`));
      } catch {}
    }
    window._stopSessionEnforcement && window._stopSessionEnforcement();
    set_currentUser(null);
    set_isCreator(false);
    clearAccountState();
    updateAccountButtonUI();
    await signOut(auth);
    document.getElementById('account-settings-overlay')?.classList.remove('show'); // v594: Sign Out lives in Settings
    showScreen('home');
  } catch (err) {
    showAlert('Sign out failed: ' + (err && err.message ? err.message : err));
  }
};

window.confirmSignOut = async function() {
  if (await showConfirm('Sign out of your host account?')) {
    doSignOut();
  }
};

// Defensively closes any overlay that might still be showing (e.g. if
// Account was left open) before switching screens, so the button always
// visibly takes you home.
window.backToHomeFromProfile = function() {
  ['account-overlay','resume-overlay','tools-overlay','rng-overlay','timer-overlay','picker-overlay','features-config-overlay','settings-overlay','themes-overlay','avatar-overlay','name-overlay','edit-profile-overlay','edit-profile-avatar-overlay','room-avatar-overlay','tutorial-overlay','my-awards-overlay','features-help-overlay','collection-overlay','collection-edit-overlay','duel-screen'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('show');
  });
  showScreen('home');
};

export function getSavedAvatar() {
  try {
    const uid = currentUser?.uid || '';
    if (uid) {
      const key = 'sk_avatar_' + uid;
      const val = localStorage.getItem(key);
      if (val) return val;
      const legacy = localStorage.getItem('sk_avatar');
      if (legacy) { localStorage.setItem(key, legacy); return legacy; }
      return '';
    }
    return localStorage.getItem('sk_avatar') || '';
  } catch { return ''; }
}

export function saveAvatar(emoji) {
  try {
    const uid = currentUser?.uid || '';
    if (uid) localStorage.setItem('sk_avatar_' + uid, emoji);
    else localStorage.setItem('sk_avatar', emoji);
    // Sync to Firebase
    if (uid && db) set(ref(db, `users/${uid}/avatar`), emoji).catch(() => {});
  } catch {}
  if (roomCode && myId) {
    set(ref(db, `rooms/${roomCode}/players/${myId}/avatar`), emoji).catch(() => {});
  }
}

export function getSavedName() {
  try {
    const uid = currentUser?.uid || '';
    if (uid) {
      const key = 'sk_preferred_name_' + uid;
      const val = localStorage.getItem(key);
      if (val) return val;
      const legacy = localStorage.getItem('sk_preferred_name');
      if (legacy) { localStorage.setItem(key, legacy); return legacy; }
      return '';
    }
    return localStorage.getItem('sk_preferred_name') || '';
  } catch { return ''; }
}

export function saveName(name) {
  try {
    const uid = currentUser?.uid || '';
    if (uid) localStorage.setItem('sk_preferred_name_' + uid, name);
    else localStorage.setItem('sk_preferred_name', name);
    // Sync to Firebase
    if (uid && db) set(ref(db, `users/${uid}/preferredName`), name).catch(() => {});
  } catch {}
}

export function getSavedColor() {
  try {
    const uid = currentUser?.uid || '';
    if (uid) {
      const key = 'sk_color_' + uid;
      const val = localStorage.getItem(key);
      if (val) return val;
      return '';
    }
    return localStorage.getItem('sk_color') || '';
  } catch { return ''; }
}

export function saveColor(hex) {
  try {
    const uid = currentUser?.uid || '';
    if (uid) localStorage.setItem('sk_color_' + uid, hex);
    else localStorage.setItem('sk_color', hex);
    if (uid && db) set(ref(db, `users/${uid}/color`), hex).catch(() => {});
  } catch {}
}

const PROFILE_TITLES = ['Bruised', 'SideKick', 'Legendary SideKick', 'Fastest Tapper', 'Duel King', 'Duel Queen', 'Lord'];
export let editProfileTitleSelection = '';

export function getSavedTitle() {
  try {
    const uid = currentUser?.uid || '';
    if (uid) return localStorage.getItem('sk_title_' + uid) || '';
    return localStorage.getItem('sk_title') || '';
  } catch { return ''; }
}

export function saveTitle(title) {
  try {
    const uid = currentUser?.uid || '';
    if (uid) localStorage.setItem('sk_title_' + uid, title);
    else localStorage.setItem('sk_title', title);
    if (uid && db) set(ref(db, `users/${uid}/title`), title).catch(() => {});
  } catch {}
}

// Shows the user's selected title in the profile card badge (where the
// old tier label used to be); hidden entirely when set to No Title.
export function updateProfileTitle() {
  const badge = document.getElementById('profile-role-badge');
  const roleText = document.getElementById('profile-role-text');
  if (!badge || !roleText) return;
  const title = getSavedTitle();
  if (title) { badge.style.display = 'inline-flex'; roleText.textContent = title; }
  else { badge.style.display = 'none'; roleText.textContent = ''; }
}

export function updateEditProfileTitleButton() {
  const label = document.getElementById('edit-profile-title-label');
  if (label) label.textContent = editProfileTitleSelection || 'No Title';
  const prev = document.getElementById('edit-profile-title-preview'); // v594: the card's live preview
  if (prev) { prev.textContent = editProfileTitleSelection || ''; prev.hidden = !editProfileTitleSelection; }
}
window.openTitlePicker = function() {
  const list = document.getElementById('title-picker-list');
  if (!list) return;
  list.innerHTML = '';
  PROFILE_TITLES.filter(x => x !== 'Legendary SideKick' || !window.skIsLegendary || window.skIsLegendary() || x === editProfileTitleSelection).concat(['']).forEach((title) => { // v578
    const btn = document.createElement('button');
    btn.className = 'tool-list-btn';
    btn.textContent = (title || 'No Title') + (title === editProfileTitleSelection ? ' ✓' : '');
    btn.onclick = () => selectTitle(title);
    list.appendChild(btn);
  });
  document.getElementById('title-picker-overlay').classList.add('show');
};
window.closeTitlePicker = function() {
  document.getElementById('title-picker-overlay').classList.remove('show');
};
function selectTitle(title) {
  editProfileTitleSelection = title;
  updateEditProfileTitleButton();
  closeTitlePicker();
}

// Applies the preferred color as the ring around the profile avatar
export function applyProfileRingColor() {
  const ring = document.querySelector('.profile-avatar-ring');
  if (!ring) return;
  const color = getSavedColor();
  if (color) {
    ring.style.background = color;
    ring.style.boxShadow = `0 0 1.5rem ${color}66, 0 0 3rem ${color}33`;
  } else {
    ring.style.background = '';
    ring.style.boxShadow = '';
  }
}


// Setters so other modules can update this module's state
export function set_editProfileTitleSelection(v) { return (editProfileTitleSelection = v); }
