// special-lists.js — the ready-made lists (v597): Shelf of Shame, 10×10 Challenge, Game Night Bag, Loaned Out.
// They are ordinary lists in lists-store.js with a style of their own; what they keep besides games is in `extra`.
// library.js draws them on the Display Shelf (layoutSpecial) and sends taps here. This file knows nothing about
// screens: `c` is what library.js lends it ({ games, playsFor, mini, esc, ICON }).
//   shame      no games of its own: every game without a play, less extra.played (said "Played it")
//   challenge  extra.goal (10 or 5) games × plays, for a year from extra.start; plays come from play history
//   bag        extra.packed, then extra.back once extra.home is on; game-pick.js brings these games to the vote
//   loan       extra.to = { gameId: { n: who, at: when } }
export const SPECIALS = {
  shame: { id: 'l_shame', name: 'Shelf of Shame', sub: 'Games you own but never played' },
  challenge: { name: '10×10 Challenge', sub: '10 games, 10 plays each, 1 year' },
  bag: { id: 'l_bag', name: 'Game Night Bag', sub: 'What you’re bringing, checked off' },
  loan: { id: 'l_loan', name: 'Loaned Out', sub: 'Who has your games' },
};
export const isSpecial = L => !!(L && SPECIALS[L.style]);
const DAY = 86400000;
const shortDate = t => { const d = new Date(t); return d.toLocaleDateString(undefined, Object.assign({ month: 'short', day: 'numeric' }, d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' })); };
const days = t => Math.max(0, Math.floor((Date.now() - t) / DAY));
const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);

export function shameIds(L, c) {
  const done = (L.extra && L.extra.played) || {};
  return c.games().filter(g => !done[g.id] && !c.playsFor(g).length).sort((a, b) => (Number(a.addedAt) || 0) - (Number(b.addedAt) || 0)).map(g => g.id);
}
// The ids a special list shows right now
export function specialIds(L, c) {
  if (L.style === 'shame') return shameIds(L, c);
  const have = new Set(c.games().map(g => g.id));
  return L.games.filter(id => have.has(id));
}
const challengeEnd = L => { const d = new Date(dayStart(L.extra.start)); d.setFullYear(d.getFullYear() + 1); return d.getTime(); };
export function challengePlays(L, g, c) {
  const a = dayStart(L.extra.start), b = challengeEnd(L);
  return c.playsFor(g).filter(p => p.endedAt >= a && p.endedAt < b).length;
}
export function loanOf(L, id) { return (L && L.games.includes(id) && L.extra.to && L.extra.to[id]) || null; }
export const loanLine = t => 'since ' + shortDate(t.at) + (days(t.at) ? ' · ' + plural(days(t.at), 'day', 'days') : '');

export function specialHTML(L, c) {
  const { esc, ICON } = c, byId = new Map(c.games().map(g => [g.id, g]));
  const ids = specialIds(L, c), list = ids.map(id => byId.get(id));
  const top = (big, line, extra) => '<div class="lib-sp-top"><strong>' + big + '</strong><span>' + line + '</span>' + (extra || '') + '</div>';
  const row = (g, sub, act, cls) => '<div class="lib-sp-row' + (cls ? ' ' + cls : '') + '"><button class="lib-sp-main" data-act="game" data-id="' + esc(g.id) + '">' + c.mini(g) + '<span class="lib-sp-text"><strong>' + esc(g.name) + '</strong>' + sub + '</span></button>' + (act || '') + '</div>';
  const small = (act, id, text) => '<button class="lib-sp-btn" data-act="' + act + '" data-v="' + esc(id) + '">' + text + '</button>';
  const add = text => '<button class="lib-add-row" data-act="list-add">' + ICON.plus + text + '</button>';

  if (L.style === 'shame') {
    const all = c.games().length, marked = c.games().filter(g => L.extra.played[g.id] && !c.playsFor(g).length).length;
    const back = marked ? '<button class="lib-link lib-sp-link" data-act="sp-unmark">' + (marked === 1 ? 'Bring back the 1 you marked as played' : 'Bring back the ' + marked + ' you marked as played') + '</button>' : '';
    if (!list.length) return top(all ? 'No shame here!' : 'Nothing here yet', all ? 'Every game you own has been played.' : 'Add games to your collection first.') + back;
    return top(plural(list.length, 'game', 'games') + ' never played', 'That’s ' + Math.round(list.length / all * 100) + '% of your collection. Log a play and a game leaves the list by itself.',
      '<button class="lib-primary" data-act="sp-shame-pick">' + ICON.die + 'Pick one for tonight</button>')
      + list.map(g => row(g, '<span>' + (Number(g.addedAt) > 1e11 ? 'Added ' + shortDate(Number(g.addedAt)) : 'In your collection') + '</span>', small('sp-played', g.id, 'Played it'))).join('') + back;
  }
  if (L.style === 'challenge') {
    const goal = L.extra.goal, n = list.map(g => challengePlays(L, g, c)), sum = n.reduce((a, b) => a + Math.min(b, goal), 0), total = goal * goal;
    const end = challengeEnd(L), left = Math.ceil((end - Date.now()) / DAY);
    const when = left > 0 ? plural(left, 'day', 'days') + ' left, until ' + shortDate(end) : 'It ended on ' + shortDate(end);
    return top(sum >= total ? 'You did it! ' + total + ' plays' : sum + ' of ' + total + ' plays', list.length < goal ? 'Pick ' + plural(goal - list.length, 'more game', 'more games') + ' · ' + when : when,
      '<span class="lib-sp-bar" aria-hidden="true"><i style="width:' + (sum / total * 100) + '%"></i></span>')
      + list.map((g, i) => row(g, '<span>' + (n[i] >= goal ? 'Done! ' + plural(n[i], 'play', 'plays') : n[i] + ' of ' + goal + ' plays') + '</span><span class="lib-sp-dots" aria-hidden="true">' + Array.from({ length: goal }, (_, k) => '<i' + (k < n[i] ? ' class="on"' : '') + '></i>').join('') + '</span>',
        small('sp-log', g.id, 'Log'), n[i] >= goal ? 'done' : '')).join('')
      + (list.length < goal ? add('Add games') : '');
  }
  if (L.style === 'bag') {
    const home = L.extra.home, packed = L.extra.packed, back = L.extra.back;
    const some = ids.some(id => packed[id]), shown = home && some ? list.filter(g => packed[g.id]) : list, done = home ? back : packed, k = shown.filter(g => done[g.id]).length;
    if (!list.length) return top('Your bag is empty', 'Add the games you’re bringing. When the host starts a vote, SideKick already knows you brought them.') + add('Add games');
    return top(k + ' of ' + shown.length + (home ? ' back in the bag' : ' packed'), home ? 'Check each game off before you leave, so they all come home.' : 'When the host starts a vote, SideKick already knows you brought these.',
      '<button class="lib-secondary" data-act="sp-home">' + (home ? 'Back to packing' : 'Time to go home') + '</button>')
      + shown.map(g => '<div class="lib-sp-row lib-sp-check' + (done[g.id] ? ' done' : '') + '"><button class="lib-sp-main" role="checkbox" aria-checked="' + !!done[g.id] + '" data-act="sp-tick" data-v="' + esc(g.id) + '">' + c.mini(g) + '<span class="lib-sp-text"><strong>' + esc(g.name) + '</strong><span>' + (home ? (done[g.id] ? 'Got it' : 'Still on the table?') : done[g.id] ? 'Packed' : 'Not packed yet') + '</span></span><span class="lib-box' + (done[g.id] ? ' on' : '') + '">' + (done[g.id] ? ICON.check : '') + '</span></button></div>').join('')
      + (home ? '' : add('Add games'));
  }
  // loan: the longest gone first
  list.sort((a, b) => ((loanOf(L, a.id) || {}).at || 0) - ((loanOf(L, b.id) || {}).at || 0));
  if (!list.length) return top('Everything’s home', 'Lend a game here, or from the ⋯ menu on its page, and you’ll always know who has it.') + add('Lend a game');
  return top(plural(list.length, 'game', 'games') + ' lent out', 'Lent games are left out when you bring your whole collection to a vote.')
    + list.map(g => { const t = loanOf(L, g.id) || { n: 'Someone', at: Date.now() }; return row(g, '<span><b>' + esc(t.n) + '</b> · ' + esc(loanLine(t)) + '</span>', small('sp-returned', g.id, 'It’s back')); }).join('') + add('Lend a game');
}
