// Static feature catalog and explanatory copy; handlers remain in index.html.

export const FEATURE_DEFS_GRID = [
  { key: 'turns',   icon: '🔄', name: 'Turn Tracking',  hasSettings: false, var: 'featureTurnsEnabled' }, // on from the start (v645)
  { key: 'awards',  icon: '🏆', name: 'Awards',         hasSettings: false, var: 'featureAwardsEnabled' },
  { key: 'nudge',   icon: '👉', name: 'Nudge',          hasSettings: true,  settingKey: 'nudge',   var: 'featureNudgeEnabled' },
  { key: 'vp',      icon: '🏅', name: 'Victory Points',  hasSettings: false, var: 'featureVPEnabled' },
  { key: 'counters', icon: '❤️', name: 'Counters',      hasSettings: true,  settingKey: 'counters', var: 'featureCountersEnabled' },
  { key: 'dice',    icon: '🎲', name: 'Dice',           hasSettings: false, var: 'featureDiceEnabled' },
  { key: 'rounds',  icon: '🔢', name: 'Rounds',         hasSettings: true,  settingKey: 'rounds',  var: 'featureRoundsEnabled' , creatorOnly: true },
  { key: 'undo',    icon: '↩', name: 'Undo Pass',      hasSettings: false, var: 'featureUndoEnabled' },
  { key: 'timers',  icon: '⏱️', name: 'Timers',         hasSettings: true,  settingKey: 'timers',  var: 'featureTimersEnabled' },
  { key: 'playerSkip', icon: '⏭', name: 'Player Skip', hasSettings: false, var: 'featurePlayerSkipEnabled' }
];
// Shelved for now — hidden from Step 3 and presets for every account
// undo + playerSkip are built in since v524: always on, no tile in Step 3 / mid-game / presets
export const HIDDEN_FEATURES = ['timers', 'undo', 'playerSkip'];
// Without turns, one of these has to be on: otherwise the game screen is empty. f: { turns, nudge, vp, ... }
export const enoughOn = f => f.turns !== false || !!(f.counters || f.dice || f.nudge || f.vp || f.rounds);

// lead = what it is, points = [short title, text]. Shown by feature-help.js
export const FEATURE_INFO = {
  turns: {
    lead: "SideKick keeps track of whose turn it is. It's on unless you turn it off.",
    points: [
      ["Pass from phone to phone", "Tap Pass when you're done, and the next player's phone lights up."],
      ["Choose the way", "Left is clockwise, Right is counter-clockwise. Pick Both for games where the direction can change, like UNO."],
      ["Off: everyone plays at once", "There's no Pass button. Everyone sits around the table with Counters, Dice, Nudge and Victory Points."],
      ["Change it any time", "The host finds it in Room Settings during the game."]
    ]
  },
  nudge: {
    lead: "When it's not your turn, tap Nudge to let the active player know you're waiting.",
    points: [
      ["It unlocks after a wait", "You choose how many seconds before the game starts."],
      ["Tap as much as you like", "Every tap adds to the nudge count on the active player's screen. The count starts over when the turn passes."],
      ["There's an award for it", "At the end of the game, the player who was nudged the most gets a special award."],
      ["With Turn Tracking off", "Tap any player at the table to nudge them, whenever you like."]
    ]
  },
  timers: {
    lead: "Track how long players take during the game.",
    points: [
      ["Turn Timer", "Counts up while it's your turn and resets each turn. Used for Awards."],
      ["Round Timer", "Counts up across the whole round. The host resets it with End Round."],
      ["Game Timer", "Counts up for the entire session."],
      ["Countdown Timer", "Counts down each turn from a set time. A buzzer sounds when it hits zero."],
      ["Show or hide", "Use the Visible toggle to show each timer to everyone or hide it."]
    ]
  },
  awards: {
    lead: "After the host ends the game, an awards ceremony plays out on everyone's phones.",
    points: [
      ["The reveal", "A voice announces each award, pauses for drama, then reveals the winner."],
      ["Everyone sees who won", "The winner's phone goes off first, then every phone shows who won."],
      ["What you can win", "There are awards for the most and least turn time. Turn on Nudge or Victory Points for more, like who got nudged the most."]
    ]
  },
  vp: {
    lead: "When the host ends the game, every player enters their final Victory Point total.",
    points: [
      ["Then the ceremony starts", "Once all scores are in, the host starts the Awards."],
      ["The winner gets a moment", "The player with the most Victory Points gets a special announcement during the ceremony."],
      ["Good for", "Any game that tracks points, like Wingspan, Ticket to Ride or Catan."]
    ]
  },
  counters: {
    lead: "Track health, points, coins or something of your own on the turn screen.",
    points: [
      ["Pick up to three", "Tap − or + to change your number, or hold to go fast."],
      ["Miscounted?", "The old number stays on the screen until you tap Keep, so you can always go back. Passing your turn keeps the new one too."],
      ["Everyone sees the numbers", "You choose if players change only their own or anyone's, and if each player has a number or the whole table shares one."],
      ["With Victory Points on", "A Points counter is filled in as your final score."]
    ]
  },
  dice: {
    lead: "Roll dice on your phone and everyone sees them land.",
    points: [
      ["Anyone can roll", "Tap Dice at the bottom of the game screen. Pick d4 to d20 and up to six dice."],
      ["Keep some, reroll the rest", "Tap your dice on the table, pick the ones to keep, then reroll."],
      ["Roll Together", "Everyone rolls on their own phone. The results stay hidden until all players are in."],
      ["What did you roll?", "Recent shows the last rolls of the game."]
    ]
  },
  rounds: {
    lead: "Track the current round of your game.",
    points: [
      ["Set the total first", "Choose how many rounds you'll play before the game starts. Everyone sees the current round at the top of the screen."],
      ["The host moves it on", "Open the crown menu and tap End Round."],
      ["The last round stands out", "The final round is highlighted in gold."]
    ]
  },
  undo: {
    lead: "Allow players to undo their last turn pass.",
    points: [
      ["Take it back", "After you pass, an Undo Pass button appears on your screen. Tap it to become the active player again."],
      ["Until the next pass", "The button disappears once the next player ends their turn. Great for accidental taps."]
    ]
  },
  playerSkip: {
    lead: "Temporarily skip a player's turn.",
    points: [
      ["The host skips them", "The skipped player is marked and their turn goes to the next player."],
      ["Good for", "Players who need to step away or are eliminated from the game."]
    ]
  }
};
