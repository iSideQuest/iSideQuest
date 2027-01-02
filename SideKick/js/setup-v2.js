// setup-v2.js — Host Room / Join Room / Preset Rooms in the Homepage look (v545)
// Re-arranges the existing markup (ids and onclick handlers stay the same, so
// main.js keeps driving the wizards) and adds:
//   • a header per screen: big title with a purple last word, a line under it
//     and a step bar (done = solid purple, current = 75 % purple, later = grey)
//   • step cards without the "Step N" heading and dots
//   • finished steps as one-line rows (✓ · summary · Edit)
//   • Join step 2: four code boxes + "Scan the QR code instead"
// Styles: css/setup-v2.css (everything is under body.sk-setup-v2).
// To switch back to the old look set USE_SETUP_V2 = false.

const USE_SETUP_V2 = true;

const tr = (key, fallback) => {
  try { const v = window.t ? window.t(key) : key; return v && v !== key ? v : fallback; } catch { return fallback; }
};
const $ = (id) => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

// Title with the last word in the accent color ("Turn <span>Direction</span>"), or what stands between two | ("Create |Your Player|")
function setTitle(node, text) {
  const s = String(text || '').trim();
  const i = s.lastIndexOf(' ');
  node.textContent = '';
  node.classList.toggle('sv2-long', s.includes('|'));
  if (s.includes('|')) {
    const [before, mid, after] = s.split('|'), acc = el('span', 'sv2-acc'); acc.textContent = mid;
    node.append(before, acc, after || '');
  } else if (i > 0) {
    node.append(s.slice(0, i) + '\u00a0');
    const acc = el('span', 'sv2-acc'); acc.textContent = s.slice(i + 1); node.append(acc);
  } else {
    const acc = el('span', 'sv2-acc'); acc.textContent = s; node.append(acc);
  }
}

function makeHead(tagKey, tagText, steps) {
  const head = el('div', 'sv2-head');
  const h1 = el('h1', 'sv2-title');
  const tag = el('p', 'sv2-tag'); tag.setAttribute('data-i18n', tagKey); tag.textContent = tr(tagKey, tagText);
  head.append(h1, tag);
  if (steps) {
    const bar = el('div', 'sv2-bar'); bar.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < steps; i++) bar.append(el('span'));
    head.append(bar);
  }
  return head;
}

// Avatar file name → "Wizard"
function avatarName(btnOrLabel) {
  const img = btnOrLabel && btnOrLabel.querySelector('img');
  const m = img && /sk-([a-z0-9-]+)\.(png|svg|webp)/i.exec(img.getAttribute('src') || '');
  return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1) : '';
}

// ── Step 1 card (Host and Join): NAME label, Color / Avatar pills ─────────
function dressPlayerCard(card, prefix) {
  const input = $(prefix + '-name');
  if (false && input && !card.querySelector('.sv2-label')) {   // v547: no NAME label (Brian)
    const lab = el('label', 'sv2-label'); lab.htmlFor = input.id; lab.setAttribute('data-i18n', 'sv2Name'); lab.textContent = tr('sv2Name', 'Name');
    input.before(lab);
  }
  ['color', 'avatar'].forEach(kind => {
    const btn = $(prefix + '-' + kind + '-btn');
    if (!btn || btn.querySelector('.sv2-pl')) return;
    btn.classList.add('sv2-pick', 'sv2-pick-' + kind);
    const label = $(prefix + '-' + kind + '-label');
    const sw = el('span', kind === 'color' ? 'sv2-sw' : 'sv2-avimg'); sw.setAttribute('aria-hidden', 'true');
    const pl = el('span', 'sv2-pl');
    const main = el('span', 'sv2-main');
    const cap = el('span', 'sv2-cap'); cap.setAttribute('data-i18n', kind === 'color' ? 'sv2Color' : 'sv2Avatar'); cap.textContent = tr(kind === 'color' ? 'sv2Color' : 'sv2Avatar', kind === 'color' ? 'Color' : 'Avatar');
    if (label) pl.append(label);
    pl.append(main, cap);
    btn.textContent = '';
    btn.append(sw, pl);
    const sync = () => syncPick(btn, kind);
    new MutationObserver(sync).observe(btn, { attributes: true, attributeFilter: ['style'] });
    if (label) new MutationObserver(sync).observe(label, { childList: true, characterData: true, subtree: true });
    sync();
  });
  // "Confirm ▶" → "Next"
  card.querySelectorAll('[data-i18n="confirm"]').forEach(b => { b.setAttribute('data-i18n', 'sv2Next'); b.innerHTML = tr('sv2Next', 'Next'); b.classList.add('sv2-next'); });
}

let syncing = false;
function syncPick(btn, kind) {
  if (syncing) return;
  syncing = true;
  try {
    const label = btn.querySelector('.sv2-pl > span[id]');
    const main = btn.querySelector('.sv2-main');
    if (kind === 'color') {
      const c = btn.style.backgroundColor || btn.style.background || '';
      const sw = btn.querySelector('.sv2-sw');
      if (sw) { sw.style.background = c || ''; sw.classList.toggle('empty', !c); }
      const txt = label ? label.textContent.replace(/\s+/g, ' ').trim() : '';
      const chosen = !!c;
      if (main) main.textContent = chosen ? txt : tr('sv2Choose', 'Choose');
      // Preset editor: the avatar sits on the player's color
      const card = btn.closest('.sv2-pcard'); if (card) card.style.setProperty('--sv2-face', c || 'transparent');
    } else {
      const img = label && label.querySelector('img');
      const box = btn.querySelector('.sv2-avimg');
      if (box) {
        box.innerHTML = '';
        if (img) { const i = el('img'); i.src = img.getAttribute('src'); i.alt = ''; box.append(i); box.classList.remove('empty'); }
        else if (label && label.textContent.trim() && !/choose/i.test(label.textContent)) { box.textContent = label.textContent.trim(); box.classList.remove('empty'); }
        else box.classList.add('empty');
      }
      const name = img ? avatarName(label) : '';
      if (main) main.textContent = img ? (name || tr('sv2Chosen', 'Chosen')) : tr('sv2Choose', 'Choose');
    }
    btn.classList.toggle('sv2-set', kind === 'color' ? !!(btn.style.backgroundColor || btn.style.background) : !!(label && label.querySelector('img')));
  } finally { syncing = false; }
}

// ── Finished steps: one line with ✓ and Edit ─────────────────────────────
function dressCollapse(btn) {
  if (!btn || btn.querySelector('.sv2-edit')) return;
  const tick = el('span', 'sv2-tick'); tick.setAttribute('aria-hidden', 'true');
  btn.prepend(tick);
  const edit = el('span', 'sv2-edit'); edit.setAttribute('data-i18n', 'sv2Edit'); edit.textContent = tr('sv2Edit', 'Edit');
  btn.append(edit);
  const row = btn.querySelector('.step-collapse-row');
  if (row && !row.querySelector('.sv2-avname')) {
    const avTxt = row.querySelector('[id$="collapse-avatar-text"]');
    const nm = el('span', 'sv2-avname step-collapse-detail');
    if (avTxt) {
      avTxt.after(nm);
      const sync = () => { const n = avatarName(avTxt); nm.textContent = n; nm.style.display = n ? '' : 'none'; };
      new MutationObserver(sync).observe(avTxt, { childList: true, subtree: true }); sync();
    }
  }
}

// Hide the old "Step N" heading + dots inside a step card
function hideOldHeading(card) {
  const dots = card.querySelector(':scope > .step-dots');
  if (!dots) return;
  dots.classList.add('sv2-hide');
  const prev = dots.previousElementSibling;
  if (prev && /step/i.test(prev.textContent) && !prev.matches('button')) prev.classList.add('sv2-hide');
}

// Header + bar follow the open step
function trackSteps(area, stepSel, head, titles) {
  const steps = [...area.querySelectorAll(stepSel)];
  const update = () => {
    const visible = steps.filter(s => s.style.display !== 'none');
    let cur = visible.findIndex(s => s.classList.contains('revealed') && !s.classList.contains('collapsed'));
    if (cur < 0) cur = 0;
    const n = +(visible[cur] && visible[cur].dataset.step) || 1;
    const t = titles[n - 1] || titles[0];
    setTitle(head.querySelector('.sv2-title'), tr(t[0], t[1]));
    head.querySelector('.sv2-title').setAttribute('data-sv2-key', t[0]);
    const bar = head.querySelector('.sv2-bar');
    if (bar) {
      const segs = [...bar.children];
      segs.forEach((s, i) => { s.style.display = i < visible.length ? '' : 'none'; s.className = i < cur ? 'done' : i === cur ? 'cur' : ''; });
    }
    area.classList.toggle('sv2-on-step-1', cur === 0);
  };
  steps.forEach(s => new MutationObserver(update).observe(s, { attributes: true, attributeFilter: ['class', 'style'] }));
  update();
  head._sv2update = update;
}

// ── Host Room ────────────────────────────────────────────────────────────
export const FEATURE_ICONS = {
  awards: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6"/>',
  nudge: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  vp: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  rounds: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/><path d="M12 8v4l2.5 2"/>',
  counters: '<path d="M12 20.5S3.500 15 3.500 9A4.700 4.700 0 0 1 12 6.500 4.700 4.700 0 0 1 20.500 9c0 6-8.500 11.500-8.500 11.500z"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.8 8.8h.01M15.2 15.2h.01M12 12h.01" stroke-width="3"/>',
  timers: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  playerSkip: '<path d="M5 5l9 7-9 7V5z"/><path d="M18 5v14"/>'
};
const svg = (p, size = 22) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

function dressHost() {
  const area = $('create-cards-area');
  if (!area || area.querySelector('.sv2-head')) return;
  const screen = $('screen-create'); if (screen) screen.classList.add('sv2-screen');
  const head = makeHead('sv2TagHost', 'Three quick steps, then invite friends.', 3);
  area.prepend(head);
  const s1 = area.querySelector('.create-step[data-step="1"] > .card');
  const s2 = area.querySelector('.create-step[data-step="2"] > .card');
  const s3 = area.querySelector('.create-step[data-step="3"] > .card');
  [s1, s2, s3].forEach(c => c && hideOldHeading(c));
  if (s1) dressPlayerCard(s1, 'host');
  if (s2) {
    const sub = s2.querySelector('[data-i18n="turnDirTitle"]'); if (sub) sub.classList.add('sv2-hide');
    s2.querySelectorAll('[data-i18n="confirm"]').forEach(b => { b.setAttribute('data-i18n', 'sv2Next'); b.innerHTML = tr('sv2Next', 'Next'); b.classList.add('sv2-next'); });
    const both = $('tm-inline-both');
    if (both) {
      const n = both.querySelector('.dir-name'); if (n) { n.setAttribute('data-i18n', 'sv2Both'); n.textContent = tr('sv2Both', 'Both'); }
      const d = both.querySelector('.dir-desc'); if (d) { d.setAttribute('data-i18n', 'leftRight'); d.textContent = tr('leftRight', 'Left & Right'); }
    }
    s2.querySelectorAll('.dir-option').forEach(o => {
      if (o.querySelector('.sv2-txt')) return;
      const txt = el('span', 'sv2-txt'); const n = o.querySelector('.dir-name'); const d = o.querySelector('.dir-desc');
      if (n) txt.append(n); if (d) txt.append(d);
      o.append(txt, el('span', 'sv2-radio'));
      o.setAttribute('role', 'radio'); o.tabIndex = 0;
    });
    const sync = () => s2.querySelectorAll('.dir-option').forEach(o => o.setAttribute('aria-checked', o.classList.contains('selected') ? 'true' : 'false'));
    s2.querySelectorAll('.dir-option').forEach(o => new MutationObserver(sync).observe(o, { attributes: true, attributeFilter: ['class'] }));
    sync();
  }
  if (s3) {
    const sub = s3.querySelector('[data-i18n="tapToAdd"]'); if (sub) sub.classList.add('sv2-hide');
    const help = s3.querySelector('.features-help-btn');
    if (help && !s3.querySelector('.sv2-help')) {
      help.classList.add('sv2-hide');
      const link = el('button', 'sv2-help'); link.type = 'button'; link.setAttribute('data-i18n', 'sv2WhatFeatures'); link.textContent = tr('sv2WhatFeatures', 'What do these do?');
      link.addEventListener('click', () => { try { window.openFeaturesHelpOverlay(); } catch {} });
      const grid = $('features-available-grid'); if (grid) grid.after(link);
    }
    dressFeatureGrid($('features-available-grid'));
    const fin = $('create-final-btn'); if (fin) fin.classList.add('sv2-create');
  }
  area.querySelectorAll('.create-step > .step-collapse-btn').forEach(dressCollapse);
  trackSteps(area, '.create-step', head, [['sv2CreateYours', 'Create |Your Player|'], ['sv2TurnDirection', 'Turn Direction'], ['sv2GameFeatures', 'Game Features']]);
}

function dressFeatureGrid(grid) {
  if (!grid) return;
  const run = () => grid.querySelectorAll('.feature-card').forEach(c => {
    if (!c.querySelector('.sv2-fi')) {
      const icon = el('span', 'sv2-fi', svg(FEATURE_ICONS[c.dataset.feature] || FEATURE_ICONS.vp));
      const txt = el('span', 'sv2-txt');
      [...c.querySelectorAll(':scope > .fc-name, :scope > .fc-desc, :scope > .fc-settings')].forEach(x => txt.append(x));
      const sw = el('span', 'sv2-switch');
      // An enabled card has no onclick of its own (only its left / right halves),
      // so the switch and icon toggle it themselves
      const flip = (e) => { if (c.hasAttribute('onclick')) return; e.stopPropagation(); try { window.toggleFeature(c.dataset.feature); } catch {} };
      sw.addEventListener('click', flip); icon.addEventListener('click', flip);
      c.prepend(icon); c.append(txt, sw);
      c.setAttribute('role', 'switch'); c.tabIndex = 0;
    }
    const sw = c.querySelector(':scope > .sv2-switch'); if (sw && sw !== c.lastElementChild) c.append(sw);
    c.setAttribute('aria-checked', c.classList.contains('added') ? 'true' : 'false');
  });
  new MutationObserver(run).observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  run();
}

// ── Join Room ────────────────────────────────────────────────────────────
function dressJoin() {
  const area = $('join-cards-area');
  if (!area || area.querySelector('.sv2-head')) return;
  const screen = $('screen-join'); if (screen) screen.classList.add('sv2-screen');
  const head = makeHead('sv2TagJoin', 'Customize your player, then join the room.', 2);
  area.prepend(head);
  const s1 = area.querySelector('.join-step[data-step="1"] > .card');
  const s2 = area.querySelector('.join-step[data-step="2"] > .card');
  [s1, s2].forEach(c => c && hideOldHeading(c));
  if (s1) dressPlayerCard(s1, 'join');
  if (s2 && !s2.querySelector('.sv2-code')) {
    // Card header (kept on this step: the code needs its explanation)
    // v548: one centred line, no number
    const ch = el('div', 'sv2-ch sv2-ch-center', '<strong data-i18n="sv2EnterCode"></strong>');
    ch.querySelector('strong').textContent = tr('sv2EnterCode', 'Enter Room Code');
    s2.prepend(ch);
    const input = $('join-code');
    const qr = s2.querySelector('[onclick^="openQRScanner"]');
    const row = input && input.closest('.turn-mode-btn') && input.closest('.turn-mode-btn').parentElement;
    const code = el('div', 'sv2-code');
    const boxes = [0, 1, 2, 3].map(() => { const b = el('span', 'sv2-box'); b.setAttribute('aria-hidden', 'true'); code.append(b); return b; });
    if (input) {
      input.setAttribute('aria-label', tr('sv2RoomCode', 'Room code'));
      input.setAttribute('autocapitalize', 'characters'); input.setAttribute('autocomplete', 'off'); input.setAttribute('spellcheck', 'false');
      code.append(input);
      const sync = () => {
        const v = (input.value || '').toUpperCase().slice(0, 4);
        const focused = document.activeElement === input;
        boxes.forEach((b, i) => { b.textContent = v[i] || ''; b.classList.toggle('on', focused && i === Math.min(v.length, 3)); b.classList.toggle('filled', !!v[i]); });
      };
      ['input', 'focus', 'blur', 'keyup', 'change'].forEach(ev => input.addEventListener(ev, sync));
      code._sync = sync; sync();
      // Values set by code (invite links, QR scan) don't fire input events
      setInterval(() => { if (document.body.classList.contains('sk-setup-v2') && $('screen-join') && $('screen-join').classList.contains('active')) sync(); }, 400);
    }
    ch.after(code);
    if (qr) {
      qr.classList.add('sv2-qr');
      [...qr.children].forEach(c => c.classList.add('sv2-hide'));
      const lab = el('span', 'sv2-qrl'); lab.setAttribute('data-i18n', 'sv2ScanInstead'); lab.textContent = tr('sv2ScanInstead', 'Scan the QR code instead');
      qr.append(el('span', 'sv2-qri', svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M20 20h-3"/>', 20)), lab);
      code.after(qr);
    }
    if (row) row.classList.add('sv2-hide');
  }
  area.querySelectorAll('.join-step > .step-collapse-btn').forEach(dressCollapse);
  trackSteps(area, '.join-step', head, [['joinLobby', 'Join Room'], ['joinLobby', 'Join Room']]);
}

// ── Preset Rooms (list + editor) ──────────────────────────────────────────
function dressPresets() {
  const ov = $('voice-presets-overlay');
  if (ov && !ov.classList.contains('sv2-full')) {
    ov.classList.add('sv2-full');
    const title = ov.querySelector('.tools-modal-title');
    if (title) {
      title.classList.add('sv2-hide');
      const head = makeHead('sv2TagPresets', 'Saved setups. One tap and you’re hosting.', 0);
      setTitle(head.querySelector('.sv2-title'), tr('sv2PresetRooms', 'Preset Rooms'));
      title.after(head);
    }
    const add = ov.querySelector('[onclick^="openVoicePresetEdit"]');
    if (add) { add.classList.add('sv2-add'); add.textContent = tr('sv2NewPreset', 'New Preset'); }
  }
  const ed = $('voice-preset-edit-overlay');
  if (ed && !ed.classList.contains('sv2-full')) {
    ed.classList.add('sv2-full', 'sv2-edit-preset');
    const modal = ed.querySelector('.tools-modal');
    const title = $('voice-preset-edit-title');
    if (title) {
      title.classList.add('sv2-title');
      const tag = el('p', 'sv2-tag'); tag.setAttribute('data-i18n', 'sv2TagPresetEdit'); tag.textContent = tr('sv2TagPresetEdit', 'Set it once, host it any night.');
      title.after(tag);
      const fix = () => {
        if (title.querySelector('.sv2-acc')) return;
        setTitle(title, /edit/i.test(title.textContent) ? tr('sv2EditPreset', 'Edit Preset') : tr('sv2NewPreset', 'New Preset'));
      };
      new MutationObserver(fix).observe(title, { childList: true, characterData: true, subtree: true });
      fix();
    }
    const nameIn = $('voice-preset-name');
    if (nameIn) { nameIn.classList.add('sv2-input'); const l = nameIn.previousElementSibling; if (l && !l.matches('input')) l.classList.add('sv2-flabel'); }
    // v557: the preset's game (tours.js renderPresetGame fills this)
    if (nameIn && !$('preset-game-slot')) { const slot = el('div', 'sv2-gameslot'); slot.id = 'preset-game-slot'; nameIn.after(slot); }
    const boxes = modal ? [...modal.children].filter(c => c.querySelector && c.querySelector(':scope > .step-dots')) : [];
    boxes.forEach((box, i) => {
      box.classList.add('sv2-pcard', 'sv2-pcard-' + (i + 1));
      const dots = box.querySelector(':scope > .step-dots'); if (dots) dots.classList.add('sv2-hide');
      const hd = box.firstElementChild; if (hd && hd !== dots) hd.classList.add('sv2-hide');
      if (i === 0) return;
      const info = i === 1 ? ['sv2TurnDirection', 'Turn direction', 'sv2TurnSub', 'Which way the turn passes'] : ['sv2GameFeatures', 'Game features', 'sv2FeatSub', 'Tap to turn on or off'];
      const ch = el('div', 'sv2-ch', '<span class="sv2-badge">' + (i + 1) + '</span><span class="sv2-cht"><strong></strong><span></span></span>');
      ch.querySelector('strong').textContent = info[1];
      ch.querySelector('.sv2-cht > span').textContent = info[3];
      box.prepend(ch);
    });
    const p1 = boxes[0];
    if (p1) {
      const nm = $('voice-preset-player-name'); if (nm) nm.classList.add('sv2-input');
      ['color', 'avatar'].forEach(kind => {
        const btn = $('preset-' + kind + '-btn'); if (!btn) return;
        btn.classList.add('sv2-pick', 'sv2-pick-sm', 'sv2-pick-' + kind);
        const label = $('preset-' + kind + '-label');
        btn.setAttribute('aria-label', kind === 'color' ? 'Color' : 'Avatar');
        const sw = el('span', kind === 'color' ? 'sv2-sw' : 'sv2-avimg');
        const pl = el('span', 'sv2-pl'); const main = el('span', 'sv2-main');
        if (label) pl.append(label);
        const cap = el('span', 'sv2-cap'); cap.setAttribute('data-i18n', kind === 'color' ? 'sv2Color' : 'sv2Avatar'); cap.textContent = tr(kind === 'color' ? 'sv2Color' : 'sv2Avatar', kind === 'color' ? 'Color' : 'Avatar');
        pl.append(cap, main);
        btn.textContent = ''; btn.append(sw, pl);
        const sync = () => syncPick(btn, kind);
        new MutationObserver(sync).observe(btn, { attributes: true, attributeFilter: ['style'] });
        if (label) new MutationObserver(sync).observe(label, { childList: true, characterData: true, subtree: true });
        sync();
      });
    }
    const save = ed.querySelector('[onclick^="saveCurrentVoicePreset"]');
    if (save) { save.classList.add('sv2-save'); save.textContent = tr('sv2SavePresetBtn', 'Save preset'); if (save.parentElement) save.parentElement.classList.add('sv2-savebar'); }
  }
}

function init() {
  if (!USE_SETUP_V2) return;
  try { if (localStorage.getItem('sk_setup_classic') === '1') return; } catch {}
  document.body.classList.add('sk-setup-v2');
  // Home: "Host New Room" → "Host Room" (the icons are hidden in CSS)
  const host = document.querySelector('#screen-home .home-btn-host [data-i18n="hostNewRoom"]');
  if (host) { host.setAttribute('data-i18n', 'hostRoom'); host.textContent = tr('hostRoom', 'Host Room'); }
  try { dressHost(); } catch (e) { console.warn('setup-v2 host', e); }
  try { dressJoin(); } catch (e) { console.warn('setup-v2 join', e); }
  try { dressPresets(); } catch (e) { console.warn('setup-v2 presets', e); }
  // Language changes rewrite [data-i18n] text; redo the titles afterwards
  const origSet = window.setLang;
  if (typeof origSet === 'function' && !origSet._sv2) {
    const wrapped = function () {
      const r = origSet.apply(this, arguments);
      document.querySelectorAll('.sv2-head').forEach(h => h._sv2update && h._sv2update());
      document.querySelectorAll('.sv2-pick').forEach(b => syncPick(b, b.classList.contains('sv2-pick-color') ? 'color' : 'avatar'));
      return r;
    };
    wrapped._sv2 = true; window.setLang = wrapped;
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
