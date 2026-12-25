// dialog.js — Reusable dialog system
// Extracted from the main script. Shared state and helpers come from ./main.js.


// ── REUSABLE DIALOG SYSTEM ───────────────────────
let appDialogResolve = null;
let appDialogType = 'alert';
window.appDialogResolve = function(val) {
  const overlay = document.getElementById('app-dialog-overlay');
  if (overlay) overlay.classList.remove('show');
  if (appDialogResolve) {
    let out = val;
    if (appDialogType === 'prompt' || appDialogType === 'password') {
      const input = document.getElementById('app-dialog-input');
      out = val ? (input ? input.value : '') : null;
    }
    appDialogResolve(out);
    appDialogResolve = null;
  }
};

// v574: pop-ups in the card style. Pass an options object for a title, an icon and button words:
//   showConfirm('Everyone goes back to the lobby.', { title: 'Start a New Game?', ok: 'Start New Game', icon: 'plus' })
//   danger: true makes the main button red (End Game, Leave). Old calls with just a message still work.
const DLG_ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  flag: '<path d="M5 21V4M5 4h12l-2.5 4L17 12H5"/>',
  round: '<path d="M20 11a8 8 0 0 0-14-4.5L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14 4.5l2-2M20 20v-4.5h-4.5"/>',
  leave: '<path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M14 17l-5-5 5-5M9 12h12"/>', // out to the left, like the Exit button on the turn screens (v629)
  crown: '<path d="M3.5 8l4 3.5L12 5l4.5 6.5 4-3.5-1.8 10H5.3z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
};
function dlgEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// Older calls (main.js) that pass only a message get their card look here.
const LEGACY_DLG = {
  'Start a new game? All players will return to the lobby and settings can be reconfigured.': ['Everyone goes back to the lobby, and you can change the game and settings.', { title: 'Start a New Game?', ok: 'Start New Game', cancel: 'Keep Playing', icon: 'plus' }],
  'Leave this game? Everyone else keeps playing.': ['Everyone else keeps playing.', { title: 'Leave the Game?', ok: 'Leave', cancel: 'Stay', icon: 'leave', danger: true }],
  'Leave the Player Lobby?': ['You can join again with the room code.', { title: 'Leave the Room?', ok: 'Leave', cancel: 'Stay', icon: 'leave', danger: true }],
};
function showDialog(type, message, defaultVal, opts) {
  if (!opts && LEGACY_DLG[message]) { opts = LEGACY_DLG[message][1]; message = LEGACY_DLG[message][0]; }
  opts = opts || {};
  return new Promise(resolve => {
    appDialogResolve = resolve;
    appDialogType = type;
    const overlay = document.getElementById('app-dialog-overlay');
    const msgEl = document.getElementById('app-dialog-msg');
    const input = document.getElementById('app-dialog-input');
    const cancelBtn = document.getElementById('app-dialog-cancel');
    const okBtn = document.getElementById('app-dialog-ok');
    if (!overlay || !msgEl) { resolve(null); return; }
    msgEl.textContent = message || '';
    msgEl.hidden = !message;
    const box = document.getElementById('app-dialog-box');
    const head = document.getElementById('app-dialog-head');
    if (head) {
      const ic = opts.icon && DLG_ICONS[opts.icon];
      head.innerHTML = (ic ? '<span class="adl-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + ic + '</svg></span>' : '')
        + (opts.title ? '<h2 id="app-dialog-title">' + dlgEsc(opts.title) + '</h2>' : '');
      head.hidden = !ic && !opts.title;
    }
    if (box) {
      box.classList.toggle('adl-danger', !!opts.danger);
      box.classList.toggle('adl-titled', !!opts.title);
      if (opts.title) box.setAttribute('aria-labelledby', 'app-dialog-title'); else box.removeAttribute('aria-labelledby');
    }
    if (type === 'prompt' || type === 'password') {
      input.style.display = '';
      input.type = type === 'password' ? 'password' : 'text';
      input.value = defaultVal || '';
      input.focus();
    } else {
      input.style.display = 'none';
      input.type = 'text';
    }
    cancelBtn.style.display = type === 'alert' ? 'none' : '';
    cancelBtn.textContent = opts.cancel || 'Cancel';
    if (opts.ok) okBtn.textContent = opts.ok;
    else if (type === 'prompt' || type === 'password') okBtn.innerHTML = 'Continue <span class="play-tri">▶</span>';
    else okBtn.textContent = 'OK';
    overlay.classList.add('show');
    if (type === 'prompt' || type === 'password') setTimeout(() => input.focus(), 100);
  });
}
window.showAlert = function(msg, opts) { return showDialog('alert', msg, '', opts); };
window.showConfirm = function(msg, opts) { return showDialog('confirm', msg, '', opts); };
window.showPrompt = function(msg, def) { return showDialog('prompt', msg, def); };
window.showPasswordPrompt = function(msg) { return showDialog('password', msg, ''); };
