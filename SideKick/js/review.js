// review.js — Review (creator only): keep shared barcodes and player-made games clean.
// Opened from Profile → Settings (a Review row only creators see). A count badge
// shows on the Settings row and on the home screen's account button when
// something is waiting. Shows:
//   • Barcodes players disagree on, or that were reported → Lock to a game / Reset votes
//   • New player-made games → Approve / Edit / Reject (rude names hidden until tapped)
//   • Reports about a game's details → Dismiss / Remove game
//   • "Remove everything from this player" also stops them sharing (blockedUsers)
// Data rules: database.rules.json. Trust maths: barcode-trust.js.
import { getStoreServices } from './collection-store.js?v=353';
import { ref, get, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { isCreatorUser, isCreatorByEmail } from './creators.js';
import { tallyVotes, isFlaggedName, REPORT_REASONS, ADDS_TO_SHOW } from './barcode-trust.js';

const PATHS = ['barcodeVotes', 'gameUpcs', 'barcodeLocks', 'reports', 'reportNotes', 'communityGames', 'communityApproved', 'communityAdds'];
const REASON = Object.fromEntries(REPORT_REASONS);
const rv = { open: false, tab: 'all', items: [], data: null, names: new Map(), shown: new Set(), edit: null, busy: false, error: '' };
let creatorOk = false, lastCount = 0;

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svc = () => getStoreServices() || {};
const db = () => (svc().getDb ? svc().getDb() : null);
const user = () => (svc().getCurrentUser ? svc().getCurrentUser() : null);

async function checkCreator() {
  const u = user();
  if (!u) { creatorOk = false; return false; }
  creatorOk = isCreatorUser(u) || await isCreatorByEmail(u);
  return creatorOk;
}

// ── Data ──
async function loadNames() {
  if (rv.names.size) return;
  try {
    const res = await fetch('data/games.json');
    const data = await res.json();
    Object.entries(data.games || {}).forEach(([id, g]) => rv.names.set(id, g.name));
  } catch {}
}
function nameOf(id) {
  id = String(id || '');
  if (id.startsWith('c:')) { const c = (rv.data.communityGames || {})[id.slice(2)]; return c ? c.name : 'Removed game'; }
  return rv.names.get(id) || id;
}
function reportList(key) {
  const reps = (rv.data.reports || {})[key] || {}, notes = (rv.data.reportNotes || {})[key] || {};
  return Object.entries(reps).map(([uid, reason]) => ({ uid, reason, note: notes[uid] || '' }));
}
function buildItems(d) {
  const items = [];
  const votes = d.barcodeVotes || {}, legacy = d.gameUpcs || {}, locks = d.barcodeLocks || {};
  const codes = new Set([].concat(Object.keys(votes), Object.keys(legacy), Object.keys(d.reports || {}).filter(k => k.startsWith('u~')).map(k => k.slice(2))));
  codes.forEach(code => {
    if (locks[code]) return;
    const tally = tallyVotes(votes[code], legacy[code]);
    const reports = reportList('u~' + code);
    if (tally.length >= 2 || reports.length) items.push({ type: 'barcode', key: 'b:' + code, code, tally, reports });
  });
  Object.keys(d.reports || {}).filter(k => k.startsWith('g~')).forEach(key => {
    const reports = reportList(key);
    if (reports.length) items.push({ type: 'greport', key: 'r:' + key, rkey: key, id: key.slice(2), reports });
  });
  Object.entries(d.communityGames || {}).forEach(([slug, c]) => {
    if (!c || (d.communityApproved || {})[slug]) return;
    items.push({ type: 'new', key: 'n:' + slug, slug, c, adds: Object.keys((d.communityAdds || {})[slug] || {}).length, flagged: isFlaggedName(c.name) });
  });
  const order = { barcode: 0, greport: 1, new: 2 };
  return items.sort((a, b) => order[a.type] - order[b.type] || (b.flagged ? 1 : 0) - (a.flagged ? 1 : 0));
}
async function loadAll() {
  const vals = await Promise.all(PATHS.map(p => get(ref(db(), p)).then(s => (s.exists() ? s.val() : {}) || {}).catch(() => ({}))));
  rv.data = Object.fromEntries(PATHS.map((p, i) => [p, vals[i]]));
  await loadNames();
  rv.items = buildItems(rv.data);
  setBadges(rv.items.length);
}

// ── Badges: Settings row and the home account button ──
function setBadges(n) {
  lastCount = n;
  const targets = [document.getElementById('account-btn'), document.querySelector('#screen-profile [onclick*="openAccountSettingsOverlay"]'), document.getElementById('rv-settings-row')];
  targets.forEach(el => {
    if (!el) return;
    let b = el.querySelector(':scope > .rv-badge');
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('span'); b.className = 'rv-badge'; el.appendChild(b); }
    b.textContent = n > 99 ? '99+' : String(n);
    b.setAttribute('aria-label', n + (n === 1 ? ' item' : ' items') + ' to review');
  });
}
async function refreshCount() {
  if (!db() || !(await checkCreator())) { setBadges(0); return; }
  try { await loadAll(); } catch {}
}

// ── Settings: a Review row for creators ──
function addSettingsRow() {
  const modal = document.querySelector('#account-settings-overlay .tools-modal');
  if (!modal) return;
  let row = document.getElementById('rv-settings-row');
  if (!creatorOk) { if (row) row.remove(); return; }
  if (!row) {
    row = document.createElement('button');
    row.type = 'button';
    row.id = 'rv-settings-row';
    row.className = 'rv-settings-row';
    row.innerHTML = '<span class="rv-settings-text"><strong>Review</strong><span>Shared barcodes and new games</span></span>';
    row.addEventListener('click', openReview);
    const title = modal.querySelector('.tools-modal-title');
    if (title) title.insertAdjacentElement('afterend', row); else modal.prepend(row);
  }
  setBadges(lastCount);
}

// ── Screen ──
function root() {
  let el = document.getElementById('review-screen');
  if (!el) {
    el = document.createElement('div');
    el.id = 'review-screen';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Review');
    document.body.appendChild(el);
    el.addEventListener('click', onClick);
    el.addEventListener('input', e => { if (rv.edit && e.target.name) rv.edit[e.target.name] = e.target.value; });
  }
  return el;
}
export async function openReview() {
  if (!(await checkCreator())) return;
  rv.open = true; rv.edit = null; rv.error = '';
  const el = root();
  el.classList.add('show');
  el.innerHTML = head() + '<div class="rv-body"><p class="rv-empty">Loading…</p></div>';
  try { await loadAll(); } catch (e) { rv.error = 'Could not load. Check your connection.'; }
  render();
}
function closeReview() {
  rv.open = false;
  const el = document.getElementById('review-screen');
  if (el) { el.classList.remove('show'); el.innerHTML = ''; }
}
const BACK = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
function head() {
  return '<header class="rv-head"><button type="button" class="sk-x" data-act="close" aria-label="Back">' + BACK + '</button>'
    + '<div class="rv-title"><h1>Review</h1><span>CREATOR ONLY</span></div></header>';
}
function tabItems(tab) {
  return rv.items.filter(it => tab === 'all' || (tab === 'games' ? it.type !== 'barcode' : it.type === 'barcode'));
}
function render() {
  const el = root();
  if (!rv.open) return;
  const tabs = [['all', 'All'], ['games', 'Games'], ['barcodes', 'Barcodes']];
  let h = head();
  h += '<div class="rv-tabs" role="tablist">' + tabs.map(([k, l]) => '<button type="button" role="tab" aria-selected="' + (rv.tab === k) + '" class="' + (rv.tab === k ? 'on' : '') + '" data-act="tab" data-v="' + k + '">' + l + ' · ' + tabItems(k).length + '</button>').join('') + '</div>';
  h += '<div class="rv-body">';
  if (rv.error) h += '<p class="rv-empty">' + esc(rv.error) + '</p>';
  const list = tabItems(rv.tab);
  if (!list.length && !rv.error) h += '<p class="rv-empty"><strong>All clear</strong>Nothing waiting here.</p>';
  h += list.map(card).join('');
  h += '</div>';
  el.innerHTML = h;
}
function reportsHTML(reports) {
  if (!reports.length) return '';
  return '<ul class="rv-reports">' + reports.map(r => '<li><strong>' + esc(REASON[r.reason] || r.reason) + '</strong>' + (r.note ? '<span>“' + esc(r.note) + '”</span>' : '') + '</li>').join('') + '</ul>';
}
function card(it) {
  if (it.type === 'barcode') {
    const total = it.tally.reduce((s, x) => s + x.n, 0) || 1;
    return '<section class="rv-card rv-warn"><div class="rv-card-head"><strong>' + (it.tally.length >= 2 ? 'Barcode split' : 'Barcode reported') + '</strong><span>' + esc(it.code) + '</span></div>'
      + '<div class="rv-votes">' + it.tally.map(x => '<div class="rv-vote"><span class="rv-vote-name">' + esc(nameOf(x.id)) + '</span>'
        + '<span class="rv-bar" aria-hidden="true"><span style="width:' + Math.round(x.n / total * 100) + '%"></span></span>'
        + '<span class="rv-vote-n">' + x.n + (x.n === 1 ? ' vote' : ' votes') + '</span>'
        + '<button type="button" class="rv-btn rv-ok rv-small" data-act="lock" data-code="' + esc(it.code) + '" data-v="' + esc(x.id) + '" aria-label="Lock barcode to ' + esc(nameOf(x.id)) + '">Lock</button></div>').join('') + '</div>'
      + reportsHTML(it.reports)
      + '<div class="rv-actions"><button type="button" class="rv-btn" data-act="reset" data-code="' + esc(it.code) + '">Reset votes</button></div></section>';
  }
  if (it.type === 'greport') {
    const community = it.id.startsWith('c:');
    return '<section class="rv-card"><div class="rv-card-head"><strong>Reported game</strong><span>' + it.reports.length + (it.reports.length === 1 ? ' report' : ' reports') + '</span></div>'
      + '<div class="rv-name">' + esc(nameOf(it.id)) + '</div>' + reportsHTML(it.reports)
      + '<div class="rv-actions"><button type="button" class="rv-btn" data-act="dismiss" data-v="' + esc(it.rkey) + '">Dismiss</button>'
      + (community ? '<button type="button" class="rv-btn rv-bad" data-act="reject" data-v="' + esc(it.id.slice(2)) + '">Remove game</button>' : '') + '</div></section>';
  }
  const c = it.c, hidden = it.flagged && !rv.shown.has(it.slug);
  if (rv.edit && rv.edit.slug === it.slug) {
    const e = rv.edit;
    return '<section class="rv-card"><div class="rv-card-head"><strong>Edit new game</strong></div>'
      + '<label class="rv-field"><span>Name</span><input name="name" maxlength="80" value="' + esc(e.name) + '"></label>'
      + '<div class="rv-row3"><label class="rv-field"><span>Min players</span><input name="minPlayers" inputmode="numeric" value="' + esc(e.minPlayers) + '"></label>'
      + '<label class="rv-field"><span>Max players</span><input name="maxPlayers" inputmode="numeric" value="' + esc(e.maxPlayers) + '"></label>'
      + '<label class="rv-field"><span>Time</span><input name="playTime" maxlength="20" value="' + esc(e.playTime) + '"></label></div>'
      + '<div class="rv-actions"><button type="button" class="rv-btn rv-ok" data-act="edit-save">Save + approve</button><button type="button" class="rv-btn" data-act="edit-cancel">Cancel</button></div></section>';
  }
  const meta = [c.minPlayers && c.maxPlayers ? (c.minPlayers === c.maxPlayers ? c.minPlayers : c.minPlayers + '–' + c.maxPlayers) + ' players' : '', c.playTime, c.publisher, c.year].filter(Boolean).join(' · ');
  return '<section class="rv-card' + (it.flagged ? ' rv-flag' : '') + '"><div class="rv-card-head"><strong>' + (it.flagged ? 'Flagged new game' : 'New game') + '</strong><span>added by ' + it.adds + (it.adds === 1 ? ' player' : ' players') + '</span></div>'
    + (hidden
      ? '<button type="button" class="rv-hidden-name" data-act="show" data-v="' + esc(it.slug) + '"><span aria-hidden="true">•••••• ••••</span><span>Name hidden by the word filter · tap to show</span></button>'
      : '<div class="rv-name">' + esc(c.name) + '</div>')
    + (meta ? '<div class="rv-meta">' + esc(meta) + '</div>' : '')
    + (it.adds >= ADDS_TO_SHOW && !it.flagged ? '<div class="rv-meta">Already showing in search (' + ADDS_TO_SHOW + '+ players added it)</div>' : '')
    + '<div class="rv-actions rv-actions-3"><button type="button" class="rv-btn rv-ok" data-act="approve" data-v="' + esc(it.slug) + '">Approve</button>'
    + '<button type="button" class="rv-btn" data-act="edit" data-v="' + esc(it.slug) + '">Edit</button>'
    + '<button type="button" class="rv-btn rv-bad" data-act="reject" data-v="' + esc(it.slug) + '">Reject</button></div>'
    + (c.createdBy ? '<button type="button" class="rv-purge" data-act="purge" data-v="' + esc(c.createdBy) + '">Remove everything from this player</button>' : '')
    + '</section>';
}

// ── Actions ──
async function write(paths, done) {
  if (rv.busy) return;
  rv.busy = true;
  // A multi-path update can't name a path and something inside it: keep the outer one
  const keys = Object.keys(paths);
  keys.forEach(k => { if (keys.some(o => o !== k && k.startsWith(o + '/'))) delete paths[k]; });
  try {
    await update(ref(db()), paths);
    if (done) done();
    await loadAll();
  } catch (e) {
    if (window.showAlert) window.showAlert('That didn’t save. Check that the new database rules are published, and your connection.');
  }
  rv.busy = false;
  render();
}
function clearReports(key) { return { ['reports/' + key]: null, ['reportNotes/' + key]: null }; }
function removeGamePaths(slug) {
  return Object.assign({ ['communityGames/' + slug]: null, ['communityAdds/' + slug]: null, ['communityApproved/' + slug]: null }, clearReports('g~c:' + slug));
}
const ask = msg => (window.showConfirm ? window.showConfirm(msg) : Promise.resolve(window.confirm(msg)));

async function onClick(e) {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.getAttribute('data-act'), v = t.getAttribute('data-v'), code = t.getAttribute('data-code');
  const d = rv.data || {};
  switch (act) {
    case 'close': closeReview(); return;
    case 'tab': rv.tab = v; render(); return;
    case 'show': rv.shown.add(v); render(); return;
    case 'lock': return write(Object.assign({ ['barcodeLocks/' + code]: v }, clearReports('u~' + code)));
    case 'reset': {
      if (!(await ask('Reset every vote and report for barcode ' + code + '? The next players to scan it will be asked again.'))) return;
      return write(Object.assign({ ['barcodeVotes/' + code]: null, ['gameUpcs/' + code]: null }, clearReports('u~' + code)));
    }
    case 'dismiss': return write(clearReports(v));
    case 'approve': return write({ ['communityApproved/' + v]: true });
    case 'reject': {
      const c = (d.communityGames || {})[v];
      if (!(await ask('Remove ' + (c && !isFlaggedName(c.name) ? '“' + c.name + '”' : 'this game') + ' for everyone? Players who added it keep it in their own collection.'))) return;
      return write(removeGamePaths(v));
    }
    case 'edit': {
      const c = (d.communityGames || {})[v] || {};
      rv.edit = { slug: v, name: c.name || '', minPlayers: c.minPlayers || '', maxPlayers: c.maxPlayers || '', playTime: c.playTime || '' };
      render(); return;
    }
    case 'edit-cancel': rv.edit = null; render(); return;
    case 'edit-save': {
      const ed = rv.edit;
      if (!ed) return;
      const name = String(ed.name || '').trim().slice(0, 80);
      if (!name) return;
      const a = Math.max(1, Math.min(99, parseInt(ed.minPlayers, 10) || 1)), b = Math.max(a, Math.min(99, parseInt(ed.maxPlayers, 10) || a));
      const base = 'communityGames/' + ed.slug + '/';
      return write({ [base + 'name']: name, [base + 'minPlayers']: a, [base + 'maxPlayers']: b, [base + 'playTime']: String(ed.playTime || '').trim().slice(0, 20) || null, ['communityApproved/' + ed.slug]: true }, () => { rv.edit = null; });
    }
    case 'purge': {
      if (!(await ask('Remove every game, barcode answer and report this player shared, and stop them sharing again? Their own collection is not touched.'))) return;
      const uid = v, paths = { ['blockedUsers/' + uid]: true };
      Object.entries(d.communityGames || {}).forEach(([slug, c]) => { if (c && c.createdBy === uid) Object.assign(paths, removeGamePaths(slug)); });
      Object.entries(d.barcodeVotes || {}).forEach(([c, byUser]) => { if (byUser && byUser[uid]) paths['barcodeVotes/' + c + '/' + uid] = null; });
      ['reports', 'reportNotes'].forEach(p => Object.entries(d[p] || {}).forEach(([k, byUser]) => { if (byUser && byUser[uid] !== undefined) paths[p + '/' + k + '/' + uid] = null; }));
      Object.entries(d.communityAdds || {}).forEach(([slug, byUser]) => { if (byUser && byUser[uid] && !paths['communityAdds/' + slug]) paths['communityAdds/' + slug + '/' + uid] = null; });
      return write(paths);
    }
  }
}

// ── Wiring ──
document.addEventListener('keydown', e => { if (e.key === 'Escape' && rv.open) { e.stopPropagation(); closeReview(); } }, true);
// Opening Settings or the Profile: make sure the Review row and badge are right
document.addEventListener('click', e => {
  const t = e.target && e.target.closest ? e.target : null;
  if (!t) return;
  if (t.closest('[onclick*="openAccountSettingsOverlay"]')) setTimeout(async () => { await checkCreator(); addSettingsRow(); refreshCount(); }, 0);
}, true);
// Check a few times while sign-in finishes, then now and then, and when the app comes back
[3000, 8000, 20000].forEach(ms => setTimeout(refreshCount, ms));
setInterval(() => { if (document.visibilityState === 'visible') refreshCount(); }, 10 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshCount(); });
// The account button redraws itself (name, avatar): put the badge back when it does
function watchAccountButton() {
  const btn = document.getElementById('account-btn');
  if (!btn || btn._rvWatch || typeof MutationObserver === 'undefined') return;
  btn._rvWatch = true;
  new MutationObserver(() => { if (lastCount && !btn.querySelector(':scope > .rv-badge')) setBadges(lastCount); }).observe(btn, { childList: true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchAccountButton); else watchAccountButton();
window.openReview = openReview;
