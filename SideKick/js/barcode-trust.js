// barcode-trust.js — how much SideKick trusts a shared barcode, and the word filter.
// Pure functions only (no Firebase), so they can be tested on their own.
// collection-discovery.js loads the data; library.js and review.js show it.
//
// Firebase data (rules in database.rules.json):
//   barcodeVotes/<code>/<uid> = game id   each player's own answer for a barcode
//   barcodeLocks/<code>       = game id   set by the creator in Review; always wins
//   gameUpcs/<code>           = game id   older first-answer-wins data; counts as
//                                         one vote only while nobody has voted
//   reports/<key>/<uid>       = reason    key 'u~<code>' (a barcode) or 'g~<game id>'
import { CREATOR_UIDS } from './creators.js';

export const CONFIRM_VOTES = 3;        // this many players agree → Confirmed
export const REPORTS_TO_UNCONFIRM = 3; // this many reports → back to "check this"
export const ADDS_TO_SHOW = 3;         // a new player-made game shows in everyone's search after this many players add it
export const DAILY_LIMIT = 60;         // shared answers, reports and new games per account per day

export const REPORT_REASONS = [
  ['game', 'This barcode is a different game'],
  ['edition', 'Different edition or an expansion'],
  ['details', 'Name or details are wrong'],
  ['rude', 'Fake or rude entry'],
];
export const BARCODE_REASONS = ['game', 'edition'];

export function normCode(c) { return String(c || '').replace(/\D/g, '').replace(/^0+/, ''); }
export function reportKey(kind, id) { return (kind === 'barcode' ? 'u~' + normCode(id) : 'g~' + String(id || '')).slice(0, 100); }

// Count the answers for one barcode.
// votes: { uid: gameId } · legacy: gameId or '' · returns [{ id, n, creator }] most votes first
export function tallyVotes(votes, legacy) {
  const counts = new Map(), creator = new Set();
  Object.entries(votes || {}).forEach(([uid, id]) => {
    if (!id) return;
    id = String(id);
    counts.set(id, (counts.get(id) || 0) + 1);
    if (CREATOR_UIDS.includes(uid)) creator.add(id);
  });
  if (!counts.size && legacy) counts.set(String(legacy), 1);
  return [...counts.entries()].map(([id, n]) => ({ id, n, creator: creator.has(id) })).sort((a, b) => b.n - a.n || (b.creator - a.creator));
}

// What one player should see for a barcode.
// d: { votes, legacy, lock, reports (number), mine (game id or '') }
// → null (nobody knows it) or { id, state, confirmed, votes, others, reports }
//   state: 'locked' · 'mine' (you answered) · 'confirmed' · 'split' (players disagree) · 'suggested'
export function barcodeStatus(d) {
  d = d || {};
  const t = tallyVotes(d.votes, d.legacy);
  const total = t.reduce((s, x) => s + x.n, 0);
  const reports = Number(d.reports) || 0;
  if (d.lock) return { id: String(d.lock), state: 'locked', confirmed: true, votes: total, others: 0, reports };
  if (d.mine) return { id: String(d.mine), state: 'mine', confirmed: true, votes: total, others: total - ((t.find(x => x.id === String(d.mine)) || {}).n || 0), reports };
  if (!t.length) return null;
  const top = t[0], others = total - top.n;
  const agreed = top.creator || (top.n >= CONFIRM_VOTES && top.n >= others * 2);
  const confirmed = agreed && reports < REPORTS_TO_UNCONFIRM;
  return { id: top.id, state: confirmed ? 'confirmed' : others ? 'split' : 'suggested', confirmed, votes: top.n, others, reports };
}

// Short line for the "Is this your game?" chip
export function statusLabel(s) {
  if (!s) return '';
  if (s.state === 'split') return 'Players disagree · ' + s.votes + ' of ' + (s.votes + s.others) + ' say this';
  if (s.reports >= REPORTS_TO_UNCONFIRM) return 'Reported by players · please check';
  return 'Suggested by ' + s.votes + (s.votes === 1 ? ' player' : ' players');
}

// Should a player-made game show up in this player's search?
export function communityVisible(c, { approved, adds, uid }) {
  if (!c) return false;
  if (uid && (c.createdBy === uid || (adds && adds[uid]))) return true;
  if (approved) return true;
  return !isFlaggedName(c.name) && Object.keys(adds || {}).length >= ADDS_TO_SHOW;
}

// ── Word filter ──
// Names that match are hidden in Review until you tap Show, and never show in
// anyone's search without your approval. Add words in lower case:
// ANYWHERE matches inside other words too; WHOLE_WORD only on its own (or with an s).
const ANYWHERE = ['fuck', 'bitch', 'asshole', 'whore', 'nigg', 'faggot', 'retard', 'killyourself'];
const WHOLE_WORD = ['shit', 'cunt', 'dick', 'cock', 'pussy', 'bastard', 'slut', 'porn', 'sex', 'nazi', 'hitler', 'rape', 'kys', 'fag'];
// Letters people swap in to get past filters: 5h1t, $hit, f*ck
const LOOKALIKE = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '+': 't', '|': 'i' };
export function isFlaggedName(name) {
  const raw = String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const swapped = raw.replace(/[0134578@$!+|]/g, ch => LOOKALIKE[ch] || ch);
  const words = ' ' + swapped.replace(/[^a-z]+/g, ' ').trim() + ' ';
  const squashed = swapped.replace(/[^a-z]+/g, '');
  // "Essex" and "Dickens" are fine; "f u c k" and "5h1t" are not
  return ANYWHERE.some(w => squashed.includes(w))
    || WHOLE_WORD.some(w => words.includes(' ' + w + ' ') || words.includes(' ' + w + 's '));
}
