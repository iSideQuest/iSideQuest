// colors-settings.js — Player colors, color picker, settings overlay
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { _standinColor, set__standinColor, updateStandinColorBtn } from './info-overlays.js';
import { isLightColor, myColor, roomCode, set_myColor } from './main.js';

// ── SETTINGS PANEL TOGGLE ──────────────────────
export const PLAYER_COLORS = [
  { name: 'Red',        hex: '#cc0000' },
  { name: 'Orange',     hex: '#FF7900' },
  { name: 'Yellow',     hex: '#fffb05' },
  { name: 'Dark Green', hex: '#0a5d00' },
  { name: 'Mint',       hex: '#6effac' },
  { name: 'Blue',       hex: '#005ee7' },
  { name: 'Light Blue', hex: '#50b8e7' },
  { name: 'Purple',     hex: '#4c00a4' },
  { name: 'Lavender',   hex: '#cc91ff' },
  { name: 'Pink',       hex: '#ff32c3' },
  { name: 'Brown',      hex: '#542a0e' },
  { name: 'White',      hex: '#FFFFFF' },
  { name: 'Grey',       hex: '#999999' },
  { name: 'Black',      hex: '#000000' },
];

let colorPickerContext = 'host';
let tempSelectedColor = '#cc0000';

window.openColorPicker = function(context) {
  colorPickerContext = context;
  tempSelectedColor = context === 'preset' ? window._editingPresetColor : (context === 'standin' ? _standinColor : myColor);
  const grid = document.getElementById('color-grid');
  grid.innerHTML = '';
  PLAYER_COLORS.forEach(c => {
    const sw = document.createElement('div');
    sw.className = 'color-swatch' + (c.hex === tempSelectedColor ? ' selected' : '') + (isLightColor(c.hex) ? ' light-fill' : '');
    sw.style.background = c.hex;
    sw.title = c.name;
    sw.setAttribute('role', 'button');
    sw.setAttribute('tabindex', '0');
    sw.onclick = () => {
      grid.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('selected'));
      sw.classList.add('selected');
      tempSelectedColor = c.hex;
    };
    grid.appendChild(sw);
  });
  document.getElementById('color-picker-overlay').classList.add('show');
};

window.confirmColor = function() {
  if (!tempSelectedColor) {
    // Nothing picked — keep the Choose Color placeholder, never "Custom"
    if (colorPickerContext === 'preset') {
      window._editingPresetColor = '';
      window.updatePresetEditColorBtn();
    } else if (colorPickerContext === 'standin') {
      set__standinColor('');
      updateStandinColorBtn();
    } else {
      set_myColor('');
      ['host','join'].forEach(ctx => {
        const btn = document.getElementById(ctx + '-color-btn');
        const label = document.getElementById(ctx + '-color-label');
        if (btn) { btn.style.background = ''; btn.style.borderColor = ''; btn.classList.remove('light-fill'); }
        if (label) { label.textContent = 'Choose\nColor'; label.style.color = ''; }
      });
    }
    document.getElementById('color-picker-overlay').classList.remove('show');
    return;
  }
  const colorName = PLAYER_COLORS.find(c => c.hex === tempSelectedColor)?.name || 'Custom';
  const isLight = ['#FFFFFF','#ffffff','#F5F5F5','#f5f5f5','#fffb05','#6effac'].includes(tempSelectedColor);
  if (colorPickerContext === 'preset') {
    window._editingPresetColor = tempSelectedColor;
    window.updatePresetEditColorBtn();
  } else if (colorPickerContext === 'standin') {
    set__standinColor(tempSelectedColor);
    updateStandinColorBtn();
  } else {
    set_myColor(tempSelectedColor);
    ['host','join'].forEach(ctx => {
      const btn = document.getElementById(ctx + '-color-btn');
      const label  = document.getElementById(ctx + '-color-label');
      if (btn) {
        btn.style.background = myColor; btn.style.borderColor = myColor;
        btn.classList.toggle('light-fill', isLightColor(myColor));
      }
      if (label)  { label.textContent = colorName; label.style.color = isLight ? '#000' : '#fff'; }
    });
    const colorNote = document.getElementById('color-required-note');
    if (colorNote) colorNote.style.display = 'none';
  }
  document.getElementById('color-picker-overlay').classList.remove('show');
  updateJoinCollapseSummary();
};

// Close overlay on background tap
document.getElementById('color-picker-overlay').addEventListener('click', function(e) {
  if (e.target === this) this.classList.remove('show');
});
document.getElementById('edit-profile-color-overlay').addEventListener('click', function(e) {
  if (e.target === this) this.classList.remove('show');
});
window.openSettingsOverlay = function() {
  // Sync room code display
  const rc = document.getElementById('settings-overlay-room-code');
  if (rc) rc.textContent = roomCode || '----';
  document.getElementById('settings-overlay').classList.add('show');
};
window.closeSettingsOverlay = function() {
  document.getElementById('settings-overlay').classList.remove('show');
};
