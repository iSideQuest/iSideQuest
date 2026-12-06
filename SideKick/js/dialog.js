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

function showDialog(type, message, defaultVal) {
  return new Promise(resolve => {
    appDialogResolve = resolve;
    appDialogType = type;
    const overlay = document.getElementById('app-dialog-overlay');
    const msgEl = document.getElementById('app-dialog-msg');
    const input = document.getElementById('app-dialog-input');
    const cancelBtn = document.getElementById('app-dialog-cancel');
    const okBtn = document.getElementById('app-dialog-ok');
    if (!overlay || !msgEl) { resolve(null); return; }
    msgEl.textContent = message;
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
    if (type === 'prompt' || type === 'password') {
      okBtn.innerHTML = 'Continue <span class="play-tri">▶</span>';
    } else {
      okBtn.textContent = 'OK';
    }
    overlay.classList.add('show');
    if (type === 'prompt' || type === 'password') setTimeout(() => input.focus(), 100);
  });
}
window.showAlert = function(msg) { return showDialog('alert', msg); };
window.showConfirm = function(msg) { return showDialog('confirm', msg); };
window.showPrompt = function(msg, def) { return showDialog('prompt', msg, def); };
window.showPasswordPrompt = function(msg) { return showDialog('password', msg, ''); };
