// room-settings.js — Host game menu, mid-game settings, feature grids (feature help: feature-help.js)
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { FEATURE_DEFS_GRID, HIDDEN_FEATURES, enoughOn } from './feature-data.js?v=352';
import { get, ref, update } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { haptic } from './haptics.js';
import { renderTimers, set_timerRound, timerRound, triggerEndGame } from './timers-ceremony.js';
import { ndDialInit, rdDialInit } from './victory-points.js';
import { counterSummary, counterUpdates, loadCounters } from './counters.js';
import { diceUpdates, loadDice } from './dice.js';
import { currentRound, db, featureAwardsEnabled, featureNudgeEnabled, featurePlayerSkipEnabled, featureRoundsEnabled, featureTimersEnabled, featureTurnsEnabled, featureUndoEnabled, featureVPEnabled, isCreator, localPlayers, serverNow, turnsOff, nudgeDelaySeconds, nudgeMode, passDirection, roomCode, roundsTotal, set_currentRound, set_featureAwardsEnabled, set_featureNudgeEnabled, set_featurePlayerSkipEnabled, set_featureRoundsEnabled, set_featureTimersEnabled, set_featureTurnsEnabled, set_featureUndoEnabled, set_featureVPEnabled, set_nudgeDelaySeconds, set_nudgeMode, set_passDirection, set_roundsTotal, set_suppressNextTurnSound, set_vpHighestWins, suppressNextTurnSound, t, timerCfg, vpHighestWins } from './main.js';

// ── HOST GAME MENU ──────────────────────────────
window.openHostCrownMenu = function() {
  const erBtn = document.getElementById('host-crown-endround-btn');
  if (erBtn) erBtn.style.display = featureRoundsEnabled ? '' : 'none';
  const round = document.getElementById('hm-round');
  if (round) round.textContent = 'Round ' + (currentRound || 1) + ' of ' + (roundsTotal || 3) + ' now';
  document.getElementById('host-crown-overlay').classList.add('show');
};

window.closeHostCrownMenu = function() {
  document.getElementById('host-crown-overlay').classList.remove('show');
};

// Keep toggleHostMenu as no-op for any lingering references
window.toggleHostMenu = function() {};

window.hostMenuAction = async function(action) {
  if (action === 'open-tools') {
    openToolsOverlay();
  } else if (action === 'end-round') {
    const doEndRound = async () => {
      // If Rounds is enabled, collect scores for this round first
      if (featureRoundsEnabled) {
        if (await showConfirm('Everyone enters their Victory Points for this round.', { title: 'End Round ' + currentRound + '?', ok: 'End Round', icon: 'round' })) {
          // Close host menu
          closeHostCrownMenu();
          // Set status to round-vp-entry so all players see the VP input overlay
          await update(ref(db, `rooms/${roomCode}`), {
            status: 'round-vp-entry',
            vpRoundReady: null,
            vpRoundDraft: null
          });
        }
        return;
      }
      // Original logic: just advance the round
      const updates = {};
      if (featureRoundsEnabled) {
        const nextRound = Math.min(currentRound + 1, roundsTotal);
        set_currentRound(nextRound);
        updates[`rooms/${roomCode}/currentRound`] = nextRound;
      }
      if (featureTimersEnabled && timerCfg.round) {
        set_timerRound(0);
        updates[`rooms/${roomCode}/timerRound`] = 0;
        renderTimers();
      }
      if (Object.keys(updates).length && db && roomCode) {
        await update(ref(db), updates);
      }
      if (!featureRoundsEnabled && !featureTimersEnabled) {
        showAlert('Turn on Rounds or a round timer in Room Settings to use End Round.', { title: 'No Rounds Yet', ok: 'Got it', icon: 'info' });
      }
    };
    doEndRound();
  } else if (action === 'end-game') {
    let msg = 'Everyone goes to the results.';
    if (featureVPEnabled && featureRoundsEnabled) msg = 'Everyone sees the final Victory Point results.';
    else if (featureAwardsEnabled) msg = 'Everyone goes to the Achievement Awards.';
    else if (featureVPEnabled) msg = 'Everyone goes to the Victory Point ceremony.';
    if (await showConfirm(msg, { title: 'End the Game?', ok: 'End Game', cancel: 'Keep Playing', icon: 'flag', danger: true })) {
      triggerEndGame();
    }
  }
};

// ── MID-GAME ROOM SETTINGS ────────────────────
let mgCountdownWasActive = false;

window.openMidGameSettings = function() {
  if (!db || !roomCode) return;

  // Sync hidden inputs for nudge/rounds
  document.getElementById('mg-nudge-delay').value = nudgeDelaySeconds;
  document.getElementById('mg-rounds-total').value = roundsTotal || 3;
  const modeRadio = document.querySelector(`input[name="mg-nudge-mode"][value="${nudgeMode}"]`);
  if (modeRadio) modeRadio.checked = true;

  // Track countdown state for detecting newly enabled
  mgCountdownWasActive = timerCfg.countdown;
  loadCounters(); // the counters this game has now
  loadDice();

  set_featureTurnsEnabled(!turnsOff);

  // Highlight current direction
  mgHighlightDirection(passDirection);

  // Render feature grid
  renderMGFeatureGrid();

  document.getElementById('mg-status').textContent = '';
  document.getElementById('midgame-settings-overlay').classList.add('show');
};

window.closeMidGameSettings = function() {
  document.getElementById('midgame-settings-overlay').classList.remove('show');
  openHostCrownMenu();
};

// ── HOST MENU FEATURE GRID ──
const MG_KEY_MAP = {
  nudge: 'nudge', awards: 'awards', vp: 'victoryPoints',
  timers: 'timers', rounds: 'rounds',
  undo: 'undo', playerSkip: 'playerSkip'
};
const MG_VAR_MAP = {
  nudge: 'featureNudgeEnabled', awards: 'featureAwardsEnabled', vp: 'featureVPEnabled',
  timers: 'featureTimersEnabled', rounds: 'featureRoundsEnabled',
  undo: 'featureUndoEnabled', playerSkip: 'featurePlayerSkipEnabled',
  counters: 'featureCountersEnabled', dice: 'featureDiceEnabled', turns: 'featureTurnsEnabled'
};

function isMGFeatureEnabled(key) {
  switch (key) {
    case 'nudge':  return featureNudgeEnabled;
    case 'awards': return featureAwardsEnabled;
    case 'vp':     return featureVPEnabled;
    case 'timers': return featureTimersEnabled;
    case 'rounds': return featureRoundsEnabled;
    case 'undo':   return featureUndoEnabled;
    case 'playerSkip': return featurePlayerSkipEnabled;
    case 'counters': return window.featureCountersEnabled;
    case 'dice':   return window.featureDiceEnabled;
    case 'turns':  return featureTurnsEnabled;
  }
  return !!window[MG_VAR_MAP[key]];
}

function setMGFeatureState(key, enabled) {
  switch (key) {
    case 'nudge':  set_featureNudgeEnabled(enabled); break;
    case 'awards': set_featureAwardsEnabled(enabled); break;
    case 'vp':     set_featureVPEnabled(enabled); break;
    case 'timers': set_featureTimersEnabled(enabled); break;
    case 'rounds': set_featureRoundsEnabled(enabled); break;
    case 'undo':   set_featureUndoEnabled(enabled); break;
    case 'playerSkip': set_featurePlayerSkipEnabled(enabled); break;
  }
  window[MG_VAR_MAP[key]] = enabled;
}

// Nudge's wait and limit are about turns: nothing to set without them
const hasSettings = def => !!(def.hasSettings && def.settingKey) && !(def.key === 'nudge' && !featureTurnsEnabled);
// What is on right now, for enoughOn (feature-data.js)
const onNow = () => ({ turns: featureTurnsEnabled, nudge: featureNudgeEnabled, vp: featureVPEnabled, rounds: featureRoundsEnabled, counters: window.featureCountersEnabled, dice: window.featureDiceEnabled });

window.toggleMGFeature = function(key) {
  const def = FEATURE_DEFS_GRID.find(f => f.key === key);
  if (!def) return;
  const wasEnabled = isMGFeatureEnabled(key);
  if (!wasEnabled) {
    setMGFeatureState(key, true);
    haptic(5);
    if (hasSettings(def)) openMGFeatureSettings(def.settingKey);
  } else {
    setMGFeatureState(key, false);
    haptic(3);
  }
  renderMGFeatureGrid();
};

function renderMGFeatureGrid() {
  const grid = document.getElementById('mg-features-grid');
  if (!grid) return;
  ['mg-direction-label', 'mg-direction-buttons'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = featureTurnsEnabled ? '' : 'none'; });
  grid.innerHTML = '';
  const visibleDefs = FEATURE_DEFS_GRID.filter(f => (!f.creatorOnly || isCreator) && !HIDDEN_FEATURES.includes(f.key));
  visibleDefs.forEach(def => {
    const enabled = isMGFeatureEnabled(def.key);
    const card = document.createElement('div');
    card.className = 'feature-card' + (enabled ? ' added' : '');
    card.onclick = () => toggleMGFeature(def.key);
    if (enabled && hasSettings(def)) {
      let detail = '⚙ Settings';
      if (def.key === 'nudge') {
        const delay = parseInt(document.getElementById('mg-nudge-delay')?.value) || 60;
        const mode = document.querySelector('input[name="mg-nudge-mode"]:checked')?.value || 'multi';
        const mins = Math.floor(delay / 60);
        const secs = delay % 60;
        const timeStr = mins > 0 ? mins + 'm' + (secs > 0 ? ' ' + secs + 's' : '') : delay + 's';
        detail = timeStr + ' · ' + (mode === 'single' ? 'Single' : 'Multi');
      } else if (def.key === 'rounds') {
        const total = parseInt(document.getElementById('mg-rounds-total')?.value) || 3;
        detail = total + ' rounds';
      } else if (def.key === 'counters') {
        detail = counterSummary();
      }
      card.innerHTML = '<div class="fc-left" onclick="event.stopPropagation(); toggleMGFeature(\'' + def.key + '\')"><span class="fc-name">' + def.name + '</span></div><div class="fc-divider"></div><div class="fc-right" onclick="event.stopPropagation(); openMGFeatureSettings(\'' + def.settingKey + '\')"><span class="fc-edit-label">Edit</span><span class="fc-settings">' + detail + '</span></div>';
    } else if (enabled) {
      card.innerHTML = '<div class="fc-left" onclick="event.stopPropagation(); toggleMGFeature(\'' + def.key + '\')"><span class="fc-name">' + def.name + '</span></div>';
    } else {
      card.innerHTML = '<span class="fc-name">' + def.name + '</span>';
    }
    grid.appendChild(card);
  });
}

window.mgHighlightDirection = function(dir) {
  document.querySelectorAll('.mg-dir-btn').forEach(btn => {
    const active = btn.dataset.dir === dir;
    btn.classList.toggle('on', active); // v574: styled in host-menus.css
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
  });
};

window.mgSetDirection = function(dir) {
  set_passDirection(dir);
  mgHighlightDirection(dir);
};

window.onMidGameToggle = function(key, checked) {
  // These functions are legacy stubs from when the overlay used checkboxes.
  // Feature toggling is now handled by toggleMGFeature() via the card grid.
};

window.mgSyncNudgeMin = function() {};

window.mgCountdownToggle = function(checked) {
  // Legacy stub — countdown is now managed via timerCfg
};

window.openNudgeOverlay = function() {
  document.getElementById('mg-nudge-settings-overlay').classList.add('show');
  ndDialInit('mg-nd-dial-outer','mg-nd-dial-knob','mg-nd-dial-value','mg-nudge-delay', parseInt(document.getElementById('mg-nudge-delay').value) || 30);
  const cur = document.querySelector('input[name="mg-nudge-mode"]:checked')?.value || nudgeMode || 'multi';
  selectNdMode(cur, true);
};
window.closeNudgeOverlay = function() {
  document.getElementById('mg-nudge-settings-overlay').classList.remove('show');
  // Live-apply nudge settings to the active game
  set_nudgeDelaySeconds(parseInt(document.getElementById('mg-nudge-delay').value) || 0);
  set_nudgeMode(document.querySelector('input[name="mg-nudge-mode"]:checked')?.value || 'multi');
  renderMGFeatureGrid();
  if (db && roomCode) {
    const updates = {
      [`rooms/${roomCode}/features/nudgeDelay`]: nudgeDelaySeconds,
      [`rooms/${roomCode}/features/nudgeMode`]: nudgeMode
    };
    update(ref(db), updates).catch(() => {});
  }
};
window.openRoundsOverlay = function() {
  document.getElementById('mg-rounds-settings-overlay').classList.add('show');
  rdDialInit('mg-rd-dial-outer','mg-rd-dial-knob','mg-rd-dial-value','mg-rounds-total', parseInt(document.getElementById('mg-rounds-total').value) || 3);
};
window.closeRoundsOverlay = function() {
  document.getElementById('mg-rounds-settings-overlay').classList.remove('show');
  // Live-apply rounds total to the active game
  const total = parseInt(document.getElementById('mg-rounds-total').value) || 3;
  set_roundsTotal(total);
  renderMGFeatureGrid();
  if (typeof renderRoundIndicator === 'function') renderRoundIndicator(currentRound, roundsTotal);
  if (db && roomCode && featureRoundsEnabled) {
    const updates = {
      [`rooms/${roomCode}/features/roundsTotal`]: total,
      [`rooms/${roomCode}/currentRound`]: 1
    };
    update(ref(db), updates).catch(() => {});
  }
};

window.openMGFeatureSettings = function(key) {
  if (key === 'counters') { openCounterSetup({ game: true }); return; }
  if (key === 'nudge')   { openNudgeOverlay(); return; }
  if (key === 'rounds')  { openRoundsOverlay(); return; }
  if (key === 'timers')  { openFeatureSettings('timers'); return; }
};

window.saveMidGameSettings = async function() {
  if (!db || !roomCode) return;
  const statusEl = document.getElementById('mg-status');
  if (!enoughOn(onNow())) { statusEl.textContent = t('turnsNeed'); return; }
  statusEl.textContent = 'Saving…';

  const nudgeOn       = featureNudgeEnabled;
  const awardsOn      = featureAwardsEnabled;
  const vpOn          = featureVPEnabled;
  const timersOn      = featureTimersEnabled;
  const roundsOn      = featureRoundsEnabled;
  const roundsTotalMg = roundsOn ? (parseInt(document.getElementById('mg-rounds-total').value) || 3) : 0;
  const countdownOn   = timersOn && timerCfg.countdown;
  const countdownNewlyEnabled = countdownOn && !mgCountdownWasActive;

  const newFeatures = {
    turns:                 featureTurnsEnabled,
    passDirection,
    nudge:                 nudgeOn,
    nudgeDelay:            nudgeOn ? (parseInt(document.getElementById('mg-nudge-delay').value) || 30) : 0,
    nudgeMode:             nudgeOn ? (document.querySelector('input[name="mg-nudge-mode"]:checked')?.value || 'multi') : 'multi',
    awards:                awardsOn,
    victoryPoints:         vpOn,
    rounds:                roundsOn,
    roundsTotal:           roundsTotalMg,
    timers:                timersOn,
    undo:                  true, // built in
    playerSkip:            true,
    timerTurnOn:           timersOn && timerCfg.turn,
    timerTurnVisible:      timerCfg.turnVisible,
    timerRoundOn:          timersOn && timerCfg.round,
    timerRoundVisible:     timerCfg.roundVisible,
    timerGameOn:           timersOn && timerCfg.game,
    timerGameVisible:      timerCfg.gameVisible,
    timerCountdownOn:      countdownOn,
    timerCountdownVisible: timerCfg.countdownVisible,
    timerCountdownSecs:    timerCfg.countdownSecs || 30
  };

  try {
    const updates = { [`rooms/${roomCode}/features`]: newFeatures, ...counterUpdates(), ...diceUpdates() };
    if (countdownNewlyEnabled) {
      updates[`rooms/${roomCode}/timerCountdown`] = newFeatures.timerCountdownSecs;
    }
    // Turns switched on or off: the time in between belongs to nobody's turn
    if (featureTurnsEnabled === turnsOff) {
      const r = (await get(ref(db, `rooms/${roomCode}/activePlayerIndex`))).val(), p = localPlayers[r || 0];
      updates[`rooms/${roomCode}/turnClock`] = featureTurnsEnabled && p ? { id: p.id, at: serverNow() } : null;
      updates[`rooms/${roomCode}/previousPlayerId`] = null;
      updates[`rooms/${roomCode}/previousPlayerIndex`] = null;
    }
    // If rounds was just enabled or total changed, reset currentRound to 1
    if (roundsOn) {
      updates[`rooms/${roomCode}/currentRound`] = 1;
    }
    await update(ref(db), updates);
    set_suppressNextTurnSound(true);
    // Update local state immediately
    set_nudgeDelaySeconds(newFeatures.nudgeDelay);
    set_nudgeMode(newFeatures.nudgeMode);
    statusEl.textContent = '✓ Applied!';
    closeMidGameSettings();
  } catch(e) {
    statusEl.textContent = 'Error: ' + e.message;
  }
};
window.onNudgeToggle = function(checked) {
  set_featureNudgeEnabled(checked);
  const editBtn = document.getElementById('nudge-edit-btn');
  if (editBtn) editBtn.classList.toggle('visible', checked);
  if (checked && featureTurnsEnabled) openFeatureSettings('nudge'); // its settings are about turns
  updateFeaturesSummary();
};

window.onAwardsToggle = function(checked) {
  set_featureAwardsEnabled(checked);
  updateFeaturesSummary();
};

window.onVPToggle = function(checked) {
  set_featureVPEnabled(checked);
  const modeRow = document.getElementById('vp-mode-row');
  if (modeRow) modeRow.style.display = checked ? 'flex' : 'none';
  updateFeaturesSummary();
};

window.onVPModeChange = function(val) {
  set_vpHighestWins(val === 'highest');
};

window.onRoundsToggle = function(checked) {
  set_featureRoundsEnabled(checked);
  const editBtn = document.getElementById('rounds-edit-btn');
  if (editBtn) editBtn.classList.toggle('visible', checked);
  if (checked) openFeatureSettings('rounds');
  updateFeaturesSummary();
};

window.onUndoToggle = function(checked) {
  set_featureUndoEnabled(checked);
  updateFeaturesSummary();
};

// ── STEP 3 FEATURE GRID TOGGLE ──


export function isFeatureEnabled(key) {
  const def = FEATURE_DEFS_GRID.find(f => f.key === key);
  if (!def) return false;
  return !!window[def.var];
}

function setFeatureEnabled(key, enabled) {
  const def = FEATURE_DEFS_GRID.find(f => f.key === key);
  if (!def) return;
  window[def.var] = enabled;
  // Also sync the old overlay checkboxes so save logic still works
  const toggleMap = {
    nudge: 'feature-nudge-toggle', awards: 'feature-awards-toggle',
    timers: 'feature-timers-toggle', vp: 'feature-vp-toggle',
    rounds: 'feature-rounds-toggle',
    undo: 'feature-undo-toggle'
  };
  const cb = document.getElementById(toggleMap[key]);
  if (cb) cb.checked = enabled;
  // Run existing side-effect handlers
  if (key === 'nudge')      window.onNudgeToggle(enabled);
  if (key === 'awards')     window.onAwardsToggle(enabled);
  if (key === 'timers')     window.onTimersToggle(enabled);
  if (key === 'vp')         window.onVPToggle(enabled);
  if (key === 'rounds')     window.onRoundsToggle(enabled);
  if (key === 'undo')       window.onUndoToggle(enabled);
  if (key === 'playerSkip') set_featurePlayerSkipEnabled(enabled);
}

window.toggleFeature = function(key) {
  const def = FEATURE_DEFS_GRID.find(f => f.key === key);
  if (!def) return;
  // Step 3 is open to all accounts — no guest gate here
  const wasEnabled = isFeatureEnabled(key);
  if (!wasEnabled) {
    // Enable and move to added
    setFeatureEnabled(key, true);
    haptic(5);
    // Open settings overlay if it has one
    if (hasSettings(def)) openFeatureSettings(def.settingKey);
  } else {
    // Disable and move back to available
    setFeatureEnabled(key, false);
    haptic(3);
  }
  renderFeatureGrid();
  updateCreateCollapseSummary();
};

export function renderFeatureGrid() {
  const map = { vp: 'featVP' };
  const featT = k => map[k] || ('feat' + k[0].toUpperCase() + k.slice(1));
  // The line under the name. Without turns some features work in another way
  const sub = k => t(featureTurnsEnabled ? featT(k) + 'Desc' : k === 'turns' ? 'featTurnsOff' : k === 'nudge' ? 'featNudgeFree' : k === 'awards' && !featureNudgeEnabled && !featureVPEnabled ? 'featAwardsNeed' : featT(k) + 'Desc');
  const avail = document.getElementById('features-available-grid');
  if (!avail) return;
  avail.innerHTML = '';
  const visibleDefs = FEATURE_DEFS_GRID.filter(f => (!f.creatorOnly || isCreator) && !HIDDEN_FEATURES.includes(f.key));
  const guestLockAll = false; // Step 3 is fully open to every account
  visibleDefs.forEach(def => {
    // Guests (SideKick tier) can see all features but only use Nudge + Player Skip
    const locked = false; // no locked features
    const enabled = locked ? false : isFeatureEnabled(def.key);
    const card = document.createElement('div');
    card.className = 'feature-card' + (enabled ? ' added' : '') + (locked ? ' locked' : '');
    card.setAttribute('data-feature', def.key);
    if (locked) {
      card.onclick = () => { openUpgradeLockOverlay(); };
      card.innerHTML = '<span class="fc-name">🔒 ' + t(featT(def.key)) + '</span><span class="fc-desc">' + t(featT(def.key) + 'Desc') + '</span>';
      avail.appendChild(card);
      return;
    }
    card.onclick = () => toggleFeature(def.key);
    if (enabled && hasSettings(def)) {
      let detail = '⚙ Settings';
      if (def.key === 'nudge') {
        const delay = parseInt(document.getElementById('nudge-delay')?.value) || 60;
        const mode = document.querySelector('input[name="nudge-mode"]:checked')?.value || 'multi';
        const mins = Math.floor(delay / 60);
        const secs = delay % 60;
        const timeStr = mins > 0 ? mins + 'm' + (secs > 0 ? ' ' + secs + 's' : '') : delay + 's';
        detail = timeStr + ' · ' + (mode === 'single' ? 'Single' : 'Multi');
      } else if (def.key === 'rounds') {
        const total = parseInt(document.getElementById('rounds-total')?.value) || 3;
        detail = total + ' rounds';
      } else if (def.key === 'counters') {
        detail = counterSummary();
      } else if (def.key === 'timers') {
        detail = '⚙ Settings';
      }
      card.innerHTML = '<div class="fc-left" onclick="event.stopPropagation(); toggleFeature(\'' + def.key + '\')"><span class="fc-name">' + t(featT(def.key)) + '</span><span class="fc-desc">' + sub(def.key) + '</span></div><div class="fc-divider"></div><div class="fc-right" onclick="event.stopPropagation(); openFeatureSettings(\'' + def.settingKey + '\')"><span class="fc-edit-label">Edit</span><span class="fc-settings">' + detail + '</span></div>';
    } else if (enabled) {
      card.innerHTML = '<div class="fc-left" onclick="event.stopPropagation(); toggleFeature(\'' + def.key + '\')"><span class="fc-name">' + t(featT(def.key)) + '</span><span class="fc-desc">' + sub(def.key) + '</span></div>';
    } else {
      card.innerHTML = '<span class="fc-name">' + t(featT(def.key)) + '</span><span class="fc-desc">' + sub(def.key) + '</span>';
    }
    if (def.key === 'turns' && enabled) card.insertAdjacentHTML('beforeend', waysHTML());
    avail.appendChild(card);
  });
  drawNeed(false);
}
// Turn Tracking holds the turn direction (v645; before that it was a step of its own)
const WAY = { cw: '<path d="M20 12H5M11 5.5L4.5 12l6.500 6.500"/>', ccw: '<path d="M4 12h15M13 5.500l6.500 6.500-6.500 6.500"/>', both: '<path d="M7 7l-4.500 5L7 17M17 7l4.500 5-4.500 5M3 12h18"/>' };
const waysHTML = () => '<div class="fc-ways" role="radiogroup" aria-label="Turn direction">' + [['cw', 'left'], ['ccw', 'right'], ['both', 'sv2Both']].map(([d, w]) =>
  '<button type="button" id="tm-inline-' + d + '" role="radio" aria-checked="' + (passDirection === d) + '" onclick="event.stopPropagation(); selectInlineDir(\'' + d + '\')"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round">' + WAY[d] + '</svg>' + t(w) + '</button>').join('') + '</div>';
// Nothing would be on the game screen: say what is missing, above Create Room
function drawNeed(nag) {
  const ok = enoughOn(onNow()), note = document.getElementById('tm-required-note'), go = document.getElementById('create-final-btn');
  if (note) { note.style.display = ok ? 'none' : ''; note.textContent = ok ? '' : t('turnsNeed'); if (nag && !ok && note.animate) note.animate([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 220 }); }
  if (go) { if (ok) go.removeAttribute('aria-disabled'); else go.setAttribute('aria-disabled', 'true'); }
  return ok;
}
// Create Room, Start Game and Back to Lobby ask this first (main.js)
export const roomReady = () => drawNeed(true);

window.closeFeaturesOverlay = function() {
  document.getElementById('features-config-overlay').classList.remove('show');
  updateFeaturesSummary();
};

export function updateFeaturesSummary() {
  const el = document.getElementById('features-summary');
  if (!el) return;
  const active = [];
  if (featureNudgeEnabled)         active.push(t('featNudge'));
  if (featureAwardsEnabled)        active.push(t('featAwards'));
  if (featureTimersEnabled)        active.push(t('featTimers'));
  if (featureVPEnabled)            active.push(t('featVP'));
  if (featureRoundsEnabled)        active.push(t('featRounds'));
  if (window.featureCountersEnabled) active.push(t('featCounters'));
  if (window.featureDiceEnabled)   active.push(t('featDice'));
  if (featureTurnsEnabled)         active.unshift(t('featTurns'));
  el.textContent = active.length ? active.join(' · ') : t('allFeaturesOff');
  // Also update the Step 3 grid if it exists
  if (document.getElementById('features-available-grid')) renderFeatureGrid();
}

// The Counters pop-up (counters.js) closed: show what was picked
window.addEventListener('sk-counters-set', () => { renderFeatureGrid(); updateCreateCollapseSummary(); renderMGFeatureGrid(); });

window.openFeatureSettings = function(key) {
  if (key === 'counters') { openCounterSetup(); return; }
  document.getElementById(key + '-settings-overlay').classList.add('show');
  if (key === 'nudge') {
    ndDialInit('nd-dial-outer','nd-dial-knob','nd-dial-value','nudge-delay', parseInt(document.getElementById('nudge-delay').value) || 30);
    const cur = document.querySelector('input[name="nudge-mode"]:checked')?.value || nudgeMode || 'multi';
    selectNdMode(cur);
  }
  if (key === 'rounds') rdDialInit('rd-dial-outer','rd-dial-knob','rd-dial-value','rounds-total', parseInt(document.getElementById('rounds-total').value) || 3);
};

window.selectNdMode = function(mode, isMg) {
  const prefix = isMg ? 'mg-nd' : 'nd';
  document.getElementById(prefix + '-mode-multi').classList.toggle('selected', mode === 'multi');
  document.getElementById(prefix + '-mode-single').classList.toggle('selected', mode === 'single');
  // Sync hidden radio state for save logic
  const radioName = isMg ? 'mg-nudge-mode' : 'nudge-mode';
  document.querySelectorAll('input[name="' + radioName + '"]').forEach(r => r.checked = (r.value === mode));
};

window.closeFeatureSettings = function(key) {
  document.getElementById(key + '-settings-overlay').classList.remove('show');
  renderFeatureGrid();
};

// ── ROUND INDICATOR ──────────────────────────
export function renderRoundIndicator(round, total) {
  // Once main.js has finished this room update, draw the new turn screen (turn-tracker.js)
  if (window.drawTurnTracker) queueMicrotask(() => { try { window.drawTurnTracker(); } catch (e) { console.error('[SK] turn tracker', e); } });
  const isFinal = round >= total;
  ['active','wait'].forEach(screen => {
    const wrap  = document.getElementById(`round-indicator-${screen}`);
    const label = document.getElementById(`round-label-${screen}`);
    const frac  = document.getElementById(`round-fraction-${screen}`);
    if (!wrap) return;
    if (!featureRoundsEnabled) {
      wrap.classList.remove('visible');
      return;
    }
    wrap.classList.add('visible');
    label.textContent = isFinal ? 'Final Round' : `Round ${round}`;
    label.classList.toggle('final', isFinal);
    frac.textContent  = `${round}/${total}`;
    frac.classList.toggle('final', isFinal);
  });
}

document.getElementById('midgame-settings-overlay').addEventListener('click', function(e) {
  if (e.target === this) closeMidGameSettings();
});
