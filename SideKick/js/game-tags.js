// game-tags.js — your own "Style of game" tags (v574).
// There are no built-in styles any more: a player names their own ("Card Game", "Dice", "Deck Builder"…),
// then taps them onto games and filters by them in the Library.
// Saved at privatePhotos/<uid>/_tags (owner-only, no rule change) and on this device.
// A game keeps its tags in game.mechanics (the field older versions used), as the tag's name.
// Older games may still hold a built-in key there ('deck-builder'); tagLabel() turns that into its name,
// and any tag already on a game shows up in your list, so nothing you tagged before is lost.
import { getStoreServices } from './collection-store.js?v=353';

const LEGACY = { 'engine-building': 'Engine building', 'deck-builder': 'Deck building', 'drafting': 'Drafting', 'worker-placement': 'Worker placement', 'area-control': 'Area control', 'card-game': 'Card game', 'dice': 'Dice', 'deduction': 'Deduction' };
export const TAG_MAX = 28;          // longest tag name
export const TAG_EXAMPLES = ['Card Game', 'Dice', 'Deck Builder', 'Worker Placement', 'Bluffing', 'Two Player'];

export const tagsState = { tags: [], loaded: false };

function svc() { return getStoreServices(); }
function user() { const s = svc(); const u = s && s.getCurrentUser && s.getCurrentUser(); return u && u.uid ? u : null; }
function localKey() { const u = user(); return 'sk_game_tags_' + (u ? u.uid : 'guest'); }
export const tagKey = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
export function tagLabel(m) { return LEGACY[m] || String(m || '').trim(); }
export function cleanTag(s) { return String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, TAG_MAX); }

function readLocal() { try { const a = JSON.parse(localStorage.getItem(localKey()) || '[]'); return Array.isArray(a) ? a.map(cleanTag).filter(Boolean) : []; } catch { return []; } }
function writeLocal(list) { try { localStorage.setItem(localKey(), JSON.stringify(list)); } catch {} }
function dedupe(list) { const seen = new Set(); return list.map(cleanTag).filter(t => t && !seen.has(tagKey(t)) && seen.add(tagKey(t))); }

export async function loadTags() {
  tagsState.tags = readLocal();
  const u = user(), s = svc(), db = s.getDb && s.getDb();
  if (u && db && s.get && s.ref) {
    try {
      const snap = await s.get(s.ref(db, 'privatePhotos/' + u.uid + '/_tags'));
      const v = snap && snap.exists && snap.exists() ? snap.val() : null;
      if (v) {
        const arr = Array.isArray(v) ? v : Object.values(v);
        tagsState.tags = dedupe(arr.map(x => (x && typeof x === 'object' ? x.name : x)));
        writeLocal(tagsState.tags);
      }
    } catch {}
  }
  tagsState.loaded = true;
  return tagsState.tags;
}
async function store(list) {
  tagsState.tags = dedupe(list);
  writeLocal(tagsState.tags);
  const u = user(), s = svc(), db = s.getDb && s.getDb();
  if (u && db && s.set && s.ref) { try { await s.set(s.ref(db, 'privatePhotos/' + u.uid + '/_tags'), tagsState.tags.length ? tagsState.tags : null); } catch {} }
  try { window.dispatchEvent(new CustomEvent('sk-tags-changed')); } catch {}
}
// Every tag to offer: the ones you made, then any other tag already on one of your games
export function allTags(games) {
  const out = tagsState.tags.slice(), seen = new Set(out.map(tagKey));
  (games || []).forEach(g => (g.mechanics || []).forEach(m => { const l = tagLabel(m); if (l && !seen.has(tagKey(l))) { seen.add(tagKey(l)); out.push(l); } }));
  return out;
}
export function gameHasTag(g, tag) { const k = tagKey(tag); return (g.mechanics || []).some(m => tagKey(tagLabel(m)) === k); }
export async function addTag(name) {
  const t = cleanTag(name);
  if (!t) return null;
  const hit = tagsState.tags.find(x => tagKey(x) === tagKey(t));
  if (hit) return hit;
  await store(tagsState.tags.concat(t));
  return t;
}
export async function removeTag(name) { await store(tagsState.tags.filter(x => tagKey(x) !== tagKey(name))); }
export async function renameTag(from, to) {
  const t = cleanTag(to);
  if (!t) return null;
  const list = tagsState.tags.slice(), i = list.findIndex(x => tagKey(x) === tagKey(from));
  if (i >= 0) list[i] = t; else list.push(t);
  await store(list);
  return t;
}
