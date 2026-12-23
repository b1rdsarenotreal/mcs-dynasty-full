// Game day: who starts, who pitches and who is tired, from the season so far.

import { DAY_ORDER } from './schedule.js?v=20261222200736';
import { makeSide, pickStaff, coachStyle, playGame, gameFromLine, PIT } from './game.js?v=20261222200736';
import { ensureRosters, pickLineup, savedLineup } from './roster.js?v=20261222200736';
import { rng, hashStr } from './util.js?v=20261222200736';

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

// A coach's style goes with him from school to school.
export const styleOf = (season, school) => coachStyle(season.teams[school]?.coachId || school);

// Everything the simulator needs for one game.
export function gameSetup(season, g, seed) {
  ensureRosters(season);
  const s = season.settings, base = seed ?? Math.floor(Math.random() * 2 ** 31), r = rng(hashStr(`day|${base}`)), big = g.type !== 'regular';
  const side = school => {
    const ros = season.rosters[school], tired = tiredArms(season, school, g);
    const lu0 = savedLineup(season, school);
    // A lineup the commissioner set keeps those nine; any of them who pitch don't.
    const staff = pickStaff(ros, tired, { r, saveAce: !!g.midweek, big }).filter((id, i, a) => !lu0 || !lu0.some(x => x.id === id && x.pos !== 'DP') || a.length < 3);
    const pitcher = ros.players.find(p => p.id === staff[0]);
    const lineup = lu0 ? lu0.map(x => ({ ...x })) : pickLineup(ros, { r, pitcher, noise: big ? 0.6 : g.midweek ? 4.5 : 2.4 });
    return makeSide(season.teams[school], ros, { lineup, staff, tired, style: styleOf(season, school) });
  };
  return { home: side(g.home), away: side(g.away), neutral: !!g.neutral, seed: base, volatility: Number(s.volatility) || 1, runRule: s.runRule, tiebreaker: s.tiebreaker };
}

export const simulate = (season, g, seed) => playGame(gameSetup(season, g, seed));

// A full game that ends in this line score. `he` gives hits and errors to
// match: { home: { H, E }, away: { H, E } }, any of them left out (null).
export function simulateLine(season, g, homeLine, awayLine, he = {}, seed) {
  const fixed = seed ?? hashStr(`${season.year}|${g.id}|${homeLine.join(',')}|${awayLine.join(',')}`);
  return gameFromLine(gameSetup(season, g, fixed), { homeLine, awayLine, ...he });
}
