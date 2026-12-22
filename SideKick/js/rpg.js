// rpg.js — Roleplaying (v568): a separate section for tabletop RPG groups.
// Opened from its own button on the Profile page (window.openRoleplaying). Full screen #rpg-screen,
// styles in css/rpg.css, data in rpg-data.js. Shares only the account, name and avatar with the rest
// of SideKick: rooms, collections and play history are never touched.
//
// Views (st.stack, Back pops one): home · wizard (character creator) · sheet (character) ·
// campNew · camp (campaign page) · gm (Game Master screen) · live (player's session view) ·
// recapNew (GM writes the recap) · recap. Bottom sheets (st.sheet): dice, names, join, qr, pick,
// creature, handout, hidden, notes, limits, order, conds, readHandout.
import {
  RULESETS, RS_ORDER, CONDITIONS, GOOD_CONDITIONS, CHAR_COLORS, COVERS, MAX_CHARS, MAX_CAMPS, NAME_MAX,
  statsOf, mod, signed, POINTS, cost, spent, QUICK_SET, maxHealth, defense, rollDice, roll4d6, statCheck, makeName,
  myUid, newId, clean, D, onData, listen, saveChar, deleteChar, charSummary,
  createCampaign, joinCampaign, campUpdate, linkChar, leaveCampaign, deleteCampaign, removeMember, addRoll,
  getNotes, setNotes, getMyLimits, setMyLimits, getAllLimits, sendInvite, cancelInvite, declineInvite, inviteSent,
} from './rpg-data.js';
import { getFriendsData, friendName, friendAvatar } from './friends.js';
// v578: running campaigns is Legendary; free accounts keep up to 3 characters
// v584: a free account can run one campaign (tier.js); false = the limit is met and the player was told
function canGM() {
  const mine = Object.values(D.camps).filter(isGM).length;
  if (!window.skAtLimit || !window.skAtLimit('campaign', mine)) return true;
  window.skShowLimit('campaign');
  return false;
}
const charMax = () => (!window.skIsLegendary || window.skIsLegendary() ? MAX_CHARS : 3);
import { gameIsQuiet } from './display-case.js';
import { getSavedName, getSavedAvatar } from './account.js';
import { avatarHTML } from './avatars-profile.js';
import { haptic } from './haptics.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (p, s = 20, w = 2.2) => '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const DIE = '<path d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z"/><path d="M12 2.5L7.2 10.6h9.6zM7.2 10.6L12 21.5l4.8-10.9"/>';
const I = {
  back: icon('<path d="M15 18l-6-6 6-6"/>', 22), x: icon('<path d="M6 6l12 12M18 6L6 18"/>'), plus: icon('<path d="M12 5v14M5 12h14"/>', 22, 2.4),
  die: icon(DIE, 22, 1.8), book: icon('<path d="M4 19V6a2 2 0 0 1 2-2h11l3 3v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M12 9v6M9 12h6"/>'),
  qr: icon('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v7h-7"/>'),
  pen: icon('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>', 22, 1.8), eye: icon('<path d="M3 3l18 18M10.6 6.1A10 10 0 0 1 22 12a14 14 0 0 1-3 3.6M6.6 6.6A14 14 0 0 0 2 12s3.5 7 10 7a9.6 9.6 0 0 0 4.4-1"/>', 20, 1.9),
  pic: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 15l5-4 4 3 3-2 6 4"/>', 20, 1.9), note: icon('<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h5"/>', 20, 1.9),
  list: icon('<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>', 20, 1.9),
  heart: icon('<path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"/>'), bag: icon('<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>'),
  star: icon('<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>'), up: icon('<path d="M6 15l6-6 6 6"/>', 18, 2.6),
  friends: icon('<path d="M16 19v-1a4 4 0 0 0-8 0v1"/><circle cx="12" cy="8" r="3"/><path d="M20 19v-1a3 3 0 0 0-2-2.8M17 5.2a3 3 0 0 1 0 5.6"/>'),
  gear: icon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', 20, 1.9),
};
const STEPS = ['Concept', 'Origin', 'Calling', 'Stats', 'Gear', 'Story'];
const me = () => ({ name: getSavedName() || 'Player', avatar: getSavedAvatar() });
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const ask = m => (window.showConfirm ? window.showConfirm(m) : Promise.resolve(confirm(m)));
const say = m => (window.showAlert ? window.showAlert(m) : alert(m));
const toast = m => { if (window.showToast) window.showToast(m); };
function oops(e) {
  const denied = /permission/i.test(String((e && (e.code || e.message)) || ''));
  say(denied ? 'That couldn’t be saved. Roleplaying needs the new database rules, and they may not be published yet.' : 'That couldn’t be saved. Check your connection and try again.');
}
const av = (name, color, size) => '<span class="rp-av" style="--c:' + esc(color || '#5b5f66') + ';--sz:' + (size || 44) + 'px">' + esc((String(name || '?').trim()[0] || '?').toUpperCase()) + '</span>';
const shortName = n => { const w = String(n || '').split(' '); return w.length > 1 && /^[0-9]+$/.test(w[w.length - 1]) ? w[0] + ' ' + w[w.length - 1] : w[0]; };
const statusWord = (hp, max) => (hp <= 0 ? 'Down' : hp / max <= 0.5 ? 'Bloodied' : 'Healthy');
const hpColor = p => (p > 0.5 ? '#46d483' : p > 0.25 ? '#e2b45c' : '#ff6b6b');
const bar = (hp, max, color) => '<span class="rp-bar"><span style="width:' + Math.round(Math.max(0, Math.min(1, hp / max)) * 100) + '%;background:' + (color || hpColor(hp / max)) + '"></span></span>';

// ── State ────────────────────────────────────────────
const st = { open: false, stack: [], sheet: null, tab: 'overview', sel: null, lastRoll: null, dice: { n: 1, s: 20, m: 0, hist: [], share: true }, names: { kind: 'person', list: [] }, swap: null, notes: '', seenHandout: {} };
const top = () => st.stack[st.stack.length - 1] || { v: 'home' };
const camp = id => D.camps[id];
const isGM = c => !!c && c.gm === myUid();
const myChar = c => { const m = c && c.members && c.members[myUid()]; return m && m.char ? D.chars[m.char.id] || null : null; };
const rsOf = c => RULESETS[(c && c.rs) || 'fantasy'] || RULESETS.fantasy;

let box = null;
function root() {
  if (box) return box;
  box = document.createElement('div');
  box.id = 'rpg-screen';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Roleplaying');
  document.body.appendChild(box);
  box.addEventListener('click', onClick);
  box.addEventListener('input', onInput);
  box.addEventListener('change', onChange);
  return box;
}
function loadFont() {
  if (document.getElementById('rpg-font')) return;
  const l = document.createElement('link');
  l.id = 'rpg-font'; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&display=swap';
  document.head.appendChild(l);
}

// ── Pieces ───────────────────────────────────────────
function head(title, sub, right, close) {
  return '<header class="rp-head"><button type="button" class="rp-icon" data-act="back" aria-label="' + (close ? 'Close' : 'Back') + '">' + (close ? I.x : I.back) + '</button>'
    + '<div class="rp-title"><h1>' + esc(title) + '</h1>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</div>' + (right || '<span class="rp-gap"></span>') + '</header>';
}
const label = t => '<div class="rp-label">' + esc(t) + '</div>';
const tag = (t, gm) => '<span class="rp-tag' + (gm ? ' gm' : '') + '">' + esc(t) + '</span>';
const empty = (t, s) => '<div class="rp-empty"><strong>' + esc(t) + '</strong>' + (s ? '<span>' + esc(s) + '</span>' : '') + '</div>';
const stepper = (act, val, lab, small) => '<span class="rp-stepper' + (small ? ' small' : '') + '"><button type="button" data-act="' + act + '" data-arg="-1" aria-label="Less ' + esc(lab) + '">−</button><strong>' + esc(val) + '</strong><button type="button" data-act="' + act + '" data-arg="1" aria-label="More ' + esc(lab) + '">+</button></span>';
const toggle = (act, on, title, sub) => '<button type="button" class="rp-row" data-act="' + act + '" role="switch" aria-checked="' + !!on + '"><span class="rp-row-t"><strong>' + esc(title) + '</strong>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</span><span class="rp-switch' + (on ? ' on' : '') + '"></span></button>';
const CHEV = I.back.replace('M15 18l-6-6 6-6', 'M9 6l6 6-6 6');
const cover = (i, h, inner) => '<div class="rp-cover" style="background:' + COVERS[(i | 0) % COVERS.length] + ';height:' + h + 'px"><svg aria-hidden="true" viewBox="0 0 390 60" preserveAspectRatio="none"><path d="M0 60 L60 22 L95 40 L150 8 L210 34 L260 16 L320 38 L390 18 V60z" fill="rgba(10,6,3,0.85)"/></svg>' + (inner || '') + '</div>';
const orderList = c => { const o = (c && c.live && c.live.order) || {}; return Object.keys(o).map(id => Object.assign({ id }, o[id])).sort((a, b) => (b.init || 0) - (a.init || 0) || String(a.name).localeCompare(String(b.name))); };
// A turn-order entry with live numbers: a player's comes from their character
function entryStats(c, e) {
  if (e.kind === 'pc') {
    const m = c.members && c.members[e.uid], ch = m && m.char;
    return { name: ch ? ch.name : (m ? m.name : e.name), color: ch ? ch.color : '#5b5f66', hp: ch ? ch.hp : 0, max: ch ? ch.max : 1, conds: (ch && ch.conds) || [], player: m ? m.name : '', gone: !m };
  }
  return { name: e.name, color: '#5b1f1f', hp: e.hp | 0, max: Math.max(1, e.max | 0), conds: e.conds || [], player: '', npc: true };
}

// ── Home ─────────────────────────────────────────────
function homeView() {
  const uid = myUid();
  let h = head('Roleplaying', '', '', false) + '<div class="rp-scroll">';
  if (!uid) return h + empty('Sign in to use Roleplaying', 'Your characters and campaigns are saved to your account.') + '</div>';
  if (D.offline) h += '<div class="rp-note">Roleplaying needs the new database rules. Until they are published, characters are saved on this phone and campaigns can’t be made.</div>';
  const camps = Object.keys(D.camps).map(id => ({ id, c: D.camps[id] })).sort((a, b) => ((b.c.live && b.c.live.on) ? 1 : 0) - ((a.c.live && a.c.live.on) ? 1 : 0) || (b.c.createdAt || 0) - (a.c.createdAt || 0));
  Object.keys(D.invites || {}).filter(id => !D.camps[id]).sort((a, b) => (D.invites[b].at || 0) - (D.invites[a].at || 0)).forEach(id => {
    const v = D.invites[id];
    h += '<div class="rp-card rp-invite"><span class="rp-thumb" style="background:' + COVERS[(v.cover | 0) % COVERS.length] + '"></span><span class="rp-row-t"><span class="rp-label gold">Campaign invite</span><strong>' + esc(v.name) + '</strong><span>' + esc(v.gmName) + ' wants you in the party' + (RULESETS[v.rs] ? ' · ' + esc(RULESETS[v.rs].name) : '') + '</span>'
      + '<span class="rp-line"><button type="button" class="rp-btn small" data-act="inv-no" data-arg="' + esc(id) + '">Decline</button><button type="button" class="rp-primary small" data-act="inv-yes" data-arg="' + esc(id) + '">Join</button></span></span></div>';
  });
  camps.filter(x => x.c.live && x.c.live.on).forEach(({ id, c }) => {
    const gm = isGM(c);
    h += '<button type="button" class="rp-live" data-act="' + (gm ? 'open-gm' : 'open-live') + '" data-arg="' + esc(id) + '"><span class="rp-dot"></span><span class="rp-row-t"><strong>' + esc(c.name) + ' is live</strong><span>Session ' + (c.live.session || 1) + (gm ? ' · you are the Game Master' : ' · ' + esc(c.gmName) + ' (GM)') + '</span></span><span class="rp-pill">' + (gm ? 'Open' : 'Join') + '</span></button>';
  });
  h += '<div class="rp-grid2">' + '<button type="button" class="rp-card rp-action" data-act="camp-new"><span class="rp-ico">' + I.book + '</span><strong>New campaign</strong><span>Run a story as the Game Master</span></button>'
    + '<button type="button" class="rp-card rp-action" data-act="join"><span class="rp-ico">' + I.qr + '</span><strong>Join campaign</strong><span>Type the code your GM shares</span></button></div>';
  h += label('My campaigns');
  if (!camps.length) h += empty('No campaigns yet', 'Start one, or join your Game Master’s with their code.');
  camps.forEach(({ id, c }) => {
    const gm = isGM(c), n = Object.keys(c.members || {}).length, ch = myChar(c);
    const line = c.live && c.live.on ? '<span class="rp-green">Live now</span>' : gm ? (c.sched ? 'Next: ' + esc(c.sched) : plural(n, 'player', 'players')) : ch ? 'Playing ' + esc(ch.name) : '<span class="rp-goldt">Pick your character</span>';
    h += '<button type="button" class="rp-card rp-camp" data-act="open-camp" data-arg="' + esc(id) + '"><span class="rp-thumb" style="background:' + COVERS[(c.cover | 0) % COVERS.length] + '"></span><span class="rp-row-t"><span class="rp-line">' + '<strong>' + esc(c.name) + '</strong>' + tag(gm ? 'GAME MASTER' : 'PLAYER', gm) + '</span><span>' + esc(rsOf(c).name) + ' · ' + plural(n, 'player', 'players') + (c.session ? ' · Session ' + c.session : '') + '</span><span class="rp-b">' + line + '</span></span></button>';
  });
  h += label('My characters') + '<div class="rp-grid3">';
  Object.values(D.chars).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).forEach(ch => {
    h += '<button type="button" class="rp-card rp-char" data-act="open-char" data-arg="' + esc(ch.id) + '">' + av(ch.name, ch.color, 52) + '<strong>' + esc(ch.name) + '</strong><span>Lv ' + (ch.level || 1) + ' ' + esc(ch.calling || '') + '</span></button>';
  });
  h += '<button type="button" class="rp-card rp-char rp-new" data-act="char-new">' + I.plus + '<strong>New character</strong></button></div>';
  h += label('Table tools') + '<div class="rp-grid2"><button type="button" class="rp-card rp-tool" data-act="dice">' + I.die + '<strong>Dice</strong></button><button type="button" class="rp-card rp-tool" data-act="names">' + I.pen + '<strong>Name ideas</strong></button></div>';
  return h + '</div>';
}

// ── Character creator ────────────────────────────────
function newDraft(campId) {
  const c = campId && camp(campId), rs = c ? c.rs : 'fantasy';
  return { step: 0, name: '', color: CHAR_COLORS[Object.keys(D.chars).length % CHAR_COLORS.length], camp: campId || '', rs, stats: c ? statsOf(c) : RULESETS[rs].stats.slice(), vals: [10, 10, 10, 10, 10, 10], method: 'buy', origin: '', calling: '', gear: '', gold: 10, look: '', goal: '', fear: '', bond: '' };
}
function wizardView(t) {
  const d = t.d, rs = RULESETS[d.rs] || RULESETS.fantasy, c = d.camp && camp(d.camp);
  let h = head('New Character', c ? 'For ' + c.name + ' · ' + rs.name : rs.name + ' rules', '', true);
  h += '<div class="rp-steps">' + STEPS.map((s, i) => '<span class="' + (i < d.step ? 'done' : i === d.step ? 'on' : '') + '"><i></i>' + s + '</span>').join('') + '</div><div class="rp-scroll">';
  const vals = d.vals, mx = maxHealth(vals, 1);
  h += '<div class="rp-card rp-preview">' + av(d.name || '?', d.color, 54) + '<span class="rp-row-t"><strong>' + esc(d.name || 'Your character') + '</strong><span>' + esc([d.origin, d.calling].filter(Boolean).join(' · ') || 'Origin and calling come next') + '</span><span class="rp-goldt">Health ' + mx + ' · Defense ' + defense(vals) + '</span></span></div>';
  if (d.step === 0) {
    h += '<label class="rp-field"><span>Name</span><input data-f="w.name" maxlength="' + NAME_MAX + '" value="' + esc(d.name) + '" placeholder="Kestrel Vane" autocomplete="off"></label>';
    h += '<div class="rp-field"><span>Color</span><div class="rp-swatches">' + CHAR_COLORS.map(col => '<button type="button" data-act="w-color" data-arg="' + col + '" aria-label="Color ' + col + '" aria-pressed="' + (col === d.color) + '" style="background:' + col + '"></button>').join('') + '</div></div>';
    const mine = Object.keys(D.camps).filter(id => !isGM(D.camps[id]));
    h += label('Rules');
    if (mine.length) h += '<div class="rp-chips">' + '<button type="button" class="rp-chip" data-act="w-camp" data-arg="" aria-pressed="' + !d.camp + '">No campaign yet</button>' + mine.map(id => '<button type="button" class="rp-chip" data-act="w-camp" data-arg="' + esc(id) + '" aria-pressed="' + (d.camp === id) + '">' + esc(D.camps[id].name) + '</button>').join('') + '</div>';
    if (!d.camp) h += '<div class="rp-grid2">' + RS_ORDER.map(k => '<button type="button" class="rp-card rp-rs" data-act="w-rs" data-arg="' + k + '" aria-pressed="' + (d.rs === k) + '"><strong>' + esc(RULESETS[k].name) + '</strong><span>' + esc(RULESETS[k].blurb) + '</span></button>').join('') + '</div>';
    else h += '<p class="rp-soft">The Game Master chose ' + esc(rs.name) + ' for this campaign, so the stats come from there.</p>';
  } else if (d.step === 1 || d.step === 2) {
    const key = d.step === 1 ? 'origin' : 'calling', list = d.step === 1 ? rs.origins : rs.callings;
    h += label(d.step === 1 ? 'Where they come from' : 'What they do');
    if (list.length) h += '<div class="rp-chips">' + list.map(o => '<button type="button" class="rp-chip" data-act="w-pick" data-arg="' + esc(o) + '" aria-pressed="' + (d[key] === o) + '">' + esc(o) + '</button>').join('') + '</div>';
    h += '<label class="rp-field"><span>' + (list.length ? 'Or type your own' : 'Type it in') + '</span><input data-f="w.' + key + '" maxlength="24" value="' + esc(d[key]) + '" autocomplete="off"></label>';
    h += '<p class="rp-soft">' + (d.step === 1 ? 'Your table decides what each origin means. Write the details in the Story step.' : 'Add your calling’s abilities on the character sheet, in the words your group uses.') + '</p>';
  } else if (d.step === 3) {
    const left = POINTS - spent(vals);
    h += '<div class="rp-line spread"><span class="rp-h2">Stats</span>' + (d.method === 'buy' ? '<span class="rp-goldt">' + plural(left, 'point', 'points') + ' left</span>' : '') + '</div>';
    h += '<div class="rp-seg" role="radiogroup" aria-label="How to set stats">' + [['buy', 'Point buy'], ['roll', 'Roll dice'], ['quick', 'Quick set']].map(([k, n]) => '<button type="button" role="radio" aria-checked="' + (d.method === k) + '" data-act="w-method" data-arg="' + k + '">' + n + '</button>').join('') + '</div>';
    if (d.method === 'roll') h += '<button type="button" class="rp-btn" data-act="w-roll">' + I.die + ' Roll all six (4d6, drop the lowest)</button>';
    d.stats.forEach((s, i) => {
      h += '<div class="rp-card rp-stat"><span class="rp-row-t"><strong>' + esc(s) + '</strong><span>' + esc(rs.hints[i] || '') + '</span></span>';
      if (d.method === 'buy') h += '<button type="button" class="rp-sq" data-act="w-stat" data-arg="' + i + ':-1" aria-label="Lower ' + esc(s) + '">−</button>';
      else if (i > 0) h += '<button type="button" class="rp-sq" data-act="w-swap" data-arg="' + i + '" aria-label="Swap ' + esc(s) + ' with the stat above">' + I.up + '</button>';
      else h += '<span class="rp-sq ghost"></span>';
      h += '<span class="rp-val"><strong>' + vals[i] + '</strong><span>' + signed(mod(vals[i])) + '</span></span>';
      if (d.method === 'buy') h += '<button type="button" class="rp-sq" data-act="w-stat" data-arg="' + i + ':1" aria-label="Raise ' + esc(s) + '">+</button>';
      h += '</div>';
    });
    h += '<p class="rp-soft">' + (d.method === 'buy' ? 'Each stat goes from 8 to 15. Higher stats cost more points.' : 'Use the arrows to move a number up to the stat you want it on.') + '</p>';
  } else if (d.step === 4) {
    h += '<label class="rp-field"><span>Starting gear, one item per line</span><textarea data-f="w.gear" rows="6" maxlength="1500" placeholder="Longbow and 20 arrows&#10;Traveler’s cloak&#10;Rope (50 ft)">' + esc(d.gear) + '</textarea></label>';
    h += '<div class="rp-card rp-rowc"><span class="rp-row-t"><strong>Gold</strong><span>Or credits, or cash</span></span>' + stepper('w-gold', d.gold, 'gold') + '</div>';
  } else {
    [['look', 'What they look like', 'Tall, scar across one cheek, always cold'], ['goal', 'What they want', 'Find the brother who went missing at sea'], ['fear', 'What they fear', 'Deep water'], ['bond', 'Who they trust in the party', '']].forEach(([k, l, p]) => {
      h += '<label class="rp-field"><span>' + l + '</span><textarea data-f="w.' + k + '" rows="2" maxlength="300" placeholder="' + esc(p) + '">' + esc(d[k]) + '</textarea></label>';
    });
  }
  h += '</div><footer class="rp-foot"><button type="button" class="rp-btn" data-act="w-prev">' + (d.step ? 'Back' : 'Cancel') + '</button><button type="button" class="rp-primary" data-act="w-next">' + (d.step < 5 ? 'Next: ' + STEPS[d.step + 1] : 'Create character') + '</button></footer>';
  return h;
}
async function finishWizard(d) {
  if (Object.keys(D.chars).length >= charMax()) { say('You can have up to ' + charMax() + ' characters' + (charMax() < MAX_CHARS ? ' on a free account' : '') + '. Delete one first.'); return; }
  const rs = RULESETS[d.rs] || RULESETS.fantasy, mx = maxHealth(d.vals, 1);
  const ch = { id: newId(), name: clean(d.name), color: d.color, rs: d.rs, stats: d.stats.slice(), vals: d.vals.slice(), origin: clean(d.origin, 24), calling: clean(d.calling, 24),
    level: 1, xp: 0, hp: mx, max: mx, def: defense(d.vals), conds: [], resources: rs.resources.map(r => ({ name: r.name, max: r.max, used: 0 })), abilities: [],
    gear: String(d.gear || '').slice(0, 1500), gold: d.gold | 0, look: d.look, goal: d.goal, fear: d.fear, bond: d.bond, notes: '', camp: null, createdAt: Date.now() };
  await saveChar(ch);
  if (d.camp && camp(d.camp)) { ch.linkedAt = Date.now(); try { await linkChar(d.camp, ch); } catch (e) { oops(e); } }
  haptic(20);
  st.stack[st.stack.length - 1] = { v: 'sheet', id: ch.id };
  st.tab = 'overview'; st.lastRoll = null;
  render();
}

// ── Character sheet ──────────────────────────────────
function sheetView(t) {
  const ch = D.chars[t.id];
  if (!ch) return head('Character', '') + '<div class="rp-scroll">' + empty('This character was deleted') + '</div>';
  const names = statsOf(ch), c = ch.camp && camp(ch.camp), p = ch.hp / Math.max(1, ch.max);
  let h = '<header class="rp-head"><button type="button" class="rp-icon" data-act="back" aria-label="Back">' + I.back + '</button>' + av(ch.name, ch.color, 46)
    + '<div class="rp-title left"><h1>' + esc(ch.name) + '</h1><span>Lv ' + (ch.level || 1) + ' ' + esc([ch.origin, ch.calling].filter(Boolean).join(' ')) + ' · ' + (ch.xp || 0).toLocaleString() + ' XP</span></div></header><div class="rp-scroll">';
  if (st.tab === 'overview') {
    h += '<div class="rp-card rp-hp"><div class="rp-line spread"><span class="rp-hpnum"><span class="rp-label">Health</span><strong style="color:' + hpColor(p) + '">' + ch.hp + '<small> / ' + ch.max + '</small></strong></span><span class="rp-line"><span class="rp-mini"><strong>' + ch.def + '</strong><span>DEFENSE</span></span><span class="rp-mini"><strong>' + (ch.level || 1) + '</strong><span>LEVEL</span></span></span></div>'
      + bar(ch.hp, ch.max) + '<div class="rp-pad">' + [-5, -1, 1, 5].map(n => '<button type="button" class="' + (n < 0 ? 'hurt' : 'heal') + '" data-act="hp" data-arg="' + n + '">' + (n > 0 ? '+' : '−') + Math.abs(n) + '</button>').join('') + '</div></div>';
    h += label('Conditions · tap to toggle') + '<div class="rp-chips">' + CONDITIONS.map(n => { const on = (ch.conds || []).includes(n); return '<button type="button" class="rp-chip cond' + (on ? (GOOD_CONDITIONS[n] ? ' good' : ' bad') : '') + '" data-act="cond" data-arg="' + n + '" aria-pressed="' + on + '">' + n + '</button>'; }).join('') + '</div>';
    h += label('Tap a stat to roll' + (c && c.live && c.live.on ? ' · the party sees it' : '')) + '<div class="rp-grid3 tight">' + names.map((n, i) => '<button type="button" class="rp-card rp-statbtn" data-act="roll-stat" data-arg="' + i + '"><span>' + esc(n) + '</span><b>' + signed(mod(ch.vals[i])) + '</b></button>').join('') + '</div>';
    if (st.lastRoll) h += '<div class="rp-rolled ' + st.lastRoll.kind + '">' + I.die + '<span>' + esc(st.lastRoll.label + ': ' + st.lastRoll.text) + (st.lastRoll.kind === 'crit' ? ' · critical!' : st.lastRoll.kind === 'fumble' ? ' · fumble' : '') + '</span><strong>' + st.lastRoll.total + '</strong></div>';
    h += label('Resources · tap a dot to use it');
    (ch.resources || []).forEach((r, i) => {
      h += '<div class="rp-card rp-rowc"><span class="rp-row-t"><strong>' + esc(r.name) + '</strong><span>' + (r.max - r.used) + ' of ' + r.max + ' left</span></span><span class="rp-pips">';
      for (let k = 0; k < r.max; k++) h += '<button type="button" data-act="pip" data-arg="' + i + ':' + k + '" aria-label="' + esc(r.name) + ' ' + (k + 1) + (k < r.max - r.used ? ', ready' : ', used') + '" class="' + (k < r.max - r.used ? 'on' : '') + '"></button>';
      h += '</span></div>';
    });
    h += '<div class="rp-grid2"><button type="button" class="rp-btn" data-act="res-add">' + I.plus + ' Add resource</button><button type="button" class="rp-btn" data-act="res-rest">Rest: refill all</button></div>';
  } else if (st.tab === 'abilities') {
    h += label('Abilities, spells and tricks');
    if (!(ch.abilities || []).length) h += empty('Nothing here yet', 'Add what your character can do, in your own words.');
    (ch.abilities || []).forEach((a, i) => { h += '<div class="rp-card rp-ability"><div class="rp-line spread"><strong>' + esc(a.name) + '</strong><button type="button" class="rp-link" data-act="ab-del" data-arg="' + i + '">Remove</button></div>' + (a.text ? '<p>' + esc(a.text) + '</p>' : '') + '</div>'; });
    h += '<button type="button" class="rp-btn" data-act="ab-add">' + I.plus + ' Add ability</button>';
    h += label('Stats') + names.map((n, i) => '<div class="rp-card rp-rowc"><span class="rp-row-t"><strong>' + esc(n) + '</strong></span>' + stepper('stat-edit', ch.vals[i] + ' (' + signed(mod(ch.vals[i])) + ')', n, true).replace(/data-act="stat-edit"/g, 'data-act="stat-edit" data-i="' + i + '"') + '</div>').join('');
  } else if (st.tab === 'gear') {
    h += '<div class="rp-card rp-rowc"><span class="rp-row-t"><strong>Gold</strong></span>' + stepper('gold', ch.gold | 0, 'gold') + '</div>';
    h += '<label class="rp-field"><span>Gear, one item per line</span><textarea data-f="c.gear" rows="12" maxlength="1500">' + esc(ch.gear || '') + '</textarea></label>';
  } else {
    h += label('Campaign');
    const mine = Object.keys(D.camps).filter(id => !isGM(D.camps[id]));
    h += '<div class="rp-chips"><button type="button" class="rp-chip" data-act="char-camp" data-arg="" aria-pressed="' + !ch.camp + '">None</button>' + mine.map(id => '<button type="button" class="rp-chip" data-act="char-camp" data-arg="' + esc(id) + '" aria-pressed="' + (ch.camp === id) + '">' + esc(D.camps[id].name) + '</button>').join('') + '</div>';
    [['look', 'Looks'], ['goal', 'Wants'], ['fear', 'Fears'], ['bond', 'Trusts']].forEach(([k, l]) => { h += '<label class="rp-field"><span>' + l + '</span><textarea data-f="c.' + k + '" rows="2" maxlength="300">' + esc(ch[k] || '') + '</textarea></label>'; });
    h += '<label class="rp-field"><span>Notes</span><textarea data-f="c.notes" rows="6" maxlength="3000">' + esc(ch.notes || '') + '</textarea></label>';
    h += '<div class="rp-card rp-rowc"><span class="rp-row-t"><strong>Experience</strong><span>' + (ch.xp || 0).toLocaleString() + ' XP</span></span><button type="button" class="rp-btn small" data-act="xp-add">Add XP</button></div>';
    h += '<button type="button" class="rp-primary" data-act="level-up">' + I.star + ' Level up to ' + ((ch.level || 1) + 1) + '</button>';
    h += '<button type="button" class="rp-btn danger" data-act="char-del">Delete character</button>';
  }
  h += '</div><nav class="rp-tabs" aria-label="Character sheet">' + [['overview', 'Overview', I.heart], ['abilities', 'Abilities', I.list], ['gear', 'Gear', I.bag], ['notes', 'Notes', I.note]]
    .map(([k, n, ic]) => '<button type="button" data-act="tab" data-arg="' + k + '" aria-current="' + (st.tab === k ? 'page' : 'false') + '">' + ic + n + '</button>').join('') + '</nav>';
  return h;
}
function rollStat(ch, i) {
  const c = ch.camp && camp(ch.camp), rsKey = c ? c.rs : ch.rs, r = statCheck(rsKey, ch.vals[i]), name = statsOf(ch)[i];
  st.lastRoll = { label: name + ' check', text: r.text, total: r.total, kind: r.kind };
  haptic(r.kind ? 40 : 15);
  if (c && c.live && c.live.on) addRoll(ch.camp, { who: ch.name, label: name + ' check', total: r.total, nat: r.nat, kind: r.kind, hidden: false, s: c.live.session || 0 });
  render(true);
}

// ── New campaign ─────────────────────────────────────
function campNewView(t) {
  const d = t.d;
  let h = head('New Campaign', '') + '<div class="rp-scroll">';
  h += cover(d.cover, 104, '<span class="rp-cover-name">' + esc(d.name || 'Your campaign') + '</span><button type="button" class="rp-cover-btn" data-act="cn-cover">Change cover</button>');
  h += '<label class="rp-field"><span>Campaign name</span><input data-f="n.name" maxlength="' + NAME_MAX + '" value="' + esc(d.name) + '" placeholder="Ashes of Varn" autocomplete="off"></label>';
  h += label('Rule set') + '<div class="rp-grid2">' + RS_ORDER.map(k => '<button type="button" class="rp-card rp-rs" data-act="cn-rs" data-arg="' + k + '" aria-pressed="' + (d.rs === k) + '"><strong>' + esc(RULESETS[k].name) + '</strong><span>' + esc(RULESETS[k].blurb) + '</span></button>').join('') + '</div>';
  h += '<div class="rp-chips">' + d.stats.map(s => '<span class="rp-chip static">' + esc(s) + '</span>').join('') + '<button type="button" class="rp-link" data-act="cn-rename">' + (d.renaming ? 'Done' : 'Rename stats') + '</button></div>';
  if (d.renaming) h += '<div class="rp-grid2">' + d.stats.map((s, i) => '<label class="rp-field"><span>Stat ' + (i + 1) + '</span><input data-f="n.stat" data-i="' + i + '" maxlength="16" value="' + esc(s) + '"></label>').join('') + '</div>';
  h += '<div class="rp-card rp-list"><div class="rp-row"><span class="rp-row-t"><strong>Players</strong><span>Not counting you</span></span>' + stepper('cn-max', 'Up to ' + d.maxPlayers, 'players', true) + '</div>'
    + '<label class="rp-row"><span class="rp-row-t"><strong>Sessions</strong><span>When you usually play</span></span><input class="rp-inline" data-f="n.sched" maxlength="40" value="' + esc(d.sched) + '" placeholder="Every other Sat, 7 PM"></label>'
    + toggle('cn-limits', d.limits, 'Content limits', 'Players mark topics privately before play')
    + toggle('cn-hp', d.showHp, 'Players see creature health', 'Off shows Healthy / Bloodied / Down') + '</div>';
  h += '</div><footer class="rp-foot col"><button type="button" class="rp-primary" data-act="cn-create">Create and invite players</button><span class="rp-soft center">Next you get a code and QR your players use to join</span></footer>';
  return h;
}

// ── Campaign page ────────────────────────────────────
function campView(t) {
  const c = camp(t.id);
  if (!c) return head('Campaign', '') + '<div class="rp-scroll">' + empty('This campaign is gone', 'The Game Master may have deleted it, or removed you.') + '</div>';
  const gm = isGM(c), members = Object.keys(c.members || {}), live = c.live && c.live.on, ch = myChar(c);
  let h = head(c.name, rsOf(c).name + (c.session ? ' · Session ' + c.session : ''), gm ? '<button type="button" class="rp-icon" data-act="c-settings" aria-label="Campaign settings">' + I.gear + '</button>' : '', false) + '<div class="rp-scroll">';
  h += cover(c.cover, 92, '<span class="rp-cover-name">' + esc(c.name) + '</span>' + (live ? '<span class="rp-cover-btn live">Live</span>' : ''));
  if (gm) { // v594: start first; the code and friends are one "Invite players" sheet, and the settings sit behind the gear
    h += '<button type="button" class="rp-primary" data-act="' + (live ? 'open-gm' : 'start') + '" data-arg="' + esc(t.id) + '">' + (live ? 'Open the GM screen' : 'Start session ' + ((c.session || 0) + 1)) + '</button>';
  } else {
    if (live) h += '<button type="button" class="rp-primary" data-act="open-live" data-arg="' + esc(t.id) + '">Join the session</button>';
    h += label('Your character');
    if (ch) h += '<button type="button" class="rp-card rp-rowc" data-act="open-char" data-arg="' + esc(ch.id) + '">' + av(ch.name, ch.color, 44) + '<span class="rp-row-t"><strong>' + esc(ch.name) + '</strong><span>Lv ' + (ch.level || 1) + ' ' + esc(ch.calling || '') + ' · Health ' + ch.hp + ' / ' + ch.max + '</span></span><span class="rp-link" data-act="pick" data-arg="' + esc(t.id) + '">Change</span></button>';
    else h += '<button type="button" class="rp-card rp-rowc rp-new" data-act="pick" data-arg="' + esc(t.id) + '">' + I.plus + '<span class="rp-row-t"><strong>Pick your character</strong><span>Choose one you made, or make a new one for ' + esc(rsOf(c).name) + '</span></span></button>';
  }
  h += gm ? '<div class="rp-line spread">' + label('Players' + (members.length || c.maxPlayers ? ' ' + members.length + (c.maxPlayers ? ' of ' + c.maxPlayers : '') : '')) + '<button type="button" class="rp-link rp-invitelink" data-act="invite">+ Invite players</button></div>' : label('Party');
  if (!members.length) h += empty('Nobody has joined yet', gm ? 'Tap Invite players to ask friends or share the code.' : 'Share the campaign code with your players.');
  if (!gm) h += '<div class="rp-card rp-rowc"><span class="rp-av gm" style="--sz:40px">GM</span><span class="rp-row-t"><strong>' + esc(c.gmName) + '</strong><span>Game Master</span></span></div>';
  members.forEach(uid => {
    const m = c.members[uid], x = m.char;
    h += (gm ? '<button type="button" class="rp-card rp-rowc" data-act="member" data-arg="' + esc(uid) + '">' : '<div class="rp-card rp-rowc">') + av(x ? x.name : m.name, x ? x.color : '#5b5f66', 40) + '<span class="rp-row-t"><strong>' + esc(x ? x.name : m.name) + '</strong><span>' + (x ? esc(m.name) + ' · Lv ' + (x.level || 1) + ' ' + esc(x.calling || '') : esc(uid === myUid() ? 'No character yet' : 'Hasn’t picked a character')) + '</span></span>'
      + (x ? '<span class="rp-hpmini">' + x.hp + '/' + x.max + '</span>' : '') + (gm ? CHEV + '</button>' : '</div>');
  });
  if (gm) return h + gmRows(c) + '</div>';
  if (c.limits) h += label('Content limits') + '<button type="button" class="rp-card rp-rowc" data-act="limits"><span class="rp-row-t"><strong>Topics to keep out of the game</strong><span>Only you and the Game Master can see this</span></span>' + CHEV + '</button>';
  h += label('Journal') + journalHTML(c);
  h += '<button type="button" class="rp-btn danger" data-act="c-leave">Leave campaign</button>';
  return h + '</div>';
}
const newest = o => Object.keys(o || {}).map(k => Object.assign({ k }, o[k])).sort((a, b) => b.at - a.at);
function journalHTML(c) {
  const hand = newest(c.handouts), recs = newest(c.recaps);
  let h = hand.length ? '' : '<p class="rp-soft">' + (isGM(c) ? 'Handouts you share during a session are kept here, with a recap of each session.' : 'Handouts the Game Master shares are kept here.') + '</p>';
  hand.slice(0, 20).forEach(x => { h += '<button type="button" class="rp-card rp-rowc" data-act="read-handout" data-arg="' + esc(x.k) + '">' + '<span class="rp-ico small">' + I.pic + '</span><span class="rp-row-t"><strong>' + esc(x.title) + '</strong><span>' + new Date(x.at).toLocaleDateString() + '</span></span></button>'; });
  if (recs.length) {
    h += label('Session recaps');
    recs.slice(0, 30).forEach(r => { h += '<button type="button" class="rp-card rp-rowc" data-act="open-recap" data-arg="' + esc(r.k) + '"><span class="rp-ico small">' + I.star + '</span><span class="rp-row-t"><strong>Session ' + (r.session || '?') + '</strong><span>' + new Date(r.at).toLocaleDateString() + (r.xp ? ' · +' + r.xp + ' XP' : '') + '</span></span></button>'; });
  }
  return h;
}
// The Game Master's two quiet rows under the players
function gmRows(c) {
  const nh = Object.keys(c.handouts || {}).length, nr = Object.keys(c.recaps || {}).length;
  const row = (act, title, sub) => '<button type="button" class="rp-row" data-act="' + act + '"><span class="rp-row-t"><strong>' + title + '</strong><span>' + sub + '</span></span>' + CHEV + '</button>';
  return '<div class="rp-card rp-list rp-gmrows">' + row('journal', 'Journal', nh || nr ? plural(nh, 'handout', 'handouts') + ' · ' + plural(nr, 'recap', 'recaps') : 'Handouts and recaps')
    + (c.limits ? row('limits', 'Players’ content limits', 'Only you can see them') : '') + '</div>';
}

// ── Game Master screen ───────────────────────────────
function gmView(t) {
  const c = camp(t.id);
  if (!c) return head('Game Master', '') + '<div class="rp-scroll">' + empty('This campaign is gone') + '</div>';
  const L = c.live || {};
  if (!L.on) return head(c.name + ' · GM', 'No session running') + '<div class="rp-scroll">' + empty('No session is running', 'Start one to track turns, health and rolls.') + '<button type="button" class="rp-primary" data-act="start" data-arg="' + esc(t.id) + '">Start session ' + ((c.session || 0) + 1) + '</button></div>';
  const list = orderList(c);
  if (st.sel && !list.find(e => e.id === st.sel)) st.sel = null;
  let h = head(c.name + ' · GM', 'Session ' + (L.session || 1) + ' · Round ' + (L.round || 1) + ' · Code ' + c.code);
  h += '<div class="rp-tools">' + [['hidden', 'Hidden roll', I.eye], ['handout', 'Handout', I.pic], ['creature', 'Creature', I.plus], ['notes', 'Notes', I.note]].map(([a, n, ic]) => '<button type="button" data-act="' + a + '">' + ic + n + '</button>').join('') + '</div><div class="rp-scroll">';
  h += '<div class="rp-line spread">' + label('Turn order') + '<button type="button" class="rp-link" data-act="order">Set initiative</button></div>';
  if (list.length && !st.sel) h += '<p class="rp-soft">Tap someone, then use the buttons at the bottom to damage or heal them.</p>';
  if (!list.length) h += empty('Nobody in the turn order', 'Players appear once they pick a character. Add creatures with the button above.');
  list.forEach(e => {
    const s = entryStats(c, e), cur = L.turn === e.id, sel = st.sel === e.id;
    h += '<button type="button" class="rp-card rp-ent' + (cur ? ' cur' : '') + (sel ? ' sel' : '') + '" data-act="sel" data-arg="' + esc(e.id) + '" aria-pressed="' + sel + '"><span class="rp-init">' + (e.init || 0) + '</span>' + av(s.name, s.color, 34)
      + '<span class="rp-row-t"><span class="rp-line spread"><strong>' + esc(s.name) + '</strong><b style="color:' + (s.hp <= 0 ? '#ff6b6b' : '#d8c8a6') + '">' + (s.hp <= 0 ? 'Down' : s.hp + ' / ' + s.max) + '</b></span>' + bar(s.hp, s.max)
      + '<span>' + esc([cur ? 'Their turn' : '', s.player, s.npc && !c.showHp ? 'Players see: ' + statusWord(s.hp, s.max) : '', (s.conds || []).join(', '), s.gone ? 'Left the campaign' : ''].filter(Boolean).join(' · ')) + '</span></span></button>';
  });
  if (st.sel) h += '<button type="button" class="rp-btn" data-act="conds">Conditions for ' + esc(entryStats(c, list.find(e => e.id === st.sel)).name) + '</button>';
  // Spotlight: turns ended plus rolls made this session, per player
  const spot = {}, sess = L.session || 0;
  Object.keys(c.members || {}).forEach(u => { spot[u] = ((L.spot && L.spot[u]) | 0); });
  Object.values(c.rolls || {}).forEach(r => { if (r.s === sess && spot[r.by] != null) spot[r.by]++; });
  const tot = Object.values(spot).reduce((a, b) => a + b, 0);
  if (tot > 0) {
    const rows = Object.keys(spot).map(u => ({ u, n: spot[u], s: entryStats(c, { kind: 'pc', uid: u }) })).sort((a, b) => b.n - a.n);
    const quiet = rows[rows.length - 1];
    h += '<div class="rp-card rp-spot"><div class="rp-line spread"><strong>Spotlight tonight</strong>' + (rows.length > 1 && quiet.n / tot < 0.5 / rows.length * 1.6 ? '<span class="rp-goldt">' + esc(quiet.s.name) + ' has been quiet</span>' : '') + '</div><span class="rp-spotbar">'
      + rows.map(r => '<span style="flex:' + Math.max(r.n, 0.2) + ';background:' + esc(r.s.color) + '"></span>').join('') + '</span><span class="rp-soft">' + rows.map(r => esc(r.s.name) + ' ' + Math.round(r.n / tot * 100) + '%').join(' · ') + '</span></div>';
  }
  h += feed(c, true);
  h += '</div><footer class="rp-foot col"><div class="rp-pad five">' + [-10, -5, -1, 1, 5].map(n => '<button type="button" class="' + (n < 0 ? 'hurt' : 'heal') + '" data-act="gm-hp" data-arg="' + n + '"' + (st.sel ? '' : ' disabled') + '>' + (n > 0 ? '+' : '−') + Math.abs(n) + '</button>').join('') + '</div>'
    + '<div class="rp-line"><button type="button" class="rp-btn" data-act="end" data-arg="' + esc(t.id) + '">End session</button><button type="button" class="rp-primary grow" data-act="next" data-arg="' + esc(t.id) + '"' + (list.length ? '' : ' disabled') + '>Next turn</button></div></footer>';
  return h;
}
function feed(c, gm) {
  const sess = (c.live && c.live.session) || 0;
  const rolls = Object.values(c.rolls || {}).filter(r => r.s === sess).sort((a, b) => b.at - a.at).slice(0, 8);
  if (!rolls.length) return label('Table rolls') + '<p class="rp-soft">Rolls made from character sheets and the dice show up here.</p>';
  return label('Table rolls') + '<div class="rp-feed">' + rolls.map(r => '<span><span>' + esc(r.who) + ' · ' + esc(r.label) + '</span><b class="' + (r.kind || '') + '">' + (r.hidden && !(gm && r.secret != null) ? '?' : r.hidden ? r.secret + ' (hidden)' : r.total + (r.kind === 'crit' ? ', critical!' : r.kind === 'fumble' ? ', fumble' : '')) + '</b></span>').join('') + '</div>';
}
async function startSession(id) {
  const c = camp(id);
  if (!c) return;
  const n = (c.session || 0) + 1, order = {};
  Object.keys(c.members || {}).forEach(u => { if (c.members[u].char) order['p_' + u] = { kind: 'pc', uid: u, name: c.members[u].char.name, init: 0 }; });
  const first = Object.keys(order)[0] || null;
  try {
    await campUpdate(id, { session: n, rolls: null, live: { on: true, session: n, round: 1, turn: first, startedAt: Date.now(), order } });
    st.sel = null;
    if (top().v === 'gm') replace({ v: 'gm', id }); else st.stack.push({ v: 'gm', id });
    st.sheet = { k: 'order' };
    render();
  } catch (e) { oops(e); }
}
// Players who picked a character after the session started join the turn order
function addLatecomers(id) {
  const c = camp(id);
  if (!c || !isGM(c) || !c.live || !c.live.on) return;
  const o = c.live.order || {}, u = {};
  Object.keys(c.members || {}).forEach(uid => { if (c.members[uid].char && !o['p_' + uid]) u['live/order/p_' + uid] = { kind: 'pc', uid, name: c.members[uid].char.name, init: 0 }; });
  if (Object.keys(u).length) campUpdate(id, u).catch(() => {});
}
function nextTurn(id) {
  const c = camp(id);
  if (!c || !c.live || !c.live.on) return;
  const list = orderList(c);
  if (!list.length) return;
  const at = list.findIndex(e => e.id === c.live.turn);
  if (at < 0) { campUpdate(id, { 'live/turn': list[0].id }).catch(oops); return; }
  const i = at, cur = list[i], j = (i + 1) % list.length;
  const patch = { 'live/turn': list[j].id, 'live/round': (c.live.round || 1) + (j === 0 ? 1 : 0) };
  if (cur && cur.kind === 'pc' && cur.uid) patch['live/spot/' + cur.uid] = ((c.live.spot && c.live.spot[cur.uid]) | 0) + 1;
  if (isGM(c)) patch['live/started'] = true;
  haptic(15);
  campUpdate(id, patch).catch(oops);
}
function gmHp(id, n) {
  const c = camp(id), e = c && orderList(c).find(x => x.id === st.sel);
  if (!e) return;
  haptic(n < 0 ? 25 : 12);
  if (e.kind === 'pc') {
    const ch = c.members[e.uid] && c.members[e.uid].char;
    if (!ch) return;
    campUpdate(id, { ['members/' + e.uid + '/char/hp']: Math.max(0, Math.min(ch.max, ch.hp + n)), ['members/' + e.uid + '/char/at']: Date.now() }).catch(oops);
  } else campUpdate(id, { ['live/order/' + e.id + '/hp']: Math.max(0, Math.min(e.max, (e.hp | 0) + n)) }).catch(oops);
}

// ── Player's live view ───────────────────────────────
function liveView(t) {
  const c = camp(t.id);
  if (!c) return head('Session', '') + '<div class="rp-scroll">' + empty('This campaign is gone') + '</div>';
  const L = c.live || {}, ch = myChar(c), uid = myUid();
  let h = head(c.name, L.on ? 'Session ' + (L.session || 1) + ' · Round ' + (L.round || 1) : 'Waiting for the Game Master', '', true) + '<div class="rp-scroll">';
  if (!L.on) return h + empty('No session is running', 'This screen comes alive when ' + c.gmName + ' starts the session.') + '</div>';
  if (!ch) h += '<button type="button" class="rp-card rp-rowc rp-new" data-act="pick" data-arg="' + esc(t.id) + '">' + I.plus + '<span class="rp-row-t"><strong>Pick your character</strong><span>So you join the turn order</span></span></button>';
  const list = orderList(c), i = list.findIndex(e => e.id === L.turn), cur = list[i], mineIdx = list.findIndex(e => e.kind === 'pc' && e.uid === uid);
  h += label('Turn order') + '<div class="rp-strip">' + list.map(e => { const s = entryStats(c, e); return '<span class="' + (e.id === L.turn ? 'cur' : '') + '">' + av(s.name, s.color, 36) + '<b>' + esc(shortName(s.name)) + '</b></span>'; }).join('') + '</div>';
  if (cur) {
    const s = entryStats(c, cur), mine = cur.kind === 'pc' && cur.uid === uid;
    const after = list.length > 1 ? list.slice(i + 1).concat(list.slice(0, i)).slice(0, 2).map(e => entryStats(c, e).name) : [];
    const wait = mineIdx < 0 ? -1 : (mineIdx - i + list.length) % list.length;
    h += '<div class="rp-turn" style="--c:' + esc(s.color) + '"><strong>' + (mine ? 'Your turn, ' + esc(s.name) : esc(s.name) + '’s turn') + '</strong>'
      + (mine && ch ? '<span>Health ' + ch.hp + ' / ' + ch.max + ((ch.conds || []).length ? ' · ' + esc(ch.conds.join(', ')) : '') + '</span>' : '')
      + '<span>' + (mine ? (after.length ? esc(after[0]) + ' is next' + (after[1] ? ', then ' + esc(after[1]) : '') : '') : wait > 0 ? (wait === 1 ? 'You’re up next' : 'You’re up in ' + wait + ' turns') : '') + '</span></div>';
  }
  const hand = Object.keys(c.handouts || {}).map(k => Object.assign({ k }, c.handouts[k])).sort((a, b) => b.at - a.at)[0];
  if (hand && hand.at > (L.startedAt || 0)) h += '<button type="button" class="rp-card rp-hand" data-act="read-handout" data-arg="' + esc(hand.k) + '"><span class="rp-ico">' + I.pic + '</span><span class="rp-row-t"><span class="rp-label gold">The GM shared a handout</span><strong>' + esc(hand.title) + '</strong><span>Tap to read. It stays in the campaign journal.</span></span></button>';
  h += label('Party') + '<div class="rp-grid2">' + list.filter(e => !(e.kind === 'pc' && e.uid === uid)).map(e => {
    const s = entryStats(c, e), showNum = !s.npc || c.showHp;
    return '<span class="rp-card rp-mate"><span class="rp-line spread"><strong>' + esc(s.name) + '</strong><b style="color:' + (s.hp / s.max <= 0.25 ? '#ff8f8f' : '#b5a88f') + '">' + (showNum ? s.hp + '/' + s.max : statusWord(s.hp, s.max)) + '</b></span>' + (showNum ? bar(s.hp, s.max) : bar(1, 1, s.hp <= 0 ? '#3a3226' : '#7a6a50')) + '</span>';
  }).join('') + '</div>';
  h += feed(c, false) + '</div>';
  const myTurn = cur && cur.kind === 'pc' && cur.uid === uid;
  h += '<footer class="rp-foot"><button type="button" class="rp-btn" data-act="' + (ch ? 'open-char' : 'pick') + '" data-arg="' + esc(ch ? ch.id : t.id) + '">My sheet</button><button type="button" class="rp-btn" data-act="dice" data-arg="' + esc(t.id) + '">Roll</button><button type="button" class="rp-primary grow" data-act="next" data-arg="' + esc(t.id) + '"' + (myTurn ? '' : ' disabled') + '>End my turn</button></footer>';
  return h;
}

// ── Recap ────────────────────────────────────────────
function recapDraft(c) {
  const sess = (c.live && c.live.session) || c.session || 0;
  const rolls = Object.values(c.rolls || {}).filter(r => r.s === sess && !r.hidden);
  const crits = rolls.filter(r => r.kind === 'crit'), fumbles = rolls.filter(r => r.kind === 'fumble');
  const lines = crits.slice(0, 3).map(r => r.who + ' rolled a critical on a ' + r.label).concat(fumbles.slice(0, 2).map(r => r.who + ' fumbled a ' + r.label));
  return { session: sess, rolls: rolls.length, crits: crits.length, fumbles: fumbles.length, highlights: lines.join('\n'), summary: '', xp: 300, gold: 0, loot: '', dates: ['', '', ''] };
}
function recapNewView(t) {
  const c = camp(t.id), d = t.d;
  if (!c) return head('Recap', '') + '<div class="rp-scroll">' + empty('This campaign is gone') + '</div>';
  const pcs = Object.keys(c.members || {}).filter(u => c.members[u].char).length || 1;
  let h = head('Session ' + d.session + ' Recap', c.name) + '<div class="rp-scroll">';
  h += '<div class="rp-grid3">' + [[d.crits, 'Critical rolls', '#46d483'], [d.fumbles, 'Fumbles', '#ff8f8f'], [d.rolls, 'Dice rolled', '#f3d9a2']].map(([n, l, col]) => '<span class="rp-card rp-tile"><strong style="color:' + col + '">' + n + '</strong><span>' + l + '</span></span>').join('') + '</div>';
  h += '<label class="rp-field"><span>What happened</span><textarea data-f="r.summary" rows="4" maxlength="1500" placeholder="The party cornered the Raider Captain on the docks…">' + esc(d.summary) + '</textarea></label>';
  h += '<label class="rp-field"><span>Highlights, one per line (made from the roll log)</span><textarea data-f="r.highlights" rows="4" maxlength="800">' + esc(d.highlights) + '</textarea></label>';
  h += '<div class="rp-card rp-rowc"><span class="rp-row-t"><strong>Experience for everyone</strong><span>Added to each player’s character</span></span>' + stepper('r-xp', '+' + d.xp, 'XP', true) + '</div>';
  h += '<div class="rp-card rp-rowc"><span class="rp-row-t"><strong>Gold found</strong><span>' + (d.gold ? 'Split ' + pcs + ' ways · ' + Math.floor(d.gold / pcs) + ' each' : 'Split evenly between players') + '</span></span>' + stepper('r-gold', d.gold, 'gold', true) + '</div>';
  h += '<label class="rp-field"><span>Loot, one per line: item, then who took it</span><textarea data-f="r.loot" rows="3" maxlength="800" placeholder="Captain’s spyglass – Kestrel">' + esc(d.loot) + '</textarea></label>';
  h += label('Next session · players vote') + '<div class="rp-dates">' + d.dates.map((v, i) => '<input type="datetime-local" data-f="r.date" data-i="' + i + '" value="' + esc(v) + '" aria-label="Date option ' + (i + 1) + '">').join('') + '</div>';
  h += '</div><footer class="rp-foot"><button type="button" class="rp-btn" data-act="r-skip" data-arg="' + esc(t.id) + '">No recap</button><button type="button" class="rp-primary grow" data-act="r-send" data-arg="' + esc(t.id) + '">Send recap to the party</button></footer>';
  return h;
}
async function sendRecap(id, d) {
  const c = camp(id);
  if (!c) return;
  const pcs = Object.keys(c.members || {}).filter(u => c.members[u].char).length || 1;
  const dates = d.dates.filter(Boolean).map(v => new Date(v).getTime()).filter(n => !isNaN(n)).slice(0, 3);
  const rid = newId(), rec = { session: d.session, at: Date.now(), rolls: d.rolls, crits: d.crits, fumbles: d.fumbles, summary: String(d.summary || '').slice(0, 1500),
    highlights: String(d.highlights || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 8), xp: d.xp | 0, gold: d.gold | 0, goldEach: Math.floor((d.gold | 0) / pcs),
    loot: String(d.loot || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 12), dates };
  try {
    await campUpdate(id, { ['recaps/' + rid]: rec, live: null, rolls: null, poll: dates.length ? { recap: rid, dates, votes: null } : null });
    afterSession({ v: 'recap', id, rid });
  } catch (e) { oops(e); }
}
function afterSession(next) {
  while (st.stack.length > 1 && /^(gm|recapNew)$/.test(top().v)) st.stack.pop();
  if (next) st.stack.push(next);
  st.sheet = null;
  render();
}
function recapView(t) {
  const c = camp(t.id), r = c && c.recaps && c.recaps[t.rid];
  if (!r) return head('Recap', '') + '<div class="rp-scroll">' + empty('This recap is gone') + '</div>';
  let h = head('Session ' + r.session + ' Recap', c.name + ' · ' + new Date(r.at).toLocaleDateString()) + '<div class="rp-scroll">';
  h += '<div class="rp-grid3">' + [[r.crits | 0, 'Critical rolls', '#46d483'], [r.fumbles | 0, 'Fumbles', '#ff8f8f'], [r.rolls | 0, 'Dice rolled', '#f3d9a2']].map(([n, l, col]) => '<span class="rp-card rp-tile"><strong style="color:' + col + '">' + n + '</strong><span>' + l + '</span></span>').join('') + '</div>';
  if (r.summary) h += label('What happened') + '<p class="rp-text">' + esc(r.summary) + '</p>';
  if ((r.highlights || []).length) h += label('Highlights') + '<ul class="rp-hl">' + r.highlights.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
  h += label('Rewards') + '<div class="rp-card rp-list">' + (r.xp ? '<div class="rp-row"><span class="rp-row-t"><strong>Everyone gets</strong></span><b>+' + r.xp + ' XP</b></div>' : '') + (r.gold ? '<div class="rp-row"><span class="rp-row-t"><strong>' + r.gold + ' gold</strong></span><span class="rp-soft">' + r.goldEach + ' each</span></div>' : '')
    + (r.loot || []).map(x => '<div class="rp-row"><span class="rp-row-t"><strong>' + esc(x) + '</strong></span></div>').join('') + (!r.xp && !r.gold && !(r.loot || []).length ? '<div class="rp-row"><span class="rp-soft">No rewards this time</span></div>' : '') + '</div>';
  const poll = c.poll && c.poll.recap === t.rid ? c.poll : null;
  if (poll && (poll.dates || []).length) {
    const votes = poll.votes || {}, n = Object.keys(c.members || {}).length, gm = isGM(c), mine = votes[myUid()] || {};
    h += label(gm ? 'Next session · who can make it' : 'Next session · tap the dates you can make') + '<div class="rp-grid3">' + poll.dates.map((ts, i) => {
      const yes = Object.values(votes).filter(v => v && v[i]).length, dt = new Date(ts);
      return '<button type="button" class="rp-card rp-date" data-act="vote" data-arg="' + i + '" aria-pressed="' + !!mine[i] + '"' + (gm ? ' disabled' : '') + '><strong>' + dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + '</strong><span>' + dt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + '</span><span>' + yes + ' of ' + n + ' can</span></button>';
    }).join('') + '</div>';
    if (gm) h += '<p class="rp-soft">Pick the date with the most votes, then set it under Sessions on the campaign page.</p>';
  }
  return h + '</div>';
}

// ── Bottom sheets ────────────────────────────────────
function sheetBox(title, body, foot) {
  const fresh = st.sheetShown !== st.sheet; st.sheetShown = st.sheet;
  return '<div class="rp-veil" data-act="sheet-close"></div><section class="rp-sheet' + (fresh ? ' fresh' : '') + '" role="dialog" aria-label="' + esc(title) + '"><div class="rp-sheet-head"><button type="button" class="rp-icon small" data-act="sheet-close" aria-label="Close">' + I.x + '</button><h2>' + esc(title) + '</h2><span class="rp-gap small"></span></div><div class="rp-sheet-body">' + body + '</div>' + (foot ? '<div class="rp-sheet-foot">' + foot + '</div>' : '') + '</section>';
}
function sheetHTML() {
  const s = st.sheet, t = top();
  if (!s) return '';
  if (s.k === 'dice') {
    const d = st.dice, sharable = shareTargets();
    let b = '<div class="rp-dice">' + [4, 6, 8, 10, 12, 20, 100].map(n => '<button type="button" data-act="die" data-arg="' + n + '" aria-pressed="' + (d.s === n) + '">d' + n + '</button>').join('') + '</div>';
    b += '<div class="rp-card rp-rowc"><span class="rp-row-t"><strong>How many dice</strong></span>' + stepper('dice-n', d.n, 'dice', true) + '</div><div class="rp-card rp-rowc"><span class="rp-row-t"><strong>Bonus</strong><span>Added to the total</span></span>' + stepper('dice-m', signed(d.m), 'bonus', true) + '</div>';
    if (d.last) b += '<div class="rp-bigroll ' + d.last.kind + (d.last.fresh ? ' fresh' : '') + '"><strong>' + d.last.total + '</strong><span>' + esc(d.last.text) + '</span></div>';
    if (sharable.length) b += toggle('dice-share', d.share, 'Share with ' + sharable[0].name, 'The party sees this roll in the session');
    if (d.hist.length) b += '<div class="rp-feed">' + d.hist.slice(0, 6).map(x => '<span><span>' + esc(x.text) + '</span><b>' + x.total + '</b></span>').join('') + '</div>';
    return sheetBox('Dice', b, '<button type="button" class="rp-primary grow" data-act="dice-roll">' + I.die + ' Roll ' + d.n + 'd' + d.s + (d.m ? ' ' + signed(d.m) : '') + '</button>');
  }
  if (s.k === 'names') {
    const nm = st.names;
    let b = '<div class="rp-seg">' + [['person', 'People'], ['place', 'Places'], ['tavern', 'Taverns']].map(([k, n]) => '<button type="button" role="radio" aria-checked="' + (nm.kind === k) + '" data-act="name-kind" data-arg="' + k + '">' + n + '</button>').join('') + '</div>';
    b += '<div class="rp-names">' + nm.list.map(n => '<button type="button" data-act="name-copy" data-arg="' + esc(n) + '">' + esc(n) + '</button>').join('') + '</div><p class="rp-soft center">Tap a name to copy it.</p>';
    return sheetBox('Name ideas', b, '<button type="button" class="rp-primary grow" data-act="name-gen">New names</button>');
  }
  if (s.k === 'join') {
    return sheetBox('Join a campaign', '<label class="rp-field"><span>Campaign code from your Game Master</span><input class="rp-codein" data-f="s.code" maxlength="7" value="' + esc(s.code || '') + '" placeholder="4KX92M" autocomplete="off" autocapitalize="characters"></label>' + (s.msg ? '<p class="rp-err">' + esc(s.msg) + '</p>' : ''),
      '<button type="button" class="rp-primary grow" data-act="join-go"' + (s.busy ? ' disabled' : '') + '>' + (s.busy ? 'Joining…' : 'Join') + '</button>');
  }
  if (s.k === 'invite') {
    const c = camp(t.id);
    if (!c) return '';
    const friends = Object.entries(getFriendsData() || {}).filter(([, v]) => v && v.status === 'accepted').map(([u]) => u).sort((a, b) => friendName(a).localeCompare(friendName(b)));
    const full = c.maxPlayers && Object.keys(c.members || {}).length >= c.maxPlayers;
    let b = '';
    if (!friends.length) b = '<div class="rp-empty"><strong>No friends yet</strong><span>Add friends from Friends on your Profile, or share the code below.</span></div>';
    friends.forEach(u => {
      const joined = c.members && c.members[u], sent = s.sent && s.sent[u];
      b += '<div class="rp-card rp-rowc"><span class="rp-face">' + avatarHTML(friendAvatar(u), 40) + '</span><span class="rp-row-t"><strong>' + esc(friendName(u)) + '</strong><span>' + (joined ? 'In the campaign' : sent ? 'Invited · waiting for them' : s.loading ? 'Checking…' : 'Friend') + '</span></span>'
        + (joined ? '<span class="rp-tag gm">JOINED</span>' : sent ? '<button type="button" class="rp-btn small" data-act="inv-cancel" data-arg="' + esc(u) + '">Cancel</button>' : '<button type="button" class="rp-primary small" data-act="inv-send" data-arg="' + esc(u) + '"' + (full || s.loading ? ' disabled' : '') + '>Invite</button>') + '</div>';
    });
    if (full) b += '<p class="rp-soft">The campaign is full (' + c.maxPlayers + ' players). Raise the limit in Campaign settings to invite more.</p>';
    else if (friends.length) b += '<p class="rp-soft">They get the invite in Roleplaying and can join with one tap.</p>';
    b += '<div class="rp-card rp-code"><span class="rp-row-t"><span>Not a friend yet? Share the code</span><strong class="rp-codeval">' + esc(c.code) + '</strong></span><span class="rp-codebtns"><button type="button" class="rp-btn small" data-act="copy-code">Copy</button><button type="button" class="rp-btn small" data-act="qr">' + I.qr + ' QR</button></span></div>';
    return sheetBox('Invite players', b);
  }
  if (s.k === 'qr') {
    const c = camp(t.id);
    return sheetBox('Campaign code', '<div class="rp-qr" id="rp-qr"></div><strong class="rp-codeval center">' + esc(c ? c.code : '') + '</strong><p class="rp-soft center">Players open Roleplaying from their Profile, tap Join campaign and type the code, or scan this with their phone camera.</p>',
      '<button type="button" class="rp-btn grow" data-act="copy-code">Copy code</button><button type="button" class="rp-primary grow" data-act="share-code">Share</button>');
  }
  if (s.k === 'settings') {
    const c = camp(t.id);
    if (!c) return '';
    return sheetBox('Campaign settings', '<div class="rp-card rp-list"><button type="button" class="rp-row" data-act="c-rename"><span class="rp-row-t"><strong>Name</strong><span>' + esc(c.name) + '</span></span>' + CHEV + '</button>'
      + '<button type="button" class="rp-row" data-act="c-sched"><span class="rp-row-t"><strong>When you play</strong><span>' + esc(c.sched || 'Not set') + '</span></span>' + CHEV + '</button>'
      + '<div class="rp-row"><span class="rp-row-t"><strong>Players</strong><span>Not counting you</span></span>' + stepper('c-max', 'Up to ' + (c.maxPlayers || 8), 'players', true) + '</div>'
      + toggle('c-hp', c.showHp, 'Players see creature health', 'Off shows Healthy, Bloodied or Down') + toggle('c-limits', c.limits, 'Content limits', 'Players mark topics privately before play') + '</div>'
      + '<button type="button" class="rp-btn danger" data-act="c-del">Delete campaign</button>');
  }
  if (s.k === 'journal') { const c = camp(t.id); return c ? sheetBox('Journal', journalHTML(c)) : ''; }
  if (s.k === 'member') {
    const c = camp(t.id), m = c && c.members && c.members[s.uid], x = m && m.char;
    if (!m) return sheetBox('Player', '<p class="rp-soft">This player left the campaign.</p>');
    return sheetBox(m.name, '<div class="rp-card rp-rowc">' + av(x ? x.name : m.name, x ? x.color : '#5b5f66', 44) + '<span class="rp-row-t"><strong>' + esc(x ? x.name : 'No character yet') + '</strong><span>' + (x ? 'Lv ' + (x.level || 1) + ' ' + esc(x.calling || '') : 'They pick one from this campaign on their phone') + '</span></span>' + (x ? '<span class="rp-hpmini">Health ' + x.hp + ' / ' + x.max + '</span>' : '') + '</div>'
      + '<button type="button" class="rp-btn danger" data-act="kick" data-arg="' + esc(s.uid) + '">Remove from campaign</button>');
  }
  if (s.k === 'pick') {
    const c = camp(s.camp), list = Object.values(D.chars).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    let b = list.map(ch => '<button type="button" class="rp-card rp-rowc" data-act="pick-go" data-arg="' + esc(ch.id) + '">' + av(ch.name, ch.color, 40) + '<span class="rp-row-t"><strong>' + esc(ch.name) + '</strong><span>Lv ' + (ch.level || 1) + ' ' + esc(ch.calling || '') + ' · ' + esc((RULESETS[ch.rs] || RULESETS.fantasy).name) + (ch.camp && ch.camp !== s.camp && camp(ch.camp) ? ' · in ' + esc(camp(ch.camp).name) : '') + '</span></span></button>').join('');
    if (!list.length) b = '<p class="rp-soft">You have no characters yet.</p>';
    return sheetBox('Pick your character', b, '<button type="button" class="rp-primary grow" data-act="char-new" data-arg="' + esc(s.camp) + '">' + I.plus + ' New character for ' + esc(c ? c.name : 'this campaign') + '</button>');
  }
  if (s.k === 'creature') {
    const d = s.d;
    return sheetBox('Add creature', '<label class="rp-field"><span>Name</span><input data-f="s.name" maxlength="24" value="' + esc(d.name) + '" placeholder="Tide Raider" autocomplete="off"></label>'
      + '<div class="rp-card rp-rowc"><span class="rp-row-t"><strong>Health</strong></span>' + stepper('cr-hp', d.hp, 'health', true) + '</div>'
      + '<div class="rp-card rp-rowc"><span class="rp-row-t"><strong>Initiative</strong><span>Higher goes first</span></span>' + stepper('cr-init', d.init, 'initiative', true) + '</div>'
      + '<div class="rp-card rp-rowc"><span class="rp-row-t"><strong>How many</strong><span>Numbered 1, 2, 3…</span></span>' + stepper('cr-n', d.n, 'creatures', true) + '</div>',
    '<button type="button" class="rp-primary grow" data-act="cr-add">Add to turn order</button>');
  }
  if (s.k === 'handout') {
    return sheetBox('Share a handout', '<label class="rp-field"><span>Title</span><input data-f="s.title" maxlength="40" value="' + esc(s.title || '') + '" placeholder="A sealed letter" autocomplete="off"></label><label class="rp-field"><span>What it says</span><textarea data-f="s.text" rows="7" maxlength="2000" placeholder="My dearest Ysolde…">' + esc(s.text || '') + '</textarea></label><p class="rp-soft">It opens on every player’s phone and stays in the campaign journal.</p>',
      '<button type="button" class="rp-primary grow" data-act="handout-go">Share with the party</button>');
  }
  if (s.k === 'readHandout') {
    const c = camp(t.id), x = c && c.handouts && c.handouts[s.key];
    if (!x) return sheetBox('Handout', '<p class="rp-soft">This handout was removed.</p>');
    return sheetBox(x.title, '<p class="rp-text letter">' + esc(x.text || '') + '</p>', isGM(c) ? '<button type="button" class="rp-btn danger grow" data-act="handout-del" data-arg="' + esc(s.key) + '">Remove from journal</button>' : '');
  }
  if (s.k === 'hidden') {
    const c = camp(t.id), die = (rsOf(c).die === 'd100') ? 100 : 20;
    return sheetBox('Hidden roll', '<p class="rp-soft">Only you see the number. Players see that you rolled.</p><div class="rp-dice">' + [['d20', 20], ['d100', 100], ['2d6', 'x'], ['d6', 6]].map(([n, v]) => '<button type="button" data-act="hid-roll" data-arg="' + v + '">' + n + '</button>').join('') + '</div>'
      + (s.last ? '<div class="rp-bigroll"><strong>' + s.last.total + '</strong><span>' + esc(s.last.text) + '</span></div>' : '<p class="rp-soft center">Usual die for this campaign: d' + die + '</p>'));
  }
  if (s.k === 'notes') {
    return sheetBox('Game Master notes', '<label class="rp-field"><span>Only you can read these</span><textarea data-f="s.notes" rows="14" maxlength="5000">' + esc(st.notes) + '</textarea></label>' + (s.loading ? '<p class="rp-soft">Loading…</p>' : ''), '<button type="button" class="rp-primary grow" data-act="sheet-close">Done</button>');
  }
  if (s.k === 'limits') {
    const c = camp(t.id);
    if (isGM(c)) {
      const all = s.all || {}, keys = Object.keys(all);
      return sheetBox('Players’ limits', s.loading ? '<p class="rp-soft">Loading…</p>' : keys.length ? keys.map(u => '<div class="rp-card rp-ability"><strong>' + esc((c.members[u] && c.members[u].name) || 'A player') + '</strong><p>' + esc(all[u]) + '</p></div>').join('') : '<p class="rp-soft">No player has marked anything yet.</p>');
    }
    return sheetBox('Content limits', '<label class="rp-field"><span>Topics to keep out of the game</span><textarea data-f="s.limits" rows="7" maxlength="600" placeholder="Spiders, harm to animals…">' + esc(s.text || '') + '</textarea></label><p class="rp-soft">Only you and ' + esc(c ? c.gmName : 'the Game Master') + ' can see this.</p>',
      '<button type="button" class="rp-primary grow" data-act="limits-save">Save</button>');
  }
  if (s.k === 'order') {
    const c = camp(t.id), list = orderList(c);
    return sheetBox('Turn order', '<p class="rp-soft">Set everyone’s initiative. Higher goes first.</p>' + list.map(e => { const x = entryStats(c, e); return '<div class="rp-card rp-rowc">' + av(x.name, x.color, 34) + '<span class="rp-row-t"><strong>' + esc(x.name) + '</strong>' + (x.player ? '<span>' + esc(x.player) + '</span>' : '') + '</span><input class="rp-num" type="number" inputmode="numeric" min="-9" max="99" data-f="s.init" data-i="' + esc(e.id) + '" value="' + (e.init || 0) + '" aria-label="Initiative for ' + esc(x.name) + '">' + (e.kind === 'npc' ? '<button type="button" class="rp-icon small" data-act="ord-del" data-arg="' + esc(e.id) + '" aria-label="Remove ' + esc(x.name) + '">' + I.x + '</button>' : '') + '</div>'; }).join('') + (list.length ? '' : '<p class="rp-soft">Nobody yet.</p>'),
    '<button type="button" class="rp-primary grow" data-act="sheet-close">Done</button>');
  }
  if (s.k === 'conds') {
    const c = camp(t.id), e = c && orderList(c).find(x => x.id === st.sel);
    if (!e) return sheetBox('Conditions', '<p class="rp-soft">Pick someone in the turn order first.</p>');
    const x = entryStats(c, e);
    return sheetBox('Conditions · ' + x.name, '<div class="rp-chips">' + CONDITIONS.map(n => { const on = (x.conds || []).includes(n); return '<button type="button" class="rp-chip cond' + (on ? (GOOD_CONDITIONS[n] ? ' good' : ' bad') : '') + '" data-act="gm-cond" data-arg="' + n + '" aria-pressed="' + on + '">' + n + '</button>'; }).join('') + '</div>', '<button type="button" class="rp-primary grow" data-act="sheet-close">Done</button>');
  }
  return '';
}
function shareTargets() {
  const t = top(), out = [];
  const add = id => { const c = camp(id); if (c && c.live && c.live.on && !out.find(x => x.id === id)) out.push({ id, name: c.name }); };
  if (t.id && (t.v === 'live' || t.v === 'gm')) add(t.id);
  if (st.sheet && st.sheet.camp) add(st.sheet.camp);
  return out;
}

// ── Render ───────────────────────────────────────────
function render(keep) {
  if (!st.open) return;
  const el = root(), t = top(), old = el.querySelector('.rp-scroll'), y = keep && old ? old.scrollTop : 0;
  const sb = el.querySelector('.rp-sheet-body'), sy = keep && sb ? sb.scrollTop : 0;
  if (t.v === 'live' && t.id) newHandoutCheck(t.id);
  const views = { home: homeView, wizard: wizardView, sheet: sheetView, campNew: campNewView, camp: campView, gm: gmView, live: liveView, recapNew: recapNewView, recap: recapView };
  el.innerHTML = '<div class="rp-screen">' + (views[t.v] || homeView)(t) + '</div>' + sheetHTML();
  const sc = el.querySelector('.rp-scroll');
  if (sc && y) sc.scrollTop = y;
  const nb = el.querySelector('.rp-sheet-body');
  if (nb && sy) nb.scrollTop = sy;
  if (st.sheet && st.sheet.k === 'qr') drawQR();
}
function drawQR() {
  const boxEl = document.getElementById('rp-qr'), c = camp(top().id);
  if (!boxEl || !c || typeof QRCode === 'undefined') return;
  try { new QRCode(boxEl, { text: joinLink(c.code), width: 196, height: 196, colorDark: '#000000', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M }); } catch {}
}
const joinLink = code => location.origin + location.pathname + '?rpg=' + encodeURIComponent(code);
// Re-draw on new data, but never while someone is typing in a field
let pending = false;
function refresh() {
  if (!st.open) return;
  const a = document.activeElement;
  if (pressing || (a && box && box.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName))) { pending = true; return; }
  render(true);
}
function firstTurnIfFresh(id) {
  const c = camp(id), L = c && c.live;
  if (!L || !L.on || !isGM(c) || L.started || L.spot) return;
  const list = orderList(c);
  if (list.length && L.turn !== list[0].id) campUpdate(id, { 'live/turn': list[0].id }).catch(() => {});
}
onData(why => {
  if (st.open && !myUid()) { closeRpg(); return; }
  const t = top();
  if (t.v === 'gm' && t.id) { addLatecomers(t.id); firstTurnIfFresh(t.id); }
  if (t.v === 'live' && t.id) newHandoutCheck(t.id);
  refresh();
});
function newHandoutCheck(id) {
  const c = camp(id);
  if (!c || isGM(c) || !c.live || !c.live.on || st.sheet) return;
  const hand = Object.keys(c.handouts || {}).map(k => Object.assign({ k }, c.handouts[k])).sort((a, b) => b.at - a.at)[0];
  if (!hand || hand.at < (c.live.startedAt || 0)) return;
  const key = 'sk_rpg_seen_' + id;
  if (localStorage.getItem(key) === hand.k) return;
  try { localStorage.setItem(key, hand.k); } catch {}
  st.sheet = { k: 'readHandout', key: hand.k };
  haptic(30);
}

// ── Navigation ───────────────────────────────────────
function push(v) { st.stack.push(v); st.sheet = null; render(); const s = root().querySelector('.rp-scroll'); if (s) s.scrollTop = 0; }
function replace(v) { st.stack[st.stack.length - 1] = v; st.sheet = null; }
// A sheet opened from another sheet (QR from Invite, a handout from the Journal) goes back to it
const sheetBack = () => { st.sheet = (st.sheet && st.sheet.from) || null; };
function back() {
  if (st.sheet) { sheetBack(); render(true); return; }
  const t = top();
  if (t.v === 'wizard' && t.d.step > 0) { t.d.step--; render(); return; }
  if (st.stack.length <= 1) { closeRpg(); return; }
  st.stack.pop();
  st.lastRoll = null;
  render();
}
window.openRoleplaying = function(opts) {
  listen();
  loadFont();
  st.open = true;
  st.stack = [{ v: 'home' }];
  st.sheet = null;
  const el = root();
  el.classList.add('show');
  render();
  if (opts && opts.code) { st.sheet = { k: 'join', code: opts.code }; render(); }
  const b = el.querySelector('.rp-icon');
  if (b) b.focus({ preventScroll: true });
};
function closeRpg() {
  st.open = false; st.stack = []; st.sheet = null;
  if (box) { box.classList.remove('show'); box.innerHTML = ''; }
}
document.addEventListener('keydown', e => {
  if (!st.open || e.key !== 'Escape') return;
  const dlg = document.getElementById('app-dialog-overlay');
  if (dlg && dlg.classList.contains('show')) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  back();
}, true);

// ── Typing ───────────────────────────────────────────
function onInput(e) {
  const f = e.target.dataset && e.target.dataset.f;
  if (!f) return;
  const v = e.target.value, t = top(), i = e.target.dataset.i;
  const [scope, key] = f.split('.');
  if (scope === 'w') { t.d[key] = v; if (key === 'name') { const n = box.querySelector('.rp-preview strong'); if (n) n.textContent = v || 'Your character'; } }
  else if (scope === 'n') { if (key === 'stat') t.d.stats[+i] = v; else t.d[key] = v; if (key === 'name') { const n = box.querySelector('.rp-cover-name'); if (n) n.textContent = v || 'Your campaign'; } }
  else if (scope === 'r') { if (key === 'date') t.d.dates[+i] = v; else t.d[key] = v; }
  else if (scope === 'c') { const ch = D.chars[t.id]; if (ch) { ch[key] = v; saveChar(ch, true); } }
  else if (scope === 's' && st.sheet) {
    if (key === 'notes') { st.notes = v; clearTimeout(st.notesT); const id = t.id; st.notesT = setTimeout(() => setNotes(id, st.notes), 600); }
    else if (key === 'limits') st.sheet.text = v;
    else if (key === 'init') { /* saved on change */ }
    else if (st.sheet.d) st.sheet.d[key] = v;
    else st.sheet[key] = v;
  }
}
function onChange(e) {
  const f = e.target.dataset && e.target.dataset.f;
  if (f === 's.init') {
    const t = top(), n = Math.max(-9, Math.min(99, parseInt(e.target.value, 10) || 0));
    campUpdate(t.id, { ['live/order/' + e.target.dataset.i + '/init']: n }).catch(oops);
  }
  flush();
}
// A data update that arrived while typing is drawn once the field loses focus, but never between
// a finger going down on a button and its click (the button would be replaced and the tap lost)
let pressing = false;
function flush() {
  if (!pending || !st.open || pressing) return;
  const a = document.activeElement;
  if (a && box.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
  pending = false;
  render(true);
}
document.addEventListener('pointerdown', () => { pressing = true; }, true);
document.addEventListener('pointerup', () => setTimeout(() => { pressing = false; flush(); }, 80), true);
document.addEventListener('pointercancel', () => { pressing = false; }, true);
document.addEventListener('focusout', () => setTimeout(flush, 0));

// ── Taps ─────────────────────────────────────────────
async function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !box.contains(b) || b.disabled) return;
  const act = b.dataset.act, arg = b.dataset.arg, t = top();
  e.stopPropagation();
  const ch = t.v === 'sheet' ? D.chars[t.id] : null;
  switch (act) {
    case 'back': back(); return;
    case 'sheet-close': {
      const was = st.sheet && st.sheet.k;
      sheetBack(); render(true);
      if (was === 'order' && t.v === 'gm') firstTurnIfFresh(t.id);
      return;
    }
    // Home
    case 'camp-new':
      if (!canGM()) return;
      if (D.offline) { say('Campaigns need the new database rules, and they may not be published yet.'); return; }
      if (Object.keys(D.camps).length >= MAX_CAMPS) { say('You can be in up to ' + MAX_CAMPS + ' campaigns.'); return; }
      push({ v: 'campNew', d: { name: '', cover: 0, rs: 'fantasy', stats: RULESETS.fantasy.stats.slice(), maxPlayers: 5, sched: '', limits: true, showHp: false } }); return;
    case 'join': st.sheet = { k: 'join', code: '' }; render(true); setTimeout(() => { const i = box.querySelector('.rp-codein'); if (i) i.focus(); }, 50); return;
    case 'join-go': {
      const s = st.sheet; s.busy = true; s.msg = ''; render(true);
      try {
        const r = await joinCampaign(s.code, me());
        if (!r.ok) { s.busy = false; s.msg = r.msg; render(true); return; }
        st.sheet = null; haptic(20);
        push({ v: 'camp', id: r.id });
        setTimeout(() => { const c = camp(r.id); if (c && !myChar(c)) { st.sheet = { k: 'pick', camp: r.id }; render(true); } }, 900);
      } catch (err) { s.busy = false; s.msg = /permission/i.test(String(err && (err.code || err.message))) ? 'Roleplaying needs the new database rules, and they may not be published yet.' : 'Couldn’t join. Check your connection and try again.'; render(true); }
      return;
    }
    case 'open-camp': push({ v: 'camp', id: arg }); return;
    case 'open-gm': st.sel = null; push({ v: 'gm', id: arg }); addLatecomers(arg); return;
    case 'open-live': push({ v: 'live', id: arg }); return;
    case 'open-char': st.tab = 'overview'; st.lastRoll = null; push({ v: 'sheet', id: arg }); return;
    case 'char-new':
      if (Object.keys(D.chars).length >= charMax()) { say('You can have up to ' + charMax() + ' characters' + (charMax() < MAX_CHARS ? ' on a free account' : '') + '. Delete one first.'); return; }
      push({ v: 'wizard', d: newDraft(arg && camp(arg) ? arg : '') }); return;
    case 'dice': st.dice.last = null; st.dice.share = true; st.sheet = { k: 'dice', camp: arg || '' }; render(true); return;
    case 'names': st.names.list = Array.from({ length: 6 }, () => makeName(st.names.kind)); st.sheet = { k: 'names' }; render(true); return;
    // Dice and names
    case 'die': st.dice.s = +arg; render(true); return;
    case 'dice-n': st.dice.n = Math.max(1, Math.min(10, st.dice.n + +arg)); render(true); return;
    case 'dice-m': st.dice.m = Math.max(-20, Math.min(20, st.dice.m + +arg)); render(true); return;
    case 'dice-share': st.dice.share = !st.dice.share; render(true); return;
    case 'dice-roll': {
      const d = st.dice, r = rollDice(d.n, d.s), sum = r.reduce((a, x) => a + x, 0) + d.m;
      const nat = d.n === 1 ? r[0] : 0, kind = d.n === 1 && d.s === 20 ? (r[0] === 20 ? 'crit' : r[0] === 1 ? 'fumble' : '') : '';
      d.last = { total: sum, kind, text: d.n + 'd' + d.s + (d.m ? ' ' + signed(d.m) : '') + ': ' + r.join(' + ') + (d.m ? ' ' + signed(d.m).replace('+', '+ ').replace('−', '− ') : '') };
      d.hist.unshift(d.last); d.hist = d.hist.slice(0, 12);
      d.last.fresh = true; setTimeout(() => { if (d.last) d.last.fresh = false; }, 400);
      haptic(kind ? 40 : 15);
      const tg = shareTargets()[0];
      if (tg && d.share) { const c = camp(tg.id), mc = myChar(c); addRoll(tg.id, { who: isGM(c) ? 'GM' : (mc ? mc.name : me().name), label: d.n + 'd' + d.s + (d.m ? signed(d.m) : ''), total: sum, nat, kind, hidden: false, s: c.live.session || 0 }); }
      render(true); return;
    }
    case 'name-kind': st.names.kind = arg; st.names.list = Array.from({ length: 6 }, () => makeName(arg)); render(true); return;
    case 'name-gen': st.names.list = Array.from({ length: 6 }, () => makeName(st.names.kind)); render(true); return;
    case 'name-copy': try { await navigator.clipboard.writeText(arg); toast('Copied ' + arg); } catch { toast(arg); } return;
    // Character creator
    case 'w-color': t.d.color = arg; render(true); return;
    case 'w-camp': { t.d.camp = arg; const c = camp(arg); t.d.rs = c ? c.rs : 'fantasy'; t.d.stats = c ? statsOf(c) : RULESETS[t.d.rs].stats.slice(); render(true); return; }
    case 'w-rs': t.d.rs = arg; t.d.stats = RULESETS[arg].stats.slice(); render(true); return;
    case 'w-pick': t.d[t.d.step === 1 ? 'origin' : 'calling'] = arg; render(true); return;
    case 'w-method': t.d.method = arg; t.d.vals = arg === 'quick' ? QUICK_SET.slice() : arg === 'roll' ? Array.from({ length: 6 }, roll4d6) : [10, 10, 10, 10, 10, 10]; render(true); return;
    case 'w-roll': t.d.vals = Array.from({ length: 6 }, roll4d6); haptic(20); render(true); return;
    case 'w-stat': { const [i, dl] = arg.split(':').map(Number), nv = t.d.vals.slice(); nv[i] += dl; if (nv[i] < 8 || nv[i] > 15 || spent(nv) > POINTS) return; t.d.vals = nv; render(true); return; }
    case 'w-swap': { const i = +arg, v = t.d.vals; [v[i - 1], v[i]] = [v[i], v[i - 1]]; render(true); return; }
    case 'w-gold': t.d.gold = Math.max(0, Math.min(9999, (t.d.gold | 0) + +arg * 5)); render(true); return;
    case 'w-prev': back(); return;
    case 'w-next':
      if (t.d.step === 0 && !clean(t.d.name)) { say('Give your character a name first.'); return; }
      if (t.d.step < 5) { t.d.step++; render(); const s = box.querySelector('.rp-scroll'); if (s) s.scrollTop = 0; return; }
      finishWizard(t.d); return;
    // Character sheet
    case 'tab': st.tab = arg; render(); return;
    case 'hp': if (ch) { ch.hp = Math.max(0, Math.min(ch.max, ch.hp + +arg)); haptic(+arg < 0 ? 25 : 12); saveChar(ch, true); render(true); } return;
    case 'cond': if (ch) { const c = ch.conds || []; ch.conds = c.includes(arg) ? c.filter(x => x !== arg) : c.concat(arg); saveChar(ch, true); render(true); } return;
    case 'roll-stat': if (ch) rollStat(ch, +arg); return;
    case 'pip': if (ch) { const [i, k] = arg.split(':').map(Number), r = ch.resources[i], left = r.max - r.used; r.used = k < left ? r.max - k : r.max - k - 1; r.used = Math.max(0, Math.min(r.max, r.used)); saveChar(ch, true); render(true); } return;
    case 'res-add': if (ch) { const n = clean(await window.showPrompt('Name of the resource (for example Spell charges)', ''), 24); if (!n) return; const m = Math.max(1, Math.min(12, parseInt(await window.showPrompt('How many?', '3'), 10) || 3)); (ch.resources = ch.resources || []).push({ name: n, max: m, used: 0 }); saveChar(ch, true); render(true); } return;
    case 'res-rest': if (ch) { (ch.resources || []).forEach(r => { r.used = 0; }); toast('Rested: everything refilled'); saveChar(ch, true); render(true); } return;
    case 'ab-add': if (ch) { const n = clean(await window.showPrompt('Ability name', ''), 40); if (!n) return; const tx = await window.showPrompt('What does it do? (optional)', ''); (ch.abilities = ch.abilities || []).push({ name: n, text: String(tx || '').slice(0, 400) }); saveChar(ch, true); render(true); } return;
    case 'ab-del': if (ch && await ask('Remove this ability?')) { ch.abilities.splice(+arg, 1); saveChar(ch, true); render(true); } return;
    case 'stat-edit': if (ch) { const i = +b.dataset.i; ch.vals[i] = Math.max(1, Math.min(30, ch.vals[i] + +arg)); ch.def = defense(ch.vals); const mx = maxHealth(ch.vals, ch.level || 1); ch.hp = Math.max(0, ch.hp + (mx - ch.max)); ch.max = mx; saveChar(ch, true); render(true); } return;
    case 'gold': if (ch) { ch.gold = Math.max(0, (ch.gold | 0) + +arg); saveChar(ch, true); render(true); } return;
    case 'xp-add': if (ch) { const n = parseInt(await window.showPrompt('How much XP?', '100'), 10); if (!n) return; ch.xp = Math.max(0, (ch.xp || 0) + n); saveChar(ch, true); render(true); } return;
    case 'level-up': if (ch && await ask('Level ' + ch.name + ' up to ' + ((ch.level || 1) + 1) + '? Health goes up too.')) { ch.level = Math.min(30, (ch.level || 1) + 1); const mx = maxHealth(ch.vals, ch.level); ch.hp += mx - ch.max; ch.max = mx; haptic(40); saveChar(ch, true); toast(ch.name + ' is now level ' + ch.level); render(true); } return;
    case 'char-camp': if (ch) { if (arg) { ch.linkedAt = Date.now(); try { await linkChar(arg, ch); } catch (err) { oops(err); } } else { const old = ch.camp; ch.camp = null; await saveChar(ch); if (old && camp(old)) campUpdate(old, { ['members/' + myUid() + '/char']: null }).catch(() => {}); } render(true); } return;
    case 'char-del': if (ch && await ask('Delete ' + ch.name + '? This can’t be undone.')) { await deleteChar(ch.id); back(); } return;
    // New campaign
    case 'cn-cover': t.d.cover = (t.d.cover + 1) % COVERS.length; render(true); return;
    case 'cn-rs': t.d.rs = arg; t.d.stats = RULESETS[arg].stats.slice(); render(true); return;
    case 'cn-rename': t.d.renaming = !t.d.renaming; render(true); return;
    case 'cn-max': t.d.maxPlayers = Math.max(1, Math.min(8, t.d.maxPlayers + +arg)); render(true); return;
    case 'cn-limits': t.d.limits = !t.d.limits; render(true); return;
    case 'cn-hp': t.d.showHp = !t.d.showHp; render(true); return;
    case 'cn-create': {
      if (!clean(t.d.name)) { say('Give your campaign a name first.'); return; }
      b.disabled = true;
      if (!canGM()) return;
      try { const id = await createCampaign(t.d, me()); haptic(25); replace({ v: 'camp', id }); st.sheet = { k: 'qr' }; render(); }
      catch (err) { b.disabled = false; oops(err); }
      return;
    }
    // Campaign page
    case 'qr': st.sheet = { k: 'qr', from: st.sheet && st.sheet.k === 'invite' ? st.sheet : null }; render(true); return;
    case 'c-settings': st.sheet = { k: 'settings' }; render(true); return;
    case 'journal': st.sheet = { k: 'journal' }; render(true); return;
    case 'member': st.sheet = { k: 'member', uid: arg }; render(true); return;
    case 'invite': {
      const c = camp(t.id), sheet = { k: 'invite', sent: {}, loading: true };
      st.sheet = sheet; render(true);
      const friends = Object.entries(getFriendsData() || {}).filter(([, v]) => v && v.status === 'accepted').map(([u]) => u).filter(u => !(c.members && c.members[u]));
      const res = await Promise.all(friends.map(u => inviteSent(t.id, u)));
      friends.forEach((u, i) => { if (res[i]) sheet.sent[u] = true; });
      sheet.loading = false;
      if (st.sheet === sheet) render(true);
      return;
    }
    case 'inv-send': { const s = st.sheet; b.disabled = true; try { await sendInvite(t.id, arg); s.sent[arg] = true; haptic(15); toast('Invite sent to ' + friendName(arg)); } catch (err) { oops(err); } if (st.sheet === s) render(true); return; }
    case 'inv-cancel': { const s = st.sheet; try { await cancelInvite(t.id, arg); delete s.sent[arg]; } catch (err) { oops(err); } if (st.sheet === s) render(true); return; }
    case 'inv-yes': {
      const v = D.invites[arg];
      if (!v) return;
      b.disabled = true;
      try {
        const r = await joinCampaign(v.code, me());
        if (!r.ok) { declineInvite(arg); say('That campaign isn’t open anymore. The Game Master may have deleted it.'); render(true); return; }
        haptic(20);
        push({ v: 'camp', id: r.id });
        setTimeout(() => { const c = camp(r.id); if (c && !myChar(c)) { st.sheet = { k: 'pick', camp: r.id }; render(true); } }, 900);
      } catch (err) { b.disabled = false; oops(err); }
      return;
    }
    case 'inv-no': { const v = D.invites[arg]; if (v && await ask('Decline the invite to ' + v.name + '?')) { await declineInvite(arg); render(true); } return; }
    case 'copy-code': { const c = camp(t.id); try { await navigator.clipboard.writeText(c.code); toast('Code copied'); } catch { toast(c.code); } return; }
    case 'share-code': { const c = camp(t.id), txt = 'Join my SideKick campaign "' + c.name + '": open Roleplaying from your Profile and type ' + c.code; try { if (navigator.share) await navigator.share({ title: c.name, text: txt, url: joinLink(c.code) }); else { await navigator.clipboard.writeText(txt + ' ' + joinLink(c.code)); toast('Invite copied'); } } catch {} return; }
    case 'start': startSession(arg); return;
    case 'pick': st.sheet = { k: 'pick', camp: arg }; render(true); return;
    case 'pick-go': { const x = D.chars[arg], id = st.sheet.camp; if (!x) return; x.linkedAt = Date.now(); try { await linkChar(id, x); st.sheet = null; toast(x.name + ' joined ' + camp(id).name); render(true); } catch (err) { oops(err); } return; }
    case 'kick': { const c = camp(t.id), m = c.members[arg]; if (await ask('Remove ' + (m ? m.name : 'this player') + ' from ' + c.name + '?')) { removeMember(t.id, arg).catch(oops); st.sheet = null; render(true); } return; }
    case 'limits': {
      const c = camp(t.id);
      if (isGM(c)) { st.sheet = { k: 'limits', loading: true }; render(true); const all = await getAllLimits(t.id); if (st.sheet && st.sheet.k === 'limits') { st.sheet.all = all; st.sheet.loading = false; render(true); } }
      else { st.sheet = { k: 'limits', text: await getMyLimits(t.id) }; render(true); }
      return;
    }
    case 'limits-save': try { await setMyLimits(t.id, st.sheet.text); st.sheet = null; toast('Saved'); render(true); } catch (err) { oops(err); } return;
    case 'read-handout': st.sheet = { k: 'readHandout', key: arg, from: st.sheet && st.sheet.k === 'journal' ? st.sheet : null }; render(true); return;
    case 'handout-del': if (await ask('Remove this handout from the journal?')) { campUpdate(t.id, { ['handouts/' + arg]: null }).catch(oops); sheetBack(); render(true); } return;
    case 'open-recap': push({ v: 'recap', id: t.id, rid: arg }); return;
    case 'vote': { const c = camp(t.id), i = +arg, mine = (c.poll && c.poll.votes && c.poll.votes[myUid()]) || {}; campUpdate(t.id, { ['poll/votes/' + myUid() + '/' + i]: mine[i] ? null : true }).catch(oops); return; }
    case 'c-rename': { const c = camp(t.id), n = clean(await window.showPrompt('Campaign name', c.name)); if (n) campUpdate(t.id, { name: n }).catch(oops); return; }
    case 'c-sched': { const c = camp(t.id), n = await window.showPrompt('When do you play? (for example Sat Jan 3, 7 PM)', c.sched || ''); if (n != null) campUpdate(t.id, { sched: clean(n, 40) }).catch(oops); return; }
    case 'c-max': { const c = camp(t.id), n = Object.keys(c.members || {}).length, v = Math.max(1, n, Math.min(8, (c.maxPlayers || 8) + +arg)); if (v !== c.maxPlayers) campUpdate(t.id, { maxPlayers: v }).catch(oops); return; }
    case 'c-hp': { const c = camp(t.id); campUpdate(t.id, { showHp: !c.showHp }).catch(oops); return; }
    case 'c-limits': { const c = camp(t.id); campUpdate(t.id, { limits: !c.limits }).catch(oops); return; }
    case 'c-del': { const c = camp(t.id); if (await ask('Delete ' + c.name + ' for everyone? Recaps and the journal are deleted too.')) { try { await deleteCampaign(t.id, Object.entries(getFriendsData() || {}).filter(([, v]) => v && v.status === 'accepted').map(([u]) => u)); st.sheet = null; back(); } catch (err) { oops(err); } } return; }
    case 'c-leave': { const c = camp(t.id); if (await ask('Leave ' + c.name + '?')) { try { const x = myChar(c); await leaveCampaign(t.id); if (x) { x.camp = null; saveChar(x); } back(); } catch (err) { oops(err); } } return; }
    // Game Master
    case 'sel': st.sel = st.sel === arg ? null : arg; render(true); return;
    case 'gm-hp': gmHp(t.id, +arg); return;
    case 'next': nextTurn(arg); return;
    case 'end': if (await ask('End the session? You can write a recap for the party next.')) { push({ v: 'recapNew', id: arg, d: recapDraft(camp(arg)) }); } return;
    case 'order': st.sheet = { k: 'order' }; render(true); return;
    case 'ord-del': campUpdate(t.id, { ['live/order/' + arg]: null }).catch(oops); return;
    case 'conds': st.sheet = { k: 'conds' }; render(true); return;
    case 'gm-cond': {
      const c = camp(t.id), e2 = orderList(c).find(x => x.id === st.sel);
      if (!e2) return;
      const cur = entryStats(c, e2).conds || [], next = cur.includes(arg) ? cur.filter(x => x !== arg) : cur.concat(arg);
      if (e2.kind === 'pc') campUpdate(t.id, { ['members/' + e2.uid + '/char/conds']: next, ['members/' + e2.uid + '/char/at']: Date.now() }).catch(oops);
      else campUpdate(t.id, { ['live/order/' + e2.id + '/conds']: next }).catch(oops);
      return;
    }
    case 'creature': st.sheet = { k: 'creature', d: { name: '', hp: 10, init: 10, n: 1 } }; render(true); return;
    case 'cr-hp': st.sheet.d.hp = Math.max(1, Math.min(999, st.sheet.d.hp + +arg)); render(true); return;
    case 'cr-init': st.sheet.d.init = Math.max(-9, Math.min(99, st.sheet.d.init + +arg)); render(true); return;
    case 'cr-n': st.sheet.d.n = Math.max(1, Math.min(8, st.sheet.d.n + +arg)); render(true); return;
    case 'cr-add': {
      const d = st.sheet.d, name = clean(d.name, 24) || 'Creature', u = {};
      for (let k = 1; k <= d.n; k++) u['live/order/n_' + newId()] = { kind: 'npc', name: d.n > 1 ? name + ' ' + k : name, hp: d.hp, max: d.hp, init: d.init };
      const c = camp(t.id);
      if (!c.live.turn) u['live/turn'] = Object.keys(u)[0].replace('live/order/', '');
      try { await campUpdate(t.id, u); st.sheet = null; render(true); } catch (err) { oops(err); }
      return;
    }
    case 'handout': st.sheet = { k: 'handout', title: '', text: '' }; render(true); return;
    case 'handout-go': {
      const s = st.sheet, title = clean(s.title, 40);
      if (!title) { say('Give the handout a title.'); return; }
      try { await campUpdate(t.id, { ['handouts/' + newId()]: { title, text: String(s.text || '').slice(0, 2000), at: Date.now() } }); st.sheet = null; toast('Shared with the party'); render(true); } catch (err) { oops(err); }
      return;
    }
    case 'hidden': st.sheet = { k: 'hidden' }; render(true); return;
    case 'hid-roll': {
      const c = camp(t.id); let r, text;
      if (arg === 'x') { r = rollDice(2, 6); text = '2d6: ' + r.join(' + '); } else { r = rollDice(1, +arg); text = 'd' + arg; }
      const total = r.reduce((a, x) => a + x, 0);
      st.sheet.last = { total, text };
      haptic(15);
      addRoll(t.id, { who: 'GM', label: 'hidden roll', total: 0, nat: 0, kind: '', hidden: true, s: c.live.session || 0 });
      render(true); return;
    }
    case 'notes': st.notes = ''; st.sheet = { k: 'notes', loading: true }; render(true); st.notes = await getNotes(t.id); if (st.sheet && st.sheet.k === 'notes') { st.sheet.loading = false; render(true); } return;
    // Recap
    case 'r-xp': t.d.xp = Math.max(0, Math.min(100000, t.d.xp + +arg * 50)); render(true); return;
    case 'r-gold': t.d.gold = Math.max(0, Math.min(100000, t.d.gold + +arg * 10)); render(true); return;
    case 'r-send': b.disabled = true; await sendRecap(arg, t.d); return;
    case 'r-skip': if (await ask('End the session without a recap?')) { try { await campUpdate(arg, { live: null, rolls: null }); afterSession(null); } catch (err) { oops(err); } } return;
  }
}

// Each new recap adds its XP to the player's character, once
onData(() => {
  const uid = myUid();
  if (!uid) return;
  Object.keys(D.camps).forEach(id => {
    const c = D.camps[id], ch = myChar(c);
    if (!ch || isGM(c) || !c.recaps) return;
    const key = 'sk_rpg_xp_' + uid + '_' + id;
    let done; try { done = JSON.parse(localStorage.getItem(key) || '[]'); } catch { done = []; }
    let gained = 0;
    Object.keys(c.recaps).forEach(rid => {
      const r = c.recaps[rid];
      if (done.includes(rid)) return;
      done.push(rid);
      if ((r.at || 0) > (ch.linkedAt || 0) && r.xp) gained += r.xp | 0;
      if ((r.at || 0) > (ch.linkedAt || 0) && r.goldEach) ch.gold = (ch.gold | 0) + (r.goldEach | 0);
    });
    try { localStorage.setItem(key, JSON.stringify(done.slice(-100))); } catch {}
    if (gained) { ch.xp = (ch.xp || 0) + gained; saveChar(ch, true); toast(ch.name + ' gained ' + gained + ' XP'); }
  });
});

// A new invite: a card at the top of the screen (when no game is busy) and a count on the Profile button
let inviteTimer = 0;
function pendingInvites() { return Object.keys(D.invites || {}).filter(id => !D.camps[id]); }
function showInviteNotices() {
  const uid = myUid(), ids = pendingInvites();
  const btn = document.querySelector('#screen-profile .pm-rpg-row');
  if (btn) {
    let badge = btn.querySelector('.pm-rpg-badge');
    if (ids.length && !badge) { badge = document.createElement('span'); badge.className = 'pm-rpg-badge'; btn.appendChild(badge); }
    if (badge) { if (ids.length) { badge.textContent = ids.length; badge.setAttribute('aria-label', ids.length === 1 ? '1 campaign invite' : ids.length + ' campaign invites'); } else badge.remove(); }
  }
  if (!uid || !ids.length || inviteTimer) return;
  const key = 'sk_rpg_inv_seen_' + uid;
  let seen; try { seen = JSON.parse(localStorage.getItem(key) || '[]'); } catch { seen = []; }
  const fresh = ids.filter(id => !seen.includes(id + ':' + (D.invites[id].at || 0)));
  if (!fresh.length) return;
  inviteTimer = setInterval(() => {
    if (myUid() !== uid) { clearInterval(inviteTimer); inviteTimer = 0; return; }
    if (st.open) { clearInterval(inviteTimer); inviteTimer = 0; return; } // they see it on the Roleplaying home
    if (!gameIsQuiet()) return;
    clearInterval(inviteTimer); inviteTimer = 0;
    const id = fresh[0], v = D.invites[id];
    if (!v) return;
    try { localStorage.setItem(key, JSON.stringify(seen.concat(fresh.map(x => x + ':' + (D.invites[x] ? D.invites[x].at || 0 : 0))).slice(-100))); } catch {}
    const el = document.createElement('button');
    el.type = 'button'; el.id = 'dc-card';
    el.innerHTML = '<span class="rp-card-art">' + icon(DIE, 30, 1.8) + '</span><span><strong>' + esc(v.gmName) + ' invited you</strong><span>' + esc(v.name) + (fresh.length > 1 ? ' · ' + (fresh.length - 1) + ' more' : '') + ' · tap to see</span></span>';
    const end = setTimeout(() => el.remove(), 10000);
    el.addEventListener('click', () => { clearTimeout(end); el.remove(); window.openRoleplaying(); });
    document.body.appendChild(el);
  }, 1500);
}
onData(showInviteNotices);
setInterval(showInviteNotices, 5000); // the Profile screen may be drawn after the data arrives

// A campaign QR opens SideKick with ?rpg=CODE: open Join once signed in
(function joinFromLink() {
  let code = '';
  try { code = new URLSearchParams(location.search).get('rpg') || ''; } catch {}
  if (!/^[A-Za-z0-9]{6}$/.test(code)) return;
  try { const u = new URL(location.href); u.searchParams.delete('rpg'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch {}
  let tries = 0;
  const wait = setInterval(() => {
    tries++;
    if (myUid()) { clearInterval(wait); window.openRoleplaying({ code: code.toUpperCase() }); }
    else if (tries > 40) clearInterval(wait);
  }, 500);
})();

setInterval(listen, 2500);
listen();
