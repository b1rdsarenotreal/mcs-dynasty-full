// Postseason: conference tournaments (single elimination, double elimination,
// or a play-in round then double elimination), then
// an NCAA tournament whose shape comes from the season's settings:
//   - regionals: how many, and how many teams in each (2 = best-of-three
//     series; 3 to 6 = double elimination with an "if necessary" final;
//     4 uses the classic NCAA regional format),
//   - super regionals (best of three between two regional champions) when
//     there are twice as many regionals as Men's College Softball World Series spots,
//   - the MCSWS: 4 teams (double elimination to two, then a best-of-three
//     Championship Series) or 8 teams (Bracket A and Bracket B, each a
//     4-team double elimination, then a best-of-three final between the
//     bracket winners).
// The format is locked into the season when the field is announced.

import { blankGame, DAY_ORDER } from './schedule.js?v=20261228135908';
import { records, rpi, rating, indexName, usesNpi, confStandings, conferences, isFinal, winnerOf, loserOf, regularSeasonDone, regSeasonChamp, regSeasonChamps, quadrants } from './standings.js?v=20261228135908';
import { generatePoll } from './polls.js?v=20261228135908';
import { resolveRef as cbResolve, condState as cbCond, bracketChampion as cbChampion, BYE as CB_BYE, refText as cbRefText } from './custom-bracket.js?v=20261228135908';
import { hashStr } from './util.js?v=20261228135908';

// ---------- tournament format ----------

export const DEFAULT_NCAA = { regionals: 4, perRegional: 4, wsSize: 4, playIns: 0 };
// `playIns` play-in games add that many teams: the lowest 2 x playIns seeds
// play one game each, Thursday at the field of a regional host (the No. 1 seed
// first), and the winners take the last spots in those regionals.
export const fieldSize = cfg => cfg.regionals * cfg.perRegional + (cfg.playIns || 0);
// How many play-in games a field of `n` teams has (fewer if it comes up short).
export const playInCount = (cfg, n = fieldSize(cfg)) => Math.max(0, Math.min(cfg.playIns || 0, n - cfg.regionals * cfg.perRegional));
export const hasSupers = cfg => cfg.regionals === cfg.wsSize * 2;

export function ncaaConfig(season) {
  return { ...DEFAULT_NCAA, ...(season.post?.cfg || season.settings?.ncaa || {}) };
}

// The national seed shown for a team: only the regional hosts (the top
// national seeds, one per regional) carry a seed on screen. Everyone else is
// still seeded for building the regionals, just not displayed.
export function shownSeed(season, team) {
  const p = season.post;
  const f = p?.field?.find(x => x.team === team);
  return f && f.seed <= ncaaConfig(season).regionals ? f.seed : null;
}

// Problems with a format, in plain words (empty when it works).
export function ncaaProblems(cfg, teamCount) {
  const out = [];
  if (![4, 8].includes(cfg.wsSize)) out.push("The Men's College Softball World Series must have 4 or 8 teams.");
  if (cfg.regionals !== cfg.wsSize && cfg.regionals !== cfg.wsSize * 2) out.push(`With a ${cfg.wsSize}-team MCSWS there must be ${cfg.wsSize} regionals (winners go straight to the MCSWS) or ${cfg.wsSize * 2} (winners meet in super regionals).`);
  if (!(cfg.perRegional >= 2 && cfg.perRegional <= 6)) out.push('Each regional needs 2 to 6 teams.');
  if (cfg.playIns && !(cfg.playIns > 0 && cfg.playIns <= cfg.regionals)) out.push(`There can be up to ${cfg.regionals} play-in games, one at each regional.`);
  if (fieldSize(cfg) > teamCount) out.push(`That's ${fieldSize(cfg)} qualifiers, but there are only ${teamCount} teams.`);
  return out;
}

// One-paragraph description of a tournament format.
export function formatSummary(cfg) {
  const reg = cfg.perRegional === 2 ? 'best-of-three series' : cfg.perRegional === 4 ? '4-team double elimination' : `${cfg.perRegional}-team double elimination`;
  const sup = hasSupers(cfg) ? ` Regional champions pair off in ${cfg.regionals / 2} best-of-three super regionals.` : '';
  const ws = cfg.wsSize === 8 ? '8-team MCSWS in Bracket A and Bracket B, then a best-of-three final' : '4-team MCSWS, double elimination to two, then a best-of-three final';
  const n = cfg.playIns || 0, pi = n ? ` The last ${n * 2} teams in meet in ${n === 1 ? 'a play-in game' : `${n} play-in games`} on Thursday, one game each at the ${n === cfg.regionals ? 'regional hosts\'' : n === 1 ? 'No. 1 seed\'s' : `top ${n} seeds'`} field${n > 1 ? 's' : ''}; ${n === 1 ? 'the winner joins that regional' : 'the winners join those regionals'}.` : '';
  return `<b>Format:</b> ${fieldSize(cfg)} qualifiers in ${cfg.regionals} regionals of ${cfg.perRegional} (${reg}).${pi}${sup} ${ws}.`;
}

// Weeks after the regular season, which runs weeks 1 to `regWeeks`.
export function regWeeksOf(season) { return season.regWeeks ?? 14; }
export function postWeeks(season) {
  const R = regWeeksOf(season), cfg = ncaaConfig(season);
  const w = { conf: R + 1, regional: R + 2 };
  let n = R + 3;
  if (hasSupers(cfg)) w.super = n++;
  w.mcws = n++;
  if (cfg.wsSize === 8) w.finals = n++;
  return w;
}

export function defaultConfTourneySize(n) { return n >= 9 ? 6 : n >= 4 ? 4 : 0; }

// ---------- bracket nodes ----------

function bracketOrder(p) {
  let order = [1, 2];
  while (order.length < p) { const n = order.length * 2; order = order.flatMap(s => [s, n + 1 - s]); }
  return order;
}

// Days for a tournament week: the deepest round lands on Sunday.
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function assignDays(nodes) {
  const byKey = Object.fromEntries(nodes.map(n => [n.key, n]));
  const depth = n => n._d ??= 1 + Math.max(0, ...[n.a, n.b].map(r => (r && !('seed' in r) ? depth(byKey[r.w || r.l]) : 0)));
  const max = Math.max(...nodes.map(depth));
  for (const n of nodes) { n.day = WEEKDAYS[Math.max(0, 7 - max + n._d - 1)]; n.depth = n._d; delete n._d; }
  return nodes;
}

// Single elimination for `size` teams (byes for the top seeds when needed).
// sec / col place each game in the drawn bracket.
function singleElim(size) {
  const p = 2 ** Math.ceil(Math.log2(Math.max(2, size)));
  const order = bracketOrder(p);
  const rounds = Math.log2(p);
  const names = ['Final', 'Semifinal', 'Quarterfinal', 'First round'];
  const codes = ['F', 'SF', 'QF', 'R1'];
  const nodes = [];
  let refs = [];
  for (let i = 0; i < order.length; i += 2) refs.push({ seed: order[i] - 1 }, { seed: order[i + 1] - 1 });
  for (let r = 0; r < rounds; r++) {
    const next = [], fromEnd = rounds - 1 - r, count = refs.length / 2;
    for (let i = 0; i < refs.length; i += 2) {
      const key = `R${r + 1}-${i / 2 + 1}`;
      const code = fromEnd === 0 ? 'Final' : `${codes[fromEnd] || 'R' + (r + 1)}${count > 1 ? '-' + (i / 2 + 1) : ''}`;
      nodes.push({ key, code, a: refs[i], b: refs[i + 1], sec: 'W', col: r, label: names[fromEnd] || `Round ${r + 1}` });
      next.push({ w: key });
    }
    refs = next;
  }
  return assignDays(nodes);
}

// Double elimination for a conference tournament: a winners bracket, an
// elimination (losers) bracket, and ONE championship game between the two
// bracket winners — no "if necessary" game.
function doubleElimConf(size) {
  const p = 2 ** Math.ceil(Math.log2(Math.max(2, size)));
  const k = Math.log2(p);
  if (k < 2) return singleElim(size);
  const order = bracketOrder(p);
  const nodes = [];
  const W = []; // W[r] = keys of winners round r (1-based)
  let refs = [];
  for (let i = 0; i < order.length; i += 2) refs.push({ seed: order[i] - 1 }, { seed: order[i + 1] - 1 });
  for (let r = 1; r <= k; r++) {
    W[r] = [];
    const next = [], count = refs.length / 2;
    for (let i = 0; i < refs.length; i += 2) {
      const key = `W${r}-${i / 2 + 1}`;
      nodes.push({ key, code: count > 1 ? key : 'W-Final', a: refs[i], b: refs[i + 1], sec: 'W', col: r - 1, label: r === k ? 'Winners final' : `Winners round ${r}` });
      W[r].push(key); next.push({ w: key });
    }
    refs = next;
  }
  // Elimination bracket.
  let lr = 1, prevL = [];
  const addL = (pairs, label) => {
    const keys = [];
    pairs.forEach(([a, b], i) => {
      const key = `L${lr}-${i + 1}`;
      nodes.push({ key, code: pairs.length > 1 ? key : `L${lr}`, a, b, sec: 'L', col: lr - 1, label });
      keys.push(key);
    });
    lr++;
    return keys;
  };
  const w1 = W[1];
  prevL = addL(Array.from({ length: w1.length / 2 }, (_, i) => [{ l: w1[2 * i] }, { l: w1[2 * i + 1] }]), 'Elimination round 1');
  for (let j = 1; j <= k - 1; j++) {
    const drop = [...W[j + 1]].reverse(); // cross the drop-ins to avoid quick rematches
    const last = j === k - 1;
    prevL = addL(prevL.map((key, i) => [{ w: key }, { l: drop[i] }]), last ? 'Elimination final' : `Elimination round ${lr}`);
    if (!last) prevL = addL(Array.from({ length: prevL.length / 2 }, (_, i) => [{ w: prevL[2 * i] }, { w: prevL[2 * i + 1] }]), `Elimination round ${lr}`);
  }
  nodes.push({ key: 'CH', code: 'Final', a: { w: W[k][0] }, b: { w: prevL[0] }, sec: 'F', col: 0, label: 'Championship' });
  return assignDays(nodes);
}

// Best of three between seeds[0] and seeds[1] (higher seed first).
function seriesNodes(days = ['Fri', 'Sat', 'Sun']) {
  return [
    { key: 'S1', code: 'Game 1', a: { seed: 0 }, b: { seed: 1 }, day: days[0], t: 1, label: 'Game 1', sec: 'F', col: 0 },
    { key: 'S2', code: 'Game 2', a: { seed: 1 }, b: { seed: 0 }, day: days[1], t: 2, label: 'Game 2', sec: 'F', col: 0, after: 'S1' },
    { key: 'S3', code: 'Game 3', a: { seed: 0 }, b: { seed: 1 }, day: days[2], t: 3, label: 'Game 3 (if necessary)', cond: 's3', sec: 'F', col: 0 },
  ];
}

// Double elimination with an "if necessary" final: the elimination-bracket
// winner has to beat the winners-bracket winner twice.
function doubleElimIfNec(size) {
  const nodes = doubleElimConf(size);
  const ch = nodes.find(n => n.key === 'CH');
  ch.label = 'Final';
  for (const n of nodes) n.t = n.depth;
  nodes.push({ key: 'IF', code: 'Final (if necessary)', a: ch.a, b: ch.b, sec: 'F', col: 0, label: 'Final (if necessary)', cond: 'ifnec', day: 'Mon', t: ch.depth + 1 });
  return nodes;
}

export function regionalNodes(size) {
  if (size === 2) return seriesNodes();
  if (size === 4) return fourTeamRegional(doubleElim('g7'));
  return doubleElimIfNec(size);
}
// Four-team regional weekend: Friday G1 and G2; Saturday G3, G4 and G5;
// Sunday the regional final and, if needed, the second final.
const REGIONAL_DAYS = { G1: ['Fri', 1], G2: ['Fri', 1.1], G3: ['Sat', 2], G4: ['Sat', 2.1], G5: ['Sat', 2.2], G6: ['Sun', 3], G7: ['Sun', 3.1] };
function fourTeamRegional(nodes) {
  for (const n of nodes) if (REGIONAL_DAYS[n.key]) [n.day, n.t] = REGIONAL_DAYS[n.key];
  return nodes;
}
// Regionals built by older versions played G5 on Sunday and G7 on Monday.
// Move any game not yet played to the current weekend.
function fixRegionalDays(season, ev) {
  if (ev.kind !== 'regional') return;
  for (const n of ev.nodes) {
    const want = REGIONAL_DAYS[n.key];
    if (!want || (n.day === want[0] && n.t === want[1])) continue;
    const g = n.gameId && season.games.find(x => x.id === n.gameId);
    if (g && isFinal(g)) continue;
    [n.day, n.t] = want;
    if (g) { g.day = want[0]; g.order = want[1]; }
  }
}
// A regional whose last spot goes to the winner of a play-in game: the two
// teams are the last two in `seeds`, and lose and you're out.
function withPlayIn(nodes, size) {
  for (const n of nodes) {
    // (A seed past the last spot is a bye, and must not land on a play-in team.)
    for (const k of ['a', 'b']) if (n[k] && n[k].seed >= size - 1) n[k] = n[k].seed === size - 1 ? { w: 'PI' } : { seed: n[k].seed + 1 };
    if (n.sec !== 'F') n.col += 1;
  }
  return [{ key: 'PI', code: 'Play-in', a: { seed: size - 1 }, b: { seed: size }, sec: 'W', col: 0, label: 'Play-in game', day: 'Thu', t: 0.5, depth: 0 }, ...nodes];
}
const playInOf = ev => ev.nodes?.find(n => n.key === 'PI') || null;
// Both teams of a regional's play-in game, or none.
export const playInTeams = ev => (playInOf(ev) ? ev.seeds.slice(-2) : []);
// A team's seed inside its regional (both play-in teams play for the last one).
export const seedInRegional = (ev, t) => { const i = ev.seeds.indexOf(t) + 1; return playInOf(ev) ? Math.min(i, ev.seeds.length - 1) : i; };
const regionalKind = size => (size === 2 ? 'series' : size === 4 ? 'regional' : 'de');

// Play-in, then double elimination: the lowest seeds play a single-
// elimination first round (lose and you're out) while the top seeds have a
// bye. The play-in winners and the bye teams then play a double-elimination
// bracket of 4 (or 8) with one championship game. A top 6 is 3 vs 6 and
// 4 vs 5, then 1, 2 and the two winners in double elimination; a top 8 has
// no byes, so all eight play in.
function playInDoubleConf(size) {
  if (size < 5) return doubleElimConf(size);
  const D = 2 ** Math.floor(Math.log2(size - 1)); // double-elimination field
  const order = bracketOrder(2 * D);
  const pre = [], slot = {};
  let k = 0;
  for (let i = 0; i < order.length; i += 2) {
    const hi = Math.min(order[i], order[i + 1]) - 1, lo = Math.max(order[i], order[i + 1]) - 1;
    const real = lo < size;
    const key = `P-${i / 2 + 1}`;
    pre.push({ key, code: real ? `Play-in ${++k}` : 'Bye', a: { seed: hi }, b: { seed: lo }, sec: 'W', col: 0, label: 'Play-in round' });
    slot[hi] = key;
  }
  if (k === 1) pre.find(n => n.code === 'Play-in 1').code = 'Play-in';
  const de = doubleElimConf(D);
  for (const n of de) {
    for (const side of ['a', 'b']) if (n[side] && 'seed' in n[side]) n[side] = { w: slot[n[side].seed] };
    if (n.sec !== 'F') n.col += 1;
    delete n.day; delete n.depth;
  }
  return assignDays([...pre, ...de]);
}

// The format a conference tournament of `size` teams actually uses.
export function confKind(want, size) {
  if (want === 'playin' && size >= 5) return 'playin';
  if ((want === 'double' || want === 'playin') && size >= 3) return 'double';
  return 'single';
}
export const CONF_FORMATS = [['single', 'Single elimination'], ['double', 'Double elimination'], ['playin', 'Play-in, then double elimination']];
export const confFormatName = kind => (kind === 'custom' ? 'Custom bracket' : (CONF_FORMATS.find(([k]) => k === kind) || CONF_FORMATS[0])[1]);

// ---------- custom brackets (the bracket builder) ----------
// A conference's format can be 'custom:<id>', a bracket from the
// builder's library (league.brackets). The season keeps its own copy (settings.customBrackets[id]); the
// bracket sets the tournament's size (its number of teams). The event is
// kind 'custom' with the bracket's games as nodes (each with its day and
// order), its pools and the games that can crown the champion (`final`);
// js/custom-bracket.js resolves pool places and conditions.
export const isCustomFormat = want => typeof want === 'string' && want.startsWith('custom:');
export const customBracketOf = (season, want) => (isCustomFormat(want) ? season.settings.customBrackets?.[want.slice(7)] || null : null);
function customNodes(cb) {
  return cb.games.map(g => ({
    key: g.key, code: g.code, label: g.label || g.code, a: g.a, b: g.b, day: g.day, t: DAY_ORDER[g.day] + (+g.order || 0) / 100,
    sec: g.sec || 'W', col: g.col || 0, ...(g.pool ? { pool: g.pool } : {}), ...(g.cond ? { cond: g.cond } : {}), ...(g.flip ? { flipOf: g.flip } : {}), ...(g.series ? { series: g.series } : {}), ...(g.site === 'home' ? { homeField: true } : {}),
  }));
}
function customEvent(ev, cb) {
  Object.assign(ev, { kind: 'custom', size: cb.teams, nodes: customNodes(cb), pools: cb.pools || [], final: cb.final, bracketName: cb.name, bracketId: cb.id, champion: null });
  return ev;
}
// What a slot of a custom bracket game says before its team is known.
export function customRefText(ev, ref) { return cbRefText({ games: ev.nodes, pools: ev.pools }, ref); }
// A conference's tournament this season: its member count, the bracket it
// plays (null for a built-in format, or when the bracket needs more teams than
// the conference has) and the tournament's size.
export function customPlan(season, conf) {
  const n = Object.values(season.teams).filter(t => t.conference === conf).length, cb = customBracketOf(season, season.settings.confFormat?.[conf]);
  const custom = cb && cb.teams <= n ? cb : null;
  return { n, custom, size: custom ? custom.teams : Math.min(n, season.settings.confTourney?.[conf] ?? defaultConfTourneySize(n)) };
}
export function confTourneyStarted(season, conf) {
  const ev = season.post?.confT?.[conf]; if (!ev) return false;
  const ids = new Set(ev.nodes.map(x => x.gameId).filter(Boolean));
  return !!ev.champion || season.games.some(g => ids.has(g.id) && isFinal(g));
}
// A bracket was changed in the builder: conferences set to play it get the new
// version, except where the tournament has started (`late`). `small` lists
// those that no longer have enough teams for it.
export function refreshCustomBracket(season, br) {
  const want = `custom:${br.id}`, uses = Object.keys(season.settings.confFormat || {}).filter(c => season.settings.confFormat[c] === want && conferences(season).includes(c));
  const late = uses.filter(c => confTourneyStarted(season, c));
  if (!season.settings.customBrackets?.[br.id]) return { late: [], small: [] };
  season.settings.customBrackets[br.id] = JSON.parse(JSON.stringify(br));
  for (const c of uses) if (!late.includes(c)) setConfFormat(season, c, want);
  return { late, small: uses.filter(c => !late.includes(c) && !customPlan(season, c).custom) };
}

export function buildConfNodes(kind, size) {
  const nodes = kind === 'playin' ? playInDoubleConf(size) : kind === 'double' && size >= 3 ? doubleElimConf(size) : singleElim(size);
  return mergeLoneDays(nodes, size);
}

// A conference tournament day with only one real game (byes don't count)
// folds into the next day of play, even if that gives a team a doubleheader
// (but never three games in a day). The days are then packed together so
// there are no off days and the final is still on Sunday.
function mergeLoneDays(nodes, size) {
  const byKey = Object.fromEntries(nodes.map(n => [n.key, n]));
  const memo = {};
  // Does a slot hold a bye? Losers of bye games are byes too; winners aren't.
  const isBye = ref => ref && ('seed' in ref ? ref.seed >= size : ref.l ? byeNode(byKey[ref.l]) : false);
  const byeNode = n => (memo[n.key] ??= isBye(n.a) || isBye(n.b));
  const real = nodes.filter(n => !byeNode(n));
  const DAYS = WEEKDAYS;
  const used = () => DAYS.filter(d => real.some(n => n.day === d));
  // Longest run of games one team could play in a day: a game fed by another
  // game the same day.
  const chain = (set) => {
    const inSet = new Set(set.map(n => n.key)), depth = {};
    const dep = n => (depth[n.key] ??= 1 + Math.max(0, ...[n.a, n.b].map(r => (r && !('seed' in r) && inSet.has(r.w || r.l) ? dep(byKey[r.w || r.l]) : 0))));
    return Math.max(0, ...set.map(dep));
  };
  for (let guard = 0; guard < 10; guard++) {
    const days = used();
    const lone = days.slice(0, -1).find((d, i) => {
      if (real.filter(n => n.day === d).length !== 1) return false;
      const next = days[i + 1];
      return chain(real.filter(n => n.day === d || n.day === next)) <= 2;
    });
    if (!lone) break;
    const next = days[days.indexOf(lone) + 1];
    for (const n of nodes) if (n.day === lone) n.day = next;
  }
  // Pack the days so they run back to back and end on Sunday.
  const days = used(), shift = Object.fromEntries(days.map((d, i) => [d, DAYS[DAYS.length - days.length + i]]));
  for (const n of nodes) if (shift[n.day]) n.day = shift[n.day];
  return nodes;
}

function doubleElim(final = 'g7') {
  const n = [
    { key: 'G1', code: 'G1', a: { seed: 0 }, b: { seed: 3 }, day: 'Fri', label: 'Game 1', sec: 'W', col: 0 },
    { key: 'G2', code: 'G2', a: { seed: 1 }, b: { seed: 2 }, day: 'Fri', label: 'Game 2', sec: 'W', col: 0 },
    { key: 'G3', code: 'G3', a: { l: 'G1' }, b: { l: 'G2' }, day: 'Sat', label: 'Game 3 (elimination)', sec: 'L', col: 0 },
    { key: 'G4', code: 'G4', a: { w: 'G1' }, b: { w: 'G2' }, day: 'Sat', label: 'Game 4', sec: 'W', col: 1 },
    { key: 'G5', code: 'G5', a: { w: 'G3' }, b: { l: 'G4' }, day: 'Sun', label: 'Game 5 (elimination)', sec: 'L', col: 1 },
  ];
  if (final === 'g7') {
    n.push({ key: 'G6', code: 'G6', a: { w: 'G4' }, b: { w: 'G5' }, day: 'Sun', label: 'Regional final', sec: 'F', col: 0 });
    n.push({ key: 'G7', code: 'G7', a: { w: 'G4' }, b: { w: 'G5' }, day: 'Mon', label: 'Regional final (if necessary)', cond: 'g7', sec: 'F', col: 0 });
  } else {
    for (const x of n) x.day = { Fri: 'Thu', Sat: 'Fri', Sun: 'Sat' }[x.day];
    n.push({ key: 'F1', code: 'Finals G1', a: { w: 'G4' }, b: { w: 'G5' }, day: 'Sun', label: 'Championship Series · Game 1', after: 'G5', sec: 'F', col: 0 });
    n.push({ key: 'F2', code: 'Finals G2', a: { w: 'G5' }, b: { w: 'G4' }, day: 'Mon', label: 'Championship Series · Game 2', after: 'F1', sec: 'F', col: 0 });
    n.push({ key: 'F3', code: 'Finals G3', a: { w: 'G4' }, b: { w: 'G5' }, day: 'Tue', label: 'Championship Series · Game 3 (if necessary)', cond: 'f3', sec: 'F', col: 0 });
  }
  return n;
}

// One MCSWS bracket (Bracket A or B): the 4-team NCAA double elimination,
// shifted a day for Bracket B so the two brackets alternate.
// MCSWS days (both brackets play the same days): opening games Friday, Game 4
// Saturday, Games 3 and 5 Sunday, bracket finals Monday. In a 4-team MCSWS
// the Championship Series follows on Monday, Tuesday and Wednesday.
const WS_DAYS = { G1: ['Fri', 1], G2: ['Fri', 1.1], G4: ['Sat', 2], G3: ['Sun', 3], G5: ['Sun', 3.1], G6: ['Mon', 4], G7: ['Mon', 4.1], F1: ['Mon', 4], F2: ['Tue', 5], F3: ['Wed', 6] };
function wsDays(nodes) {
  for (const n of nodes) if (WS_DAYS[n.key]) [n.day, n.t] = WS_DAYS[n.key];
  return nodes;
}
function wsBracketNodes() {
  const n = wsDays(doubleElim('g7'));
  for (const x of n) {
    if (x.key === 'G6') x.label = 'Bracket final';
    if (x.key === 'G7') x.label = 'Bracket final (if necessary)';
  }
  return n;
}
// MCSWS events built by older versions: move games not yet played to these days.
function fixWsDays(season, ev) {
  for (const n of ev.nodes) {
    const want = WS_DAYS[n.key];
    if (!want || (n.day === want[0] && n.t === want[1])) continue;
    const g = n.gameId && season.games.find(x => x.id === n.gameId);
    if (g && isFinal(g)) continue;
    [n.day, n.t] = want;
    if (g) { g.day = want[0]; g.order = want[1]; }
  }
}

// Brackets saved by older versions lack the layout fields (sec, col, code,
// depth) that the drawn bracket needs; fill them in from the node keys.
const FIXED_LAYOUT = { G1: ['W', 0], G2: ['W', 0], G3: ['L', 0], G4: ['W', 1], G5: ['L', 1], G6: ['F', 0], G7: ['F', 0], F1: ['F', 0], F2: ['F', 0], F3: ['F', 0] };
export function ensureLayout(ev) {
  if (!ev?.nodes?.length || ev.nodes.every(n => n.sec && Number.isFinite(n.col) && n.code)) return ev;
  const rounds = Math.max(1, ...ev.nodes.map(n => +(/^R(\d+)-/.exec(n.key)?.[1] || 0)));
  for (const n of ev.nodes) {
    let m;
    if ((m = /^R(\d+)-(\d+)$/.exec(n.key))) {
      const r = +m[1], fromEnd = rounds - r, count = ev.nodes.filter(x => x.key.startsWith(`R${r}-`)).length;
      n.sec ||= 'W'; if (!Number.isFinite(n.col)) n.col = r - 1;
      n.code ||= fromEnd === 0 ? 'Final' : `${['F', 'SF', 'QF', 'R1'][fromEnd] || 'R' + r}${count > 1 ? '-' + m[2] : ''}`;
    } else if (FIXED_LAYOUT[n.key]) {
      const [sec, col] = FIXED_LAYOUT[n.key];
      n.sec ||= sec; if (!Number.isFinite(n.col)) n.col = col;
      n.code ||= /^F\d/.test(n.key) ? `Finals G${n.key[1]}` : n.key;
    } else if ((m = /^([WL])(\d+)-/.exec(n.key))) {
      n.sec ||= m[1]; if (!Number.isFinite(n.col)) n.col = +m[2] - 1; n.code ||= n.key;
    } else {
      n.sec ||= 'F'; if (!Number.isFinite(n.col)) n.col = 0; n.code ||= n.key;
    }
  }
  return ev;
}

const nodeOf = (ev, k) => ev.nodes.find(n => n.key === k);
const BYE = '__bye__';

function resolve(ev, ref) {
  if (ev.kind === 'custom') { const t = cbResolve(ev, ref); return t === CB_BYE ? BYE : t; }
  if (!ref) return null;
  if ('seed' in ref) return ev.seeds[ref.seed] ?? BYE;
  const n = nodeOf(ev, ref.w || ref.l);
  if (!n) return null;
  return ref.w ? n.winner : n.loser;
}

function condMet(ev, node) {
  if (node.after && !nodeOf(ev, node.after)?.winner) return false;
  if (ev.kind === 'custom') return cbCond(ev, node) === 'yes';
  if (node.cond === 'g7') { const g6 = nodeOf(ev, 'G6'); return !!g6.winner && g6.winner !== resolve(ev, { w: 'G4' }); }
  if (node.cond === 'f3') { const a = nodeOf(ev, 'F1'), b = nodeOf(ev, 'F2'); return !!a.winner && !!b.winner && a.winner !== b.winner; }
  if (node.cond === 's3') { const a = nodeOf(ev, 'S1'), b = nodeOf(ev, 'S2'); return !!a.winner && !!b.winner && a.winner !== b.winner; }
  if (node.cond === 'ifnec') { const ch = nodeOf(ev, 'CH'); return !!ch.winner && ch.winner !== resolve(ev, ch.a); }
  return true;
}

// Games that switch home and away from the game they follow.
const FLIP_OF = { S2: 'S1', F2: 'F1', G7: 'G6', IF: 'CH' };

// A custom bracket names the game it flips home and away from (series
// game 2, the if-necessary game); the built-in formats go by key.
const flipKey = (ev, node) => (ev.kind === 'custom' ? node.flipOf || null : FLIP_OF[node.key] ?? null);
// A custom bracket's pool standings use each game's score.
function scoreNode(node, g) { const hw = node.winner === g.home; node.rw = hw ? g.homeR : g.awayR; node.rl = hw ? g.awayR : g.homeR; }

// Create games whose teams are known; record winners of finished games.
function advanceEvent(season, ev, { type, week, name }) {
  // Re-derive winners from the games, so edited results flow through. Games
  // not yet played whose matchup no longer fits the bracket are removed.
  for (const n of ev.nodes) { n.winner = null; n.loser = null; }
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of ev.nodes) {
      if (node.winner || !node.gameId) continue;
      const g = season.games.find(x => x.id === node.gameId);
      if (!g) { node.gameId = null; continue; }
      const a = resolve(ev, node.a), b = resolve(ev, node.b);
      if (!a || !b) continue;
      const fits = condMet(ev, node) && new Set([a, b, g.home, g.away]).size === 2;
      if (!fits && !isFinal(g)) { season.games = season.games.filter(x => x !== g); node.gameId = null; continue; }
      // Older saves: a flipped game not yet played that has the same home team
      // as the game it follows gets switched.
      const ref = flipKey(ev, node) && ev.nodes.find(x => x.key === flipKey(ev, node));
      const refGame = ref?.gameId && season.games.find(x => x.id === ref.gameId);
      if (!isFinal(g) && refGame && g.home === refGame.home && g.away === refGame.away) {
        [g.home, g.away] = [g.away, g.home];
        if (ev.host && (g.home === ev.host || g.away === ev.host)) { g.neutral = true; g.site = ev.host; }
      }
      if (isFinal(g)) { node.winner = winnerOf(g); node.loser = loserOf(g); if (ev.kind === 'custom') scoreNode(node, g); changed = true; }
    }
  }
  changed = true;
  while (changed) {
    changed = false;
    for (const node of ev.nodes) {
      if (node.winner) continue;
      if (node.gameId) {
        const g = season.games.find(x => x.id === node.gameId);
        if (!g) { node.gameId = null; changed = true; continue; }
        if (isFinal(g)) { node.winner = winnerOf(g); node.loser = loserOf(g); if (ev.kind === 'custom') scoreNode(node, g); changed = true; }
        continue;
      }
      if (!condMet(ev, node)) continue;
      const a = resolve(ev, node.a), b = resolve(ev, node.b);
      if (!a || !b) continue;
      if (a === BYE || b === BYE) { node.winner = a === BYE ? b : a; node.loser = BYE; changed = true; continue; }
      const ia = ev.seeds.indexOf(a), ib = ev.seeds.indexOf(b);
      let home = ia <= ib ? a : b, away = home === a ? b : a;
      // A custom bracket's home-field round is at the higher seed's field.
      const homeField = ev.kind === 'custom' && !!node.homeField, host = homeField ? (ia <= ib ? a : b) : ev.host;
      const hosted = host && (home === host || away === host);
      if (hosted && away === host) [home, away] = [away, home];
      // Game 2 of a series, and the "if necessary" game after a double-
      // elimination final, flip home and away. At a host's field the game is
      // still played there; the visitor is the home team (bats last).
      const flip = flipKey(ev, node) != null;
      if (flip) [home, away] = [away, home];
      const atHostAsVisitor = hosted && flip;
      const g = blankGame(season, {
        type, week, day: node.day,
        order: node.t != null ? node.t : DAY_ORDER[node.day] + (type !== 'conf' && ['Mon', 'Tue', 'Wed'].includes(node.day) ? 7 : 0) + (node.key === 'G6' ? 0.5 : 0) + (node.depth || 0) * 0.01,
        home, away, neutral: !hosted || atHostAsVisitor, ...(atHostAsVisitor ? { site: host } : {}), event: ev.id, node: node.key,
        label: `${name} · ${node.label}`,
        ...(ev.kind === 'series' && node.key !== 'PI' ? { series: ev.id, bestOf: 3 } : node.key[0] === 'F' && ev.kind === 'mcws' ? { series: `${ev.id}-finals`, bestOf: 3 } : {}),
      });
      season.games.push(g);
      node.gameId = g.id;
      changed = true;
    }
  }
  ev.champion = eventChampion(ev);
  return ev.champion;
}

function seriesChampion(ev, keys) {
  const wins = {};
  for (const k of keys) { const w = nodeOf(ev, k)?.winner; if (w) wins[w] = (wins[w] || 0) + 1; }
  return Object.keys(wins).find(t => wins[t] >= 2) || null;
}

function eventChampion(ev) {
  if (ev.kind === 'custom') { const w = cbChampion(ev); return w && w !== BYE ? w : null; }
  if (ev.kind === 'single' || ev.kind === 'double' || ev.kind === 'playin') { const w = ev.nodes[ev.nodes.length - 1].winner; return w && w !== BYE ? w : null; }
  if (ev.kind === 'regional') {
    const g6 = nodeOf(ev, 'G6'), g7 = nodeOf(ev, 'G7');
    if (g7.winner) return g7.winner;
    if (g6.winner && g6.winner === resolve(ev, { w: 'G4' })) return g6.winner;
    return null;
  }
  if (ev.kind === 'de') {
    const ch = nodeOf(ev, 'CH'), ifn = nodeOf(ev, 'IF');
    if (ifn.winner) return ifn.winner;
    if (ch.winner && ch.winner === resolve(ev, ch.a)) return ch.winner;
    return null;
  }
  if (ev.kind === 'series') return seriesChampion(ev, ['S1', 'S2', 'S3']);
  return seriesChampion(ev, ['F1', 'F2', 'F3']);
}

export function runnerUp(ev) {
  if (!ev?.champion) return null;
  if (ev.kind === 'custom') { // the last game played among those that can crown the champion
    const n = [...ev.nodes].reverse().find(x => (ev.final || []).includes(x.key) && x.winner && x.winner !== BYE);
    return n ? (n.winner === ev.champion ? n.loser : n.winner) || null : null;
  }
  if (ev.kind === 'series') { const g1 = nodeOf(ev, 'S1'); return [g1.winner, g1.loser].find(t => t && t !== ev.champion) || null; }
  const finalKey = ev.kind === 'mcws' ? 'F1' : ev.kind === 'regional' ? 'G6' : ev.kind === 'de' ? 'CH' : ev.nodes[ev.nodes.length - 1].key;
  const n = nodeOf(ev, finalKey);
  return n.winner === ev.champion ? n.loser : n.winner;
}

// ---------- conference tournaments ----------

export function confTourneySeeds(season, conf) {
  const recs = records(season, g => g.type === 'regular'), r = rating(season, g => g.type === 'regular');
  return confStandings(season, conf, recs, r).map(x => x.team);
}

// Conference tournament hosts. Each season every conference's tournament is
// played at one of its schools, picked at random (not last year's host when
// there's a choice). The commissioner can change it. Hosting doesn't change
// the bracket: the host plays its games at home and every other game is at
// the host's site.
export function pickConfHosts(season, prev = null) {
  season.confHosts ||= {};
  for (const conf of conferences(season)) confHost(season, conf, prev?.confHosts?.[conf]);
  return season.confHosts;
}
export function confHost(season, conf, avoid = null) {
  season.confHosts ||= {};
  const teams = Object.values(season.teams).filter(t => t.conference === conf).map(t => t.school).sort();
  if (!teams.length) return null;
  let h = season.confHosts[conf];
  if (!h || !teams.includes(h)) {
    const pool = teams.length > 1 && avoid ? teams.filter(t => t !== avoid) : teams;
    h = pool[hashStr(`${season.year}|${conf}|host`) % pool.length];
    season.confHosts[conf] = h;
  }
  return h;
}
// Change a tournament's host. Games already played keep their site; games
// not yet played are rebuilt at the new host.
export function setConfHost(season, conf, team) {
  season.confHosts ||= {};
  season.confHosts[conf] = team;
  const ev = season.post?.confT?.[conf];
  if (ev) moveConfTourney(season, ev, team);
}
function moveConfTourney(season, ev, host) {
  ev.host = host;
  const ids = new Set(ev.nodes.map(n => n.gameId).filter(Boolean));
  season.games = season.games.filter(g => !ids.has(g.id) || isFinal(g));
}

export function setupConfTourneys(season) {
  season.post ||= {};
  season.post.confT = {};
  for (const conf of conferences(season)) {
    const { size, custom } = customPlan(season, conf);
    if (size < 2) continue;
    if (custom) { season.post.confT[conf] = customEvent({ id: `ct-${conf}`, conf, seeds: confTourneySeeds(season, conf).slice(0, size), host: confHost(season, conf) }, custom); continue; }
    const seeds = confTourneySeeds(season, conf).slice(0, size);
    const kind = confKind(season.settings.confFormat?.[conf], size);
    season.post.confT[conf] = { id: `ct-${conf}`, kind, conf, size, seeds, nodes: buildConfNodes(kind, size), champion: null, host: confHost(season, conf) };
  }
  season.phase = 'conf';
}

// Replace a conference tournament's seeds (only before any of its games are played).
export function reseedConfTourney(season, conf, seeds) {
  const ev = season.post.confT[conf];
  const ids = new Set(ev.nodes.map(n => n.gameId).filter(Boolean));
  if (season.games.some(g => ids.has(g.id) && isFinal(g))) throw new Error('That tournament has already started.');
  season.games = season.games.filter(g => !ids.has(g.id));
  ev.seeds = seeds;
  const cb = ev.kind === 'custom' && customBracketOf(season, `custom:${ev.bracketId}`);
  if (cb) customEvent(ev, cb); else ev.nodes = buildConfNodes(ev.kind, ev.size);
  ev.champion = null;
}

// Where the MCSWS is played. Every MCSWS game is at this neutral site.
export const DEFAULT_MCWS_VENUE = { stadium: 'Firestone Stadium', city: 'Akron, Ohio' };
export function mcwsVenue(season) {
  const st = season?.settings || {};
  return { stadium: st.mcwsVenue || DEFAULT_MCWS_VENUE.stadium, city: st.mcwsCity ?? DEFAULT_MCWS_VENUE.city };
}

// Where a game is played: { host, stadium, city }. The host is the school whose
// field it is (null for the MCSWS, a big
// neutral-site tournament, or a neutral game with no host). A
// conference tournament, regional or super regional game is at the event
// host's field, even when the host isn't playing in it.
export function gameVenue(season, g) {
  if (g.type === 'mcws') { const v = mcwsVenue(season); return { host: null, stadium: v.stadium, city: v.city }; }
  if (g.venue && g.neutral) return { host: null, stadium: g.venue.stadium, city: g.venue.city };
  const host = g.site || (g.neutral ? (['conf', 'regional', 'super'].includes(g.type) ? allEvents(season).find(ev => ev.id === g.event)?.host : null) : g.home) || null;
  const t = host ? season.teams[host] : null;
  return { host, stadium: t?.stadium || '', city: t?.city || '' };
}

// ---------- selection ----------

// ---------- the committee: team-vs-team comparisons ----------
//
// The committee compares two teams at a time, tier by tier. Within a tier
// each criterion goes to the better team (or to neither on a tie); the team
// that wins more of a tier's criteria wins the comparison. Only if a tier is
// even does the next tier decide. Tier 1 decides most comparisons.
export const COMMITTEE_TIERS = [
  { name: 'Tier 1', items: [['rpi', 'RPI'], ['q1w', 'Q1 wins'], ['q4l', 'Q4 losses']] },
  { name: 'Tier 2', items: [['sos', 'Strength of schedule'], ['h2h', 'Head-to-head'], ['q2w', 'Q2 wins'], ['wl', 'Overall W-L']] },
  { name: 'Tier 3', items: [['aq', 'Automatic bid'], ['reg', 'Regular-season conference title'], ['q3l', 'Q3 losses'], ['q1p', 'Q1 win %'], ['q2p', 'Q2 win %'], ['q12p', 'Q1 + Q2 win %']] },
];
export const COMMITTEE_SHORT = { rpi: 'RPI', q1w: 'Q1 W', q4l: 'Q4 L', sos: 'SOS', h2h: 'H2H', q2w: 'Q2 W', wl: 'W-L', aq: 'AQ', reg: 'Reg. title', q3l: 'Q3 L', q1p: 'Q1 %', q2p: 'Q2 %', q12p: 'Q1+Q2 %' };

// Everything the committee looks at, gathered once for a season.
export function committeeSheet(season) {
  const r = rating(season), Q = quadrants(season, r), recs = records(season);
  const autos = new Set(Object.values(autoBids(season)).filter(Boolean));
  const regDone = season.games.some(g => g.type === 'regular') && season.games.filter(g => g.type === 'regular').every(isFinal);
  const reg = new Set(regDone ? conferences(season).flatMap(c => regSeasonChamps(season, c)) : []);
  const h2h = {};
  for (const g of season.games) if (isFinal(g)) { const k = `${winnerOf(g)}|${loserOf(g)}`; h2h[k] = (h2h[k] || 0) + 1; }
  const pct = (w, l) => (w + l ? w / (w + l) : null);
  const stat = {};
  for (const t of Object.keys(season.teams)) {
    const q = Q[t].rec;
    stat[t] = {
      rpiRank: r[t]?.rank ?? 999, rpi: r[t]?.rpi ?? 0, sos: r[t]?.sosRank ?? 999,
      q1w: q[0].w, q2w: q[1].w, q3l: q[2].l, q4l: q[3].l,
      q1p: pct(q[0].w, q[0].l), q2p: pct(q[1].w, q[1].l), q12p: pct(q[0].w + q[1].w, q[0].l + q[1].l),
      wl: pct(recs[t]?.w || 0, recs[t]?.l || 0), aq: autos.has(t), reg: reg.has(t),
    };
  }
  // Settings → Season can have the committee go straight down the index (as
  // in the real NPI sports): no tiers, every comparison is the higher index.
  return { stat, h2h, r, Q, tiers: season.settings?.committee === 'index' ? [] : COMMITTEE_TIERS };
}

// One criterion: 1 if A is better, -1 if B is, 0 if even.
function criterion(sheet, k, a, b) {
  const A = sheet.stat[a], B = sheet.stat[b], sgn = x => (x > 0 ? 1 : x < 0 ? -1 : 0);
  switch (k) {
    case 'rpi': return sgn(B.rpiRank - A.rpiRank);
    case 'sos': return sgn(B.sos - A.sos);
    case 'q1w': case 'q2w': return sgn(A[k] - B[k]);
    case 'q3l': case 'q4l': return sgn(B[k] - A[k]);
    case 'h2h': return sgn((sheet.h2h[`${a}|${b}`] || 0) - (sheet.h2h[`${b}|${a}`] || 0));
    case 'aq': case 'reg': return sgn(+A[k] - +B[k]);
    default: return A[k] == null || B[k] == null ? 0 : sgn(A[k] - B[k]); // win percentages (overall, Q1, Q2, Q1+Q2), when both have games
  }
}

// Compare two teams. Returns { better, worse, tier (1-3, or 0 if every tier
// was even and the raw RPI decided), won: criteria the better team won in the
// deciding tier, lost: criteria it lost there }.
export function compareTeams(sheet, a, b) {
  for (let i = 0; i < (sheet.tiers ?? COMMITTEE_TIERS).length; i++) {
    const res = (sheet.tiers ?? COMMITTEE_TIERS)[i].items.map(([k]) => [k, criterion(sheet, k, a, b)]);
    const sum = res.reduce((n, [, v]) => n + v, 0);
    if (sum) {
      const [better, worse] = sum > 0 ? [a, b] : [b, a], sign = sum > 0 ? 1 : -1;
      return { better, worse, tier: i + 1, won: res.filter(([, v]) => v === sign).map(([k]) => k), lost: res.filter(([, v]) => v === -sign).map(([k]) => k) };
    }
  }
  const A = sheet.stat[a].rpi, B = sheet.stat[b].rpi;
  const aFirst = A !== B ? A > B : a.localeCompare(b) < 0;
  return { better: aFirst ? a : b, worse: aFirst ? b : a, tier: 0, won: ['rpi'], lost: [] };
}

// Rank a set of teams one comparison at a time. Teams start in RPI order;
// each team in turn starts at the bottom and moves up past every team it
// beats head to head in the comparison, stopping at the first team that
// beats it. (Team A over B; then C vs. B, and if C wins, C vs. A; and so on.)
export function committeeRank(season, teams, sheet = committeeSheet(season)) {
  const start = [...teams].sort((a, b) => sheet.stat[a].rpiRank - sheet.stat[b].rpiRank || a.localeCompare(b));
  const out = [];
  for (const t of start) {
    let i = out.length;
    out.push(t);
    while (i > 0 && compareTeams(sheet, t, out[i - 1]).better === t) { [out[i - 1], out[i]] = [out[i], out[i - 1]]; i--; }
  }
  return out;
}
// The whole league in committee order (used to pick the at-large teams).
export function committeeOrder(season, sheet = committeeSheet(season)) {
  return committeeRank(season, Object.keys(season.teams), sheet);
}
// Seeds for a chosen field: the same comparisons, among the field's teams only.
export function committeeSeeds(season, teams, sheet = committeeSheet(season)) {
  return committeeRank(season, teams, sheet);
}

// At-large teams need a winning or .500 record (every game so far counts).
// Teams below .500 only get in as their conference's automatic qualifier.
export function atLargeEligible(season, t, recs = records(season)) {
  const r = recs[t];
  return !!r && r.w >= r.l;
}

// The teams that may take at-large spots, in committee order. If too few
// teams are .500 or better to fill the field, the best of the rest fill the
// remaining spots (listed in `fill`) so the bracket still works.
export function atLargePool(season, order = committeeOrder(season), autoSet = new Set(Object.values(autoBids(season)).filter(Boolean))) {
  const size = Math.min(fieldSize(ncaaConfig(season)), Object.keys(season.teams).length);
  const recs = records(season);
  const rest = order.filter(t => !autoSet.has(t));
  const eligible = rest.filter(t => atLargeEligible(season, t, recs));
  const ineligible = rest.filter(t => !atLargeEligible(season, t, recs));
  const spots = Math.max(0, size - autoSet.size);
  const fill = ineligible.slice(0, Math.max(0, spots - eligible.length));
  const allowed = new Set([...eligible, ...fill]);
  return { size, spots, eligible, ineligible, fill, pool: rest.filter(t => allowed.has(t)) };
}

export function autoBids(season) {
  const out = {};
  const recs = records(season, g => g.type === 'regular'), r = rating(season, g => g.type === 'regular');
  for (const conf of conferences(season)) {
    const ev = season.post?.confT?.[conf];
    out[conf] = season.overrides?.autoBids?.[conf] || ev?.champion || regSeasonChamp(season, conf, recs, r);
  }
  return out;
}

export function proposeField(season, size = Math.min(fieldSize(ncaaConfig(season)), Object.keys(season.teams).length)) {
  const order = committeeOrder(season);
  const autos = autoBids(season);
  const autoSet = new Set(Object.values(autos).filter(Boolean));
  const recs = records(season);
  const { pool } = atLargePool(season, order, autoSet);
  const field = [...autoSet];
  for (const t of pool) { if (field.length >= size) break; if (!field.includes(t)) field.push(t); }
  const seeded = committeeSeeds(season, field);
  season.post.field = seeded.map((t, i) => ({ team: t, seed: i + 1, bid: autoSet.has(t) ? 'auto' : 'at-large', conf: season.teams[t].conference }));
  season.post.lastIn = order.filter(t => field.includes(t) && !autoSet.has(t)).slice(-4);
  season.post.firstOut = order.filter(t => !field.includes(t) && atLargeEligible(season, t, recs)).slice(0, 4);
  season.post.fieldConfirmed = false;
  season.phase = 'selection';
}

// Bracketology: the field and regionals as they would look if the season
// ended today. Projected automatic bids go to each conference's current
// leader (or its tournament champion once there is one); the rest follow the
// committee order. Nothing is saved.
export const BRACKETOLOGY_FROM_WEEK = 4;
export function bracketology(season) {
  const cfg = ncaaConfig(season);
  const size = Math.min(fieldSize(cfg), Object.keys(season.teams).length);
  const order = committeeOrder(season);
  const autos = autoBids(season);
  // Before a conference has played league games, its projected bid goes to
  // its best team in the committee order.
  for (const c of Object.keys(autos)) if (!autos[c]) autos[c] = order.find(t => season.teams[t].conference === c) || null;
  const autoSet = new Set(Object.values(autos).filter(Boolean));
  const recs = records(season);
  const { pool, fill } = atLargePool(season, order, autoSet);
  const chosen = [...autoSet];
  for (const t of pool) { if (chosen.length >= size) break; if (!chosen.includes(t)) chosen.push(t); }
  const field = committeeSeeds(season, chosen).map((t, i) => ({ team: t, seed: i + 1, bid: autoSet.has(t) ? 'auto' : 'at-large', conf: season.teams[t].conference }));
  const atLarge = order.filter(t => chosen.includes(t) && !autoSet.has(t));
  const out = order.filter(t => !chosen.includes(t) && !autoSet.has(t) && atLargeEligible(season, t, recs));
  return { cfg, field, autos, fill, regionals: pods(field, cfg), playIns: playInCount(cfg, field.length), lastIn: atLarge.slice(-4), firstOut: out.slice(0, 4), nextOut: out.slice(4, 8) };
}

// Selection: the teams that can be in. Automatic qualifiers are fixed; at-large
// spots go to any eligible team.
export function selectionBoard(season, extra = 10) {
  const order = committeeOrder(season);
  const autoSet = new Set(Object.values(autoBids(season)).filter(Boolean));
  const autos = order.filter(t => autoSet.has(t));
  const { size, spots, pool, ineligible, fill } = atLargePool(season, order, autoSet);
  const inField = new Set((season.post?.field || []).map(f => f.team));
  // Show the at-large spots plus the next `extra` teams, and never hide a team that's in.
  let board = pool.slice(0, spots + extra);
  for (const t of pool) if (inField.has(t) && !board.includes(t)) board.push(t);
  return { size, autos, spots, board, order, pool, ineligible: ineligible.filter(t => !fill.includes(t)), fill, chosen: pool.filter(t => inField.has(t)) };
}
// The commissioner's list, top seed first, becomes the field. `fieldConfirmed`
// marks it as his own, so changing the index in Settings won't redo it.
function setSeeds(season, teams, order = committeeOrder(season)) {
  const p = season.post, autoSet = new Set(Object.values(autoBids(season)).filter(Boolean)), recs = records(season);
  p.field = teams.map((t, i) => ({ team: t, seed: i + 1, bid: autoSet.has(t) ? 'auto' : 'at-large', conf: season.teams[t].conference }));
  p.lastIn = order.filter(t => teams.includes(t) && !autoSet.has(t)).slice(-4);
  p.firstOut = order.filter(t => !teams.includes(t) && !autoSet.has(t) && atLargeEligible(season, t, recs)).slice(0, 4);
  p.fieldConfirmed = true;
}
// Puts a team in the field at a seed (0 = the No. 1 seed), moves it there if
// it's already in, or takes it out (`at` = null). The field always stays full:
// when a team comes in, the lowest-seeded at-large team drops out, and when one
// goes out, the best team left on the board takes the last at-large seed. `at` =
// 'swap' brings a team in at the seed of the one it replaces.
// Returns { in, out }: who came in and who dropped out, if anyone.
export function placeTeam(season, team, at) {
  if (season.phase !== 'selection') throw new Error('The field has been announced.');
  const b = selectionBoard(season), list = [...season.post.field].sort((x, y) => x.seed - y.seed).map(f => f.team), from = list.indexOf(team);
  const last = () => { for (let i = list.length - 1; i >= 0; i--) if (!b.autos.includes(list[i]) && list[i] !== team) return i; return -1; };
  const done = { in: null, out: null };
  if (at === null) {
    if (from < 0) return done;
    if (b.autos.includes(team)) throw new Error(`${team} is an automatic qualifier and can't be taken out.`);
    const next = b.pool.find(t => !list.includes(t));
    if (!next) throw new Error('There is nobody eligible to take the spot.');
    list.splice(from, 1); list.splice(last() + 1 || list.length, 0, next);
    done.out = team; done.in = next;
  } else if (from >= 0) {
    list.splice(from, 1); list.splice(at === 'swap' ? from : Math.max(0, Math.min(list.length, at)), 0, team);
  } else {
    if (!b.pool.includes(team)) throw new Error(`${team} has a losing record and can only get in as an automatic qualifier.`);
    const gone = list.length >= b.size ? last() : -1;
    if (list.length >= b.size && gone < 0) throw new Error('Every spot belongs to an automatic qualifier.');
    if (gone >= 0) [done.out] = list.splice(gone, 1);
    list.splice(at === 'swap' ? (gone < 0 ? list.length : gone) : Math.max(0, Math.min(list.length, at)), 0, team);
    done.in = team;
  }
  setSeeds(season, list, b.order);
  return done;
}
// A save from when teams were picked and then confirmed can be a few short.
export function fillField(season) {
  const b = selectionBoard(season), list = [...season.post.field].sort((x, y) => x.seed - y.seed).map(f => f.team);
  if (list.length >= b.size) return false;
  for (const t of b.pool) if (list.length < b.size && !list.includes(t)) list.push(t);
  setSeeds(season, list, b.order); return true;
}

// What an NCAA site is called: the host's city ("East Lansing" for Michigan
// State), or the school when it has no city set.
export function siteName(season, school) {
  const city = (season.teams[school]?.city || '').split(',')[0].trim();
  return city || school;
}

// Older saves named regionals and super regionals after the host school.
// Renames those (and their games) after the host's city. Names that don't
// follow the old pattern are left alone.
export function citySiteNames(season) {
  const p = season.post || {};
  for (const [list, kind] of [[p.regionals, 'Regional'], [p.supers, 'Super Regional']]) {
    for (const ev of list || []) {
      const old = `${ev.host} ${kind}`, now = `${siteName(season, ev.host)} ${kind}`;
      if (ev.name !== old || now === old) continue;
      ev.name = now;
      for (const g of season.games) if (g.event === ev.id && g.label?.startsWith(`${old} · `)) g.label = now + g.label.slice(old.length);
    }
  }
}

// Serpentine pods: with 4 regionals, regional 1 gets seeds 1, 8, 9, 16,
// regional 2 gets 2, 7, 10, 15, and so on. Regional k is hosted by seed k+1.
// With play-in games, the last round always goes in reverse, so the lowest
// spots are the top seeds', and a regional with one lists both of its teams last.
export function pods(field, cfg) {
  const n = cfg.regionals, N = playInCount(cfg, field.length), B = field.length - N, out = Array.from({ length: n }, () => []);
  field.slice(0, B).forEach((f, i) => { const rnd = Math.floor(i / n); const k = rnd % 2 === 0 && !(N && i >= B - n) ? i % n : n - 1 - (i % n); out[k].push(f.team); });
  // Seed B meets seed B + 1, B - 1 meets B + 2, and so on.
  for (let k = 0; k < N; k++) out[k].push(field[B + k].team);
  return out;
}

export function lockField(season) {
  const p = season.post;
  p.cfg = { ...DEFAULT_NCAA, ...(season.settings.ncaa || {}) };
  const field = [...p.field].sort((a, b) => a.seed - b.seed);
  const N = playInCount(p.cfg, field.length);
  p.regionals = pods(field, p.cfg).map((teams, i) => {
    const size = teams.length - (i < N ? 1 : 0), nodes = regionalNodes(size);
    return { id: `reg-${i + 1}`, kind: regionalKind(size), seeds: teams, host: teams[0], nodes: i < N ? withPlayIn(nodes, size) : nodes, champion: null, name: `${siteName(season, teams[0])} Regional`, path: i };
  });
  uniqueSiteNames(p.regionals, 'Regional');
  season.phase = 'regionals';
}

const nationalSeed = (season, t) => season.post.field?.find(f => f.team === t)?.seed ?? 99;

// Super regionals: regional k meets regional (n-1-k), so the 1 seed's
// regional pairs with the last host's. The higher national seed hosts.
function buildSupers(season) {
  const regs = season.post.regionals, n = regs.length;
  return uniqueSiteNames(Array.from({ length: n / 2 }, (_, i) => {
    const pair = [regs[i].champion, regs[n - 1 - i].champion].sort((a, b) => nationalSeed(season, a) - nationalSeed(season, b));
    return { id: `sup-${i + 1}`, kind: 'series', seeds: pair, host: pair[0], nodes: seriesNodes(), champion: null, name: `${siteName(season, pair[0])} Super Regional`, path: i };
  }), 'Super Regional');
}
// Two hosts in one city (UCLA and Loyola Marymount, say): the second site
// is named after its school so the names stay different.
function uniqueSiteNames(events, kind) {
  const seen = new Set();
  for (const ev of events) {
    if (seen.has(ev.name)) ev.name = `${ev.host} ${kind}`;
    seen.add(ev.name);
  }
  return events;
}

// Teams reaching the MCSWS, in bracket-path order (path k = national seed k+1's side).
function wsQualifiers(season) {
  const p = season.post, cfg = ncaaConfig(season);
  const stage = hasSupers(cfg) ? p.supers : p.regionals;
  if (!stage?.length || !stage.every(ev => ev.champion)) return null;
  return stage.map((ev, i) => [ev.path ?? i, ev.champion]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
}

// 8-team MCSWS brackets: Bracket A holds paths 1, 4, 5, 8 (games 1 vs 8 and
// 4 vs 5); Bracket B holds paths 2, 3, 6, 7 (2 vs 7 and 3 vs 6).
function buildWsBrackets(q) {
  return [
    { id: 'ws-A', kind: 'regional', bracket: 'A', seeds: [q[0], q[3], q[4], q[7]], host: null, nodes: wsBracketNodes(), champion: null, name: 'Bracket A' },
    { id: 'ws-B', kind: 'regional', bracket: 'B', seeds: [q[1], q[2], q[5], q[6]], host: null, nodes: wsBracketNodes(), champion: null, name: 'Bracket B' },
  ];
}

// ---------- driver ----------

// Keep a stage (super regionals, the MCSWS, its finals) in step with the
// stage before it. `sig` names the teams that should be in it, or is null
// while the earlier stage is unfinished. A stage whose teams no longer match
// is rebuilt, unless it already has results (the commissioner's call).
function syncStage(season, key, sig, build) {
  const p = season.post;
  p.sigs ||= {};
  if (p[key] && p.sigs[key] !== sig) {
    const evs = Array.isArray(p[key]) ? p[key] : [p[key]];
    const ids = new Set(evs.map(e => e.id));
    const played = season.games.some(g => ids.has(g.event) && isFinal(g));
    if (!played) {
      season.games = season.games.filter(g => !ids.has(g.event));
      delete p[key]; delete p.sigs[key];
    } else if (p.sigs[key] === undefined) p.sigs[key] = sig; // saved before stages were tracked: keep it as is
  }
  if (!p[key] && sig) { p[key] = build(); p.sigs[key] = sig; }
  return p[key];
}

// Advance everything that can advance. Call after any result changes.
export function progress(season) {
  if (!season.post) season.post = {};
  const p = season.post;
  for (const ev of allEvents(season)) ensureLayout(ev);
  const W = postWeeks(season);
  if (season.phase === 'regular' && regularSeasonDone(season) && season.games.some(g => g.type === 'regular')) setupConfTourneys(season);
  // Tournaments set up before hosts existed get one now.
  if (p.confT) for (const ev of Object.values(p.confT)) if (ev.host === undefined) moveConfTourney(season, ev, confHost(season, ev.conf));
  if (p.confT) for (const ev of Object.values(p.confT)) advanceEvent(season, ev, { type: 'conf', week: W.conf, name: `${ev.conf} Tournament` });
  if (season.phase === 'conf' && Object.values(p.confT || {}).every(ev => ev.champion)) proposeField(season);
  if (!p.regionals) return;

  const cfg = ncaaConfig(season);
  for (const ev of p.regionals) { fixRegionalDays(season, ev); advanceEvent(season, ev, { type: 'regional', week: W.regional, name: ev.name }); }

  if (hasSupers(cfg)) {
    const done = p.regionals.every(ev => ev.champion);
    syncStage(season, 'supers', done ? p.regionals.map(ev => ev.champion).join('|') : null, () => buildSupers(season));
    for (const ev of p.supers || []) advanceEvent(season, ev, { type: 'super', week: W.super, name: ev.name });
  }

  const q = wsQualifiers(season);
  const wsName = season.settings.mcwsName || "Men's College Softball World Series";
  if (cfg.wsSize === 8) {
    syncStage(season, 'mcwsBrackets', q ? q.join('|') : null, () => buildWsBrackets(q));
    for (const ev of p.mcwsBrackets || []) fixWsDays(season, ev);
    for (const ev of p.mcwsBrackets || []) advanceEvent(season, ev, { type: 'mcws', week: W.mcws, name: `${wsName} · ${ev.name}` });
    const bw = p.mcwsBrackets?.every(ev => ev.champion) ? p.mcwsBrackets.map(ev => ev.champion).sort((a, b) => nationalSeed(season, a) - nationalSeed(season, b)) : null;
    syncStage(season, 'mcwsFinals', bw ? bw.join('|') : null, () => ({ id: 'ws-F', kind: 'series', seeds: bw, host: null, nodes: seriesNodes(), champion: null, name: 'Championship Series' }));
    if (p.mcwsFinals) advanceEvent(season, p.mcwsFinals, { type: 'mcws', week: W.finals, name: `${wsName} Finals` });
  } else {
    const seeded = q ? [...q].sort((a, b) => nationalSeed(season, a) - nationalSeed(season, b)) : null;
    syncStage(season, 'mcws', seeded ? seeded.join('|') : null, () => ({ id: 'mcws', kind: 'mcws', seeds: seeded, host: null, nodes: wsDays(doubleElim('series')), champion: null }));
    if (p.mcws) fixWsDays(season, p.mcws);
    if (p.mcws) advanceEvent(season, p.mcws, { type: 'mcws', week: W.mcws, name: wsName });
  }

  // Phase and champion follow from the stages.
  const finalEv = cfg.wsSize === 8 ? p.mcwsFinals : p.mcws;
  const champ = finalEv?.champion || null;
  const wasComplete = season.phase === 'complete';
  p.champion = champ;
  p.runnerUp = champ ? runnerUp(finalEv) : null;
  season.phase = champ ? 'complete' : (p.mcws || p.mcwsBrackets) ? 'mcws' : p.supers ? 'supers' : 'regionals';
  if (champ && (!wasComplete || !season.polls.final)) season.polls.final = generatePoll(season, 'final', { final: true, postBonus: postseasonBonus(season) });
  if (!champ && season.polls.final) delete season.polls.final;
}

// Teams in the MCSWS (either format).
export function wsTeams(season) {
  const p = season.post || {};
  return p.mcws?.seeds || (p.mcwsBrackets || []).flatMap(ev => ev.seeds);
}

export function postseasonBonus(season) {
  const p = season.post, b = {};
  const add = (t, x) => { if (t) b[t] = Math.max(b[t] || 0, x); };
  for (const ev of Object.values(p.confT || {})) add(ev.champion, 0.3);
  for (const ev of p.regionals || []) { for (const t of ev.seeds) add(t, 0.6); add(ev.champion, 2); }
  for (const ev of p.supers || []) { for (const t of ev.seeds) add(t, 2); }
  for (const t of wsTeams(season)) add(t, 5);
  for (const ev of p.mcwsBrackets || []) add(ev.champion, 7);
  add(p.runnerUp, 8); add(p.champion, 10);
  return b;
}

// How far each team got (for team pages and history).
// Final MCSWS places for a finished season: { team: { place, tied } }.
// Champion 1st, runner-up 2nd; everyone else by the round they went out in
// (teams knocked out in the same round tie, e.g. T-3rd in an 8-team MCSWS).
const ELIM_ROUND = { G6: 3, G7: 3, G5: 2, G3: 1 };
export function mcwsPlaces(season) {
  const p = season.post || {}, out = {};
  const teams = wsTeams(season);
  if (!p.champion || !teams.length) return out;
  out[p.champion] = { place: 1, tied: false };
  if (p.runnerUp) out[p.runnerUp] = { place: 2, tied: false };
  const ws = season.games.filter(g => g.type === 'mcws' && isFinal(g)).sort((a, b) => a.week - b.week || a.order - b.order || a.id - b.id);
  const round = {};
  for (const t of teams) {
    if (out[t]) continue;
    const lost = ws.filter(g => loserOf(g) === t);
    round[t] = ELIM_ROUND[lost[lost.length - 1]?.node] ?? 0;
  }
  const others = Object.keys(round);
  for (const t of others) {
    const better = others.filter(o => round[o] > round[t]).length;
    out[t] = { place: 3 + better, tied: others.filter(o => round[o] === round[t]).length > 1 };
  }
  return out;
}
// A team's MCSWS history before `year`: appearances, last one, best finish
// (and the years it came), and wins and losses in MCSWS games.
export function mcwsHistory(league, team, year) {
  const h = { apps: 0, last: null, best: null, bestYears: [], w: 0, l: 0 };
  for (const [y, se] of Object.entries(league.seasons).map(([y, se]) => [Number(y), se]).sort((a, b) => a[0] - b[0])) {
    if (y >= year || !wsTeams(se).includes(team)) continue;
    h.apps++; h.last = y;
    for (const g of se.games) if (g.type === 'mcws' && isFinal(g) && (g.home === team || g.away === team)) winnerOf(g) === team ? h.w++ : h.l++;
    const pl = mcwsPlaces(se)[team];
    if (!pl) continue;
    if (!h.best || pl.place < h.best.place) { h.best = pl; h.bestYears = [y]; }
    else if (pl.place === h.best.place) h.bestYears.push(y);
  }
  return h;
}

export function postseasonFinish(season, team) {
  const p = season.post || {};
  if (p.champion === team) return 'National champion';
  if (p.runnerUp === team) return 'MCSWS runner-up';
  if (wsTeams(season).includes(team)) return 'Men\'s College Softball World Series';
  if (p.supers?.some(ev => ev.seeds.includes(team))) return 'Super Regional';
  const reg = p.regionals?.find(ev => ev.seeds.includes(team));
  if (reg) return reg.champion === team ? 'Regional champion' : playInOf(reg)?.loser === team ? 'NCAA play-in game' : 'NCAA Regional';
  return null;
}

// Where a team's postseason ended, for team and coach histories:
// { text, tab, ev } where tab/ev point at the bracket on the Postseason page.
// "UCLA Regional · out in Game 5", "Oregon Super Regional · lost series 1-2".
export function postseasonDetail(season, team) {
  const p = season.post || {};
  const finish = postseasonFinish(season, team);
  if (!finish) return null;
  const gamesIn = ev => season.games.filter(g => g.event === ev.id && (g.home === team || g.away === team) && isFinal(g));
  const lastLoss = evs => {
    const gs = evs.flatMap(ev => gamesIn(ev).map(g => ({ g, ev }))).filter(x => loserOf(x.g) === team);
    gs.sort((a, b) => a.g.week - b.g.week || a.g.order - b.g.order || a.g.id - b.g.id);
    return gs[gs.length - 1] || null;
  };
  const roundOf = x => (nodeOf(x.ev, x.g.node)?.label || '').replace(/ \(.*\)$/, '');
  const seriesScore = ev => { const gs = gamesIn(ev).filter(g => g.node !== 'PI'); const w = gs.filter(g => winnerOf(g) === team).length; return `${w}-${gs.length - w}`; };
  const wsEvents = [...(p.mcwsBrackets || []), ...(p.mcwsFinals ? [p.mcwsFinals] : []), ...(p.mcws ? [p.mcws] : [])];
  const wsName = season.settings?.mcwsName || "Men's College Softball World Series";
  if (finish === 'National champion') return { text: 'National champion', tab: 'mcws', ev: null };
  if (finish === 'MCSWS runner-up') {
    const fin = p.mcwsFinals || p.mcws;
    return { text: `MCSWS runner-up${fin ? ` · lost Championship Series ${seriesScoreFinals(season, fin, team)}` : ''}`, tab: 'mcws', ev: null };
  }
  if (finish === "Men's College Softball World Series") {
    // Short of the final, double elimination: out after a second loss.
    const bracketEvs = wsEvents.filter(ev => ev.kind !== 'series');
    const losses = bracketEvs.flatMap(ev => gamesIn(ev).filter(g => loserOf(g) === team && !/^F\d/.test(g.node || '')));
    const x = losses.length >= 2 ? lastLoss(bracketEvs) : null;
    const where = x && x.ev.bracket ? `${x.ev.name}, ` : '';
    return { text: `${wsName}${x ? ` · out in ${where}${roundOf(x)}` : ''}`, tab: 'mcws', ev: null };
  }
  if (finish === 'Super Regional') {
    const ev = p.supers.find(e => e.seeds.includes(team));
    return { text: `${ev.name}${ev.champion && ev.champion !== team ? ` · lost series ${seriesScore(ev)}` : ''}`, tab: 'supers', ev: ev.id };
  }
  const ev = p.regionals.find(e => e.seeds.includes(team));
  if (ev.champion === team) return { text: `${ev.name} champion`, tab: 'regionals', ev: ev.id };
  if (finish === 'NCAA play-in game') return { text: `${ev.name} · lost the play-in game`, tab: 'regionals', ev: ev.id };
  if (!ev.champion) return { text: ev.name, tab: 'regionals', ev: ev.id };
  if (ev.kind === 'series') return { text: `${ev.name} · lost series ${seriesScore(ev)}`, tab: 'regionals', ev: ev.id };
  const x = lastLoss([ev]);
  return { text: `${ev.name}${x ? ` · out in ${roundOf(x)}` : ''}`, tab: 'regionals', ev: ev.id };
}
function seriesScoreFinals(season, ev, team) {
  const gs = season.games.filter(g => g.event === ev.id && isFinal(g) && (g.home === team || g.away === team) && (ev.kind === 'series' || /^F\d/.test(g.node || '')));
  const w = gs.filter(g => winnerOf(g) === team).length;
  return `${w}-${gs.length - w}`;
}

// Postseason records for team and coach histories: the NCAA tournament W-L,
// and the conference tournament W-L with the champion or the round the team
// went out in. { ncaa: { w, l } | null, conf: { w, l, champ, out, ev } | null }
export function postseasonRecord(season, team) {
  const p = season.post || {};
  const mine = g => (g.home === team || g.away === team) && isFinal(g);
  const wl = gs => ({ w: gs.filter(g => winnerOf(g) === team).length, l: gs.filter(g => loserOf(g) === team).length });
  const ncaaGames = season.games.filter(g => ['regional', 'super', 'mcws'].includes(g.type) && mine(g));
  const ev = Object.values(p.confT || {}).find(e => e.seeds.includes(team));
  let conf = null;
  if (ev) {
    const gs = season.games.filter(g => g.event === ev.id && mine(g)).sort((a, b) => a.order - b.order || a.id - b.id);
    const losses = gs.filter(g => loserOf(g) === team);
    // Out: the tournament is over, or the team has lost out of it already.
    const out1 = ev.kind === 'single' || losses.some(g => g.node.startsWith('P-'));
    const done = !!ev.champion || (ev.kind !== 'custom' && losses.length >= (out1 ? 1 : 2)); // a custom bracket's losers may play on
    const last = losses[losses.length - 1];
    conf = { ...wl(gs), champ: ev.champion === team, out: done && ev.champion !== team && last ? (nodeOf(ev, last.node)?.label || '').replace(/ \(.*\)$/, '') : null, ev: ev.id };
  }
  return { ncaa: p.field?.some(f => f.team === team) || ncaaGames.length ? wl(ncaaGames) : null, conf };
}

export function allEvents(season) {
  const p = season.post || {};
  return [...Object.values(p.confT || {}), ...(p.regionals || []), ...(p.supers || []), ...(p.mcws ? [p.mcws] : []), ...(p.mcwsBrackets || []), ...(p.mcwsFinals ? [p.mcwsFinals] : [])];
}

// The two teams a bracket node will have (null where still undecided).
export function nodeTeams(ev, node) {
  const f = ref => { const t = resolve(ev, ref); return t === BYE ? 'BYE' : t; };
  return [f(node.a), f(node.b)];
}
export function nodeNeeded(ev, node) { return !node.cond || condMet(ev, node); }

// "Winner of SF-1" style text for an undecided slot.
export function refLabel(ev, ref) {
  if (ev.kind === 'custom') return !ref || 'seed' in ref ? null : customRefText(ev, ref);
  if (!ref || 'seed' in ref) return null;
  const n = nodeOf(ev, ref.w || ref.l);
  return `${ref.w ? 'Winner' : 'Loser'} of ${n?.code || n?.key || '?'}`;
}

// Change a conference tournament's format before it starts.
export function setConfFormat(season, conf, kind) {
  if (confTourneyStarted(season, conf)) throw new Error('That tournament has already started.');
  (season.settings.confFormat ||= {})[conf] = kind;
  const ev = season.post?.confT?.[conf];
  if (!ev) return;
  const ids = new Set(ev.nodes.map(n => n.gameId).filter(Boolean));
  season.games = season.games.filter(g => !ids.has(g.id));
  const { size, custom } = customPlan(season, conf);
  if (custom) { ev.seeds = confTourneySeeds(season, conf).slice(0, size); customEvent(ev, custom); return; }
  if (ev.kind === 'custom') { // back to a built-in format: the size from Settings
    ev.size = Math.max(2, size); ev.seeds = confTourneySeeds(season, conf).slice(0, ev.size);
    for (const k of ['pools', 'final', 'bracketName', 'bracketId']) delete ev[k];
  }
  ev.kind = confKind(kind, ev.size);
  ev.nodes = buildConfNodes(ev.kind, ev.size);
  ev.champion = null;
}
