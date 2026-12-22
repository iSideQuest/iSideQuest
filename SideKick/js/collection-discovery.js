// Collection database search and barcode discovery. Editor/storage are injected modules.
// The game database ships with the app (data/games.json, built from BoardGameDatabase/).
// Barcodes are learned from players: each player's answer is a vote
// (barcodeVotes/<code>/<uid> = game id); barcode-trust.js decides when a barcode
// is confirmed. Older first-answer data in gameUpcs/<code> still counts as one vote.
// Games the database doesn't have yet, added with a barcode, become shared
// community entries (communityGames/<slug>, id 'c:<slug>'). They show in other
// players' search once approved in Review or added by several players.
// Games added by hand without a barcode are noted privately (missingGames) for the developer.
// Shared writes go through countedUpdate(): each account has a daily limit (userDaily/<uid>).
import { collectionState, getStoreServices } from './collection-store.js?v=353';
import { ref as fbRef, set as fbSet, get as fbGet, update as fbUpdate, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { barcodeStatus, communityVisible, reportKey, BARCODE_REASONS, DAILY_LIMIT } from './barcode-trust.js';

const collectionDiscoveryServices = {
  getDb: () => null,
  get: async () => { throw new Error('Collection discovery is not configured'); },
  ref: () => null,
  escapeHtml: value => value == null ? '' : String(value),
  showAlert: message => { if (window.showAlert) window.showAlert(message); },
  setPendingUPC: () => {},
  addGameFromDatabase: game => { if (window.addGameFromDatabase) window.addGameFromDatabase(game); },
};
export function configureCollectionDiscovery(services = {}) {
  Object.assign(collectionDiscoveryServices, services);
}

let gameDatabaseCache = null;
let gameDatabasePromise = null;
let byIdMap = new Map();          // game id → game (community ids that now have a database twin point at the twin)
const codeIndex = new Map();      // barcode → { game, status }
const trust = { votes: {}, legacy: {}, locks: {}, reports: {}, myReports: new Set(), adds: {} };

function myUid() {
  const s = getStoreServices();
  const u = s && s.getCurrentUser ? s.getCurrentUser() : null;
  return (u && u.uid) || '';
}
async function loadShared(path) {
  const db = collectionDiscoveryServices.getDb();
  if (!db) return {};
  try {
    const snap = await fbGet(fbRef(db, path));
    return snap.exists() ? (snap.val() || {}) : {};
  } catch (e) { return {}; }
}
const COMMUNITY_FIELDS = ['name', 'year', 'publisher', 'minPlayers', 'maxPlayers', 'playTime', 'categories', 'mechanics'];
function communityEntry(slug, c) {
  const g = { id: 'c:' + slug, community: true, upcs: [] };
  COMMUNITY_FIELDS.forEach(k => { if (c[k] !== undefined && c[k] !== '') g[k] = c[k]; });
  if (!Array.isArray(g.categories)) g.categories = Object.values(g.categories || {});
  if (!Array.isArray(g.mechanics)) g.mechanics = Object.values(g.mechanics || {});
  return g;
}
// Same text rules as the Library search ("Pokémon" = "pokemon")
export function normName(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/['’!.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
function slugOf(name) { return normName(name).replace(/ /g, '-').slice(0, 60).replace(/-+$/, ''); }

export function loadGameDatabase() {
  if (gameDatabaseCache) return Promise.resolve(gameDatabaseCache);
  if (gameDatabasePromise) return gameDatabasePromise; // everyone waits for the same load
  gameDatabasePromise = (async () => {
    let list = [];
    try {
      const res = await fetch('data/games.json');
      const data = await res.json();
      list = Object.entries(data.games || {}).map(([id, g]) => ({ id, ...g, upcs: [] }));
    } catch (e) {
      console.warn('Could not load game database:', e.message);
    }
    const [community, legacy, votes, locks, reports, approved, adds] = await Promise.all(
      ['communityGames', 'gameUpcs', 'barcodeVotes', 'barcodeLocks', 'reports', 'communityApproved', 'communityAdds'].map(loadShared));
    const uid = myUid();
    // Community entries only fill gaps: a name the database already has is skipped
    const known = new Map();
    list.forEach(g => [g.name].concat(g.aliases || []).forEach(n => { if (!known.has(normName(n))) known.set(normName(n), g); }));
    const redirect = new Map(); // community id → the database game that now has that name
    Object.entries(community).forEach(([slug, c]) => {
      if (!c || !c.name) return;
      const same = known.get(normName(c.name));
      if (same) { redirect.set('c:' + slug, same); return; }
      // New player-made games stay off other players' search until approved (or added by several players)
      if (!communityVisible(c, { approved: !!approved[slug], adds: adds[slug], uid })) return;
      const g = communityEntry(slug, c);
      known.set(normName(c.name), g);
      list.push(g);
    });
    byIdMap = new Map(list.map(g => [g.id, g]));
    redirect.forEach((g, id) => byIdMap.set(id, g));
    trust.votes = votes; trust.legacy = legacy; trust.locks = locks; trust.adds = adds;
    trust.reports = {}; trust.myReports = new Set();
    Object.entries(reports).forEach(([key, byUser]) => {
      const uids = Object.keys(byUser || {});
      trust.reports[key] = uids.length;
      if (uid && uids.includes(uid)) trust.myReports.add(key);
    });
    gameDatabaseCache = list;
    codeIndex.clear();
    new Set([].concat(Object.keys(votes), Object.keys(legacy), Object.keys(locks), Object.keys(localLearned()))).forEach(indexCode);
    gameDatabasePromise = null;
    return list;
  })();
  return gameDatabasePromise;
}

// Work out (again) which game a barcode points to for this player
function indexCode(rawCode) {
  const code = normUPC(rawCode);
  if (!code) return;
  const prev = codeIndex.get(code);
  if (prev && prev.game) prev.game.upcs = prev.game.upcs.filter(c => c !== code);
  codeIndex.delete(code);
  const uid = myUid();
  const votes = trust.votes[code] || {};
  const base = { votes, legacy: trust.legacy[code], lock: trust.locks[code], reports: trust.reports[reportKey('barcode', code)] || 0 };
  const mine = (uid && votes[uid]) || localLearned()[code] || '';
  let s = barcodeStatus(Object.assign({ mine }, base));
  let g = s && byIdMap.get(s.id);
  // Your own answer points at a game that is gone or hidden: use everyone else's
  if (!g && s && s.state === 'mine') { s = barcodeStatus(base); g = s && byIdMap.get(s.id); }
  if (!g) return;
  if (!g.upcs.includes(code)) g.upcs.push(code);
  codeIndex.set(code, { game: g, status: s });
}

// What SideKick knows about a barcode: null, or { game, id, state, confirmed, votes, others, reports }
export function barcodeInfo(rawCode) {
  const e = codeIndex.get(normUPC(rawCode));
  return e ? Object.assign({ game: e.game }, e.status) : null;
}

// This phone's own copy of the barcodes it answered (works offline and before the rules are published)
const LOCAL_UPCS = 'sk_learned_upcs';
function localLearned() {
  try { return JSON.parse(localStorage.getItem(LOCAL_UPCS) || '{}') || {}; } catch { return {}; }
}
function rememberLocally(code, gameId) {
  try { const m = localLearned(); m[code] = String(gameId); localStorage.setItem(LOCAL_UPCS, JSON.stringify(m)); } catch {}
}

// A shared write plus this account's daily counter, in one update.
// The rules only accept shared writes that move the counter (see database.rules.json).
// → true, 'limit' (today's limit reached) or false (offline, signed out, blocked, or old rules)
let limitShown = false;
export async function countedUpdate(paths) {
  const db = collectionDiscoveryServices.getDb(), uid = myUid();
  if (!db || !uid) return false;
  let cur = null;
  try { const snap = await fbGet(fbRef(db, 'userDaily/' + uid)); cur = snap.exists() ? snap.val() : null; } catch (e) { return false; }
  const expiredByClock = !cur || !cur.start || Date.now() - cur.start >= 86400000;
  // Try the phone's clock first, then the other way in case the phone's clock is off
  for (const fresh of [expiredByClock, !expiredByClock]) {
    if (!fresh && !cur) continue;
    if (!fresh && cur.n >= DAILY_LIMIT) {
      if (!limitShown) { limitShown = true; collectionDiscoveryServices.showAlert('You’ve shared a lot today! Your collection is saved; sharing barcodes and games with other players picks up again tomorrow.'); }
      return 'limit';
    }
    const daily = fresh ? { start: serverTimestamp(), n: 1 } : { start: cur.start, n: (Number(cur.n) || 0) + 1 };
    try {
      await fbUpdate(fbRef(db), Object.assign({}, paths, { ['userDaily/' + uid]: daily }));
      return true;
    } catch (e) { /* try the other window, then give up */ }
  }
  return false;
}

// Save this player's answer for a barcode (a vote). Your own scans use your answer
// straight away; other players see it as a suggestion until enough players agree.
export async function learnBarcode(rawCode, gameId) {
  const code = normUPC(rawCode);
  if (!code || code.length < 6 || !gameId) return false;
  gameId = String(gameId);
  try { await loadGameDatabase(); } catch {}
  const uid = myUid();
  const before = barcodeInfo(code);
  const sentBefore = uid && trust.votes[code] && trust.votes[code][uid];
  rememberLocally(code, gameId);
  if (uid) trust.votes[code] = Object.assign({}, trust.votes[code], { [uid]: gameId });
  indexCode(code);
  // Nothing new to tell anyone: you said this already, or it is settled for this game
  if (sentBefore === gameId) return true;
  if (before && before.id === gameId && (before.state === 'locked' || before.state === 'confirmed')) return true;
  const r = await countedUpdate({ ['barcodeVotes/' + code + '/' + uid]: gameId });
  if (r === true || r === 'limit') return r === true;
  // Rules not published yet: the older first-answer list still works
  const db = collectionDiscoveryServices.getDb();
  if (!db || !uid) return false;
  try { await fbSet(fbRef(db, 'gameUpcs/' + code), gameId); trust.legacy[code] = trust.legacy[code] || gameId; return true; } catch (e) { return false; }
}

// "Something wrong?" from a game page. Barcode reasons report each of the game's
// barcodes; the others report the game entry itself. Your own shelf is not changed.
export async function sendReport(game, reason, note) {
  const uid = myUid();
  if (!uid || !game) return false;
  const codes = [game.upc].concat(game.upcs || []).map(normUPC).filter(c => c.length >= 6);
  const byCode = BARCODE_REASONS.includes(reason) && codes.length;
  const keys = byCode ? codes.map(c => reportKey('barcode', c)) : game.dbId ? [reportKey('game', game.dbId)] : codes.map(c => reportKey('barcode', c));
  if (!keys.length) return false;
  const paths = {};
  keys.forEach(k => {
    paths['reports/' + k + '/' + uid] = reason;
    if (note) paths['reportNotes/' + k + '/' + uid] = String(note).trim().slice(0, 300);
  });
  const r = await countedUpdate(paths);
  if (r !== true) return r;
  keys.forEach(k => { if (!trust.myReports.has(k)) { trust.myReports.add(k); trust.reports[k] = (trust.reports[k] || 0) + 1; } });
  codes.forEach(indexCode);
  return true;
}

// A player put a player-made game on their shelf: it counts toward showing it to everyone
export async function markCommunityAdd(dbId) {
  const id = String(dbId || ''), uid = myUid();
  if (!id.startsWith('c:') || !uid) return false;
  const slug = id.slice(2);
  if (trust.adds[slug] && trust.adds[slug][uid]) return true;
  const r = await countedUpdate({ ['communityAdds/' + slug + '/' + uid]: true });
  if (r === true) trust.adds[slug] = Object.assign({}, trust.adds[slug], { [uid]: true });
  return r === true;
}
// Find a game by name in the database (including aliases and community entries)
export function findGameByName(name) {
  const n = normName(name);
  if (!n) return null;
  return (gameDatabaseCache || []).find(g => [g.name].concat(g.aliases || []).some(x => normName(x) === n)) || null;
}

// A game saved by hand (not picked from the database).
// With a barcode: share it so the next scan of that barcode fills it in.
// Without one: note the name privately so it can be added to the database.
export async function shareHandAddedGame(game, rawCode) {
  const db = collectionDiscoveryServices.getDb();
  const uid = myUid();
  const name = String(game && game.name || '').trim().slice(0, 80);
  const slug = slugOf(name);
  const code = normUPC(rawCode);
  if (!db || !uid || !slug) return null;
  try { await loadGameDatabase(); } catch {}
  // Already in the database under this name: just teach it the barcode
  const existing = findGameByName(name);
  if (existing) {
    if (code) await learnBarcode(code, existing.id);
    return existing.id;
  }
  if (!code) {
    try { await fbSet(fbRef(db, 'missingGames/' + slug + '/' + uid), name); } catch (e) {}
    return null;
  }
  const entry = { name, createdBy: uid, createdAt: Date.now() };
  const a = Math.max(1, Math.min(99, Number(game.minPlayers) || 1));
  const b = Math.max(a, Math.min(99, Number(game.maxPlayers) || a));
  entry.minPlayers = a; entry.maxPlayers = b;
  if (game.playTime) entry.playTime = String(game.playTime).slice(0, 20);
  if (game.year && Number(game.year) > 1800) entry.year = Number(game.year);
  if (game.publisher) entry.publisher = String(game.publisher).slice(0, 60);
  ['categories', 'mechanics'].forEach(k => { if (Array.isArray(game[k]) && game[k].length) entry[k] = game[k].slice(0, 10).map(String); });
  // Someone may already use this name for a different game: add a short suffix
  let key = slug;
  for (let i = 0; i < 3; i++) {
    let ok = await countedUpdate({ ['communityGames/' + key]: entry, ['communityAdds/' + key + '/' + uid]: true });
    if (ok === 'limit') return null;
    if (ok !== true) { // rules not published yet: the older way
      try { await fbSet(fbRef(db, 'communityGames/' + key), entry); ok = true; } catch (e) { ok = false; }
    }
    if (ok === true) {
      const g = communityEntry(key, entry);
      trust.adds[key] = { [uid]: true };
      if (gameDatabaseCache) { gameDatabaseCache.push(g); byIdMap.set(g.id, g); }
      await learnBarcode(code, g.id);
      return g.id;
    }
    key = (slug.slice(0, 54) + '-' + Math.random().toString(36).slice(2, 7));
  }
  return null;
}

export function findGameByBarcode(rawCode) {
  const code = normUPC(rawCode);
  const e = codeIndex.get(code);
  if (e) return e.game;
  return (gameDatabaseCache || []).find(g => (g.upcs || []).includes(code) || (g.upc && normUPC(g.upc) === code)) || null;
}

// ── BARCODE SCAN TO ADD (EAN-13 / UPC-A via Quagga) ──
let _barcodeQuaggaOn = false;
// Quagga sizes its own video/canvas — force them to fill our fixed frame
function fitBarcodeViewport() {
  const vp = document.querySelector('#barcode-viewport');
  if (!vp) return;
  vp.querySelectorAll('video,canvas').forEach(el => {
    el.style.position = 'absolute';
    el.style.top = '0'; el.style.left = '0';
    el.style.width = '100%'; el.style.height = '100%';
    el.style.objectFit = 'cover';
  });
}
function normUPC(s) {
  return String(s || '').replace(/\D/g, '').replace(/^0+/, '');
}
window.openBarcodeScanner = function() {
  document.getElementById('barcode-scanner-overlay').classList.add('show');
  const vp0 = document.querySelector('#barcode-viewport');
  if (vp0) vp0.querySelectorAll('video,canvas').forEach(el => { try { el.remove(); } catch {} });
  const statusEl = document.getElementById('barcode-status');
  if (typeof window.Quagga === 'undefined') {
    if (statusEl) statusEl.textContent = 'Scanner needs internet on first use — or use Photo Instead.';
    return;
  }
  if (statusEl) statusEl.textContent = 'Starting camera…';
  try {
    window.Quagga.init({
      inputStream: { name: 'Live', type: 'LiveStream', target: document.querySelector('#barcode-viewport'), constraints: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } },
      decoder: { readers: ['ean_reader', 'upc_reader'] },
      locate: true
    }, (err) => {
      if (err) {
        if (statusEl) statusEl.textContent = 'Camera unavailable — try Photo Instead.';
        return;
      }
      _barcodeQuaggaOn = true;
      window.Quagga.start();
      fitBarcodeViewport();
      setTimeout(fitBarcodeViewport, 500);
      if (statusEl) statusEl.textContent = 'Scanning…';
    });
    try { window.Quagga.offDetected(handleBarcodeDetected); } catch {}
    window.Quagga.onDetected(handleBarcodeDetected);
  } catch (e) {
    if (statusEl) statusEl.textContent = 'Camera unavailable — try Photo Instead.';
  }
};
function handleBarcodeDetected(result) {
  const code = result && result.codeResult && result.codeResult.code;
  if (!code) return;
  stopBarcodeScanner();
  handleScannedUPC(code);
}
function stopBarcodeScanner() {
  try {
    if (typeof window.Quagga !== 'undefined' && _barcodeQuaggaOn) {
      try { window.Quagga.offDetected(handleBarcodeDetected); } catch {}
      window.Quagga.stop();
    }
  } catch {}
  _barcodeQuaggaOn = false;
}
window.closeBarcodeScanner = function() {
  stopBarcodeScanner();
  window._skBarcodeFor = '';
  document.getElementById('barcode-scanner-overlay').classList.remove('show');
  const f = document.getElementById('barcode-file');
  if (f) f.value = '';
};
window.handleBarcodePhoto = function(input) {
  const file = input && input.files && input.files[0];
  if (input) input.value = '';
  if (!file) return;
  if (typeof window.Quagga === 'undefined') { collectionDiscoveryServices.showAlert('Scanner needs internet on first use.'); return; }
  const statusEl = document.getElementById('barcode-status');
  if (statusEl) statusEl.textContent = 'Reading photo…';
  const reader = new FileReader();
  reader.onload = () => {
    try {
      window.Quagga.decodeSingle({
        src: reader.result, numOfWorkers: 0,
        inputStream: { size: 800 },
        decoder: { readers: ['ean_reader', 'upc_reader'] }
      }, (result) => {
        const code = result && result.codeResult && result.codeResult.code;
        if (code) { stopBarcodeScanner(); handleScannedUPC(code); }
        else if (statusEl) statusEl.textContent = 'No barcode found — try again.';
      });
    } catch (e) {
      if (statusEl) statusEl.textContent = 'No barcode found — try again.';
    }
  };
  reader.onerror = () => { if (statusEl) statusEl.textContent = 'Could not read that photo.'; };
  reader.readAsDataURL(file);
};
async function handleScannedUPC(rawCode) {
  const code = String(rawCode || '').replace(/\D/g, '');
  const forGame = window._skBarcodeFor; // scanning to add a barcode to one game
  window.closeBarcodeScanner();
  if (!code) return;
  if (forGame && typeof window._skLibAttachBarcode === 'function') { window._skLibAttachBarcode(forGame, code); return; }
  // 1) Already in your library?
  const owned = collectionState.games.find(g => [g.upc].concat(g.upcs || []).some(c => c && normUPC(c) === normUPC(code)));
  if (owned) {
    collectionDiscoveryServices.showAlert('You already own this game.');
    window.openCollectionDetail(owned.id);
    return;
  }
  // 2) Match the shared game database (including barcodes other players taught it)
  try { await loadGameDatabase(); } catch {}
  const match = findGameByBarcode(code);
  if (match) {
    collectionDiscoveryServices.setPendingUPC(code);
    window._skPendingUPC = code;
    collectionDiscoveryServices.addGameFromDatabase(match);
    return;
  }
  // 3) Unknown barcode: the Library asks which game it is, then learns it for everyone
  window._skPendingUPC = code;
  if (typeof window._skLibUnknownBarcode === 'function' && window._skLibUnknownBarcode(code)) return;
  // (older screens) open the manual form with the UPC stored
  window.openCollectionEdit();
  collectionDiscoveryServices.setPendingUPC(code);
  collectionDiscoveryServices.showAlert('No match found — enter the details (barcode saved).');
}

window.openCollectionSearchDB = async function() {
  document.getElementById('collection-library').style.display = 'none';
  document.getElementById('collection-detail').style.display = 'none';
  document.getElementById('collection-db-search').style.display = '';
  document.getElementById('collection-db-input').value = '';
  document.getElementById('collection-db-results').innerHTML = '<div style="color:var(--muted);font-size:0.82rem;text-align:center;padding:0.5rem;">Loading game database…</div>';
  document.getElementById('collection-overlay').classList.add('show');
  await loadGameDatabase();
  document.getElementById('collection-db-results').innerHTML = '<div style="color:var(--muted);font-size:0.82rem;text-align:center;padding:0.5rem;">Start typing to search…</div>';
};

window.searchGameDatabase = function() {
  const input = document.getElementById('collection-db-input');
  const resultsEl = document.getElementById('collection-db-results');
  const query = (input.value || '').trim().toLowerCase();
  if (!query) {
    resultsEl.innerHTML = '<div style="color:var(--muted);font-size:0.82rem;text-align:center;padding:0.5rem;">Start typing to search…</div>';
    return;
  }
  if (!gameDatabaseCache) {
    resultsEl.innerHTML = '<div style="color:var(--muted);font-size:0.82rem;text-align:center;padding:0.5rem;">Database still loading…</div>';
    return;
  }
  const existingNames = new Set(collectionState.games.map(g => (g.name || '').toLowerCase()));
  const matches = gameDatabaseCache.filter(g => {
    const name = (g.name || '').toLowerCase();
    return name.indexOf(query) !== -1;
  }).slice(0, 30);
  if (!matches.length) {
    resultsEl.innerHTML = '<div style="color:var(--muted);font-size:0.82rem;text-align:center;padding:0.5rem;">No games found. Try a different search.</div>';
    return;
  }
  resultsEl.innerHTML = '';
  matches.forEach(g => {
    const alreadyOwned = existingNames.has((g.name || '').toLowerCase());
    const meta = [];
    if (g.minPlayers && g.maxPlayers) meta.push(g.minPlayers + '–' + g.maxPlayers + ' players');
    if (g.playTime) meta.push(g.playTime);
    if (g.publisher) meta.push(g.publisher);
    const div = document.createElement('div');
    div.style.cssText = 'padding:0.5rem;border:1px solid var(--border);border-radius:0.5rem;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:0.5rem;' + (alreadyOwned ? 'opacity:0.5;' : '');
    div.innerHTML = '<div style="min-width:0;"><div style="font-weight:700;font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + collectionDiscoveryServices.escapeHtml(g.name) + '</div>' +
      '<div style="font-size:0.72rem;color:var(--muted);">' + meta.join(' · ') + '</div></div>' +
      (alreadyOwned ? '<span style="font-size:0.72rem;color:var(--muted);white-space:nowrap;">In collection</span>' : '<button class="btn-primary btn-sm" style="padding:0.25rem 0.6rem;font-size:0.75rem;white-space:nowrap;">Add</button>');
    if (!alreadyOwned) {
      div.addEventListener('click', () => collectionDiscoveryServices.addGameFromDatabase(g));
    }
    resultsEl.appendChild(div);
  });
};
