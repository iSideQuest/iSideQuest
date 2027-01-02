// friends-screen.js — the full-screen Friends UI (list, requests, add, profile).
// Data, listeners and Firebase writes stay in friends.js; this file only draws
// and handles taps. Styles: css/friends.css. Covers come from the Library.
import {
  registerFriendsScreen, getFriendsData, getFriendProfile, loadFullProfile, dropFullProfile, fullProfileState, friendName, friendAvatar,
  sendFriendRequest, ensureFriendCode, _inviteStatus, MAX_FRIENDS,
} from './friends.js';
import { coverHTML, fitCoverNames } from './library.js';
import { publicListsOf, tierGroups } from './lists-store.js';
import { collectionState, loadCollection, ensureCollection } from './collection-store.js?v=353';
import { avatarHTML } from './avatars-profile.js';
import { haptic } from './haptics.js';
import { currentUser, isHost, roomCode } from './main.js';
import { page } from './pages.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = {
  back: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  plus: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  qr: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3M21 14v.01M17 21h4v-4M14 18v3"/></svg>',
  sort: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/></svg>',
  chevron: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  check: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  x: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  copy: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  share: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  camera: '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  search: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
};

const st = { open: false, mode: 'friends', view: 'list', profile: null, search: '', codeSheet: false, confirmRemove: null, row2: 'shelf', exp: null, sorts: {}, sortOpen: false, awardsOpen: false, pages: {}, add: { code: '', status: '', tone: '', busy: false, sent: null }, myCode: '', copied: false };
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
// How many games, for the lists: their shelf itself is only loaded when you open them (v589)
function gameCount(uid) {
  const p = getFriendProfile(uid);
  return p && p.collection ? theirGames(uid).length : Number(p && p.gameCount) || 0;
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
// v540: Invite friends (from the Player Lobby's Invite Friends button). Same rows
// as the Friends list; each row says where that friend's invite stands.
const INVITE_LINE = { sent: 'Invite sent · waiting for them', joined: 'Joining your room…', inLobby: 'In your room', left: 'Left your room', dismissed: 'Said not now', timedOut: 'No answer yet' };
function renderInvite() {
  const friends = entries('accepted').sort(byName);
  const inRoom = friends.filter(([uid]) => ['joined', 'inLobby'].includes(inviteState(uid))).length;
  const sent = friends.filter(([uid]) => inviteState(uid) === 'sent').length;
  const sub = roomCode ? 'Room ' + esc(roomCode) + (inRoom ? ' · ' + inRoom + ' in the room' : '') + (sent ? ' · ' + sent + ' invited' : '') : 'Play with people you know';
  let h = '<div class="fr-screen">';
  h += '<header class="fr-head"><button class="fr-icon" data-act="close" aria-label="Back to the lobby">' + ICON.back + '</button>'
    + '<div class="fr-title"><h1>Invite friends</h1><span>' + sub + '</span></div>'
    + '<button class="fr-icon fr-icon-accent" data-act="add" aria-label="Add a friend">' + ICON.plus + '</button></header>';
  h += '<div class="fr-scroll">';
  if (friends.length) {
    h += '<div class="fr-banner"><strong>They get a pop-up to join</strong><span>Tap Invite and your friend can join room ' + esc(roomCode || '') + ' from their phone.</span></div>';
    if (friends.length >= 8) h += '<label class="fr-search">' + ICON.search + '<input id="fr-search" type="search" autocomplete="off" placeholder="Search friends" value="' + esc(st.search) + '"></label>';
    h += '<section class="fr-section"><div class="fr-card" id="fr-friends">';
    friends.forEach(([uid, v]) => {
      const s2 = inviteState(uid);
      const p = getFriendProfile(uid);
      const games = gameCount(uid);
      const line = INVITE_LINE[s2] || ((p && p.title) ? esc(p.title) : games ? games + (games === 1 ? ' game' : ' games') + ' in their collection' : since(v.addedAt));
      const tone = s2 === 'joined' || s2 === 'inLobby' ? ' fr-line-ok' : (s2 === 'dismissed' || s2 === 'left' || s2 === 'timedOut') ? ' fr-line-warn' : '';
      h += '<div class="fr-row" data-name="' + esc(friendName(uid).toLowerCase()) + '">'
        + avatar(uid, 48) + '<div class="fr-row-text"><strong>' + esc(friendName(uid)) + '</strong><span class="' + tone.trim() + '">' + line + '</span></div>'
        + (isHost && roomCode ? inviteButton(uid) : '') + '</div>';
    });
    h += '<div class="fr-none" id="fr-no-match" hidden>No friends match that name.</div></div></section>';
  } else {
    h += '<div class="fr-empty"><div class="fr-empty-art" aria-hidden="true"><span>🎲</span><span>🤝</span><span>🃏</span></div>'
      + '<h2>No friends to invite yet</h2><p>Add the people you play with, then invite them straight into your rooms. Anyone can still join with the room code' + (roomCode ? ' <b>' + esc(roomCode) + '</b>' : '') + '.</p>'
      + '<button class="fr-primary" data-act="add">' + ICON.plus + 'Add a friend</button>'
      + '<button class="fr-secondary" data-act="code">' + ICON.qr + 'Show my friend code</button></div>';
  }
  h += '</div>';
  h += st.codeSheet ? renderCodeSheet() : '';
  return h + '</div>';
}

function renderList() {
  const friends = entries('accepted').sort(byName);
  const incoming = entries('pending:in').sort((a, b) => (b[1].addedAt || 0) - (a[1].addedAt || 0));
  const outgoing = entries('pending:out').sort(byName);
  let h = '<div class="fr-screen">';
  h += '<header class="fr-head"><button class="fr-icon" data-act="close" aria-label="Back">' + ICON.back + '</button>'
    + '<div class="fr-title"><h1>Friends</h1><span>' + (friends.length ? (MAX_FRIENDS === Infinity ? friends.length + (friends.length === 1 ? ' friend' : ' friends') : friends.length + ' of ' + MAX_FRIENDS) : 'Play with people you know') + '</span></div>'
    + '<button class="fr-icon" data-act="code" aria-label="My friend code">' + ICON.qr + '</button>'
    + '<button class="fr-icon fr-icon-accent" data-act="add" aria-label="Add a friend">' + ICON.plus + '</button></header>';
  // v573: Rivalries moved to its own Profile button (no Friends | Rivalries switch here)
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
      const games = gameCount(uid);
      const sub = (p && p.title) ? esc(p.title) : games ? games + (games === 1 ? ' game' : ' games') + ' in their collection' : since(v.addedAt);
      h += '<div class="fr-row fr-row-tap" data-act="profile" data-uid="' + uid + '" data-name="' + esc(friendName(uid).toLowerCase()) + '" role="button" tabindex="0">'
        + avatar(uid, 48) + '<div class="fr-row-text"><strong>' + esc(friendName(uid)) + '</strong><span>' + sub + '</span></div>'
        + (hosting() ? inviteButton(uid) : '<span class="fr-chev">' + ICON.chevron + '</span>') + '</div>';
    });
    h += '<div class="fr-none" id="fr-no-match" hidden>No friends match that name.</div></div></section>';
  } else if (!incoming.length) {
    h += '<div class="fr-empty"><div class="fr-empty-art" aria-hidden="true"><span>🎲</span><span>🤝</span><span>🃏</span></div>'
      + '<h2>Your table is waiting</h2><p>Add the people you play with. You can invite them straight into your rooms and see the games in their collections.</p>'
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

// ── Friend profile: one screen, rows you swipe; See all opens a bigger grid ──
const SORTS = [['az', 'A–Z', 'Alphabetical (A–Z)'], ['high', 'Top rated', 'Rating: high to low'], ['low', 'Low rated', 'Rating: low to high'], ['new', 'Newest', 'Recently added']];
function friendLists(uid) { return publicListsOf(getFriendProfile(uid)); }
// key: 'shared' | 'shelf' | a list id → { label, games, ranked }
function collectionFor(uid, key) {
  const all = theirGames(uid);
  if (key === 'shared') return { label: 'In common', games: sharedGames(uid), ranked: false };
  if (key === 'shelf') return { label: 'Collection', games: all, ranked: false };
  const L = friendLists(uid).find(l => l.id === key);
  if (!L) return null;
  return { label: L.name, games: (L.style === 'tier' ? tierGroups(L.games, L.tiers).flatMap(x => x[1]) : L.games).map(id => all.find(g => g.id === id)).filter(Boolean), ranked: L.ranked, list: L };
}
function sortOptionsFor(c) { const s = c && c.list && c.list.style; return s ? [s === 'ranked' ? ['rank', 'Ranked', 'Their ranking (#1 first)'] : s === 'tier' ? ['rank', 'Tiers', 'Their tiers (S first)'] : ['rank', 'Their order', 'Their order']].concat(SORTS) : SORTS; }
function sortKeyFor(key, c) { const want = st.sorts[key]; const opts = sortOptionsFor(c); return want && opts.some(o => o[0] === want) ? want : opts[0][0]; }
function sortedGames(key, c) {
  const k = sortKeyFor(key, c);
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
  const rate = g => Number(g.rating) || 0;
  const rank = c.list ? new Map(c.games.map((g, i) => [g.id, i])) : null;
  const cmp = {
    rank: (a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999), az: byName,
    high: (a, b) => (rate(b) - rate(a)) || byName(a, b), low: (a, b) => ((rate(a) || 99) - (rate(b) || 99)) || byName(a, b),
    new: (a, b) => ((Number(b.addedAt) || 0) - (Number(a.addedAt) || 0)) || byName(a, b),
  }[k] || byName;
  return c.games.slice().sort(cmp);
}
function tilesHTML(list, c, perPage, key) {
  const pages = [];
  for (let i = 0; i < list.length; i += perPage) pages.push(list.slice(i, i + perPage));
  st.pages[key] = Math.min(st.pages[key] || 0, Math.max(0, pages.length - 1));
  return pages.map((pg, i) => '<div class="fr-page" aria-label="Page ' + (i + 1) + ' of ' + pages.length + '">' + pg.map(g => {
    const rank = c.list && c.ranked ? c.list.games.indexOf(g.id) + 1 : 0;
    return '<div class="fr-cover" role="img" aria-label="' + esc((rank ? '#' + rank + ' ' : '') + g.name) + '">' + coverHTML(g, { rank, tier: c.list && c.list.style === 'tier' ? c.list.tiers[g.id] : '' }) + '</div>';
  }).join('') + '</div>').join('');
}
function dotsHTML(key, count) {
  if (count < 2) return '';
  let h = '';
  for (let i = 0; i < count; i++) h += '<span class="fr-dot' + (i === (st.pages[key] || 0) ? ' on' : '') + '"></span>';
  return h;
}

function removeSheet(uid, name) {
  if (!st.confirmRemove) return '';
  return '<div class="fr-sheet-back" data-act="remove-no"></div><div class="fr-sheet" role="alertdialog" aria-label="Remove friend">'
      + '<div class="fr-grab"></div>' + avatar(uid, 64) + '<h2>Remove ' + esc(name) + '?</h2><p>You will both disappear from each other’s friends list. You can add each other again later.</p>'
      + '<div class="fr-two"><button class="fr-secondary" data-act="remove-no">Keep</button><button class="fr-danger" data-act="remove-yes">Remove</button></div></div>';
}
function renderProfile() {
  const uid = st.profile;
  const v = getFriendsData()[uid];
  const p = getFriendProfile(uid) || {};
  const name = friendName(uid);
  const all = theirGames(uid);
  const shared = collectionFor(uid, 'shared');
  const lists = friendLists(uid);
  if (st.row2 !== 'shelf' && !lists.some(l => l.id === st.row2)) st.row2 = 'shelf';
  const row2 = collectionFor(uid, st.row2);
  const awards = p.showAwards !== 'no' && Array.isArray(p.awards) ? p.awards.slice().reverse() : null;
  const accepted = v && v.status === 'accepted';
  let h = '<div class="fr-screen fr-locked fr-slide">';
  h += '<header class="fr-head fr-head-tight"><button class="fr-icon" data-act="profile-back" aria-label="Back">' + ICON.back + '</button><div class="fr-title"></div>'
    + (hosting() && accepted ? inviteButton(uid) : '') + '</header>';
  h += '<div class="fr-hero fr-hero-tight">' + avatar(uid, 80) + '<h1>' + esc(name) + '</h1>'
    + (p.title ? '<span class="fr-badge">' + esc(p.title) + '</span>' : '')
    + '<span class="fr-since">' + (accepted ? since(v.addedAt) : 'Friend request pending') + '</span></div>';
  // Their games, lists and awards are on the way
  const state = fullProfileState(uid);
  if (state !== 'ready') {
    h += '<div class="fr-row-empty" role="status">' + (state === 'failed'
      ? 'Could not load ' + esc(name) + '’s games.</div><button class="fr-secondary" data-act="profile-retry">Try again</button>'
      : 'Loading ' + esc(name) + '’s games…</div>');
    if (accepted) h += '<button class="fr-link fr-remove" data-act="remove" data-uid="' + uid + '">Remove friend</button>';
    return h + '</div>' + removeSheet(uid, name);
  }
  h += '<div class="fr-stats fr-stats-tight"><div><strong>' + all.length + '</strong><span>' + (all.length === 1 ? 'game' : 'games') + '</span></div>'
    + '<div><strong>' + shared.games.length + '</strong><span>in common</span></div>'
    + (awards ? '<button data-act="awards"' + (awards.length ? '' : ' disabled') + '><strong>' + awards.length + '</strong><span>' + (awards.length === 1 ? 'award' : 'awards') + '</span></button>' : '') + '</div>';

  const section = (key, c, headHTML) => {
    const list = sortedGames(key, c);
    return '<section class="fr-rows">' + headHTML
      + (list.length ? '<div class="fr-pager fr-pager-row" data-pager="' + esc(key) + '">' + tilesHTML(list, c, 3, key) + '</div><div class="fr-dots" data-dots="' + esc(key) + '">' + dotsHTML(key, Math.ceil(list.length / 3)) + '</div>'
        : '<div class="fr-row-empty">' + (key === 'shelf' ? esc(name) + ' hasn’t added any games yet.' : 'Nothing here yet.') + '</div>')
      + '</section>';
  };
  if (shared.games.length) {
    h += section('shared', shared, '<div class="fr-rows-head"><h2>You both own <span>· ' + shared.games.length + '</span></h2><button class="fr-link fr-see" data-act="see" data-v="shared">See all' + ICON.chevron + '</button></div>');
  }
  const chips = '<div class="fr-chips" role="tablist" aria-label="' + esc(name) + '’s games">'
    + [['shelf', 'Collection', all.length]].concat(lists.map(l => [l.id, l.name, collectionFor(uid, l.id).games.length]))
      .map(([k, label, n]) => '<button class="fr-chip' + (st.row2 === k ? ' on' : '') + '" role="tab" aria-selected="' + (st.row2 === k) + '" data-act="row2" data-v="' + esc(k) + '">' + esc(label) + '<span>' + n + '</span></button>').join('')
    + '</div>';
  h += section(st.row2, row2, '<div class="fr-rows-head">' + chips + '<button class="fr-link fr-see" data-act="see" data-v="' + esc(st.row2) + '">See all' + ICON.chevron + '</button></div>');
  if (accepted) h += '<button class="fr-link fr-remove" data-act="remove" data-uid="' + uid + '">Remove friend</button>';
  h += '</div>';
  h += removeSheet(uid, name);
  if (st.awardsOpen && awards) {
    h += '<div class="fr-sheet-back" data-act="awards-close"></div><div class="fr-sheet fr-sheet-left" role="dialog" aria-label="Awards"><div class="fr-grab"></div><h2>' + esc(name) + '’s awards</h2>'
      + '<div class="fr-card fr-sheet-list">' + awards.map(a => '<div class="fr-row"><span class="fr-trophy">' + esc(a.trophy || '🏆') + '</span><div class="fr-row-text"><strong>' + esc(a.category || 'Award') + '</strong>' + (a.stat ? '<span>' + esc(a.stat) + '</span>' : '') + '</div>'
        + (a.date ? '<span class="fr-date">' + esc(new Date(a.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })) + '</span>' : '') + '</div>').join('') + '</div>'
      + '<button class="fr-secondary" data-act="awards-close">Close</button></div>';
  }
  return h;
}

function renderExpanded() {
  const uid = st.profile, key = st.exp;
  const c = collectionFor(uid, key) || collectionFor(uid, 'shelf');
  const lists = friendLists(uid);
  const list = sortedGames(key, c);
  const name = friendName(uid);
  const title = key === 'shared' ? 'You both own' : key === 'shelf' ? name + '’s collection' : c.label;
  const perPage = st.expPerPage || 12;
  let h = '<div class="fr-screen fr-locked fr-slide">';
  h += '<header class="fr-head"><button class="fr-icon" data-act="exp-back" aria-label="Back to ' + esc(name) + '’s profile">' + ICON.back + '</button>'
    + avatar(uid, 38) + '<div class="fr-title"><h1>' + esc(title) + '</h1><span>' + list.length + (list.length === 1 ? ' game' : ' games') + (c.ranked ? ' · ranked by ' + esc(name) : c.list && c.list.style === 'tier' ? ' · S-Tier by ' + esc(name) : '') + '</span></div></header>';
  const tabs = (sharedGames(uid).length ? [['shared', 'In common', sharedGames(uid).length]] : []).concat([['shelf', 'Collection', theirGames(uid).length]])
    .concat(lists.map(l => [l.id, l.name, collectionFor(uid, l.id).games.length]));
  h += '<div class="fr-exp-bar"><div class="fr-chips" role="tablist" aria-label="Which games">' + tabs.map(([k, label, n]) => '<button class="fr-chip fr-chip-big' + (key === k ? ' on' : '') + '" role="tab" aria-selected="' + (key === k) + '" data-act="see" data-v="' + esc(k) + '">' + esc(label) + '<span>' + n + '</span></button>').join('') + '<span class="fr-chips-end"></span></div>'
    + '<button class="fr-sortbtn" data-act="sort" aria-label="Sort: ' + esc((sortOptionsFor(c).find(o => o[0] === sortKeyFor(key, c)) || SORTS[0])[2]) + '">' + ICON.sort + esc((sortOptionsFor(c).find(o => o[0] === sortKeyFor(key, c)) || SORTS[0])[1]) + '</button></div>';
  h += list.length ? '<div class="fr-pager fr-pager-grid" data-pager="exp:' + esc(key) + '">' + tilesHTML(list, c, perPage, 'exp:' + key) + '</div><div class="fr-dots fr-dots-big" data-dots="exp:' + esc(key) + '">' + dotsHTML('exp:' + key, Math.ceil(list.length / perPage)) + '</div>'
    : '<div class="fr-empty"><p>No games here yet.</p></div>';
  h += '</div>';
  if (st.sortOpen) {
    const cur = sortKeyFor(key, c);
    h += '<div class="fr-sheet-back" data-act="sort-close"></div><div class="fr-sheet fr-sheet-left" role="dialog" aria-label="Sort by"><div class="fr-grab"></div><h2>Sort by</h2>'
      + sortOptionsFor(c).map(([k, , label]) => '<button class="fr-radio' + (cur === k ? ' on' : '') + '" role="radio" aria-checked="' + (cur === k) + '" data-act="sort-pick" data-v="' + k + '"><span>' + label + '</span><span class="fr-radio-dot"></span></button>').join('') + '</div>';
  }
  return h;
}

// Size covers to the space the screen gives: rows of 3 on the profile, a 3 × 4 grid in See all.
function sizePagers() {
  const el = root();
  if (!el) return;
  el.querySelectorAll('.fr-pager').forEach(pg => {
    const W = pg.clientWidth, H = pg.clientHeight;
    if (!W || !H) return;
    const tileW = (W - 40 - 20) / 3;
    if (pg.classList.contains('fr-pager-row')) {
      pg.style.setProperty('--tile-w', tileW.toFixed(1) + 'px');
      pg.style.setProperty('--tile-h', Math.min(H - 2, tileW * 1.62).toFixed(1) + 'px');
    } else {
      const rows = Math.max(1, Math.min(4, Math.floor((H - 8 + 10) / (104 + 10))));
      if (rows * 3 !== (st.expPerPage || 12)) { st.expPerPage = rows * 3; render(); return; }
      pg.style.setProperty('--tile-w', tileW.toFixed(1) + 'px');
      pg.style.setProperty('--tile-h', ((H - 8 - 10 * (rows - 1)) / rows).toFixed(1) + 'px');
    }
    const key = pg.getAttribute('data-pager');
    pg.scrollLeft = (st.pages[key] || 0) * pg.clientWidth;
  });
  fitCoverNames(el);
}
let pagerRaf = 0;
function onPagerScroll(e) {
  const pg = e.target;
  if (!pg || !pg.classList || !pg.classList.contains('fr-pager')) return;
  cancelAnimationFrame(pagerRaf);
  pagerRaf = requestAnimationFrame(() => {
    const key = pg.getAttribute('data-pager');
    const i = Math.round(pg.scrollLeft / Math.max(1, pg.clientWidth));
    if (i === (st.pages[key] || 0)) return;
    st.pages[key] = i;
    const dots = root().querySelector('[data-dots="' + CSS.escape(key) + '"]');
    if (dots) [...dots.children].forEach((d, j) => d.classList.toggle('on', j === i));
  });
}

function render() {
  const el = root();
  if (!el || !st.open) return;
  // Friend or request vanished (removed elsewhere): leave their profile
  if (st.view === 'profile' && !getFriendsData()[st.profile]) { st.view = 'list'; st.profile = null; st.confirmRemove = null; }
  if (st.view === 'profile') loadFullProfile(st.profile);
  const sc = el.querySelector('.fr-scroll');
  const keep = sc ? sc.scrollTop : 0;
  const focusId = document.activeElement && el.contains(document.activeElement) ? document.activeElement.id : '';
  const viewKey = st.view === 'profile' && st.exp ? 'exp' : st.view;
  const sameView = el.getAttribute('data-view') === viewKey;
  el.innerHTML = st.view === 'add' ? renderAdd() : st.view === 'profile' ? (st.exp ? renderExpanded() : renderProfile()) : st.view === 'invite' ? renderInvite() : renderList();
  el.setAttribute('data-view', viewKey);
  page(el, viewKey + ':' + (st.profile || ''), { add: 1, profile: 1, exp: 2 }[viewKey] || 0);
  if (!sameView) el.querySelectorAll('.fr-slide').forEach(n => n.classList.add('fr-in'));
  else el.querySelectorAll('.fr-slide').forEach(n => n.classList.remove('fr-slide'));
  const sc2 = el.querySelector('.fr-scroll');
  if (sc2 && sameView) sc2.scrollTop = keep;
  if (focusId) { const f = document.getElementById(focusId); if (f) { f.focus(); if (f.setSelectionRange && f.value) f.setSelectionRange(f.value.length, f.value.length); } }
  if (st.view === 'list' || st.view === 'invite') filterRows();
  if (st.codeSheet) drawQR();
  if (st.view === 'profile') sizePagers();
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
  st.mode = opts && opts.invite ? 'invite' : 'friends';
  st.view = opts && opts.profile ? 'profile' : st.mode === 'invite' ? 'invite' : 'list';
  st.exp = null; st.row2 = 'shelf'; st.pages = {}; st.sortOpen = false; st.awardsOpen = false;
  st.profile = opts && opts.profile ? opts.profile : null;
  st.add = { code: '', status: '', tone: '', busy: false, sent: null };
  el.removeAttribute('data-view');
  el.classList.add('show'); el.setAttribute('aria-hidden', 'false');
  document.body.classList.add('fr-open');
  render();
  ensureFriendCode().then(code => { st.myCode = code || ''; render(); });
  // Your games (for "you have this too"): reload if they belong to another account
  Promise.resolve(ensureCollection()).then(() => render()).catch(() => {});
}
export function closeFriendsScreen() {
  const el = root();
  st.open = false; st.mode = 'friends';
  if (!el) return;
  el.classList.remove('show'); el.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('fr-open');
  setTimeout(() => { if (!st.open) el.innerHTML = ''; }, 260);
}
window.openFriendsScreen = openFriendsScreen;
window.closeFriendsScreen = closeFriendsScreen;
export const friendsScreenMode = () => (st.open ? st.mode : '');

// ── Events ──
async function onClick(e) {
  const t = e.target.closest('[data-act]');
  if (!t || !root().contains(t)) return;
  const act = t.getAttribute('data-act'), uid = t.getAttribute('data-uid');
  switch (act) {
    case 'close': window.closeFriendsOverlay(); return;
    case 'add': st.view = 'add'; st.add = { code: '', status: '', tone: '', busy: false, sent: null }; st.codeSheet = false; render(); setTimeout(() => { const i = document.getElementById('fr-code-input'); if (i) i.focus(); }, 80); return;
    case 'profile-retry': dropFullProfile(st.profile); render(); return;
    case 'add-back': st.view = st.mode === 'invite' ? 'invite' : 'list'; st.codeSheet = false; render(); return;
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
    case 'profile': st.view = 'profile'; st.profile = uid; st.exp = null; st.row2 = 'shelf'; st.pages = {}; render(); return;
    case 'profile-back': st.view = 'list'; st.profile = null; st.confirmRemove = null; st.exp = null; st.awardsOpen = false; render(); return;
    case 'row2': st.row2 = t.getAttribute('data-v'); st.pages[st.row2] = 0; render(); return;
    case 'see': st.exp = t.getAttribute('data-v'); st.pages['exp:' + st.exp] = 0; st.sortOpen = false; render(); return;
    case 'exp-back': st.exp = null; st.sortOpen = false; render(); return;
    case 'sort': st.sortOpen = true; render(); return;
    case 'sort-close': st.sortOpen = false; render(); return;
    case 'sort-pick': st.sorts[st.exp] = t.getAttribute('data-v'); if (st.exp === st.row2) st.pages[st.row2] = 0; st.pages['exp:' + st.exp] = 0; st.sortOpen = false; haptic(8); render(); return;
    case 'awards': st.awardsOpen = true; render(); return;
    case 'awards-close': st.awardsOpen = false; render(); return;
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
    else if (st.sortOpen) st.sortOpen = false;
    else if (st.awardsOpen) st.awardsOpen = false;
    else if (st.exp) st.exp = null;
    else if (st.view !== 'list' && st.view !== 'invite') { st.view = st.mode === 'invite' ? 'invite' : 'list'; st.profile = null; }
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
  el.addEventListener('scroll', onPagerScroll, true);
  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (st.open && st.view === 'profile') sizePagers(); }, 120); });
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
