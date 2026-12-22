// keyboard.js — Custom on-screen keyboard + caret
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { haptic } from './haptics.js';
import { createStep, joinStep } from './main.js';

// ── CUSTOM KEYBOARD (all text fields on phones) ──
// On phones the native keyboard is suppressed (readonly + inputmode=none)
// and typing happens on the key grid: inline grids on Step 1 screens,
// a fixed bottom panel for every other overlay/menu field.
//
// v559: text fields are moving to the phone's own keyboard (accents, other
// languages, autocorrect, dictation); numbers keep this one, as a number pad.
// Fields in PHONE_KB_IDS use the phone's keyboard. keyboard-space.js keeps the
// screen visible above it. To go back to the app's letter keyboard for them set
// USE_PHONE_KEYBOARD = false, or localStorage.sk_own_keyboard = '1' on one phone.
const USE_PHONE_KEYBOARD = true;
const PHONE_KB_IDS = ['host-name', 'join-name'];
const phoneKbOn = (() => {
  if (!USE_PHONE_KEYBOARD) return false;
  try { return localStorage.getItem('sk_own_keyboard') !== '1'; } catch { return true; }
})();
const usesPhoneKb = (id) => phoneKbOn && PHONE_KB_IDS.includes(id);
const KB_OVERLAY_IDS = ['collection-search', 'collection-db-input',
  'ce-name', 'ce-min', 'ce-max', 'ce-time', 'ce-notes',
  'preferred-name-input', 'edit-profile-name-input', 'standin-name',
  'voice-preset-name', 'voice-preset-player-name',
  'game-notes-textarea', 'friends-add-input', 'st-name-input',
  'rng-min', 'rng-max', 'cd-min', 'cd-sec', 'picker-names',
  'picker-pick-count', 'picker-team-count', 'poison-hp-input',
  'app-dialog-input', 'timer-countdown-min', 'timer-countdown-sec'];
const KB_DYNAMIC_PREFIXES = ['st-amt-', 'vp-score-', 'vp-round-score-'];
const KB_NUM_IDS = ['join-code'];
const KB_NUM_PREFIXES = ['vp-score-', 'vp-round-score-'];
const CUSTOM_KB_KEY = 'sk_custom_kb';
let kbShift = false;
let kbSyms = false;
let kbActiveInput = null;
let kbActiveCtx = null;
const KB_ALPHA_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const KB_SYM_ROWS = ['1234567890', '-/:;()$&@', '.,?!\'"_*'];
function kbDeviceAllowed() {
  // Custom keyboard is a phone feature — PCs keep native typing.
  // Touchscreen laptops stay native too (they have a physical keyboard).
  const ua = navigator.userAgent || '';
  const hasTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  return hasTouch && isMobile;
}
export function isCustomKbEnabled() {
  return kbDeviceAllowed(); // custom keyboard is the default on phones
}
function setCustomKbEnabled(on) {
  try { localStorage.setItem(CUSTOM_KB_KEY, on ? '1' : '0'); } catch {}
  applyCustomKbMode();
}
window.toggleCustomKb = function() {
  setCustomKbEnabled(!isCustomKbEnabled());
  haptic(10);
};
function updateKbToggleBtn() {
  const btn = document.getElementById('kb-toggle-btn');
  if (!btn) return;
  const on = isCustomKbEnabled();
  btn.innerHTML = '⌨️ <span style="font-weight:800;">' + (on ? 'ON' : 'OFF') + '</span>';
  btn.style.borderColor = on ? 'var(--accent)' : 'var(--border)';
  btn.style.color = on ? 'var(--text)' : 'var(--muted)';
}
export function applyCustomKbMode() {
  const on = isCustomKbEnabled();
  document.body.classList.toggle('kb-native', phoneKbOn);
  if (phoneKbOn) PHONE_KB_IDS.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    // A name: capital first letter, no spelling "fixes", a Done key
    Object.entries({ autocapitalize: 'words', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done' }).forEach(([k, v]) => el.setAttribute(k, v));
  });
  ['host-name', 'join-name', 'join-code'].concat(KB_OVERLAY_IDS).forEach((id) => {
    const el = document.getElementById(id);
    if (!el || usesPhoneKb(id)) return;
    // readonly + inputmode=none keeps every phone keyboard shut (including
    // third-party ones that ignore inputmode); a custom caret is drawn instead
    if (on) { el.setAttribute('readonly', 'readonly'); el.setAttribute('inputmode', 'none'); }
    else { el.removeAttribute('readonly'); el.removeAttribute('inputmode'); }
  });
  updateKbToggleBtn();
  if (kbActiveInput) { try { kbActiveInput.blur(); } catch {} }
  kbActiveInput = null;
  kbActiveCtx = null;
  syncKbStaging();
}
function showKb(ctx) {
  const box = document.getElementById(ctx + '-kb');
  if (!box) return;
  box._kbState = 'shown';
  try { box.getAnimations().forEach((a) => { try { a.cancel(); } catch {} }); } catch {}
  box.style.display = 'block';
  box.style.visibility = 'visible';
  // Rise-and-grow pop, same motion language as the Step cards
  try {
    box.animate(
      [{ transform: 'translateY(2rem) scale(0.95)', opacity: '0' }, { transform: 'translateY(0) scale(1)', opacity: '1' }],
      { duration: 220, easing: 'ease-out' }
    );
  } catch {}
}
function hideKb(ctx) {
  kbStopRepeat();
  kbCaretHide();
  if (kbActiveCtx === ctx) { kbActiveInput = null; kbActiveCtx = null; }
  const box = document.getElementById(ctx + '-kb');
  if (!box) return;
  const applyEndState = () => {
    box._kbState = 'hidden';
    // Restage (keep the reserved space so the card never moves) or hide fully
    if (kbShouldStage(ctx)) { box.style.display = 'block'; box.style.visibility = 'hidden'; }
    else { box.style.display = 'none'; box.style.visibility = ''; }
  };
  const finish = () => {
    if (box._kbState !== 'hiding') return;
    applyEndState();
  };
  if (box._kbState !== 'shown') { applyEndState(); return; }
  box._kbState = 'hiding';
  // Reverse of the entrance: sink and fade out
  try {
    const anim = box.animate(
      [{ transform: 'translateY(0) scale(1)', opacity: '1' }, { transform: 'translateY(2rem) scale(0.95)', opacity: '0' }],
      { duration: 180, easing: 'ease-in' }
    );
    anim.onfinish = finish;
    setTimeout(finish, 250); // fallback if finish never fires
  } catch { finish(); }
}
// Step number, TDZ-safe (syncKbStaging also runs during boot before these lets exist)
function kbStepOf(ctx) {
  try {
    if (ctx === 'create') return (typeof createStep === 'undefined') ? 1 : createStep;
    return (typeof joinStep === 'undefined') ? 1 : joinStep;
  } catch { return 1; }
}
function kbShouldStage(ctx) {
  if (!isCustomKbEnabled()) return false;
  if (ctx !== 'create' && ctx !== 'join') return false;
  const screen = document.getElementById(ctx === 'create' ? 'screen-create' : 'screen-join');
  if (!screen || !screen.classList.contains('active')) return false;
  // Join uses the keyboard on Step 1 (name) and Step 2 (room code)
  if (ctx === 'join') return (kbStepOf(ctx) === 1 && !usesPhoneKb('join-name')) || kbStepOf(ctx) === 2;
  return kbStepOf(ctx) === 1 && !usesPhoneKb('host-name');
}
// Reserve the keyboard's space on Step 1 (invisible) so tapping the field
// only fades the keys in — the card never moves. Also collapses the flex
// gap so the keyboard sits right under the card. Steps 2/3 untouched.
export function syncKbStaging() {
  [['create', 'create-cards-area'], ['join', 'join-cards-area']].forEach(([ctx, areaId]) => {
    const box = document.getElementById(ctx + '-kb');
    const area = document.getElementById(areaId);
    const stage = kbShouldStage(ctx);
    // Bottom-pack the Step 1 card right above the keyboard while staged
    if (area) area.style.justifyContent = stage ? 'flex-end' : '';
    if (!box || kbActiveCtx === ctx) return;
    box.classList.remove('kb-enter');
    if (stage) { box.style.display = 'block'; box.style.visibility = 'hidden'; }
    else { box.style.display = 'none'; box.style.visibility = ''; }
  });
}
function kbInputBlurred(ctx) {
  setTimeout(() => {
    const box = document.getElementById(ctx + '-kb');
    const ae = document.activeElement;
    if (box && ae && box.contains(ae)) {
      if (kbActiveInput) { try { kbActiveInput.focus({ preventScroll: true }); } catch { try { kbActiveInput.focus(); } catch {} } }
      return;
    }
    hideKb(ctx);
  }, 60);
}
function kbEsc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
function kbKeyHTML(label, key, cls) {
  return '<button type="button" tabindex="-1" class="kb-key' + (cls ? ' ' + cls : '') + '" data-k="' + kbEsc(key) + '" onpointerdown="event.preventDefault()">' + label + '</button>';
}
function kbActHTML(label, act, cls) {
  return '<button type="button" tabindex="-1" class="kb-key' + (cls ? ' ' + cls : '') + '" data-act="' + act + '" onpointerdown="event.preventDefault()">' + label + '</button>';
}
function kbIsNumField() {
  if (!kbActiveInput || !kbActiveInput.id) return false;
  if (KB_NUM_IDS.indexOf(kbActiveInput.id) !== -1) return true;
  return KB_NUM_PREFIXES.some((p) => kbActiveInput.id.indexOf(p) === 0);
}
export function renderKb() {
  [['create'], ['join'], ['overlay']].forEach(([ctx]) => {
    const box = document.getElementById(ctx + '-kb');
    if (!box) return;
    let html = '';
    // The Join step 2 space is held before the code field is tapped: draw its pad already
    const pad = !kbSyms && (kbActiveInput ? kbIsNumField() : ctx === 'join' && phoneKbOn);
    box.classList.toggle('kb-pad', pad);
    if (pad) {
      // Number layout for room-code / score fields: same 4-row space as alpha
      const digits = '123456789';
      html += '<div class="custom-kb-row">' + digits.slice(0, 3).split('').map((ch) => kbKeyHTML(ch, ch)).join('') + '</div>';
      html += '<div class="custom-kb-row">' + digits.slice(3, 6).split('').map((ch) => kbKeyHTML(ch, ch)).join('') + '</div>';
      html += '<div class="custom-kb-row">' + digits.slice(6, 9).split('').map((ch) => kbKeyHTML(ch, ch)).join('') + '</div>';
      html += '<div class="custom-kb-row">' + kbActHTML('<svg role="img" aria-label="Delete" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5h11a1.5 1.5 0 011.5 1.5v11A1.5 1.5 0 0120 19H9l-6.5-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/></svg>', 'back') + kbKeyHTML('0', '0') + kbActHTML('Done', 'done') + '</div>';
    } else if (!kbSyms) {
      html += '<div class="custom-kb-row">' + KB_ALPHA_ROWS[0].split('').map((ch) => kbKeyHTML(kbShift ? ch.toUpperCase() : ch, ch)).join('') + '</div>';
      html += '<div class="custom-kb-row">' + KB_ALPHA_ROWS[1].split('').map((ch) => kbKeyHTML(kbShift ? ch.toUpperCase() : ch, ch)).join('') + '</div>';
      html += '<div class="custom-kb-row">' + kbActHTML('⇧', 'shift', 'kb-wide' + (kbShift ? ' kb-on' : '')) + KB_ALPHA_ROWS[2].split('').map((ch) => kbKeyHTML(kbShift ? ch.toUpperCase() : ch, ch)).join('') + kbActHTML('⌫', 'back', 'kb-wide') + '</div>';
      html += '<div class="custom-kb-row">' + kbActHTML('123', 'syms', 'kb-wide') + kbKeyHTML('&nbsp;', ' ', 'kb-space') + kbActHTML('⏎', 'enter', 'kb-wide') + kbActHTML('Done', 'done', 'kb-wide') + '</div>';
    } else {
      html += '<div class="custom-kb-row">' + KB_SYM_ROWS[0].split('').map((ch) => kbKeyHTML(kbEsc(ch), ch)).join('') + '</div>';
      html += '<div class="custom-kb-row">' + KB_SYM_ROWS[1].split('').map((ch) => kbKeyHTML(kbEsc(ch), ch)).join('') + '</div>';
      html += '<div class="custom-kb-row">' + kbActHTML('ABC', 'syms', 'kb-wide') + KB_SYM_ROWS[2].split('').map((ch) => kbKeyHTML(kbEsc(ch), ch)).join('') + kbActHTML('⌫', 'back', 'kb-wide') + '</div>';
      html += '<div class="custom-kb-row">' + kbActHTML('ABC', 'syms', 'kb-wide') + kbKeyHTML('&nbsp;', ' ', 'kb-space') + kbActHTML('⏎', 'enter', 'kb-wide') + kbActHTML('Done', 'done', 'kb-wide') + '</div>';
    }
    box.innerHTML = html;
    // Pointer-event activation only (no click handlers): with touchstart
    // cancelled below, iOS never synthesizes click — and on mouse, pointerup
    // covers activation without double-firing.
    box.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('pointerup', (ev) => { ev.preventDefault(); kbPress(b.getAttribute('data-k')); }));
    box.querySelectorAll('[data-act]').forEach((b) => {
      const a = b.getAttribute('data-act');
      if (a === 'back') {
        // Single delete on tap; keep deleting while held
        b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); kbBackspace(); kbStartRepeat(); });
        b.addEventListener('pointerup', kbStopRepeat);
        b.addEventListener('pointercancel', kbStopRepeat);
        b.addEventListener('pointerleave', kbStopRepeat);
        return;
      }
      b.addEventListener('pointerup', (ev) => {
        ev.preventDefault();
        if (a === 'shift') kbShiftToggle();
        else if (a === 'syms') kbSymsToggle();
        else if (a === 'enter') kbEnter();
        else if (a === 'done') kbDone();
      });
    });
  });
}
function kbInsert(ch) {
  const el = kbActiveInput;
  if (!el) return;
  const max = el.maxLength > 0 ? el.maxLength : 20;
  let s = el.selectionStart, e = el.selectionEnd;
  if (s == null) { s = e = el.value.length; }
  const v = el.value.slice(0, s) + ch + el.value.slice(e);
  if (v.length > max) return;
  el.value = v;
  const pos = s + ch.length;
  try { el.setSelectionRange(pos, pos); } catch {}
  el.dispatchEvent(new Event('input', { bubbles: true }));
  kbCaretUpdate();
}
let kbRepeatTimer = null;
let kbRepeatDelay = null;
function kbStopRepeat() {
  if (kbRepeatDelay) { clearTimeout(kbRepeatDelay); kbRepeatDelay = null; }
  if (kbRepeatTimer) { clearInterval(kbRepeatTimer); kbRepeatTimer = null; }
}
function kbStartRepeat() {
  kbStopRepeat();
  kbRepeatDelay = setTimeout(() => {
    kbRepeatTimer = setInterval(() => { kbBackspace(); }, 80);
  }, 400);
}
function kbBackspace() {
  const el = kbActiveInput;
  if (!el || !el.value) return;
  let s = el.selectionStart, e = el.selectionEnd;
  if (s == null) { s = e = el.value.length; }
  if (s !== e) {
    el.value = el.value.slice(0, s) + el.value.slice(e);
    try { el.setSelectionRange(s, s); } catch {}
  } else if (s > 0) {
    el.value = el.value.slice(0, s - 1) + el.value.slice(s);
    try { el.setSelectionRange(s - 1, s - 1); } catch {}
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  haptic(5);
  kbCaretUpdate();
}
// ── CUSTOM CARET (readonly fields hide the native caret, so draw our own)
const _caretCtx = document.createElement('canvas').getContext('2d');
(function initKbCaret() {
  if (document.getElementById('kb-fake-caret')) return;
  const c = document.createElement('div');
  c.id = 'kb-fake-caret';
  c.style.cssText = 'display:none;position:fixed;width:2px;pointer-events:none;z-index:9999;background:var(--accent-light);border-radius:1px;';
  document.body.appendChild(c);
})();
function kbCaretHide() {
  const c = document.getElementById('kb-fake-caret');
  if (c) c.style.display = 'none';
}
// Mirror-div caret positioning for multiline fields: measures the exact
// rendered position (including wrapped lines), which canvas measuring can't.
let _kbMirror = null;
function kbCaretMirrorPos(el, s) {
  const cs = getComputedStyle(el);
  if (!_kbMirror) {
    _kbMirror = document.createElement('div');
    _kbMirror.style.cssText = 'position:absolute;top:0;left:0;visibility:hidden;pointer-events:none;white-space:pre-wrap;word-wrap:break-word;overflow:hidden;';
    document.body.appendChild(_kbMirror);
  }
  const m = _kbMirror;
  const st = m.style;
  st.width = el.clientWidth + 'px';
  st.font = cs.fontStyle + ' ' + cs.fontVariant + ' ' + cs.fontWeight + ' ' + cs.fontSize + '/' + cs.lineHeight + ' ' + cs.fontFamily;
  st.letterSpacing = cs.letterSpacing;
  st.lineHeight = cs.lineHeight;
  st.padding = cs.paddingTop + ' ' + cs.paddingRight + ' ' + cs.paddingBottom + ' ' + cs.paddingLeft;
  st.border = '0';
  m.textContent = '';
  const pre = document.createElement('span');
  pre.textContent = (el.value || '').slice(0, s);
  const mark = document.createElement('span');
  mark.textContent = '​';
  m.appendChild(pre);
  m.appendChild(mark);
  const r = el.getBoundingClientRect();
  const borderL = parseFloat(cs.borderLeftWidth) || 0;
  const borderT = parseFloat(cs.borderTopWidth) || 0;
  const fs = parseFloat(cs.fontSize) || 16;
  return {
    x: r.left + borderL + mark.offsetLeft - (el.scrollLeft || 0),
    y: r.top + borderT + mark.offsetTop - (el.scrollTop || 0),
    h: mark.offsetHeight || fs
  };
}
function kbCaretUpdate() {
  const el = kbActiveInput;
  const caret = document.getElementById('kb-fake-caret');
  if (caret) caret.style.display = 'none';
  if (!el) return;
  // Keep the native caret at the insertion point.
  try { el.focus(); } catch {}
  return;
  const s = el.selectionStart, e = el.selectionEnd;
  // Only show for a collapsed caret on the focused field; native highlight covers ranges
  if (s == null || s !== e || document.activeElement !== el) { caret.style.display = 'none'; return; }
  try {
    const cs = getComputedStyle(el);
    _caretCtx.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    let ls = parseFloat(cs.letterSpacing);
    if (isNaN(ls)) ls = 0;
    const val = el.value || '';
    const isTA = el.tagName === 'TEXTAREA';
    // Multiline fields measure only the caret's own line; single-line
    // fields measure from the start as before.
    const lineStart = isTA ? val.lastIndexOf('\n', s - 1) + 1 : 0;
    const preSeg = val.slice(lineStart, s);
    const preW = _caretCtx.measureText(preSeg).width + ls * preSeg.length;
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    const fs = parseFloat(cs.fontSize) || 16;
    const r = el.getBoundingClientRect();
    const borderL = parseFloat(cs.borderLeftWidth) || 0;
    let top;
    if (isTA) {
      // Mirror-div positioning: exact even with wrapped lines
      const p = kbCaretMirrorPos(el, s);
      caret.style.height = (p.h * 1.1) + 'px';
      caret.style.left = p.x + 'px';
      caret.style.top = p.y + 'px';
      caret.style.display = 'block';
      return;
    } else {
      top = r.top + (r.height - fs * 1.25) / 2;
    }
    let x = padL + preW;
    if (!isTA && cs.textAlign === 'center') {
      const fullW = _caretCtx.measureText(val).width + ls * val.length;
      const avail = el.clientWidth - padL - padR;
      x = padL + Math.max(0, (avail - fullW) / 2) + preW;
    } else if (!isTA && cs.textAlign === 'right') {
      const fullW = _caretCtx.measureText(val).width + ls * val.length;
      const avail = el.clientWidth - padL - padR;
      x = padL + Math.max(0, avail - fullW) + preW;
    }
    x -= (el.scrollLeft || 0);
    caret.style.height = (fs * 1.25) + 'px';
    caret.style.left = (r.left + borderL + x) + 'px';
    caret.style.top = (r.top + (r.height - fs * 1.25) / 2) + 'px';
    caret.style.display = 'block';
  } catch { caret.style.display = 'none'; }
}
function kbPress(ch) {
  if (kbShift && /^[a-z]$/.test(ch)) { ch = ch.toUpperCase(); kbShift = false; renderKb(); }
  kbInsert(ch);
  haptic(5);
  // Sentence case: next letter after a space starts capitalized
  if (ch === ' ' && !kbShift) { kbShift = true; renderKb(); }
}
function kbShiftToggle() {
  kbShift = !kbShift;
  kbSyms = false;
  renderKb();
  haptic(5);
}
function kbSymsToggle() {
  kbSyms = !kbSyms;
  kbShift = false;
  renderKb();
  haptic(5);
}
function kbEnter() {
  const el = kbActiveInput;
  if (el && el.tagName === 'TEXTAREA') {
    kbInsert('\n');
    haptic(5);
    // Sentence case: capitalize the next letter on the new line
    if (!kbShift) { kbShift = true; renderKb(); }
  } else {
    kbDone();
  }
}
function kbDone() {
  kbStopRepeat();
  // Single dismiss path via blur so the shrink animation always plays;
  // calling hideKb here too would race the blur timer and cut it short.
  if (kbActiveInput) { try { kbActiveInput.blur(); } catch {} }
  else if (kbActiveCtx) hideKb(kbActiveCtx);
  haptic(5);
}
function kbCtxFor(el) {
  if (!el || !el.id || usesPhoneKb(el.id)) return null;
  if (el.id === 'host-name') return 'create';
  if (el.id === 'join-name' || el.id === 'join-code') return 'join';
  if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return null;
  if (KB_OVERLAY_IDS.indexOf(el.id) !== -1) return 'overlay';
  if (el.tagName === 'INPUT' && KB_DYNAMIC_PREFIXES.some(p => el.id.indexOf(p) === 0)) return 'overlay';
  return null;
}
document.addEventListener('focusin', (e) => {
  const ctx = kbCtxFor(e.target);
  if (!ctx || !isCustomKbEnabled()) return;
  const el = e.target;
  kbActiveInput = el;
  kbActiveCtx = ctx;
  // Auto-caps like a native keyboard: shift on for a fresh field
  kbShift = (el.id !== 'join-code' && el.value.length === 0);
  kbSyms = false;
  renderKb();
  showKb(ctx);
  setTimeout(kbCaretUpdate, 60);
});
document.addEventListener('focusout', (e) => {
  const ctx = kbCtxFor(e.target);
  if (ctx) kbInputBlurred(ctx);
});
['click', 'scroll', 'select'].forEach((ev) => document.addEventListener(ev, (e) => { if (kbCtxFor(e.target)) kbCaretUpdate(); }, true));
document.addEventListener('touchend', (e) => { if (kbCtxFor(e.target)) setTimeout(kbCaretUpdate, 60); }, true);
// Cancel touchstart on the keyboard so iOS never shifts focus (which would
// blur the field and dismiss the keyboard); pointer events still fire.
['create-kb', 'join-kb'].forEach((bid) => {
  const box = document.getElementById(bid);
  if (box) box.addEventListener('touchstart', (ev) => { ev.preventDefault(); }, { passive: false });
});
window.addEventListener('pointerup', kbStopRepeat);
window.addEventListener('pointercancel', kbStopRepeat);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', kbCaretUpdate);
  window.visualViewport.addEventListener('scroll', kbCaretUpdate);
}
