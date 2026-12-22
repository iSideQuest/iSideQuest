// my-stats.js — My Stats (v573): the detail behind the three numbers on the Profile card.
// Opened by tapping the stats row on the Profile card (the rest of the card still opens Edit Profile).
// Full screen #ms-screen, styles in css/my-stats.css plus the fr-* pieces of css/friends.css.
// Everything is worked out from your own play history (play-log.js) and collection; nothing new is stored.
import { loadPlays, allPlays, myPlayStats } from './play-log.js';
import { collectionState, ensureCollection } from './collection-store.js?v=353';
import { friendName, friendAvatar, getFriendProfile } from './friends.js';
import { avatarHTML } from './avatars-profile.js';
import { currentUser } from './main.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
const icon = (p, s = 20, w = 2.2) => '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const I = {
  back: icon('<path d="M15 18l-6-6 6-6"/>', 22), plus: icon('<path d="M12 5v14M5 12h14"/>', 20, 2.6),
  fire: icon('<path d="M12 22c4 0 7-2.7 7-7 0-3.5-2.5-6-4-8-.5 2-1.5 3-3 3 0-3-1-5.5-3-8-1 4-6 7-6 13 0 4.3 3 7 9 7z"/>', 18, 2),
};
const isImg = a => typeof a === 'string' && /(\.(png|jpe?g|svg|webp|gif)(\?|$))|^data:image|^https?:|^img\//i.test(a);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pct = (a, b) => (b ? Math.round(a / b * 100) + '%' : '–');
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

function minutesOf(p) {
  if (p.minutes) return p.minutes;
  if (p.startedAt && p.endedAt) { const m = Math.round((p.endedAt - p.startedAt) / 60000); if (m >= 3 && m <= 600) return m; }
  return 0;
}
// Did I win this play? true / false, or null when it has no result
function result(p) {
  if (p.outcome === 'coop-won') return true;
  if (p.outcome === 'coop-lost') return false;
  const w = Array.isArray(p.winners) ? p.winners : [];
  if (!w.length) return null;
  return !!(p.me && w.includes(p.me));
}
function dayLabel(t) {
  if (!t) return '';
  const d = new Date(t), now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return days + ' days ago';
  return MONTHS[d.getMonth()] + ' ' + d.getDate() + (d.getFullYear() !== now.getFullYear() ? ', ' + d.getFullYear() : '');
}
function hoursLabel(m) { if (m < 60) return m + 'm'; const h = m / 60; return (h >= 10 ? Math.round(h) : Math.round(h * 10) / 10) + 'h'; }

// ── Working it out ───────────────────────────────────
function compute() {
  const plays = allPlays().filter(p => p && p.game).slice().sort((a, b) => (a.endedAt || 0) - (b.endedAt || 0));
  const base = myPlayStats();
  const out = { played: base.played, decided: base.decided, wins: base.wins, minutes: 0, timed: 0, coopW: 0, coopL: 0, cur: 0, best: 0, months: [], games: [], people: [], beats: null, recent: [], coll: 0, unplayed: [], collPlayed: 0 };
  // Streaks: wins in a row, counting only plays with a result
  let run = 0;
  plays.forEach(p => {
    const r = result(p);
    const m = minutesOf(p); if (m) { out.minutes += m; out.timed++; }
    if (p.outcome === 'coop-won') out.coopW++; else if (p.outcome === 'coop-lost') out.coopL++;
    if (r === null) return;
    run = r ? run + 1 : 0;
    out.best = Math.max(out.best, run);
  });
  out.cur = run;
  // The last 6 months, oldest first
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1), e = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    out.months.push({ label: MONTHS[d.getMonth()], n: plays.filter(p => p.endedAt >= d.getTime() && p.endedAt < e.getTime()).length, now: i === 0 });
  }
  // Games you play most
  const byGame = {};
  plays.forEach(p => {
    const k = (p.game.cid && 'c:' + p.game.cid) || 'n:' + norm(p.game.name);
    const g = byGame[k] || (byGame[k] = { game: p.game, n: 0, wins: 0, decided: 0, last: 0 });
    g.n++; g.last = Math.max(g.last, p.endedAt || 0); g.game = p.game;
    const r = result(p); if (r !== null) { g.decided++; if (r) g.wins++; }
  });
  out.games = Object.values(byGame).sort((a, b) => b.n - a.n || b.last - a.last).slice(0, 5);
  // People you play with most, and who beats you most
  const myUid = currentUser && currentUser.uid, byPerson = {};
  plays.forEach(p => {
    const r = result(p), w = Array.isArray(p.winners) ? p.winners : [], coop = /^coop/.test(p.outcome || '');
    Object.entries(p.players || {}).forEach(([pid, x]) => {
      if (!x || pid === p.me || (myUid && x.uid === myUid)) return;
      const k = x.uid ? 'u:' + x.uid : 'n:' + norm(x.name);
      if (k === 'n:') return;
      const o = byPerson[k] || (byPerson[k] = { uid: x.uid || '', name: x.name || '', n: 0, wins: 0, decided: 0, beat: 0 });
      o.n++; if (x.name) o.name = x.name;
      if (r !== null && !coop) { o.decided++; if (r) o.wins++; else if (w.includes(pid)) o.beat++; }
    });
  });
  const people = Object.values(byPerson);
  out.people = people.slice().sort((a, b) => b.n - a.n).slice(0, 5);
  out.beats = people.filter(o => o.beat >= 2).sort((a, b) => b.beat - a.beat || a.wins - b.wins)[0] || null;
  out.recent = plays.slice(-5).reverse();
  // Collection: which games have been played at least once
  const coll = collectionState.games || [];
  out.coll = coll.length;
  const hit = g => plays.some(p => (p.game.cid && p.game.cid === g.id) || (p.game.dbId && g.dbId && String(p.game.dbId) === String(g.dbId)) || norm(p.game.name) === norm(g.name));
  coll.forEach(g => { if (hit(g)) out.collPlayed++; else out.unplayed.push(g); });
  return out;
}

// ── Pieces ───────────────────────────────────────────
const cover = (game, w) => (window.skGameCover ? window.skGameCover(game, w) : '<span class="ms-cover-x" style="width:' + w + 'px;height:' + Math.round(w * 1.3) + 'px">' + esc(String(game.name || '?').slice(0, 1)) + '</span>');
function face(o, s) {
  const p = o.uid ? getFriendProfile(o.uid) : null;
  const name = o.uid ? friendName(o.uid) || o.name : o.name, av = o.uid ? friendAvatar(o.uid) : '';
  const color = (p && p.color) || '#5b5f66';
  const inner = isImg(av) ? avatarHTML(av, s - 6) : av && av !== '👤' ? '<span style="font-size:' + Math.round(s * 0.5) + 'px">' + esc(av) + '</span>' : esc((String(name).trim()[0] || '?').toUpperCase());
  return { name, html: '<span class="ms-face" style="--c:' + esc(color) + ';--sz:' + s + 'px">' + inner + '</span>' };
}
const section = (title, body, extra) => '<section class="ms-sec"><div class="ms-label"><span>' + esc(title) + '</span>' + (extra || '') + '</div>' + body + '</section>';
const tile = (v, l, cls) => '<div class="ms-tile' + (cls ? ' ' + cls : '') + '"><strong>' + v + '</strong><span>' + esc(l) + '</span></div>';

function view() {
  const s = compute();
  let h = '<header class="fr-head"><button type="button" class="fr-icon" data-act="back" aria-label="Back">' + I.back + '</button>'
    + '<div class="ms-title"><h1><span>My </span><b>Stats</b></h1><span>' + (s.played ? 'From ' + plural(s.played, 'game') + ' you played' : 'Your games, in numbers') + '</span></div>'
    + '<button type="button" class="fr-icon fr-icon-accent" data-act="log" aria-label="Log a Game">' + I.plus + '</button></header><div class="fr-scroll ms-scroll">';
  if (!s.played) {
    h += '<div class="ms-empty"><h2>No games yet</h2><p>' + (window.skTier && window.skTier() === 'sidekick' ? 'Free accounts keep games with a Legendary player in them, and rivalry games. Once you’ve played one, your wins, streaks and favorite games show up here.' : 'Play a game in a room, or log one you played at the table. Your wins, streaks and favorite games show up here.') + '</p><button type="button" class="fr-primary" data-act="log">Log a Game</button></div>';
    if (s.coll && (!window.skIsLegendary || window.skIsLegendary())) h += section('My Collection', '<div class="ms-grid">' + tile(s.coll, 'In collection') + tile('0%', 'Played at least once') + '</div>');
    return h + '</div>';
  }
  const losses = s.decided - s.wins;
  // Big numbers
  h += '<div class="ms-ring-row"><div class="ms-ring" style="--p:' + (s.decided ? Math.round(s.wins / s.decided * 100) : 0) + '" role="img" aria-label="Win rate ' + pct(s.wins, s.decided) + '"><span><strong>' + pct(s.wins, s.decided) + '</strong><em>Win rate</em></span></div>'
    + '<div class="ms-record"><div><strong class="ms-w">' + s.wins + '</strong><span>Wins</span></div><div><strong class="ms-l">' + losses + '</strong><span>Losses</span></div><div><strong>' + (s.played - s.decided) + '</strong><span>No winner</span></div></div></div>';
  h += '<div class="ms-grid">' + tile(s.played, 'Games played') + tile(s.timed ? hoursLabel(s.minutes) : '–', s.timed && s.timed < s.played ? 'Time played (' + s.timed + ' timed)' : 'Time played')
    + tile((s.cur >= 2 ? I.fire : '') + s.cur, 'Win streak now', s.cur >= 2 ? 'ms-hot' : '') + tile(s.best, 'Best win streak') + '</div>';
  if (s.coopW + s.coopL) h += '<p class="ms-line">Co-op: the team won <b>' + s.coopW + '</b> of ' + (s.coopW + s.coopL) + ' (' + pct(s.coopW, s.coopW + s.coopL) + ').</p>';
  // Last 6 months
  const top = Math.max(1, ...s.months.map(m => m.n));
  h += section('Last 6 months', '<div class="ms-bars" role="img" aria-label="' + esc(s.months.map(m => m.label + ' ' + m.n).join(', ')) + '">' + s.months.map(m => '<div class="ms-bar' + (m.now ? ' now' : '') + '"><b>' + (m.n || '') + '</b><i style="height:' + Math.max(m.n ? 8 : 3, Math.round(m.n / top * 100)) + '%"></i><span>' + m.label + '</span></div>').join('') + '</div>');
  // Most played
  h += section('Most played', '<div class="ms-list">' + s.games.map((g, i) => '<div class="ms-row"><span class="ms-num">' + (i + 1) + '</span>' + cover(g.game, 34) + '<span class="ms-row-text"><strong>' + esc(g.game.name) + '</strong><span>' + plural(g.n, 'play') + (g.decided ? ' · won ' + pct(g.wins, g.decided) : '') + ' · ' + esc(dayLabel(g.last)) + '</span></span></div>').join('') + '</div>');
  // People
  if (s.people.length) {
    h += section('Played with most', '<div class="ms-list">' + s.people.map(o => { const f = face(o, 40); return '<div class="ms-row">' + f.html + '<span class="ms-row-text"><strong>' + esc(f.name) + '</strong><span>' + plural(o.n, 'game') + ' together' + (o.decided ? ' · you won ' + o.wins + ' of ' + o.decided : '') + '</span></span>' + (o.decided ? '<span class="ms-pill' + (o.wins * 2 >= o.decided ? ' up' : '') + '">' + pct(o.wins, o.decided) + '</span>' : '') + '</div>'; }).join('') + '</div>');
    if (s.beats) { const f = face(s.beats, 34); h += '<div class="ms-nemesis">' + f.html + '<span><b>' + esc(f.name) + '</b> beats you most: ' + plural(s.beats.beat, 'win') + ' over you.</span></div>'; }
  }
  // Collection
  if (s.coll && (!window.skIsLegendary || window.skIsLegendary())) {
    h += section('My Collection', '<div class="ms-grid">' + tile(s.coll, 'In collection') + tile(pct(s.collPlayed, s.coll), 'Played at least once') + '</div>'
      + (s.unplayed.length ? '<p class="ms-line">' + plural(s.unplayed.length, 'game') + ' you haven’t played yet' + (s.unplayed.length ? ', like ' + s.unplayed.slice(0, 3).map(g => '<b>' + esc(g.name) + '</b>').join(', ') : '') + '.</p>' : '<p class="ms-line">You’ve played every game in your collection.</p>'));
  }
  // Recent
  h += section('Recent games', '<div class="ms-list">' + s.recent.map(p => { const r = result(p), res = p.outcome === 'coop-won' ? 'Team won' : p.outcome === 'coop-lost' ? 'Team lost' : r === true ? 'Won' : r === false ? 'Lost' : 'No winner'; return '<div class="ms-row">' + cover(p.game, 34) + '<span class="ms-row-text"><strong>' + esc(p.game.name) + '</strong><span>' + esc(dayLabel(p.endedAt)) + ' · ' + plural(Object.keys(p.players || {}).length, 'player') + '</span></span><span class="ms-res' + (r === true ? ' up' : r === false ? ' down' : '') + '">' + res + '</span></div>'; }).join('') + '</div>');
  h += '<p class="ms-foot">Win rate counts games with a winner. Co-op games count as a win when the team wins.</p>';
  return h + '</div>';
}

// ── Screen ───────────────────────────────────────────
const st = { open: false };
let box = null;
function root() {
  if (box) return box;
  box = document.createElement('div');
  box.id = 'ms-screen';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'My Stats');
  document.body.appendChild(box);
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.getAttribute('data-act');
    if (act === 'back') close();
    else if (act === 'log' && window.openLogGame) window.openLogGame();
  });
  return box;
}
function render() {
  if (!st.open) return;
  const el = root(), old = el.querySelector('.fr-scroll'), y = old ? old.scrollTop : 0;
  el.innerHTML = '<div class="fr-screen">' + view() + '</div>';
  const sc = el.querySelector('.fr-scroll'); if (sc && y) sc.scrollTop = y;
}
function close() {
  st.open = false;
  if (box) { box.classList.remove('show'); box.innerHTML = ''; }
  const s = document.getElementById('profile-stats'); if (s) s.focus({ preventScroll: true });
}
window.openMyStats = async function() {
  st.open = true;
  root().classList.add('show');
  render();
  try { await Promise.all([loadPlays(), ensureCollection()]); } catch {}
  render();
  const b = root().querySelector('.fr-icon'); if (b) b.focus({ preventScroll: true });
};
window.addEventListener('sk-plays-changed', () => { if (st.open) render(); });
document.addEventListener('keydown', e => {
  if (!st.open || e.key !== 'Escape') return;
  if (document.getElementById('lg-screen') && document.getElementById('lg-screen').classList.contains('show')) return; // Log a Game on top closes first
  const dlg = document.getElementById('app-dialog-overlay');
  if (dlg && dlg.classList.contains('show')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  close();
}, true);
