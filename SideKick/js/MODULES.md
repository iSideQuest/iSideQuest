# SideKick JS module map

`index.html` is markup only. All app code is in `js/`. The browser loads
`js/main.js`, which imports everything else.

When something breaks, find the feature below and open only that file.

| File | What lives here |
|---|---|
| `main.js` | App core: shared state (room, players, features), Firebase/auth boot, password gate, auto-resume, Create/Join wizards, create/join room, lobby listeners, first-player option, start game, game-state listener, pass turn, save/resume, leave/close room, error handler, tab-visibility pause, globals for `tours.js` |
| `haptics.js` | Vibration, tap-feedback and show-awards preferences |
| `account.js` | Account overlay, sign in/up, password reset, sign out, local profile getters/setters (name, avatar, color, title) |
| `profile-sync.js` | Firebase profile sync, voice presets |
| `info-overlays.js` | Host preset room, upgrade/lock, SideKick info, video, donate, contact, stand-in players. v540: Donate, Contact and Create Player use the Tour-chooser card style (`.skc-*`, `css/sheets.css`); Contact's address goes in `#contact-email-text`; Create Player shows a live preview (`updateStandinPreview`) and Color / Avatar tiles; Donate has "Share SideKick" (`shareSideKick`) |
| `account-compare.js` | "Accounts" on Home: No Account, free SideKick and Legendary SideKick side by side (v635) |
| `avatars-profile.js` | Avatar categories and picker, name overlay, global overlay keyboard handler, edit profile, room avatar picker. v535: no emoji avatars. Tabs All / Free / Legendary: Free = the 16 SideKick avatars in `img/avatars/sidekick-set/png/`; Legendary = the older image avatars + Dante2, locked (tap shows a sign-in toast) unless `currentUser` is a real account. `DEFAULT_AVATAR` (sk-meeple) replaces the 👤 fallback in `avatarHTML` / `setAvatarEl`. Old saved emoji avatars still display. |
| `speed-round.js` | Speed Round (buzzer) engine and its state |
| `keyboard.js` | The number pad (v587: numbers only; text uses the phone's keyboard) |
| `tools.js` | Tools list, shared host reveal, tutorial, RNG, timer/countdown/stopwatch/lap, score tracker, player picker |
| `qr.js` | Room QR code and camera scanner |
| `room-settings.js` | Host game menu, mid-game settings, feature grids (Step 3 and mid-game), round indicator |
| `feature-help.js` (+ `css/feature-help.css`) | "What do these do?" in Host Room: the list of game features and a page for each (v629). Words: `FEATURE_INFO` in feature-data.js |
| `nudge.js` | Nudge countdown and sending |
| `game-over.js` | Draws the Game Over screen (v563): winner, pick-the-winner, scores, buttons. Logic stays in play-log.js (`onGameOver`) and timers-ceremony.js (`showGameOver`, `roomClosed`) |
| `turn-tracker.js` | The turn screens (v566): Simple, Circle and Square, your turn and waiting. Drawn on top of the original `#screen-active` / `#screen-waiting`, which main.js still fills in. Back to the original: `USE_TURN_TRACKER = false`, or open the app once with `?turns=original` on one phone. Styles in `css/turn-tracker.css` |
| `turn-table.js` (+ `css/turn-table.css`) | Circle and Square on the turn screens (v623): one table seen from your own seat, the gold line to the next player, names that always fit. Called by `turn-tracker.js` (`drawTable`). Back to the ones from v566: `USE_TABLES = false` in turn-tracker.js |
| `counters.js` (+ `css/counters.css`) | Counters (v610): health, points, coins or your own on the turn screens, the settings pop-up (Step 3, Room Settings, presets), the ghost with Back / Keep. Pieces are drawn for turn-tracker.js |
| `dice.js` (+ `css/dice.css`) | Dice (v640): a game feature, off by default. The Dice button in the bottom bar, the sheet (My roll, Roll Together, Recent) and the roll that lands on everyone's table |
| `free-table.js` (+ `css/free-table.css`) | The game without turns (v645): nudging anyone, and the buttons and words that are only there when Turn Tracking is off. See "v645" |
| `dice-roll.js` | A real throw over the screen for dice.js (v641): gravity, bounces off the edges and each other, knocks, and the slide to their places |
| `rivalries.js` | Rivalries (v561): 1 on 1, teams or group scores shared by everyone in them, seasons and cups. Second tab of Friends. Needs the `rivalries` and `userRivalries` database rules |
| `display-case.js` | Display Case (v560): awards and milestones as trophies, levels, arrange, share, the card after a game. Replaces the My Awards pop-up |
| `timers-ceremony.js` | Turn/round/game timers, end game, awards ceremony, winner reveal, game over |
| `effects.js` | Speech synthesis, fireworks, confetti |
| `colors-settings.js` | Player colors, color picker, settings overlay |
| `ui-mode.js` | Classic/Wheel/Table mode and the in-game table render |
| `lobby-table.js` | Lobby view toggle, table layout grid, drag-to-seat |
| `manage-players.js` | Host Manage Players panel, skip, kick |
| `back-nav.js` | Phone Back gesture/button goes back one step instead of closing the app: keeps a guard history entry; on Back it presses the top layer's way out (dialog Cancel, Library/Friends Escape, Duel top-left Back, pop-up Back/Cancel/Close/Done) or the screen's Back/Home. Home and in-game turn screens stay put. Loaded by its own `<script type="module">` in index.html. It presses `.sk-x` (pop-up close) / `.sk-back` (screen back) first. Those buttons and their layout live in `css/nav.css`: every pop-up's close and every screen's back is top left; the bottom holds the main action. |
| `css/fonts.css` (+ `fonts/`) | Fonts, symbols and emoji (v605). Every font family in the app includes SideKick's own emoji (`sk-emoji`) and one-colour symbols (`sk-symbols`), so an emoji or ✓ in any text, input, canvas or svg looks the same on every device, also when a player types it. Rules: use only the families in this file (never `system-ui`, `monospace`, `Georgia` or `Courier New` alone); write arrows, ▶ ⏭ ↩ without the U+FE0F mark; a changed font file gets a new name. Also draws the check boxes and round choices, and gives buttons and inputs the page's font. Details and licences: `fonts/README.md` |
| `touch-guard.js` | Stops the browser's own long-press menus (Google search, download) on touch, except in text fields. Text selection is off app-wide in styles.css |
| `log-game.js` (+ `css/log-game.css`) | Log a Game (v570): Home's second button (`#log-game-btn`, where Host Preset Room was; a lock while signed out) and a game page's "+ Log a play" open `openLogGame({ game? })`. Full screen `#lg-screen` on the fr-* pieces of friends.css. Normal play (game, when, who played from the friends list + guests by name, who won / co-op won or lost / tie, how long) or Rivalry game (pick a rivalry from `window.skRivalries()` in rivalries.js, game, winning side). Saved with `savePlay` (play-log.js) like a room result: `players` carry account ids, `me: 'me'`, `manual: true`, so it counts for win rate and trophies, and rivalries.js adds it to every rivalry whose people all played (`entryFor`). Guests are names only. |
| `my-stats.js` (+ `css/my-stats.css`) | My Stats (v573): tapping the stats row on the Profile card (`#profile-stats`, its own button; the rest of the card still opens Edit Profile) calls `openMyStats()`. Full screen `#ms-screen`. Worked out from play history and the collection, nothing stored: win rate ring, wins / losses / no winner, games played, time played, win streak now and best, co-op record, plays per month (last 6), most played games, people played with most (your record vs each), who beats you most, how much of the collection has been played, recent games. |
| `host-presets.js` | Host Room: the "Choose How To Host" opening that turns into tabs, and seating a group in the room. See "v614" below |
| `fit-screen.js` (+ `css/fit-screen.css`) | Makes screens fit the phone they are on, and fades lists that go on below (v615). **New full-height screens: add them to FIT or LISTS here** |
| `presets.js` (+ `css/presets.css`) | Profile → Presets (Players, Games, Groups), their editors, the lobby's Add Players sheet, and the extra lines on the Create Player card (v612) |
| `people.js` | Saved players and groups: data only, owner-only path (v612) |
| `rpg.js` (+ `rpg-data.js`, `css/rpg.css`) | Roleplaying (v568): a separate section for tabletop RPG groups, opened from the Profile button `.pm-rpg` (`openRoleplaying()`). Full screen `#rpg-screen` with its own gold look; views home, character creator (6 steps), character sheet, new campaign, campaign page, GM screen, player's live view, recap. rpg-data.js holds the generic rule sets (Heroic Fantasy d20, Space Frontier 2d6, Modern Horror d100, Build your own), dice, names and all Firebase reads/writes: `rpgChars/<uid>` (also in localStorage, so characters work before the rules are published), `rpgNotes/<uid>`, `rpgCodes/<CODE>`, `rpgCampaigns/<id>` (members, live turn order, rolls, handouts, recaps, poll), `rpgLimits/<id>/<uid>`, `userRpg/<uid>`. Needs those database rules. Loaded by its own `<script type="module">`. Touches no room, collection or play-history data. A campaign QR opens `?rpg=CODE`. v569: the GM can **Invite friends** from the campaign page (accepted SideKick friends; writes `rpgInvites/<friendUid>/<campId>`, needs that rule). The friend sees a card at the top of the screen (`#dc-card`, waits for `gameIsQuiet()`), an "N invites" badge on the Profile button, and Join / Decline at the top of the Roleplaying home. Joining deletes the invite; deleting a campaign deletes invites still waiting. |
| `duel.js` | Duel for first player: full screen (`#duel-screen`, `css/duel.css`, reuses fr-* pieces from `css/friends.css`). Host creates `rooms/<code>/duel` `{ v:2, type, opt, seed, roster, status }`; each phone plays and times itself, writes `duel/entries/<id>`; host writes the winner when everyone is done. Duels: Blind Timer, Quick Draw, Bullseye, Lowest Unique, Tap Frenzy, Random Question (v534: 100 all-ages questions in `RANDOM_QUESTIONS`; everyone answers out loud, the host taps the winner via `crownWinner`), Popular Vote (v534: 100 "most likely to" questions in `VOTE_QUESTIONS`; each phone writes a secret `entries/<id>.vote`, host votes for stand-ins, most votes wins, a tie is settled by the shared seed). Both store the question index in `duel.q`; `pickQuestion` avoids recent repeats per host phone. |
| `game-notes.js` | Game notes |
| `friends.js` | Friends, friend codes/QR, invites, friend profiles, friend-request popups |
| `friends-screen.js` | Full-screen Friends UI: list, requests, add by code/QR, friend profile with their shelf (uses `coverHTML` from library.js). Styles in `css/friends.css`. friends.js keeps data, listeners and Firebase writes and calls the screen through `registerFriendsScreen`. v540: `openFriendsScreen({ invite: true })` shows the **Invite friends** view (used by the lobby's Invite Friends; `USE_INVITE_SCREEN` in friends.js switches back to the old pop-up) |
| `dice-throw.js` (+ `css/dice-throw.css`) | v558: the 3D die (d4–d20, drawn on a canvas) thrown by Tools → Random Number, on the host's phone and on every player's phone in a room (`sharedReveal.die`). `throwDie`, `drawDie`, `stopThrow`. The CSS also styles the Tools menu and the Random Number pop-up |
| `lists-store.js` | Favorites, Top 10 and custom game lists. Private lists sync to `privatePhotos/<uid>/_lists` (owner-only), lists shown on the profile to `users/<uid>/lists` (friends can read). Used by library.js and friends-screen.js |
| `lobby-render.js` | Lobby list and wheel rendering |
| `scrollbars.js` | Custom side scrollbars, listener cleanup |
| `victory-points.js` | VP entry, VP dial, calculator, nudge/rounds dials, per-round VP, VP-only ceremony |
| `drag-reorder.js` | Drag to reorder |
| `dialog.js` | `showAlert` / `showConfirm` / `showPrompt` dialogs |
| `library.js` (+ `css/library.css`) | The Library (v530: unconfirmed barcodes ask "Is this your game?"; Scan a stack lists them with Yes / No; game page "Something wrong…?" report sheet): the player's board game collection. Browse with Tonight filters, Shelf mode (covers only), swipe pages of whole covers, generated covers, game page, Add a game (expansions show their own name with "Expansion · base game"; player-made games show "Added by players"). Reuses `collection-store.js` (data), `collection-discovery.js` (database search, barcode) and `collection-editor.js` (editing, photos). Opened from the menu with `openLibrary()`. |
| `play-log.js` (+ `css/play-log.css`) | Play history. Host picks the room's board game in the lobby (`rooms/<code>/boardGame`, "What are we playing?"); `startGame`/`playAgain` set `startedAt` and clear `result`. At Game Over the host taps who won (or VP decides; "We all won/lost", Skip), which writes `rooms/<code>/result`; every phone saves its own copy to `privatePhotos/<uid>/_plays/<id>` (guests: localStorage). Play Again / Close Room log an unanswered game with no winner. The Library game page shows the history and "+ Log a play" (by hand). |
| `game-pick.js` (+ `css/game-pick.css`) | Game Night Pick. Started by the host from "What are we playing?" → Let everyone vote. `rooms/<code>/pick`: bring (each player marks None/Some/All of their games; the host's whole collection by default; stand-ins bring none) → vote (pool = games here that fit the player count; up to 5 picks each; the host votes for stand-ins) → final (games everyone picked, or the top 3; one vote each; ties = die) → done. The host's phone moves it along; the winner becomes `rooms/<code>/boardGame`, so play history logs it. Lobby listeners call `renderPick(room)`; a banner reopens it after ✕. Cleared when the game starts. |
| `host-handoff.js` (+ `css/host-handoff.css`) | Who runs the room (v556). `hostTick(room)` runs on every room update and compares `rooms/<code>/host` with this phone's player. Leave / Change Host sheet, host presence (`hostAway`, onDisconnect) and the "Become host" card. `enterHostLobby`, `enterGuestRoom`, `nextHostId`, `removePlayerFromRoom` are in main.js. |
| `lobby-v2.js` (+ `css/lobby-v2.css`) | The tidy host lobby (Dec 2026). Re-arranges the classic lobby markup instead of replacing it: header with the room code button (opens the moved QR / Invite / Create card in a sheet), faces + count + table button ("Choose your table": Circle or Square, look = Classic Wheel/Table or Seats; look saved per phone in `sk_lobby_look_<shape>`), Invite/Create on the classic Square table, and a "Ready to start" checklist (Players · Game: Pick / Vote / Skip → `rooms/<code>/gameSkipped` · Who goes 1st, with the classic first-opt buttons and Start button moved in). Hooked from `renderLobbyList` (lobby-render.js) and `listenLobby` (main.js). **To go back to the classic lobby set `USE_NEW_LOBBY = false` at the top of lobby-v2.js** (or `localStorage.sk_lobby_classic = '1'` on one phone); the classic code is untouched. |
| `collection-discovery.js` | Game database and barcodes. `loadGameDatabase()` loads `data/games.json` (1,318 entries incl. 213 expansions with `expansionOf`, built from `BoardGameDatabase/source/`), adds player-made games from Firebase `communityGames/<slug>` (id `c:<slug>`, skipped when the database has that name; shown to other players only once approved in Review or added by 3 players, see `communityApproved` / `communityAdds`) and barcodes from `barcodeVotes/<code>/<uid>` (plus the older `gameUpcs/<code>`, one vote while nobody has voted) and `barcodeLocks/<code>`. `barcodeInfo(code)` says which game and whether it is confirmed. `learnBarcode()` saves this player's answer (a vote). `sendReport()` writes `reports/<key>/<uid>` (+ `reportNotes`). `markCommunityAdd()` counts a player-made game added to a shelf. Every shared write goes through `countedUpdate()`, which moves the account's daily counter `userDaily/<uid>` in the same update (the rules require it; limit in barcode-trust.js). If the new rules aren't published, barcodes fall back to `gameUpcs`. `shareHandAddedGame()` runs when a new game is saved by hand: name already in the database → just learns the barcode; barcode but unknown name → creates a community entry; no barcode → private note in `missingGames/<slug>/<uid>`. Scanning (Quagga): known → Library "Looks right?" (or "Is this your game?" when not confirmed); unknown → Library "New barcode" (pick a game or Create new game). |
| `barcode-trust.js` | Pure rules for shared barcodes (no Firebase): `barcodeStatus()` (locked · mine · confirmed · split · suggested; 3 agreeing players or a creator confirm, 3 reports unconfirm), `communityVisible()`, `isFlaggedName()` word filter (add words to `ANYWHERE` / `WHOLE_WORD`), `REPORT_REASONS`, `DAILY_LIMIT` (60 shared writes per account per day; the same number is in database.rules.json). |
| `review.js` (+ `css/review.css`) | Review, creator only (v530). Loaded by its own `<script type="module">` in index.html. Adds a Review row at the top of Profile → Settings for creators and a count badge on that row, the Settings tile and the home account button. Screen `#review-screen`: barcodes players disagree on or reported (Lock to a game → `barcodeLocks`, Reset votes), reported games (Dismiss, Remove game), new player-made games (Approve → `communityApproved`, Edit, Reject; rude names hidden until tapped), and "Remove everything from this player" (deletes their shared entries and sets `blockedUsers/<uid>`). |
| `demo-tour.js` (+ `css/demo-tour.css`) | "Try the Tour" (v532, missions v533), creator only for now. Loaded by its own `<script type="module">` in index.html. Wraps `window.openSidekickInfo`: creators tapping the Home Tour button (label `#home-tour-label` becomes "Try the Tour") get Dante's demo account; everyone else, and the old tours' `openSidekickInfo({ quiet: true })` calls, get the old behaviour ("Coming Soon..." for non-creators). Pages: Profile (real `#screen-profile` markup) with a welcome sheet → mission board (6 missions, count in the gold DEMO bar) → Add a game (Display Shelf, real Library classes + `coverHTML`), Find tonight's game (real Tonight pills + framed tiles), Game Night Pick (final-round tie you break), Stats + rivals (log a game, numbers update), Themes (swaps the body `theme-*` class while on that page, restores it on leave/close), Your own covers (color + pattern) → All of Legendary (tried ✓ / Try it ›, plans). All demo data is in memory: nothing is saved. `USE_DEMO_TOUR = false` turns it off; the welcome sheet also has "Open the old Tour". Avatar: `img/Dante2.png` (wizard cat). |
| `quick-game.js` (+ `css/quick-game.css`) | "Play a quick game" (v607): **Hot Potato** and **Bank or Bust**, two 5-minute games that teach SideKick on its real screens. Loaded by its own `<script type="module">` after demo-tour.js. Wraps `openSidekickInfo` (Home Tour button → chooser: the two games, plus the Tour for a Creator; `{quiet:true}` calls pass through). The guide (`#qg-coach`, `S.game`) walks the host through the real wizard and lobby and enforces Left / Clockwise, Victory Points on and 2 players (created players count). **No panel of its own:** turn-tracker.js draws the normal Simple turn screen and asks `window.quickGameView()` for `{ head, name, hero, line, scores, act, title?, who? }`; `act: null` = the normal Pass card or Nudge. Its buttons are `data-tt="quick" data-do="…"` → `window.quickGamePress`. While `body.qg-on` the new turn screens are always used, even with `?turns=original`. State in `rooms/<code>/quickGame` (`freshNode(game)`; `createdAt` marks one game). Bank or Bust: `{ passes, n, phase roll/banked/bust, turnPts, lastRoll, seq, who, banked, scores, over }`; Pass is locked until you bank or bust; the last pass of round 3 sets `over`. Hot Potato: `{ round, phase ready/play/boom, cat, used, endsAt (server time), burned, scores, over }`; the host starts rounds (`startRound`, 20 s plus up to 12 s + 3 s per player), `explode()` is a transaction by the host's phone, or by any other phone 2.5 s later. A tie for first after round 3 → **sudden death** (v608): `sd { n, in, was, winner }`; everyone not in it is marked `knockedOut` so passing skips them (`was` restores earlier skips, `endSudden`), whoever is burned is out, the last one left gets +1 and wins; Skip is off meanwhile. Bank or Bust ties → **roll-off** (v609): phase `tie` (host's button next) / `off`, `sd/rolls`; same `sd` and `enterSudden`; one roll each, highest gets +1 and wins, ties roll again; settled by `finishOff()` (transaction) once the last die has landed. Categories: `CATS`. `over` → the host writes `vpScores` and runs the real ceremony. **3D die:** `cubeHTML(face)` rests on the turn screen (`.qg-spot`); every phone that sees `seq` go up by one runs `startThrow()`, a layer (`#qg-throw`) aimed at that spot, lands at 1.15 s, gone at 1.95 s, and the die stays. Undo is off in both games. |

Older extracted modules (sound, i18n-data, feature-data, theme, tours,
collection-*, loot-shelf) work as before. My Collection, Collection Shelf and
Loot Shelf are no longer in the menu (the Library replaces them) but their
code is still here. Loot Shelf games are copied into the collection the first
time someone opens the Library.

Every file must import `collection-store.js` with the SAME `?v=` value. Two
different values load two separate copies of the collection, and screens
then disagree about which games exist.

## Rules that keep this working

1. **Each piece of state lives in exactly one file.** Other files read it
   through `import`. They cannot assign to it directly, because ES module
   imports are read-only. To change it from another file, call its setter:
   `set_roomCode(code)` instead of `roomCode = code`. Setters are at the
   bottom of the file that owns the state.
2. **HTML `onclick="foo()"` handlers call `window.foo`.** Those functions are
   assigned as `window.foo = function…` inside the module for that feature.
   Moving one to another module needs no change in the HTML.
3. **Feature modules import from `./main.js` and main imports them back.** This
   loop is fine as long as a module's top-level code (outside any function)
   does not *use* anything from `main.js` while loading. Code inside functions
   and event handlers can use anything. If a module needs to run setup code
   that touches core state, put that call in `main.js`.
4. **The state that `tours.js` writes through `window`** (roomCode, myId, isHost,
   localPlayers, currentUser, passDirection, feature flags, currentRound,
   roundsTotal, turnMode, speedMode, myName, myColor) must stay declared in
   `main.js`. The setter block at the end of `main.js` relies on it.

## Adding or changing a module

- Add `import './new-file.js';` (or named imports) to `main.js`.
- Add the file to `PRECACHE` in `sw.js` and bump `CACHE_NAME`.
- The new files don't need `?v=` cache-busting, because the service worker
  revalidates every same-origin file. Keep `?v=` on the older modules as it
  is, or drop it when convenient.
- Syntax check: `node --check js/<file>.js`. Node 22+ detects ES modules.

## Removed in v536
D&D turn components (`dnd.js`, `#dnd-overlay`, the `dnd` feature / `dndTurnComponents`), Practice Solo (`practice.js`, `#practice-coach`) and the unused Status Effects leftovers (`#status-alert-overlay`, `.status-*` styles, the Tools label) were deleted. Old rooms may still carry `features.dndTurnComponents`; nothing reads it.


## v573
- Profile: new **Rivalries** button opens `openRivalries()`; the Friends | Rivalries switch is gone from Friends (rivalries.js list title is now Rivalries, Back closes just Rivalries).
- Library Display Shelf: on a ranked list in ranked order, hold a game (380 ms) to pick it up and drag it onto another spot (`sdDown/sdMove/sdEnd` in library.js; near a side edge it turns the page). Holding a list chip (or right-clicking it) opens Edit list (`openListEditor`, v592). Sheets now sit above the rank badges (z-index 5).

## v574
- `dialog.js`: `showConfirm(msg, { title, ok, cancel, icon, danger })` and `showAlert(msg, opts)` — the app pop-up is now a card (css/host-menus.css): icon, title, message, main button over Cancel; `danger` makes the main button red. Icons: plus, flag, round, leave, crown, info, trash. Old one-argument calls still work.
- Host Menu pop-ups use it: Start New Game, End Game, End Round, Leave (player), Leave and End (host alone), No One to Pass To, Close the Room. Room Settings (`#midgame-settings-overlay`) and Manage Players (`#manage-overlay`), Nudge / Rounds settings and in-game Settings are `.skc-card.hmx-card`; turn direction is a segmented control (`.mg-dir-btn.on`, `mgHighlightDirection` in room-settings.js); the skip list rows are `.hmx-row` (manage-players.js).
- `game-tags.js`: "Style of game" tags are the player's own (no built-in list). Saved at `privatePhotos/<uid>/_tags` (+ localStorage). Games keep them in `mechanics` as names; old built-in keys show by their old name (`tagLabel`) and any tag already on a game is offered. Library: "New tag" in More filters and the game editor opens the Style tags sheet (`st.tagSheet`: add, ideas, delete with count). A game found in the database only gets tags the player already has.
- No sideways scrolling: vertical scroll areas get `overflow-x: hidden` (host-menus.css, library.css); the editor's rating stars shrink to fit; Profile buttons use `minmax(0, 1fr)`.

## v575
- Rivalry requests (rivalries.js): friends added to a new rivalry start as `members/<uid>/pending: true`. On their phone a pop-up comes right away (`#rv-ask`, waits until no game is running; Accept / Decline / Decide later), the request sits at the top of Rivalries (`requestCard`) and the Profile Rivalries button shows a red count (`#pm-rivalries-btn .pm-rv-badge`). Accept removes `pending`; Decline sets `declined: true` and removes their `userRivalries` entry. Declined people are dropped when a rivalry is read (`withoutDeclined`); the maker hears "<name> said no", and if too few are left the maker's phone deletes the rivalry. A pending phone adds no games. Database rules: members may hold `pending` / `declined` (true).
- Play to: "A number of wins" (− / typed number / +, 1–99) or "No end". Rules: `goal` is a number 0–99. Goals over 15 show a progress bar instead of dots.

## v576
- Rivalries can be about one game: "Which games count" in New rivalry = Any game, or One game (tap one from your collection or type any name). Saved as `rivalries/<id>/game`; `entryFor` / `claimFor` only count plays whose game name matches (`gameKey`: no case, spaces or punctuation). Shown as "<game> only" on the card and page. Log a Game fills that game in when you pick such a rivalry and only offers rivalries that match the game.
- Play to takes up to 3 digits (1–999). Rules: `goal` 0–999, `game` a string of 1–80.

## v578 — account levels
- `tier.js`: `tier()` = 'guest' | 'sidekick' | 'legendary' | 'creator' (`window.skTier`, `skIsLegendary`, `skAnyLegendary(uids)`). Stored at `tiers/default` and `tiers/users/<uid>` ('legendary' | 'sidekick'), written only by a Creator (rules). No entry = `tiers/default`; nothing read yet = Legendary. Body classes `tier-*`; `css/tier.css` hides what a level can't use. Event `sk-tier-changed`.
- `account-levels.js`: Profile → Account Levels (creator-only): the default level, find an account by friend code, and every friend, each set to Default / SideKick / Legendary.
- Free SideKick: no My Collection (tile hidden, Library won't open, Log a Game shows no shelf, no Full Shelf trophy, no collection in My Stats), no presets, no Arcane/Retro/Cozy themes, no Legendary avatars or title, can't start rivalries or run campaigns, 3 characters, 50 friends (Legendary 100). Profile card's third number is Friends. Keeps a game (room or Log a Game) only when a Legendary player was in it or it counts in one of their rivalries (`mayKeep` in play-log.js; Log a Game says why when it can't save); the Display Case shows only awards from kept games.
- No Account: Log a Game hidden on Home.
- Themes: NEW badges removed.

## v579: playtest fixes
- Reveals (Victory Points and awards) light up one phone, the winner's. A created player's shows on the host's phone: `winnerShowsHere(room, winnerId)` in timers-ceremony.js. Their award is not saved to the host's account.
- Most / Least Nudged are only given when somebody was nudged.
- Points entry (`#vp-overlay`, styles at the end of css/game-over.css): solid background, full-width buttons, one `.vp-row` per created player (`standinRow` in victory-points.js), and the row being typed in stays above the number pad (`.vp-typing`, `--vp-pad`).
- Game Over tells a free account when a game wasn't kept (`notKept` / `.pl-notkept` in play-log.js); My Stats says which games are kept. What is kept has not changed.
- main.js: a QR join fills in the saved name, color and avatar once sign-in finishes; the host's phone reloads the room's settings when it resumes in the lobby.

## v580: the winner's phone first, then everyone
- Each reveal has two steps: `reveal` (only the winner's phone, `SOLO_MS` = 2.2 s) then `reveal-all` (every other phone shows the winner's face, name and points or award through `showWinnerToEveryone` in timers-ceremony.js; the winner's phone keeps its confetti). For `ceremonyStep` and `vpCeremonyStep`. The voice says the name at `reveal-all`.

## v581: first-timer fixes
- Home's Tour button: the chooser shows "Take the Tour" only to a Creator; everyone else sees just "Play a quick game" (quick-game.js `openChooser`).
- A new room starts with Awards on (`resetCreateWizardState` in main.js). Presets keep their own setting.
- Turn times are recorded for the awards even though the Timers feature is hidden: `rooms/<code>/turnClock` + `playerTimes`, `turnTimeUpdates` in timers-ceremony.js. This gives Most / Least Time Taken (The Tortoise, Lightning) in every room with Awards on.
- Pass cards: `fitNames` in turn-tracker.js sizes the name to the card (two lines if one would be small), so names are never cut.

## v582: Account Levels layout
- account-levels.js: one search field (name or friend code), your friends, "All other accounts" (opens, 25 at a time), then "Everyone else: Starting level" (`tiers/default`). Rows show avatar, name, code and level.
- All accounts = `friendCodeIndex` + `users/<uid>/preferredName|avatar|color`. New rules (publish in the Firebase console): Creators may read the whole `friendCodeIndex` and those three fields, nothing else in `users`. Loads up to 500 names, one account at a time; past that it needs a real index.

## v583: free accounts get My Collection, up to 10 games
- `FREE_GAMES` / `collectionLimit()` in tier.js (`window.skCollectionLimit`). library.js asks before every new game (`shelfFull`, `showFull`, `saveNew`); collection-store.js refuses an 11th as the last stop. More than 10 from an earlier Legendary time all stay; only adding stops.
- Left out for free accounts: own photos (ones added while Legendary stay), Top 10 and custom lists, presets on the game page. Favorites, Find a Game, Display Shelf, tags, ratings and barcodes are in.
- A free account keeps plays of games on its shelf (`onMyShelf` in play-log.js), besides plays with a Legendary player and rivalry games.
- Full Shelf trophy, My Stats and the Profile card's "In collection" now count for every account.
- The limit is in the app only; the database rules don't enforce it yet.

## v584: one of each for free accounts, and an account offer for guests
- `FREE_ONE` / `atLimit` / `showLimit` in tier.js: a free account can start 1 rivalry, run 1 campaign and save 1 preset. Buttons are always shown; the limit is explained when it is met (`canStart` in rivalries.js, `canGM` in rpg.js, `presetLimitMet` in tours.js, last stop in `saveVoicePreset`). Joining is unlimited; ones made while Legendary stay.
- `guest-keep.js`: Game Over shows a signed-out player "You won 2 trophies! Create free account". Guests' trophies wait in `sk_awards_guest`, games in `sk_plays_guest`; the first sign-in after tapping (within 14 days, `sk_guest_claim`) moves that name's into the account (`keepPlays` in play-log.js; awards get `kept: true` so a free account's Display Case shows them).
- Presets on a phone are cleared when a different account signs in that has none (`sk_voicePresets_uid`).

## v585: themes by account level
- No account: Classic only. SideKick: Classic plus six colors of it. Legendary: also Arcane, Retro and Cozy (to be reworked). The 15 older themes are gone; `themeName()` in theme.js gives anyone who had one the nearest color.
- `css/color-themes.css`: `body.color-<name>` swaps the accent variables. New CSS must use `var(--accent)`, `rgba(var(--accent-rgb),…)`, `--accent-light` or `--accent-soft`, never a purple hex, or it stays purple in the other colors. Player colors that fall back to `#7c5cbf` are meant to.
- Classic's rules in styles.css start with `body:not(._)…`, which keeps the weight the old list of excluded themes gave them.

## v586: Purple, Yellow, and pictures of the Legendary themes
- "Classic" is now called Purple (its id is still `default`). Red is deeper. Yellow is new and is the one light accent: text on `var(--accent)` must be `var(--on-accent, #fff)`, and accent-colored text `var(--accent-ink, var(--accent))`.
- A SideKick account sees Arcane, Retro and Cozy grayed out with a lock. Tapping one opens `theme-preview.js`: swipeable pictures from `img/themes/` and "Upgrade to Legendary". Take new pictures when a theme is reworked.

## v587: the phone's keyboard for text, our number pad for numbers
- `keyboard.js` is only a number pad now. A new number-only field: add it to `NUM` there (`neg` for a ± key, `edit` if digits are corrected rather than replaced). A new text field needs nothing.
- `keyboard-space.js` fits whatever full-screen layer holds the field into the space above either keyboard (`.kb-fit`, `.kb-fit-in`), so new pop-ups work without extra rules. It replaced the overlay code in avatars-profile.js that moved pop-ups to 25 % of the height.

## v588: collection photos are downloaded once per phone
- `photo-cache.js` keeps this phone's photos in IndexedDB. `collection-store.js` compares versions (`privatePhotos/<uid>/_photos`) and downloads only new or changed photos; the first load of an account after v588 downloads everything once to write that list. No rule change.
- A save sends the photo only if it changed. A photo that couldn't be loaded is never removed by a save (before v588 editing a game right then deleted it).
- Always save photos through `saveCollectionRecord`, never straight to `privatePhotos/<uid>/<id>`: the version has to change with it.

## v589: friends load light
- At start `friends.js` follows only `CARD` fields of each friend (name, avatar, color, title, gameCount). `getFriendProfile(uid)` has collection, lists and awards only after `loadFullProfile(uid)`, which the friend's profile page calls; check `fullProfileState(uid)`.
- `users/<uid>/gameCount` is written by collection-store.js whenever the number of games changes.

## v590: adding and editing games
- library.js `render()` redraws; when the same screen is redrawn (`screenKey`) it keeps its scroll and skips the slide-in. Color and pattern taps only call `repaintCover`, no redraw.
- "Looks right?" takes a photo before the game is added: the editor's Camera / Gallery / Paste and crop step work on `photoDraft()` (the editor's game, or the one being added). The photo is saved with the game in one save.
- Text can't be selected anywhere except in fields. If something must be copied, give it a Copy button.

## v591: cover styles while adding
- "Looks right?" offers every cover color and pattern, for free and Legendary accounts (`colorSwatches` / `patternSwatches`, shared with the editor). The game page has one way into Edit: the button at the top right.

## v592: calmer My Collection
- Game page: facts once; rare actions in the ⋯ menu (`st.gameMenu`; any choice closes it first). A tapped play opens `openPlay` (play-log.js) with Delete; `clearGameHistory` is the menu's. Who wins shows under "See all".
- Find a Game: Type matches any of a game's types, not only the one on its tile. Solo (`st.solo`: tagged solo or 1 player) and favorites are switches in More filters. Tags are made only from Edit game.
- Lists: the header has Edit list instead of +; the shelf ends with an "Add to…" tile (`addTile` in layoutPages). One edit screen per list, no chip menu.
- Edit game: cover, notes and barcode are sheets (`st.edit.sheet`, `renderEditSheet`). Custom play times: `parseTime` reads 3h, 1h 30m, 1-2 hours; `cleanTime` saves them as minutes ("180 min"), which the other modules expect.
- `render()` keeps an open sheet still (no second slide-up) and keeps its scroll.

## v593: one word, "collection"
- What players read says collection (or My Collection), never shelf or Library, except the Display Shelf view. Ids and code names (`view: 'shelf'`, library.js, the `shelf` trophy, now shown as Full Collection) are unchanged.
- Add a game: `.lib-add-head` (search, Scan, Not listed? Add it by hand) stays in view; only the results scroll.

## v594: calmer menus outside My Collection
- Settings is a full screen in index.html (`#account-settings-overlay` > `.set-screen`, css/sheets.css `.set-*`). A new on/off setting: a `.set-row` button with `role="switch"` and an id, then `wireSwitch` + `setSwitch` in haptics.js. Sign Out lives here, not on Profile. review.js puts the creators' Review row at the top of `#settings-body`.
- Edit Profile uses the Create Player card (`.skc-*`); avatars-profile.js `updateEditProfilePreview` keeps the face, color ring and name live, account.js the title.
- Roleplaying, Game Master's campaign page: Start session first; `settings`, `invite`, `journal` and `member` are sheets. A sheet opened from a sheet carries `from`, and `sheetBack()` returns to it. The player's page is unchanged.
- Log a Game: `game.type` is what players read (Co-op, Party, Teams, Versus, Solo); `game.kind` only decides which outcomes come first and whether a rivalry counts. All outcomes always show, so there is no co-op switch. The Save button says what is missing.
- Names: the Profile button is Tools; Random Number is Dice and Numbers; "Log a play" is Log a Game.

## v595: notes with sections, half stars, custom length
- A collection game's notes: `notes` (general text) and `noteParts` = [{ t: name, x: text }]. One sheet (`notesSheetHTML` in library.js) for the game page (saves when it closes, `st.noteSheet`) and Edit game (saves with the game). Preset names are `NOTE_TAGS`; names a player made are offered on their other games. Empty sections are dropped on save.
- Rating: `.lib-rstar-fill` is a full-size star cut with clip-path. Don't size it by width: the page's svg max-width rule shrinks the star.
- How long?: `TIME_CHOICES`, `customTimeHTML` and `readCustomTime` in play-log.js serve both Log a Game forms. Plays saved as 180 minutes before (3h+) show as 3h.

## v596: S-Tier lists, hold to reorder
- A list has `style`: `ranked`, `tier` (with `tiers` = { gameId: 'S' }), `order`, or '' (Favorites and lists from before v596: A–Z on the shelf until they are reordered). `ranked` stays in step with it. `tierGroups` (lists-store.js) groups the ids; a game without a tier is "Not placed yet".
- Edit list: rows are dragged by holding them anywhere (`rd*` in library.js; a mouse needs no hold). The rows move in the page and `saveRowOrder` reads order and tiers back from it. Arrow keys on a row do the same. `render()` waits while a row is held.
- Shelf: a tier list in "Tiers" sort is `layoutBoard`, not pages; `sd*` moves covers between tiers. Friends see the letter on the cover (`coverHTML` `opts.tier`).

## v597: ready-made lists, group tier lists, sharing, smoother shelf drag
- Shelf drag (`sd*` in library.js): the page isn't redrawn while a game moves. `sdMove` compares the middle of the picked-up cover with fixed places (`sd.slots`), never with what is under the finger, because covers are still gliding. `slide()` moves nodes and glides them from where they are.
- `special-lists.js`: Shelf of Shame, 10×10 Challenge, Game Night Bag, Loaned Out. Lists with a style of their own and an `extra` object (`cleanExtra` in lists-store.js); always private; drawn as rows by `layoutSpecial`. Fixed ids: `l_shame`, `l_bag`, `l_loan`.
- game-pick.js: `bagEntry()` answers "What did you bring?" from `l_bag` (host at the start of a vote, guests once per vote while they haven't answered). Lent games (`l_loan`) are left out of "all".
- `group-tiers.js`: `groupTiers/<id>` and `userGroupTiers/<uid>/<id>`, new in database.rules.json. In library.js a group list has the id `gt:<id>`; always use `findList` / `keepList` / `itemsOf`, not `getList` / `saveList` / `games()`, for a list that may be one.
- `list-picture.js` draws a list on a canvas for the Share sheet. Nothing is uploaded.

## v598: search keyboard loop in Find a Game
- The keyboard opening or closing crosses the short-screen limit (700 px). That now swaps only the filters (`swapTonight`), never `render()`. The search box takes focus only when its button is tapped (`st.searchFocus`), not on every redraw: focus() on Android reopens a keyboard the person just closed.

## v599: Themes and Tools as full screens
- The rule: a place you go to is a full screen with a back arrow; something over what you're doing is a pop-up with an X.
- Themes (`#themes-overlay`): `.set-screen` like Settings. The sample on top is styled by the live theme, and `markTheme` (theme.js) names it. A color's tile is drawn from `--sw` (color-themes.css); a Legendary tile shows `img/themes/<id>-home.webp`.
- Tools (`#tools-overlay`): one markup, two looks. `openToolsOverlay(true)` (Profile) adds `.tools-full`: full screen, z-index 9400, and it stays open under a tool's pop-up. Without it (Host Menu, in a game) it is the pop-up, as before.

## v601: Edit Profile as a full screen
- `#edit-profile-overlay` > `.set-screen.skc-card.ep-screen`: header, `.set-body.ep-body` (scrolls), `.ep-foot` (Save, never scrolls away). css/sheets.css. While the phone's keyboard is up (`.kb-fit`, keyboard-space.js) the picture shrinks beside the name.
- `closeEditProfileOverlay` asks before dropping unsaved changes. `saveEditProfile` closes it without asking.
- Any `.skc-card` pop-up with a field: its `.skc-primary` button sticks to the bottom while the keyboard is up.

## v603: lists row, list order, Showcase
- The lists row above the shelf and the Your lists sheet were replaced in v604. The order of the lists is `listsState.order` (ids, `gt:` too), saved at `privatePhotos/<uid>/_listOrder`; always show lists through `inOrder()` / `myLists()`.
- Showcase (`st.show`, `drawShowcase`): the current list, in its current sort, with no other controls. Look: `sk_showcase_look` on this phone. A game opened from it comes back to the same place (`st.showTop`).

## v604: My Collection in three tabs
- `goTab('shelf' | 'lists' | 'browse')`, saved as `sk_library_view`. Shelf is every game (`st.view` 'shelf', `st.list` 'all'); the Lists page is `st.home`; a list open from it is `st.view` 'shelf' with `st.list` = its id (`openList`, `toLists`). `tabOf()` says which tab is lit.
- Lists page: `listsPageHTML`, cards in `#lib-all-lists`. Dragging a card uses `rd*` with `rd.cards` (fixed places in the grid, `rdPlaceCard`).
- ⋯ (`st.more`, `moreHTML`): Sort and Showcase on the shelf; Edit list, Sort and Share on a list.
- Find a Game keeps the one-tap filters (Brian prefers them to pick-from-a-sheet buttons).

## v610: Counters
- Room data: `rooms/<code>/counters` = `cfg` (list, may, look) and `v/<counter>/<player id or table>`. A number that isn't there is still at its start number, so Start Game only clears `v`. No database rules needed. `clean()` checks everything read from a room or preset.
- Host side: `draft` in counters.js is what Step 3 / Room Settings show; `window.featureCountersEnabled` reads and writes it. `countersForRoom()` goes into the room when it is made or set up again, `counterUpdates()` for Room Settings in a game (other counters keep their numbers), `loadCounters()` fills the draft. Presets carry `features.counters` (the settings, or false).
- Turn screens: `counterView(s)` (null = none; quick games never) decides the look: one counter = Life ring or Tank on your turn in Simple, a − / + bar everywhere else; two or three = chips (`.tt-chips`) with a panel in the middle. Circle and Square show every number, and a tapped player gets the −5 −1 +1 +5 pad in the place of Pass / Nudge (`counterAct`). "Everyone" in the bottom bar opens the dial from Simple.
- Ghost: changes stay in `delta` on the phone until `keepCounters()`: Keep, passing, closing a chip, the turn moving to another player on this phone, or the game ending. They are added in a transaction, so two phones changing one number both count.
- Parts that change with every tap have `data-slot` and are filled by `fillCounters()`; the − and + buttons are never redrawn, so holding works.
- Points fill in the Victory Points screen (`counterPoints`), only when each player has their own.
- main.js is not changed. `wire()` in counters.js wraps createRoom, startNewGame, saveRoomChanges and togglePresetFeature on window, and `watchRoom()` follows the room by itself, like quick-game.js.
- Fixed: "Back to Lobby" after changing settings from the lobby now saves them (`returnToLobby` in `wire()` calls `saveRoomChanges`); it used to drop them, for every feature.

## v611: the Tank in every view
- Before, the Tank was only drawn in Simple on your turn. `shown.tank` is now true on your turn in Simple, Circle and Square (`.cn-tank` behind the frame). While you wait, your bar is the tank (`.cn-bar.tank`, `.cn-fill`). `level()` says how full, `glow()` how dark the liquid must be.

## v612: Presets (saved players, game presets, groups)
- A player is one person, a game preset is HOW a game is played, a group is WHO plays (in seat order, plus a usual game).
- Data: `privatePhotos/<uid>/_players/<id>` and `_groups/<id>` (people.js; owner-only rule, no rule change). NOT under `users/<uid>`: friends can read that. Person keys: `me`, `p:<saved player>`, `f:<friend uid>`. Game presets stay in `users/<uid>/voicePresets`; new ones have no `profile`, and hosting always uses the account's own name, color and avatar (an old preset's `profile` only fills what the account lacks).
- Limits in tier.js `FREE_ONE` (third number = how many, default 1): 4 players, 1 group, 1 game preset.
- presets.js wraps `openStandinOverlay` / `createStandinPlayer` (info-overlays.js) because every place that adds a player calls those. tours.js loads late, so its `openVoicePresetEdit`, `openPresetForGame` and `openVoicePresetsOverlay` hand over to presets.js themselves. The old editor (`#voice-preset-edit-overlay`, setup-v2.js `dressPresets`) is no longer opened and can be removed later.
- host-presets.js wraps `showCreateRoom` and `createRoom`. `createRoomFromPresetId(id, seats)`: seats() returns `{ me, players, room }`.
- Seats: on the Square table the turn order follows the seats, so `tableForSeats` (lobby-table.js) lays out the group, with a free seat for each invited friend; `seatFriend` moves them there when they join. In Circle only `order` is set.
- Not shown on the tour or when signed out.

## v613: Host Room tabs
- host-presets.js draws `#host-start` in `#screen-create`: `.hs-tabs` = title and tabs shown (step 1 or a list), `.hs-on` = a list tab, the steps are hidden. A MutationObserver on step 1's `collapsed` class hides the tabs from step 2 on. Replaces v612's "Who's playing? / What are you playing?" screen.
- `st.open` is true only between `showCreateRoom` and the room being made, so editing a room's settings from the lobby has no tabs.
- `holding` = a group on its way through the steps ("Set up a new game"); Back returns to the Groups tab.
- No tabs when signed out, on the tour (`skInTour`), or in a quick game's guide (`skInQuickGuide`, quick-game.js), because those walk through the steps.
- `openHostStart({ group })` opens Groups with that group's game sheet; `skEditGroup('')` / `skEditPreset('')` (presets.js) open an editor on its own.

## v614: Choose How To Host
- Host Room always opens with no tab picked (`st.tab === ''`, class `hs-choose`): three big `.hs-pick` buttons. The SAME three buttons shrink and move up to be the tabs (CSS transitions on `.hs-pick`), so `frame()` draws them once and `draw()` only fills `.hs-body` and `.hs-over`; redrawing the buttons would kill the motion. Names: New Room, Preset Games, Preset Groups. "Last tab" is gone.
- Back: sheet, tab, choice, Home.
- Preset Games > Host opens `whoSheet` (groups, or a new lobby); with no groups saved it hosts at once. `skHostPreset(id)` does the same from Presets and a game's page.
- Preset Groups > Pick a game opens `gameSheet`: presets (Play), the rest of My Collection (Set up, at most 60 listed; search finds the rest), a typed name, or no game yet. A game with a preset is listed once, as the preset.
- "Set up" holds the group (`holding`) and the game (`window._skPendingRoomGame`), and shows both on one card (`.hs-both`) from step 2.
- presets.js and host-presets.js import each other: don't call anything from presets.js while host-presets.js loads (hence `picks()` is a function).

## v615: Screens fit the phone
- Why: the old shrinking (`rescaleCurrentScreen`, main.js) scales `.screen-content-scaler` toward its middle and can't see content inside an inner scroll box, so the setup steps were cut off on most phones, Profile lost its last row, and the lobby's panel floated. It now only does Home and the old shelves.
- `FIT` (fit-screen.js): screens to be seen whole: `[selector, smallest size]`. Too tall → a little smaller → `fit-tight` (spare lines step aside) → smaller still → below the smallest size it scrolls, with the main button held in view (`fit-more`). `LISTS`: scroll at full size, `sk-more` fades the edge.
- How: the box is laid out at 100% / `--fit` and scaled down by `--fit`. Don't use CSS `zoom`: Safari leaves rem sizes alone inside it. A FIT box needs a limited height (height or max-height), or it can't tell that it is too tall.
- While the phone's keyboard is up, keyboard-space.js is in charge and FIT steps back.
- Never `min-height: -webkit-fill-available` on a `.screen`. Pop-ups that can fill the page keep `env(safe-area-inset-*)` free.

## v616: the lobby's Game row only when it matters
- The game is only for play history, so `#lv2-row-game` shows when anyone at the table has an account (`authUid` in the room's players, or this phone is signed in), or a game or vote is already set (`gameRowOn`, lobby-v2.js). It slides in when someone with an account joins, with one line saying why (`#lv2-game-why`) if the host has none. No row: Start says "Start Game". Vote is hidden when nobody could bring games.
- The game picker (play-log.js) doesn't mention a collection to a host without an account. A signed-out phone can't read other players' collections (database rules), so choosing from their games goes through the vote.
- Game Over with no game picked names the winner from Victory Points (`scored` in drawGameOver). Still nothing is recorded without a game. All scores 0 = no winner.
- Game Night Pick: a host with no games starts as "Brought nothing tonight", not "whole collection (0)".
- The lobby title no longer gets cut on phones under 375 px.

## v617: covers travel (step 1 of the screen movement mockup)
- `cover-flight.js`: `take(el)` before the screen changes, `fly(from, el)` after the next one is drawn. Two copies on `<body>` (`.sk-fly`, taps go through) move with transform only; the real cover stays hidden until they land. 0.5 s = `MOVE` there, `--move` in library.css, `--e` in presets.css: change them together. Reduce motion: `take` returns null and every screen changes as it did before.
- Shelf, Find a Game, Showcase, Edit list <-> game page: `travel` in library.js, called by `render()`. The screen being left is lifted out and fades over the new one (`.lib-leaving`, ids removed so nothing finds it). `.lib-rise` / `.lib-fade` bring in the rest; `--past` lets a redraw carry on instead of starting over. A cover that isn't on screen doesn't fly.
- Play this tonight: the cover goes to "for <game>" under Choose How To Host, then to the tab's own line (`.hs-for`) or New Room's "Tonight" note (`coverHere`, host-presets.js). `--more` makes room for it above the buttons.
- Back from Choose How To Host after Play this tonight returns to the game's page (`skBackToGame`), not Home. Opened from Home it still goes Home.
- `node --check` on a .js file here misses clashes between imports and other names: check a copy named .mjs, or load the app.

## v618: a duel and a trophy travel too (step 2 of the screen movement mockup)
- `cover-flight.js`: `take(el, key)`, `flyAll([...])` moves several things together, `lift` moved here from library.js. `mover(root)` does the whole trip for a screen that draws itself with innerHTML: `go(parts, how, draw)`, `again()` after drawing the same screen again, `stop()`. It puts `.trip-in` / `.trip-back` on the screen (not `.sk-back`: that is the app's round Back button). The layer goes above the screen it lands on. A copied trophy gets its own gradient ids.
- Duel: the bottom sheet is now a page (`renderSetup`): list <-> setup <-> the started duel, with the icon and name (`.dl-fly-ic`, `.dl-fly-name`) travelling. The started duel shows its icon in the header on every phone, so the ready card no longer repeats icon and name. Host's Back from a started duel goes to its setup page (it still removes the duel for everyone); New duel on Results goes to the list. The list keeps its scroll place. `S.making` stops a double tap from starting two duels. `move.stop()` when a game starts: nothing else moves then.
- Display Case: `.dc-stand` wraps the trophy on its shelf, in the list and on its page; those travel. Back, and Move to another spot, return you to where the case or list was scrolled.
- back-nav.js: phone Back in Duel presses the Back of the screen on top, never one that is still fading out (`:scope > .fr-screen`).

## v619: Start Game, on every phone (step 3, the last of the screen movement mockup)
- New `start-game.js`. `showScreen` (main.js) calls `leaveLobby(id)` before it changes the screen; `drawTurnTracker` calls `gameDrawn(root, activeId)` after each draw. The first draw starts the movement, later ones keep the real faces hidden until the copies land.
- The turn screen (`.trip-over`) opens with a clip-path circle from the 1st player's seat, over the lobby (`.trip-under`, hidden in light mode because in-game is dark). Square to Square: cards, faces and the table strip. Circle to Circle: the whole dial. Everything else: each face flies to where that player is (big face, line-up, seat, dial, Pass card).
- Ends at once when the turn moves on, the view changes or the screen changes. Plain switch for: joining late, reopening, reduce motion, Speed Round, the original turn screens.
- `data-p` = player id on lobby seats and dial players (host and guest) and on every `.tt-face`. `data-pid` is still only on the host's, for drag and tap.
- `cover-flight.js`: `skip` leaves a part out of a copy (the face on a card flies by itself, so it stays round); `flyAll` measures everything before it changes anything.

## v620: no blink at the end of Start Game
- `start-game.js`: when `.trip-over` came off, `.screen.active`'s own `screenFadeIn` started over (the turn screen went to opacity 0 and back in 0.2 s). The screen now keeps `animation: none` until another screen opens.
- `cover-flight.js`: a copy keeps `--gold`, `--pill` and `--ink2` from its screen. In Circle the active slice had no gold outline while it moved, and it popped in at the end.

## v621: Step in, from page to page
- New `pages.js` (0.6 s, Brian's pick C). It watches which page is on top, a `.screen` or a full page in `LAYERS`, and moves when that changes: deeper = in, up = back. Nothing calls it when a page opens or closes. **A new full page: add its id to `LAYERS`** (or `QUIET` if it has its own entrance).
- A page that closes is emptied at once, so its content goes into a stand-in (`.page-ghost`, inert, no taps) that fades out. A screen that is left stays as `.page-under` meanwhile.
- Pages inside a page call `page(el, key, depth)` in their render: Friends, Rivalries, Presets, Roleplaying, Log a Game, My Collection, Display Case. Same depth = no movement (tabs, wizard steps).
- No step: pop-ups, passing a turn, ceremonies and Game Over opening, the guided tour (`#tutorial-coach`), reduce motion, and whenever something travels by itself (`flying()`, `.trip-over`, `.lib-leaving`). `cover-flight.js` `take()` puts a page that is still coming in into place first (`beforeTake`).

## v622: a QR code skips the access code
- Opened with `?join=1234` (room QR), `?rpg=ABC123` (campaign QR) or `?qr=1` (the "open SideKick" QR, for posters and cards), the access code screen never shows. The small script after `#password-gate` in index.html sets `window._skFromQR`; `syncPassword` (main.js) then saves the current code on that phone, so reloads and later visits are open too. `sk_from_qr` in localStorage covers a reload before that save.
- Opening the plain address still asks. Changing the code in Firebase asks everyone again, QR players included, the next time they open SideKick; scanning a QR lets them back in.
- It keeps strangers from wandering in, nothing more: anyone who knows the link format can type it.

## v623: Circle and Square, redesigned (Brian's pick from the canvas "SideKick: Circle and Square, redesigned", Round 2)
- New `turn-table.js` works out where everyone sits from the room that `.tt-mid` has, and is drawn last. A `ResizeObserver` draws it again when that changes. `.tb` on `.tt` = one of the two tables is on. The v566 versions (`circleHTML`, `squareHTML`) stay behind `USE_TABLES`.
- Square is turned per phone: the side you sit on (`squareSeats`) is at the bottom. End = tall table, long side = wide. Each side is spread evenly; empty seats keep their gap. More than 10 players = Circle. If the turn order isn't the seating order there is no line; the next player gets a gold ring. A created player's turn is shown from the host's seat.
- Names: `fitText` measures in the font that is on. Never "…": two lines, then smaller, 12 px at the least.
- Clocks: `[data-t]` spans, filled by `fillTimes` each second, so no button is replaced under a finger. Turn and countdown in the middle of the table, round and game at the top.
- **All three views:** Nudge has its own place, with "You're up in N turns" (`.tt-up`, `upHTML`) between it and the bottom bar. Simple's line-up moved there from `.tt-mid`. The Pass arrow points the way the turn goes; one button = arrow, name and face centered.
- **Pass wakes up** (`turnArrived`, `PASS_WAIT` 1500 ms): only with Nudge on, and only when the turn came from another phone. Meanwhile taps on Pass, the table and the counters do nothing (`.pass-wait`); the top and the bottom bar work. Not for the first turn, a created player after you on the same phone, or the quick games.
- `start-game.js`: with the new tables each face flies from the lobby to its seat (the whole-dial and seat-card moves only happen with `USE_TABLES = false`).

## v624: the Player Lobby uses the game's tables (canvas "SideKick: Circle and Square, redesigned", page Player lobby)
- New `lobby-tables.js` + `css/lobby-tables.css`. Seats, line, table and the words in the middle come from `turn-table.js` (`circle`, `square`, `line`, `board`, `middle`), so lobby and game can't drift apart. Change the look there.
- **The earlier lobby is still here:** `USE_LOBBY_TABLES = false` in lobby-tables.js, or `?lobby=original` once on one phone (`?lobby=new` undoes it). That is the wheel (turn-dial.js), the seat cards (square-table.js) and the guest's "JOINED ROOM" screen. Its styles are all scoped to `body.lobby-tables`, `.lt` and `.lt-wait`.
- Host: `afterRender` (lobby-v2.js) calls `drawLobbyTable`. Seats keep `.lv2-seat` / `.lv2-ghost` / `data-pid` / `data-slot` / `data-cell` / `data-end`, so tap, drag and Random are the same code. An unchanged table is not drawn again; nothing is drawn while a player is dragged or Random runs.
- Square for the host is `square(..., open = true)`: all 10 places, "+" or "Empty". A player can be dropped on a "+" now (`moveSeat`): the seat goes along, no empty one stays behind.
- Guest: `buildGuest` moves the existing pieces (`#wl-code`, `#wl-game`, the Game Night Pick button, "Waiting for host", `#wl-view-toggle`) into the turn screen's layout once. The table is in the same spot before and after Start Game. If the turn screen's gaps change, change `.lt-wait` too.
- Dragging with a mouse never worked on seats with a picture (the browser dragged the picture): `dragstart` is stopped now, in both looks.
- The "Tap a player..." bubble covered Start; hidden, the middle of the table says it.
- turn-table.js: 7+ players with little height get a wide oval; people at the ends of a short Square stay inside it.

## v625: Manage Players uses the game's tables; Join Room moves from step 1 to 2
- **Manage Players** (`manage-players.js`): `drawManageTable` puts lobby-tables.js's table (`manage: true`) in `#mg-lt`: whose turn it is, the gold line to the next player (skipped players are passed by), ✕ on everybody but the host. "Table" is called Square; it opens on the shape the room plays on. The wheel and the old table are still drawn, hidden; they show again with the earlier lobby (`USE_LOBBY_TABLES = false`, `?lobby=original`).
- Dragging: `bindSeatDrag(box, redraw)` in lobby-v2.js serves the lobby and this table. `swapOrder` keeps the turn (and Undo) with the same player when the game is on; before, swapping whoever had the turn gave it to the other one.
- **`step-move.js`** (Join Room): wraps `joinNextStep` / `expandJoinStep`, measures before and after, and lets the title, the player's card and the room code card travel (0.52 s, pages.js's easing). The real screen switches at once; copies are `.step-ghost`. While it runs `#join-cards-area[data-moving]` is left alone by fit-screen.js. Plain switch: reduce motion, guided tour.
- The older scaling of `#scaler-join` (main.js) is off (css/setup-v2.css): fit-screen.js fits this screen, and the second one came 0.2 s later and moved everything again.

## v626: a screen you leave stays as it was while it goes
- Leaving Join Room, Room Settings or a lobby resets it at once, and pages.js then moved the emptied screen: a flash of step 1. `pages.js` now copies the screen at each tap on a button (`last`, about 0.2 ms, not for taps on the turn screens) and `picture()` moves that copy. Kept for 6 s, because closing a room waits for the internet.
- Resets that go by class (`.create-step`) reach the copy too, so it is put back before it is seen. fit-screen.js leaves `.page-ghost` alone.

## v627: Host Room moves from step to step
- `step-move.js` now does Join Room and Host Room (`PLACES`): Create Player → Turn Direction → Game Features, and Edit back. The card folds into its line, the next one rises from under it, the title changes over in place, the bar fills.
- Signed in, the three choices on top (New Room, Preset Games, Preset Groups) go at step 2. They used to vanish in one frame and everything jumped up; now they fade up while the rest travels. `#screen-create.hs-leaving` keeps `#host-start` drawn until then (css/presets.css).
- Next without a choice made still only shows the warning.

## v628: no jerk between the steps
- Host Room was sized by two systems. main.js's older one (`#scaler-create`) came about 0.15 s into the movement, after real taps, and moved everything the other way. It is off here (css/setup-v2.css), as it already was for Join Room; fit-screen.js does the sizing.
- `refit(area)` (fit-screen.js) sizes the new step before step-move.js measures it. Before, it was sized again when the movement was over.
- `.fit-free` (fit-screen.js): nothing to scroll, so the cards' glow isn't cut off at the sides. While a card folds, its glow has a copy of its own (`.step-glow`).
- `button:hover` makes a button 3% bigger only with a mouse (css/styles.css). Phones keep :hover on the last tap. A step's line never changes size.
- To test movement, use real taps (touch), not `createNextStep()`: only taps showed the first one.

## v629: Exit icon; "What do these do?" is a page
- Exit on the turn screens (`I.exit`, turn-tracker.js) and the `leave` icon in every Leave pop-up (dialog.js) are the same drawing: an arrow to the left, into a bracket. Change both together.
- "What do these do?": a full page with a back arrow (was a pop-up on a pop-up with an X). `feature-help.js` draws the list and each feature in `#features-help-overlay`; it is in `LAYERS` (pages.js) and calls `page()`, so it steps in and out like Settings and Friends. `#info-overlay` is gone; `showFeatureInfo(key)` still works from anywhere.
- `FEATURE_INFO[key]` is now `{ lead, points: [[title, text]] }` instead of `{ title, body }`. Names and short lines come from i18n, the same as on the feature cards.

## v630: Log a Game is there from the start
- `sk_level` (localStorage) is the last known `tier()`. A small script right after `<body>` puts its `tier-*` class on before anything is drawn; tier.js leaves it alone until sign-in has answered, then corrects and saves it. It is only for looks: `tier()` still says 'guest' until sign-in answers, and the database rules decide what is allowed.
- tier.js now also listens to `onAuthStateChanged`, so a level shows at once instead of at the next 1.2 s check.
- A button that can be tapped before sign-in has answered: `await signInSettled()` (tier.js) first, as `openLogGame` does.

## v631: Awards off by default; the quick game guide covers nothing; dice land facing you
- A new room and a new game preset start with Awards off (`resetCreateWizardState`, main.js; `gameDraft`, presets.js). Saved presets keep what they had.
- `#qg-coach` has the top of the phone to itself: `--qg-h` (its height + 8 px, on `<body>`) moves Home, Host Room and the lobby down while `body.qg-guiding`. Their corner buttons are `absolute` then, so they move along. Keep a step's text to two lines at 390 px. It hides while someone types (`kb-open`) and goes the moment the turn screen opens.
- Dice: `TILT` (quick-game.js) and `restFor` (dice-throw.js) land the rolled side straight at you. The still dice on the Random Number buttons stay turned a little (`turned`).

## v632: the quick games look like Circle and Square
- `.tt` gets `.tb` during a quick game too (turn-tracker.js), so background, Pass, corner buttons and dock come from turn-table.css. `s.tables` stays false: there is no table, the die or potato is in its place.
- `.tt.tb .qg-act` (quick-game.css): Roll, Roll again, Bank and the host's buttons have the height of Pass (`--ph`).
- Waiting: "You're up in 2 turns" is under Nudge (`upHTML`), as in a real game. Not while a message is up (`quick.title`).

## v633: no mail address in the code
- The access code's Creator bypass uses `isCreatorUser` / `isCreatorByEmail` (creators.js). The Contact page's address is only in `data/contact.json`.

## v634: the account button is right from the start; exit icon in the guests' lobby
- `sk_hey` (localStorage) is the last "Hey Brian!". Used until sign-in answers (`_skSignInKnown`, event `sk-signin-known`, both from tier.js), and only when `sk_level` isn't guest. Tapping it early waits for sign-in.
- Three places draw the exit icon: turn-tracker.js (`I.exit`), dialog.js (`leave`) and `#screen-waiting-lobby` in index.html.

## v635: Accounts instead of Contact on Home
- `account-compare.js` + `css/account-compare.css`: a full page with a table of what each account type gets, in `#account-compare-overlay` (in `LAYERS`, pages.js). `ROWS` is the whole table. **Change a limit or who gets what: check `ROWS`.** Most numbers come from tier.js, theme.js and rpg-data.js; the ones typed in are listed at the top of the file.
- "Yours" under a name follows the `tier-*` class on the body. A Creator counts as Legendary.
- Nothing opens the Contact pop-up now. Its markup and `openContactOverlay()` are kept.
- Tour, last step: Accounts. Its recording (InDepthTour9.wav) is still about Contact, so the phone's voice reads this step.

## v636: the host edits and removes players
- **One card for every player:** `openStandinOverlay(id)` (info-overlays.js), the Create Player card. Name, color and avatar, and Remove for everybody but the host. No id = Create Player, as before. `removeStandinPlayer` picks `kickPlayerLobby` or `kickPlayer`.
- Opened by tapping a seat (`onSeatClick` in lobby-v2.js: lobby and Manage Players; not while "Tap seat" waits for a first player, not after a drag) or a row in Manage Players. "Tap a player to edit or remove them" (`#lv2-seat-hint`) goes away after the first tap (`sk_seat_tapped`).
- The host's own card also sets `myName`, `myColor` and the room avatar on this phone. The account's profile is not touched. A saved player (Presets) is not changed either.
- **A removed player's phone goes home** (`removedFrom` in main.js, in all three room listeners) with a message. Before, it stayed in the room without a player.
- Whoever was going first left or was removed in the lobby: the choice is cleared (`firstPlayerGone`, `dropFirstPlayer`).

## v637: the host edits everybody
- The card is the same for all players now; `.skc-guest` is gone. A guest's phone takes over its new name, color and avatar (`followMe` in main.js, called by `removedFrom` on every room update) and says so in a toast. `myName`, `myColor` and `roomAvatarSelection` must follow: they are saved in the session, and written back to the room if that phone becomes the host and starts a new game.

## v639: Add SideKick to the home screen
- `add-home.js` (css/add-home.css): Game Over shows the host "Keep SideKick one tap away", once the winner is settled and never beside guest-keep.js's card. Android uses the browser's own question (`beforeinstallprompt`, saved until the button is tapped); iPhone and iPad get picture steps, because Apple has no such question.
- Not shown: inside the home screen app, on a computer, in other apps' browsers, in Chrome when it sends no event (usually already added).
- `sk_add_home` = `{ n, until, seen }`: "Not now" waits 30 days, then 90, then stops (`until: -1`). Three games without a tap count as "Not now".
- Safari's steps depend on `Version/NN` in the user agent (27: lines on the left, 26: dots on the right, older: Share). Check them when a new iOS comes out.
- While `#password-gate` exists, the iPhone steps show the access code (`sk_password`, read from the phone, never in the files), because the home screen app asks for it again. Removing the gate at release removes it.
- Say "Add SideKick to your home screen", never "install" or "PWA".

## v640: Dice
- Mockup: canvas "SideKick: play without turns, and shared dice" (the Table screen on it, for games without turns, is not built yet).
- Room data: `rooms/<code>/dice` = `on`, `log/<key>` (the last 20 rolls), `all` (Roll Together). Described at the top of dice.js. No database rules needed. `cleanRoll()` and `cleanAll()` check everything read from a room.
- The switch: `draft` in dice.js behind `window.featureDiceEnabled`. `diceForRoom()` when a room is made or set up again, `diceUpdates()` and `loadDice()` for Room Settings in a game. Presets carry `features.dice` (true or false). main.js is not changed: `wire()` and `watchRoom()` like counters.js.
- A roll is written at once; every phone throws it when it sees the new key in `log` (`toTable`). Rolls of different players close together are shown one after the other (`NEXT`), and a roll stays for `SHOW` ms.
- `diceDrawn(root, s)` is called at the end of `drawTurnTracker` and places the card: in the middle of the table in the biggest box no face or name is in, or, with less than 28 px per die (40 px for dice with numbers) and in Simple, on a card of its own (`.dr-top`).
- Roll Together: `all.who` are the players asked, `all.in` what they rolled. Done when nobody still in the room is missing, or with `show` (the one who started it, or the host). The sheet opens by itself on the phones asked, with taps ignored for 0.8 s; closed, the Dice button gets a dot. The results move to `log` (marked `t`) when the next one starts.
- The host's phone rolls for created players: the row of faces in My roll, "Roll for <name>" in Roll Together.
- dice-throw.js: `paintDie`, `tumble` and `diceSound` are new, for several dice at once. Tools > Dice and Numbers is unchanged.

## v641: the dice are really thrown
- `throwDice()` in dice-roll.js works the whole throw out first (`plan`), then works the turning out backwards from the rolled number, so a die rolls out naturally and ends on it. It draws on its own canvas (`.dr-throw`, no taps) and at the end slides the dice to `places()`, measured at that moment.
- Three uses in dice.js: your own roll (from under the screen, or flicked from the tray: pointer events in `open`; over the table since v643), a roll on the table (`nextRoll`: from the seat with `data-seat` of the player, new in turn-table.js, inside the rim; in Simple in from the top), and Roll Together's results (`throwAll`: from all sides, up to 30 dice; names and totals stay hidden, `.hush`, until the dice lie still).
- A throw takes about 1.8 s. `busy` keeps the sheet from being redrawn meanwhile. Closing the sheet or the end of a game stops it (`stop()` always calls `onDone`).
- With reduced motion everything works as in v640 (`tumble`, without movement).
- dice-throw.js: the drawing of one die is now `dieAt()`, used by every die in the app; `clack()` plays a knock for every hit.

## v642: a Creator sets the limits
- `LIMITS` in tier.js is the one list of limits: words, starting numbers and what a Creator may fill in. It replaces `FREE_GAMES`, `FREE_ONE` (v583, v584, v612), `MAX_RIVALRIES`, `MAX_CAMPS`, `MAX_CHARS` and `charMax`. A new limit: add it there, check `atLimit(kind, count)` where something is added and call `showLimit(kind)`, and put it in `rows()` of account-compare.js.
- What the Creator changed is in `tiers/limits/<sidekick|legendary>/<kind>` (-1 = no limit; only what differs). Needs the v642 database rule. Without it everyone has the starting numbers, and the page says so.
- `limitFor(kind, level)` for a level, `limitNow(kind)` for this phone (a Creator: none). Kept on the phone in `sk_limits`. 'sk-limits-changed' fires when the numbers change.
- Both levels have every limit now, so `atLimit` can be true for Legendary too. Rivalries and campaigns count what the player started; joined ones no longer count.
- Profile → Account Levels has two tabs, People and Limits. Limits keeps a draft; only Save writes, so a half typed number never reaches anyone. `drawLimits()` changes the cards in place: redrawing them lost the tap after typing.
- Limits are checked in the app, not by the database.

## v643: your own roll is on the table too
- Roll (or a flick) closes the sheet and `roll()` calls `toTable({ own, kept, flick })` itself. The key goes in `seen`, so the roll isn't thrown again when it comes back from the room. Your own roll never waits behind another player's.
- The sheet leaves with `shut(true)`: `.going` stays on top for 450 ms and swallows taps, so a double tap on Roll can't press Pass under it. Don't shorten it.
- On this phone the card says "Tap to reroll" (`.dr-card.own`); a tap on it, or the Dice button, opens the sheet with the same dice, to keep some. Kept dice (`.kept`) stay where they are while the others are thrown.
- Opening the sheet during the throw ends the throw. `busy` is given back in `lie()`, `clearTable()` or `open()`.

## v644: "Create Your Player"
- Title of Host Room's first step (`sv2CreateYours`). `setTitle()` in setup-v2.js gives the last word the accent color, or what stands between two `|`. The lobby's card for players on your phone is still "Create Player" (`createPlayer`).

## v645: Turn Tracking is a game feature
- Mockup: canvas "SideKick: play without turns, and shared dice". `turns` is the first entry of `FEATURE_DEFS_GRID`, on by default, and holds the direction (Left, Right, Both: `waysHTML` in room-settings.js, `selectInlineDir`). The Turn Direction step is gone: **Host Room has two steps**, `.create-step[data-step="2"]` is Game Features. The direction starts as Left.
- Room: `features/turns`, `false` = no turns. Missing means on, so older rooms and presets (`features.turns`) keep their turns. No database rules needed.
- main.js: `featureTurnsEnabled` is the host's switch (setup, lobby, Room Settings), `turnsOff` the game being played. Don't mix them up: the switch can be changed in Room Settings before it is saved.
- While `turnsOff`, main.js keeps every phone on `#screen-waiting`, `activePlayerIndex` stays valid but means nothing, `_currentActivePlayerId` is null and `turnClock` empty (no turn times for the awards). turn-tracker.js draws it with `s.free`, `s.active` = this phone's player.
- `enoughOn(f)` (feature-data.js): without turns, Counters, Dice, Nudge, Victory Points or Rounds has to be on. Asked by `roomReady()` (Create Room, Back to Lobby), Room Settings and the preset editor.
- Nudge without turns: no wait and no settings. `rooms/<code>/nudgePing/<player>` = `{ by, at }`, five in a row, then 20 s rest. The totals are the same as with turns. Not `nudges/`: its database rule stops at 200.
- Direction `'none'` in the lobby tables and `dirInfo()`: no gold line, no numbers, nobody goes first. Start Game only needs two players.
- Quick games always have turns; their guide has 6 steps now.
