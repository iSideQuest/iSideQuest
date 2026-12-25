// account-compare.js — "Accounts" on Home: what each account type gets, side by side (v635).
//
// A full page with a back arrow, like Settings; the frame (.set-screen, .set-head, .set-body) is Settings' (sheets.css),
// the table is css/account-compare.css. pages.js moves it in and out. It took the Contact button's place on Home.
// KEEP IT TRUE: change a limit or who gets what, and check ROWS. The numbers that are exported come from the code
// itself; the ones written here as text are:
//   friends 50 / 100 (friends.js) · 3 characters (charMax, rpg.js) · 20 rivalries (MAX_RIVALRIES, rivalries.js)
//   avatars 16 / 32 (FREE_AVATARS, LEGENDARY_AVATARS in avatars-profile.js) · which plays are kept (mayKeep, play-log.js)
import { esc } from './main.js';
import { FREE_GAMES, FREE_ONE } from './tier.js';
import { COLOR_THEMES, LEGENDARY_THEMES } from './theme.js?v=359';
import { MAX_CAMPS, MAX_CHARS } from './rpg-data.js';

const some = kind => String(FREE_ONE[kind][2] || 1);
const colors = COLOR_THEMES.length + 1; // and Purple
const NO = false, YES = true, ALL = 'No limit';

// [feature, No Account, SideKick, Legendary, small line under the feature]
const ROWS = [
  ['Game night', [
    ['Host and join rooms', YES, YES, YES],
    ['Turn tracker', YES, YES, YES, 'With Nudge, Counters, Victory Points and Awards'],
    ['Game Night Pick', YES, YES, YES, 'Vote on what to play'],
    ['Quick games', YES, YES, YES, 'Bank or Bust and Hot Potato'],
    ['Tools', 'While hosting', 'Anytime', 'Anytime', 'Timers, random picks, scores and more'],
  ]],
  ['Your profile', [
    ['Saved profile', NO, YES, YES, 'Your name, color and avatar on any device'],
    ['Avatars', '16', '16', 'All 32'],
    ['Themes', 'Purple', colors + ' colors', colors + ' colors + ' + LEGENDARY_THEMES.length + ' special', 'Light and Dark for everyone'],
    ['Friends', NO, 'Up to 50', 'Up to 100'],
    ['Legendary title', NO, NO, YES],
  ]],
  ['Your game history', [
    ['Games saved', NO, 'Some*', 'Every game'],
    ['Log a Game', NO, 'Some*', 'Every game', 'Add games you played without a room'],
    ['My Stats', NO, YES, YES],
    ['Display Case', NO, YES, YES, 'The trophies you win'],
  ]],
  ['My Collection', [
    ['Games', NO, 'Up to ' + FREE_GAMES, ALL],
    ['Find a Game and Display Shelf', NO, YES, YES],
    ['Favorites, tags and ratings', NO, YES, YES],
    ['Your own cover photos', NO, NO, YES],
    ['Top 10 and your own lists', NO, NO, YES],
    ['Ready-made lists', NO, NO, YES, 'Shelf of Shame, Loaned Out and more'],
    ['Group tier lists', NO, 'Join', 'Make and join'],
  ]],
  ['Presets', [
    ['Saved players', NO, some('player'), ALL],
    ['Saved groups', NO, some('group'), ALL],
    ['Game presets', NO, some('preset'), ALL],
  ]],
  ['Rivalries', [
    ['Join friends’ rivalries', NO, YES, YES],
    ['Start your own', NO, some('rivalry'), 'Up to 20'],
  ]],
  ['Roleplaying', [
    ['Join campaigns', NO, YES, YES],
    ['Characters', NO, 'Up to 3', 'Up to ' + MAX_CHARS],
    ['Run campaigns as Game Master', NO, some('campaign'), 'Up to ' + MAX_CAMPS],
  ]],
];

const svg = (w, p) => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const CHECK = '<span class="ac-yes">' + svg(3, '<path d="M5 12.5l4.5 4.5L19 7.5"/>') + '<span class="ac-sr">Yes</span></span>';
const DASH = '<span class="ac-no">' + svg(2.6, '<path d="M7 12h10"/>') + '<span class="ac-sr">No</span></span>';
const LEVELS = ['guest', 'sidekick', 'legendary'];
const cell = (v, i) => '<td class="ac-' + LEVELS[i] + '">' + (v === YES ? CHECK : v === NO ? DASH : esc(v)) + '</td>';
// Which one is yours: css shows it by the tier-* class on the body (tier.js)
const head = (i, top, name) => '<th scope="col" class="ac-' + LEVELS[i] + '"><span class="ac-name"><small>' + top + '</small> ' + name + '</span><span class="ac-mine">Yours</span></th>';

function draw(el) {
  el.innerHTML = '<div class="set-screen" role="dialog" aria-label="Account Types">'
    + '<header class="set-head"><button type="button" class="sk-back" onclick="closeAccountCompare()" aria-label="Back">' + svg(2.4, '<path d="M15 18l-6-6 6-6"/>') + '</button><h2>Account Types</h2></header>'
    + '<div class="set-body ac-body"><table class="ac-table"><colgroup><col><col class="ac-c"><col class="ac-c"><col class="ac-c"></colgroup>'
    + '<thead><tr><td></td>' + head(0, 'No', 'Account') + head(1, 'Free', 'SideKick') + head(2, 'Legendary', 'SideKick') + '</tr></thead>'
    + ROWS.map(([title, rows]) => '<tbody><tr class="ac-group"><th scope="rowgroup" colspan="3">' + esc(title) + '</th><td class="ac-legendary"></td></tr>'
      + rows.map(r => '<tr><th scope="row">' + esc(r[0]) + (r[4] ? '<small>' + esc(r[4]) + '</small>' : '') + '</th>' + [r[1], r[2], r[3]].map(cell).join('') + '</tr>').join('') + '</tbody>').join('')
    + '</table><p class="ac-note">* A free SideKick account saves games that are in your collection, games with a Legendary player in them, and rivalry games.</p></div></div>';
}

const layer = () => document.getElementById('account-compare-overlay');
window.openAccountCompare = function() {
  const el = layer();
  draw(el);
  el.classList.add('show');
};
window.closeAccountCompare = function() { layer().classList.remove('show'); };
