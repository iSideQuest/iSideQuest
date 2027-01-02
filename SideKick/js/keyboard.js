// keyboard.js — the app's own number pad (v587).
// Text is typed on the phone's keyboard everywhere (accents, other languages, emoji, dictation).
// This pad is only for fields that take a number: fieldKind() lists them. On phones those fields
// are readonly with inputmode=none, which keeps the phone's keyboard shut, and the pad types into
// them. Computers type normally. The Join Room code has its pad inside the screen (#join-kb),
// every other field gets it at the bottom (#overlay-kb). keyboard-space.js keeps the field and
// its pop-up in the space above either keyboard.
import { haptic } from './haptics.js';
import { joinStep } from './main.js';

// Number fields. neg: can go below zero (gets a ± key). edit: what is there is corrected digit by
// digit; otherwise the first key replaces it (it is shown selected).
const NUM = { 'join-code': { edit: true }, 'ed-upc': { edit: true, max: 14 }, 'rv-goal': { max: 2 },
  'rng-min': { neg: true }, 'rng-max': { neg: true }, 'cd-min': {}, 'cd-sec': {},
  'picker-pick-count': {}, 'picker-team-count': {}, 'timer-countdown-min': {}, 'timer-countdown-sec': {},
  'ce-min': {}, 'ce-max': {}, 'lg-h': { max: 2 }, 'lg-m': { max: 2 }, 'pl-h': { max: 2 }, 'pl-m': { max: 2 } };
const NUM_PREFIXES = [['st-amt-', { neg: true }], ['vp-score-', { edit: true }], ['vp-round-score-', { edit: true }], ['cs-start-', { max: 3 }], ['tl-n-', { max: 3 }]];
function fieldKind(el) {
  if (!el || el.tagName !== 'INPUT') return null;
  if (NUM[el.id]) return NUM[el.id];
  const p = NUM_PREFIXES.find(([x]) => el.id.startsWith(x));
  if (p) return p[1];
  if (el.dataset.f === 's.init') return { neg: true, max: 2 }; // Roleplaying: initiative
  if ((el.name === 'minPlayers' || el.name === 'maxPlayers') && el.closest('#review-screen')) return { max: 2 };
  return null;
}
// Phones and tablets. Touchscreen laptops have real keys
const padDevice = (() => {
  const touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  return touch && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
})();
export function isCustomKbEnabled() { return padDevice; }

let field = null, ctx = null; // the field being typed in, and which pad ('join' or 'overlay')
let fresh = false;            // the next digit replaces what is there
let minus = false;            // ± pressed before any digit
let before = '';
const boxOf = c => document.getElementById(c + '-kb');
const ctxFor = el => (!padDevice || !fieldKind(el) ? null : el.id === 'join-code' ? 'join' : 'overlay');
function prepare(el) { if (!el.readOnly || el.inputMode !== 'none') { el.readOnly = true; el.setAttribute('inputmode', 'none'); } }

export function applyCustomKbMode() {
  document.body.classList.add('kb-native');
  if (padDevice) document.querySelectorAll('input').forEach(el => { if (fieldKind(el)) prepare(el); });
  // What kind of text each field takes, so the phone's keyboard helps the right way
  const name = { autocapitalize: 'words', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done' };
  const code = { autocapitalize: 'characters', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done' };
  const notes = { autocapitalize: 'sentences' };
  const list = { autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false' };
  Object.entries({ 'host-name': name, 'join-name': name, 'standin-name': name, 'preferred-name-input': name, 'edit-profile-name-input': name,
    'voice-preset-name': name, 'voice-preset-player-name': name, 'st-name-input': name, 'app-dialog-input': name, 'ce-name': name,
    'friends-add-input': code, 'picker-names': list, 'game-notes-textarea': notes, 'ce-notes': notes,
  }).forEach(([id, attrs]) => { const el = document.getElementById(id); if (el) Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v)); });
  syncKbStaging();
}

// ── Showing and hiding ──
function joinStaged() { // Join Room, step 2: the pad's space is held before the code is tapped, so nothing moves
  let step = 1;
  try { step = joinStep; } catch {} // main.js may still be loading
  const s = document.getElementById('screen-join');
  return padDevice && step === 2 && !!s && s.classList.contains('active');
}
function rest(c) {
  const box = boxOf(c); if (!box) return;
  const hold = c === 'join' && joinStaged();
  box.style.display = hold ? 'block' : 'none';
  box.style.visibility = hold ? 'hidden' : '';
}
export function syncKbStaging() {
  const area = document.getElementById('join-cards-area');
  if (area) area.style.justifyContent = joinStaged() ? 'flex-end' : '';
  if (ctx !== 'join') rest('join');
}
function show(c) {
  const box = boxOf(c); if (!box) return;
  try { box.getAnimations().forEach(a => a.cancel()); } catch {}
  box.style.display = 'block'; box.style.visibility = 'visible';
  try { box.animate([{ transform: 'translateY(2rem)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' }); } catch {}
  window.dispatchEvent(new CustomEvent('sk-pad', { detail: { open: true } }));
}
function hide() {
  stopRepeat();
  const c = ctx, f = field;
  field = ctx = null; minus = false;
  if (!c) return;
  rest(c);
  // Typing from a script never fires 'change'; some screens save on it
  if (f && f.isConnected && f.value !== before) f.dispatchEvent(new Event('change', { bubbles: true }));
  window.dispatchEvent(new CustomEvent('sk-pad', { detail: { open: false } }));
}

// ── The keys ──
const DEL = '<svg role="img" aria-label="Delete" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/></svg>';
export function renderKb() {
  ['join', 'overlay'].forEach(c => {
    const box = boxOf(c); if (!box) return;
    const k = (field && c === ctx && fieldKind(field)) || {};
    const key = (label, act) => '<button type="button" tabindex="-1" class="kb-key" data-k="' + act + '"' + (act === 'sign' ? ' aria-label="Plus or minus"' : '') + '>' + label + '</button>';
    const row = keys => '<div class="custom-kb-row">' + keys.join('') + '</div>';
    box.classList.add('kb-pad');
    box.innerHTML = ['123', '456', '789'].map(r => row([...r].map(d => key(d, d)))).join('')
      + row([...(k.neg ? [key('±', 'sign')] : []), key(DEL, 'back'), key('0', '0'), key('Done', 'done')]);
  });
}
['join', 'overlay'].forEach(c => {
  const box = boxOf(c); if (!box) return;
  // The field keeps the focus while the pad is tapped (iPhone would move it on touchstart)
  box.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  box.addEventListener('mousedown', e => e.preventDefault());
  box.addEventListener('pointerdown', e => {
    e.preventDefault();
    const b = e.target.closest('[data-k]'); if (!b) return;
    if (b.dataset.k === 'back') { erase(); startRepeat(); }
  });
  box.addEventListener('pointerup', e => {
    const b = e.target.closest('[data-k]'), k = b && b.dataset.k; if (!k) return;
    e.preventDefault();
    if (k === 'back') return;
    if (k === 'done') { haptic(5); if (field) field.blur(); return; }
    if (k === 'sign') sign(); else digit(k);
  });
});
let wait = null, repeat = null;
function stopRepeat() { clearTimeout(wait); clearInterval(repeat); wait = repeat = null; }
function startRepeat() { stopRepeat(); wait = setTimeout(() => { repeat = setInterval(erase, 80); }, 400); }
window.addEventListener('pointerup', stopRepeat);
window.addEventListener('pointercancel', stopRepeat);

function put(v, at) {
  field.value = v;
  fresh = false;
  try { field.setSelectionRange(at, at); } catch {} // number fields have no caret position
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
function range() {
  const n = field.value.length;
  let s = null, e = null;
  try { s = field.selectionStart; e = field.selectionEnd; } catch {}
  return s == null ? [n, n] : [s, e];
}
function digit(d) {
  if (!field) return;
  haptic(5);
  const k = fieldKind(field) || {}, max = k.max || (field.maxLength > 0 ? field.maxLength : 9);
  const [s, e] = fresh ? [0, field.value.length] : range();
  let v = field.value.slice(0, s) + d + field.value.slice(e);
  if (minus) { v = '-' + v; minus = false; paintSign(); }
  if (v.replace('-', '').length > max) return;
  put(v, s + 1 + (v.startsWith('-') && !field.value.startsWith('-') ? 1 : 0));
}
function erase() {
  if (!field) return stopRepeat();
  if (minus) { minus = false; paintSign(); }
  if (!field.value) return;
  haptic(5);
  const [s, e] = fresh ? [0, field.value.length] : range();
  if (s !== e) return put(field.value.slice(0, s) + field.value.slice(e), s);
  if (s > 0) { const v = field.value.slice(0, s - 1) + field.value.slice(s); put(v === '-' ? '' : v, s - 1); }
}
// ± flips the number, or makes the next one negative if there is none yet
function sign() {
  if (!field) return;
  haptic(5);
  const v = field.value;
  if (v && Number(v) !== 0) { put(v.startsWith('-') ? v.slice(1) : '-' + v, v.length + 1); return; }
  if (v) put('', 0);
  minus = !minus; paintSign();
}
function paintSign() { const b = ctx && boxOf(ctx) && boxOf(ctx).querySelector('[data-k="sign"]'); if (b) b.classList.toggle('on', minus); }

// ── Which field ──
// Screens draw some of these fields later: get them ready as the finger lands, before the focus
document.addEventListener('pointerdown', e => { const el = e.target; if (ctxFor(el)) prepare(el); }, true);
document.addEventListener('focusin', e => {
  const el = e.target, c = ctxFor(el);
  if (!c) return;
  prepare(el);
  const same = field && field.id && field.id === el.id; // drawn again while typing
  if (ctx && ctx !== c) rest(ctx);
  const was = ctx;
  field = el; ctx = c;
  if (same) return;
  before = el.value; minus = false;
  fresh = !fieldKind(el).edit && el.value !== '';
  renderKb();
  if (was === c) window.dispatchEvent(new CustomEvent('sk-pad', { detail: { open: true } })); else show(c);
  if (fresh) setTimeout(() => { if (field === el && fresh) try { el.select(); } catch {} }, 30);
});
document.addEventListener('focusout', e => {
  const el = e.target;
  if (!ctxFor(el)) return;
  setTimeout(() => {
    if (document.activeElement === field && field === el) return; // the focus came straight back
    if (field === el) hide();
    else if (el.isConnected) el.dispatchEvent(new Event('change', { bubbles: true })); // moved on to another number
  }, 60);
});
// Its screen was drawn again or closed under it (keyboard-space.js asks after each tap)
window.addEventListener('sk-pad-check', () => { if (field && (!field.isConnected || document.activeElement !== field)) hide(); });
