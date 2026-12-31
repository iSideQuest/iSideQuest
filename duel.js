// 1st Player Duel: a playable copy of SideKick's own duel screen, for one visitor.
// The rules, timings and wording follow the app; the other three players' results are made up.
// startDuel(box, players, onStep) draws into box and returns { stop }. players[0] is the visitor.
function startDuel(box, players, onStep) {
  const ICON = {
    back: '<svg aria-hidden="true" viewBox="0 0 24 24" stroke-width="2.2"><path d="M15 18l-6-6 6-6"/></svg>',
    next: '<svg aria-hidden="true" viewBox="0 0 24 24" stroke-width="2.2"><path d="M9 6l6 6-6 6"/></svg>',
    check: '<svg aria-hidden="true" viewBox="0 0 24 24" stroke-width="2.8"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    redo: '<svg aria-hidden="true" viewBox="0 0 24 24" stroke-width="2.2"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/></svg>',
    grid: '<svg aria-hidden="true" viewBox="0 0 24 24" stroke-width="2.2"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>'
  };
  const VOTES = ['Who is most likely to win a dance-off?', 'Who is most likely to eat dessert first?', 'Who is most likely to win at hide and seek?', 'Who is most likely to always have snacks?', 'Who is most likely to skip the instructions completely?', 'Who is most likely to take the longest turn?'];
  const secs = (ms) => (ms / 1000).toFixed(2) + 's';
  const between = (a, b) => a + Math.random() * (b - a);
  // other(o): a believable result for another player
  const DUELS = {
    blind: { icon: '⏱️', name: 'Blind Timer', len: (o) => '~' + (o + 6) + 's', opts: ['Target', 5, 10, 15, 20], blurb: (o) => 'Stop the clock at ' + o + '.00 s',
      rules: (o) => 'After 3‑2‑1 the clock starts, then hides after 3 seconds. Tap when you think ' + o + ' seconds have passed. Closest wins.',
      other: (o) => { const off = Math.round(between(120, 1100)), ms = o * 1000 + (Math.random() < .5 ? -off : off); return { score: off, detail: ms }; },
      show: (e, o) => e.dq ? ['Too late', 'No tap'] : [secs(e.detail), (e.detail >= o * 1000 ? '+' : '−') + secs(Math.abs(e.detail - o * 1000))], play: playBlind },
    quickdraw: { icon: '⚡', name: 'Quick Draw', len: () => '~15s', blurb: () => 'Tap the instant it turns green',
      rules: () => 'Wait for green, then tap as fast as you can. 3 rounds, your average counts. Tapping too soon adds a 1 second penalty.',
      other: () => ({ score: Math.round(between(290, 480)) }), show: (e) => [e.score + ' ms', e.fouls ? e.fouls + ' too soon' : 'average'], play: playQuickDraw },
    bullseye: { icon: '🎯', name: 'Bullseye', len: () => '~12s', high: true, blurb: () => 'Stop the slider dead center',
      rules: () => 'A marker slides back and forth. Tap to stop it in the middle. 3 shots, best average accuracy wins.',
      other: () => ({ score: Math.round(between(62, 93) * 10) / 10 }), show: (e) => [e.score.toFixed(1) + '%', 'accuracy'], play: playBullseye },
    unique: { icon: '🔢', name: 'Lowest Unique', len: () => 'No timer', blurb: () => 'Lowest lone number wins',
      rules: () => 'Pick a number from 1 to 10 in secret. The lowest number nobody else picked wins.',
      other: () => ({ score: 1 + Math.floor(between(0, 7)) }), show: (e) => ['#' + e.score, e.shared ? 'Shared' : 'Unique'] },
    frenzy: { icon: '👆', name: 'Tap Frenzy', len: (o) => '~' + (o + 4) + 's', high: true, opts: ['Seconds', 5, 10], blurb: (o) => 'Most taps in ' + o + ' seconds',
      rules: (o) => 'After 3‑2‑1, tap as fast as you can for ' + o + ' seconds. Most taps wins.',
      other: (o) => ({ score: Math.round(o * between(4.2, 6.4)) }), show: (e) => [String(e.score), 'taps'], play: playFrenzy },
    vote: { icon: '🗳️', name: 'Popular Vote', len: () => 'No timer', blurb: () => 'Most votes goes first',
      rules: () => 'A random question pops up. Everyone votes in secret for the player who fits it best. Most votes goes first; a tie is settled by a roll of the die.' }
  };
  let type = null, opt = 5, q = 0, stopGame = () => {}, timers = [];
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const stop = () => { stopGame(); stopGame = () => {}; timers.forEach(clearTimeout); timers = []; };

  // ---- Drawing ----
  const face = (p, size) => `<span class="fa" style="--s:${size};background:${p.c}"><img src="${p.img}" alt=""></span>`;
  const head = (title, sub, back) => `<header class="fh">${back ? `<button type="button" class="fi" data-act="${back}" aria-label="Back">${ICON.back}</button>` : ''}<span class="di">${type ? DUELS[type].icon : '⚔️'}</span><div><strong>${title}</strong><span>${sub}</span></div></header>`;
  function draw(html, step) {
    const had = box.contains(document.activeElement);
    box.innerHTML = html;
    if (had) box.focus({ preventScroll: true });
    onStep(step);
  }
  function list() {
    stop(); type = null;
    draw(head('Duel', 'Winner goes first') + '<div class="fs"><h4>Pick a duel</h4><div class="fd2">' + Object.keys(DUELS).map((k) => {
      const d = DUELS[k];
      return `<button type="button" class="fr" data-act="pick" data-v="${k}"><span class="di">${d.icon}</span><span class="ft"><b>${d.name}</b><span>${d.blurb(5)}</span></span><small>${d.len(5)}</small>${ICON.next}</button>`;
    }).join('') + '</div></div>', 'list');
  }
  function setup() {
    stop();
    const d = DUELS[type];
    draw(`<header class="fh"><button type="button" class="fi" data-act="list" aria-label="Back to all duels">${ICON.back}</button></header><div class="fs su"><span class="di hero">${d.icon}</span><strong>${d.name}</strong><p>${d.rules(opt)}</p>`
      + (d.opts ? `<small>${d.opts[0]}</small><div class="chs">${d.opts.slice(1).map((v) => `<button type="button" data-act="opt" data-v="${v}" aria-pressed="${v === opt}">${v}s</button>`).join('')}</div>` : '')
      + '</div><div class="fo"><button type="button" class="fp" data-act="go">⚔️ Start duel</button></div>', 'setup');
  }
  function go() {
    stop();
    const d = DUELS[type], top = head(d.name, d.blurb(opt), 'setup');
    if (d.play) {
      draw(top + '<div class="fs"><div class="stg"></div></div>', 'play');
      stopGame = d.play(box.querySelector('.stg'), opt, (mine) => later(() => locked(mine), 900));
    } else if (type === 'unique') {
      draw(top + `<div class="fs"><div class="rd"><strong>Pick your number</strong><p>${d.rules()}</p><div class="nms">${Array.from({ length: 10 }, (_, n) => `<button type="button" data-act="choose" data-v="${n + 1}" aria-pressed="false">${n + 1}</button>`).join('')}</div><button type="button" class="fp" data-act="lock" disabled>Lock in</button></div></div>`, 'choose');
    } else {
      q = (q + 1) % VOTES.length;
      draw(top + `<div class="fs">${question()}<div class="rd"><strong>Cast your vote</strong><p>Votes are secret. Only the totals are shown.</p><div class="vts">${players.map((p, n) => `<button type="button" data-act="choose" data-v="${n}" aria-pressed="false">${face(p, 40)}<span>${p.name}</span></button>`).join('')}</div><button type="button" class="fp" data-act="lock" disabled>Lock in vote</button></div></div>`, 'choose');
    }
  }
  const question = () => `<div class="qc"><small>🗳️ Popular Vote</small><p>${VOTES[q]}</p></div>`;
  // The others finish one by one, then the results show
  function locked(mine) {
    const d = DUELS[type], state = [1, 0, 0, 0], done = type === 'vote' ? 'Voted' : 'Done';
    const paint = () => draw(head(d.name, d.blurb(opt)) + `<div class="fs"><div class="lk"><b>${ICON.check} ${type === 'vote' ? 'Vote locked in' : 'Locked in'}</b><span>Results show when everyone is done.</span></div><h4>Players ${state.filter(Boolean).length}/4</h4><div class="fd2">`
      + players.map((p, n) => `<div class="fr">${face(p, 44)}<span class="ft"><b>${p.name}</b></span><i class="sts${state[n] ? ' ok' : ''}">${state[n] ? ICON.check + done : 'Playing'}</i></div>`).join('') + '</div></div>', 'wait');
    paint();
    [2, 1, 3].forEach((n, k) => later(() => { state[n] = 1; paint(); }, 600 * (k + 1)));
    later(() => results(mine), 2500);
  }
  function results(mine) {
    const d = DUELS[type];
    let rows, win, why = 'Winner of ' + d.name, title;
    if (type === 'vote') {
      const n = [0, 0, 0, 0];
      n[mine.score]++;
      [1, 2, 3].forEach((me) => { let to; do { to = Math.floor(Math.random() * 4); } while (to === me); n[to]++; });
      const top = Math.max(...n), tied = [0, 1, 2, 3].filter((k) => n[k] === top);
      win = tied[Math.floor(Math.random() * tied.length)];
      why = tied.length > 1 ? `Tied at ${top} vote${top > 1 ? 's' : ''} · the die picked ${players[win].name}` : `${top} of 4 votes`;
      rows = [0, 1, 2, 3].sort((a, b) => (b === win) - (a === win) || n[b] - n[a]).map((k) => ({ k, rank: n[k] ? 1 + n.filter((x) => x > n[k]).length : '–', main: n[k] + (n[k] === 1 ? ' vote' : ' votes'), note: tied.length > 1 && tied.includes(k) ? (k === win ? 'Won the tie-break' : 'Tied') : '' }));
    } else {
      const all = [{ k: 0, ...mine }, ...[1, 2, 3].map((k) => ({ k, ...d.other(opt) }))];
      if (type === 'unique') all.forEach((e) => { e.shared = all.filter((x) => x.score === e.score).length > 1; });
      all.sort((a, b) => !!a.dq - !!b.dq || !!a.shared - !!b.shared || (d.high ? b.score - a.score : a.score - b.score));
      if (all[0].shared) title = 'No unique number!';
      else if (type !== 'unique' && all[0].score === all[1].score) title = 'It’s a tie!';
      else win = all[0].k;
      rows = all.map((e) => { const [main, note] = d.show(e, opt); return { k: e.k, rank: e.dq ? '–' : 1 + all.findIndex((x) => x.score === e.score && !!x.shared === !!e.shared), main, note }; });
    }
    draw(head('Results', d.name + (d.opts ? ' · ' + opt + 's' : '')) + '<div class="fs">'
      + (title ? `<div class="wi"><span class="di hero">🤝</span><strong>${title}</strong><span>Run it back to settle it.</span></div>` : `<div class="wi"><em>👑</em>${face(players[win], 84)}<strong>${players[win].name} goes first!</strong><span>${why}</span></div>`)
      + `<div class="fd2">${rows.map((r, n) => `<div class="fr inn${r.k === win ? ' w' : ''}" style="animation-delay:${.15 + n * .12}s"><b class="rk r${r.rank}">${r.rank}</b>${face(players[r.k], 38)}<span class="ft"><b>${players[r.k].name}</b>${r.note ? `<span>${r.note}</span>` : ''}</span><b class="sco">${r.main}</b></div>`).join('')}</div></div>`
      + `<div class="fo two2"><button type="button" class="fp" data-act="go">${ICON.redo}${type === 'vote' ? 'New question' : 'Rematch'}</button><button type="button" class="fq" data-act="list">${ICON.grid}New duel</button></div>`, 'results');
  }

  // ---- The mini games ----
  const tapTime = (e) => { const now = performance.now(), t = e.timeStamp; return t > 0 && t <= now + 5 && now - t < 1000 ? t : now; };
  const el = (html) => { const t = document.createElement('div'); t.innerHTML = html; return t.firstElementChild; };
  // The big pad answers on touch-down, and to Space or Enter
  function onTap(pad, fn) {
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(e); });
    pad.addEventListener('keydown', (e) => { if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); fn(e); } });
    pad.focus({ preventScroll: true });
  }
  const pad = (cls, text) => el(`<button type="button" class="pad ${cls}">${text}</button>`);
  function countdown(stage, then) {
    let n = 3, t;
    stage.innerHTML = '<div class="mtr"><div class="big"></div><div class="sub">Get ready…</div></div>';
    const step = () => { if (!n) return then(); stage.querySelector('.big').textContent = n--; t = setTimeout(step, 750); };
    step();
    return () => clearTimeout(t);
  }
  function playBlind(stage, target, done) {
    let raf, dq, over = false;
    const cd = countdown(stage, () => {
      const m = el(`<div class="mtr"><div class="big">0.00</div><div class="sub">Target ${target}.00 s</div></div>`), p = pad('hot', 'Tap to stop'), big = m.firstChild;
      stage.replaceChildren(m, p);
      const t0 = performance.now();
      const tick = () => { const ms = performance.now() - t0; big.textContent = ms < 3000 ? (ms / 1000).toFixed(2) : '?.??'; big.classList.toggle('hid', ms >= 3000); raf = requestAnimationFrame(tick); };
      tick();
      const end = (text, label, result) => { over = true; cancelAnimationFrame(raf); clearTimeout(dq); big.classList.remove('hid'); big.textContent = text; p.className = 'pad'; p.textContent = label; done(result); };
      onTap(p, (e) => { if (over) return; const ms = Math.round(tapTime(e) - t0); end((ms / 1000).toFixed(2), 'Locked in', { score: Math.abs(ms - target * 1000), detail: ms }); });
      dq = setTimeout(() => { if (!over) end('Too late', 'Time’s up', { dq: true, score: 1e9 }); }, (target + 6) * 1000);
    });
    return () => { over = true; cd(); cancelAnimationFrame(raf); clearTimeout(dq); };
  }
  function playQuickDraw(stage, _o, done) {
    let round = 0, state = 'rest', t0 = 0, t, fouls = 0;
    const times = [], m = el('<div class="mtr"><div class="sub"></div><div class="big mid">—</div></div>'), p = pad('tall', ''), [label, big] = m.children;
    stage.replaceChildren(m, p);
    const next = () => {
      if (round === 3) {
        const avg = Math.round(times.reduce((a, b) => a + b) / 3);
        big.textContent = avg + ' ms'; p.className = 'pad tall'; p.textContent = 'Average';
        return done({ score: avg, fouls });
      }
      label.textContent = `Round ${round + 1} of 3`; state = 'wait'; p.className = 'pad tall wait'; p.textContent = 'Wait for green…';
      t = setTimeout(() => { state = 'go'; p.className = 'pad tall go'; p.textContent = 'TAP!'; t0 = performance.now(); }, between(1500, 4000));
    };
    onTap(p, (e) => {
      if (state === 'rest') return;
      p.className = 'pad tall';
      if (state === 'wait') { clearTimeout(t); fouls++; times.push(1000); big.textContent = 'Too soon!'; p.textContent = '+1.000 s'; }
      else { const ms = Math.max(0, Math.round(tapTime(e) - t0)); times.push(ms); big.textContent = ms + ' ms'; p.textContent = 'Nice'; }
      state = 'rest'; round++; t = setTimeout(next, 1100);
    });
    t = setTimeout(next, 400);
    return () => { state = 'rest'; clearTimeout(t); };
  }
  function playBullseye(stage, _o, done) {
    let shot = 0, t0 = 0, raf, t, moving = false;
    const speed = [0, 1, 2].map(() => between(650, 1100)), shots = [];
    const m = el('<div class="mtr"><div class="sub"></div><div class="big mid">—</div></div>'), track = el('<div class="trk"><i></i></div>'), dots = el('<div class="shs"><span>—</span><span>—</span><span>—</span></div>'), p = pad('hot', 'Stop'), [label, big] = m.children;
    stage.replaceChildren(m, track, dots, p);
    const at = (now) => { const ph = Math.max(0, (now - t0) / speed[shot]) % 2; return (ph < 1 ? ph : 2 - ph) * 100; };
    const loop = () => { track.firstChild.style.left = at(performance.now()) + '%'; raf = requestAnimationFrame(loop); };
    const begin = () => {
      if (shot === 3) {
        const avg = Math.round(shots.reduce((a, b) => a + b) / 3 * 10) / 10;
        big.textContent = avg.toFixed(1) + '%'; label.textContent = 'Average accuracy'; p.className = 'pad'; p.textContent = 'Locked in';
        return done({ score: avg });
      }
      label.textContent = `Shot ${shot + 1} of 3`; big.textContent = '—'; p.className = 'pad hot'; p.textContent = 'Stop';
      t0 = performance.now(); moving = true; loop();
    };
    onTap(p, (e) => {
      if (!moving) return;
      moving = false; cancelAnimationFrame(raf);
      const pos = at(tapTime(e)), acc = Math.max(0, 100 - Math.abs(pos - 50) * 2);
      track.firstChild.style.left = pos + '%'; shots.push(acc); big.textContent = acc.toFixed(1) + '%';
      dots.children[shot].textContent = acc.toFixed(0) + '%'; dots.children[shot].className = 'on';
      p.className = 'pad'; p.textContent = acc >= 97 ? 'Bullseye!' : 'Nice'; shot++; t = setTimeout(begin, 1000);
    });
    t = setTimeout(begin, 500);
    return () => { moving = false; cancelAnimationFrame(raf); clearTimeout(t); };
  }
  function playFrenzy(stage, seconds, done) {
    let raf, taps = 0, live = false;
    const cd = countdown(stage, () => {
      const m = el('<div class="mtr"><div class="big">0</div><div class="sub">taps</div></div>'), bar = el('<div class="bar"><i></i></div>'), p = pad('tall hot', 'TAP!');
      stage.replaceChildren(m, bar, p);
      live = true;
      const end = performance.now() + seconds * 1000;
      const tick = () => {
        const left = end - performance.now();
        bar.firstChild.style.width = Math.max(0, left / (seconds * 10)) + '%';
        if (left > 0) { raf = requestAnimationFrame(tick); return; }
        live = false; p.className = 'pad tall'; p.textContent = 'Time!'; done({ score: taps });
      };
      tick();
      onTap(p, () => { if (live) m.firstChild.textContent = ++taps; });
    });
    return () => { live = false; cd(); cancelAnimationFrame(raf); };
  }

  // ---- Taps ----
  let choice = null;
  box.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const v = b.dataset.v, act = b.dataset.act;
    if (act === 'pick') { type = v; opt = 5; setup(); }
    else if (act === 'opt') { opt = +v; setup(); }
    else if (act === 'go') { choice = null; go(); }
    else if (act === 'setup') setup();
    else if (act === 'list') list();
    else if (act === 'choose') {
      choice = +v;
      box.querySelectorAll('[data-act=choose]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      box.querySelector('[data-act=lock]').disabled = false;
    } else if (act === 'lock') locked({ score: choice });
  };
  list();
  return { stop };
}
