// avatars-profile.js — Avatar categories/picker, name overlay, edit profile
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { getShowAwards, getShowStats, getVibrateMode, haptic, updateProfileTrophy, updateShowAwardsUI, updateShowStatsUI, updateTapFeedbackUI } from './haptics.js';
import { applyProfileRingColor, editProfileTitleSelection, getSavedAvatar, getSavedColor, getSavedName, getSavedTitle, saveAvatar, saveColor, saveName, saveTitle, set_editProfileTitleSelection, updateEditProfileTitleButton, updateProfileTitle } from './account.js';
import { _avatarPickerContext, _editProfileDirectEntry, _standinAvatar, set__avatarPickerContext, set__editProfileDirectEntry, set__standinAvatar, updateStandinAvatarBtn } from './info-overlays.js';
import { PLAYER_COLORS } from './colors-settings.js';
import { currentUser, isLightColor, lang, showScreen, t } from './main.js';

// ── AVATAR CATEGORIES ────────────────────────────
// No emoji avatars: they look different on every phone. Every avatar is an image.
// Free: the SideKick set (img/avatars/sidekick-set), anyone can pick them.
const FREE_AVATARS = ['wizard', 'knight', 'ranger', 'pirate', 'robot', 'alien', 'dragon', 'viking',
  'ninja', 'astronaut', 'fox', 'owl', 'witch', 'ghost', 'meeple', 'dice']
  .map(k => 'img/avatars/sidekick-set/png/sk-' + k + '.png');
// Legendary: needs a signed-in account. Shown locked to everyone else.
const LEGENDARY_AVATARS = [
  'img/avatars/1.png', 'img/avatars/2.png', 'img/avatars/3.png', 'img/avatars/4.png',
  'img/avatars/A1.png', 'img/avatars/A2.png', 'img/avatars/A3.png', 'img/avatars/A4.png', 'img/avatars/A5.png', 'img/avatars/A6.png',
  'img/avatars/B1.png', 'img/avatars/B2.png', 'img/avatars/B3.png', 'img/avatars/B4.png',
  'img/avatars/Barbarian.png',
  'img/Dante2.png'
];
const LEGENDARY_SET = new Set(LEGENDARY_AVATARS);
// Shown when a player has no avatar yet (was the 👤 emoji)
export const DEFAULT_AVATAR = 'img/avatars/sidekick-set/png/sk-meeple.png';

const AVATAR_CATEGORIES = [
  { key: 'all', label: 'All', avatars: FREE_AVATARS.concat(LEGENDARY_AVATARS) },
  { key: 'free', label: 'Free', avatars: FREE_AVATARS },
  { key: 'legendary', label: 'Legendary', avatars: LEGENDARY_AVATARS },
];

export function isLegendaryAvatar(val) { return LEGENDARY_SET.has(val); }
// Legendary avatars unlock with a real (not anonymous) account
// v578: and now need Legendary (free accounts and No Account don't see them)
function hasAccount() { return !!(currentUser && !currentUser.isAnonymous) && (!window.skIsLegendary || window.skIsLegendary()); }

// Preload all avatar images once so tab switching is instant
(function() {
  const seen = new Set();
  AVATAR_CATEGORIES.forEach(cat => {
    cat.avatars.forEach(a => {
      if (isImageAvatar(a) && !seen.has(a)) {
        seen.add(a);
        const img = new Image();
        img.src = a;
      }
    });
  });
})();

export function isImageAvatar(val) {
  return val && (val.endsWith('.png') || val.endsWith('.jpg') || val.endsWith('.jpeg') || val.endsWith('.webp') || val.endsWith('.gif') || val.startsWith('img/'));
}

export function avatarHTML(val, size) {
  if (!val || val === '👤') val = DEFAULT_AVATAR;
  size = size || 28;
  if (isImageAvatar(val)) {
    return '<img src="' + val + '" alt="avatar" style="width:' + size + 'px;height:' + size + 'px;border-radius:50%;object-fit:cover;display:inline-block;vertical-align:middle;">';
  }
  return val;
}

export function setAvatarEl(el, val, size) {
  if (!el) return;
  if (!val || val === '👤') val = DEFAULT_AVATAR;
  size = size || parseInt(el.style.fontSize) || 28;
  if (isImageAvatar(val)) {
    el.innerHTML = '';
    var img = document.createElement('img');
    img.src = val; img.alt = 'avatar';
    img.style.cssText = 'width:' + size + 'px;height:' + size + 'px;border-radius:0.75rem;object-fit:cover;display:inline-block;';
    el.appendChild(img);
  } else {
    el.textContent = val;
  }
}

// Shared state for which tab is active per picker
const avatarTabState = {};

function getCategoryAvatars(key) {
  const cat = AVATAR_CATEGORIES.find(c => c.key === key);
  return cat ? cat.avatars : [];
}

// Render a single avatar option button
function makeAvatarOption(avatar, isSelected, onClick, locked) {
  const btn = document.createElement('button');
  btn.className = 'avatar-option' + (isSelected ? ' selected' : '') + (locked ? ' locked' : '');
  if (isImageAvatar(avatar)) {
    var img = document.createElement('img');
    img.src = avatar; img.alt = 'avatar';
    btn.appendChild(img);
  } else {
    btn.textContent = avatar;
  }
  btn.setAttribute('data-avatar', avatar);
  btn.onclick = onClick;
  return btn;
}

// Render tabs + grid into a picker (all three pickers share this)
function renderAvatarPicker(pickerId, current, onPick) {
  const tabsEl = document.getElementById(pickerId + '-tabs');
  const gridEl = document.getElementById(pickerId + '-grid');
  if (!tabsEl || !gridEl) return;
  if (!avatarTabState[pickerId] || !AVATAR_CATEGORIES.some(c => c.key === avatarTabState[pickerId]) || (avatarTabState[pickerId] === 'legendary' && !hasAccount())) avatarTabState[pickerId] = 'all';

  const activeKey = avatarTabState[pickerId];

  // Tabs
  tabsEl.innerHTML = '';
  AVATAR_CATEGORIES.filter(cat => hasAccount() || cat.key !== 'legendary').forEach(cat => {
    const tab = document.createElement('button');
    tab.className = 'avatar-tab' + (cat.key === activeKey ? ' active' : '');
    tab.textContent = cat.label;
    tab.onclick = () => {
      avatarTabState[pickerId] = cat.key;
      renderAvatarPicker(pickerId, current, onPick);
      haptic(5);
    };
    tabsEl.appendChild(tab);
  });

  // Grid — Legendary avatars are locked until the player signs in
  gridEl.innerHTML = '';
  const unlocked = hasAccount();
  getCategoryAvatars(activeKey).forEach(avatar => {
    const locked = !unlocked && isLegendaryAvatar(avatar);
    if (locked && avatar !== current) return; // v578: hidden, not shown locked
    const pick = locked
      ? () => { haptic(10); if (window.showToast) window.showToast('Legendary avatar · sign in to use it'); }
      : () => onPick(avatar);
    gridEl.appendChild(makeAvatarOption(avatar, avatar === current, pick, locked));
  });
}

window.openAvatarOverlay = function() {
  const current = getSavedAvatar();
  renderAvatarPicker('avatar', current, avatar => {
    document.querySelectorAll('#avatar-grid .avatar-option').forEach(el => el.classList.remove('selected'));
    const active = document.querySelector(`#avatar-grid .avatar-option[data-avatar="${CSS.escape(avatar)}"]`);
    if (active) active.classList.add('selected');
    haptic(5);
  });
  document.getElementById('avatar-overlay').classList.add('show');
};

window.confirmAvatarOverlay = function() {
  const grid = document.getElementById('avatar-grid');
  const selected = grid?.querySelector('.avatar-option.selected');
  if (selected) selectAvatar(selected.getAttribute('data-avatar'));
  closeAvatarOverlay();
};

window.closeAvatarOverlay = function() {
  document.getElementById('avatar-overlay').classList.remove('show');
};

let nameOverlayVHListener = null;
function cleanupNameOverlayPosition() {
  if (nameOverlayVHListener) { window.visualViewport.removeEventListener('resize', nameOverlayVHListener); nameOverlayVHListener = null; }
  const m = document.getElementById('name-modal');
  if (m) { m.style.position = ''; m.style.top = ''; m.style.left = ''; m.style.transform = ''; }
}
window.openNameOverlay = function() {
  document.getElementById('preferred-name-input').value = getSavedName();
  document.getElementById('save-name-btn').onclick = function() {
    var val = document.getElementById('preferred-name-input').value.trim();
    saveName(val);
    updateAccountButtonUI();
    const profileNameEl = document.getElementById('profile-name');
    if (profileNameEl) profileNameEl.textContent = val || 'User';
    document.getElementById('name-overlay').classList.remove('show');
    cleanupNameOverlayPosition();
  };
  document.getElementById('name-overlay').classList.add('show');
  setTimeout(function() { document.getElementById('preferred-name-input').focus(); }, 100);
  const nameModal = document.getElementById('name-modal');
  nameOverlayVHListener = function() {
    const vh = window.visualViewport.height;
    if (vh < window.innerHeight * 0.75) {
      nameModal.style.position = 'fixed';
      nameModal.style.top = Math.max(16, vh * 0.3) + 'px';
      nameModal.style.left = '50%';
      nameModal.style.transform = 'translateX(-50%)';
    } else {
      nameModal.style.position = '';
      nameModal.style.top = '';
      nameModal.style.left = '';
      nameModal.style.transform = '';
    }
  };
  window.visualViewport.addEventListener('resize', nameOverlayVHListener);
  nameOverlayVHListener();
};

window.closeNameOverlay = function() {
  document.getElementById('name-overlay').classList.remove('show');
  cleanupNameOverlayPosition();
};

// ── GLOBAL KEYBOARD HANDLER FOR ALL OVERLAYS ──────────────
(function() {
  let activeOverlay = null;
  let activeModal = null;
  let vhListener = null;

  function findOverlay(el) {
    return el.closest('.tools-overlay, .avatar-overlay, .color-picker-overlay, .rng-overlay, .timer-overlay, .picker-overlay, .feature-settings-overlay, .info-overlay, .turn-mode-overlay, .duel-overlay, .themes-overlay, .saved-screen, .vp-overlay, #password-gate, #setup-overlay, #add-friend-overlay, #remove-friend-confirm, #app-dialog-overlay, #friends-overlay, #invite-friends-overlay');
  }
  function findModal(overlay) {
    if (!overlay) return null;
    return overlay.querySelector('.tools-modal, .avatar-modal, .auth-modal, .color-picker-modal, .rng-modal, .timer-modal, .picker-modal, .info-modal, .feature-settings-modal, .turn-mode-modal, .duel-modal, .themes-modal, .vp-modal, #name-modal, [id$="-modal"]') || overlay.querySelector('div:not(.tools-overlay):not(.avatar-overlay) > div');
  }

  function repositionModal() {
    if (!activeModal) return;
    const vh = window.visualViewport.height;
    if (vh < window.innerHeight * 0.75) {
      activeModal.style.position = 'fixed';
      activeModal.style.top = Math.max(16, vh * 0.25) + 'px';
      activeModal.style.left = '50%';
      activeModal.style.transform = 'translateX(-50%)';
      activeModal.style.zIndex = '10001';
    } else {
      activeModal.style.position = '';
      activeModal.style.top = '';
      activeModal.style.left = '';
      activeModal.style.transform = '';
      activeModal.style.zIndex = '';
    }
  }

  function startListening(overlay) {
    stopListening();
    activeOverlay = overlay;
    activeModal = findModal(overlay);
    if (!activeModal) return;
    vhListener = repositionModal;
    window.visualViewport.addEventListener('resize', vhListener);
    repositionModal();
  }

  function stopListening() {
    if (vhListener) { window.visualViewport.removeEventListener('resize', vhListener); vhListener = null; }
    if (activeModal) {
      activeModal.style.position = '';
      activeModal.style.top = '';
      activeModal.style.left = '';
      activeModal.style.transform = '';
      activeModal.style.zIndex = '';
    }
    activeOverlay = null;
    activeModal = null;
  }

  document.addEventListener('focusin', function(e) {
    const target = e.target;
    if (!target || (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA' && target.tagName !== 'SELECT')) return;
    const overlay = findOverlay(target);
    if (!overlay) return;
    startListening(overlay);
  });

  document.addEventListener('focusout', function(e) {
    setTimeout(function() {
      const active = document.activeElement;
      if (!active || (active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA' && active.tagName !== 'SELECT')) {
        stopListening();
        return;
      }
      const overlay = findOverlay(active);
      if (!overlay || overlay !== activeOverlay) {
        stopListening();
      }
    }, 100);
  });
})();

function updateEditProfileAvatarButton() {
  const btn = document.getElementById('edit-profile-avatar-btn');
  if (!btn) return;
  const avatar = editProfileAvatarSelection || getSavedAvatar() || '';
  if (avatar) {
    btn.innerHTML = '';
    const span = document.createElement('span');
    span.style.cssText = 'font-size:2.6rem;line-height:1;display:flex;align-items:center;justify-content:center;width:100%;height:100%;';
    if (isImageAvatar(avatar)) {
      const img = document.createElement('img');
      img.src = avatar; img.alt = 'avatar';
      img.style.cssText = 'width:4.5rem;height:4.5rem;border-radius:0.75rem;object-fit:cover;';
      span.appendChild(img);
    } else {
      span.textContent = avatar;
    }
    btn.appendChild(span);
    btn.style.background = 'var(--surface)';
    btn.style.borderColor = 'var(--border)';
  } else {
    btn.innerHTML = '<span id="edit-profile-avatar-label" style="font-size:0.66rem;line-height:1.2;" data-i18n="chooseAvatar">Choose<br>Avatar</span>';
  }
}
window.openEditProfileAvatarOverlay = function() {
  const current = editProfileAvatarSelection || getSavedAvatar() || '';
  pendingEditAvatar = current;
  renderAvatarPicker('edit-profile-avatar', current, avatar => {
    pendingEditAvatar = avatar;
    document.querySelectorAll('#edit-profile-avatar-grid .avatar-option').forEach(el => el.classList.remove('selected'));
    const active = document.querySelector(`#edit-profile-avatar-grid .avatar-option[data-avatar="${CSS.escape(avatar)}"]`);
    if (active) active.classList.add('selected');
    haptic(5);
  });
  document.getElementById('edit-profile-avatar-overlay').classList.add('show');
};
window.closeEditProfileAvatarOverlay = function() {
  document.getElementById('edit-profile-avatar-overlay').classList.remove('show');
  pendingEditAvatar = null;
};
window.confirmEditProfileAvatar = function() {
  if (pendingEditAvatar !== null) {
    editProfileAvatarSelection = pendingEditAvatar;
    updateEditProfileAvatarButton();
    haptic(5);
  }
  closeEditProfileAvatarOverlay();
};
window.openEditProfileOverlay = function() {
  set__editProfileDirectEntry(true);
  const current = getSavedAvatar();
  editProfileAvatarSelection = current || '';
  editProfileColorSelection = getSavedColor() || '';
  set_editProfileTitleSelection(getSavedTitle());
  updateEditProfileTitleButton();
  document.getElementById('edit-profile-name-input').value = getSavedName();
  updateEditProfileColorButton();
  updateEditProfileAvatarButton();
  document.getElementById('edit-profile-overlay').classList.add('show');
};

function updateEditProfileColorButton() {
  const btn = document.getElementById('edit-profile-color-btn');
  const label = document.getElementById('edit-profile-color-label');
  if (!btn || !label) return;
  const color = editProfileColorSelection;
  if (color) {
    btn.style.background = color;
    btn.style.borderColor = color;
    btn.classList.toggle('light-fill', isLightColor(color));
    const colorName = PLAYER_COLORS.find(c => c.hex === color)?.name || 'Custom';
    label.textContent = colorName;
    label.style.color = isLightColor(color) ? '#000' : '#fff';
    label.style.fontSize = '0.66rem';
  } else {
    btn.style.background = '';
    btn.style.borderColor = '';
    btn.classList.remove('light-fill');
    label.textContent = 'Choose\nColor';
    label.style.color = '';
    label.style.fontSize = '0.66rem';
  }
}

window.openEditProfileColorOverlay = function() {
  const grid = document.getElementById('edit-profile-color-grid');
  grid.innerHTML = '';
  const cur = editProfileColorSelection;
  PLAYER_COLORS.forEach(c => {
    const sw = document.createElement('div');
    sw.className = 'color-swatch' + (c.hex === cur ? ' selected' : '') + (isLightColor(c.hex) ? ' light-fill' : '');
    sw.style.background = c.hex;
    sw.title = c.name;
    sw.setAttribute('role', 'button');
    sw.setAttribute('tabindex', '0');
    sw.onclick = () => {
      grid.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('selected'));
      sw.classList.add('selected');
      editProfileColorSelection = c.hex;
      haptic(5);
    };
    grid.appendChild(sw);
  });
  document.getElementById('edit-profile-color-overlay').classList.add('show');
};

window.confirmEditProfileColor = function() {
  document.getElementById('edit-profile-color-overlay').classList.remove('show');
  updateEditProfileColorButton();
  haptic(5);
};

window.closeEditProfileOverlay = function() {
  document.getElementById('edit-profile-overlay').classList.remove('show');
};
window.saveEditProfile = function() {
  if (editProfileAvatarSelection) {
    saveAvatar(editProfileAvatarSelection);
    setAvatarEl(document.getElementById('profile-avatar'), editProfileAvatarSelection, 90);
    editProfileAvatarSelection = '';
  }
  const name = document.getElementById('edit-profile-name-input').value.trim();
  saveName(name);
  // Preferred color
  if (editProfileColorSelection) {
    saveColor(editProfileColorSelection);
    editProfileColorSelection = '';
  }
  saveTitle(editProfileTitleSelection);
  applyProfileRingColor();
  updateAccountButtonUI();
  updateProfileTitle();
  const profileNameEl = document.getElementById('profile-name');
  if (profileNameEl) profileNameEl.textContent = name || 'User';
  document.getElementById('edit-profile-overlay').classList.remove('show');
  set__editProfileDirectEntry(false);
};

window.openAccountSettingsOverlay = function() {
  const email = currentUser?.email || 'Not signed in';
  document.getElementById('acct-settings-email').textContent = email;
  updateTapFeedbackUI(getVibrateMode());
  document.getElementById('account-settings-overlay').classList.add('show');
};

window.selectAvatar = function(emoji) {
  saveAvatar(emoji);
  document.querySelectorAll('.avatar-option').forEach(el => el.classList.remove('selected'));
  const active = document.querySelector(`.avatar-option[data-avatar="${emoji}"]`);
  if (active) active.classList.add('selected');
  setAvatarEl(document.getElementById('profile-avatar'), emoji, 90);
  const hostAvLabel = document.getElementById('host-avatar-label');
  setAvatarLabel(hostAvLabel, emoji);
  updateAccountButtonUI();
};

// ── ROOM AVATAR PICKER (Standalone, no auth required) ──
export let roomAvatarSelection = '';
let editProfileColorSelection = '';
let editProfileAvatarSelection = '';
let pendingEditAvatar = null;

window.openRoomAvatarOverlay = function(context) {
  set__avatarPickerContext(context || '');
  const current = context === 'preset' ? (window._editingPresetAvatar || '') : (context === 'standin' ? (_standinAvatar || '') : (roomAvatarSelection || getSavedAvatar()));
  renderAvatarPicker('room-avatar', current, avatar => {
    if (_avatarPickerContext === 'preset') {
      window._editingPresetAvatar = avatar;
    } else if (_avatarPickerContext === 'standin') {
      set__standinAvatar(avatar);
      updateStandinAvatarBtn();
    } else {
      roomAvatarSelection = avatar;
    }
    document.querySelectorAll('#room-avatar-grid .avatar-option').forEach(s => s.classList.remove('selected'));
    const active = document.querySelector(`#room-avatar-grid .avatar-option[data-avatar="${CSS.escape(avatar)}"]`);
    if (active) active.classList.add('selected');
    haptic(5);
  });
  document.getElementById('room-avatar-overlay').classList.add('show');
};

window.confirmRoomAvatar = function() {
  if (_avatarPickerContext === 'standin') {
    updateStandinAvatarBtn();
    closeRoomAvatarOverlay();
    set__avatarPickerContext('');
    haptic(5);
    return;
  }
  if (_avatarPickerContext === 'preset') {
    window.updatePresetEditAvatarBtn();
    closeRoomAvatarOverlay();
    set__avatarPickerContext('');
    haptic(5);
    return;
  }
  if (!roomAvatarSelection) {
    const saved = getSavedAvatar();
    if (saved) roomAvatarSelection = saved;
    else return;
  }
  const hostAvLabel = document.getElementById('host-avatar-label');
  const joinAvLabel = document.getElementById('join-avatar-label');
  setAvatarLabel(hostAvLabel, roomAvatarSelection);
  setAvatarLabel(joinAvLabel, roomAvatarSelection);
  const avatarNote = document.getElementById('avatar-required-note');
  if (avatarNote) avatarNote.style.display = 'none';
  closeRoomAvatarOverlay();
  updateJoinCollapseSummary();
  haptic(5);
};

window.closeRoomAvatarOverlay = function() {
  document.getElementById('room-avatar-overlay').classList.remove('show');
};

// Renders the avatar label for the Choose Avatar buttons in Host/Join Room.
// Shows just the avatar (image preview or emoji) once one is picked, filling the button.
export function setAvatarLabel(el, avatar) {
  if (!el) return;
  const btn = el.closest('.color-picker-btn');
  if (!avatar) {
    const avatarFallback = { en: 'Choose\nAvatar', es: 'Elegir\nAvatar', zh: '选择\n头像', de: 'Avatar\nwählen', fr: 'Choisir un\navatar', ja: 'アバターを\n選択', it: 'Scegli\nAvatar', pt: 'Escolher\nAvatar' };
    el.textContent = avatarFallback[lang] || 'Choose\nAvatar';
    if (btn) btn.classList.remove('avatar-filled');
    return;
  }
  if (btn) btn.classList.add('avatar-filled');
  if (isImageAvatar(avatar)) {
    el.textContent = '';
    const img = document.createElement('img');
    img.src = avatar; img.alt = 'avatar';
    img.className = 'avatar-btn-preview';
    el.appendChild(img);
  } else {
    el.textContent = avatar;
  }
}

window.openProfileScreen = function() {
  if (!currentUser) { openAccountOverlay('login'); return; }
  const email = currentUser.email || '';

  const avatar = getSavedAvatar();
  const avatarEl = document.getElementById('profile-avatar');
  setAvatarEl(avatarEl, avatar || email.charAt(0).toUpperCase(), 90);

  const name = getSavedName();
  const nameEl = document.getElementById('profile-name');
  nameEl.textContent = name || email.split('@')[0] || 'User';

  applyProfileRingColor();

  updateProfileTitle();

  updateProfileTrophy();
  updateShowAwardsUI(getShowAwards() ? 'yes' : 'no');
  updateShowStatsUI(getShowStats() ? 'yes' : 'no');
  if (window.renderProfileStats) window.renderProfileStats(); // play-log.js

  showScreen('profile');
};

// Reflects sign-in state on the home screen's account button
export function updateAccountButtonUI() {
  const btn = document.getElementById('account-btn');
  if (!btn) return;
  if (currentUser) {
    const name = getSavedName();
    const initial = (currentUser.email || '?').charAt(0).toUpperCase();
    btn.textContent = t('hey') + ' ' + (name || initial) + '!';
    btn.onclick = () => openProfileScreen();
  } else {
    btn.textContent = t('login');
    btn.onclick = () => openAccountOverlay('login');
  }
  // Host Preset Room pulls the user's saved presets — guests get a login nudge
  const presetBtn = document.getElementById('host-preset-room-btn');
  if (presetBtn) presetBtn.style.display = '';
}


// Setters so other modules can update this module's state
export function set_roomAvatarSelection(v) { return (roomAvatarSelection = v); }
