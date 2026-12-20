// account-levels.js — Account Levels (v578), for Creators only (Profile → Account Levels).
// Sets who is SideKick (free) and who is Legendary until a payment service does it:
//   • "Accounts with no level of their own": tiers/default
//   • a friend, or anyone by friend code: tiers/users/<uid>
// The database rules only let a Creator write these (see tier.js).
import { get, ref } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { db, currentUser } from './main.js';
import { getFriendsData, friendName, friendAvatar, getFriendProfile } from './friends.js';
import { avatarHTML } from './avatars-profile.js';
import { setTierFor, setDefaultTier, defaultTier, tier } from './tier.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = p => '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const BACK = icon('<path d="M15 18l-6-6 6-6"/>');
const isImg = a => typeof a === 'string' && /(\.(png|jpe?g|svg|webp|gif)(\?|$))|^data:image|^https?:|^img\//i.test(a);
const NAMES = { legendary: 'Legendary', sidekick: 'SideKick' };

const st = { open: false, set: {}, found: null, code: '', msg: '', busy: false };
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
  box.addEventListener('input', e => { if (e.target.id === 'tl-code') { st.code = e.target.value; st.msg = ''; } });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'tl-code') { e.preventDefault(); find(); } });
  return box;
}
const seg = (uid, cur, withDefault) => '<div class="tl-seg" role="radiogroup" aria-label="Level">'
  + (withDefault ? [['', 'Default'], ['sidekick', 'SideKick'], ['legendary', 'Legendary']] : [['sidekick', 'SideKick'], ['legendary', 'Legendary']])
    .map(([v, l]) => '<button type="button" role="radio" aria-checked="' + ((cur || '') === v) + '" data-act="' + (uid ? 'set' : 'default') + '" data-uid="' + esc(uid || '') + '" data-v="' + v + '"' + (v === 'legendary' ? ' class="gold"' : '') + '>' + l + '</button>').join('') + '</div>';
function face(uid) {
  const av = friendAvatar(uid), p = getFriendProfile(uid) || {}, n = friendName(uid) || 'Friend';
  const inner = isImg(av) ? avatarHTML(av, 34) : av && av !== '👤' ? esc(av) : esc(n.slice(0, 1).toUpperCase());
  return '<span class="tl-face" style="--c:' + esc(p.color || '#5b5f66') + '">' + inner + '</span>';
}
function view() {
  const def = defaultTier() || 'legendary';
  const friends = Object.entries(getFriendsData()).filter(([, v]) => v && v.status === 'accepted').map(([u]) => u).sort((a, b) => friendName(a).localeCompare(friendName(b)));
  const others = Object.keys(st.set).filter(u => !friends.includes(u) && u !== (currentUser && currentUser.uid));
  let h = '<div class="fr-screen"><header class="fr-head"><button type="button" class="fr-icon" data-act="back" aria-label="Back">' + BACK + '</button><div class="fr-title"><h1>Account Levels</h1><span>Only Creators see this</span></div><span class="tl-gap"></span></header><div class="fr-scroll">';
  h += '<section class="tl-card"><strong>Accounts with no level of their own</strong><p>Every account you haven’t set below gets this. Keep it on Legendary until your testers are set, then switch it to SideKick so new accounts start free.</p>' + seg('', def, false) + '</section>';
  h += '<section class="tl-card"><strong>Find an account</strong><p>Type the friend code from their Friends screen.</p><div class="tl-find"><input id="tl-code" type="text" maxlength="9" autocomplete="off" autocapitalize="characters" enterkeyhint="search" placeholder="ABCD-1234" aria-label="Friend code" value="' + esc(st.code) + '"><button type="button" class="fr-primary" data-act="find"' + (st.busy ? ' disabled' : '') + '>Find</button></div>'
    + (st.msg ? '<p class="tl-msg" role="status">' + esc(st.msg) + '</p>' : '')
    + (st.found ? '<div class="tl-row"><span class="tl-face tl-face-plain">#</span><span class="tl-name"><strong>' + esc(st.found.code) + '</strong><span>' + (st.set[st.found.uid] ? NAMES[st.set[st.found.uid]] : 'Default (' + NAMES[def] + ')') + '</span></span></div>' + seg(st.found.uid, st.set[st.found.uid] || '', true) : '') + '</section>';
  h += '<div class="tl-label">Your friends</div>';
  h += friends.length ? friends.map(u => '<section class="tl-card tl-person"><div class="tl-row">' + face(u) + '<span class="tl-name"><strong>' + esc(friendName(u)) + '</strong><span>' + (st.set[u] ? NAMES[st.set[u]] : 'Default (' + NAMES[def] + ')') + '</span></span></div>' + seg(u, st.set[u] || '', true) + '</section>').join('')
    : '<p class="tl-soft">No friends yet. Use a friend code above.</p>';
  if (others.length) h += '<div class="tl-label">Others you’ve set</div>' + others.map(u => '<section class="tl-card tl-person"><div class="tl-row"><span class="tl-face tl-face-plain">#</span><span class="tl-name"><strong>Account ' + esc(u.slice(0, 6)) + '…</strong><span>' + NAMES[st.set[u]] + '</span></span></div>' + seg(u, st.set[u], true) + '</section>').join('');
  h += '<p class="tl-soft">Changes reach their phone within a few seconds. Nothing is deleted when someone moves to SideKick: their collection and presets are only hidden, and come back if they’re made Legendary again.</p>';
  return h + '</div></div>';
}
function render() {
  if (!st.open) return;
  const el = root(), sc = el.querySelector('.fr-scroll'), y = sc ? sc.scrollTop : 0, f = document.activeElement && document.activeElement.id;
  el.innerHTML = view();
  const sc2 = el.querySelector('.fr-scroll'); if (sc2) sc2.scrollTop = y;
  if (f === 'tl-code') { const i = el.querySelector('#tl-code'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
}
async function load() {
  try { const s = await get(ref(db, 'tiers/users')); st.set = s.val() || {}; } catch { st.msg = 'Couldn’t read the levels. Publish the new database rules first.'; }
  render();
}
async function find() {
  const raw = String(st.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length !== 8) { st.msg = 'A friend code has 8 letters and numbers.'; render(); return; }
  const code = raw.slice(0, 4) + '-' + raw.slice(4);
  st.busy = true; st.msg = ''; render();
  try {
    const s = await get(ref(db, 'friendCodeIndex/' + code));
    st.found = s.exists() ? { uid: s.val(), code } : null;
    st.msg = s.exists() ? '' : 'No account has that code.';
  } catch { st.msg = 'Couldn’t look that up. Check your connection.'; }
  st.busy = false; render();
}
async function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act, v = b.dataset.v, uid = b.dataset.uid;
  if (act === 'back') { close(); return; }
  if (act === 'find') { find(); return; }
  try {
    if (act === 'default') { await setDefaultTier(v); render(); return; }
    if (act === 'set' && uid) {
      await setTierFor(uid, v || null);
      if (v) st.set[uid] = v; else delete st.set[uid];
      render();
    }
  } catch (err) { st.msg = /permission/i.test(String(err && (err.code || err.message))) ? 'The database said no. Publish the new rules, and check you’re signed in as the Creator.' : 'That didn’t save. Try again.'; render(); }
}
function close() { st.open = false; if (box) { box.classList.remove('show'); box.innerHTML = ''; } }
window.openAccountLevels = function() {
  if (tier() !== 'creator') return;
  Object.assign(st, { open: true, found: null, code: '', msg: '' });
  root().classList.add('show');
  render();
  load();
};
window.addEventListener('sk-tier-changed', () => { if (st.open) render(); });
document.addEventListener('keydown', e => {
  if (!st.open || e.key !== 'Escape' || document.querySelector('#app-dialog-overlay.show')) return;
  e.preventDefault(); e.stopImmediatePropagation(); close();
}, true);
