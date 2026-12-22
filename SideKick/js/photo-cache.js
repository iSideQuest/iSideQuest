// photo-cache.js (v588) — this phone's own copy of the collection photos, in IndexedDB.
// localStorage holds about 5 MB, which 50 or so photos fill; IndexedDB has far more room.
// One record per photo: { k: '<uid>/<game id>', v: version, data: 'data:image/…', pending }.
// v matches privatePhotos/<uid>/_photos/<game id>, so an unchanged photo isn't downloaded again.
// pending: not in the account yet (offline); collection-store.js sends it at the next load.
// If IndexedDB is missing or stuck, everything here quietly answers "nothing", and photos are
// downloaded as before.
const NAME = 'sk_photos', STORE = 'photos';
let opening = null;
const have = new Map(); // k -> data that is safely stored
const key = (uid, id) => uid + '/' + id;
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))]);

function open() {
  if (!opening) {
    opening = within(new Promise((yes, no) => {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'k' });
      r.onsuccess = () => { r.result.onclose = () => { opening = null; }; yes(r.result); };
      r.onerror = () => no(r.error);
    }), 3000);
    opening.catch(() => { opening = null; });
  }
  return opening;
}
async function run(mode, work) {
  const db = await open();
  return within(new Promise((yes, no) => {
    const tx = db.transaction(STORE, mode), req = work(tx.objectStore(STORE));
    tx.oncomplete = () => yes(req && req.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  }), 8000);
}

// All of one account's photos: Map of game id -> record
export async function cachedPhotos(uid) {
  const out = new Map();
  try {
    const list = await run('readonly', s => s.getAll(IDBKeyRange.bound(uid + '/', uid + '/\uffff')));
    list.forEach(r => { out.set(r.k.slice(uid.length + 1), r); have.set(r.k, r.data); });
  } catch {}
  return out;
}
export async function cachePhoto(uid, id, v, data, pending = false) {
  const k = key(uid, id);
  try { await run('readwrite', s => s.put({ k, v, data, pending })); have.set(k, data); return true; }
  catch { have.delete(k); return false; }
}
export async function dropPhoto(uid, id) {
  have.delete(key(uid, id));
  try { await run('readwrite', s => s.delete(key(uid, id))); } catch {}
}
export const isCached = (uid, id, data) => have.get(key(uid, id)) === data;
