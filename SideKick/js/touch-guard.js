// touch-guard.js — no browser pop-ups over the app (v590).
// Holding a finger on text, a picture or a link makes the phone's browser open
// its own menu (search with Google, open, download). SideKick never needs it.
// Fields you type in keep theirs, so Paste still works; a mouse's right-click
// is left alone. Text selection itself is turned off in css/styles.css.
let lastTouch = 0;
document.addEventListener('touchstart', () => { lastTouch = Date.now(); }, { capture: true, passive: true });
document.addEventListener('contextmenu', e => {
  const touch = e.pointerType ? e.pointerType !== 'mouse' : Date.now() - lastTouch < 3000;
  if (!touch) return;
  if (e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]')) return;
  e.preventDefault();
}, true);
