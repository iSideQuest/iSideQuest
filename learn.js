// The full screen behind the SideKick slide: Watch, Try it, Explore.
// `step` is the matching problem in tutorial.html, counted from 0. Leave it out when the tutorial has none.
{
  // Turn on to list Legendary SideKick under Accounts, once people can get it
  const LEGENDARY = false;
  // A video shows up once its row has a `file`: img/<file>.mp4, .jpg (a still) and -cover.jpg (a square close-up for the grid).
  // The intro and seven covers fill a 3 by 3 grid that fits a phone without scrolling. Keep each name to two or three short words.
  const CLIPS = [
    { q: 'What is SideKick?', step: 0, file: 'intro' },
    { q: 'Whose turn?', step: 0, file: 'whose-turn' },
    { q: 'Slow turns?', step: 1, file: 'five-minutes' },
    { q: 'Low battery', step: 2, file: 'dying-battery' },
    { q: 'Who’s first?', step: 3, file: 'who-goes-first' },
    { q: 'Keeping track', step: 4, file: 'keeping-track' },
    { q: 'Family night', step: 2, file: 'family' },
    { q: 'Make it yours', file: 'make-it-yours' }, // free accounts: no matching tutorial step
  ].filter((c) => c.file);
  // From the app: feature-data.js, account-compare.js and tier.js. Check these again when the app changes.
  const LISTS = {
    Features: [
      ['Turn tracker', 'One tap passes the turn. Every phone shows who’s up and who’s next.', 0],
      ['Nudge', 'A friendly tap for whoever is taking a while. The host sets how long to wait first.', 1],
      ['Create Player', 'For anyone without a phone. The host adds them and takes their turns from the host’s phone.', 2],
      ['1st Player Duel', 'A quick mini game on every phone. The winner goes first.', 3],
      ['Counters', 'Health, points, coins or anything else, right on the turn screen. Up to three at once.', 4],
      ['Timers', 'Time each turn, each round or the whole game, or count down with a buzzer.'],
      ['Scores and awards', 'Final scores go in at the end. Then every phone joins the awards ceremony.'],
      ['Game Night Pick', 'The whole table votes on what to play.'],
      ['Undo and skip', 'Take back an accidental pass, or skip someone who stepped away.'],
    ],
    Setup: [
      ['Host a game', ['Tap Host Room, then pick a name, color and avatar.', 'Choose which way turns go, and any extras.', 'Share the 4-digit code or QR code.', 'Use Create Player for anyone without a phone.', 'Choose who goes first and tap Start Game.']],
      ['Join a game', ['Tap Join Room, then pick a name, color and avatar.', 'Scan the host’s QR code or type the 4-digit code.', 'Play, then tap Pass.']],
      ['Add it to the home screen', ['Open SideKick in Safari on iPhone, or Chrome on Android.', 'On iPhone, tap the three lines or dots beside the address, then Share, then View More.', 'On Android, tap the ⋮ menu.', 'Tap Add to Home Screen. SideKick gets its own icon and opens in full screen.']],
    ],
    Accounts: [
      ['No account', { a: ['Host and join rooms', 'The full turn tracker, with Nudge, Counters and Awards', 'Game Night Pick', '16 avatars'] }],
      ['Free SideKick account', { a: ['Everything with no account', 'A saved profile on any device', 'Up to 50 friends', 'A collection of up to 10 games', 'Game stats and trophies'] }, undefined, 'make-it-yours'],
      LEGENDARY && ['Legendary SideKick', { a: ['Everything in the free account', 'Every game night saved', 'A collection with no limit', 'Up to 100 friends', 'All 32 avatars and special themes'] }],
    ].filter(Boolean),
    Questions: [
      ['Is it free?', 'Yes. Hosting and joining are free, with no account needed.'],
      ['Does it need the app store?', 'No. SideKick opens in a phone’s web browser. Add it to the home screen to open it with one tap, in full screen.'],
      ['Does everyone need a phone?', 'No. The host can add a player and take their turns from the host’s phone.', 2],
      ['Which languages does it speak?', 'English, Spanish, Chinese, German, French, Japanese, Italian and Portuguese.'],
    ],
  };
  const ic = (d) => `<svg aria-hidden="true" viewBox="0 0 24 24">${d}</svg>`;
  const I = { watch: ic('<circle cx="12" cy="12" r="9.2"/><path d="M10 8.3v7.4l6-3.7z" fill="currentColor"/>'), try: ic('<path d="M9 11.5V5a1.8 1.8 0 013.6 0v5.5l5 1.1a2.4 2.4 0 011.9 2.6l-.5 4A3.2 3.2 0 0115.8 21H12a4 4 0 01-3.1-1.5L5 14.7a1.7 1.7 0 012.5-2.3L9 13.8"/>'), explore: ic('<path d="M9.5 6H20M9.5 12H20M9.5 18H20M4.3 6h.1M4.3 12h.1M4.3 18h.1"/>'), back: ic('<path d="M15 5l-7 7 7 7"/>'), down: ic('<path d="M6 9l6 6 6-6"/>'), ok: ic('<path d="M5 12.5l4.7 4.7L19 7.5"/>') };
  const PLAY = '<span class="pl"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M3 1.5v13l11-6.5z"/></svg></span>';
  const SK = '<span class="skn">Side<span class="kk">Kick</span></span>', name = (t) => t.replace('SideKick', SK);
  const TABS = { watch: 'Watch', try: 'Try it', explore: 'Explore' };
  const dlg = document.createElement('dialog');
  dlg.id = 'learn'; dlg.setAttribute('aria-label', 'Learn about SideKick');
  dlg.innerHTML = `<header class="lh"><button type="button" data-x>${I.back}Back</button><a href="SideKick/">Open ${SK}</a></header>
<section class="lp" id="p-watch" aria-label="Watch"><button type="button" class="lead" data-clip="0"><strong>${name(CLIPS[0].q)}</strong><span>${['robot', 'nina', '', 'owl', 'chloe'].map((n) => n ? `<i class="${n}"><img src="img/${n}.webp" alt=""></i>` : PLAY).join('')}</span></button>
<div class="clips">${CLIPS.slice(1).map((c, i) => `<button type="button" class="clip" data-clip="${i + 1}"><span class="cv"><img src="img/${c.file}-cover.jpg" alt=""></span>${c.q}</button>`).join('')}</div></section>
<section class="lp" id="p-try" aria-label="Try it"></section>
<section class="lp" id="p-explore" aria-label="Explore"><div class="seg" role="group" aria-label="Topics">${Object.keys(LISTS).map((k) => `<button type="button" data-seg="${k}">${k}</button>`).join('')}</div><div class="rows"></div></section>
<nav class="lt" aria-label="Ways to learn">${Object.entries(TABS).map(([k, t]) => `<button type="button" data-tab="${k}">${I[k]}${t}</button>`).join('')}</nav>
<div class="play" hidden></div>`;
  document.body.append(dlg);
  const $ = (s) => dlg.querySelector(s), $$ = (s) => dlg.querySelectorAll(s);
  const body = (d) => typeof d === 'string' ? `<p>${d}</p>` : Array.isArray(d) ? `<ol>${d.map((x) => `<li>${x}</li>`).join('')}</ol>` : `<ul>${d.a.map((x) => `<li>${I.ok}<span>${x}</span></li>`).join('')}</ul>`;
  function list(k) {
    $$('[data-seg]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.seg === k));
    $('.rows').innerHTML = LISTS[k].map(([t, d, step, film], i) => `<details name="row"${k === 'Setup' && !i ? ' open' : ''}><summary><span>${name(t)}</span>${I.down}</summary><div>${body(d)}${step === undefined ? '' : `<button type="button" class="ty" data-step="${step}">Try it</button>`}${film ? `<button type="button" class="ty" data-clip="${CLIPS.findIndex((c) => c.file === film)}">Watch the video</button>` : ''}</div></details>`).join('');
    $('#p-explore').scrollTop = 0;
  }
  // The tutorial loads the first time it is opened, then stays as the visitor left it
  let frame = null, ready = false, want = null;
  const jump = () => { if (ready && want !== null) { frame.contentWindow.postMessage({ step: want }, '*'); want = null; } };
  addEventListener('message', (e) => { if (frame && e.source === frame.contentWindow && e.data === 'tutorial-ready') { ready = true; jump(); } });
  function tab(k) {
    shut();
    for (const t in TABS) { $('#p-' + t).hidden = t !== k; $(`[data-tab="${t}"]`).toggleAttribute('aria-current', t === k); }
    if (k === 'try' && !frame) { frame = document.createElement('iframe'); frame.src = 'tutorial.html'; frame.title = 'SideKick tutorial'; frame.allow = 'autoplay'; $('#p-try').append(frame); }
  }
  const box = $('.play'); let from = null;
  function clip(i, el) {
    const c = CLIPS[i]; from = el;
    box.innerHTML = `<div class="lh"><button type="button" data-shut>${I.back}Back</button></div><video src="img/${c.file}.mp4" poster="img/${c.file}.jpg" controls playsinline></video><div class="pf">${c.step === undefined ? '' : `<button type="button" class="gold" data-step="${c.step}">Try it yourself</button>`}</div>`;
    box.hidden = false; $('[data-shut]').focus();
    const v = box.querySelector('video');
    v.play().catch(() => {}); // starts with sound because a tap opened it; if the browser refuses, the play button is there
  }
  function shut() { if (box.hidden) return; box.hidden = true; box.innerHTML = ''; from?.focus(); }
  // Each screen has its own address (#watch, #try, #explore), so a phone's Back button closes it
  let pushed = false;
  const page = () => location.hash.slice(1);
  function sync() {
    const k = page();
    if (k in TABS) { if (!dlg.open) dlg.showModal(); tab(k); }
    else if (dlg.open) { shut(); dlg.close(); pushed = false; }
  }
  const swap = (k) => { history.replaceState(null, '', '#' + k); sync(); };
  function close() { if (pushed) { pushed = false; history.back(); } else { history.replaceState(null, '', location.pathname + location.search); sync(); } }
  addEventListener('hashchange', sync);
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-door]'); if (b) { pushed = true; location.hash = b.dataset.door; } });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); if (!box.hidden) shut(); else close(); });
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if ('x' in d) close(); else if ('shut' in d) shut(); else if (d.tab) swap(d.tab); else if (d.clip) clip(+d.clip, b); else if (d.seg) list(d.seg);
    else if (d.step) { want = +d.step; swap('try'); jump(); }
  });
  list('Features');
  // Someone who arrives on one of these addresses finds the SideKick page behind it
  if (page() in TABS) document.querySelector('.sw').scrollTop = document.querySelector('.sk').offsetTop;
  sync();
}
