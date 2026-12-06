// friends-screen.js — the full-screen Friends UI (list, requests, add, profile).
// Data, listeners and Firebase writes stay in friends.js; this file only draws
// and handles taps. Styles: css/friends.css. Covers come from the Library.
import {
  registerFriendsScreen, getFriendsData, getFriendProfile, friendName, friendAvatar,
  sendFriendRequest, ensureFriendCode, _inviteStatus, MAX_FRIENDS,
} from './friends.js';
import { coverHTML } from './library.js';
import { collectionState, loadCollection } from './collection-store.js?v=353';
import { avatarHTML } from './avatars-profile.js';
import { haptic } from './haptics.js';
import { currentUser, isHost, roomCode } from './main.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = {
  back: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  plus: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  qr: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3M21 14v.01M17 21h4v-4M14 18v3"/></svg>',
  chevron: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  check: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  x: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  copy: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  share: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  camera: '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  search: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
};

const st = { open: false, view: 'list', profile: null, search: '', codeSheet: false, confirmRemove: null, add: { code: '', status: '', tone: '', busy: false, sent: null }, myCode: '', copied: false };
const root = () => document.getElementById('friends-screen');

// ── Helpers ──
function entries(status) {
  const me = currentUser && currentUser.uid;
  return Object.entries(getFriendsData()).filter(([, v]) => v && v.status === status.split(':')[0]
    && (status === 'pending:in' ? v.sentBy !== me : status === 'pending:out' ? v.sentBy === me : true));
}
function byName(a, b) { return friendName(a[0]).localeCompare(friendName(b[0]), undefined, { sensitivity: 'base' }); }
function ago(ts) {
  if (!ts) return '';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + 'h ago';
  const d = Math.round(h / 24);
  return d < 30 ? d + 'd ago' : new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function since(ts) { return ts ? 'Friends since ' + new Date(ts).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : 'Friend'; }
function avatar(uid, size) {
  const color = localStorage.getItem('sk_color_' + uid) || 'var(--accent, #7c5cbf)';
  return '<span class="fr-avatar" style="--ring:' + esc(color) + ';--sz:' + size + 'px">' + avatarHTML(friendAvatar(uid), size - 8) + '</span>';
}
function theirGames(uid) {
  const p = getFriendProfile(uid);
  const obj = p && p.collection && typeof p.collection === 'object' ? p.collection : {};
  return Object.keys(obj).map(k => Object.assign({ id: k }, obj[k], { photo: null, coverMode: 'designed' }))
    .filter(g => g && g.name).sort((a, b) => String(a.name).localeCompare(String(b.name)));
}
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function sharedGames(uid) {
  const mine = new Set((collectionState.games || []).map(g => norm(g.name)));
  return theirGames(uid).filter(g => mine.has(norm(g.name)));
}
function hosting() { return !!(roomCode && isHost && window._lobbyPhase); }
function inviteState(uid) { return _inviteStatus.get(uid) || ''; }
const INVITE_LABEL = { sent: 'Invited', joined: 'Joining', inLobby: 'In room', left: 'Left', dismissed: 'Declined', timedOut: 'No answer' };
function inviteButton(uid, big) {
  const s = inviteState(uid);
  if (s === 'sent' || s === 'joined' || s === 'inLobby') return '<span class="fr-invited' + (big ? ' fr-invited-big' : '') + '">' + ICON.check + INVITE_LABEL[s] + '</span>';
  return '<button class="fr-pill fr-pill-accent' + (big ? ' fr-pill-big' : '') + '" data-act="invite" data-uid="' + uid + '">' + (s ? 'Invite again' : 'Invite') + '</button>';
}

// ── Views ──
function renderList() {
  const friends = entries('accepted').sort(byName);
  const incoming = entries('pending:in').sort((a, b) => (b[1].addedAt || 0) - (a[1].addedAt || 0));
  const outgoing = entries('pending:out').sort(byName);
  let h = '<div class="fr-screen">';
  h += '<header class="fr-head"><button class="fr-icon" data-act="close" aria-label="Back">' + ICON.back + '</button>'
    + '<div class="fr-title"><h1>Friends</h1><span>' + (friends.length ? friends.length + ' of ' + MAX_FRIENDS : 'Play with people you know') + '</span></div>'
    + '<button class="fr-icon" data-act="code" aria-label="My friend code">' + ICON.qr + '</button>'
    + '<button class="fr-icon fr-icon-accent" data-act="add" aria-label="Add a friend">' + ICON.plus + '</button></header>';
  h += '<div class="fr-scroll">';
  if (hosting() && friends.length) h += '<div class="fr-banner"><strong>You are hosting room ' + esc(roomCode) + '</strong><span>Tap Invite to send a friend an invite.</span></div>';

  if (incoming.length) {
    h += '<section class="fr-section"><h2>Requests <b>' + incoming.length + '</b></h2><div class="fr-card">';
    incoming.forEach(([uid, v]) => {
      h += '<div class="fr-row">' + avatar(uid, 48) + '<div class="fr-row-text"><strong>' + esc(friendName(uid)) + '</strong><span>' + ago(v.addedAt) + '</span></div>'
        + '<button class="fr-round fr-round-no" data-act="decline" data-uid="' + uid + '" aria-label="Decline ' + esc(friendName(uid)) + '">' + ICON.x + '</button>'
        + '<button class="fr-pill fr-pill-accent" data-act="accept" data-uid="' + uid + '">' + ICON.check + 'Accept</button></div>';
    });
    h += '</div></section>';
  }

  if (friends.length >= 8) {
    h += '<label class="fr-search">' + ICON.search + '<input id="fr-search" type="search" autocomplete="off" placeholder="Search friends" value="' + esc(st.search) + '"></label>';
  }
  if (friends.length) {
    h += '<section class="fr-section">' + (incoming.length || friends.length >= 8 ? '<h2>Your friends</h2>' : '') + '<div class="fr-card" id="fr-friends">';
    friends.forEach(([uid, v]) => {
      const p = getFriendProfile(uid);
      const games = theirGames(uid).length;
      const sub = (p && p.title) ? esc(p.title) : games ? games + (games === 1 ? ' game' : ' games') + ' on their shelf' : since(v.addedAt);
      h += '<div class="fr-row fr-row-tap" data-act="profile" data-uid="' + uid + '" data-name="' + esc(friendName(uid).toLowerCase()) + '" role="button" tabindex="0">'
        + avatar(uid, 48) + '<div class="fr-row-text"><strong>' + esc(friendName(uid)) + '</strong><span>' + sub + '</span></div>'
        + (hosting() ? inviteButton(uid) : '<span class="fr-chev">' + ICON.chevron + '</span>') + '</div>';
    });
    h += '<div class="fr-none" id="fr-no-match" hidden>No friends match that name.</div></div></section>';
  } else if (!incoming.length) {
    h += '<div class="fr-empty"><div class="fr-empty-art" aria-hidden="true"><span>🎲</span><span>🤝</span><span>🃏</span></div>'
      + '<h2>Your table is waiting</h2><p>Add the people you play with. You can invite them straight into your rooms and see the games on their shelves.</p>'
      + '<button class="fr-primary" data-act="add">' + ICON.plus + 'Add a friend</button>'
      + '<button class="fr-secondary" data-act="code">' + ICON.qr + 'Show my code</button></div>';
  }

  if (outgoing.length) {
    h += '<section class="fr-section"><h2>Waiting for them</h2><div class="fr-card">';
    outgoing.forEach(([uid, v]) => {
      h += '<div class="fr-row fr-row-dim">' + avatar(uid, 40) + '<div class="fr-row-text"><strong>' + esc(friendName(uid)) + '</strong><span>Request sent ' + ago(v.addedAt) + '</span></div>'
        + '<button class="fr-link" data-act="cancel" data-uid="' + uid + '">Cancel</button></div>';
    });
    h += '</div></section>';
  }

  if (friends.length || incoming.length) {
    h += '<button class="fr-code-card" data-act="code"><span class="fr-code-qr">' + ICON.qr + '</span><span class="fr-row-text"><span>Your friend code</span><strong class="fr-code">' + esc(st.myCode || '····-····') + '</strong></span><span class="fr-chev">' + ICON.chevron + '</span></button>';
  }
  h += '</div>';
  h += st.codeSheet ? renderCodeSheet() : '';
  return h + '</div>';
}

function renderCodeSheet() {
  const canShare = !!navigator.share;
  return '<div class="fr-sheet-back" data-act="code-close"></div><div class="fr-sheet" role="dialog" aria-label="Your friend code">'
    + '<div class="fr-grab"></div><h2>Your friend code</h2><p>Friends can scan this or type the code to add you.</p>'
    + '<div class="fr-qr" id="fr-qr"></div><div class="fr-code fr-code-big">' + esc(st.myCode || '····-····') + '</div>'
    + '<div class="fr-two"><button class="fr-secondary" data-act="copy">' + (st.copied ? ICON.check + 'Copied' : ICON.copy + 'Copy code') + '</button>'
    + (canShare ? '<button class="fr-primary" data-act="share">' + ICON.share + 'Share</button>' : '') + '</div></div>';
}

function renderAdd() {
  const a = st.add;
  let h = '<div class="fr-screen fr-slide">';
  h += '<header class="fr-head"><button class="fr-icon" data-act="add-back" aria-label="Back">' + ICON.back + '</button><div class="fr-title"><h1>Add a friend</h1></div></header>';
  h += '<div class="fr-scroll">';
  if (a.sent) {
    const uid = a.sent.uid;
    h += '<div class="fr-done">' + avatar(uid, 96) + '<h2>' + (a.sent.accepted ? 'You and ' + esc(friendName(uid)) + ' are friends' : 'Request sent to ' + esc(friendName(uid))) + '</h2>'
      + '<p>' + (a.sent.accepted ? 'They had already asked to be your friend.' : 'They will see it the next time they open SideKick.') + '</p>'
      + '<div class="fr-two"><button class="fr-secondary" data-act="add-again">Add another</button><button class="fr-primary" data-act="add-back">Done</button></div></div>';
    return h + '</div></div>';
  }
  const full = a.code.replace(/[^A-Z0-9]/g, '').length === 8;
  h += '<section class="fr-card fr-pad"><label class="fr-label" for="fr-code-input">Type their friend code</label>'
    + '<input id="fr-code-input" class="fr-code-input" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="9" placeholder="XXXX-XXXX" value="' + esc(a.code) + '">'
    + '<div class="fr-status fr-' + (a.tone || 'none') + '" id="fr-add-status" role="status">' + esc(a.status) + '</div>'
    + '<button class="fr-primary" data-act="send" id="fr-send"' + (full && !a.busy ? '' : ' disabled') + '>' + (a.busy ? 'Sending…' : 'Send friend request') + '</button></section>';
  h += '<div class="fr-or"><span>or</span></div>';
  h += '<button class="fr-option" data-act="scan">' + ICON.camera + '<span class="fr-row-text"><strong>Scan their code</strong><span>Point your camera at the QR on their phone</span></span><span class="fr-chev">' + ICON.chevron + '</span></button>';
  h += '<button class="fr-option" data-act="code">' + ICON.qr + '<span class="fr-row-text"><strong>Let them scan yours</strong><span>Your code: ' + esc(st.myCode || '····-····') + '</span></span><span class="fr-chev">' + ICON.chevron + '</span></button>';
  h += '</div>' + (st.codeSheet ? renderCodeSheet() : '');
  return h + '</div>';
}

function renderProfile() {
  const uid = st.profile;
  const v = getFriendsData()[uid];
  const p = getFriendProfile(uid) || {};
  const games = theirGames(uid);
  const shared = sharedGames(uid);
  const awards = p.showAwards !== 'no' && Array.isArray(p.awards) ? p.awards.slice().reverse() : [];
  let h = '<div class="fr-screen fr-slide">';
  h += '<header class="fr-head"><button class="fr-icon" data-act="profile-back" aria-label="Back">' + ICON.back + '</button><div class="fr-title"></div></header>';
  h += '<div class="fr-scroll">';
  h += '<div class="fr-hero">' + avatar(uid, 104) + '<h1>' + esc(friendName(uid)) + '</h1>'
    + (p.title ? '<span class="fr-badge">' + esc(p.title) + '</span>' : '')
    + '<span class="fr-since">' + (v && v.status === 'accepted' ? since(v.addedAt) : 'Friend request pending') + '</span></div>';
  h += '<div class="fr-stats"><div><strong>' + games.length + '</strong><span>' + (games.length === 1 ? 'game' : 'games') + '</span></div>'
    + '<div><strong>' + shared.length + '</strong><span>in common</span></div>'
    + (p.showAwards !== 'no' ? '<div><strong>' + awards.length + '</strong><span>' + (awards.length === 1 ? 'award' : 'awards') + '</span></div>' : '') + '</div>';
  if (hosting() && v && v.status === 'accepted') h += '<div class="fr-hero-action">' + inviteButton(uid, true) + '</div>';

  if (shared.length) {
    h += '<section class="fr-section"><h2>You both own</h2><div class="fr-strip">'
      + shared.map(g => '<div class="fr-cover">' + coverHTML(g) + '</div>').join('') + '</div></section>';
  }
  h += '<section class="fr-section"><h2>' + esc(friendName(uid)) + '’s shelf</h2>';
  h += games.length ? '<div class="fr-shelf">' + games.map(g => '<div class="fr-cover">' + coverHTML(g) + '</div>').join('') + '</div>'
    : '<div class="fr-card fr-none">No games on their shelf yet.</div>';
  h += '</section>';
  if (awards.length) {
    h += '<section class="fr-section"><h2>Awards</h2><div class="fr-card">' + awards.map(a => '<div class="fr-row"><span class="fr-trophy">' + esc(a.trophy || '🏆') + '</span><div class="fr-row-text"><strong>' + esc(a.category || 'Award') + '</strong>' + (a.stat ? '<span>' + esc(a.stat) + '</span>' : '') + '</div>'
      + (a.date ? '<span class="fr-date">' + esc(new Date(a.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })) + '</span>' : '') + '</div>').join('') + '</div></section>';
  }
  if (v && v.status === 'accepted') h += '<button class="fr-link fr-remove" data-act="remove" data-uid="' + uid + '">Remove friend</button>';
  h += '</div>';
  if (st.confirmRemove) {
    h += '<div class="fr-sheet-back" data-act="remove-no"></div><div class="fr-sheet" role="alertdialog" aria-label="Remove friend">'
      + '<div class="fr-grab"></div>' + avatar(uid, 64) + '<h2>Remove ' + esc(friendName(uid)) + '?</h2><p>You will both disappear from each other’s friends list. You can add each other again later.</p>'
      + '<div class="fr-two"><button class="fr-secondary" data-act="remove-no">Keep</button><button class="fr-danger" data-act="remove-yes">Remove</button></div></div>';
  }
  return h + '</div>';
}

function render() {
  const el = root();
  if (!el || !st.open) return;
  // Friend or request vanished (removed elsewhere): leave their profile
  if (st.view === 'profile' && !getFriendsData()[st.profile]) { st.view = 'list'; st.profile = null; st.confirmRemove = null; }
  const sc = el.querySelector('.fr-scroll');
  const keep = sc ? sc.scrollTop : 0, sameView = el.getAttribute('data-view') === st.view;
  const focusId = document.activeElement && el.contains(document.activeElement) ? document.activeElement.id : '';
  el.innerHTML = st.view === 'add' ? renderAdd() : st.view === 'profile' ? renderProfile() : renderList();
  el.setAttribute('data-view', st.view);
  if (!sameView) el.querySelectorAll('.fr-slide').forEach(n => n.classList.add('fr-in'));
  else el.querySelectorAll('.fr-slide').forEach(n => n.classList.remove('fr-slide'));
  const sc2 = el.querySelector('.fr-scroll');
  if (sc2 && sameView) sc2.scrollTop = keep;
  if (focusId) { const f = document.getElementById(focusId); if (f) { f.focus(); if (f.setSelectionRange && f.value) f.setSelectionRange(f.value.length, f.value.length); } }
  if (st.view === 'list') filterRows();
  if (st.codeSheet) drawQR();
}

function drawQR() {
  const box = document.getElementById('fr-qr');
  if (!box || !st.myCode || typeof QRCode === 'undefined') return;
  box.innerHTML = '';
  try { new QRCode(box, { text: st.myCode, width: 196, height: 196, colorDark: '#000000', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M }); } catch {}
}
function filterRows() {
  const q = st.search.trim().toLowerCase();
  const rows = root().querySelectorAll('#fr-friends .fr-row');
  let shown = 0;
  rows.forEach(r => { const on = !q || r.getAttribute('data-name').includes(q); r.hidden = !on; if (on) shown++; });
  const none = document.getElementById('fr-no-match');
  if (none) none.hidden = shown > 0 || !rows.length;
}
function setAddStatus(msg, tone) {
  st.add.status = msg; st.add.tone = tone;
  const el = document.getElementById('fr-add-status');
  if (el) { el.textContent = msg; el.className = 'fr-status fr-' + (tone || 'none'); }
}
function formatCode(v) {
  const c = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return c.length > 4 ? c.slice(0, 4) + '-' + c.slice(4) : c;
}
async function send() {
  if (st.add.busy) return;
  st.add.busy = true; setAddStatus('', ''); render();
  const r = await sendFriendRequest(st.add.code);
  st.add.busy = false;
  if (r.ok) { haptic(20); st.add.sent = r; st.add.code = ''; }
  else { haptic(30); st.add.status = r.message; st.add.tone = r.tone; }
  render();
}

// ── Open / close ──
export function openFriendsScreen(opts) {
  const el = root();
  if (!el) return;
  st.open = true; st.search = ''; st.codeSheet = false; st.confirmRemove = null; st.copied = false;
  st.view = opts && opts.profile ? 'profile' : 'list';
  st.profile = opts && opts.profile ? opts.profile : null;
  st.add = { code: '', status: '', tone: '', busy: false, sent: null };
  el.removeAttribute('data-view');
  el.classList.add('show'); el.setAttribute('aria-hidden', 'false');
  document.body.classList.add('fr-open');
  render();
  ensureFriendCode().then(code => { st.myCode = code || ''; render(); });
  if (!collectionState.games || !collectionState.games.length) Promise.resolve(loadCollection && loadCollection()).then(() => render()).catch(() => {});
}
export function closeFriendsScreen() {
  const el = root();
  st.open = false;
  if (!el) return;
  el.classList.remove('show'); el.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('fr-open');
  setTimeout(() => { if (!st.open) el.innerHTML = ''; }, 260);
}
window.openFriendsScreen = openFriendsScreen;
window.closeFriendsScreen = closeFriendsScreen;

// ── Events ──
async function onClick(e) {
  const t = e.target.closest('[data-act]');
  if (!t || !root().contains(t)) return;
  const act = t.getAttribute('data-act'), uid = t.getAttribute('data-uid');
  switch (act) {
    case 'close': window.closeFriendsOverlay(); return;
    case 'add': st.view = 'add'; st.add = { code: '', status: '', tone: '', busy: false, sent: null }; st.codeSheet = false; render(); setTimeout(() => { const i = document.getElementById('fr-code-input'); if (i) i.focus(); }, 80); return;
    case 'add-back': st.view = 'list'; st.codeSheet = false; render(); return;
    case 'add-again': st.add = { code: '', status: '', tone: '', busy: false, sent: null }; render(); return;
    case 'send': await send(); return;
    case 'scan': window.openFriendQRScanner(); return;
    case 'code': st.codeSheet = true; st.copied = false; render(); return;
    case 'code-close': st.codeSheet = false; render(); return;
    case 'copy':
      try { await navigator.clipboard.writeText(st.myCode); st.copied = true; haptic(15); } catch { if (window.showAlert) window.showAlert('Your code is ' + st.myCode); }
      render(); return;
    case 'share':
      try { await navigator.share({ title: 'Add me on SideKick', text: 'Add me as a friend on SideKick! My friend code is ' + st.myCode }); } catch {}
      return;
    case 'accept': t.disabled = true; haptic(20); await window.acceptFriend(uid); render(); return;
    case 'decline': case 'cancel': t.disabled = true; await window.declineFriend(uid); render(); return;
    case 'profile': st.view = 'profile'; st.profile = uid; render(); return;
    case 'profile-back': st.view = 'list'; st.profile = null; st.confirmRemove = null; render(); return;
    case 'invite': t.disabled = true; await window.inviteFriendToRoom(uid); render(); return;
    case 'remove': st.confirmRemove = uid; render(); return;
    case 'remove-no': st.confirmRemove = null; render(); return;
    case 'remove-yes': {
      const who = st.profile; st.confirmRemove = null; st.view = 'list'; st.profile = null;
      await window.removeFriend(who); render(); return;
    }
  }
}
function onInput(e) {
  if (e.target.id === 'fr-search') { st.search = e.target.value; filterRows(); return; }
  if (e.target.id === 'fr-code-input') {
    const v = formatCode(e.target.value);
    if (v !== e.target.value) e.target.value = v;
    st.add.code = v;
    if (st.add.status) setAddStatus('', '');
    const btn = document.getElementById('fr-send');
    if (btn) btn.disabled = v.replace(/-/g, '').length !== 8 || st.add.busy;
  }
}
function onKey(e) {
  if (!st.open) return;
  if (e.key === 'Escape') {
    if (st.codeSheet) st.codeSheet = false;
    else if (st.confirmRemove) st.confirmRemove = null;
    else if (st.view !== 'list') { st.view = 'list'; st.profile = null; }
    else { window.closeFriendsOverlay(); return; }
    render(); return;
  }
  if (e.key === 'Enter') {
    if (e.target.id === 'fr-code-input' && !document.getElementById('fr-send').disabled) { e.preventDefault(); send(); return; }
    const row = e.target.closest && e.target.closest('.fr-row-tap');
    if (row) { e.preventDefault(); row.click(); }
  }
}

function init() {
  const el = root();
  if (!el) return;
  el.addEventListener('click', onClick);
  el.addEventListener('input', onInput);
  document.addEventListener('keydown', onKey);
  registerFriendsScreen({
    render,
    isOpen: () => st.open,
    scanned(code) {
      if (!st.open) return;
      st.view = 'add'; st.codeSheet = false;
      st.add = { code: formatCode(code), status: '', tone: '', busy: false, sent: null };
      render();
      if (st.add.code.replace(/-/g, '').length === 8) send();
      else setAddStatus('That QR code is not a SideKick friend code.', 'error');
    },
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
