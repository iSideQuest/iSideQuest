// rpg-data.js — Roleplaying (v568): rule sets, dice, names and the shared data.
// The screens are in rpg.js. Nothing here touches rooms, collections or play history.
//
// Stored (rules: rpgChars, rpgNotes, rpgCodes, rpgCampaigns, rpgLimits, userRpg):
//   rpgChars/<uid>/<charId>      a character (owner only; also kept in localStorage)
//   rpgNotes/<uid>/<campId>      the GM's private notes for a campaign
//   rpgCodes/<CODE>              = campId (anyone signed in can look a code up)
//   rpgCampaigns/<campId>        { name, gm, gmName, code, rs, stats[6], cover, maxPlayers, sched,
//                                  limits, showHp, session, createdAt,
//                                  members/<uid> { name, code, joinedAt, char { summary of their character } },
//                                  live { on, session, round, turn, startedAt, order/<eid> {...}, spot/<uid> },
//                                  rolls/<id> { by, who, label, total, nat, kind, hidden, s, at },
//                                  handouts/<id> { title, text, at },
//                                  recaps/<id> { ... }, poll { dates[], votes/<uid> } }
//   rpgLimits/<campId>/<uid>     a player's content limits (only they and the GM can read)
//   userRpg/<uid>/<campId> = true  campaigns a person is in
//   rpgInvites/<uid>/<campId>    { name, gmName, code, cover, rs, at } a GM invited this friend (v569)
import { onValue, ref, update, get } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { currentUser, db } from './main.js';

// ── Rule sets ────────────────────────────────────────
// Generic templates. The GM can rename the stats of any campaign.
export const RULESETS = {
  fantasy: {
    name: 'Heroic Fantasy', blurb: 'd20 rolls, levels 1–20', die: 'd20',
    stats: ['Might', 'Agility', 'Grit', 'Wits', 'Insight', 'Presence'],
    hints: ['Strength, lifting, hitting hard', 'Speed, aim, balance', 'Toughness and health', 'Knowledge and puzzles', 'Noticing, instinct', 'Charm, leading, bluffing'],
    origins: ['Human', 'Sylvan', 'Stoneborn', 'Smallfolk', 'Dragonkin', 'Wildkin'],
    callings: ['Warden', 'Wayfinder', 'Arcanist', 'Mystic', 'Shadow', 'Minstrel', 'Hearthguard'],
    resources: [{ name: 'Focus', max: 3 }, { name: 'Healing draughts', max: 2 }],
  },
  space: {
    name: 'Space Frontier', blurb: '2d6 rolls, ships, credits', die: '2d6',
    stats: ['Strength', 'Reflex', 'Endurance', 'Intellect', 'Awareness', 'Influence'],
    hints: ['Lifting, melee, grit', 'Speed, aim, piloting', 'Toughness and health', 'Tech, science, hacking', 'Spotting, instinct', 'Talking, trading, leading'],
    origins: ['Spacer', 'Colonist', 'Corporate', 'Synthetic', 'Drifter', 'Core Worlder'],
    callings: ['Pilot', 'Soldier', 'Engineer', 'Medic', 'Scout', 'Envoy'],
    resources: [{ name: 'Med kits', max: 2 }, { name: 'Ammo clips', max: 4 }],
  },
  horror: {
    name: 'Modern Horror', blurb: 'd100 checks, keep your nerve', die: 'd100',
    stats: ['Body', 'Speed', 'Nerve', 'Mind', 'Senses', 'Charm'],
    hints: ['Strength and fitness', 'Running, dodging, aim', 'Courage and health', 'Study and reasoning', 'Noticing what is wrong', 'Persuading people'],
    origins: ['Local', 'Newcomer', 'Academic', 'Officer', 'Drifter', 'Heir'],
    callings: ['Investigator', 'Medic', 'Occultist', 'Journalist', 'Athlete', 'Mechanic'],
    resources: [{ name: 'Sanity', max: 5 }, { name: 'Luck', max: 3 }],
  },
  custom: {
    name: 'Build your own', blurb: 'For any system you play', die: 'd20',
    stats: ['Stat 1', 'Stat 2', 'Stat 3', 'Stat 4', 'Stat 5', 'Stat 6'],
    hints: ['', '', '', '', '', ''],
    origins: [], callings: [],
    resources: [{ name: 'Resource', max: 3 }],
  },
};
export const RS_ORDER = ['fantasy', 'space', 'horror', 'custom'];
export const CONDITIONS = ['Poisoned', 'Prone', 'Stunned', 'Hidden', 'Inspired', 'Exhausted', 'Frightened', 'Blinded', 'Restrained', 'Charmed'];
export const GOOD_CONDITIONS = { Hidden: 1, Inspired: 1 };
export const CHAR_COLORS = ['#2f6f4f', '#3b4f8a', '#8a3b6e', '#9a7a2a', '#6a3b7a', '#8e3b1d', '#1f6a78', '#5b5f66'];
export const COVERS = [
  'radial-gradient(circle at 30% 30%,#f1a74b,#8e3b1d 60%,#2a1209)',
  'linear-gradient(180deg,#123a4f,#0b1c2a)',
  'radial-gradient(circle at 70% 20%,#8fd6a8,#1f5a3a 55%,#0b1f14)',
  'radial-gradient(circle at 50% 10%,#c9b6f2,#4a2f7a 55%,#160d26)',
  'linear-gradient(160deg,#5b5f66,#22252a 70%)',
  'radial-gradient(circle at 30% 80%,#d94c4c,#5a1515 55%,#1a0606)',
];
export const NAME_MAX = 30; // how many characters and campaigns: LIMITS in tier.js

export const statsOf = c => (c && Array.isArray(c.stats) && c.stats.length === 6 ? c.stats : RULESETS[(c && c.rs) || 'fantasy'].stats).map(s => String(s || '').slice(0, 16));
export const mod = v => Math.floor(((+v || 10) - 10) / 2);
export const signed = n => (n >= 0 ? '+' : '−') + Math.abs(n);
// Point buy: 8–15 costs 0–9 (14 = 7, 15 = 9), 27 points
export const POINTS = 27;
export const cost = v => (v <= 13 ? v - 8 : 5 + (v - 13) * 2);
export const spent = vals => vals.reduce((a, v) => a + cost(v), 0);
export const QUICK_SET = [15, 14, 13, 12, 10, 8];
// Health and Defense from the stats (3rd stat = toughness, 2nd = speed in every rule set)
export const maxHealth = (vals, level) => Math.max(1, 10 + mod(vals[2]) + (Math.max(1, level) - 1) * (5 + Math.max(0, mod(vals[2]))));
export const defense = vals => 10 + mod(vals[1]);

// ── Dice ─────────────────────────────────────────────
const rnd = n => 1 + Math.floor(Math.random() * n);
export function rollDice(count, sides) { const r = []; for (let i = 0; i < count; i++) r.push(rnd(sides)); return r; }
export function roll4d6() { const r = rollDice(4, 6).sort((a, b) => b - a); return r[0] + r[1] + r[2]; }
// A stat check in the campaign's rule set. Returns { total, nat, text, kind: 'crit'|'fumble'|'' }
export function statCheck(rsKey, value) {
  const rs = RULESETS[rsKey] || RULESETS.fantasy, m = mod(value);
  if (rs.die === 'd100') {
    const target = Math.min(95, Math.max(5, (+value || 10) * 5)), d = rnd(100);
    const kind = d <= 5 ? 'crit' : d >= 96 ? 'fumble' : '';
    return { total: d, nat: d, kind, text: 'rolled ' + d + ' (needs ' + target + ' or less) · ' + (d <= target ? 'success' : 'fail') };
  }
  if (rs.die === '2d6') {
    const r = rollDice(2, 6), n = r[0] + r[1];
    return { total: n + m, nat: n, kind: n === 12 ? 'crit' : n === 2 ? 'fumble' : '', text: 'rolled ' + r[0] + ' + ' + r[1] + ' ' + signed(m).replace('+', '+ ').replace('−', '− ') };
  }
  const d = rnd(20);
  return { total: d + m, nat: d, kind: d === 20 ? 'crit' : d === 1 ? 'fumble' : '', text: 'rolled ' + d + ' ' + signed(m).replace('+', '+ ').replace('−', '− ') };
}

// ── Names ────────────────────────────────────────────
const A = ['Ka', 'Mor', 'Ves', 'Tal', 'Ry', 'El', 'Bra', 'Is', 'Dun', 'Or', 'Sa', 'Fen', 'Lu', 'Gar', 'Thi', 'Ae', 'Cor', 'Ny', 'Wil', 'Hal'];
const B = ['ren', 'wyn', 'dra', 'lis', 'rik', 'mund', 'ra', 'thas', 'vel', 'nor', 'ia', 'ek', 'sa', 'dor', 'ian', 'ette', 'ro', 'is', 'mir', 'ka'];
const EPI = ['the Bold', 'of the Marsh', 'Ashborn', 'Quickhand', 'the Quiet', 'Stormward', 'of Lowmere', 'Ironsong', 'the Lost', 'Brightwater', 'Thornfield', 'the Elder'];
const PL1 = ['Salt', 'Raven', 'Ember', 'Frost', 'Gold', 'Hollow', 'Moss', 'Iron', 'Glass', 'Mire', 'Stag', 'Wind'];
const PL2 = ['reach', 'ford', 'hollow', 'watch', 'mere', 'crest', 'haven', 'gate', 'moor', 'fall', 'stead', 'deep'];
const TAV1 = ['The Drowsy', 'The Crooked', 'The Gilded', 'The Laughing', 'The Rusty', 'The Silver', 'The Lucky', 'The Wandering'];
const TAV2 = ['Lantern', 'Goose', 'Anchor', 'Tankard', 'Stag', 'Kettle', 'Fox', 'Wheel'];
const pick = a => a[Math.floor(Math.random() * a.length)];
export function makeName(kind) {
  if (kind === 'place') return pick(PL1) + pick(PL2);
  if (kind === 'tavern') return pick(TAV1) + ' ' + pick(TAV2);
  const n = pick(A) + pick(B);
  return Math.random() < 0.45 ? n + ' ' + pick(EPI) : n;
}

// ── Helpers ──────────────────────────────────────────
export const myUid = () => (currentUser && currentUser.uid) || '';
export const newId = () => (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).toLowerCase();
export const clean = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max || NAME_MAX);
export function newCode() { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += c[Math.floor(Math.random() * c.length)]; return s; }
const readJSON = (k, or) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? or : v; } catch { return or; } };
const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
// Firebase refuses arrays with holes and undefined values: make a plain copy
const plain = o => JSON.parse(JSON.stringify(o));

// ── Shared data ──────────────────────────────────────
export const D = { uid: null, chars: {}, camps: {}, invites: {}, ready: false, offline: false, subs: {}, unChars: null, unIndex: null, unInv: null };
const listeners = new Set();
export function onData(fn) { listeners.add(fn); }
let tick = 0;
function changed(why) { if (tick) return; tick = requestAnimationFrame(() => { tick = 0; listeners.forEach(f => { try { f(why); } catch (e) { console.error('[SK] rpg', e); } }); }); }
const charKey = () => 'sk_rpg_chars_' + myUid();

function stop() {
  [D.unChars, D.unIndex, D.unInv].concat(Object.values(D.subs)).forEach(f => { if (f) { try { f(); } catch {} } });
  Object.assign(D, { chars: {}, camps: {}, invites: {}, ready: false, offline: false, subs: {}, unChars: null, unIndex: null, unInv: null });
}
// Follows the signed-in account. Cheap to call again.
export function listen() {
  const uid = myUid();
  if (D.uid === uid) return;
  stop();
  D.uid = uid;
  if (!uid) { changed('account'); return; }
  D.chars = readJSON(charKey(), {}) || {};
  if (!db) { changed('account'); return; }
  D.unChars = onValue(ref(db, 'rpgChars/' + uid), snap => {
    if (D.uid !== uid) return;
    const remote = snap.val() || {};
    // Keep whichever copy changed last; send up characters made before the rules were published
    const up = {};
    Object.keys(remote).forEach(id => { const l = D.chars[id]; if (!l || (remote[id].updatedAt || 0) >= (l.updatedAt || 0)) D.chars[id] = remote[id]; });
    Object.keys(D.chars).forEach(id => { if (!remote[id] || (D.chars[id].updatedAt || 0) > (remote[id].updatedAt || 0)) up['rpgChars/' + uid + '/' + id] = plain(D.chars[id]); });
    D.offline = false;
    writeJSON(charKey(), D.chars);
    if (Object.keys(up).length) update(ref(db), up).catch(() => {});
    changed('chars');
  }, () => { D.offline = true; changed('chars'); });
  D.unInv = onValue(ref(db, 'rpgInvites/' + uid), snap => {
    if (D.uid !== uid) return;
    D.invites = snap.val() || {};
    changed('invites');
  }, () => {});
  D.unIndex = onValue(ref(db, 'userRpg/' + uid), snap => {
    if (D.uid !== uid) return;
    const ids = Object.keys(snap.val() || {}).slice(0, 60);
    D.ready = true;
    Object.keys(D.subs).forEach(id => { if (!ids.includes(id)) { try { D.subs[id](); } catch {} delete D.subs[id]; delete D.camps[id]; } });
    ids.forEach(id => {
      if (D.subs[id]) return;
      D.subs[id] = onValue(ref(db, 'rpgCampaigns/' + id), s => gotCamp(uid, id, s.val()), () => dropCamp(uid, id));
    });
    changed('camps');
  }, () => { D.ready = true; D.offline = true; changed('camps'); });
}
function gotCamp(uid, id, c) {
  if (D.uid !== uid) return;
  if (!c || (c.gm !== uid && !(c.members && c.members[uid]))) { dropCamp(uid, id); return; }
  D.camps[id] = c;
  syncFromCamp(id, c);
  changed('camp:' + id);
}
// Deleted by the GM, or removed: forget it here too
function dropCamp(uid, id) {
  if (D.uid !== uid) return;
  if (D.subs[id]) { try { D.subs[id](); } catch {} delete D.subs[id]; }
  delete D.camps[id];
  update(ref(db), { ['userRpg/' + uid + '/' + id]: null }).catch(() => {});
  Object.values(D.chars).forEach(ch => { if (ch.camp === id) { ch.camp = null; saveChar(ch, true); } });
  changed('camps');
}

// ── Characters ───────────────────────────────────────
// The summary the party and GM see
export function charSummary(ch) {
  return { id: ch.id, name: ch.name, color: ch.color, origin: ch.origin || '', calling: ch.calling || '', level: ch.level || 1,
    hp: ch.hp, max: ch.max, def: ch.def, conds: (ch.conds || []).slice(0, 10), at: ch.updatedAt || Date.now() };
}
const saveTimers = {};
export function saveChar(ch, quiet) {
  const uid = myUid();
  if (!uid || !ch || !ch.id) return Promise.resolve();
  ch.updatedAt = Date.now();
  D.chars[ch.id] = ch;
  writeJSON(charKey(), D.chars);
  if (!quiet) changed('chars');
  clearTimeout(saveTimers[ch.id]);
  return new Promise(res => {
    saveTimers[ch.id] = setTimeout(() => {
      if (!db) { res(); return; }
      const u = { ['rpgChars/' + uid + '/' + ch.id]: plain(ch) };
      const c = ch.camp && D.camps[ch.camp];
      if (c && c.members && c.members[uid]) u['rpgCampaigns/' + ch.camp + '/members/' + uid + '/char'] = plain(charSummary(ch));
      update(ref(db), u).then(() => { D.offline = false; res(); }).catch(() => { D.offline = true; res(); });
    }, 350);
  });
}
export function deleteChar(id) {
  const uid = myUid(), ch = D.chars[id];
  if (!ch) return Promise.resolve();
  delete D.chars[id];
  writeJSON(charKey(), D.chars);
  changed('chars');
  if (!db) return Promise.resolve();
  const u = { ['rpgChars/' + uid + '/' + id]: null };
  if (ch.camp && D.camps[ch.camp] && D.camps[ch.camp].members && D.camps[ch.camp].members[uid]) u['rpgCampaigns/' + ch.camp + '/members/' + uid + '/char'] = null;
  return update(ref(db), u).catch(() => {});
}
// The GM changed this player's health or conditions: take it into their sheet
function syncFromCamp(id, c) {
  const uid = myUid(), m = c.members && c.members[uid];
  if (!m || !m.char) return;
  const ch = D.chars[m.char.id];
  if (!ch || ch.camp !== id) return;
  if ((m.char.at || 0) > (ch.updatedAt || 0) && (m.char.hp !== ch.hp || JSON.stringify(m.char.conds || []) !== JSON.stringify(ch.conds || []))) {
    ch.hp = m.char.hp; ch.conds = m.char.conds || [];
    ch.updatedAt = m.char.at;
    D.chars[ch.id] = ch;
    writeJSON(charKey(), D.chars);
    if (db) update(ref(db), { ['rpgChars/' + uid + '/' + ch.id]: plain(ch) }).catch(() => {});
  }
}

// ── Campaigns ────────────────────────────────────────
export async function createCampaign(f, me) {
  const uid = myUid(), id = newId();
  let code = newCode();
  for (let i = 0; i < 5; i++) { const s = await get(ref(db, 'rpgCodes/' + code)); if (!s.exists()) break; code = newCode(); }
  const camp = { name: clean(f.name), gm: uid, gmName: clean(me.name) || 'Game Master', code, rs: f.rs, stats: f.stats.map(s => clean(s, 16) || 'Stat'),
    cover: f.cover | 0, maxPlayers: f.maxPlayers | 0, sched: clean(f.sched, 40), limits: !!f.limits, showHp: !!f.showHp, session: 0, createdAt: Date.now() };
  await update(ref(db), { ['rpgCampaigns/' + id]: camp, ['rpgCodes/' + code]: id, ['userRpg/' + uid + '/' + id]: true });
  return id;
}
export async function joinCampaign(rawCode, me) {
  const uid = myUid(), code = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 6) return { ok: false, msg: 'Campaign codes have 6 letters and numbers.' };
  const s = await get(ref(db, 'rpgCodes/' + code));
  if (!s.exists()) return { ok: false, msg: 'No campaign has that code. Check it with your Game Master.' };
  const id = s.val();
  if (D.camps[id]) { if (D.invites[id]) declineInvite(id); return { ok: true, id, already: true }; }
  const u = { ['rpgCampaigns/' + id + '/members/' + uid]: { name: clean(me.name) || 'Player', code, joinedAt: Date.now() }, ['userRpg/' + uid + '/' + id]: true };
  if (D.invites[id]) u['rpgInvites/' + uid + '/' + id] = null;
  await update(ref(db), u);
  return { ok: true, id };
}
export function campUpdate(id, patch) {
  const u = {};
  Object.keys(patch).forEach(k => { u['rpgCampaigns/' + id + '/' + k] = patch[k] == null ? null : plain(patch[k]); });
  return update(ref(db), u);
}
export function linkChar(campId, ch) {
  const uid = myUid(), old = ch.camp;
  const u = {};
  Object.values(D.chars).forEach(o => { if (o.id !== ch.id && o.camp === campId) { o.camp = null; o.updatedAt = Date.now(); u['rpgChars/' + uid + '/' + o.id] = plain(o); } });
  if (old && old !== campId && D.camps[old] && D.camps[old].members && D.camps[old].members[uid]) u['rpgCampaigns/' + old + '/members/' + uid + '/char'] = null;
  ch.camp = campId; ch.updatedAt = Date.now();
  D.chars[ch.id] = ch;
  writeJSON(charKey(), D.chars);
  u['rpgChars/' + uid + '/' + ch.id] = plain(ch);
  u['rpgCampaigns/' + campId + '/members/' + uid + '/char'] = plain(charSummary(ch));
  changed('chars');
  return update(ref(db), u);
}
export function leaveCampaign(id) {
  const uid = myUid();
  return update(ref(db), { ['rpgCampaigns/' + id + '/members/' + uid]: null, ['userRpg/' + uid + '/' + id]: null, ['rpgLimits/' + id + '/' + uid]: null });
}
export function deleteCampaign(id, friendUids) {
  const c = D.camps[id], uid = myUid();
  if (!c) return Promise.resolve();
  const u = { ['rpgCampaigns/' + id]: null, ['rpgCodes/' + c.code]: null, ['userRpg/' + uid + '/' + id]: null, ['rpgLimits/' + id]: null, ['rpgNotes/' + uid + '/' + id]: null };
  (friendUids || []).forEach(f => { if (!(c.members && c.members[f])) u['rpgInvites/' + f + '/' + id] = null; }); // invites still waiting
  return update(ref(db), u);
}
export function removeMember(id, who) {
  return update(ref(db), { ['rpgCampaigns/' + id + '/members/' + who]: null });
}
export function addRoll(id, r) {
  return update(ref(db), { ['rpgCampaigns/' + id + '/rolls/' + newId()]: Object.assign({ by: myUid(), at: Date.now() }, r) }).catch(() => {});
}
// Invites from the friends list
export function sendInvite(id, friendUid) {
  const c = D.camps[id];
  if (!c) return Promise.resolve();
  return update(ref(db), { ['rpgInvites/' + friendUid + '/' + id]: { name: c.name, gmName: clean(c.gmName) || 'Game Master', code: c.code, cover: c.cover | 0, rs: c.rs, at: Date.now() } });
}
export function cancelInvite(id, friendUid) { return update(ref(db), { ['rpgInvites/' + friendUid + '/' + id]: null }); }
export function declineInvite(id) { return update(ref(db), { ['rpgInvites/' + myUid() + '/' + id]: null }).catch(() => {}); }
export function inviteSent(id, friendUid) { return get(ref(db, 'rpgInvites/' + friendUid + '/' + id)).then(s => s.exists()).catch(() => false); }
export function getNotes(id) { return get(ref(db, 'rpgNotes/' + myUid() + '/' + id)).then(s => s.val() || '').catch(() => ''); }
export function setNotes(id, text) { return update(ref(db), { ['rpgNotes/' + myUid() + '/' + id]: String(text || '').slice(0, 5000) || null }).catch(() => {}); }
export function getMyLimits(id) { return get(ref(db, 'rpgLimits/' + id + '/' + myUid())).then(s => s.val() || '').catch(() => ''); }
export function setMyLimits(id, text) { return update(ref(db), { ['rpgLimits/' + id + '/' + myUid()]: String(text || '').slice(0, 600) || null }); }
export function getAllLimits(id) { return get(ref(db, 'rpgLimits/' + id)).then(s => s.val() || {}).catch(() => ({})); }

