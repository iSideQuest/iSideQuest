// Collection persistence/cache boundary. UI and Firebase initialization stay in index.html.
// Photos (v588): the account keeps them at privatePhotos/<uid>/<game id> (owner-only) with a small
// list of versions beside them, privatePhotos/<uid>/_photos = { _v: 1, <game id>: time saved }.
// This phone keeps its own copy (photo-cache.js) and downloads only what is new or changed.
import { cachedPhotos, cachePhoto, dropPhoto, isCached } from './photo-cache.js';
// uid: whose games these are. Switching accounts makes it stale (see ensureCollection).
export const collectionState = { games: [], uid: undefined };

let collectionServices = {
  getDb: () => null,
  getCurrentUser: () => null,
};

export function configureCollectionStore(services = {}) {
  collectionServices = { ...collectionServices, ...services };
}

function currentUid() {
  const user = collectionServices.getCurrentUser();
  return user && user.uid ? user.uid : 'guest';
}

export function getCollectionKey() {
  return 'sk_collection_' + currentUid();
}

export function collectionPath() {
  return 'users/' + currentUid() + '/collection';
}

export function loadCollectionLocal() {
  try { return JSON.parse(localStorage.getItem(getCollectionKey()) || '[]'); } catch (e) { return []; }
}

export function saveCollectionLocal(list) {
  // A photo that is safely in photo-cache.js is left out: localStorage is small
  const uid = currentUid();
  const slim = list.map(g => { if (!g || !g.photo || !isCached(uid, g.id, g.photo)) return g; const { photo, ...rest } = g; return rest; });
  try { localStorage.setItem(getCollectionKey(), JSON.stringify(slim)); } catch (e) {}
}

// What the account has, as far as this phone knows: game id -> photo. A save sends a photo only if
// it differs. unread: photos the account has that couldn't be loaded; a save must not remove those.
const photos = { uid: undefined, known: new Map(), unread: new Set(), jobs: new Map() };
function photosFor(uid) {
  if (photos.uid !== uid) Object.assign(photos, { uid, known: new Map(), unread: new Set(), jobs: new Map() });
  return photos;
}

async function attachPhotos(uid, db, games) {
  const { get, ref, update } = collectionServices;
  const base = `privatePhotos/${uid}`, mem = photosFor(uid);
  const inline = {}; // photos still in localStorage, from before v588
  loadCollectionLocal().forEach(g => { if (g && g.id && g.photo) inline[g.id] = g.photo; });
  const [cached, snap] = await Promise.all([cachedPhotos(uid), get(ref(db, base + '/_photos')).catch(() => null)]);
  const writes = {}, sent = [];
  const use = (game, data) => { game.photo = data; mem.known.set(game.id, data); mem.unread.delete(game.id); };
  const send = async (game, data) => { // the account doesn't have this one yet
    const v = Date.now();
    await cachePhoto(uid, game.id, v, data, true);
    game.photo = data;
    writes[base + '/' + game.id] = data; writes[base + '/_photos/' + game.id] = v;
    sent.push([game, v, data]);
  };
  const versions = snap && snap.val();
  if (snap && !(versions && versions._v)) {
    // First time for this account: fetch everything once and write down the versions
    let all = null;
    try { all = (await get(ref(db, base))).val() || {}; } catch {}
    if (!all) { games.forEach(g => { const c = cached.get(g.id); if (c) g.photo = c.data; else if (!g.photo && inline[g.id]) g.photo = inline[g.id]; if (!g.photo) mem.unread.add(g.id); }); return; }
    writes[base + '/_photos/_v'] = 1;
    for (const game of games) {
      const c = cached.get(game.id);
      const shared = game.photo; // very old: kept with the game, where friends could load it
      if (shared) writes[collectionPath() + '/' + game.id + '/photo'] = null;
      if (c && c.pending) await send(game, c.data);
      else if (typeof all[game.id] === 'string' && !shared) {
        const v = Date.now();
        use(game, all[game.id]);
        writes[base + '/_photos/' + game.id] = v;
        await cachePhoto(uid, game.id, v, all[game.id]);
      } else if (shared || inline[game.id]) await send(game, shared || inline[game.id]);
    }
  } else {
    await Promise.all(games.map(async game => {
      const id = game.id, c = cached.get(id), v = versions ? versions[id] : undefined;
      const shared = game.photo;
      delete game.photo;
      if (!versions) { // the list couldn't be read: show what this phone has
        const data = (c && c.data) || inline[id];
        if (data) game.photo = data;
        mem.unread.add(id);
        return;
      }
      if (shared) { writes[collectionPath() + '/' + id + '/photo'] = null; return send(game, shared); }
      if (c && c.pending && !(v > c.v)) return send(game, c.data);
      if (c && v && c.v === v) return use(game, c.data);
      // No version, but the game shows a photo: saved by a phone that still runs an older SideKick
      if (!v && game.coverMode !== 'photo') {
        if (inline[id]) return send(game, inline[id]);
        if (c) await dropPhoto(uid, id);
        mem.known.delete(id); mem.unread.delete(id);
        return;
      }
      const job = id + '@' + (v || 0);
      if (!mem.jobs.has(job)) mem.jobs.set(job, get(ref(db, base + '/' + id)).then(s => s.val()).finally(() => mem.jobs.delete(job)));
      try {
        const data = await mem.jobs.get(job);
        if (typeof data === 'string') {
          const at = v || Date.now();
          use(game, data);
          if (!v) writes[base + '/_photos/' + id] = at;
          await cachePhoto(uid, id, at, data);
        } else if (inline[id]) await send(game, inline[id]);
        else mem.unread.delete(id);
      } catch { // no connection just now: keep showing the older copy
        if (c) game.photo = c.data;
        mem.unread.add(id);
      }
    }));
  }
  // Games that are gone from the account
  const ids = new Set(games.map(g => g.id));
  cached.forEach((c, id) => { if (!ids.has(id) && !c.pending) dropPhoto(uid, id); });
  if (Object.keys(writes).length) {
    // Not waited for: without a connection it would never finish
    update(ref(db), writes).then(() => Promise.all(sent.map(([game, v, data]) => { mem.known.set(game.id, data); return cachePhoto(uid, game.id, v, data); }))).catch(() => {});
  }
}

// Signed-in users load from Firebase; guests/offline users use the local cache.
export async function loadCollection() {
  const user = collectionServices.getCurrentUser();
  const uid = user && user.uid ? user.uid : 'guest';
  collectionState.uid = uid;
  const db = collectionServices.getDb();
  const { get, ref } = collectionServices;
  if (db && user) {
    try {
      const snap = await get(ref(db, collectionPath()));
      if (snap.exists()) {
        const obj = snap.val();
        const games = Object.keys(obj).map(k => Object.assign({ id: k }, obj[k]));
        try { await attachPhotos(uid, db, games); } catch (e) { games.forEach(g => { if (!g.photo) photosFor(uid).unread.add(g.id); }); }
        if (currentUid() !== uid) return collectionState.games; // switched accounts meanwhile
        collectionState.games = games;
        collectionState.games.sort(function(a, b) { return (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0); });
        saveCollectionLocal(collectionState.games);
        syncCount(uid, db);
        return collectionState.games;
      }
      // Firebase has no collection yet — keep any local cache instead of wiping it.
    } catch (e) {
      // Fall through to local cache, matching the existing offline behavior.
    }
  }
  const list = loadCollectionLocal(), cached = await cachedPhotos(uid);
  list.forEach(g => { if (!g.photo && cached.has(g.id)) g.photo = cached.get(g.id).data; if (user) photosFor(uid).unread.add(g.id); });
  collectionState.games = list;
  collectionState.games.sort(function(a, b) { return (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0); });
  return collectionState.games;
}

// How many games this account has, kept beside its name (v589): friends' lists show the number
// without downloading the whole shelf.
const countKey = uid => 'sk_game_count_' + uid;
function noteCount(uid) { try { localStorage.setItem(countKey(uid), String(collectionState.games.length)); } catch {} }
function syncCount(uid, db) {
  let sent = null;
  try { sent = localStorage.getItem(countKey(uid)); } catch {}
  if (sent === String(collectionState.games.length)) return;
  collectionServices.set(collectionServices.ref(db, 'users/' + uid + '/gameCount'), collectionState.games.length).then(() => noteCount(uid)).catch(() => {});
}

// True when the games in memory are this account's
export function collectionIsCurrent() { return collectionState.uid === currentUid(); }

// Load the collection only if what's in memory isn't this account's (or nothing is loaded yet)
export async function ensureCollection() {
  if (collectionState.uid !== currentUid()) await loadCollection();
  return collectionState.games;
}

export async function saveCollectionRecord(game, photoDataUrl) {
  // Never save into another account's list after switching accounts
  if (collectionState.uid !== undefined && collectionState.uid !== currentUid()) await loadCollection();
  const index = collectionState.games.findIndex(item => item.id === game.id);
  // v583: a free account's shelf has a limit (tier.js). library.js asks first and explains it.
  if (index === -1 && window.skCollectionLimit && collectionState.games.length >= window.skCollectionLimit()) return Object.assign(new Error('Shelf is full'), { full: true });
  if (index === -1) collectionState.games.push(game);
  else collectionState.games[index] = game;
  saveCollectionLocal(collectionState.games);
  if (index === -1) window.dispatchEvent(new CustomEvent('sk-collection-added', { detail: { count: collectionState.games.length } })); // Full Shelf trophy
  const user = collectionServices.getCurrentUser();
  const db = collectionServices.getDb();
  const uid = currentUid(), mem = photosFor(uid), photo = photoDataUrl || '';
  // Only a photo that changed is sent. One that couldn't be loaded isn't "removed"
  const changed = photo ? photo !== mem.known.get(game.id) : mem.known.has(game.id) || !mem.unread.has(game.id);
  const v = Date.now();
  if (changed) {
    if (photo) { if (!isCached(uid, game.id, photo) || user) await cachePhoto(uid, game.id, v, photo, !!user); }
    else await dropPhoto(uid, game.id);
    saveCollectionLocal(collectionState.games);
  }
  if (db && user) {
    try {
      const gameCopy = Object.assign({}, game);
      delete gameCopy.photo;
      const writes = { [collectionPath() + '/' + game.id]: gameCopy, ['users/' + uid + '/gameCount']: collectionState.games.length };
      if (changed) {
        writes[`privatePhotos/${uid}/${game.id}`] = photo || null;
        writes[`privatePhotos/${uid}/_photos/${game.id}`] = photo ? v : null;
      }
      await collectionServices.update(collectionServices.ref(db), writes);
      noteCount(uid);
      if (changed) {
        mem.unread.delete(game.id);
        if (photo) { mem.known.set(game.id, photo); await cachePhoto(uid, game.id, v, photo); }
        else mem.known.delete(game.id);
      }
    } catch (e) {
      return e;
    }
  }
  return null;
}

export async function deleteCollectionRecord(id) {
  if (collectionState.uid !== undefined && collectionState.uid !== currentUid()) await loadCollection();
  collectionState.games = collectionState.games.filter(game => game.id !== id);
  saveCollectionLocal(collectionState.games);
  const user = collectionServices.getCurrentUser();
  const db = collectionServices.getDb();
  const mem = photosFor(currentUid());
  mem.known.delete(id); mem.unread.delete(id);
  await dropPhoto(currentUid(), id);
  if (db && user) {
    try {
      const base = `privatePhotos/${user.uid}/`;
      await collectionServices.update(collectionServices.ref(db), { [collectionPath() + '/' + id]: null, [base + id]: null, [base + '_photos/' + id]: null, ['users/' + user.uid + '/gameCount']: collectionState.games.length });
      noteCount(user.uid);
    } catch (e) {
      return e;
    }
  }
  return null;
}

// Shared with lists-store.js so lists sync with the same database helpers.
export function getStoreServices() {
  return collectionServices;
}
