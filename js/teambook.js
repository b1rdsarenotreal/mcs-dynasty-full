// A program's record book: the best seasons and careers in every statistical
// category, from the box scores of every season played.

import { seasonStats, rates, pitchRates } from './stats.js?v=20261222141543';
import { playerIndex } from './roster.js?v=20261222141543';

// Season stats kept until one of the season's games changes.
const kept = new WeakMap();
export function savedStats(season) {
  let n = 0, sum = 0;
  for (const g of season.games) if (g.box) { n++; sum = (sum + g.box.v * (g.id % 997 + 1)) % 9007199254740881; }
  const sig = `${n}|${sum}|${season.teams ? Object.keys(season.teams).join() : ''}`, c = kept.get(season);
  if (c?.sig === sig) return c.st;
  const st = seasonStats(season); kept.set(season, { sig, st });
  return st;
}

// Playing time a rate stat needs, so a hot week isn't a record.
export const SEASON_MIN = { pa: 100, outs: 180 }, CAREER_MIN = { pa: 200, outs: 300 };

// [key, name, how it's shown, 1 when low is good, needs playing time]
export const BAT_BOOK = [['avg', 'Batting average', 'avg', 0, 1], ['hr', 'Home runs'], ['rbi', 'Runs batted in'], ['h', 'Hits'], ['r', 'Runs'], ['d', 'Doubles'], ['t', 'Triples'], ['tb', 'Total bases'], ['bb', 'Walks'], ['sb', 'Stolen bases'], ['obp', 'On-base percentage', 'avg', 0, 1], ['slg', 'Slugging percentage', 'avg', 0, 1], ['ops', 'OPS', 'avg', 0, 1], ['g', 'Games played']];
export const PIT_BOOK = [['era', 'ERA', 'two', 1, 1], ['w', 'Wins'], ['k', 'Strikeouts'], ['outs', 'Innings', 'ip'], ['sho', 'Shutouts'], ['cg', 'Complete games'], ['sv', 'Saves'], ['whip', 'WHIP', 'two', 1, 1], ['k7', 'Strikeouts per 7 innings', 'two', 0, 1], ['baa', 'Opponents average', 'avg', 1, 1], ['g', 'Games pitched']];

const top = (list, [k, , , low, rate], min, field) => list
  .filter(x => (rate ? x.line[field] >= min : x.line[k] > 0))
  .sort((a, b) => (low ? a.line[k] - b.line[k] : b.line[k] - a.line[k]) || b.line[field] - a.line[field] || a.from - b.from).slice(0, 5);
const ADD = (a, b) => { for (const k of Object.keys(b)) if (typeof b[k] === 'number') a[k] = (a[k] || 0) + b[k]; return a; };

// { season: { bat: [[category, rows]], pit }, career: {...}, seasons }
// A row is { id, name, line, from, to, active }. Careers count only what a
// player did for this school.
export function teamBook(league, school) {
  const years = Object.keys(league.seasons).map(Number).sort((a, b) => a - b);
  const one = { bat: [], pit: [] }, sum = { bat: new Map(), pit: new Map() };
  let seasons = 0;
  const cur = league.seasons[league.currentYear], now = (cur.rosters?.[school]?.players || []).filter(p => cur.phase !== 'complete' || p.cls < 4), active = new Set(now.map(p => p.id));
  for (const y of years) {
    const se = league.seasons[y];
    if (!se.games.some(g => g.box && (g.home === school || g.away === school))) continue;
    seasons++;
    const st = savedStats(se), ix = playerIndex(se);
    for (const kind of ['bat', 'pit']) for (const x of Object.values(st[kind])) {
      if (x.school !== school || !ix.has(x.id)) continue;
      const name = ix.get(x.id).p.name;
      one[kind].push({ id: x.id, name, line: x, from: y, to: y, active: y === league.currentYear && se.phase !== 'complete' });
      const c = sum[kind].get(x.id);
      if (c) { ADD(c.line, x); c.to = y; c.name = name; } else sum[kind].set(x.id, { id: x.id, name, line: ADD({}, x), from: y, to: y, active: active.has(x.id) });
    }
  }
  for (const c of sum.bat.values()) rates(c.line); for (const c of sum.pit.values()) pitchRates(c.line);
  const book = (src, min) => ({ bat: BAT_BOOK.map(c => [c, top(src.bat, c, min.pa, 'pa')]), pit: PIT_BOOK.map(c => [c, top(src.pit, c, min.outs, 'outs')]) });
  return { seasons, season: book(one, SEASON_MIN), career: book({ bat: [...sum.bat.values()], pit: [...sum.pit.values()] }, CAREER_MIN) };
}
