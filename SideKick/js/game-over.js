// game-over.js — draws the Game Over screen (v563). Styles: css/game-over.css.
// play-log.js decides what happened (onGameOver) and calls drawGameOver with it;
// timers-ceremony.js opens and closes the screen (showGameOver, roomClosed).
import { avatarHTML } from './avatars-profile.js';
import { isHost, myId, roomCode } from './main.js';
import { keepOfferHTML } from './guest-keep.js';
import { drawAddCard } from './add-home.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = id => document.getElementById(id);
const goodColor = c => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#7c5cbf');

function face(p, size) {
  return '<span class="go-face" aria-hidden="true" style="--sz:' + size + 'px;--ring:' + goodColor(p.color) + '">' + avatarHTML(esc(p.avatar || ''), size - 8) + '</span>';
}
const facesRow = (list, size) => '<span class="go-faces">' + list.slice(0, 8).map(p => face(p, size)).join('') + '</span>';
const cup = metal => (window.trophyArt ? '<span class="go-cup">' + window.trophyArt('cup', metal) + '</span>' : '');
function names(list) {
  const n = list.map(p => p.name || 'Player');
  return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' & ' + n[n.length - 1];
}
function length(from, to) {
  const m = from && to ? Math.round((to - from) / 60000) : 0;
  return m >= 3 && m <= 600 ? (m >= 60 ? Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '') : m + 'm') : '';
}
// Only touch the page when something changed, so nothing flickers on room updates
function put(id, html) { const el = $(id); if (el && el._go !== html) { el._go = html; el.innerHTML = html; } }

// players: in turn order. ask: the host still has to pick the winner.
// scored: ids of who won on Victory Points when no game was picked, so there is no result (v616)
export function drawGameOver(room, players, ask, scored = []) {
  const r = room.result, game = room.boardGame && room.boardGame.name, vp = room.vpScores || {};
  const won = r && r.outcome === 'win' ? players.filter(p => (r.winners || []).includes(p.id)) : r ? [] : players.filter(p => scored.includes(p.id));
  // A winner who has already left the room is only in the result
  const gone = r && r.outcome === 'win' ? (r.winners || []).filter(id => !players.some(p => p.id === id)).map(id => (r.players || {})[id]).filter(Boolean) : [];
  const winners = won.concat(gone);
  let art = '', title = 'Game <em>Over</em>', sub = 'Great game, everyone!';
  if (winners.length) {
    art = facesRow(winners, winners.length === 1 ? 124 : winners.length === 2 ? 96 : 72);
    title = esc(names(winners)) + ' <em>' + (winners.length > 1 ? 'win!' : 'wins!') + '</em>';
    sub = '';
  } else if (r && r.outcome === 'coop-won') {
    art = facesRow(players, players.length > 4 ? 60 : 76); title = 'Everyone <em>wins!</em>'; sub = 'You beat the game together.';
  } else if (r && r.outcome === 'coop-lost') {
    art = facesRow(players, players.length > 4 ? 60 : 76); title = 'The game <em>wins</em>'; sub = 'You’ll get it next time.';
  } else if (ask) {
    title = 'Who <em>won?</em>'; sub = '';
  } else {
    art = cup('gold');
    if (game && !r) sub = 'The host is picking the winner…';
  }
  const time = length(room.startedAt, r && r.endedAt);
  put('awards-gameover-icon', art);
  put('awards-gameover-title-text', title);
  put('awards-gameover-sub-text', esc(sub));
  put('go-meta', game ? esc(game) + (time ? ' · ' + time : '') : '');

  // Final scores, when Victory Points was on
  const low = !!(room.features && room.features.vpHighestWins === false);
  const board = Object.keys(vp).length ? players.slice().sort((a, b) => ((Number(vp[b.id]) || 0) - (Number(vp[a.id]) || 0)) * (low ? -1 : 1)) : [];
  put('go-scores', board.map(p => '<div' + (winners.some(w => w.id === p.id) ? ' class="top"' : '') + '>' + face(p, 36) + '<span>' + esc(p.name || 'Player') + '</span><b>' + (Number(vp[p.id]) || 0) + '</b></div>').join(''));

  // No account: a card that offers one (guest-keep.js)
  let keep = $('go-keep');
  if (!keep && $('go-scores')) { keep = document.createElement('div'); keep.id = 'go-keep'; $('go-scores').after(keep); }
  const offer = ask ? '' : keepOfferHTML(room);
  put('go-keep', offer);
  // The host: put SideKick on the home screen (add-home.js). One card at a time
  drawAddCard(isHost && !ask && !offer, 'r' + (room.startedAt || 0) + '_' + roomCode);

  // Guests can go once their copy of the game is saved; before that, going home would lose it
  const saved = !game || !!r;
  showButtons(saved, players.some(p => p.id !== myId && !p.standin));
}
export function pickerHTML(players) {
  return '<div class="go-pick">' + players.map(p => '<button type="button" data-win="' + esc(p.id) + '" style="--ring:' + goodColor(p.color) + '">' + face(p, 54) + '<span>' + esc(p.name || 'Player') + '</span></button>').join('') + '</div>'
    + '<div class="go-other"><button type="button" data-win="@coop-won">We all won</button><button type="button" data-win="@coop-lost">We all lost</button><button type="button" data-win="@none">Skip</button></div>';
}

// Back to an empty Game Over (a new game ended, or there is no game to record)
export function resetGameOver() {
  put('awards-gameover-icon', cup('gold'));
  put('awards-gameover-title-text', 'Game <em>Over</em>');
  put('awards-gameover-sub-text', 'Great game, everyone!');
  put('go-meta', ''); put('go-scores', ''); put('go-keep', '');
  drawAddCard(false, '');
  const box = $('pl-gameover'); if (box) box.innerHTML = '';
  showButtons(false, false);
}
function showButtons(canLeave, others) {
  const host = $('awards-host-options'), guest = $('awards-wait-msg'), note = $('go-host-note');
  if (host) host.style.display = isHost ? '' : 'none';
  if (guest) guest.style.display = isHost ? 'none' : '';
  if (note) note.hidden = !others;
  const home = $('go-guest-home');
  if (home) home.hidden = !canLeave;
  const text = $('go-guest-text');
  if (text) text.textContent = 'Waiting for the host…';
}
// The host went home while this phone is still looking at the result
export function gameOverRoomGone() {
  const text = $('go-guest-text'), home = $('go-guest-home'), sub = $('awards-gameover-sub-text');
  if (text) text.textContent = 'The host has gone home.';
  if (home) home.hidden = false;
  if (sub && /picking the winner/.test(sub.textContent)) put('awards-gameover-sub-text', 'Great game, everyone!');
}
