// log-game.js — Log a Game (v570): record a game played without a room.
// Opened from Home (the button that was Host Preset Room) and from a game page's "+ Log a Game".
// Full screen #lg-screen, styles in css/log-game.css plus the fr-* pieces of css/friends.css.
//
// Views: pick (Normal play | Rivalry game, then the game) · form (when, who played, who won, how long)
// · rival (which rivalry, game, winning side) · done. Sheet: friends (who played, from the friends list).
//
// Saved like a room's result (play-log.js savePlay): players carry account ids, so the play counts for
// win rate and trophies, and rivalries.js adds it to every rivalry whose people all played
// (entryFor). Guests are saved by name only. manual: true marks it "logged by hand".
import { loadPlays, allPlays, playsFor, myPlayStats, savePlay, TIME_CHOICES, customTimeHTML, fmtMinutes, readCustomTime } from './play-log.js';
import { collectionState, ensureCollection } from './collection-store.js?v=353';
import { getFriendsData, friendName, friendAvatar, getFriendProfile } from './friends.js';
import { getSavedName, getSavedAvatar, getSavedColor } from './account.js';
import { avatarHTML } from './avatars-profile.js';
import { haptic } from './haptics.js';
import { currentUser } from './main.js';
import { page } from './pages.js';
import { signInSettled } from './tier.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
const icon = (p, s = 20, w = 2.2) => '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const I = {
  back: icon('<path d="M15 18l-6-6 6-6"/>', 22), x: icon('<path d="M6 6l12 12M18 6L6 18"/>'), search: icon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 18),
  chev: icon('<path d="M9 6l6 6-6 6"/>', 16, 2.4), plus: icon('<path d="M12 5v14M5 12h14"/>', 16, 2.6), check: icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 14, 3.2),
  friends: icon('<path d="M16 19v-1a4 4 0 0 0-8 0v1"/><circle cx="12" cy="8" r="3"/><path d="M20 19v-1a3 3 0 0 0-2-2.8M17 5.2a3 3 0 0 1 0 5.6"/>'),
  shield: icon('<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>', 20, 2), books: icon('<rect x="4" y="4" width="4" height="16" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><path d="M16.5 5l3 14.5"/>', 20, 2),
  chart: icon('<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', 20, 2), done: icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 40, 2.6),
  clip: icon('<path d="M9 4h6v3H9z"/><path d="M8 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2"/><path d="M9 13l2 2 4-4"/>', 18, 2.3),
  lock: icon('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', 17, 2.3),
};
const myUid = () => (currentUser && !currentUser.isAnonymous && currentUser.uid) || '';
const ask = m => (window.showConfirm ? window.showConfirm(m) : Promise.resolve(confirm(m)));
const toast = m => { if (window.showToast) window.showToast(m); };
const rivalries = () => (typeof window.skRivalries === 'function' ? window.skRivalries() : []).filter(r => !r.stopped);
const friends = () => Object.entries(getFriendsData() || {}).filter(([, v]) => v && v.status === 'accepted').map(([u]) => u);
const fid = u => (u === myUid() ? 'me' : u);
const isImg = a => typeof a === 'string' && /(\.(png|jpe?g|svg|webp|gif)(\?|$))|^data:image|^https?:|^img\//i.test(a);

// People: 'me', friend uids, or 'g:<name>' for guests
function personOf(id) {
  if (id === 'me') return { name: getSavedName() || 'Me', avatar: getSavedAvatar(), color: getSavedColor() || '#7c5cbf', you: true };
  if (id.startsWith('g:')) return { name: id.slice(2), avatar: '', color: '#5b5f66', guest: true };
  const p = getFriendProfile(id);
  return { name: friendName(id), avatar: friendAvatar(id), color: (p && p.color) || localStorage.getItem('sk_color_' + id) || '#7c5cbf' };
}
function face(id, size) {
  const p = personOf(id), s = size || 46;
  const inner = isImg(p.avatar) ? avatarHTML(p.avatar, s - 6) : p.avatar && !p.guest && p.avatar !== '👤' ? '<span style="font-size:' + Math.round(s * 0.5) + 'px">' + esc(p.avatar) + '</span>' : esc((p.name.trim()[0] || '?').toUpperCase());
  return '<span class="lg-face" style="--c:' + esc(p.color) + ';--sz:' + s + 'px">' + inner + '</span>';
}

// How often you played with each friend (from your play history)
function togetherCounts() {
  const n = {};
  allPlays().forEach(p => Object.values((p && p.players) || {}).forEach(x => { if (x && x.uid && x.uid !== myUid()) n[x.uid] = (n[x.uid] || 0) + 1; }));
  return n;
}
function lastPlayPeople() {
  const p = allPlays().slice().sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0))[0];
  if (!p) return [];
  const fr = new Set(friends()), out = [];
  Object.values(p.players || {}).forEach(x => {
    if (!x) return;
    if (x.uid === myUid()) return;
    if (x.uid && fr.has(x.uid)) out.push(x.uid);
    else if (!x.uid && x.name) out.push('g:' + String(x.name).slice(0, 20));
  });
  return out;
}

// ── Games ────────────────────────────────────────────
const games = () => collectionState.games || [];
const gameKind = g => ((g && g.categories) || []).includes('coop') ? 'coop' : 'versus';
function gameRef(g) { return { name: String(g.name || '').slice(0, 80), cid: g.id || null, dbId: g.dbId || null, kind: gameKind(g), type: typeLabel(g) }; }
// The type as My Collection shows it. `kind` above only decides how a game is won.
function typeLabel(g) { const c = (g && g.categories) || []; return c.includes('coop') ? 'Co-op' : c.includes('party') ? 'Party' : c.includes('teams') ? 'Teams' : c.includes('competitive') ? 'Versus' : c.includes('solo') ? 'Solo' : ''; }
function recentGames() {
  const seen = new Set(), out = [];
  allPlays().slice().sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0)).forEach(p => {
    if (!p || !p.game || !p.game.name || out.length >= 3) return;
    const k = norm(p.game.name);
    if (seen.has(k)) return;
    seen.add(k);
    const g = games().find(x => (p.game.cid && x.id === p.game.cid) || norm(x.name) === k) || { name: p.game.name, id: p.game.cid, dbId: p.game.dbId };
    out.push({ g, at: p.endedAt });
  });
  return out;
}
const cover = (g, w) => (window.skGameCover ? window.skGameCover({ name: g.name, cid: g.cid || g.id, dbId: g.dbId }, w) : '<span class="lg-cover-fallback" style="width:' + w + 'px;height:' + Math.round(w * 1.3) + 'px">' + esc((g.name || '?')[0]) + '</span>');
const dayLabel = ts => { const d = new Date(ts), t = new Date(); t.setHours(0, 0, 0, 0); const diff = Math.round((t - new Date(d).setHours(0, 0, 0, 0)) / 86400000); return diff <= 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

// ── State ────────────────────────────────────────────
const st = { open: false, stack: [], mode: 'normal', q: '', sheet: null, d: null, saved: null, busy: false };
const top = () => st.stack[st.stack.length - 1] || 'pick';
function freshDraft(g) {
  return { game: g ? gameRef(g) : null, when: 'today', date: todayISO(), people: ['me'], win: null, minutes: 0, rival: null, side: null };
}
let box = null;
function root() {
  if (box) return box;
  box = document.createElement('div');
  box.id = 'lg-screen';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Log a Game');
  document.body.appendChild(box);
  box.addEventListener('click', onClick);
  box.addEventListener('input', onInput);
  box.addEventListener('change', onChange);
  return box;
}
const head = (title, sub, close) => '<header class="fr-head"><button type="button" class="fr-icon" data-act="back" aria-label="' + (close ? 'Close' : 'Back') + '">' + (close ? I.x : I.back) + '</button>'
  + '<div class="lg-title"><h1>' + title + '</h1>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</div><span class="lg-gap"></span></header>';
const titleHTML = '<span>Log a </span><b>Game</b>';
const label = (t, extra) => '<div class="lg-label"><span>' + esc(t) + '</span>' + (extra || '') + '</div>';
const seg = () => '<div class="lg-seg" role="radiogroup" aria-label="Kind of game">' + [['normal', 'Normal play'], ['rival', 'Rivalry game']].map(([k, n]) => '<button type="button" role="radio" aria-checked="' + (st.mode === k) + '" data-act="mode" data-arg="' + k + '">' + n + '</button>').join('') + '</div>';

// ── Pick a game ──────────────────────────────────────
function pickView() {
  const q = norm(st.q), list = games().slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  let h = head(titleHTML, 'Played without a room? Keep the record.', true) + '<div class="fr-scroll lg-scroll">' + seg();
  if (st.mode === 'rival' && !rivalries().length) {
    h += '<div class="lg-note">You have no rivalries yet. Start one from Profile → Rivalries, or log a normal play: games with exactly a rivalry’s people count there automatically.</div>';
  }
  h += '<label class="fr-search">' + I.search + '<span class="lg-hide">Search games</span><input data-f="q" value="' + esc(st.q) + '" placeholder="Search your collection" autocomplete="off" enterkeyhint="search"></label>';
  if (!q) {
    const rec = recentGames();
    if (rec.length) h += label('Played recently') + '<div class="lg-recent">' + rec.map(({ g, at }) => '<button type="button" data-act="game" data-arg="' + esc(g.id || '') + '" data-name="' + esc(g.name) + '">' + cover(g, 96) + '<span>' + esc(dayLabel(at)) + '</span></button>').join('') + '</div>';
  }
  const shown = list.filter(g => !q || norm(g.name).includes(q)).slice(0, 80);
  h += label(q ? 'Matches' : 'My Collection');
  if (!games().length) h += '<p class="lg-soft">Your collection is empty. Type the game’s name above.</p>';
  h += '<div class="lg-list">' + shown.map(g => '<button type="button" class="lg-game" data-act="game" data-arg="' + esc(g.id) + '">' + cover(g, 40) + '<span class="fr-row-text"><strong>' + esc(g.name) + '</strong><span>' + esc([typeLabel(g), players(g)].filter(Boolean).join(' · ')) + '</span></span>' + I.chev + '</button>').join('') + '</div>';
  if (q && !shown.some(g => norm(g.name) === q)) h += '<button type="button" class="fr-secondary lg-typed" data-act="typed">Use “' + esc(st.q.trim().slice(0, 40)) + '”</button>';
  else if (!q) h += '<p class="lg-soft center">Not in your collection? Type its name above.</p>';
  return h + '</div>';
}
const players = g => { const a = g.minPlayers || 0, b = g.maxPlayers || a; return a ? (a === b ? a : a + '–' + b) + ' players' : ''; };

// ── Normal play ──────────────────────────────────────
function gameCard(d) {
  return '<div class="lg-card lg-gamecard">' + cover(d.game, 46) + '<span class="fr-row-text"><strong>' + esc(d.game.name) + '</strong><span>' + esc([d.game.type, playedText(d.game)].filter(Boolean).join(' · ')) + '</span></span><button type="button" class="lg-link" data-act="change-game">Change</button></div>';
}
const playedText = g => { const n = timesPlayed(g); return n ? 'Played ' + n + (n === 1 ? ' time' : ' times') : 'Not played yet'; };
const timesPlayed = g => playsFor({ id: g.cid, dbId: g.dbId, name: g.name }).length;
function whenHTML(d) {
  return label('When') + '<div class="lg-chips">' + [['today', 'Today'], ['yesterday', 'Yesterday'], ['date', d.when === 'date' ? new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'Pick a date']]
    .map(([k, n]) => '<button type="button" class="lg-chip" data-act="when" data-arg="' + k + '" aria-pressed="' + (d.when === k) + '">' + esc(n) + '</button>').join('')
    + '<input type="date" class="lg-hide" id="lg-date" data-f="date" value="' + esc(d.date) + '" max="' + todayISO() + '" tabindex="-1" aria-hidden="true"></div>';
}
function timeHTML(d) {
  const chip = (act, v, on, l) => '<button type="button" class="lg-chip" data-act="' + act + '" data-arg="' + v + '" aria-pressed="' + on + '">' + l + '</button>';
  return label('How long?', '<em>optional</em>') + '<div class="lg-chips lg-mins">' + TIME_CHOICES.map(([v, l]) => chip('min', v, !d.ownTime && d.minutes === v, l)).join('') + chip('min-own', '', !!d.ownTime, 'Custom') + '</div>'
    + (d.ownTime ? customTimeHTML('lg', d.minutes) : '');
}
function formView() {
  const d = st.d;
  let h = head(titleHTML, 'Normal play', st.stack.length <= 1) + '<div class="fr-scroll lg-scroll">' + gameCard(d) + whenHTML(d);
  // Who played: you, the friends you play with most, then the ones already picked
  const counts = togetherCounts(), fr = friends().sort((a, b) => (counts[b] || 0) - (counts[a] || 0) || friendName(a).localeCompare(friendName(b)));
  const row = ['me'].concat(d.people.filter(p => p !== 'me'));
  fr.forEach(u => { if (row.length < 4 && !row.includes(u)) row.push(u); });
  const last = lastPlayPeople();
  h += label('Who played', last.length ? '<button type="button" class="lg-link" data-act="same">Same as last time</button>' : '');
  h += '<div class="lg-people">' + row.map(id => {
    const on = d.people.includes(id), p = personOf(id);
    return '<button type="button" class="lg-person" data-act="person" data-arg="' + esc(id) + '" aria-pressed="' + on + '"' + (id === 'me' ? ' aria-disabled="true"' : '') + '>' + '<span class="lg-pf">' + face(id, 48) + (on ? '<i class="lg-tick">' + I.check + '</i>' : '') + '</span><span>' + esc(p.you ? p.name : p.name.split(' ')[0]) + '</span></button>';
  }).join('') + '<button type="button" class="lg-person lg-more" data-act="friends"><span class="lg-face lg-face-btn" style="--sz:48px">' + I.plus + '</span><span>Add</span></button></div>';
  const others = d.people.length - 1;
  if (others < 1) h += '<p class="lg-soft">Tap who played with you. Friends get the win on their rivalries too.</p>';
  // Who won
  // v594: every outcome is always here (a co-op game shows its two first), so there is no co-op / versus switch
  h += label('Who won?');
  const all = '<div class="lg-outcomes">' + [['tie', 'It was a tie'], ['coop-won', 'We all won'], ['coop-lost', 'We all lost']].map(([k, n]) => '<button type="button" class="lg-chip" data-act="win" data-arg="' + k + '" aria-pressed="' + (d.win === k) + '">' + n + '</button>').join('') + '</div>';
  const each = '<div class="lg-chips">' + d.people.map(id => '<button type="button" class="lg-winner" data-act="win" data-arg="' + esc(id) + '" aria-pressed="' + (d.win === id) + '">' + face(id, 28) + esc(personOf(id).name) + '</button>').join('') + '</div>';
  h += d.game.kind === 'coop' ? all + each : each + all;
  h += timeHTML(d);
  const hits = rivalryHits(d);
  if (hits.length) h += '<div class="lg-note lg-hit">' + I.shield + '<span>Also counts in <b>' + esc(hits.map(r => r.name).join(', ')) + '</b>' + (noWinner(d) ? ' once someone wins (co-op games and ties don’t change the score).' : ', because everyone in it played.') + '</span></div>';
  const ready = canSave(d);
  h += '</div><footer class="lg-foot"><button type="button" class="fr-primary lg-save" data-act="save"' + (ready ? '>Save game' : ' aria-disabled="true">' + (d.game.kind === 'coop' ? 'Tap how it went to save' : 'Tap who won to save')) + '</button></footer>';
  return h;
}
function rivalryHits(d) {
  const have = new Set(d.people.map(id => (id === 'me' ? myUid() : id)).filter(id => id && !id.startsWith('g:')));
  return rivalries().filter(r => r.uids.length >= 2 && r.uids.every(u => have.has(u)) && (!r.game || !d.game || norm(r.game) === norm(d.game.name)));
}
const noWinner = d => ['tie', 'coop-won', 'coop-lost'].includes(d.win) || (!d.win && d.game.kind === 'coop');
function canSave(d) { return !!(d && d.game && d.win); }

// ── Rivalry game ─────────────────────────────────────
function rivalView() {
  const d = st.d, list = rivalries();
  let h = head(titleHTML, 'The score updates for everyone in it', st.stack.length <= 1) + '<div class="fr-scroll lg-scroll">' + seg();
  h += label('Which rivalry?');
  if (!list.length) h += '<div class="lg-note">You have no rivalries yet. Start one from Profile → Rivalries.</div>';
  h += '<div class="lg-list">' + list.map(r => {
    const on = d.rival === r.id, faces = r.sides.slice(0, 2).map(s => face(fid(s.uids[0]), 32)).join('');
    const score = r.sides.length === 2 ? r.sides[0].score + '–' + r.sides[1].score : '';
    return '<button type="button" class="lg-card lg-rival" data-act="rival" data-arg="' + esc(r.id) + '" aria-pressed="' + on + '"><span class="lg-pair">' + faces + '</span><span class="fr-row-text"><strong>' + esc(r.name) + '</strong><span>' + esc(r.status) + '</span></span>' + (score ? '<b class="lg-score">' + score + '</b>' : '') + '</button>';
  }).join('') + '</div>';
  const r = list.find(x => x.id === d.rival);
  if (r) {
    h += d.game ? gameCard(d) : '<button type="button" class="lg-card lg-gamecard lg-pickgame" data-act="change-game"><span class="lg-face lg-face-btn" style="--sz:46px">' + I.plus + '</span><span class="fr-row-text"><strong>Pick the game</strong><span>From your collection</span></span>' + I.chev + '</button>';
    if (d.game && d.game.kind === 'coop') h += '<div class="lg-note">Co-op games don’t count in rivalries. Pick a game where someone wins, or log it as a normal play.</div>';
    h += whenHTML(d);
    h += label('Who won?') + '<div class="lg-sides' + (r.sides.length > 2 ? ' many' : '') + '">' + r.sides.map(s => '<button type="button" class="lg-side" data-act="side" data-arg="' + esc(s.key) + '" aria-pressed="' + (d.side === s.key) + '">' + (s.uids.length > 1 ? '<span class="lg-pair">' + s.uids.slice(0, 2).map(u => face(fid(u), 34)).join('') + '</span>' : face(fid(s.uids[0]), 40)) + '<b>' + esc(s.name) + '</b></button>').join('') + '</div>';
    if (d.side && r.sides.length === 2) {
      const a = r.sides[0], b = r.sides[1];
      h += '<p class="lg-after">After this: <b>' + esc(a.name) + ' ' + (a.score + (d.side === a.key ? 1 : 0)) + ' – ' + (b.score + (d.side === b.key ? 1 : 0)) + ' ' + esc(b.name) + '</b></p>';
    }
    h += timeHTML(d);
  }
  const ready = r && d.game && d.game.kind !== 'coop' && d.side;
  h += '</div><footer class="lg-foot"><button type="button" class="fr-primary lg-save" data-act="save-rival"' + (ready ? '>Save game' : ' aria-disabled="true">' + (!r ? 'Pick a rivalry to save' : !d.game ? 'Pick the game to save' : d.game.kind === 'coop' ? 'Pick a game someone wins' : 'Tap who won to save')) + '</button></footer>';
  return h;
}

// ── Saved ────────────────────────────────────────────
function doneView() {
  const s = st.saved, p = s.play, g = p.game;
  const who = Object.values(p.players).map(x => x.name).join(', ');
  const result = p.outcome === 'coop-won' ? 'Everyone won' : p.outcome === 'coop-lost' ? 'Everyone lost' : p.outcome === 'tie' ? 'It was a tie' : (p.winners || []).map(w => p.players[w].name).join(' & ') + ' won';
  const stats = myPlayStats(), rate = stats.decided ? Math.round(stats.wins / stats.decided * 100) + '%' : '–';
  let h = '<div class="fr-scroll lg-scroll lg-done"><span class="lg-check">' + I.done + '</span><h1 class="lg-big"><span>Game </span><b>logged</b></h1><p class="lg-soft center">Saved to your play history.</p>';
  h += '<div class="lg-card lg-gamecard">' + cover(g, 52) + '<span class="fr-row-text"><strong>' + esc(g.name) + '</strong><span>' + esc(dayLabel(p.endedAt) + ' · ' + who + (p.minutes ? ' · ' + fmtMinutes(p.minutes) : '')) + '</span><span class="lg-gold">' + esc(result) + '</span></span></div>';
  h += '<div class="lg-card lg-facts">';
  s.hits.forEach(r => { h += '<div>' + I.shield + '<span>' + esc(r.name) + '</span><b>' + esc(r.after) + '</b></div>'; });
  h += '<div>' + I.books + '<span>' + esc(g.name) + '</span><b>Played ' + timesPlayed(g) + (timesPlayed(g) === 1 ? ' time' : ' times') + '</b></div>';
  h += '<div>' + I.chart + '<span>Your win rate</span><b>' + rate + '</b></div></div>';
  h += '<p class="lg-soft center">' + (s.hits.length ? 'Friends in the rivalry see the new score too. ' : '') + 'Logged by mistake? Delete it from the game’s play history.</p>';
  h += '</div><footer class="lg-foot two"><button type="button" class="fr-secondary" data-act="again">Log another</button><button type="button" class="fr-primary" data-act="close">Done</button></footer>';
  return h;
}

// ── Friends sheet ────────────────────────────────────
function friendsSheet() {
  const d = st.d, s = st.sheet, q = norm(s.q), counts = togetherCounts();
  const fr = friends().sort((a, b) => friendName(a).localeCompare(friendName(b)));
  const recent = fr.filter(u => counts[u]).sort((a, b) => counts[b] - counts[a]).slice(0, 6), rest = fr.filter(u => !recent.includes(u));
  const row = id => {
    const on = d.people.includes(id), p = personOf(id), n = counts[id];
    return '<button type="button" class="lg-pick" data-act="person" data-arg="' + esc(id) + '" aria-pressed="' + on + '"' + (id === 'me' ? ' aria-disabled="true"' : '') + '>' + face(id, 40) + '<span class="fr-row-text"><strong>' + esc(p.name + (id === 'me' ? ' (you)' : '')) + '</strong><span>' + (id === 'me' ? 'Always included' : p.guest ? 'Guest' : n ? 'Played together ' + n + (n === 1 ? ' time' : ' times') : 'Friend') + '</span></span><span class="lg-box">' + (on ? I.check : '') + '</span></button>';
  };
  const match = id => !q || norm(personOf(id).name).includes(q);
  const groups = [];
  const last = lastPlayPeople();
  if (last.length) groups.push({ key: 'last', name: 'Last game' });
  rivalries().forEach(r => groups.push({ key: 'r:' + r.id, name: r.name }));
  let b = '<label class="fr-search">' + I.search + '<span class="lg-hide">Search friends</span><input data-f="fq" value="' + esc(s.q) + '" placeholder="Search your friends" autocomplete="off"></label>';
  if (groups.length && !q) b += label('Add a whole group') + '<div class="lg-chips">' + groups.map(g => '<button type="button" class="lg-chip lg-group" data-act="group" data-arg="' + esc(g.key) + '">' + I.plus + esc(g.name) + '</button>').join('') + '</div>';
  const guests = d.people.filter(id => id.startsWith('g:'));
  if (!q) b += label(recent.length ? 'Played with recently' : 'You') + row('me') + recent.map(row).join('');
  const all = (q ? fr : rest).filter(match);
  if (all.length) b += label(q ? 'Friends' : 'All friends') + all.map(row).join('');
  if (!fr.length) b += '<p class="lg-soft">No friends yet. Add friends from Friends on your Profile, or add guests by name below.</p>';
  if (guests.length && !q) b += label('Guests') + guests.map(row).join('');
  const n = d.people.length;
  return '<div class="lg-veil" data-act="sheet-close"></div><section class="lg-sheet' + (s.fresh ? ' fresh' : '') + '" role="dialog" aria-label="Who played?"><div class="lg-sheet-head"><button type="button" class="fr-icon" data-act="sheet-close" aria-label="Close">' + I.x + '</button><h2>Who played?</h2><span class="lg-gap"></span></div>'
    + '<div class="lg-sheet-body">' + b + '</div><div class="lg-sheet-foot"><form class="lg-guest" data-form="guest"><input data-f="guest" maxlength="20" placeholder="+ Add a guest by name" autocomplete="off" enterkeyhint="done"><button type="submit" class="fr-secondary">Add</button></form><button type="button" class="fr-primary" data-act="sheet-close">Done · ' + n + (n === 1 ? ' player' : ' players') + '</button></div></section>';
}

// ── Render and navigation ────────────────────────────
function render(keep) {
  if (!st.open) return;
  const el = root(), old = el.querySelector('.lg-main .fr-scroll'), y = keep && old ? old.scrollTop : 0;
  const ob = el.querySelector('.lg-sheet-body'), sy = keep && ob ? ob.scrollTop : 0;
  const v = top();
  el.innerHTML = '<div class="fr-screen lg-main">' + (v === 'form' ? formView() : v === 'rival' ? rivalView() : v === 'done' ? doneView() : pickView()) + '</div>' + (st.sheet ? friendsSheet() : '');
  page(el, v, st.stack.length);
  if (st.sheet) st.sheet.fresh = false;
  const sc = el.querySelector('.lg-main .fr-scroll'); if (sc && y) sc.scrollTop = y;
  const nb = el.querySelector('.lg-sheet-body'); if (nb && sy) nb.scrollTop = sy;
}
function go(v) { st.stack.push(v); render(); const s = root().querySelector('.fr-scroll'); if (s) s.scrollTop = 0; }
function back() {
  if (st.sheet) { st.sheet = null; render(true); return; }
  if (st.stack.length <= 1 || top() === 'done') { close(); return; }
  st.stack.pop();
  render();
}
function close() {
  st.open = false; st.sheet = null;
  if (box) { box.classList.remove('show'); box.innerHTML = ''; }
}
// opts.game: a collection game to start with (from a game page)
window.openLogGame = async function(opts) {
  if (!myUid()) await signInSettled(); // tapped in the first moment after opening SideKick (v630)
  if (!myUid()) {
    toast('Sign in to keep a record of your games');
    if (window.openAccountOverlay) window.openAccountOverlay();
    return;
  }
  st.open = true; st.mode = 'normal'; st.q = ''; st.sheet = null; st.saved = null; st.busy = false;
  st.d = freshDraft(opts && opts.game);
  st.stack = opts && opts.game ? ['form'] : ['pick'];
  root().classList.add('show');
  render();
  try { await Promise.all([ensureCollection(), loadPlays()]); } catch {}
  if (st.open) render(true);
  const b = root().querySelector('.fr-icon'); if (b) b.focus({ preventScroll: true });
};
document.addEventListener('keydown', e => {
  if (!st.open || e.key !== 'Escape') return;
  const dlg = document.getElementById('app-dialog-overlay');
  if (dlg && dlg.classList.contains('show')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  back();
}, true);

function onInput(e) {
  if (e.target.id === 'lg-h' || e.target.id === 'lg-m') { st.d.minutes = readCustomTime('lg'); return; }
  const f = e.target.dataset && e.target.dataset.f;
  if (f === 'q') {
    st.q = e.target.value;
    const pos = e.target.selectionStart;
    render(true);
    const i = box.querySelector('[data-f="q"]'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch {} }
  } else if (f === 'fq' && st.sheet) {
    st.sheet.q = e.target.value;
    const pos = e.target.selectionStart;
    render(true);
    const i = box.querySelector('[data-f="fq"]'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch {} }
  }
}
function onChange(e) {
  if (e.target.dataset && e.target.dataset.f === 'date' && e.target.value) {
    st.d.date = e.target.value > todayISO() ? todayISO() : e.target.value;
    st.d.when = st.d.date === todayISO() ? 'today' : 'date';
    render(true);
  }
}
function addGuest(name) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 20);
  if (!n) return;
  const id = 'g:' + n;
  if (!st.d.people.includes(id)) st.d.people.push(id);
  haptic(10);
}
document.addEventListener('submit', e => {
  const f = e.target.closest && e.target.closest('#lg-screen [data-form="guest"]');
  if (!f) return;
  e.preventDefault();
  const i = f.querySelector('input');
  addGuest(i.value);
  render(true);
  const ni = box.querySelector('[data-f="guest"]'); if (ni) ni.focus();
}, true);

function pickGame(g) {
  const was = st.d.game;
  st.d.game = gameRef(g);
  if (!was || was.kind !== st.d.game.kind) st.d.win = null;
  if (st.mode === 'rival') { if (top() === 'pick') { st.stack.pop(); } render(); return; }
  if (top() === 'pick' && st.stack.length > 1) { st.stack.pop(); render(); return; }
  go('form');
}

async function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !box.contains(b)) return;
  const act = b.dataset.act, arg = b.dataset.arg, d = st.d;
  e.stopPropagation();
  switch (act) {
    case 'back': back(); return;
    case 'close': close(); return;
    case 'mode':
      if (st.mode === arg) return;
      st.mode = arg;
      if (arg === 'rival') { st.stack = ['rival']; const l = rivalries(); if (!d.rival && l.length === 1) d.rival = l[0].id; }
      else st.stack = ['pick'];
      render(); return;
    case 'game': {
      const g = games().find(x => x.id === arg) || (b.dataset.name ? { name: b.dataset.name } : null);
      if (g) pickGame(g);
      return;
    }
    case 'typed': pickGame({ name: st.q.trim().slice(0, 80) }); return;
    case 'change-game': st.q = ''; go('pick'); return;
    case 'when':
      if (arg === 'date') { const i = box.querySelector('#lg-date'); if (i) { try { i.showPicker(); } catch { i.click(); } } return; }
      d.when = arg;
      d.date = arg === 'yesterday' ? (() => { const x = new Date(); x.setDate(x.getDate() - 1); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); })() : todayISO();
      render(true); return;
    case 'person':
      if (arg === 'me') return;
      if (d.people.includes(arg)) { d.people = d.people.filter(x => x !== arg); if (d.win === arg) d.win = null; }
      else d.people.push(arg);
      haptic(8); render(true); return;
    case 'same': lastPlayPeople().forEach(id => { if (!d.people.includes(id)) d.people.push(id); }); haptic(12); render(true); return;
    case 'friends': st.sheet = { q: '', fresh: true }; render(true); return;
    case 'sheet-close': st.sheet = null; render(true); return;
    case 'group': {
      const ids = arg === 'last' ? lastPlayPeople() : ((rivalries().find(r => 'r:' + r.id === arg) || {}).uids || []).filter(u => u !== myUid());
      ids.forEach(id => { if (!d.people.includes(id)) d.people.push(id); });
      haptic(12); render(true); return;
    }
    case 'win': d.win = d.win === arg ? null : arg; haptic(8); render(true); return;
    case 'min': d.minutes = !d.ownTime && d.minutes === +arg ? 0 : +arg; d.ownTime = false; render(true); return;
    case 'min-own': {
      d.ownTime = !d.ownTime; d.minutes = 0; haptic(8); render(true);
      const h = box.querySelector('#lg-h'); if (h) { h.focus(); h.scrollIntoView({ block: 'nearest' }); }
      return;
    }
    case 'rival': {
      d.rival = arg; d.side = null;
      const rv = rivalries().find(x => x.id === arg); // v576: a rivalry about one game fills that game in
      if (rv && rv.game && (!d.game || norm(d.game.name) !== norm(rv.game))) { const g = games().find(x => norm(x.name) === norm(rv.game)); d.game = g ? gameRef(g) : { name: rv.game, cid: null, dbId: null, kind: 'versus', type: '' }; }
      render(true); return;
    }
    case 'side': d.side = d.side === arg ? null : arg; haptic(8); render(true); return;
    case 'save':
      if (!canSave(d)) { toast(!d.game ? 'Pick the game first' : d.game.kind === 'coop' ? 'Tap how it went' : 'Tap who won'); return; }
      await save(buildNormal(d)); return;
    case 'save-rival': {
      const r = rivalries().find(x => x.id === d.rival);
      if (!r) { toast('Pick a rivalry first'); return; }
      if (!d.game) { toast('Pick the game first'); return; }
      if (d.game.kind === 'coop') { toast('Co-op games don’t count in rivalries'); return; }
      if (!d.side) { toast('Tap who won'); return; }
      await save(buildRival(d, r)); return;
    }
    case 'again': {
      const keep = st.d.people.slice();
      st.d = freshDraft(); st.d.people = keep; st.saved = null; st.q = ''; st.mode = 'normal'; st.stack = ['pick']; render(); return;
    }
  }
}

// ── Saving ───────────────────────────────────────────
function endedAt(d) {
  if (d.when === 'today') return Date.now();
  const t = new Date(d.date + 'T20:00:00').getTime();
  return isNaN(t) ? Date.now() : Math.min(t, Date.now());
}
function basePlay(d) {
  const at = endedAt(d), play = { id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), manual: true, logged: true,
    game: { name: d.game.name, cid: d.game.cid || null, dbId: d.game.dbId || null }, endedAt: at, me: 'me', players: {} };
  if (d.minutes) { play.minutes = d.minutes; play.startedAt = at - d.minutes * 60000; }
  return play;
}
const pid = id => (id === 'me' ? 'me' : id.startsWith('g:') ? 'g' + norm(id.slice(2)).slice(0, 20) + Math.random().toString(36).slice(2, 5) : 'f_' + id);
function buildNormal(d) {
  const play = basePlay(d), map = {};
  d.people.forEach(id => {
    const k = pid(id); map[id] = k;
    play.players[k] = { name: String(personOf(id).name).slice(0, 20), uid: id === 'me' ? myUid() : id.startsWith('g:') ? null : id };
  });
  play.count = d.people.length;
  if (d.win === 'coop-won' || d.win === 'coop-lost') { play.outcome = d.win; play.winners = []; }
  else if (d.win === 'tie') { play.outcome = 'tie'; play.winners = []; }
  else { play.outcome = 'win'; play.winners = [map[d.win]]; }
  play.winnerNames = play.winners.map(w => play.players[w].name);
  return play;
}
function buildRival(d, r) {
  const play = basePlay(d), side = r.sides.find(s => s.key === d.side);
  r.uids.forEach(u => {
    const id = fid(u);
    play.players[pid(id)] = { name: String((id !== 'me' && r.names && r.names[u]) || personOf(id).name).slice(0, 20), uid: u };
  });
  play.count = r.uids.length;
  play.outcome = 'win';
  play.winners = side.uids.map(u => (u === myUid() ? 'me' : 'f_' + u));
  play.winnerNames = play.winners.map(w => play.players[w].name);
  play.rivalry = r.id;
  return play;
}
async function save(play) {
  if (st.busy) return;
  // A free account keeps a play of a game on its shelf (v583), with a Legendary player in it, or as a rivalry game
  if (window.skTier && window.skTier() === 'sidekick' && !(window.skCountsInRivalry && window.skCountsInRivalry(play))) {
    const others = Object.values(play.players || {}).map(x => x && x.uid).filter(u => u && u !== myUid());
    let ok = false;
    try { ok = !!(window.skOnMyShelf && await window.skOnMyShelf(play.game)); } catch {}
    if (!ok) try { ok = others.length ? await window.skAnyLegendary(others) : false; } catch {}
    if (!ok) { if (window.showAlert) window.showAlert('SideKick accounts keep plays of the games in their collection, games with a Legendary player in them, and rivalry games. Add this game to My Collection first, then log it.', { title: 'Can’t Save This One', ok: 'Got it', icon: 'info' }); return; }
  }
  st.busy = true;
  // Rivalry scores now and after, worked out here (rivalries.js adds the game to each one)
  const have = new Set(Object.values(play.players).map(x => x.uid).filter(Boolean));
  const winUids = new Set(play.winners.map(w => play.players[w].uid).filter(Boolean));
  const hits = play.outcome === 'win' ? rivalries().filter(r => r.uids.length >= 2 && r.uids.every(u => have.has(u)) && play.endedAt >= (r.since || 0) && (!r.game || norm(r.game) === norm(play.game && play.game.name))).map(r => {
    if (r.sides.length !== 2) return { name: r.name, after: 'Updated' };
    const won = r.sides.filter(s => s.uids.some(u => winUids.has(u)));
    const sc = r.sides.map(s => s.score + (won.length === 1 && won[0] === s ? 1 : 0));
    return { name: r.name, after: sc[0] + '–' + sc[1] };
  }) : [];
  try {
    await savePlay(play);
    haptic(30);
    st.saved = { play, hits };
    st.sheet = null;
    st.stack = ['done'];
    render();
  } catch (err) {
    if (window.showAlert) window.showAlert('That couldn’t be saved. Check your connection and try again.');
  } finally { st.busy = false; }
}

// ── Home button: a lock while signed out ─────────────
function dressHomeButton() {
  const b = document.getElementById('log-game-btn');
  if (!b) return;
  const locked = false; // v578: hidden for No Account (css/tier.css) instead of locked
  if (b.classList.contains('lg-locked') === locked && b.dataset.dressed) return;
  b.dataset.dressed = '1';
  b.classList.toggle('lg-locked', locked);
  const ic = b.querySelector('.home-ic');
  if (ic) ic.outerHTML = locked ? I.lock.replace('<svg ', '<svg class="home-ic" ') : I.clip.replace('<svg ', '<svg class="home-ic" ');
}
setInterval(dressHomeButton, 1500);
dressHomeButton();
