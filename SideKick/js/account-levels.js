// account-levels.js — Account Levels (v578, new layout v582), for Creators only
// (Profile → Account Levels). Sets who is SideKick (free) and who is Legendary until a
// payment service does it:
//   • one person: tiers/users/<uid>. Search by name or friend code, your friends, or
//     every account (opens under your friends).
//   • everyone else: tiers/default, the level of every account without its own.
//   • Limits (v642): how much each level can have, tiers/limits. Written only with Save; the
//     list of limits and what they start at is LIMITS in tier.js.
// All accounts come from friendCodeIndex (each account gets a code when it signs in), then
// name, avatar and color from users/<uid>. The database rules let only a Creator read those
// lists and write the levels. Without the v582 rules the page still has friends and codes.
import { get, ref } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { db, currentUser } from './main.js';
import { getFriendsData, friendName, friendAvatar, getFriendProfile } from './friends.js';
import { avatarHTML } from './avatars-profile.js';
import { LIMITS, LEVELS, setTierFor, setDefaultTier, defaultTier, limitFor, limitsState, saveLimits, tier, watchLimits } from './tier.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = p => '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const BACK = icon('<path d="M15 18l-6-6 6-6"/>');
const isImg = a => typeof a === 'string' && /(\.(png|jpe?g|svg|webp|gif)(\?|$))|^data:image|^https?:|^img\//i.test(a);
const CHEV = icon('<path d="M6 9l6 6 6-6"/>');
const NAMES = { legendary: 'Legendary', sidekick: 'SideKick' };

const PAGE = 25;       // rows added by "Show more"
const MAX_LOAD = 500;  // names are read one account at a time: past this, the list needs a real index
const st = { open: false, set: {}, all: null, state: 'loading', code: '', msg: '', found: null, expanded: false, shown: PAGE };
let box = null;
function root() {
  if (box) return box;
  box = document.createElement('div');
  box.id = 'tier-screen';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Account Levels');
  document.body.appendChild(box);
  box.addEventListener('click', onClick);
  box.addEventListener('input', e => { if (e.target.id === 'tl-code') onSearch(e.target.value); else if (e.target.dataset.lim) typed(e.target); });
  box.addEventListener('focusin', e => { if (e.target.dataset.lim) e.target.select(); });
  box.addEventListener('focusout', e => { if (e.target.dataset.lim) { drawLimits(); } });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'tl-code') { e.preventDefault(); e.target.blur(); } });
  return box;
}
const seg = (uid, cur, withDefault) => '<div class="tl-seg" role="radiogroup" aria-label="Level">'
  + (withDefault ? [['', 'Default'], ['sidekick', 'SideKick'], ['legendary', 'Legendary']] : [['sidekick', 'SideKick'], ['legendary', 'Legendary']])
    .map(([v, l]) => '<button type="button" role="radio" aria-checked="' + ((cur || '') === v) + '" data-act="' + (uid ? 'set' : 'default') + '" data-uid="' + esc(uid || '') + '" data-v="' + v + '"' + (v === 'legendary' ? ' class="gold"' : '') + '>' + l + '</button>').join('') + '</div>';
const norm = v => String(v || '').toLowerCase().trim();
const plain = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const me = () => currentUser && currentUser.uid;
const friendIds = () => Object.entries(getFriendsData()).filter(([, v]) => v && v.status === 'accepted').map(([u]) => u);
// One account as this page shows it, from the full list or from the friends already loaded
function person(uid) {
  const a = (st.all && st.all[uid]) || (st.found && st.found.uid === uid ? st.found : null) || {};
  if (friendIds().includes(uid)) {
    const p = getFriendProfile(uid) || {};
    return { uid, code: a.code || p.friendCode || '', name: p.preferredName || a.name || friendName(uid), avatar: friendAvatar(uid) || a.avatar, color: p.color || a.color, friend: true };
  }
  return { uid, code: a.code || '', name: a.name || '', avatar: a.avatar, color: a.color, friend: false };
}
const byName = (a, b) => (!a.name - !b.name) || a.name.localeCompare(b.name) || a.code.localeCompare(b.code);
function row(p) {
  const def = NAMES[defaultTier() || 'legendary'], own = st.set[p.uid], mine = p.uid === me();
  const name = p.name || 'No name yet', av = p.avatar;
  const inner = isImg(av) ? avatarHTML(esc(av), 40) : av && av !== '👤' ? esc(av) : esc(name.slice(0, 1).toUpperCase());
  const level = mine ? 'You · Creator, always has everything' : own ? NAMES[own] : 'Default (' + def + ')';
  const color = /^#[0-9a-f]{3,8}$/i.test(p.color || '') ? p.color : '#5b5f66';
  return '<section class="tl-card tl-person"><div class="tl-row"><span class="tl-face" style="--c:' + color + '">' + inner + '</span><span class="tl-name"><strong>' + esc(name) + '</strong><span>' + level + '</span></span>'
    + (p.code ? '<span class="tl-code">' + esc(p.code) + '</span>' : '') + '</div>' + (mine ? '' : seg(p.uid, own || '', true)) + '</section>';
}
// The people part. Redrawn on its own while you type, so the search field is left alone
function people() {
  const friends = friendIds().map(person).sort(byName);
  const known = [...new Set([...friendIds(), ...Object.keys(st.all || {}), ...Object.keys(st.set)])];
  const q = norm(st.code), qc = plain(st.code);
  if (q) {
    const hits = known.map(person).filter(p => norm(p.name).includes(q) || (qc.length >= 2 && plain(p.code).includes(qc))).sort(byName);
    if (st.found && !hits.some(p => p.uid === st.found.uid)) hits.unshift(person(st.found.uid));
    return '<div class="tl-label" role="status">' + (hits.length ? hits.length + (hits.length === 1 ? ' match' : ' matches') : 'No match') + '</div>'
      + (st.msg ? '<p class="tl-soft">' + esc(st.msg) + '</p>' : hits.length ? '' : '<p class="tl-soft">' + (st.all ? 'Nobody has that name or code.' : 'Type the whole friend code to find someone who isn’t your friend.') + '</p>')
      + hits.slice(0, 50).map(row).join('') + (hits.length > 50 ? '<p class="tl-soft">Type more to see fewer.</p>' : '');
  }
  let h = '<div class="tl-label">Your friends</div>' + (friends.length ? friends.map(row).join('') : '<p class="tl-soft">No friends yet.</p>');
  const rest = known.filter(u => !friends.some(f => f.uid === u)).map(person).sort(byName);
  const total = st.all ? new Set([...Object.keys(st.all), ...friends.map(f => f.uid)]).size : 0;
  if (st.state === 'loading') h += '<p class="tl-soft" role="status">Loading all accounts…</p>';
  else {
    if (st.state === 'norules') h += '<div class="tl-card tl-note"><strong>All accounts isn’t switched on yet</strong><p>Publish the new database rules in Firebase, then open this page again. Friends and friend codes work until then.</p></div>';
    if (st.state === 'error') h += '<div class="tl-card tl-note"><strong>Couldn’t load all accounts</strong><p>Check your connection, then open this page again.</p></div>';
    if (rest.length) {
      h += '<button type="button" class="tl-more tl-toggle" data-act="toggle" aria-expanded="' + st.expanded + '"><span>' + (st.all ? 'All other accounts' : 'Others you’ve set') + '</span><b>' + rest.length + '</b>' + CHEV + '</button>';
      if (st.expanded) h += rest.slice(0, st.shown).map(row).join('') + (rest.length > st.shown ? '<button type="button" class="tl-more" data-act="more">Show ' + Math.min(PAGE, rest.length - st.shown) + ' more</button>' : '');
    }
    if (st.all) h += '<p class="tl-soft">' + total + (total === 1 ? ' account' : ' accounts') + ' in all' + (st.tooMany ? '. Only the first ' + MAX_LOAD + ' names are loaded; use a friend code for the rest' : '') + '.</p>';
  }
  return h;
}
// ── Limits ──
// draft: what the page shows and Save writes. Nobody gets half a number: typing 50 never makes it 5 for everyone
let draft = null, saving = false;
const KINDS = Object.keys(LIMITS);
const current = () => Object.fromEntries(LEVELS.map(l => [l, Object.fromEntries(KINDS.map(k => [k, limitFor(k, l)]))]));
const start = () => Object.fromEntries(LEVELS.map(l => [l, Object.fromEntries(KINDS.map(k => [k, LIMITS[k][l]]))]));
const changes = () => (draft ? LEVELS.reduce((n, l) => n + KINDS.filter(k => draft[l][k] !== limitFor(k, l)).length, 0) : 0);
const say = v => (v === Infinity ? 'no limit' : String(v));
function limitCell(k, l) {
  const L = LIMITS[k], v = draft[l][k], now = limitFor(k, l), name = L.name + ', ' + NAMES[l], at = ' data-k="' + k + '" data-l="' + l + '"';
  return '<div class="tl-lim' + (v !== now ? ' changed' : '') + (l === 'legendary' ? ' gold' : '') + '"' + at + ' role="group" aria-label="' + name + '"><span class="tl-lv">' + NAMES[l] + '<small>' + (v !== now ? 'was ' + say(now) : '') + '</small></span>'
    + '<div class="tl-num"><button type="button" data-act="step" data-v="-1"' + at + ' aria-label="One fewer"' + (v === Infinity || v <= L.min ? ' disabled' : '') + '>−</button>'
    + '<input id="tl-n-' + k + '-' + l + '" data-lim="1"' + at + ' type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" enterkeyhint="done" aria-label="' + name + '" value="' + (v === Infinity ? '' : v) + '" placeholder="' + (v === Infinity ? '∞' : '') + '">'
    + '<button type="button" data-act="step" data-v="1"' + at + ' aria-label="One more"' + (v === Infinity || v >= L.max ? ' disabled' : '') + '>+</button></div>'
    + (L.none ? '<button type="button" class="tl-none" data-act="none"' + at + ' aria-pressed="' + (v === Infinity) + '">No limit</button>' : '') + '</div>';
}
function limits() {
  if (!draft) draft = current();
  return (limitsState() === 'off' ? '<div class="tl-card tl-note"><strong>Not switched on yet</strong><p>Publish the new database rules in Firebase, then open this page again. Until then everyone has the numbers below and changes can’t be saved.</p></div>' : '')
    + '<p class="tl-soft tl-left">Lowering a limit deletes nothing. People keep what they have and just can’t add more. 0 switches it off.</p>'
    + KINDS.map(k => '<section class="tl-card tl-limit"><strong>' + LIMITS[k].name + '</strong><div class="tl-two">' + LEVELS.map(l => limitCell(k, l)).join('') + '</div>'
      + '<p class="tl-warn" data-warn="' + k + '"' + (draft.sidekick[k] > draft.legendary[k] ? '' : ' hidden') + '>SideKick gets more than Legendary here.</p></section>').join('')
    + '<button type="button" class="tl-more" data-act="orig">Back to the original numbers</button>';
}
const bar = () => { const n = changes(); return n ? '<div class="tl-bar"><span role="status">' + n + (n === 1 ? ' change' : ' changes') + '</span><button type="button" data-act="undo"' + (saving ? ' disabled' : '') + '>Undo</button><button type="button" class="fr-primary" data-act="save"' + (saving ? ' disabled' : '') + '>' + (saving ? 'Saving…' : 'Save for everyone') + '</button></div>' : ''; };
// Puts the numbers and the Save bar right without drawing the cards again: a tap on + right after typing
// would otherwise land on a button that is just being replaced
function drawLimits() {
  if (!st.open || st.tab !== 'limits') return;
  const p = box.querySelector('#tl-limits'), b = box.querySelector('#tl-bar');
  if (!p || !b) return;
  if (!draft || p.dataset.state !== limitsState()) { p.innerHTML = limits(); p.dataset.state = limitsState(); }
  p.querySelectorAll('.tl-lim').forEach(c => {
    const { k, l } = c.dataset, L = LIMITS[k], v = draft[l][k], now = limitFor(k, l), input = c.querySelector('input'), [less, more] = c.querySelectorAll('[data-act="step"]'), none = c.querySelector('[data-act="none"]');
    c.classList.toggle('changed', v !== now);
    c.querySelector('small').textContent = v !== now ? 'was ' + say(now) : '';
    if (document.activeElement !== input) input.value = v === Infinity ? '' : v;
    input.placeholder = v === Infinity ? '∞' : '';
    less.disabled = v === Infinity || v <= L.min; more.disabled = v === Infinity || v >= L.max;
    if (none) none.setAttribute('aria-pressed', String(v === Infinity));
  });
  p.querySelectorAll('[data-warn]').forEach(w => { w.hidden = !(draft.sidekick[w.dataset.warn] > draft.legendary[w.dataset.warn]); });
  const h = bar(); if (b._h !== h) { b._h = h; b.innerHTML = h; }
}
function typed(el) {
  const clean = el.value.replace(/\D/g, '').slice(0, 3), { k, l } = el.dataset;
  if (clean !== el.value) el.value = clean;
  if (clean === '') return; // an empty field keeps the number it had
  draft[l][k] = Math.max(LIMITS[k].min, Math.min(LIMITS[k].max, Number(clean)));
  drawLimits();
}
async function limitTap(b) {
  const { act, k, l, v } = b.dataset;
  if (act === 'step') draft[l][k] = Math.max(LIMITS[k].min, Math.min(LIMITS[k].max, draft[l][k] + Number(v)));
  if (act === 'none') draft[l][k] = draft[l][k] !== Infinity ? Infinity : limitFor(k, l) !== Infinity ? limitFor(k, l) : LIMITS[k][l] !== Infinity ? LIMITS[k][l] : Math.min(LIMITS[k].max, draft.sidekick[k] === Infinity ? 100 : Math.max(20, draft.sidekick[k] * 2));
  if (act === 'undo') draft = current();
  if (act === 'orig') draft = start();
  if (act === 'save') {
    saving = true; drawLimits();
    try { await saveLimits(draft); draft = null; if (window.showToast) window.showToast('Limits saved'); }
    catch (err) { if (window.showAlert) window.showAlert(denied(err) ? 'The database said no. Publish the new rules, and check you’re signed in as the Creator.' : 'Check your connection and try again.', { title: 'That Didn’t Save' }); }
    saving = false;
  }
  drawLimits();
}
// Somebody else saved, or the numbers have just been read: an untouched page follows
let base = null;
['sk-limits-changed', 'sk-limits-read'].forEach(n => window.addEventListener(n, () => {
  if (draft && !saving && base && LEVELS.every(l => KINDS.every(k => draft[l][k] === base[l][k]))) draft = null;
  base = current();
  drawLimits();
}));

function view() {
  const def = defaultTier() || 'legendary', onLimits = st.tab === 'limits';
  const tabs = '<div class="tl-seg tl-tabs" role="group" aria-label="Show">' + [['people', 'People'], ['limits', 'Limits']].map(([v, n]) => '<button type="button" data-act="tab" data-v="' + v + '" aria-pressed="' + (st.tab === v) + '">' + n + '</button>').join('') + '</div>';
  if (onLimits) return '<div class="fr-screen"><header class="fr-head"><button type="button" class="fr-icon" data-act="back" aria-label="Back">' + BACK + '</button><div class="fr-title"><h1>Account Levels</h1><span>Only Creators see this</span></div><span class="tl-gap"></span></header><div class="fr-scroll">' + tabs + '<div id="tl-limits" data-state="' + limitsState() + '">' + limits() + '</div></div><div id="tl-bar">' + bar() + '</div></div>';
  return '<div class="fr-screen"><header class="fr-head"><button type="button" class="fr-icon" data-act="back" aria-label="Back">' + BACK + '</button><div class="fr-title"><h1>Account Levels</h1><span>Only Creators see this</span></div><span class="tl-gap"></span></header><div class="fr-scroll">' + tabs
    + '<div class="tl-find"><input id="tl-code" type="search" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" placeholder="Name or friend code" aria-label="Search by name or friend code" value="' + esc(st.code) + '"></div>'
    + '<div id="tl-people">' + people() + '</div>'
    + '<div class="tl-label">Everyone else</div><section class="tl-card"><strong>Starting level</strong><p>New accounts, and everyone set to Default, get this level. Setting a person above always wins over it.</p>' + seg('', def, false) + '</section>'
    + '<p class="tl-soft">Changes save when you tap and reach their phone within a few seconds. Nothing is deleted when someone moves to SideKick: their games, rivalries, campaigns and presets all stay, they just can’t add more past their limits. Their Top 10 and lists are hidden, and come back if they’re made Legendary again.</p></div></div>';
}
function render() {
  if (!st.open) return;
  const el = root(), sc = el.querySelector('.fr-scroll'), y = sc ? sc.scrollTop : 0;
  if (sc && document.activeElement && document.activeElement.id === 'tl-code') { drawPeople(); return; }
  el.innerHTML = view();
  const sc2 = el.querySelector('.fr-scroll'); if (sc2) sc2.scrollTop = y;
}
function drawPeople() { const p = box && box.querySelector('#tl-people'); if (p) p.innerHTML = people(); }
// Typing filters what is loaded. A whole friend code is also looked up, for accounts that aren't
let asked = 0;
function onSearch(v) {
  st.code = v; st.msg = ''; st.found = null;
  drawPeople();
  const raw = plain(v), n = ++asked;
  if (raw.length !== 8 || Object.values(st.all || {}).some(a => plain(a.code) === raw)) return;
  setTimeout(() => { if (n === asked) lookUp(raw.slice(0, 4) + '-' + raw.slice(4), n); }, 250);
}
async function lookUp(code, n) {
  let found = null, msg = '';
  try {
    const s = await get(ref(db, 'friendCodeIndex/' + code));
    if (s.exists()) found = Object.assign({ uid: s.val(), code }, await profileOf(s.val()));
  } catch { msg = 'Couldn’t look that up. Check your connection.'; }
  if (n !== asked) return;
  st.found = found; st.msg = msg;
  drawPeople();
}
async function profileOf(uid) {
  const one = k => get(ref(db, 'users/' + uid + '/' + k)).then(s => s.val(), () => null);
  const [name, avatar, color] = await Promise.all(['preferredName', 'avatar', 'color'].map(one));
  return { name: typeof name === 'string' ? name : '', avatar, color };
}
async function loadAll() {
  let index;
  try { index = (await get(ref(db, 'friendCodeIndex'))).val() || {}; }
  catch (err) { st.state = denied(err) ? 'norules' : 'error'; render(); return; }
  const list = {};
  Object.entries(index).forEach(([code, uid]) => { if (typeof uid === 'string' && !list[uid]) list[uid] = { uid, code, name: '' }; });
  const ids = Object.keys(list);
  st.tooMany = ids.length > MAX_LOAD;
  for (let i = 0; i < Math.min(ids.length, MAX_LOAD) && st.open; i += 25) {
    await Promise.all(ids.slice(i, i + 25).map(async u => Object.assign(list[u], await profileOf(u))));
  }
  st.all = list; st.state = 'ok';
  render();
}
const denied = err => /permission/i.test(String(err && (err.code || err.message)));
async function load() {
  try { const s = await get(ref(db, 'tiers/users')); st.set = s.val() || {}; }
  catch (err) { if (window.showAlert) window.showAlert(denied(err) ? 'Publish the new database rules in Firebase first.' : 'Check your connection and open this page again.', { title: 'Couldn’t Read the Levels' }); }
  render();
}
async function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act, v = b.dataset.v, uid = b.dataset.uid;
  if (act === 'back') { leave(); return; }
  if (act === 'tab') { st.tab = v; render(); return; }
  if (['step', 'none', 'undo', 'orig', 'save'].includes(act)) { if (!saving) await limitTap(b); return; }
  if (act === 'toggle') { st.expanded = !st.expanded; st.shown = PAGE; drawPeople(); return; }
  if (act === 'more') { st.shown += PAGE; drawPeople(); return; }
  try {
    if (act === 'default') { await setDefaultTier(v); render(); return; }
    if (act === 'set' && uid) {
      await setTierFor(uid, v || null);
      if (v) st.set[uid] = v; else delete st.set[uid];
      render();
    }
  } catch (err) {
    if (window.showAlert) window.showAlert(denied(err) ? 'The database said no. Publish the new rules, and check you’re signed in as the Creator.' : 'Check your connection and try again.', { title: 'That Didn’t Save' });
    render();
  }
}
// Changes that were not saved: ask first
async function leave() {
  if (changes() && window.showConfirm && !(await window.showConfirm('Your changes to the limits are not saved yet.', { title: 'Leave Without Saving?', ok: 'Leave', cancel: 'Stay', danger: true }))) return;
  close();
}
function close() { st.open = false; if (box) { box.classList.remove('show'); box.innerHTML = ''; } }
window.openAccountLevels = function() {
  if (tier() !== 'creator') return;
  Object.assign(st, { open: true, found: null, code: '', msg: '', expanded: false, shown: PAGE, tab: 'people', state: st.all ? 'ok' : 'loading' });
  draft = null; base = current(); watchLimits();
  root().classList.add('show');
  render();
  load();
  loadAll();
};
window.addEventListener('sk-tier-changed', () => { if (st.open) render(); });
document.addEventListener('keydown', e => {
  if (!st.open || e.key !== 'Escape' || document.querySelector('#app-dialog-overlay.show')) return;
  e.preventDefault(); e.stopImmediatePropagation(); leave();
}, true);
