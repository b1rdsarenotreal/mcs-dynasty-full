// Record books: the best games, seasons and careers in every statistical
// category, from the box scores of every season played, for one program
// (teamBook), a conference or the whole dynasty (leagueBook).

import { seasonStats, rates, pitchRates } from './stats.js?v=20261224230822';
import { BAT, PIT } from './game.js?v=20261224230822';
import { isFinal } from './standings.js?v=20261224230822';
import { playerIndex } from './roster.js?v=20261224230822';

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
export const BAT_BOOK = [['avg', 'Batting average', 'avg', 0, 1], ['hr', 'Home runs'], ['rbi', 'Runs batted in'], ['h', 'Hits'], ['r', 'Runs'], ['d', 'Doubles'], ['t', 'Triples'], ['tb', 'Total bases'], ['bb', 'Walks'], ['sb', 'Stolen bases'], ['obp', 'On-base percentage', 'avg', 0, 1], ['slg', 'Slugging percentage', 'avg', 0, 1], ['ops', 'OPS', 'avg', 0, 1], ['war', 'WAR', 'one'], ['g', 'Games played']];
export const PIT_BOOK = [['era', 'ERA', 'two', 1, 1], ['w', 'Wins'], ['k', 'Strikeouts'], ['outs', 'Innings', 'ip'], ['sho', 'Shutouts'], ['cg', 'Complete games'], ['sv', 'Saves'], ['whip', 'WHIP', 'two', 1, 1], ['k7', 'Strikeouts per 7 innings', 'two', 0, 1], ['baa', 'Opponents average', 'avg', 1, 1], ['war', 'WAR', 'one'], ['g', 'Games pitched']];

const top = (list, [k, , , low, rate], min, field, n = 5) => list
  .filter(x => (rate ? x.line[field] >= min : x.line[k] > 0))
  .sort((a, b) => (low ? a.line[k] - b.line[k] : b.line[k] - a.line[k]) || b.line[field] - a.line[field] || a.from - b.from).slice(0, n);
const ADD = (a, b) => { for (const k of Object.keys(b)) if (typeof b[k] === 'number') a[k] = (a[k] || 0) + b[k]; return a; };

// { season: { bat: [[category, rows]], pit }, career: {...}, seasons }
// A row is { id, name, line, from, to, active }. Careers count only what a
// player did for this school. `school` can also be a test (season, school) for a
// group of schools, such as a conference's members that season; rows then have
// `teams`, the schools he played for in it.
export function teamBook(league, school) {
  const mine = typeof school === 'function' ? school : (se, t) => t === school;
  const years = Object.keys(league.seasons).map(Number).sort((a, b) => a - b);
  const one = { bat: [], pit: [] }, sum = { bat: new Map(), pit: new Map() };
  let seasons = 0;
  const cur = league.seasons[league.currentYear], now = Object.entries(cur.rosters || {}).flatMap(([t, r]) => (mine(cur, t) ? r.players : [])).filter(p => cur.phase !== 'complete' || p.cls < 4), active = new Set(now.map(p => p.id));
  for (const y of years) {
    const se = league.seasons[y];
    if (!se.games.some(g => g.box && (mine(se, g.home) || mine(se, g.away)))) continue;
    seasons++;
    const st = savedStats(se), ix = playerIndex(se);
    for (const kind of ['bat', 'pit']) for (const x of Object.values(st[kind])) {
      if (!mine(se, x.school) || !ix.has(x.id)) continue;
      const name = ix.get(x.id).p.name;
      one[kind].push({ id: x.id, name, line: x, from: y, to: y, teams: [x.school], active: y === league.currentYear && se.phase !== 'complete' });
      const c = sum[kind].get(x.id);
      if (c) { ADD(c.line, x); c.to = y; c.name = name; if (!c.teams.includes(x.school)) c.teams.push(x.school); } else sum[kind].set(x.id, { id: x.id, name, line: ADD({}, x), from: y, to: y, teams: [x.school], active: active.has(x.id) });
    }
  }
  for (const c of sum.bat.values()) rates(c.line); for (const c of sum.pit.values()) pitchRates(c.line);
  const book = (src, min) => ({ bat: BAT_BOOK.map(c => [c, top(src.bat, c, min.pa, 'pa')]), pit: PIT_BOOK.map(c => [c, top(src.pit, c, min.outs, 'outs')]) });
  return { seasons, season: book(one, SEASON_MIN), career: book({ bat: [...sum.bat.values()], pit: [...sum.pit.values()] }, CAREER_MIN) };
}

// ---------- the whole dynasty ----------

// Single-game categories: [key, name, how it's shown, box column].
export const GAME_BAT = [['h', 'Hits', , BAT.H], ['hr', 'Home runs', , BAT.HR], ['rbi', 'Runs batted in', , BAT.RBI], ['r', 'Runs', , BAT.R], ['tb', 'Total bases', , null], ['d', 'Doubles', , BAT.D], ['t', 'Triples', , BAT.T], ['bb', 'Walks', , BAT.BB], ['sb', 'Stolen bases', , BAT.SB]];
export const GAME_PIT = [['k', 'Strikeouts', , PIT.K], ['outs', 'Innings', 'ip', PIT.OUTS]];
const keptGames = new WeakMap();
// The best single games of one season, kept until a game changes. No-hitters
// are complete games by one pitcher that went at least five innings.
function bestGames(season, year, N) {
  const st = savedStats(season), c = keptGames.get(season);
  if (c?.st === st) return c.out;
  const ix = playerIndex(season), out = { bat: GAME_BAT.map(() => []), pit: GAME_PIT.map(() => []), noHit: [] };
  const put = (l, row) => { if (l.length === N && l[N - 1].v >= row.v) return; let i = l.length; while (i > 0 && l[i - 1].v < row.v) i--; l.splice(i, 0, row); if (l.length > N) l.pop(); };
  const games = season.games.filter(g => g.box && isFinal(g)).sort((a, b) => a.week - b.week || a.order - b.order || a.id - b.id);
  for (const g of games) for (const k of ['away', 'home']) {
    const B = g.box, school = g[k], opp = g[k === 'home' ? 'away' : 'home'];
    const row = (x, v) => ({ id: B.ids[x[0]], v, school, opp, year, week: g.week, type: g.type, label: g.label });
    for (const x of B[k].bat) GAME_BAT.forEach(([key, , , col], i) => { const v = key === 'tb' ? x[BAT.H] + x[BAT.D] + 2 * x[BAT.T] + 3 * x[BAT.HR] : x[col]; if (v > 0) put(out.bat[i], row(x, v)); });
    for (const x of B[k].pit) GAME_PIT.forEach(([, , , col], i) => { if (x[col] > 0) put(out.pit[i], row(x, x[col])); });
    const p = B[k].pit; if (p.length === 1 && p[0][PIT.H] === 0 && p[0][PIT.OUTS] >= 15) out.noHit.push({ ...row(p[0], p[0][PIT.K]), bb: p[0][PIT.BB] });
  }
  const name = r => ({ ...r, name: ix.get(r.id)?.p.name || 'Unknown player' });
  for (const s of ['bat', 'pit']) out[s] = out[s].map(l => l.map(name)); out.noHit = out.noHit.map(name);
  keptGames.set(season, { st, out });
  return out;
}

// { game: { bat: [[category, rows]], pit, noHit }, season, career }. Every row
// has `teams`, the schools he played for in order (one, except for careers).
export function leagueBook(league, N = 10) {
  const years = Object.keys(league.seasons).map(Number).sort((a, b) => a - b).filter(y => league.seasons[y].games.some(g => g.box));
  const one = { bat: [], pit: [] }, sum = { bat: new Map(), pit: new Map() }, best = { bat: GAME_BAT.map(() => []), pit: GAME_PIT.map(() => []), noHit: [] };
  const cur = league.seasons[league.currentYear], active = new Set(Object.values(cur.rosters || {}).flatMap(r => r.players.filter(p => cur.phase !== 'complete' || p.cls < 4).map(p => p.id)));
  for (const y of years) {
    const se = league.seasons[y], st = savedStats(se), ix = playerIndex(se), g = bestGames(se, y, N);
    for (const s of ['bat', 'pit']) g[s].forEach((l, i) => best[s][i].push(...l)); best.noHit.push(...g.noHit);
    for (const kind of ['bat', 'pit']) for (const x of Object.values(st[kind])) {
      if (!ix.has(x.id)) continue;
      const name = ix.get(x.id).p.name, c = sum[kind].get(x.id);
      one[kind].push({ id: x.id, name, line: x, from: y, to: y, teams: [x.school], active: y === league.currentYear && se.phase !== 'complete' });
      if (c) { ADD(c.line, x); c.to = y; c.name = name; if (!c.teams.includes(x.school)) c.teams.push(x.school); } else sum[kind].set(x.id, { id: x.id, name, line: ADD({}, x), from: y, to: y, teams: [x.school], active: active.has(x.id) });
    }
  }
  for (const c of sum.bat.values()) rates(c.line); for (const c of sum.pit.values()) pitchRates(c.line);
  const book = (src, min) => ({ bat: BAT_BOOK.map(c => [c, top(src.bat, c, min.pa, 'pa', N)]), pit: PIT_BOOK.map(c => [c, top(src.pit, c, min.outs, 'outs', N)]) });
  const games = (cats, l) => cats.map((c, i) => [c, l[i].sort((a, b) => b.v - a.v || a.year - b.year || a.week - b.week).slice(0, N).map(x => ({ ...x, teams: [x.school] }))]);
  return { seasons: years.length, game: { bat: games(GAME_BAT, best.bat), pit: games(GAME_PIT, best.pit), noHit: best.noHit.map(x => ({ ...x, teams: [x.school] })).reverse() }, season: book(one, SEASON_MIN), career: book({ bat: [...sum.bat.values()], pit: [...sum.pit.values()] }, CAREER_MIN) };
}
