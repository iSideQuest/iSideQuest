// free-table.js — the game without turns (v645): Turn Tracking is switched off, everyone plays at once.
// Mockup: Design canvas "SideKick: play without turns, and shared dice", "Turns off: the Table screen".
//
// The room says so: rooms/<code>/features/turns === false (missing = on, as in every older room). main.js keeps every
// phone on the waiting screen then (`turnsOff`), and turn-tracker.js draws it with s.free: nobody's seat is lit, no
// Pass, Skip, Undo or direction. This file has what is only there without turns: nudging anyone, and the buttons
// at the bottom.
//
// NUDGE   tap a player, then Nudge. rooms/<code>/nudgePing/<player> = { by, at }: that player's phone (the host's, for
//         a created player) buzzes and says who it was. Five in a row, then a pause. The totals count for the awards.
import { ref, runTransaction, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { db, featureNudgeEnabled, featureVPEnabled, isHost, localPlayers, myId, roomCode, serverNow } from './main.js';
import { playNudgeSound, soundMode } from './sound.js?v=346';
import { diceRow } from './dice.js';
import { esc, face, ic, who } from './turn-tracker.js';
import { counterTarget } from './counters.js';
import { fitText } from './turn-table.js';

const ROW = 5, PAUSE = 20000; // nudges in a row for the same player, and the rest after that
const I = {
  hand: '<path d="M8.5 13V5.2a1.7 1.7 0 013.4 0V11"/><path d="M11.9 11V9.7a1.6 1.6 0 013.2 0v1.8M15.1 11.5v-.8a1.5 1.5 0 013 0V15c0 3.6-2.2 6-5.6 6-2.6 0-4-1-5.3-3l-2.6-4c-.6-1 .6-2.2 1.7-1.5l2.2 2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>'
};
const draw = () => { if (window.drawTurnTracker) window.drawTurnTracker(); };
const player = id => (localPlayers || []).find(p => p.id === id);
const here = p => p.id === myId || (isHost && p.standin); // plays on this phone
export const canNudge = p => !!(featureNudgeEnabled && p && !here(p));

// ── Who is picked ──
let pick = null;
export const freePicked = () => (pick && canNudge(player(pick)) ? pick : null);
export function freePick(id) { // gives false back when there is nothing to do with them
  if (id && !canNudge(player(id))) { pick = null; return false; }
  pick = pick === id ? null : id;
  return true;
}

// ── Nudging ──
const sent = {}; // player: { n, at, until }
const wait = id => { const s = sent[id]; return s && s.until > performance.now(); };
export async function freeNudge(id) {
  const p = player(id);
  if (!canNudge(p) || !db || !roomCode || wait(id)) return;
  const now = performance.now(), s = sent[id] && now - sent[id].at < PAUSE ? sent[id] : { n: 0 };
  s.n++; s.at = now;
  if (s.n >= ROW) { s.until = now + PAUSE; setTimeout(() => { delete sent[id]; draw(); }, PAUSE + 30); }
  sent[id] = s;
  haptic(10);
  draw();
  const at = 'rooms/' + roomCode;
  try {
    await update(ref(db), { [at + '/nudgePing/' + id]: { by: myId, at: serverNow() } });
    await runTransaction(ref(db, at + '/nudgeTotals/' + id), n => (n || 0) + 1);
    await runTransaction(ref(db, at + '/nudgeSentTotals/' + myId), n => (n || 0) + 1);
  } catch (e) { console.error('[SK] nudge', e); }
}

// Called by main.js with every room update while there are no turns
let code = null, seen = {};
export function freeRoom(room) {
  const pings = room.nudgePing || {}, first = code !== roomCode;
  if (first) { code = roomCode; seen = {}; pick = null; Object.keys(sent).forEach(k => delete sent[k]); }
  Object.keys(pings).forEach(id => {
    const at = Number(pings[id] && pings[id].at) || 0, p = room.players && room.players[id];
    if (!at || seen[id] === at) return;
    seen[id] = at;
    if (!first && p && (id === myId || (isHost && p.standin))) nudged(id, p, room.players[pings[id].by]);
  });
}
let note = null, hide = 0, last = { key: '', n: 0 };
function nudged(id, p, by) {
  const key = id + '|' + (by && by.name), from = (by && by.name) || 'Somebody';
  last = last.key === key && note && note.isConnected ? { key, n: last.n + 1 } : { key, n: 1 };
  haptic([40, 50, 40]);
  if (soundMode !== 'mute') playNudgeSound();
  const root = document.querySelector('#screen-waiting > .tt');
  if (!root) return;
  if (!note) { note = document.createElement('div'); note.className = 'ft-note'; note.setAttribute('role', 'status'); }
  note.innerHTML = (by ? face({ ...by, id: 'x' }) : '') + '<span>' + esc(from) + ' nudged ' + (id === myId ? 'you' : esc(who(p))) + (last.n > 1 ? ' ' + last.n + '×' : '') + '</span>';
  root.appendChild(note);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!calm) {
    note.getAnimations().forEach(a => a.cancel());
    note.animate([{ transform: 'translate(-50%, -30px) scale(0.9)', opacity: 0 }, { transform: 'translate(-50%, 4px) scale(1.04)', opacity: 1, offset: 0.6 }, { transform: 'translate(-50%, 0)' }], { duration: 300, easing: 'ease-out' });
    const box = root.querySelector('.tt-in');
    if (box.animate) box.animate([0, -7, 6, -4, 2, 0].map(x => ({ transform: 'translateX(' + x + 'px)' })), { duration: 320 });
  }
  clearTimeout(hide);
  hide = setTimeout(() => note.remove(), 4000);
}

// ── Pieces for turn-tracker.js ──
function nudgeRow(id, alone) {
  const p = player(id), s = sent[id], rest = wait(id), name = esc(who(p));
  return '<div class="ft-row"><button type="button" class="ft-nudge" data-tt="ft-nudge" data-p="' + esc(id) + '"' + (rest ? ' aria-disabled="true"' : '') + '>' + ic(I.hand) + '<span>' + (rest ? 'Nudged ' + name : 'Nudge ' + name)
    + '<small>' + (rest ? 'Give them a moment' : s && s.n ? 'Nudged ' + s.n + '×' : 'Get their attention') + '</small></span></button>'
    + (alone ? '<button type="button" class="ft-x" data-tt="ft-x" aria-label="Close">' + ic(I.x, 2.6) + '</button>' : '') + '</div>';
}
// The big buttons above the bottom bar: the picked player, or the dice
export const freeAct = () => (freePicked() ? nudgeRow(freePicked(), true) : diceRow());
// Under them. With the counter pad open for a player: Nudge. In Simple: everyone else, to tap
export function freeUp(s) {
  const t = s.cn && counterTarget();
  if (t && canNudge(player(t))) return nudgeRow(t, false);
  if (t || s.tables || !featureNudgeEnabled || (s.cn && s.cn.pad)) return '';
  const list = s.players.filter(canNudge), font = getComputedStyle(document.body).fontFamily;
  return list.length ? '<div class="ft-people" role="group" aria-label="Nudge a player">' + list.map(p => '<button type="button" data-tt="ft-who" data-p="' + esc(p.id) + '" aria-pressed="' + (p.id === freePicked()) + '">' + face(p) + '<b style="font-size:' + fitText(who(p), 64, 13, 11, font) + 'px">' + esc(who(p)) + '</b></button>').join('') + '</div>' : '';
}
// The words in the middle of the table
export function freeTitle(s) {
  const dice = !!diceRow();
  if (dice) return ['Roll the dice', 'Everyone sees them here'];
  if (s.players.some(canNudge)) return ['Tap a player', 'to nudge them'];
  if (featureVPEnabled) return ['Have fun!', 'Scores come at the end'];
  return ['Have fun!', ''];
}
