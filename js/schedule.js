// Regular-season schedule. Its length comes from the season's settings
// (12 weeks by default). The last weeks are conference series (round robin,
// three games each). A conference's size sets when its conference play
// starts: one week per round of its round robin, up to 9 weeks, all ending on
// the final weekend. The weeks before are non-conference weekend series. From week 4
// (a setting) until the week before the last, there are midweek
// games on Tuesdays and Wednesdays, single or two at a time: each matchup is one
// of the kinds in MIDWEEK that the settings allow, at random. Teams without a conference series in a
// week get a non-conference series.
// When `prev` (last season) is given, conference opponents who met last year
// swap home and away.
//
// Early-season tournaments: in the first weeks (3 by default, a setting),
// some teams go to a tournament at one of the schools instead of a weekend
// series: 3 to 5 teams, never two from the same conference. It's only a way to
// get games in, so teams at the same one can play 4, 5 or 6; see `campusGames`.
// Every team plays one or two tournaments.
// Before those are drawn, the big neutral-site tournaments (showcases, a
// setting) invite their teams: see `showcasesOf` and `showcaseWeek`.
// Teams play midweek about every other week (a setting; or every week), with
// teams that played fewer weekend games getting a few more so season totals
// stay close together.

import { isIndependent } from './standings.js?v=20261228134302';
import { cityPoint, miles } from './geo.js?v=20261228134302';
import { rng, shuffle, hashStr } from './util.js?v=20261228134302';

export const DEFAULT_REG_WEEKS = 12;
export const DEFAULT_MIDWEEK_START = 4;
export const DEFAULT_TOURNEY_WEEKS = 3;
export const MIDWEEK_FREQ = { half: 'About every other week', every: 'Every week' };
// Big neutral-site tournaments: name, ballpark, city, week, how many teams go
// and how many games each one plays. Kept in settings.showcases once edited.
export const DEFAULT_SHOWCASES = [
  { name: 'Gulf Coast Classic', stadium: 'Gulf Coast Softball Complex', city: 'Clearwater, Fla.', week: 1, teams: 12, games: 5 },
  { name: 'Desert Invitational', stadium: 'Desert Sun Softball Park', city: 'Palm Springs, Calif.', week: 2, teams: 16, games: 5 },
  { name: 'Alamo City Showdown', stadium: 'Mission Fields', city: 'San Antonio, Texas', week: 3, teams: 10, games: 4 },
];
export const SHOWCASE_LIMITS = { weeks: 4, teams: [8, 10, 12, 14, 16, 18, 20, 24], games: [4, 5, 6] };
export const showcasesOf = settings => settings?.showcases ?? DEFAULT_SHOWCASES;
const SHOWCASE_DAYS = { 4: [['Thu', 0], ['Fri', 0], ['Sat', 0], ['Sun', 0]], 5: [['Thu', 0], ['Fri', 0], ['Sat', 0], ['Sat', 0.5], ['Sun', 0]], 6: [['Thu', 0], ['Fri', 0], ['Fri', 0.5], ['Sat', 0], ['Sat', 0.5], ['Sun', 0]] };
const TOURNEY_NAMES = ['Classic', 'Invitational', 'Challenge', 'Showcase', 'Kickoff', 'Tournament'];
// The kinds of midweek matchup: label, days, games. Each one is drawn at random
// from the kinds switched on (settings.midweekKinds; every kind to begin with,
// none = no midweek games). settings.midweek is from before that.
export const MIDWEEK = {
  'dh-tue': ['Tuesday doubleheader', ['Tue', 'Tue']], 'dh-wed': ['Wednesday doubleheader', ['Wed', 'Wed']],
  'one-tue': ['Single game Tuesday', ['Tue']], 'one-wed': ['Single game Wednesday', ['Wed']], split: ['One game Tuesday, one Wednesday', ['Tue', 'Wed']],
};
const OLD_MIDWEEK = { single: ['one-tue'], doubleheader: ['dh-tue'], split: ['split'] };
export const midweekKinds = settings => Object.keys(MIDWEEK).filter(k => (settings?.midweekKinds ?? OLD_MIDWEEK[settings?.midweek] ?? Object.keys(MIDWEEK)).includes(k));
// Midweek games a team plays on average in a week it has a matchup, and in a
// season of `weeks` midweeks. The total is the same with single games mixed in:
// teams just play midweek more often.
export function midweekPlan(settings, weeks) {
  const kinds = midweekKinds(settings), sizes = kinds.map(k => MIDWEEK[k][1].length), avg = sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : 0;
  return { kinds, avg, total: (settings?.midweekFreq ?? 'half') === 'every' ? weeks * avg : Math.min(weeks * avg, weeks * 0.6 * Math.max(0, ...sizes)) };
}

// Conference weeks for a season of `regWeeks` weeks whose largest
// conference round robin needs `rounds` weeks.
// No conference plays more than 9 weeks of conference series. A conference
// with more than 10 teams plays 9 of its members each season (which ones
// changes every year); smaller conferences start conference play later.
export const MAX_CONF_WEEKS = 9;
export function confWeeksFor(regWeeks, rounds) { return Math.max(1, Math.min(regWeeks - 2, MAX_CONF_WEEKS, Math.max(rounds, regWeeks - 4))); }
const rrRounds = n => (n < 2 ? 0 : n % 2 ? n : n - 1);
export const DAY_ORDER = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

export function blankGame(season, fields) {
  return {
    id: season.nextId++, type: 'regular', week: 1, day: 'Fri', order: DAY_ORDER.Fri,
    home: null, away: null, neutral: false, confGame: false, series: null, label: '',
    final: false, homeLine: [], awayLine: [], homeR: null, homeH: null, homeE: null, awayR: null, awayH: null, awayE: null,
    pitching: null, source: null, ...fields,
  };
}

// How a conference plays its weekend series: one game a day, or a Saturday
// doubleheader with the other game on Friday or Sunday. Set per conference
// (Standings → Commissioner). Non-conference series are Fri–Sat–Sun until the first
// week of conference play anywhere; from then on they're 'dh-early', done by
// Saturday with a doubleheader on Friday or Saturday at random.
export const CONF_WEEKENDS = [
  ['fss', 'Friday, Saturday, Sunday'],
  ['dh-fri', 'Friday, then a Saturday doubleheader'],
  ['dh-sun', 'Saturday doubleheader, then Sunday'],
  ['dh-mix', 'Saturday doubleheader, plus Friday or Sunday (varies)'],
];
// The three games' days for a series: [{ day, order, dh }]. `dh` is 1 or 2
// for the games of a doubleheader.
export function seriesDays(fmt, sid = '') {
  const one = day => ({ day, order: DAY_ORDER[day], dh: 0 });
  const dh = [{ day: 'Sat', order: DAY_ORDER.Sat, dh: 1 }, { day: 'Sat', order: DAY_ORDER.Sat + 0.5, dh: 2 }];
  if (fmt === 'dh-mix') fmt = hashStr(String(sid)) % 2 ? 'dh-fri' : 'dh-sun';
  if (fmt === 'dh-early') { if (hashStr(`early|${sid}`) % 2) fmt = 'dh-fri'; else return [{ day: 'Fri', order: DAY_ORDER.Fri, dh: 1 }, { day: 'Fri', order: DAY_ORDER.Fri + 0.5, dh: 2 }, one('Sat')]; }
  if (fmt === 'dh-fri') return [one('Fri'), ...dh];
  if (fmt === 'dh-sun') return [...dh, one('Sun')];
  return [one('Fri'), one('Sat'), one('Sun')];
}
// Re-lay a conference's unplayed weekend series in the current season after
// its format changes. Series with a game already played keep their days.
export function applyConfWeekend(season, conf) {
  const fmt = season.settings?.confWeekend?.[conf];
  const bySeries = {};
  for (const g of season.games) if (g.type === 'regular' && g.confGame && g.series && season.teams[g.home]?.conference === conf) (bySeries[g.series] ||= []).push(g);
  let n = 0;
  for (const [sid, gs] of Object.entries(bySeries)) {
    if (gs.length !== 3 || gs.some(g => g.final || g.homeR != null)) continue;
    gs.sort((a, b) => a.order - b.order || a.id - b.id);
    seriesDays(fmt, sid).forEach((slot, i) => Object.assign(gs[i], slot));
    n++;
  }
  return n;
}

// A season scheduled before non-conference series finished by Saturday once
// conference play starts: moves the ones nobody has played yet, one time.
export function applyEarlyDh(season) {
  if (season.earlyDh) return 0;
  season.earlyDh = true;
  const reg = season.games.filter(g => g.type === 'regular'), start = Math.min(Infinity, ...reg.filter(g => g.confGame).map(g => g.week)), by = {};
  for (const g of reg) if (!g.confGame && g.series && !g.midweek && g.week >= start) (by[g.series] ||= []).push(g);
  let n = 0;
  for (const [sid, gs] of Object.entries(by)) {
    if (gs.length !== 3 || gs.some(g => g.final || g.homeR != null)) continue;
    gs.sort((a, b) => a.order - b.order || a.id - b.id);
    seriesDays('dh-early', sid).forEach((slot, i) => Object.assign(gs[i], slot)); n++;
  }
  return n;
}

// Count each team's conference series in a set of rounds.
export function confSeriesCounts(rounds, list) {
  const n = Object.fromEntries(list.map(t => [t, 0]));
  for (const pairs of rounds) for (const [a, b] of pairs) if (a && b) { n[a]++; n[b]++; }
  return n;
}

// Pick series to drop so every team ends with exactly `k` series: team t
// must lose `need[t]` series, each shared with another team that has
// series to lose. Small conferences, so a backtracking search is quick.
function pickDrops(edges, need, r) {
  const left = { ...need }, chosen = [], used = new Set();
  const solve = () => {
    const todo = Object.keys(left).filter(t => left[t] > 0);
    if (!todo.length) return true;
    // Most constrained team first: the one with the fewest usable series.
    const opts = t => edges.filter((e, i) => !used.has(i) && (e.a === t ? left[e.b] > 0 : e.b === t && left[e.a] > 0));
    const t = todo.reduce((x, y) => (opts(y).length - left[y] < opts(x).length - left[x] ? y : x));
    for (const e of shuffle(opts(t), r)) {
      const i = edges.indexOf(e);
      used.add(i); left[e.a]--; left[e.b]--; chosen.push(i);
      if (solve()) return true;
      used.delete(i); left[e.a]++; left[e.b]++; chosen.pop();
    }
    return false;
  };
  return solve() ? chosen : null;
}

// A conference's rounds for the season, capped at `maxWeeks`. Fail-safe:
// every member plays the same number of conference series. With an odd
// number of teams one team sits out each round, and when the round robin is
// cut short some teams would get an extra series; those extra series are
// dropped (the teams get a non-conference series or Thursday game that
// weekend instead). If no clean set of drops exists, the round robin is
// redrawn and tried again.
export function confRounds(list, maxWeeks, r) {
  if (list.length < 2) return [];
  for (let attempt = 0; attempt < 40; attempt++) {
    let rounds = roundRobin(list, r);
    if (rounds.length > maxWeeks) rounds = rounds.slice(0, maxWeeks);
    const counts = confSeriesCounts(rounds, list);
    let k = Math.min(...Object.values(counts));
    if (Object.values(counts).every(c => c === k)) return rounds;
    // Every team playing k series needs list.length * k to be even.
    if ((list.length * k) % 2) k--;
    const edges = rounds.flatMap((pairs, ri) => pairs.filter(([a, b]) => a && b).map(([a, b]) => ({ a, b, ri })));
    const need = Object.fromEntries(list.map(t => [t, counts[t] - k]));
    const drops = pickDrops(edges, need, r);
    if (!drops) continue;
    const gone = new Set(drops.map(i => edges[i]));
    return rounds.map((pairs, ri) => pairs.filter(([a, b]) => !(a && b) || !edges.some(e => gone.has(e) && e.ri === ri && e.a === a && e.b === b)));
  }
  throw new Error(`Couldn't give every team in a ${list.length}-team conference the same number of conference series.`);
}

// Circle-method round robin. Returns rounds of [a, b] pairs (null = bye).
export function roundRobin(teams, r) {
  const list = shuffle(teams, r);
  if (list.length % 2) list.push(null);
  const n = list.length, rounds = [];
  for (let k = 0; k < n - 1; k++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i], b = list[n - 1 - i];
      pairs.push(k % 2 ? [b, a] : [a, b]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop());
  }
  return rounds;
}

// Pairs of teams from different conferences that make geographic sense: each
// team is matched with the cheapest partner by `cost` (miles, plus up to
// `jitter` of luck so it isn't always the nearest school), then pairs are
// swapped around while that lowers the total. Teams not met yet come first,
// and nobody is paired when it costs more than `max`. With an odd number, one
// team sits out: whoever has played the most, then whoever has sat out least.
const NEAR_JITTER = 350, NEAR_REPEAT = 3000;
// Travel, after real Division I schedules (2022-2026, from PEAR's data): a
// midweek road trip is about 125 miles, 95% are under 850; a non-conference
// series is about 400; a team hardly ever plays more than 250 miles away the
// day before another game, or flies across the country for one game.
// Two opponents in one midweek are within 250 miles of each other's fields (a
// team at home Tuesday and away Wednesday goes about 85), and one game is never
// worth more than a drive (from home, or from a weekend on the road): a longer
// trip is for two games.
const NEXT_DAY = 250, ONE_GAME = 350, HOME_AFTER = 500, TURN = 4;
const THU_MILES = 300, MID_MILES = 600, WEEKEND_JITTER = 700, BYE_MILES = 1700, FLIGHT = 900;
function nearPairs(pool, teams, met, r, played, sat, cost, { jitter = NEAR_JITTER, max = Infinity, repeat = NEAR_REPEAT } = {}) {
  let idle = [];
  if (pool.length % 2 && played) {
    const most = Math.max(...pool.map(t => played[t]));
    const top = pool.filter(t => played[t] === most);
    const fewest = Math.min(...top.map(t => sat?.[t] || 0));
    const cands = top.filter(t => (sat?.[t] || 0) === fewest);
    idle = [cands[Math.floor(r() * cands.length)]];
    pool = pool.filter(t => t !== idle[0]);
    if (sat) sat[idle[0]] = (sat[idle[0]] || 0) + 1;
  }
  const jit = new Map();
  const c = (a, b) => {
    if (rival(teams, a, b)) return Infinity;
    const k = key(a, b), d = cost(a, b);
    if (d > (typeof max === 'function' ? max(a, b) : max)) return Infinity;
    if (!jit.has(k)) jit.set(k, r() * jitter);
    return d + jit.get(k) + (met.has(k) ? repeat : 0);
  };
  const left = shuffle(pool, r), pairs = [], out = [];
  while (left.length > 1) {
    const a = left.shift();
    let best = -1, bc = Infinity;
    left.forEach((b, j) => { const x = c(a, b); if (x < bc) { bc = x; best = j; } });
    if (best < 0) { out.push(a); continue; }
    pairs.push([a, left.splice(best, 1)[0]]);
  }
  out.push(...left.splice(0));
  // Two teams left over that can't play each other (conference rivals, say)
  // split up another pair, so as many teams as possible get a game.
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const x = out[i], y = out[j]; let best = null, bc = Infinity;
    pairs.forEach(([a, b], k) => { for (const [p, q] of [[a, b], [b, a]]) { const d = c(x, p) + c(y, q) - c(a, b); if (d < bc) { bc = d; best = [k, p, q]; } } });
    if (!best) continue;
    pairs[best[0]] = [x, best[1]]; pairs.push([y, best[2]]);
    out.splice(j, 1); out.splice(i, 1); i--; break;
  }
  // Swap partners between two pairs when that lowers their combined cost.
  for (let pass = 0, better = true; better && pass < 6; pass++) {
    better = false;
    for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) {
      const [a, b] = pairs[i], [x, y] = pairs[j], now = c(a, b) + c(x, y);
      if (c(a, x) + c(b, y) < now - 1) { pairs[i] = [a, x]; pairs[j] = [b, y]; better = true; }
      else if (c(a, y) + c(b, x) < now - 1) { pairs[i] = [a, y]; pairs[j] = [b, x]; better = true; }
    }
  }
  return { pairs, idle: [...idle, ...out, ...left] };
}

const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
// Conference rivals; independents are nobody's rivals.
const rival = (teams, a, b) => teams[a].conference === teams[b].conference && !isIndependent(teams[a].conference);

// `k` rounds in which every team plays once, never a conference rival or the
// same team twice, or a pair that's `full` (no meetings left). Otherwise a random draw, not by ratings.
function showcaseRounds(teams, list, k, met, r, full = () => false) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const seen = new Set(), rounds = [];
    while (rounds.length < k) {
      const cost = new Map(), c = (a, b) => { const q = key(a, b); if (!cost.has(q)) cost.set(q, r() + (met.has(q) ? 40 : 0)); return cost.get(q); };
      const pairs = [], left = new Set(shuffle(list, r)); let steps = 0;
      const solve = () => {
        if (!left.size) return true;
        if (++steps > 400) return false;
        const open = a => [...left].filter(b => b !== a && !rival(teams, a, b) && !seen.has(key(a, b)) && !full(a, b));
        let a = null, opts = null;
        for (const x of left) { const o = open(x); if (!opts || o.length < opts.length) { a = x; opts = o; } }
        for (const b of opts.sort((x, y) => c(a, x) - c(a, y))) {
          left.delete(a); left.delete(b); pairs.push([a, b]);
          if (solve()) return true;
          left.add(a); left.add(b); pairs.pop();
        }
        return false;
      };
      if (!solve()) break;
      for (const [a, b] of pairs) seen.add(key(a, b));
      rounds.push(pairs);
    }
    if (rounds.length === k) return rounds;
  }
  return null;
}

// Tournaments at a school have one field (the owner's rules): 4 to 6 games a team, not
// always the same number, two meetings at most, 4 games a day on the field and
// never more than 2 a day for a team. With 3 teams that makes it 4 games each.
// Nobody plays the last game at night and the first one the next morning.
export const CAMPUS = { teams: [3, 5], games: [4, 6], meetings: 2, perDay: 4, teamDay: 2 };
// The most two teams meet in a regular season, and in a day the most a team plays.
export const MAX_MEETINGS = 5, MAX_PER_DAY = 2;
const orders = l => (l.length < 2 ? [l] : l.flatMap((x, i) => orders([...l.slice(0, i), ...l.slice(i + 1)]).map(o => [x, ...o])));
// The games of one: [{ day, slot, a, b }], slot 0 first on the day. `met` says which pairs have already played.
export function campusGames(list, host, r, met = () => false) {
  const n = list.length, P = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) P.push([i, j]);
  let best = null;
  for (let go = 0; go < 200 && !(best && (go >= 30 || best.bad < 1)); go++) {
    const want = list.map(() => { const x = r(); return n === 3 || x < 0.45 ? 4 : x < 0.85 ? 5 : 6; });
    if (want.reduce((a, b) => a + b, 0) % 2) { const i = Math.floor(r() * n); want[i] += want[i] < 6 ? 1 : -1; }
    const total = want.reduce((a, b) => a + b, 0) / 2, days = total > 12 || r() < (total > 8 ? 0.6 : 0.35) ? 4 : 3;
    const left = [...want], times = {}, D = Array.from({ length: days }, () => ({ g: [], c: Array(n).fill(0) }));
    let k = 0;
    for (; k < total; k++) {
      let pick = null, low = Infinity;
      D.forEach((d, di) => { if (d.g.length < CAMPUS.perDay) for (const [a, b] of P) {
        const q = `${a}-${b}`;
        if (!left[a] || !left[b] || (times[q] || 0) >= CAMPUS.meetings || d.c[a] >= CAMPUS.teamDay || d.c[b] >= CAMPUS.teamDay || d.g.some(x => x[0] === a && x[1] === b)) continue;
        const c = d.g.length + d.c[a] + d.c[b] - left[a] - left[b] + (times[q] || 0) * 1.5 + (met(list[a], list[b]) ? 1.5 : 0) + r() * 2.5;
        if (c < low) { low = c; pick = [d, a, b, q]; }
      } });
      if (!pick) break;
      const [d, a, b, q] = pick; d.g.push([a, b]); d.c[a]++; d.c[b]++; times[q] = (times[q] || 0) + 1; left[a]--; left[b]--;
    }
    if (k < total || D.some(d => !d.g.length)) continue;
    // The order of each day: rest between a team's two games, and the host at night.
    const H = list.indexOf(host); let bad = 0, prev = null; const out = [];
    D.forEach((d, di) => {
      let o = null, low = Infinity;
      for (const x of orders(d.g)) {
        let c = r() * 0.1 + (d.c[H] && !x[x.length - 1].includes(H) ? 0.4 : 0);
        for (let i = 1; i < x.length; i++) if (x[i].some(t => x[i - 1].includes(t))) c += 0.3;
        if (prev && prev.length > 2 && x.length > 2 && x[0].some(t => prev[prev.length - 1].includes(t))) c += 5;
        if (c < low) { low = c; o = x; }
      }
      bad += low; prev = o; o.forEach(([a, b], slot) => out.push({ day: ['Thu', 'Fri', 'Sat', 'Sun'][di + 4 - days], slot, a: list[a], b: list[b] }));
    });
    if (!best || bad < best.bad) best = { bad, out };
  }
  return best.out;
}

export function generateSchedule(season, seed = hashStr(String(season.year)), prev = null) {
  const r = rng(seed);
  const teams = season.teams;
  const names = Object.keys(teams);
  const homeCount = Object.fromEntries(names.map(n => [n, 0]));
  const played = Object.fromEntries(names.map(n => [n, 0]));
  const metSeries = new Set(), metMid = new Set(), metThu = new Set();
  // Games each pair has against each other so far; `room` is how many more they may play.
  const meets = new Map(), count = (a, b, n) => meets.set(key(a, b), (meets.get(key(a, b)) || 0) + n), room = (a, b) => MAX_MEETINGS - (meets.get(key(a, b)) || 0);
  const games = [];
  let seriesNo = 1;

  // Who hosted each conference series last season.
  const lastHost = new Map();
  for (const g of prev?.games || []) if (g.type === 'regular' && g.confGame) lastHost.set(key(g.home, g.away), g.home);
  const orientConf = (a, b) => {
    const h = lastHost.get(key(a, b));
    if (h === a) return [b, a];
    if (h === b) return [a, b];
    return orient(a, b);
  };
  const orient = (a, b) => {
    if (homeCount[a] > homeCount[b]) return [b, a];
    if (homeCount[a] < homeCount[b]) return [a, b];
    return r() < 0.5 ? [a, b] : [b, a];
  };
  const addSeries = (week, home, away, conf) => {
    const sid = `${season.year}-${seriesNo++}`;
    const fmt = conf ? season.settings?.confWeekend?.[teams[home].conference] : week >= confStart ? 'dh-early' : null;
    for (const slot of seriesDays(fmt, sid)) {
      games.push(blankGame(season, { week, ...slot, home, away, confGame: conf, series: sid }));
    }
    homeCount[home] += 3; played[home] += 3; played[away] += 3;
    metSeries.add(key(home, away)); count(home, away, 3);
  };

  const REG = season.settings?.regWeeks ?? DEFAULT_REG_WEEKS;
  const midStart = season.settings?.midweekStart ?? DEFAULT_MIDWEEK_START;
  const midSkipLast = season.settings?.midweekSkipLast ?? true;
  season.regWeeks = REG;
  const byConf = {};
  for (const n of names) if (!isIndependent(teams[n].conference)) (byConf[teams[n].conference] ||= []).push(n);
  // Conference rounds go in the last weeks of the season.
  const confWeeks = confWeeksFor(REG, Math.max(0, ...Object.values(byConf).map(l => rrRounds(l.length))));
  const weekPairs = {}; // week -> conference pairs
  // A conference that needs fewer rounds than there are conference weeks
  // starts its conference play later: its open weeks come first, so once a
  // conference starts it plays every weekend until the end of the season.
  for (const [conf, list] of Object.entries(byConf).sort((a, b) => a[0].localeCompare(b[0]))) {
    if (list.length < 2) continue;
    const rounds = confRounds(list, confWeeks, r);
    const first = REG - rounds.length + 1;
    rounds.forEach((pairs, i) => { (weekPairs[first + i] ||= []).push(...pairs.filter(([a, b]) => a && b).map(p => [...p, conf])); });
  }

  const confStart = Math.min(Infinity, ...Object.keys(weekPairs).filter(w => weekPairs[w].length).map(Number));
  season.earlyDh = true;

  // ---- early-season tournaments: who plays in which week ----
  const TW = Math.max(0, Math.min(season.settings?.tourneyWeeks ?? DEFAULT_TOURNEY_WEEKS, REG));
  const confBusy = w => new Set((weekPairs[w] || []).flatMap(([a, b]) => [a, b]));
  const tCount = Object.fromEntries(names.map(n => [n, 0]));
  const second = new Set(shuffle(names, r).slice(0, Math.round(names.length / 2))); // about half play two
  const eligibleWeeks = n => Array.from({ length: TW }, (_, i) => i + 1).filter(w => !confBusy(w).has(n));
  let tNo = 1;
  // The big neutral-site events of a week. Invitations are mostly
  // luck, not ratings, with a lean toward schools nearby;
  // going to a second one is less likely, and
  // a school with no other chance at a tournament goes first. No conference sends more than about a
  // quarter of the field, unless the field can't be filled any other way.
  const shows = {}, venueAt = {};
  const showcaseWeek = (week, free) => {
    const gone = new Set();
    for (const sc of showcasesOf(season.settings)) {
      if (Math.min(sc.week, REG) !== week) continue;
      const at = cityPoint(sc.city), pts = {};
      const pool = free.filter(n => !gone.has(n) && tCount[n] < (week > TW ? 3 : 2));
      for (const n of pool) { const from = cityPoint(teams[n].city); pts[n] = -(at && from ? miles(from, at) / 1600 : 0.6) - (shows[n] || 0) * 1.6 + (tCount[n] ? 0 : eligibleWeeks(n).some(w => w > week) ? 0.7 : 5) + r() * 3; }
      pool.sort((a, b) => pts[b] - pts[a]);
      let field = [], rounds = null, k = Math.max(4, Math.min(6, sc.games));
      for (let size = Math.min(24, sc.teams - (sc.teams % 2), pool.length - (pool.length % 2)); size >= 8 && !rounds; size -= 2) {
        for (let cap = Math.ceil(size / 4); cap <= size / 2 && !rounds; cap++) {
          const n = {}; field = [];
          for (const t of pool) { const c = teams[t].conference; if (field.length < size && (isIndependent(c) || (n[c] || 0) < cap)) { field.push(t); n[c] = (n[c] || 0) + 1; } }
          if (field.length < size) continue;
          for (let g = k; g >= 4 && !rounds; g--) rounds = showcaseRounds(teams, field, g, metSeries, r, (a, b) => room(a, b) < 1);
        }
      }
      if (!rounds) continue;
      const id = `${season.year}-s${tNo++}`, side = Object.fromEntries(field.map(t => [t, 0]));
      venueAt[id] = at;
      rounds.forEach((pairs, i) => {
        const [day, half] = SHOWCASE_DAYS[rounds.length][i];
        pairs.forEach(([a, b], j) => {
          // Home here only means batting last, so it's kept even too.
          const [home, away] = side[a] < side[b] || (side[a] === side[b] && r() < 0.5) ? [a, b] : [b, a];
          side[home]++; side[away]--;
          games.push(blankGame(season, { week, day, order: DAY_ORDER[day] + half + j * 0.01, home, away, neutral: true, tourney: id, showcase: true, label: sc.name, venue: { stadium: sc.stadium || '', city: sc.city || '' } }));
          played[a]++; played[b]++; metSeries.add(key(a, b)); count(a, b, 1);
        });
      });
      for (const t of field) { gone.add(t); tCount[t]++; shows[t] = (shows[t] || 0) + 1; }
    }
    return gone;
  };
  // Two teams that can't be in the same tournament: conference rivals, or too few meetings left.
  const clash = (a, b) => rival(teams, a, b) || room(a, b) < CAMPUS.meetings;
  const tourneyWeek = (week, free) => {
    if (week > TW) return [];
    const [least, most] = CAMPUS.teams;
    const left = TW - week + 1;
    const want = n => tCount[n] < (second.has(n) ? 2 : 1);
    // Teams that still need a first tournament and are running out of weeks go first.
    const remaining = n => eligibleWeeks(n).filter(w => w >= week).length;
    const wanting = free.filter(want);
    // Teams that have already played one (but not two) can fill out an event.
    const cands = shuffle(free.filter(n => tCount[n] < 2), r);
    const must = wanting.filter(n => tCount[n] === 0 && remaining(n) <= 1);
    // Enough events for the teams that must play now, spread by conference.
    const byC = {};
    for (const n of wanting.filter(n => tCount[n] === 0)) (byC[teams[n].conference] ||= []).push(n);
    const perConf = Math.max(0, ...Object.values(byC).map(l => Math.ceil(l.length / left)));
    const target = Math.max(0, Math.round((names.length * 1.5) / Math.max(1, TW)) - (names.filter(n => !confBusy(week).has(n)).length - free.length));
    let E = Math.max(Math.round(target / 4.1), Math.ceil(must.length / 5), perConf);
    E = Math.min(E, Math.floor(cands.length / CAMPUS.teams[0]));
    if (!wanting.length) E = 0;
    // Build each event one team at a time, always drawing from the conference
    // with the most teams still waiting, so later weeks aren't left with
    // teams from only a few conferences.
    const events = [];
    const used = new Set();
    const pickFrom = (ev, size) => {
      while (ev.length < size) {
        const open = cands.filter(n => !used.has(n) && !ev.some(x => clash(x, n)));
        if (!open.length) return;
        const demand = {};
        for (const n of names) if (want(n)) demand[teams[n].conference] = (demand[teams[n].conference] || 0) + (tCount[n] === 0 ? 3 : 1);
        const prio = n => (tCount[n] === 0 ? 0 : 10) + (want(n) ? 0 : 30) + remaining(n) - demand[teams[n].conference] * 0.5 + r() * 0.1;
        const n = open.reduce((x, y) => (prio(y) < prio(x) ? y : x));
        ev.push(n); used.add(n);
      }
    };
    for (let e = 0; e < E; e++) { const ev = [], x = r(); pickFrom(ev, x < 0.2 ? 3 : x < 0.65 ? 4 : 5); if (ev.length < least) { ev.forEach(n => used.delete(n)); break; } events.push(ev); }
    // Anyone who has to play this week and was left out joins an event with room, or gets one of his own.
    for (const n of must) if (!used.has(n)) {
      const ev = events.find(l => l.length < most && !l.some(x => clash(x, n)));
      if (ev) { ev.push(n); used.add(n); continue; }
      const own = [n]; used.add(n); pickFrom(own, 4);
      if (own.length < least) own.forEach(t => used.delete(t)); else events.push(own);
    }
    // Everyone else plays a weekend series, so an even number has to be left. An odd team
    // out joins a tournament with room; if they're all full, one lets a team go.
    if (events.length && (free.length - used.size) % 2) {
      const open = free.filter(n => !used.has(n) && tCount[n] < 2).sort((a, b) => tCount[a] - tCount[b] || remaining(a) - remaining(b));
      let done = false;
      for (const n of open) { const ev = events.filter(l => l.length < most && !l.some(x => clash(x, n))).sort((a, b) => a.length - b.length)[0]; if (ev) { ev.push(n); used.add(n); done = true; break; } }
      if (!done) for (const ev of events) if (ev.length > least) {
        const n = ev.filter(x => !must.includes(x)).sort((a, b) => tCount[b] - tCount[a] || remaining(b) - remaining(a))[0];
        if (n) { ev.splice(ev.indexOf(n), 1); used.delete(n); break; }
      }
    }
    return events;
  };
  const playTourneys = (week, events) => {
    for (const ev of events) {
      const host = [...ev].sort((a, b) => homeCount[a] - homeCount[b] || (r() - 0.5))[0];
      const id = `${season.year}-t${tNo++}`;
      const name = `${host} ${TOURNEY_NAMES[hashStr(`${season.year}|${host}|${week}`) % TOURNEY_NAMES.length]}`;
      const at = {}; // who was the home team when a pair met the first time
      for (const { day, slot, a, b } of campusGames(ev, host, r, (x, y) => metSeries.has(key(x, y)))) {
        const k = key(a, b);
        let home, away;
        if (a === host || b === host) { home = host; away = a === host ? b : a; } else if (at[k]) { away = at[k]; home = away === a ? b : a; } else [home, away] = orient(a, b);
        at[k] = home;
        const atHost = home === host;
        games.push(blankGame(season, { week, day, order: DAY_ORDER[day] + slot * 0.2, home, away, tourney: id, label: name, ...(atHost ? {} : { neutral: true, site: host }) }));
        if (atHost) homeCount[host]++;
        played[a]++; played[b]++; count(a, b, 1);
      }
      ev.forEach((a, i) => ev.slice(i + 1).forEach(b => { if (meets.get(key(a, b))) metSeries.add(key(a, b)); }));
      for (const n of ev) tCount[n]++;
    }
  };

  // ---- weekends ----
  const home = Object.fromEntries(names.map(n => [n, cityPoint(teams[n].city)]));
  const roadTrip = (a, b) => miles(home[a], home[b]) ?? 600; // no location: neither near nor far
  const OVER = 20000; // a sixth meeting only when there's nobody else to play
  const thuWeek = {}; // week -> teams with a lone Thursday game
  const satWeekend = {};
  for (let week = 1; week <= REG; week++) {
    const busy = new Set();
    for (const [a, b] of weekPairs[week] || []) {
      const [h, aw] = orientConf(a, b);
      addSeries(week, h, aw, true); busy.add(a); busy.add(b);
    }
    const away = showcaseWeek(week, names.filter(n => !busy.has(n)));
    const events = tourneyWeek(week, names.filter(n => !busy.has(n) && !away.has(n)));
    const inTourney = new Set([...away, ...events.flat()]);
    const free = names.filter(n => !busy.has(n) && !inTourney.has(n));
    let { pairs, idle } = nearPairs(free, teams, metSeries, r, played, satWeekend, (a, b) => roadTrip(a, b) + (room(a, b) < 3 ? OVER : 0), { jitter: WEEKEND_JITTER, max: week >= confStart ? BYE_MILES : Infinity });
    // While there are early tournaments nobody sits out a weekend (the owner caught Pittsburgh
    // with one Thursday game in week 1): a team without a series joins a tournament with
    // room, or it and the nearest two teams about to play each other make one of three.
    // If neither works, it takes the place of a team in a series that can join one.
    if (week <= TW) for (const a of [...idle]) {
      const spot = t => (tCount[t] >= 2 ? null : events.filter(l => l.length < CAMPUS.teams[1] && !l.some(x => clash(x, t))).sort((x, y) => x.length - y.length)[0]);
      const far = ([x, y]) => roadTrip(a, x) + roadTrip(a, y), near = [...pairs].sort((x, y) => far(x) - far(y));
      const ev = spot(a), trio = !ev && tCount[a] < 2 && near.find(p => p.every(x => tCount[x] < 2 && !clash(x, a)));
      if (ev) ev.push(a);
      else if (trio) { pairs = pairs.filter(p => p !== trio); events.push([a, ...trio]); trio.forEach(x => inTourney.add(x)); }
      else {
        const swap = near.flatMap(p => [p, [p[1], p[0]]].map(([out, stays]) => ({ p, out, stays }))).find(({ out, stays }) => spot(out) && !rival(teams, a, stays) && room(a, stays) >= 3);
        if (!swap) continue;
        spot(swap.out).push(swap.out); inTourney.add(swap.out); pairs = pairs.map(p => (p === swap.p ? [a, swap.stays] : p));
      }
      if (ev || trio) inTourney.add(a);
      idle = idle.filter(x => x !== a);
    }
    playTourneys(week, events);
    for (const [a, b] of pairs) { const [h, aw] = orient(a, b); addSeries(week, h, aw, false); }
    // A team without a weekend series (a conference bye with nobody else free,
    // or the odd team out) plays a Thursday game, but only a short trip: a
    // neighbor visits, or a team on its way to a series nearby stops by, or
    // it visits a neighbor that's home that weekend. Otherwise it's off, like
    // real teams on a bye, and makes up the games midweek.
    const thu = new Set(), stay = {};
    for (const g of games) if (g.week === week && !g.tourney) stay[g.home] = stay[g.away] = home[g.home];
    const close = (p, q) => { const d = miles(p, q); return d !== null && d <= THU_MILES; };
    for (const a of shuffle(idle, r)) {
      const opts = [];
      for (const b of names) {
        if (b === a || thu.has(b) || idle.includes(b) || inTourney.has(b) || !stay[b] || rival(teams, a, b) || room(a, b) < 1) continue;
        if (close(stay[b], home[a])) opts.push([a, b]);
        if (stay[b] === home[b] && close(home[a], home[b])) opts.push([b, a]);
      }
      if (!opts.length) continue;
      const score = ([h, aw]) => { const b = h === a ? aw : h; return (metThu.has(key(a, b)) ? 100 : 0) + (metSeries.has(key(a, b)) ? 10 : 0) + played[b] + (homeCount[h] - homeCount[aw]) / 4 + r(); };
      const at = new Map(opts.map(o => [o, score(o)])), [h, aw] = opts.reduce((x, y) => (at.get(y) < at.get(x) ? y : x)), b = h === a ? aw : h;
      games.push(blankGame(season, { week, day: 'Thu', order: DAY_ORDER.Thu, home: h, away: aw }));
      homeCount[h]++; played[a]++; played[b]++; count(a, b, 1);
      thu.add(a); thu.add(b); metThu.add(key(a, b)); (thuWeek[week] ||= new Set()).add(a).add(b);
    }
  }

  // ---- midweek ----
  const midWeeks = [];
  for (let w = midStart; w <= REG - (midSkipLast ? 1 : 0); w++) midWeeks.push(w);
  const freq = season.settings?.midweekFreq ?? 'half';
  const { kinds, avg: perSet, total: midTotal } = midweekPlan(season.settings, midWeeks.length);
  if (!kinds.length) return games;
  const fewest = Math.min(...kinds.map(k => MIDWEEK[k][1].length));
  // Midweek games each team should play: more for teams that played fewer on
  // weekends, and fewer for more.
  const avgWeekend = names.reduce((a, n) => a + played[n], 0) / (names.length || 1);
  const need = Object.fromEntries(names.map(n => [n, Math.max(0, Math.round(midTotal + avgWeekend - played[n]))]));
  let midNo = 1;
  // Where each team is around a midweek: its home, where it played last
  // weekend, and where it plays this weekend. A midweek game is at one of
  // the two schools, so the trip is from wherever the visitor is nearest.
  const weekendAt = {}, weekendVs = new Set(), lastMid = {}; // lastMid: a pair's last midweek and its host
  for (const g of games) {
    if (g.day === 'Tue' || g.day === 'Wed') continue;
    const at = g.showcase ? venueAt[g.tourney] : home[g.site || g.home];
    for (const t of [g.home, g.away]) ((weekendAt[t] ||= {})[g.week] ||= at);
    weekendVs.add(`${g.week}|${key(g.home, g.away)}`);
  }
  const near = week => {
    // How far out of its way a visitor goes: the trip from home, or a stop
    // on the road between last weekend's site and this weekend's.
    const trip = (t, to) => {
      const from = weekendAt[t]?.[week - 1] || home[t], next = weekendAt[t]?.[week] || home[t], d = miles(home[t], to);
      if (d === null) return Infinity;
      return Math.min(d, Math.max(0, miles(from, to) + miles(to, next) - miles(from, next)) / 2 + Math.max(miles(from, to), miles(to, next)) / 4);
    };
    // Long flights on either side of a midweek game at `to`, two days apart.
    const flights = (t, to) => [weekendAt[t]?.[week - 1], weekendAt[t]?.[week]].filter(p => p && miles(p, to) > FLIGHT).length * 500;
    // A long way out and then straight home for the weekend counts extra.
    const turn = (t, to) => (weekendAt[t]?.[week] && weekendAt[t][week] !== home[t] ? 0 : Math.max(0, miles(home[t], to) - HOME_AFTER) * TURN);
    const visit = (v, h) => { const d = trip(v, home[h]); return Number.isFinite(d) ? d + turn(v, home[h]) + flights(v, home[h]) + flights(h, home[h]) : d; };
    const cost = (a, b) => {
      if (lastMid[key(a, b)]?.n >= 2 || room(a, b) < fewest) return Infinity; // twice a season is plenty
      const d = Math.min(visit(a, b), visit(b, a));
      // Not the team it just played or is about to play on the weekend.
      const again = weekendVs.has(`${week - 1}|${key(a, b)}`) || weekendVs.has(`${week}|${key(a, b)}`) || week - lastMid[key(a, b)]?.week < 4 ? 1500 : 0;
      return (Number.isFinite(d) ? d : 600) + again;
    };
    // Host: the school the visitor can reach more easily, unless that would
    // tip home games too far one way; otherwise the usual home balance.
    cost.host = (a, b) => {
      const last = lastMid[key(a, b)]; // a rematch is at the other school
      if (last) return last.host === a ? [b, a] : [a, b];
      const atA = visit(b, a), atB = visit(a, b);
      if (Number.isFinite(atA) && Number.isFinite(atB) && Math.abs(atA - atB) > 150 && Math.abs(homeCount[a] - homeCount[b]) <= 4) return atA < atB ? [a, b] : [b, a];
      return orient(a, b);
    };
    // Close enough for one game: a drive from home or from a weekend site, and
    // not far from home if he's back there for the weekend.
    cost.drive = (t, to) => {
      const next = weekendAt[t]?.[week] || home[t], near1 = Math.min(...[weekendAt[t]?.[week - 1], next, home[t]].filter(Boolean).map(p => miles(p, to) ?? 0));
      return near1 <= ONE_GAME && (next !== home[t] || (miles(home[t], to) ?? 0) <= HOME_AFTER);
    };
    return cost;
  };
  midWeeks.forEach((week, i) => {
    const weeksLeft = midWeeks.length - i;
    const pool = freq === 'every' ? names.filter(n => !thuWeek[week]?.has(n)) : names.filter(n => !thuWeek[week]?.has(n) && need[n] > 0 && (need[n] / perSet >= weeksLeft || r() < need[n] / perSet / weeksLeft));
    const cost = near(week), on = {}, site = {}; // on: the day of a team's only game so far this midweek; site: where it was
    const place = (a, b, kind, [h, aw] = cost.host(a, b)) => {
      const days = MIDWEEK[kind][1], n = days.length, dh = n === 2 && days[0] === days[1], sid = n > 1 ? `${season.year}-m${midNo++}` : null;
      days.forEach((day, k) => games.push(blankGame(season, { week, home: h, away: aw, series: sid, midweek: dh ? 'doubleheader' : n > 1 ? 'split' : 'single', day, order: DAY_ORDER[day] + (dh && k ? 0.5 : 0), ...(dh ? { label: `Doubleheader · Game ${k + 1}` } : {}) })));
      homeCount[h] += n; count(a, b, n); metMid.add(key(a, b)); lastMid[key(a, b)] = { week, host: h, n: (lastMid[key(a, b)]?.n || 0) + 1 };
      for (const t of [a, b]) { played[t] += n; need[t] -= n; on[t] = n === 1 ? days[0] : null; site[t] = home[h]; }
    };
    // Teams running out of weeks for their games go farther, if they must.
    const late = n => need[n] / perSet / weeksLeft, far = (a, b) => MID_MILES + 2400 * Math.min(1.5, Math.max(0, Math.max(late(a), late(b)) - 0.6));
    const opts = { jitter: 120, max: far, repeat: 400 }, { pairs } = nearPairs(pool, teams, metMid, r, null, null, cost, opts);
    // And anyone still looking calls a neighbor that had the week free.
    const set = new Set(pairs.flat()), rest = pool.filter(n => !set.has(n)).sort((a, b) => late(b) - late(a));
    for (const a of rest) {
      if (set.has(a)) continue;
      const free = names.filter(b => b !== a && !set.has(b) && !thuWeek[week]?.has(b) && need[b] > 0 && !rival(teams, a, b) && cost(a, b) <= far(a, b));
      const c = b => cost(a, b) + (metMid.has(key(a, b)) ? 600 : 0) - late(b) * 300;
      if (free.length) { const b = free.reduce((x, y) => (c(y) < c(x) ? y : x)); pairs.push([a, b]); set.add(a).add(b); }
    }
    for (const [a, b] of pairs) {
      // Teams that are close to their total get a single game if there is one.
      // Playing every week, single games also keep the totals together.
      const left = (need[a] + need[b]) / 2, one = kinds.filter(k => MIDWEEK[k][1].length === 1), two = kinds.filter(k => MIDWEEK[k][1].length === 2 && room(a, b) >= 2);
      let from = two.length ? kinds : one;
      if (one.length && two.length) { if (left < 1.5 || Math.min(need[a], need[b]) < 1) from = one; else if (freq === 'every') from = r() < left / weeksLeft - 1 ? two : one; }
      // Nobody goes a long way for one game.
      const [h, v] = cost.host(a, b);
      if (!cost.drive(v, home[h]) && !two.length && one.length < kinds.length) continue; // one game left between them
      if (two.length && !cost.drive(v, home[h])) {
        if (freq === 'every' && from === one) continue; // no room for two, so a midweek off
        from = two;
      }
      // Back from a long flight, play on Wednesday; before one, on Tuesday.
      const flew = w => [a, b].some(t => miles(weekendAt[t]?.[w], home[h]) > FLIGHT), back = flew(week - 1), off = flew(week);
      const day = back === off ? null : back ? 'Wed' : 'Tue', better = day ? from.filter(k => MIDWEEK[k][1].every(d => d === day)) : from;
      if (better.length) from = better;
      place(a, b, from[Math.floor(r() * from.length)], [h, v]);
    }
    // Some teams with one game play somebody else on the other day, and so does
    // anyone who would run out of weeks.
    const only = { ...on };
    if (freq !== 'every') for (const [had, other] of [['Tue', 'one-wed'], ['Wed', 'one-tue']]) if (kinds.includes(other)) {
      const again = names.filter(n => only[n] === had && need[n] > 0 && (r() < 0.35 || need[n] > (weeksLeft - 1) * perSet));
      // Both have to get there from wherever they are the other day, and a visitor who
      // was at home has to be able to drive it.
      const hosts = {}, next = (a, b) => { const [h, v] = (hosts[key(a, b)] ||= cost.host(a, b)), H = home[h]; return [a, b].every(t => miles(site[t], H) <= NEXT_DAY) && cost.drive(v, H) ? cost(a, b) : Infinity; };
      for (const [a, b] of nearPairs(again, teams, metMid, r, null, null, next, { jitter: 120, max: MID_MILES, repeat: 400 }).pairs) place(a, b, other, hosts[key(a, b)]);
    }
  });
  return games;
}
