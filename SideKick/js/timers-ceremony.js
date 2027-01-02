// timers-ceremony.js — Turn/round/game timers, end game, awards ceremony
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { leaveHostRole } from './host-handoff.js';
import { playBuzzerSound, releaseWakeLock, resetOrientation } from './sound.js?v=346';
import { get, ref, remove, set, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { updateFeaturesSummary } from './room-settings.js';
import { speakText, startFireworks, stopFireworks } from './effects.js';
import { avatarHTML } from './avatars-profile.js';
import { buildOrderedPlayers } from './lobby-render.js';
import { cleanupListeners } from './scrollbars.js';
import { drawTimes } from './turn-tracker.js';
import { gameOverRoomGone, resetGameOver } from './game-over.js';
import { runVPCeremonyAsHost } from './victory-points.js';
import { finishUnrecorded, startUpdates } from './play-log.js';
import { ceremonyAborted, clearSession, currentUser, db, esc, featureAwardsEnabled, featureNudgeEnabled, featureRoundsEnabled, featureTimersEnabled, featureVPEnabled, isHost, lastActivePlayerId, localPlayers, myId, roomCode, serverNow, set_ceremonyAborted, set_featureAwardsEnabled, set_featureNudgeEnabled, set_featureTimersEnabled, set_lastActivePlayerId, set_myId, set_roomCode, showScreen, timerCfg } from './main.js';

// Timer runtime state (all in seconds)
export let timerTurn = 0;       // current turn elapsed
export let timerRound = 0;      // current round elapsed
let timerGame = 0;       // entire game elapsed
let timerCountdown = 0;  // seconds remaining
let timerInterval = null;
let timerIsActive = false; // true only when this device is the active player
// ── TIMER FEATURE ─────────────────────────────

// Toggle handlers
window.onTimersToggle = function(checked) {
  set_featureTimersEnabled(checked);
  const editBtn = document.getElementById('timers-edit-btn');
  if (editBtn) editBtn.classList.toggle('visible', checked);
  if (checked) openFeatureSettings('timers');
  updateFeaturesSummary();
};
window.onCountdownToggle = function(checked) {
  document.getElementById('countdown-inputs').style.display = checked ? 'flex' : 'none';
};

// Format seconds ▶ MM:SS
function fmtTime(s) {
  s = Math.max(0, Math.round(s));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
}

// Start the tick interval on the active player's device
function startTimerTick(isActive) {
  stopTimerTick();
  timerIsActive = isActive;
  if (!featureTimersEnabled) return;
  timerInterval = setInterval(() => {
    if (timerCfg.turn)  timerTurn++;
    if (timerCfg.round) timerRound++;
    if (timerCfg.game)  timerGame++;
    if (timerCfg.countdown) { // every phone counts down; only the active player's phone buzzes
      timerCountdown = Math.max(0, timerCountdown - 1);
      if (timerCountdown === 0 && timerIsActive) playBuzzerSound();
    }
    renderTimers();
    // Active player pushes their current turn time to Firebase every 5s
    if (isActive && timerCfg.turn && timerTurn % 5 === 0 && db && roomCode) {
      update(ref(db, `rooms/${roomCode}`), { timerRound, timerGame });
    }
  }, 1000);
}

export function stopTimerTick() {
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
}

// Called when turn changes — save this player's turn time, reset turn clock
export async function commitTurnTime(playerId, elapsed) {
  if (!db || !roomCode || !featureTimersEnabled || !timerCfg.turn) return;
  const snap = await get(ref(db, `rooms/${roomCode}/playerTimes/${playerId}`));
  const prev = snap.exists() ? (snap.val() || 0) : 0;
  await update(ref(db, `rooms/${roomCode}`), {
    [`playerTimes/${playerId}`]: prev + elapsed,
    timerRound,
    timerGame
  });
}

// Turn times for the awards when the Timers feature is off (v581). rooms/<code>/turnClock
// says whose turn started when; passing adds that turn to playerTimes. A turn that moved
// some other way (kick, leave) isn't counted, because turnClock.id no longer matches.
// Returns the changes to save along with the pass.
export function turnTimeUpdates(room, doneId, nextId) {
  const f = (room && room.features) || {};
  if (!f.awards || f.turns === false || (f.timers && f.timerTurnOn)) return {};
  const now = serverNow(), clock = room.turnClock, u = { turnClock: nextId ? { id: nextId, at: now } : null };
  if (doneId && clock && clock.id === doneId && clock.at) {
    u['playerTimes/' + doneId] = ((room.playerTimes || {})[doneId] || 0) + Math.max(0, Math.round((now - clock.at) / 1000));
  }
  return u;
}
// The host ended the game: count the turn that was still going
async function stopTurnClock() {
  try {
    const s = await get(ref(db, `rooms/${roomCode}`)), room = s.val();
    if (!room) return;
    const active = buildOrderedPlayers(room.players || {})[room.activePlayerIndex || 0];
    const u = turnTimeUpdates(room, active && active.id, null);
    if (Object.keys(u).length) await update(ref(db, `rooms/${roomCode}`), u);
  } catch {}
}

// Called when a new turn starts — reset turn/countdown clocks, load round/game from Firebase
export function initTimersForTurn(room, isActive) {
  if (!featureTimersEnabled) return;
  timerTurn = 0;
  timerCountdown = timerCfg.countdownSecs;
  timerRound = room.timerRound || 0;
  timerGame  = room.timerGame  || 0;
  startTimerTick(isActive);
  renderTimers();
}

// Called by host when End Round fires — reset round timer in Firebase
async function resetRoundTimer() {
  timerRound = 0;
  if (db && roomCode) await update(ref(db, `rooms/${roomCode}`), { timerRound: 0 });
  renderTimers();
}

// The timers to show, for the turn screens (turn-tracker.js); null = switched off or hidden
export function timerValues() {
  const on = (key, v) => featureTimersEnabled && timerCfg[key] && timerCfg[key + 'Visible'] ? Math.max(0, Math.round(v)) : null;
  return { turn: on('turn', timerTurn), round: on('round', timerRound), game: on('game', timerGame), countdown: on('countdown', timerCountdown), countdownSecs: timerCfg.countdownSecs };
}

// Render all timer pills into both screens
export function renderTimers() {
  try { drawTimes(); } catch (e) { console.error('[SK] turn tracker timers', e); }
  const slots = [
    { key: 'turn',      label: '🙋',  value: fmtTime(timerTurn),      visible: timerCfg.turnVisible,      enabled: timerCfg.turn      },
    { key: 'round',     label: '🔁',  value: fmtTime(timerRound),     visible: timerCfg.roundVisible,     enabled: timerCfg.round     },
    { key: 'game',      label: '🎮',  value: fmtTime(timerGame),      visible: timerCfg.gameVisible,      enabled: timerCfg.game      },
    { key: 'countdown', label: '⏳',  value: fmtTime(timerCountdown), visible: timerCfg.countdownVisible, enabled: timerCfg.countdown  },
  ];

  ['active','wait'].forEach(screen => {
    slots.forEach(slot => {
      const row = document.getElementById(`timer-row-${slot.key}-${screen}`);
      if (!row) return;
      if (!featureTimersEnabled || !slot.enabled || !slot.visible) {
        row.innerHTML = '';
        return;
      }
      const warning = slot.key === 'countdown' && timerCountdown <= 10 && timerCountdown > 0;
      row.innerHTML = `<div class="timer-pill${warning ? ' countdown-warning' : ''}">
        <span class="timer-pill-label">${slot.label}</span>${slot.value}
      </div>`;
    });
  });
}

// Sync non-active devices' round/game timers from Firebase (they don't tick locally)
export function syncTimersFromRoom(room) {
  if (!featureTimersEnabled) return;
  timerRound = room.timerRound || 0;
  timerGame  = room.timerGame  || 0;
  renderTimers();
}


export async function triggerEndGame() {
  if (!db || !roomCode) return;
  await stopTurnClock();

  // If both Rounds and VP are enabled, compute totals from per-round scores
  if (featureVPEnabled && featureRoundsEnabled) {
    const snap = await get(ref(db, `rooms/${roomCode}`));
    const room = snap.val() || {};
    const roundScores = room.vpRoundScores || {};
    // Include any scores from the current round if we're mid-collection
    const finalScores = {};
    localPlayers.forEach(p => { finalScores[p.id] = 0; });
    Object.values(roundScores).forEach(roundData => {
      Object.entries(roundData).forEach(([pid, score]) => {
        if (finalScores[pid] == null) finalScores[pid] = 0;
        finalScores[pid] += (parseInt(score) || 0);
      });
    });
    // Also include vpRoundDraft if players submitted for current round but didn't advance yet
    const draft = room.vpRoundDraft || {};
    if (room.vpRoundReady) {
      Object.entries(room.vpRoundReady).forEach(([pid, ready]) => {
        if (ready && draft[pid] != null) {
          finalScores[pid] = (finalScores[pid] || 0) + (parseInt(draft[pid]) || 0);
        }
      });
    }

    const updates = {};
    updates[`rooms/${roomCode}/vpScores`] = finalScores;
    updates[`rooms/${roomCode}/vpReady`] = null;
    updates[`rooms/${roomCode}/vpRoundScores`] = null;
    updates[`rooms/${roomCode}/vpRoundReady`] = null;
    updates[`rooms/${roomCode}/vpRoundDraft`] = null;

    if (featureAwardsEnabled) {
      updates[`rooms/${roomCode}/status`] = 'ceremony';
      updates[`rooms/${roomCode}/ceremonyStep`] = 'standby';
      await update(ref(db), updates);
      runCeremonyAsHost();
    } else {
      updates[`rooms/${roomCode}/status`] = 'vp-ceremony';
      updates[`rooms/${roomCode}/vpCeremonyStep`] = 'standby';
      await update(ref(db), updates);
      runVPCeremonyAsHost();
    }
    return;
  }

  if (featureVPEnabled) {
    // Push vp-entry status — all players see the score entry overlay
    await update(ref(db, `rooms/${roomCode}`), { status: 'vp-entry', vpScores: null, vpReady: null });
  } else if (featureAwardsEnabled) {
    await update(ref(db, `rooms/${roomCode}`), { status: 'ceremony', ceremonyStep: 'standby' });
    runCeremonyAsHost();
  } else {
    await update(ref(db, `rooms/${roomCode}`), { status: 'gameover' });
    showGameOver();
  }
}

// Host runs the ceremony timeline and pushes state to Firebase
export async function runCeremonyAsHost() {
  if (!db || !roomCode) return;
  set_ceremonyAborted(false);
  const snap = await get(ref(db, `rooms/${roomCode}`));
  if (!snap.exists()) return;
  const room = snap.val();

  const players = buildOrderedPlayers(room.players || {});
  const nudgeTotals = room.nudgeTotals || {};
  const vpScores = room.vpScores || {};

  // Read features fresh from room — don't rely on local state
  const roomFeatures = room.features || {};
  const nudgeOn  = !!roomFeatures.nudge;
  const vpOn     = !!roomFeatures.victoryPoints;

  // Build award list
  const awards = [];

  // Victory Points award (first, if enabled)
  if (vpOn && Object.keys(vpScores).length > 0) {
    const byVP = players
      .map(p => ({ ...p, vp: vpScores[p.id] ?? 0 }))
      .sort((a, b) => b.vp - a.vp);
    if (byVP.length > 0) {
      const winner = byVP[0];
      awards.push({
        key: 'most-vp',
        category: 'Most Victory Points',
        trophy: '🏅',
        winner,
        stat: `${winner.vp} point${winner.vp !== 1 ? 's' : ''}`,
        customSpeech: `The player with the most Victory Points is...`
      });
    }
  }

  if (nudgeOn) {
    // Award: Most Nudged (most nudges received)
    const nudgeTotals = room.nudgeTotals || {};
    const byMostNudged = players
      .map(p => ({ ...p, total: nudgeTotals[p.id] || 0 }))
      .sort((a, b) => b.total - a.total);
    // v579: nobody was nudged, so there is no most or least nudged player
    const anyNudges = byMostNudged.some(p => p.total > 0);

    if (anyNudges) {
      const winner = byMostNudged[0];
      awards.push({
        key: 'most-nudged',
        category: 'Most Nudged Player',
        trophy: '👉',
        winner,
        stat: `${winner.total} nudge${winner.total !== 1 ? 's' : ''} received`
      });
    }

    // Award: Least Nudged (fewest received — zero qualifies)
    const byLeastNudged = [...byMostNudged].reverse();
    if (anyNudges) {
      const winner = byLeastNudged[0];
      awards.push({
        key: 'least-nudged',
        category: 'Least Nudged Player',
        trophy: '😇',
        winner,
        stat: winner.total === 0 ? 'Never nudged!' : `Only ${winner.total} nudge${winner.total !== 1 ? 's' : ''} received`
      });
    }

    // Award: Most Nudges Sent (the nudger)
    const nudgeSent = room.nudgeSentTotals || {};
    const bySent = players
      .map(p => ({ ...p, sent: nudgeSent[p.id] || 0 }))
      .filter(p => p.sent > 0)
      .sort((a, b) => b.sent - a.sent);
    if (bySent.length > 0) {
      const winner = bySent[0];
      awards.push({
        key: 'most-sent',
        category: 'Most Nudges Sent',
        trophy: '👊',
        winner,
        stat: `${winner.sent} nudge${winner.sent !== 1 ? 's' : ''} sent`
      });
    }
  }

  {
    const playerTimes = room.playerTimes || {};
    const byTime = players
      .map(p => ({ ...p, secs: playerTimes[p.id] || 0 }))
      .filter(p => p.secs > 0)
      .sort((a, b) => b.secs - a.secs);

    // Slowest and fastest need two different times to compare
    if (byTime.length > 1 && byTime[0].secs > byTime[byTime.length - 1].secs) {
      // Least time taken (fastest)
      const fastest = byTime[byTime.length - 1];
      awards.push({
        key: 'least-time',
        category: 'Least Time Taken',
        trophy: '⚡',
        winner: fastest,
        stat: `${fmtTime(fastest.secs)} total turn time`
      });

      // Most time taken (slowest)
      const slowest = byTime[0];
      awards.push({
        key: 'most-time',
        category: 'Most Time Taken',
        trophy: '🐢',
        winner: slowest,
        stat: `${fmtTime(slowest.secs)} total turn time`
      });
    }
  }

  // Present each award
  for (const award of awards) {
    if (ceremonyAborted) return;
    await presentAward(award);
    if (ceremonyAborted) return;
  }

  // All done — push gameover
  await update(ref(db, `rooms/${roomCode}`), { status: 'gameover', ceremonyStep: 'gameover' });
}

// Sleep that resolves early if ceremonyAborted is set (polls every 200ms)
export function sleepAbortable(ms) {
  return new Promise(resolve => {
    const end = Date.now() + ms;
    const check = () => {
      if (ceremonyAborted || Date.now() >= end) resolve();
      else setTimeout(check, 200);
    };
    setTimeout(check, 200);
  });
}

// Host can skip remaining awards — aborts loop and sends everyone to game-over
window.skipAwards = async function() {
  if (!db || !roomCode || !isHost) return;
  set_ceremonyAborted(true);
  window.speechSynthesis && window.speechSynthesis.cancel();
  stopFireworks();
  await update(ref(db, `rooms/${roomCode}`), { status: 'gameover', ceremonyStep: 'gameover' });
};

async function presentAward(award) {
  if (!db || !roomCode) return;

  await update(ref(db, `rooms/${roomCode}`), {
    ceremonyStep: 'announcing',
    ceremonyAward: {
      key: award.key,
      category: award.category,
      trophy: award.trophy,
      winnerId: award.winner.id,
      winnerName: award.winner.name,
      winnerColor: award.winner.color || '#7c3aed',
      stat: award.stat
    }
  });

  speakText(award.customSpeech || `The achievement award for ${award.category} goes to...`);
  await sleepAbortable(4500);
  if (ceremonyAborted) return;

  // The winner's phone goes off alone, then everyone sees who it was (v580)
  await update(ref(db, `rooms/${roomCode}`), { ceremonyStep: 'reveal' });
  await sleepAbortable(SOLO_MS);
  if (ceremonyAborted) return;
  await update(ref(db, `rooms/${roomCode}`), { ceremonyStep: 'reveal-all' });
  speakText(award.winner.name);
  await sleepAbortable(3500);
  if (ceremonyAborted) return;

  await update(ref(db, `rooms/${roomCode}`), { ceremonyStep: 'standby', ceremonyAward: null });
  await sleepAbortable(1500);
}

// All devices react to ceremony state from Firebase
export function handleCeremonyState(room) {
  const step = room.ceremonyStep || 'standby';
  const award = room.ceremonyAward || null;

  if (step === 'gameover') {
    hideAllAwardOverlays();
    showGameOver();
    return;
  }

  if (step === 'standby' || step === 'announcing') {
    hideAllAwardOverlays();
    showStandby();
    return;
  }

  if (step === 'reveal-all' && award) {
    if (winnerShowsHere(room, award.winnerId)) {
      // Already going off: leave the confetti alone. A phone that just reopened starts it.
      if (document.getElementById('awards-reveal').classList.contains('show')) return;
      hideAllAwardOverlays();
      showWinnerReveal(award, room);
      return;
    }
    const art = window.trophyForReveal ? window.trophyForReveal(award, false, true) : null;
    showWinnerToEveryone(room, { id: award.winnerId, name: award.winnerName, color: award.winnerColor }, award.category, award.stat, art && art.svg);
    return;
  }

  if (step === 'reveal' && award) {
    hideAllAwardOverlays();

    if (winnerShowsHere(room, award.winnerId)) {
      showWinnerReveal(award, room);
    } else {
      showStandby();
    }
  }
}

// How long the winner's phone is the only one lit
export const SOLO_MS = 2200;

// Every other phone, once the winner's has had its moment: face, name and what they won.
// Uses #vp-reveal-spectator for Victory Points and for awards. No confetti, that stays
// with the winner. Styles: .wv-* in css/game-over.css.
export function showWinnerToEveryone(room, winner, label, stat, art) {
  const el = document.getElementById('vp-reveal-spectator');
  if (!el) return;
  const key = label + '|' + winner.id;
  // Room updates call this again while it is on screen: don't restart the animation
  if (el.classList.contains('show') && el.dataset.key === key) return;
  hideAllAwardOverlays();
  el.dataset.key = key;
  const p = (room && room.players && room.players[winner.id]) || {};
  const color = [p.color, winner.color].find(c => /^#[0-9a-f]{3,8}$/i.test(c || '')) || '#7c5cbf';
  el.style.setProperty('--ring', color);
  const inner = el.querySelector('.vp-spec-inner');
  inner.innerHTML = '<div class="wv-label">' + esc(label) + '</div>'
    + '<div class="wv-face" aria-hidden="true">' + avatarHTML(esc(p.avatar || ''), 132) + (art ? '<span class="wv-art">' + art + '</span>' : '') + '</div>'
    + '<div class="wv-name" role="status">' + esc(p.name || winner.name || 'Player') + '</div>'
    + (stat ? '<div class="wv-stat">' + esc(stat) + '</div>' : '');
  el.classList.add('show');
}

// The reveal lights up one phone: the winner's. A created player has no phone, so
// theirs is the host's, the one they play on (v579; before, every phone stayed black).
export function winnerShowsHere(room, winnerId) {
  if (!winnerId) return false;
  if (winnerId === myId) return true;
  const p = room && room.players && room.players[winnerId];
  return !!(isHost && p && p.standin);
}

export function hideAllAwardOverlays() {
  document.getElementById('awards-standby').classList.remove('show');
  document.getElementById('awards-reveal').classList.remove('show');
  document.getElementById('awards-gameover').classList.remove('show');
  const vpOv = document.getElementById('vp-overlay');
  if (vpOv) vpOv.classList.remove('show');
  const vpStandby = document.getElementById('vp-standby');
  if (vpStandby) vpStandby.classList.remove('show');
  const vpWinner = document.getElementById('vp-reveal-winner');
  if (vpWinner) vpWinner.classList.remove('show');
  const vpSpectator = document.getElementById('vp-reveal-spectator');
  if (vpSpectator) vpSpectator.classList.remove('show');
  const vpRankings = document.getElementById('vp-rankings');
  if (vpRankings) vpRankings.classList.remove('show');
  // Remove non-winner blackout from whatever screen is active
  const sa = document.querySelector('.screen.active');
  if (sa) {
    sa.classList.remove('vp-ceremony-blackout');
    sa.style.zIndex = '';
    sa.style.background = '';
    sa.querySelectorAll(':scope > *').forEach(ch => {
      ch.style.removeProperty('display');
      ch.style.removeProperty('visibility');
      ch.style.removeProperty('opacity');
    });
  }
  // Also clean up any screen-active that might have blackout (in case it became active)
  const saFixed = document.getElementById('screen-active');
  if (saFixed && saFixed !== sa) {
    saFixed.classList.remove('vp-ceremony-blackout');
    saFixed.style.zIndex = '';
    saFixed.style.background = '';
    saFixed.querySelectorAll(':scope > *').forEach(ch => {
      ch.style.removeProperty('display');
      ch.style.removeProperty('visibility');
      ch.style.removeProperty('opacity');
    });
  }
  // Remove full-screen blackout cover
  const cover = document.getElementById('vp-blackout-cover');
  if (cover) cover.remove();
  stopFireworks();
}

function showWinnerReveal(award, room) {
  let isNew = false;
  const mine = award.winnerId === myId; // a created player's award is shown here but never saved to the host's account
  try {
    // Signed out: trophies wait on this phone in case they make an account (guest-keep.js)
    const guest = mine && !currentUser;
    const uid = guest ? 'guest' : mine ? currentUser?.uid || '' : '';
    if (uid) {
      const key = 'sk_awards_' + uid;
      const list = JSON.parse(localStorage.getItem(key) || '[]');
      // Any change in the room calls this again while the award is on screen, and so
      // does reopening the app: one win is saved once. `play` is the id the game gets
      // in play history, so the Display Case can show what was played and with whom.
      const now = Date.now();
      const play = room && room.startedAt ? 'r' + room.startedAt + '_' + roomCode : null;
      isNew = !list.some(a => a && a.key === award.key && (play && a.play ? a.play === play : now - (a.date || 0) < 60000));
      if (isNew) {
        const rec = { key: award.key, category: award.category, trophy: award.trophy, stat: award.stat, date: now };
        if (play) rec.play = play;
        if (guest) { rec.name = award.winnerName; if (list.length > 60) list.splice(0, list.length - 60); }
        if (room && room.boardGame && room.boardGame.name) rec.game = room.boardGame.name;
        list.push(rec);
        localStorage.setItem(key, JSON.stringify(list));
        // Sync to Firebase
        if (db && !guest) set(ref(db, `users/${uid}/awards`), list).catch(() => {});
      }
    }
  } catch {}
  const reveal = document.getElementById('awards-reveal');
  document.getElementById('awards-category-label').textContent = award.category;
  // The drawn trophy and its level (display-case.js); the emoji if that isn't there
  const trophyEl = document.getElementById('awards-trophy');
  const art = window.trophyForReveal ? window.trophyForReveal(award, isNew, !mine) : null;
  if (art) trophyEl.innerHTML = art.svg; else trophyEl.textContent = award.trophy;
  document.getElementById('awards-winner-name').textContent = award.winnerName;
  document.getElementById('awards-winner-name').style.color = award.winnerColor;
  document.getElementById('awards-winner-stat').textContent = award.stat;
  let lineEl = document.getElementById('awards-trophy-line');
  if (!lineEl) {
    lineEl = document.createElement('div');
    lineEl.id = 'awards-trophy-line';
    lineEl.className = 'awards-trophy-line';
    document.getElementById('awards-winner-stat').after(lineEl);
  }
  if (isNew || !art || !reveal.dataset.line || reveal.dataset.key !== award.key + award.winnerId) reveal.dataset.line = art ? art.line : '';
  reveal.dataset.key = award.key + award.winnerId;
  lineEl.textContent = reveal.dataset.line;
  reveal.classList.add('show');
  startFireworks(award.winnerColor);
}

export function showGameOver() {
  const el = document.getElementById('awards-gameover');
  const open = el.classList.contains('show');
  hideAllAwardOverlays();
  // Who won, scores and buttons are drawn by onGameOver (play-log.js) on every room
  // update; start from an empty screen only when it opens, so it doesn't flicker.
  if (!open) resetGameOver();
  el.classList.add('show');
}

// The room no longer exists: the host went home, or ended the game. Called on every
// phone in it. There is no "Room Closed" screen: whoever is looking at the result keeps
// it and gets a Go Back To Home button, everyone else goes straight home.
window.roomClosed = function() {
  leaveHostRole();
  cleanupListeners();
  if (!roomCode) return; // this phone closed it
  clearSession(); // reopening the app must not look for this room
  const over = document.getElementById('awards-gameover'), buzz = document.getElementById('buzz-complete');
  if (!isHost && over && over.classList.contains('show')) { gameOverRoomGone(); return; }
  if (!isHost && buzz && buzz.classList.contains('show')) {
    document.getElementById('buzz-guest-text').textContent = 'The host has gone home.';
    document.getElementById('buzz-guest-home').hidden = false;
    return;
  }
  const guest = !isHost;
  window.endGameFinal();
  if (guest && window.showToast) window.showToast('The host ended the game');
};

// Guests: Go Back To Home on the Game Over screen. If the room is still open, the
// others can play on without this player.
window.leaveGameOver = async function() {
  let there = false;
  try { there = (await get(ref(db, `rooms/${roomCode}/status`))).exists(); } catch {}
  // Game Over stays up until Home is showing, or the old turn screen flashes by
  if (there) { stopFireworks(); await window.leaveRoom(); hideAllAwardOverlays(); }
  else window.endGameFinal();
};

// Also set standby text dynamically at ceremony start to avoid SW cache issues
function showStandby() {
  const el = document.getElementById('awards-standby-text');
  if (el) el.textContent = 'Achievement Awards';
  const skipBtn = document.getElementById('awards-skip-btn');
  if (skipBtn) skipBtn.style.display = isHost ? 'block' : 'none';
  document.getElementById('awards-standby').classList.add('show');
}

// Play Again — resets nudge stats, keeps players & order, goes back to playing
window.playAgain = async function() {
  if (!db || !roomCode || !isHost) return;
  await finishUnrecorded(); // play history: log the game even if no winner was picked
  hideAllAwardOverlays();
  stopFireworks();
  window.speechSynthesis && window.speechSynthesis.cancel();

  // Reset nudge stats, ceremony state, push back to playing
  const snap = await get(ref(db, `rooms/${roomCode}`));
  if (!snap.exists()) return;
  const room = snap.val();
  const players = buildOrderedPlayers(room.players || {});

  const updates = {};
  updates[`rooms/${roomCode}/status`] = 'playing';
  updates[`rooms/${roomCode}/activePlayerIndex`] = 0;
  updates[`rooms/${roomCode}/currentRound`] = 1;
  updates[`rooms/${roomCode}/previousPlayerId`] = null;
  updates[`rooms/${roomCode}/previousPlayerIndex`] = null;
  updates[`rooms/${roomCode}/nudges`] = null;
  updates[`rooms/${roomCode}/nudgeTotals`] = null;
  updates[`rooms/${roomCode}/nudgeSentTotals`] = null;
  updates[`rooms/${roomCode}/playerTimes`] = null;
  updates[`rooms/${roomCode}/turnClock`] = players[0] ? { id: players[0].id, at: serverNow() } : null;
  updates[`rooms/${roomCode}/vpScores`] = null;
  updates[`rooms/${roomCode}/vpReady`] = null;
  updates[`rooms/${roomCode}/vpRoundScores`] = null;
  updates[`rooms/${roomCode}/vpRoundReady`] = null;
  updates[`rooms/${roomCode}/vpRoundDraft`] = null;
  updates[`rooms/${roomCode}/timerRound`] = 0;
  updates[`rooms/${roomCode}/timerGame`] = 0;
  updates[`rooms/${roomCode}/ceremonyStep`] = null;
  updates[`rooms/${roomCode}/ceremonyAward`] = null;
  Object.assign(updates, startUpdates(roomCode)); // play history: the next game gets its own start time

  // Reset speed round buzz state so scores don't carry over
  const roomFeatures = room.features || {};
  if (roomFeatures.turnMode === 'speedRound') {
    updates[`rooms/${roomCode}/buzz/phase`] = 'waiting';
    updates[`rooms/${roomCode}/buzz/currentRound`] = 1;
    updates[`rooms/${roomCode}/buzz/scores`] = {};
    updates[`rooms/${roomCode}/buzz/winner`] = null;
    updates[`rooms/${roomCode}/buzz/tapOrder`] = {};
    updates[`rooms/${roomCode}/buzz/dtlIndex`] = 0;
    updates[`rooms/${roomCode}/buzz/roundStartTime`] = serverNow();
  }

  await update(ref(db), updates);

  set_lastActivePlayerId(null);
};

// Close Room — deletes room, everyone goes to game over then home
let closing = false;
window.closeRoomFinal = async function() {
  if (!db || !roomCode || !isHost || closing) return;
  closing = true;
  const btns = [...document.querySelectorAll('#awards-host-options button, #buzz-complete-host-btns button')];
  btns.forEach(b => { b.disabled = true; });
  try { await closeRoomNow(); } finally { closing = false; btns.forEach(b => { b.disabled = false; }); }
};
async function closeRoomNow() {
  // Play history: log the game if no winner was picked, and give phones a moment to save it
  try { const s = await get(ref(db, `rooms/${roomCode}/result`)); if (!s.exists()) { await finishUnrecorded(); await new Promise(r => setTimeout(r, 800)); } } catch {}
  const code = roomCode;
  stopFireworks();
  window.speechSynthesis && window.speechSynthesis.cancel();
  leaveHostRole(); // before the room goes, so this phone can't mark it "host away" later
  cleanupListeners(); // and stop listening, or this phone hears its own room close
  set_lastActivePlayerId(null);
  set_featureAwardsEnabled(false);
  set_featureNudgeEnabled(false);
  set_roomCode(null); set_myId(null);
  clearSession();
  releaseWakeLock();
  resetOrientation();
  countRoom();
  // Home first, then the room: waiting for the database in between let the old turn
  // screen show for a moment under the closed Game Over screen (fixed in v566)
  hideBuzzComplete();
  hideAllAwardOverlays();
  showScreen('home');
  try {
    // Push a 'closed' status so non-hosts know to go home
    await update(ref(db, `rooms/${code}`), { status: 'closed' });
    await remove(ref(db, `rooms/${code}`));
  } catch (e) { console.error('[SK] close room', e); }
}
function hideBuzzComplete() { const b = document.getElementById('buzz-complete'); if (b) b.classList.remove('show'); const h = document.getElementById('buzz-guest-home'); if (h) h.hidden = true; }

// Rooms finished on this phone (synced with the profile)
function countRoom() {
  try {
    const prevHosted = parseInt(localStorage.getItem('sk_hosted_count') || '0', 10);
    const newHosted = prevHosted + 1;
    localStorage.setItem('sk_hosted_count', String(newHosted));
    const prevRooms = parseInt(localStorage.getItem('sk_rooms_count') || '0', 10);
    const newRooms = prevRooms + 1;
    localStorage.setItem('sk_rooms_count', String(newRooms));
    // Sync to Firebase
    const uid = currentUser?.uid;
    if (uid && db) {
      set(ref(db, `users/${uid}/hostedCount`), newHosted).catch(() => {});
      set(ref(db, `users/${uid}/roomsCount`), newRooms).catch(() => {});
    }
  } catch {}
}

// This phone goes home after its room is gone
window.endGameFinal = async function() {
  countRoom();
  hideBuzzComplete();
  hideAllAwardOverlays();
  stopFireworks();
  window.speechSynthesis && window.speechSynthesis.cancel();
  set_lastActivePlayerId(null);
  set_roomCode(null); set_myId(null);
  clearSession();
  leaveHostRole();
  releaseWakeLock();
  resetOrientation();
  cleanupListeners();
  showScreen('home');
};


// Setters so other modules can update this module's state
export function set_timerRound(v) { return (timerRound = v); }
