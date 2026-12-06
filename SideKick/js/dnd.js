// dnd.js — D&D turn components
// Extracted from the main script. Shared state and helpers come from ./main.js.


// ── D&D TURN COMPONENTS ──────────────────────
const DND_CELLS = ['movement','action','bonus','object'];

window.showDndOverlay = function() {
  // Reset all cells to green (unused)
  DND_CELLS.forEach(id => {
    const el = document.getElementById('dnd-' + id);
    if (el) el.classList.remove('used');
  });
  const overlay = document.getElementById('dnd-overlay');
  if (overlay) overlay.style.display = '';
  const confirm = document.getElementById('dnd-confirm-overlay');
  if (confirm) confirm.style.display = 'none';
};

window.dndToggle = function(id) {
  const el = document.getElementById('dnd-' + id);
  if (!el) return;
  el.classList.toggle('used');
  // Check if all 4 are used
  const allUsed = DND_CELLS.every(k => document.getElementById('dnd-' + k)?.classList.contains('used'));
  if (allUsed) {
    // Show confirmation dialog
    const confirm = document.getElementById('dnd-confirm-overlay');
    if (confirm) confirm.style.display = 'flex';
  }
};

window.dndConfirmNo = function() {
  // Dismiss confirm, go back to the grid
  const confirm = document.getElementById('dnd-confirm-overlay');
  if (confirm) confirm.style.display = 'none';
};

window.dndConfirmYes = function() {
  // Hide both overlays — player is done, normal pass turn screen shows
  const overlay = document.getElementById('dnd-overlay');
  const confirm = document.getElementById('dnd-confirm-overlay');
  if (overlay) overlay.style.display = 'none';
  if (confirm) confirm.style.display = 'none';
};
