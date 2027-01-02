// add-home.js (v639): Game Over invites the host to put SideKick on their home screen.
//   • Only the host, only on a phone or tablet, only once the winner is settled, and never
//     next to the "Create free account" card (guest-keep.js). game-over.js calls drawAddCard.
//   • Android: the browser's own question (beforeinstallprompt), kept here until the button is
//     tapped. Keeping it also stops Chrome from asking by itself in the middle of a game.
//     No event in Chrome usually means SideKick is already added, so no card.
//   • iPhone and iPad: Apple has no such question, so the button opens picture steps.
//   • "Not now" waits 30 days, then 90, then stops. Three games without a tap count as "Not now".
// Words: say "Add SideKick to your home screen", never "install" or "PWA".
const KEY = 'sk_add_home', DAY = 86400000, WAITS = [30, 90];
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch { return {}; } };
const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };

let ask = null;              // Android's saved question
let now = { show: false, play: '' }; // what Game Over last asked for
let done = '';               // the play this phone answered on

const added = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;

// How this browser adds a page: 'ask', 'firefox', an iPhone/iPad way, or '' when it can't
function way() {
  if (added()) return '';
  const ua = navigator.userAgent;
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (/iPhone|iPod/.test(ua) || ipad) {
    if (/CriOS|EdgiOS|FxiOS/.test(ua)) return 'ios-other';
    // Browsers inside other apps (Instagram, Facebook…) can't add to the home screen
    const v = /Version\/(\d+)[\d.]* .*Safari\//.exec(ua);
    if (!v || /FBAN|FBAV|Instagram|Line\/|GSA\//.test(ua)) return '';
    // Safari's own number: "iPhone OS" in the same text stays at 18 on newer phones
    return ipad ? 'ipad' : +v[1] >= 27 ? 'ios-lines' : +v[1] === 26 ? 'ios-dots' : 'ios-share';
  }
  if (!/Android/.test(ua)) return '';
  return ask ? 'ask' : /Firefox\//.test(ua) ? 'firefox' : '';
}

function later() {
  const s = read(), n = s.n || 0;
  write({ n: n + 1, until: n < WAITS.length ? Date.now() + WAITS[n] * DAY : -1, seen: [] });
}
// Is it time for the card in this game?
function due(play) {
  const s = read(), seen = s.seen || [];
  if (s.until === -1 || (s.until && Date.now() < s.until)) return false;
  if (seen.includes(play)) return true;
  if (seen.length >= 3) { later(); return false; }
  write(Object.assign(s, { seen: seen.concat(play) }));
  return true;
}

const CARD = '<div class="go-add"><img src="icon-192.png" alt="" width="52" height="52"><div><strong>Keep SideKick one tap away</strong><span>Add it to your home screen. It gets its own icon and opens in full screen.</span></div>'
  + '<button type="button" data-add="go">Add SideKick</button><button type="button" data-add="later">Not now</button></div>';

// Called by game-over.js on every room update while Game Over is open
export function drawAddCard(show, play) {
  now = { show, play };
  let el = document.getElementById('go-add');
  if (!el) {
    const after = document.getElementById('go-keep') || document.getElementById('go-scores');
    if (!after) return;
    el = document.createElement('div'); el.id = 'go-add'; after.after(el);
  }
  if (done && done === play && el.firstChild) return; // "On its way" stays until the next game
  const html = show && way() && due(play) ? CARD : '';
  if (el._add !== html) { el._add = html; el.innerHTML = html; }
}
const redraw = () => drawAddCard(now.show, now.play);
function finish(html) {
  const el = document.getElementById('go-add');
  done = html ? now.play : '';
  if (el) { el._add = html; el.innerHTML = html; }
}

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; redraw(); });
window.addEventListener('appinstalled', () => { ask = null; if (!done) { later(); finish(''); } });

// ── iPhone, iPad and Firefox: the steps, with pictures ──
const svg = (d, w = 20) => '<svg viewBox="0 0 24 24" width="' + w + '" height="' + w + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
const I = {
  share: svg('<path d="M12 15V3M8 6.5L12 3l4 3.5M8 10H6v11h12V10h-2"/>'),
  plus: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>'),
  down: svg('<path d="M6 9.5l6 6 6-6"/>'),
  lines: svg('<path d="M4 8h16M4 16h11"/>'),
  dots: svg('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.4"/>'),
  updown: svg('<path d="M12 5h.01M12 12h.01M12 19h.01" stroke-width="3.4"/>'),
};
const bar = (left, right) => '<span class="ah-bar">' + (left ? '<b class="ah-hit">' + left + '</b>' : '') + '<i>isidequest.com</i>' + (right ? '<b class="ah-hit">' + right + '</b>' : '') + '</span>';
const row = (icon, text) => '<span class="ah-row"><b class="ah-hit">' + icon + '</b><i>' + text + '</i></span>';
const S = {
  share: ['Tap <b>Share</b>', row(I.share, 'Share')],
  more: ['Tap <b>View More</b>, then <b>Add to Home Screen</b>', row(I.down, 'View More') + row(I.plus, 'Add to Home Screen')],
  scroll: ['Scroll down and tap <b>Add to Home Screen</b>', row(I.plus, 'Add to Home Screen')],
  add: ['Tap <b>Add</b>', '<span class="ah-row ah-end"><b class="ah-hit ah-word">Add</b></span>'],
};
const HINT = 'See Share? Tap it and go to step 3.';
const STEPS = {
  'ios-lines': [['Tap the lines by the address', bar(I.lines, ''), HINT], S.share, S.more, S.add],
  'ios-dots': [['Tap the dots by the address', bar('', I.dots), HINT], S.share, S.more, S.add],
  'ios-share': [['Tap <b>Share</b> at the bottom of Safari', row(I.share, 'Share')], S.scroll, S.add],
  ipad: [['Tap <b>Share</b> by the address', bar('', I.share)], S.more, S.add],
  'ios-other': [['Tap <b>Share</b> by the address, or in the menu', bar('', I.share)], S.more, S.add],
  firefox: [['Tap the dots by the address', bar('', I.updown)], ['Tap <b>Add to Home screen</b>', row(I.plus, 'Add to Home screen')], ['Tap <b>Add</b>', '<span class="ah-row ah-end"><b class="ah-hit ah-word">Add</b></span>']],
};

// Playtesting: the home screen app on an iPhone asks for the access code again, and hosts who
// came in by QR code never saw it. The code is read from this phone (main.js saves it once
// someone is let in) and is never written in the files. Take #password-gate out of index.html
// at release and this goes away by itself.
function accessCode() {
  try { return document.getElementById('password-gate') ? localStorage.getItem('sk_password') || '' : ''; } catch { return ''; }
}

function openSteps(kind) {
  let o = document.getElementById('add-home-overlay');
  if (!o) {
    o = document.createElement('div');
    o.id = 'add-home-overlay'; o.className = 'tools-overlay skc-layer';
    o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'add-home-title');
    o.addEventListener('click', e => { if (e.target === o || e.target.closest('.sk-x')) o.classList.remove('show'); });
    document.body.appendChild(o);
  }
  // An iPhone keeps the home screen app's sign-in apart from Safari's
  const code = kind === 'firefox' ? '' : accessCode();
  const again = kind === 'firefox' ? '' : '<p class="ah-note">' + (code ? 'The first time you open it from there, enter this access code and log in again.' : 'The first time you open it from there, SideKick asks you to log in again.') + '</p>'
    + (code ? '<div class="ah-code"><span>Access code</span><b></b><button type="button" data-add="copy">Copy</button></div>' : '');
  o.innerHTML = '<div class="sk-has-x skc-card ah-card"><button type="button" class="sk-x" aria-label="Close"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'
    + '<div class="skc-head"><h2 id="add-home-title">Add SideKick</h2></div><ol class="ah-steps">'
    + STEPS[kind].map(([text, art, hint]) => (art.startsWith('<span class="ah-bar') || art.includes('Add to Home') ? '<li><p>' : '<li class="ah-side"><p>') + text + (hint ? '<small>' + hint + '</small>' : '') + '</p><div class="ah-art" aria-hidden="true">' + art + '</div></li>').join('')
    + '</ol>' + again + '<button type="button" class="skc-primary" data-add="done">Done</button></div>';
  if (code) o.querySelector('.ah-code b').textContent = code;
  o.classList.add('show');
  o.querySelector('.sk-x').focus({ preventScroll: true });
}

document.addEventListener('click', async e => {
  const b = e.target.closest && e.target.closest('[data-add]');
  if (!b) return;
  if (b.dataset.add === 'later') { later(); finish(''); return; }
  if (b.dataset.add === 'copy') {
    try { await navigator.clipboard.writeText(accessCode()); b.textContent = 'Copied'; } catch { b.textContent = 'Write it down'; }
    return;
  }
  if (b.dataset.add === 'done') { // no way to know if they did it, so leave them alone for a while
    document.getElementById('add-home-overlay').classList.remove('show');
    later(); finish(''); return;
  }
  const kind = way();
  if (kind !== 'ask') { if (kind) openSteps(kind); return; }
  const q = ask; ask = null; // it can be used once
  try {
    await q.prompt();
    const { outcome } = await q.userChoice;
    later();
    finish(outcome === 'accepted' ? '<div class="go-add go-added" role="status"><img src="icon-192.png" alt="" width="52" height="52"><div><strong>SideKick is on its way</strong><span>Look for this icon on your home screen.</span></div></div>' : '');
  } catch { finish(''); }
});
