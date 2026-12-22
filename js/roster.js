// Rosters: the players on every team, built to match the team's OFF, PIT and
// DEF, plus lineups, rotations and what happens to a roster between seasons.
//
// season.rosters[school] = { base: { off, pit, def }, players: [player] }
//   `base` is the team rating the players were built for. When the team's
//   rating moves (in-season form, a commissioner edit), everyone on the
//   roster moves with it: a player's rating now is his own number plus
//   (team rating now - base). That keeps players and team in step.
// player = { id, name, num, cls (1 FR .. 4 SR), pos, alt: [positions],
//   bats, throws, con, pow, eye, spd, fld, and for pitchers stf, ctl, mov, sta }
//   Ratings are on the team scale, 40-99. A two-way player has both sets.

import { rng, normal, hashStr, clamp } from './util.js?v=20261222122927';
import { playerName } from './names.js?v=20261222122927';

export const CLASS = ['', 'FR', 'SO', 'JR', 'SR'];
export const FIELD = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
export const ROSTER_SIZE = 25, HITTERS = 17, PITCHERS = 8;
export const BAT_KEYS = ['con', 'pow', 'eye'], ARM_KEYS = ['stf', 'ctl', 'mov'];
export const PLAYER_KEYS = ['con', 'pow', 'eye', 'spd', 'fld', 'stf', 'ctl', 'mov', 'sta'];

// Overall value of a bat and an arm.
export const batOvr = p => p.con * 0.45 + p.pow * 0.3 + p.eye * 0.25;
export const armOvr = p => (p.stf === undefined ? 0 : p.stf * 0.4 + p.ctl * 0.3 + p.mov * 0.3);
export const isPitcher = p => p.pos === 'P';
export const isTwoWay = p => p.pos === 'P' && p.con !== undefined;
export const overall = p => Math.round(isPitcher(p) ? armOvr(p) : batOvr(p) * 0.75 + p.fld * 0.25);

// A player's ratings as they stand today (see `base` above).
export function current(p, ros, t) {
  if (!t || !ros) return p;
  const dO = t.off - ros.base.off, dP = t.pit - ros.base.pit, dD = t.def - ros.base.def;
  const out = { ...p };
  for (const k of BAT_KEYS) if (p[k] !== undefined) out[k] = p[k] + dO;
  for (const k of ARM_KEYS) if (p[k] !== undefined) out[k] = p[k] + dP;
  if (p.fld !== undefined) out.fld = p.fld + dD;
  return out;
}

// ---------- making players ----------

const HIT_NEEDS = ['C', 'C', 'C', '1B', '1B', '2B', '2B', '3B', '3B', 'SS', 'SS', 'LF', 'LF', 'CF', 'CF', 'RF', 'RF'];
const ALT = { C: ['1B', '3B'], '1B': ['3B', 'LF'], '2B': ['SS', '3B'], '3B': ['1B', '2B', 'SS'], SS: ['2B', '3B'], LF: ['RF', '1B', 'CF'], CF: ['LF', 'RF'], RF: ['LF', 'CF'] };
// Speed and shape by position: middle of the diamond runs, corners hit for power.
const SHAPE = { C: [-9, 1, 0], '1B': [-9, 5, 0], '2B': [4, -3, 0], '3B': [-3, 3, 0], SS: [5, -2, 0], LF: [2, 2, 0], CF: [10, -2, 1], RF: [2, 3, 0], P: [-6, 2, 0] };
const cl = x => clamp(Math.round(x), 30, 99);

function hands(r, pos) {
  const throwsL = ['1B', 'LF', 'CF', 'RF', 'P'].includes(pos) ? r() < 0.2 : false;
  const x = r();
  return { bats: throwsL ? (x < 0.92 ? 'L' : 'S') : x < 0.62 ? 'R' : x < 0.93 ? 'L' : 'S', throws: throwsL ? 'L' : 'R' };
}
function batRatings(r, pos, talent) {
  const [spd, pow] = SHAPE[pos];
  return { con: cl(talent + normal(r) * 5 - pow * 0.6), pow: cl(talent + pow + normal(r) * 7.5), eye: cl(talent + normal(r) * 6.5), spd: cl(68 + spd + normal(r) * 9) };
}
function makePlayer(season, r, { pos, cls, talent, glove, arm = null, names, nums }) {
  const p = { id: `${season.year % 100}x${season.nextPid++}`, name: playerName(r, names), num: 0, cls, pos, alt: [], ...hands(r, pos) };
  do { p.num = Math.floor(r() * 100); } while (nums.has(p.num) && nums.size < 99);
  nums.add(p.num);
  if (pos !== 'P') {
    p.alt = (ALT[pos] || []).filter(() => r() < 0.6);
    Object.assign(p, batRatings(r, pos, talent), { fld: cl(glove + normal(r) * 5) });
  } else {
    Object.assign(p, { stf: cl(arm + normal(r) * 6), ctl: cl(arm + normal(r) * 6), mov: cl(arm + normal(r) * 6), sta: cl(72 + (arm - 66) * 0.45 + normal(r) * 7), fld: cl(glove + normal(r) * 6), spd: cl(58 + normal(r) * 8) });
    if (talent != null) { Object.assign(p, batRatings(r, 'P', talent)); p.alt = ['1B', 'LF', 'RF'].filter(() => r() < 0.5); }
  }
  return p;
}

// Older players are a little better on average.
const CLASS_EDGE = [0, -3, -0.5, 1.5, 2.5];
const randCls = r => { const x = r(); return x < 0.28 ? 1 : x < 0.54 ? 2 : x < 0.78 ? 3 : 4; };

function buildRoster(season, t, names) {
  const r = rng(hashStr(`roster|${season.year}|${t.school}`));
  const nums = new Set(), players = [], seen = {};
  for (const pos of HIT_NEEDS) {
    const depth = (seen[pos] = (seen[pos] || 0) + 1), cls = randCls(r);
    const drop = depth === 1 ? 0 : depth === 2 ? 7 : 12;
    players.push(makePlayer(season, r, { pos, cls, talent: t.off - drop + CLASS_EDGE[cls] + normal(r) * 4.5, glove: t.def - drop * 0.6 + normal(r) * 3, names, nums }));
  }
  const ARM = [6, 2, -2, -6, -10, -13, -16, -19];
  const twoWay = r() < 0.35 ? 0 : r() < 0.7 ? 1 : 2, tw = new Set();
  while (tw.size < twoWay) tw.add(Math.floor(r() * 5));
  for (let i = 0; i < PITCHERS; i++) {
    const cls = randCls(r);
    players.push(makePlayer(season, r, { pos: 'P', cls, arm: t.pit + ARM[i] + normal(r) * 2.5, talent: tw.has(i) ? t.off - 1 + normal(r) * 5 : null, glove: t.def - 2, names, nums }));
  }
  return fitRoster({ base: { off: t.off, pit: t.pit, def: t.def }, players });
}

// How much each arm on the staff is expected to pitch.
const STAFF_WEIGHTS = [0.42, 0.28, 0.17, 0.09, 0.04];
// Shift everyone so the regular lineup's bats average the team's OFF, its
// gloves DEF, and the staff (weighted by expected innings) PIT.
function shiftBy(ros, keys, d) { for (const p of ros.players) for (const k of keys) if (p[k] !== undefined) p[k] = clamp(p[k] + d, 25, 99); }
export function rosterLevels(ros) {
  const lu = pickLineup(ros), by = new Map(ros.players.map(p => [p.id, p]));
  const nine = lu.map(s => by.get(s.id)), gloves = lu.filter(s => s.pos !== 'DP').map(s => by.get(s.id));
  const staff = ros.players.filter(isPitcher).sort((a, b) => armOvr(b) - armOvr(a)).slice(0, STAFF_WEIGHTS.length);
  const w = STAFF_WEIGHTS.slice(0, staff.length).reduce((a, b) => a + b, 0);
  return {
    off: nine.reduce((n, p) => n + batOvr(p), 0) / (nine.length || 1), def: gloves.reduce((n, p) => n + p.fld, 0) / (gloves.length || 1),
    pit: staff.reduce((n, p, i) => n + armOvr(p) * STAFF_WEIGHTS[i], 0) / (w || 1),
  };
}
export function fitRoster(ros) {
  for (let i = 0; i < 4; i++) {
    const lv = rosterLevels(ros);
    shiftBy(ros, BAT_KEYS, Math.round(ros.base.off - lv.off)); shiftBy(ros, ARM_KEYS, Math.round(ros.base.pit - lv.pit)); shiftBy(ros, ['fld'], Math.round(ros.base.def - lv.def));
  }
  return ros;
}

// Every name on these seasons' rosters. New players never get one of them, so
// with the whole dynasty's seasons passed in, a name is used once.
export function usedNames(seasons) {
  const out = new Set();
  for (const se of seasons) for (const ros of Object.values(se?.rosters || {})) for (const p of ros.players) out.add(p.name);
  return out;
}

// Every team in a season has a roster; makes the missing ones (a new dynasty,
// a team added in the app, a save from before rosters).
export function ensureRosters(season, names = null) {
  const missing = Object.values(season.teams).some(t => !season.rosters?.[t.school]);
  if (!missing) return 0;
  names ||= usedNames([season]);
  season.rosters ||= {}; season.nextPid ||= 1;
  let n = 0;
  for (const t of Object.values(season.teams)) if (!season.rosters[t.school]) { season.rosters[t.school] = buildRoster(season, baseOf(t), names); n++; }
  if (n) season.rosterRev = (season.rosterRev || 0) + 1;
  return n;
}
const baseOf = t => ({ school: t.school, ...(t.base || { off: t.off, pit: t.pit, def: t.def }) });

// ---------- lineups ----------

// What a player is worth at a position (out of position costs a lot).
const GLOVE = { C: 0.45, SS: 0.45, CF: 0.4, '2B': 0.35, '3B': 0.3, RF: 0.2, LF: 0.2, '1B': 0.2 };
const ORDER_OF_NEED = ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B'];
export const canPlay = (p, pos) => p.con !== undefined && (p.pos === pos || (p.alt || []).includes(pos));
function fitAt(p, pos) {
  const off = p.pos === pos ? 0 : (p.alt || []).includes(pos) ? 3 : pos === 'C' ? 60 : 45;
  return batOvr(p) + (p.fld - off * 1.5) * GLOVE[pos] - off * 0.3;
}

// The nine hitters and where they play: the eight fielders and a DP. `noise`
// is the day-to-day variety (a regular gets a day off). `pitcher` is today's
// starter: a two-way player on the mound can only bat as the DP.
export function pickLineup(ros, { noise = 0, r = Math.random, pitcher = null } = {}) {
  const pool = ros.players.filter(p => p.con !== undefined && p !== pitcher);
  const day = new Map(pool.map(p => [p, noise ? normal(r) * noise : 0]));
  const used = new Set(), out = [];
  for (const pos of ORDER_OF_NEED) {
    let best = null, bv = -Infinity;
    for (const p of pool) {
      if (used.has(p)) continue;
      const v = fitAt(p, pos) + day.get(p) - (isPitcher(p) ? 2 : 0);
      if (v > bv) { bv = v; best = p; }
    }
    if (best) { used.add(best); out.push({ p: best, pos }); }
  }
  let bat = pool.filter(p => !used.has(p)).sort((a, b) => batOvr(b) + day.get(b) - batOvr(a) - day.get(a))[0];
  if (pitcher?.con !== undefined && (!bat || batOvr(pitcher) >= batOvr(bat))) bat = pitcher;
  if (bat) out.push({ p: bat, pos: 'DP' });
  return battingOrder(out).map(s => ({ id: s.p.id, pos: s.pos }));
}
// Leadoff gets on and runs, the best bats go 2 to 5, power fourth.
function battingOrder(list) {
  const left = [...list], order = [];
  const take = f => { left.sort((a, b) => f(b.p) - f(a.p)); order.push(left.shift()); };
  const spots = [p => p.con * 0.4 + p.eye * 0.35 + p.spd * 0.35, p => p.con * 0.6 + p.eye * 0.25 + p.spd * 0.1, p => batOvr(p), p => p.pow * 0.6 + p.con * 0.35, p => p.pow * 0.4 + batOvr(p) * 0.6];
  for (const f of spots) if (left.length) take(f);
  while (left.length) take(batOvr);
  return order;
}

// A lineup the commissioner set (season.lineups[school]), if it's still valid.
export function savedLineup(season, school) {
  const lu = season.lineups?.[school], ros = season.rosters?.[school];
  if (!lu || !ros) return null;
  const by = new Map(ros.players.map(p => [p.id, p]));
  const ok = lu.length === 9 && new Set(lu.map(s => s.id)).size === 9 && new Set(lu.map(s => s.pos)).size === 9 && lu.every(s => by.get(s.id)?.con !== undefined);
  return ok ? lu : null;
}
export const usualLineup = (season, school) => savedLineup(season, school) || pickLineup(season.rosters[school]);

// ---------- between seasons ----------

// Next season's roster: seniors leave, transfers move, everyone else gets a
// year older and better, freshmen fill the holes, and the whole roster is
// lined up with the team's new ratings.
export function nextRosters(prev, season, names = usedNames([prev])) {
  season.rosters = {}; season.nextPid = 1;
  if (!prev?.rosters) return ensureRosters(season, names);
  const r = rng(hashStr(`rollover|${season.year}`));
  const keep = {};
  for (const [school, ros] of Object.entries(prev.rosters)) {
    if (!prev.teams[school] || !season.teams[school]) continue;
    const t = prev.teams[school];
    // Carry this season's form into the players before they move on.
    keep[school] = ros.players.filter(p => p.cls < 4).map(p => { const c = current(p, ros, t); const { from, ...q } = c; return { ...q, alt: [...(p.alt || [])], cls: p.cls + 1, before: p.cls }; });
  }
  // Transfer portal: the plan names a hitter, pitcher or fielder with stars;
  // a fitting player from that roster makes the move.
  for (const e of season.recruiting?.portal || []) {
    const from = keep[e.from], to = keep[e.to];
    if (!from || !to) continue;
    const val = e.pos === 'pit' ? armOvr : e.pos === 'def' ? p => p.fld : batOvr;
    const c = from.filter(p => (e.pos === 'pit') === isPitcher(p) && !p.from).sort((a, b) => val(b) - val(a));
    const p = c[Math.min(c.length - 1, Math.max(0, 5 - (e.stars || 3)) + Math.floor(r() * 2))];
    if (!p) continue;
    from.splice(from.indexOf(p), 1); p.from = e.from; to.push(p);
  }
  for (const t of Object.values(season.teams)) {
    const list = keep[t.school];
    if (!list) continue;
    season.rosters[t.school] = refill(season, baseOf(t), list, r, names);
  }
  ensureRosters(season, names);
  season.rosterRev = (season.rosterRev || 0) + 1;
}

function refill(season, t, list, r, names) {
  const nums = new Set();
  for (const p of list) {
    const g = [0, 3.2, 2, 1.2][p.before] ?? 1; delete p.before;
    const d = g + normal(r) * 2.2;
    for (const k of [...BAT_KEYS, ...ARM_KEYS]) if (p[k] !== undefined) p[k] = cl(p[k] + d + normal(r) * 1.5);
    p.fld = cl(p.fld + d * 0.5 + normal(r));
    if (p.sta !== undefined) p.sta = cl(p.sta + 1 + normal(r) * 1.5);
    if (nums.has(p.num)) { let n; do { n = Math.floor(r() * 100); } while (nums.has(n) || list.some(q => q !== p && q.num === n)); p.num = n; }
    nums.add(p.num);
  }
  // Too many at a spot after transfers: the least useful leave the team.
  const trim = (group, max, val) => { group.sort((a, b) => val(b) - val(a)); for (const p of group.slice(max)) list.splice(list.indexOf(p), 1); };
  trim(list.filter(p => !isPitcher(p)), HITTERS - 2, batOvr);
  trim(list.filter(isPitcher), PITCHERS - 1, armOvr);
  const have = {};
  for (const p of list) if (!isPitcher(p)) have[p.pos] = (have[p.pos] || 0) + 1;
  const need = [];
  for (const pos of HIT_NEEDS) { if (have[pos] > 0) have[pos]--; else need.push(pos); }
  // Fill the empty positions first, freshmen at every spot that lost someone.
  let room = HITTERS - list.filter(p => !isPitcher(p)).length;
  const depth = pos => list.filter(p => p.pos === pos).length;
  while (room-- > 0) {
    need.sort((a, b) => depth(a) - depth(b));
    const pos = need.shift() || 'LF', open = depth(pos) === 0;
    list.push(makePlayer(season, r, { pos, cls: 1, talent: t.off - (open ? 4 : 8) + normal(r) * 6, glove: t.def - 4 + normal(r) * 3, names, nums }));
  }
  while (list.filter(isPitcher).length < PITCHERS) {
    list.push(makePlayer(season, r, { pos: 'P', cls: 1, arm: t.pit - 8 + normal(r) * 7, talent: r() < 0.12 ? t.off - 2 + normal(r) * 5 : null, glove: t.def - 3, names, nums }));
  }
  return fitRoster({ base: { off: t.off, pit: t.pit, def: t.def }, players: list });
}

// ---------- lookups ----------

const index = new WeakMap(); // season -> { rev, map }
export function playerIndex(season) {
  const rev = `${season.rosterRev || 0}|${Object.keys(season.rosters || {}).length}`;
  const c = index.get(season);
  if (c?.rev === rev) return c.map;
  const map = new Map();
  for (const [school, ros] of Object.entries(season.rosters || {})) for (const p of ros.players) map.set(p.id, { p, school, ros });
  index.set(season, { rev, map });
  return map;
}
