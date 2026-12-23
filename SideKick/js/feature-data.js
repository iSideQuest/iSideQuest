// Static feature catalog and explanatory copy; handlers remain in index.html.

export const FEATURE_DEFS_GRID = [
  { key: 'awards',  icon: '🏆', name: 'Awards',         hasSettings: false, var: 'featureAwardsEnabled' },
  { key: 'nudge',   icon: '👉', name: 'Nudge',          hasSettings: true,  settingKey: 'nudge',   var: 'featureNudgeEnabled' },
  { key: 'vp',      icon: '🏅', name: 'Victory Points',  hasSettings: false, var: 'featureVPEnabled' },
  { key: 'counters', icon: '❤️', name: 'Counters',      hasSettings: true,  settingKey: 'counters', var: 'featureCountersEnabled' },
  { key: 'rounds',  icon: '🔢', name: 'Rounds',         hasSettings: true,  settingKey: 'rounds',  var: 'featureRoundsEnabled' , creatorOnly: true },
  { key: 'undo',    icon: '↩', name: 'Undo Pass',      hasSettings: false, var: 'featureUndoEnabled' },
  { key: 'timers',  icon: '⏱️', name: 'Timers',         hasSettings: true,  settingKey: 'timers',  var: 'featureTimersEnabled' },
  { key: 'playerSkip', icon: '⏭', name: 'Player Skip', hasSettings: false, var: 'featurePlayerSkipEnabled' }
];
// Shelved for now — hidden from Step 3 and presets for every account
// undo + playerSkip are built in since v524: always on, no tile in Step 3 / mid-game / presets
export const HIDDEN_FEATURES = ['timers', 'undo', 'playerSkip'];

export const FEATURE_INFO = {
  nudge: {
    title: 'Nudge',
    body: `When it's not your turn, you can tap the Nudge button to nudge the active player and let them know you're waiting.\n\nThe nudge button unlocks after a set number of seconds (you choose before the game). Once unlocked, tap as many times as you like — every tap adds to the nudge count shown on the active player's screen.\n\nNudge counts reset each time the turn passes. At the end of the game, the player who received the most nudges gets a special award!`
  },
  timers: {
    title: 'Timers',
    body: `Track how long players take during the game.\n\n• Turn Timer — counts up while it's your turn. Resets each turn. Used for Achievement Awards.\n• Round Timer — counts up across the whole round. Reset by the host using End Round.\n• Game Timer — counts up for the entire session.\n• Countdown Timer — counts down per turn from a set time. A buzzer sounds when it hits zero.\n\nEach timer can be shown or hidden from everyone using the Visible toggle.`
  },
  awards: {
    title: 'Achievement Awards',
    body: `After the host ends the game, an awards ceremony plays out on everyone's phones.\n\nA voice announces each award category, then pauses for drama... and reveals the winner. The winner's phone goes off first, then every phone shows who won.\n\nThere are awards for the most and least turn time. Turn on Nudge or Victory Points for more, like who got nudged the most.`
  },
  vp: {
    title: 'Victory Points',
    body: `When the host ends the game, every player is prompted to enter their final Victory Point total.\n\nOnce all players have submitted their scores, the host starts the Achievement Awards. The player with the most Victory Points receives a special announcement during the ceremony!\n\nPerfect for any game that tracks points — like Wingspan, Ticket to Ride, or Catan.`
  },
  counters: {
    title: 'Counters',
    body: `Track health, points, coins or something of your own on the turn screen.\n\nPick up to three. Tap − or + to change your number, or hold to go fast. The old number stays on the screen until you tap Keep, so you can always go back if you miscounted. Passing your turn keeps it too.\n\nEveryone sees each other's numbers. You choose if players change only their own or anyone's, and if each player has a number or the whole table shares one.\n\nWith Victory Points on, a Points counter is filled in as your final score.`
  },
  rounds: {
    title: 'Rounds',
    body: `Track the current round of your game.\n\nSet how many total rounds you'll play before the game starts. The current round is shown at the top-center of the screen for all players.\n\nThe host advances the round by opening the crown menu and tapping End Round. The final round is highlighted in gold so everyone knows it's the last one.`
  },
  undo: {
    title: 'Undo Pass',
    body: `Allow players to undo their last turn pass.\n\nAfter a player passes their turn, an "Undo Pass" button appears on their screen. They can tap it to take their turn back and become the active player again.\n\nThe button disappears once the next player ends their turn. Great for accidental taps!`
  },
  playerSkip: {
    title: 'Skip Player',
    body: `Temporarily skip a player's turn.\n\nWhen enabled, the host can skip a player's turn. The skipped player is marked and their turn is passed to the next player.\n\nGreat for players who need to step away or are eliminated from the game.`
  }
};
