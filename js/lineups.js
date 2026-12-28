// Game day: who starts, who pitches and who is tired, from the season so far.

import { DAY_ORDER } from './schedule.js?v=20261228093348';
import { makeSide, pickStaff, coachStyle, playGame, gameFromLine, BAT, PIT } from './game.js?v=20261228093348';
import { ensureRosters, pickLineup, savedLineup, batOvr, armOvr, platoon } from './roster.js?v=20261228093348';
import { rng, hashStr, clamp } from './util.js?v=20261228093348';

const dayOf = g => g.week * 7 + (DAY_ORDER[g.day] ?? 4);

// Rating points each pitcher has lost to recent work: a complete game (about
// 28 batters) costs about 9 points the next day, 4 the day after and next to
// nothing after four days.
export function tiredArms(season, school, g) {
  const day = dayOf(g), out = {};
  for (const x of season.games) {
    if (!x.box || x === g || x.id === g.id || (x.home !== school && x.away !== school)) continue;
    const gap = day - dayOf(x);
    if (gap < 0 || gap > 4 || (gap === 0 && (x.order > g.order || (x.order === g.order && x.id > g.id)))) continue;
    const S = x.box[x.home === school ? 'home' : 'away'];
    for (const p of S.pit) { const id = x.box.ids[p[PIT.ID]]; out[id] = (out[id] || 0) + p[PIT.BF] * [0.5, 0.33, 0.15, 0.06, 0.02][gap]; }
  }
  return out;
}

const before = (a, b) => a.week - b.week || a.order - b.order || a.id - b.id;
const teamGames = (season, school, g) => season.games.filter(x => x.box && x.id !== g?.id && (x.home === school || x.away === school) && (!g || before(x, g) < 0)).sort(before);

// How each player has been going lately against what his ratings say, in rating
// points: { bat: { id: points }, arm: { id: points } }. Recent games count most
// (a game 11 games ago counts half) and a few good at-bats don't count for
// much, so a job is won or lost over a couple of weeks. The coach goes by this
// when he picks his lineup and starters; it doesn't change how anyone plays.
const FADE = 0.94;
export function formOf(season, school, g = null) {
  const ros = season.rosters?.[school], by = new Map((ros?.players || []).map(p => [p.id, p])), bat = {}, arm = {};
  const add = (o, id, w, n, v) => { const x = (o[id] ||= { n: 0, v: 0 }); x.n += w * n; x.v += w * v; };
  teamGames(season, school, g).reverse().slice(0, 45).forEach((x, i) => {
    const S = x.box[x.home === school ? 'home' : 'away'], w = FADE ** i;
    // What each plate appearance was worth (a walk 0.7, a single 0.9, a homer 2).
    for (const b of S.bat) add(bat, x.box.ids[b[0]], w, b[BAT.AB] + b[BAT.BB] + b[BAT.HBP] + b[BAT.SF], 0.7 * (b[BAT.BB] + b[BAT.HBP]) + 0.9 * b[BAT.H] + 0.35 * b[BAT.D] + 0.7 * b[BAT.T] + 1.1 * b[BAT.HR]);
    for (const p of S.pit) add(arm, x.box.ids[p[0]], w, p[PIT.BF], 0.7 * (p[PIT.BB] + p[PIT.HBP]) + 0.9 * p[PIT.H] + 1.1 * p[PIT.HR]);
  });
  // `per`: what a rating point is worth per plate appearance; `trust`: how many
  // it takes to believe half of what they show.
  const points = (o, rate, per, trust, cap) => {
    const list = Object.entries(o).filter(([id, x]) => x.n && rate(by.get(id)) != null), N = list.reduce((n, [, x]) => n + x.n, 0) || 1;
    const avg = list.reduce((n, [, x]) => n + x.v, 0) / N, ovr = list.reduce((n, [id, x]) => n + rate(by.get(id)) * x.n, 0) / N;
    return Object.fromEntries(list.map(([id, x]) => [id, clamp(((x.v / x.n - avg) / per - (rate(by.get(id)) - ovr)) * x.n / (x.n + trust), -cap, cap)]));
  };
  return { bat: points(bat, p => (p?.con === undefined ? null : batOvr(p)), 0.0088, 60, 8), arm: points(arm, p => (p?.stf === undefined ? null : armOvr(p)), -0.0049, 250, 3) };
}

// Who starts which game of a weekend, as real staffs mostly do it: the No. 1
// takes Games 1 and 3 and the No. 2 takes Game 2. Three different starters
// happen, one arm in the first two or the last two happens less, and the same
// arm in all three is rare. Each number is a weight.
const WEEKEND = {
  2: { AB: 95, AA: 5 },
  3: { ABA: 62, ABC: 19, AAB: 9, ABB: 6, AAA: 4 },
  4: { ABAB: 36, ABCA: 32, ABAC: 20, ABCD: 8, AABA: 4 },
  5: { ABCAB: 42, ABACB: 32, ABABA: 14, ABCDA: 12 },
};
// The arm the plan calls for in this game, or null to go by the day alone
// (the postseason, a first or only game). Midweek pairs follow the same table. `staff` is today's order.
function planned(season, school, g, staff) {
  if (g.type !== 'regular') return null;
  const set = season.games.filter(x => x.type === 'regular' && !x.midweek === !g.midweek && x.week === g.week && (x.home === school || x.away === school) && x.id !== g.id).concat(g).sort(before);
  const table = WEEKEND[set.length], i = set.indexOf(g);
  if (!table || !i) return null;
  // Who already started, by role: A is the Game 1 starter.
  const ran = set.slice(0, i).map(x => (x.box ? x.box.ids[x.box[x.home === school ? 'home' : 'away'].pit[0][0]] : null));
  if (ran.includes(null)) return null;
  let x = rng(hashStr(`weekend|${season.year}|${g.week}|${g.midweek ? 'mid' : ''}|${school}`))() * Object.values(table).reduce((a, b) => a + b, 0), plan = '';
  for (const [k, w] of Object.entries(table)) { plan = k; if ((x -= w) < 0) break; }
  const mine = plan.indexOf(plan[i]);
  return mine < i ? ran[mine] : staff.find(id => !ran.includes(id)) || null;
}

// A coach's style goes with him from school to school.
// His Team manager rating (`season.iq[school]`, -1 to 1) counts in seasons that
// started with coach ratings.
const iqOf = (season, school) => season.iq?.[school] || 0;
export const styleOf = (season, school) => ({ ...coachStyle(season.teams[school]?.coachId || school), iq: iqOf(season, school) });

// Everything the simulator needs for one game.
export function gameSetup(season, g, seed) {
  ensureRosters(season);
  const s = season.settings, base = seed ?? Math.floor(Math.random() * 2 ** 31), r = rng(hashStr(`day|${base}`)), big = g.type !== 'regular';
  // Each staff is set first, so a coach can lean toward the hitters who match up
  // well with the other team's starter.
  const plan = school => {
    const ros = season.rosters[school], tired = tiredArms(season, school, g), form = formOf(season, school, g);
    const lu0 = savedLineup(season, school);
    // A lineup the commissioner set keeps those nine; any of them who pitch don't.
    const staff = pickStaff(ros, tired, { r, saveAce: !!g.midweek, big, form: form.arm, iq: iqOf(season, school) }).filter((id, i, a) => !lu0 || !lu0.some(x => x.id === id && x.pos !== 'DP') || a.length < 3);
    const turn = planned(season, school, g, staff);
    if (staff.includes(turn)) staff.unshift(...staff.splice(staff.indexOf(turn), 1));
    return { school, ros, tired, form, lu0, staff, pitcher: ros.players.find(p => p.id === staff[0]) };
  };
  const side = ({ school, ros, tired, form, lu0, staff, pitcher }, foe) => {
    const bat = { ...form.bat }; for (const p of ros.players) if (p.con !== undefined) bat[p.id] = (bat[p.id] || 0) + platoon(p, foe) * 0.6;
    const lineup = lu0 ? lu0.map(x => ({ ...x })) : pickLineup(ros, { r, pitcher, noise: (big ? 0.6 : g.midweek ? 4.5 : 2.4) * (1 - 0.8 * iqOf(season, school)), form: bat });
    return makeSide(season.teams[school], ros, { lineup, staff, tired, style: styleOf(season, school) });
  };
  const H = plan(g.home), A = plan(g.away);
  return { home: side(H, A.pitcher), away: side(A, H.pitcher), neutral: !!g.neutral, seed: base, volatility: Number(s.volatility) || 1, runRule: s.runRule, tiebreaker: s.tiebreaker };
}

export const simulate = (season, g, seed) => playGame(gameSetup(season, g, seed));

// A full game that ends in this line score. `he` gives hits and errors to
// match: { home: { H, E }, away: { H, E } }, any of them left out (null).
export function simulateLine(season, g, homeLine, awayLine, he = {}, seed) {
  const fixed = seed ?? hashStr(`${season.year}|${g.id}|${homeLine.join(',')}|${awayLine.join(',')}`);
  return gameFromLine(gameSetup(season, g, fixed), { homeLine, awayLine, ...he });
}
