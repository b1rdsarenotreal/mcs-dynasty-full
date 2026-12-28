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

import { rng, normal, hashStr, clamp } from './util.js?v=20261228134302';
import { usHome, homeIn, INTL_SHARE, pickCountry, countryEdge, COUNTRIES } from './hotbeds.js?v=20261228134302';
import { worldName, worldHome } from './names-world.js?v=20261228134302';
import { cityPoint, miles } from './geo.js?v=20261228134302';
import { playerName } from './names.js?v=20261228134302';

export const CLASS = ['', 'FR', 'SO', 'JR', 'SR'];
// His class, with R- once he has redshirted.
export const classOf = p => `${p.rs ? 'R-' : ''}${CLASS[p.cls]}`;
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

// ---------- left and right ----------
// A batter sees the ball better from a pitcher who throws with the other hand.
// `platoon(b, p)` is the rating points that adds to (or takes from) his contact,
// power and plate discipline against this pitcher. It averages out to nothing for
// every kind of hitter and pitcher over a normal mix of opponents (MIX), so a
// rating means the same for a lefty as for a righty, and a team's too. How much
// it matters differs from hitter to hitter and from pitcher to pitcher, stays with
// him for his career, and is worked out from his id. For a few it's backwards:
// they're better against their own side (REVERSE).
const PLATOON = 4.5, MIX = { arms: { R: 0.78, L: 0.22 }, bats: { R: 0.557, L: 0.375, S: 0.068 } };
const other = (b, p) => (b === 'S' || b !== p ? 1 : 0);
const EDGE = {};
{ const bm = b => MIX.arms.R * other(b, 'R') + MIX.arms.L * other(b, 'L'), pm = p => Object.keys(MIX.bats).reduce((n, b) => n + MIX.bats[b] * other(b, p), 0), all = MIX.arms.R * pm('R') + MIX.arms.L * pm('L');
  for (const b of ['R', 'L', 'S']) for (const p of ['R', 'L']) EDGE[b + p] = other(b, p) - bm(b) - pm(p) + all; }
const REVERSE = { bat: 0.04, arm: 0.06 };
const own = { bat: new Map(), arm: new Map() };
// 1 is a typical split, 0 none at all, below 0 a reverse one.
export function splitSize(id, kind = 'bat') {
  let v = own[kind].get(id);
  if (v === undefined) {
    const r = rng(hashStr(`reverse|${kind}|${id}`)), n = normal(rng(hashStr(`${kind === 'bat' ? 'split' : 'armsplit'}|${id}`)));
    v = r() < REVERSE[kind] ? -(0.5 + r() * 0.7) : kind === 'bat' ? clamp(1 + n * 0.4, 0.15, 2) : clamp(1 + n * 0.55, 0.05, 2.3);
    own[kind].set(id, v);
  }
  return v;
}
const edge = (b, p) => PLATOON * (EDGE[(b.bats || 'R') + (p.throws || 'R')] || 0);
export const platoon = (b, p) => edge(b, p) * (splitSize(b.id) + (p.id ? splitSize(p.id, 'arm') : 1) - 1);
// What a player is worth against each side: a hitter against right- and
// left-handed pitchers, a pitcher against right- and left-handed hitters.
// `bat` asks for a two-way player's hitting.
export function sideRatings(p, bat = !isPitcher(p)) {
  const all = bat ? (isPitcher(p) ? batOvr(p) : batOvr(p) * 0.75 + p.fld * 0.25) : armOvr(p);
  const at = h => Math.min(99, Math.round(all + (bat ? edge(p, { throws: h }) * splitSize(p.id) : -edge({ bats: h }, p) * splitSize(p.id, 'arm'))));
  return { R: at('R'), L: at('L') };
}
// The side a batter hits from against this pitcher (switch hitters turn around).
export const batSide = (b, p) => (b.bats === 'S' ? (p.throws === 'L' ? 'R' : 'L') : b.bats || 'R');

// ---------- making players ----------

export const HIT_NEEDS = ['C', 'C', 'C', '1B', '1B', '2B', '2B', '3B', '3B', 'SS', 'SS', 'LF', 'LF', 'CF', 'CF', 'RF', 'RF'];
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
export function makePlayer(season, r, { pos, cls, talent, glove, arm = null, names, nums, country = null }) {
  const p = { id: `${season.tag ?? `${season.year % 100}x`}${season.nextPid++}`, name: country ? worldName(r, country, names) : playerName(r, names), num: 0, cls, pos, alt: [], ...hands(r, pos) };
  do { p.num = Math.floor(r() * 100); } while (nums.has(p.num) && nums.size < 99);
  nums.add(p.num);
  if (country) { p.country = country; p.home = worldHome(r, country, COUNTRIES[country].name); }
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

export function buildRoster(season, t, names) {
  const r = rng(hashStr(`roster|${season.year}|${t.school}`));
  const nums = new Set(), players = [], seen = {};
  // A few come from abroad; the rest mostly grew up near the school.
  const from = () => (r() < INTL_SHARE * 0.9 ? pickCountry(r) : null), here = cityPoint(t.city);
  const settle = p => { if (p.home) return p; if (r() < 0.4 && (p.home = homeIn(r, (t.city || '').split(', ').pop()))) return p; let best = null, bd = Infinity; for (let i = 0; i < 4; i++) { const h = usHome(r), d = here ? miles(here, cityPoint(h)) ?? 900 : 0; if (d < bd) { bd = d; best = h; } } p.home = best; return p; };
  for (const pos of HIT_NEEDS) {
    const depth = (seen[pos] = (seen[pos] || 0) + 1), cls = randCls(r);
    const drop = depth === 1 ? 0 : depth === 2 ? 7 : 12;
    const country = from(), up = country ? countryEdge(country) : 0;
    players.push(makePlayer(season, r, { country, pos, cls, talent: up + t.off - drop + CLASS_EDGE[cls] + normal(r) * 4.5, glove: t.def - drop * 0.6 + normal(r) * 3, names, nums }));
  }
  const ARM = [6, 2, -2, -6, -10, -13, -16, -19];
  const twoWay = r() < 0.35 ? 0 : r() < 0.7 ? 1 : 2, tw = new Set();
  while (tw.size < twoWay) tw.add(Math.floor(r() * 5));
  for (let i = 0; i < PITCHERS; i++) {
    const cls = randCls(r);
    const country = from();
    players.push(makePlayer(season, r, { country, pos: 'P', cls, arm: (country ? countryEdge(country) : 0) + t.pit + ARM[i] + normal(r) * 2.5, talent: tw.has(i) ? t.off - 1 + normal(r) * 5 : null, glove: t.def - 2, names, nums }));
  }
  players.forEach(settle);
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
const baseOf = t => ({ school: t.school, city: t.city, ...(t.base || { off: t.off, pit: t.pit, def: t.def }) });

// ---------- lineups ----------

// What a player is worth at a position (out of position costs a lot).
const GLOVE = { C: 0.45, SS: 0.45, CF: 0.4, '2B': 0.35, '3B': 0.3, RF: 0.2, LF: 0.2, '1B': 0.2 };
const ORDER_OF_NEED = ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B'];
export const canPlay = (p, pos) => p.con !== undefined && (p.pos === pos || (p.alt || []).includes(pos));
export function fitAt(p, pos) {
  const off = p.pos === pos ? 0 : (p.alt || []).includes(pos) ? 3 : pos === 'C' ? 60 : 45;
  return batOvr(p) + (p.fld - off * 1.5) * GLOVE[pos] - off * 0.3;
}

// The nine hitters and where they play: the eight fielders and a DP. `noise`
// is the day-to-day variety (a regular gets a day off). `pitcher` is today's
// starter: a two-way player on the mound can only bat as the DP. `form` is how
// each player has been hitting lately, in rating points (formOf in lineups.js).
export function pickLineup(ros, { noise = 0, r = Math.random, pitcher = null, form = null } = {}) {
  const pool = ros.players.filter(p => p.con !== undefined && p !== pitcher);
  const hot = p => form?.[p.id] || 0, day = new Map(pool.map(p => [p, (noise ? normal(r) * noise : 0) + hot(p)]));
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
  return battingOrder(out, hot).map(s => ({ id: s.p.id, pos: s.pos }));
}
// Leadoff gets on and runs, the best bats go 2 to 5, power fourth.
// A hot bat moves up some, a cold one down.
function battingOrder(list, hot = () => 0) {
  const left = [...list], order = [];
  const val = (f, p) => f(p) + hot(p) * 0.5, take = f => { left.sort((a, b) => val(f, b.p) - val(f, a.p)); order.push(left.shift()); };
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
export const usualLineup = (season, school, form = null) => savedLineup(season, school) || pickLineup(season.rosters[school], { form });

// The team's ratings follow its players: after a player is edited, OFF, PIT
// and DEF move by what the change does to the roster.
export function refreshTeam(season, school, before) {
  const ros = season.rosters[school], t = season.teams[school], now = rosterLevels(ros);
  if (!ros || !t) return;
  for (const k of ['off', 'pit', 'def']) {
    const d = Math.round(now[k]) - Math.round(before[k]);
    if (!d) continue;
    ros.base[k] += d; t[k] = clamp(t[k] + d, 40, 99); if (t.base) t.base[k] += d;
  }
  season.rosterRev = (season.rosterRev || 0) + 1;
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

// The schools a player transferred from, latest first, going by the rosters of
// the seasons before `year`. (`p.from` only lasts his first season at a school.)
export function previousSchools(league, year, id) {
  const now = playerIndex(league.seasons[year]).get(id); if (!now) return [];
  const out = []; let at = now.school;
  for (const y of Object.keys(league.seasons).map(Number).filter(y => y < year).sort((a, b) => b - a)) {
    const e = playerIndex(league.seasons[y]).get(id); if (!e) break;
    if (e.school !== at) out.push(at = e.school);
  }
  return out.length || !now.p.from ? out : [now.p.from];
}
