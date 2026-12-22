// account-levels.js — Account Levels (v578, new layout v582), for Creators only
// (Profile → Account Levels). Sets who is SideKick (free) and who is Legendary until a
// payment service does it:
//   • one person: tiers/users/<uid>. Search by name or friend code, your friends, or
//     every account (opens under your friends).
//   • everyone else: tiers/default, the level of every account without its own.
// All accounts come from friendCodeIndex (each account gets a code when it signs in), then
// name, avatar and color from users/<uid>. The database rules let only a Creator read those
// lists and write the levels. Without the v582 rules the page still has friends and codes.
import { get, ref } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { db, currentUser } from './main.js';
import { getFriendsData, friendName, friendAvatar, getFriendProfile } from './friends.js';
import { avatarHTML } from './avatars-profile.js';
import { setTierFor, setDefaultTier, defaultTier, tier } from './tier.js';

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
  box.addEventListener('input', e => { if (e.target.id === 'tl-code') onSearch(e.target.value); });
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
function view() {
  const def = defaultTier() || 'legendary';
  return '<div class="fr-screen"><header class="fr-head"><button type="button" class="fr-icon" data-act="back" aria-label="Back">' + BACK + '</button><div class="fr-title"><h1>Account Levels</h1><span>Only Creators see this</span></div><span class="tl-gap"></span></header><div class="fr-scroll">'
    + '<div class="tl-find"><input id="tl-code" type="search" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" placeholder="Name or friend code" aria-label="Search by name or friend code" value="' + esc(st.code) + '"></div>'
    + '<div id="tl-people">' + people() + '</div>'
    + '<div class="tl-label">Everyone else</div><section class="tl-card"><strong>Starting level</strong><p>New accounts, and everyone set to Default, get this level. Setting a person above always wins over it.</p>' + seg('', def, false) + '</section>'
    + '<p class="tl-soft">Changes save when you tap and reach their phone within a few seconds. Nothing is deleted when someone moves to SideKick: their games, rivalries, campaigns and presets all stay, they just can’t add more past the free limits (10 games, 1 of each of the others). Their Top 10 and lists are hidden, and come back if they’re made Legendary again.</p></div></div>';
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
  if (act === 'back') { close(); return; }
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
function close() { st.open = false; if (box) { box.classList.remove('show'); box.innerHTML = ''; } }
window.openAccountLevels = function() {
  if (tier() !== 'creator') return;
  Object.assign(st, { open: true, found: null, code: '', msg: '', expanded: false, shown: PAGE, state: st.all ? 'ok' : 'loading' });
  root().classList.add('show');
  render();
  load();
  loadAll();
};
window.addEventListener('sk-tier-changed', () => { if (st.open) render(); });
document.addEventListener('keydown', e => {
  if (!st.open || e.key !== 'Escape' || document.querySelector('#app-dialog-overlay.show')) return;
  e.preventDefault(); e.stopImmediatePropagation(); close();
}, true);
