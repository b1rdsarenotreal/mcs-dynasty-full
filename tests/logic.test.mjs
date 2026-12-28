import { confWeeksFor } from '../js/schedule.js';
// Logic tests: run with `node tests/logic.test.mjs`
import assert from 'node:assert/strict';
import { estimateHE, backfillHitsErrors, applyResult, afterChange, newSeason } from '../js/league.js';
import { migrateLeague } from '../js/league.js';
import { gameVenue, citySiteNames, runnerUp, postseasonFinish, postseasonDetail } from '../js/postseason.js';
import { deleteConference, newLeague, currentSeason, simGames, startNextSeason, addTeam, addConference, renameTeam, beginOffseason, draftRemoveTeam, draftWarnings, coachName, weekName, hireCoach, newCoach, availableCoaches } from '../js/league.js';
import { bracketology, selectionBoard, placeTeam, fillField, mcwsPlaces, mcwsHistory, setConfHost, shownSeed, setConfFormat, postWeeks, wsTeams, ncaaProblems, fieldSize } from '../js/postseason.js';
import { records, rpi, confStandings, isFinal, regSeasonChamps, regSeasonChamp, quadrants } from '../js/standings.js';

const t0 = Date.now();
const league = newLeague();
const s = currentSeason(league);
assert.equal(Object.keys(s.teams).length, 45);

// Home fields: every starting team has one; a save from before they existed
// gets them on load; a game is at the home team's field.
assert.ok(Object.values(s.teams).every(t => t.stadium && t.city), 'every team has a home field');
assert.deepEqual([s.teams.Oklahoma.stadium, s.teams.Oklahoma.city], ['Marita Hynes Field', 'Norman, Okla.']);
{
  const old = JSON.parse(JSON.stringify(league));
  for (const t of Object.values(old.seasons[old.currentYear].teams)) { delete t.stadium; delete t.city; }
  old.seasons[old.currentYear].teams.Texas.stadium = 'My Field';
  migrateLeague(old);
  const ot = old.seasons[old.currentYear].teams;
  assert.equal(ot.UCLA.stadium, 'Easton Stadium');
  assert.equal(ot.Texas.stadium, 'My Field', 'an edited field is kept');
  const g = s.games.find(x => x.type === 'regular' && !x.neutral);
  assert.equal(gameVenue(s, g).stadium, s.teams[g.home].stadium);
}

// Schedule shape: 12 weeks, early tournaments, weekend series, two-game midweek sets
assert.equal(s.regWeeks, 12);
const reg = s.games.filter(g => g.type === 'regular');
assert.equal(Math.max(...reg.map(g => g.week)), 12);
assert.ok(reg.every(g => ['Fri', 'Sat', 'Sun', 'Tue', 'Wed', 'Thu'].includes(g.day)), 'games only on weekends, midweek and Thursdays');
// Conference rivals only meet in conference play; Thursday games are single
// games for teams without a weekend series, against another conference.
assert.ok(reg.every(g => g.confGame || s.teams[g.home].conference !== s.teams[g.away].conference), 'no non-conference games between conference rivals');
const thuGames = reg.filter(g => g.day === 'Thu');
assert.ok(thuGames.every(g => !g.series && !g.confGame), 'Thursday games are single non-conference games');
// Once a conference starts conference play, its teams play a conference series
// every weekend (or a Thursday game / weekend series in a bye week).
const confStart = {};
for (const g of reg.filter(g => g.confGame)) for (const t of [g.home, g.away]) confStart[t] = Math.min(confStart[t] ?? 99, g.week);
for (const [t, w0] of Object.entries(confStart)) {
  const byes = [];
  for (let w = w0; w <= 12; w++) if (!reg.some(g => g.week === w && g.day === 'Fri' && g.confGame && (g.home === t || g.away === t))) byes.push(w);
  assert.ok(byes.length <= 1, `${t} plays conference series every weekend once its conference play starts (${byes})`);
}
const lastConf = Object.values(s.teams).map(t => t.conference);
assert.ok(new Set(reg.filter(g => g.confGame && g.week === 12).flatMap(g => [s.teams[g.home].conference])).size === new Set(lastConf).size, 'every conference plays on the final weekend');
const mids = {};
for (const g of reg.filter(g => g.day === 'Tue' || g.day === 'Wed')) (mids[g.series || `one${g.id}`] ||= []).push(g);
const midSets = Object.values(mids);
assert.ok(midSets.every(set => set.length <= 2 && set.every(g => g.home === set[0].home && g.away === set[0].away && g.midweek)), 'a midweek matchup is one or two games against one opponent');
{
  // Every kind turns up, only the kinds asked for do, and nobody is double-booked.
  const { MIDWEEK, generateSchedule } = await import('../js/schedule.js'), all = Object.keys(MIDWEEK);
  const kindsIn = games => { const by = {}; for (const g of games) if (g.midweek) (by[g.series || `one${g.id}`] ||= []).push(g); const n = {}; for (const l of Object.values(by)) { const d = l.map(g => g.day).sort().join(' '), k = all.find(k => MIDWEEK[k][1].join(' ') === d); assert.ok(k, d); n[k] = (n[k] || 0) + 1; } return n; };
  const first = kindsIn(reg); console.log('midweek matchups:', JSON.stringify(first)); assert.ok(all.every(k => first[k] >= 8), 'every kind of midweek');
  const make = (set, seed) => generateSchedule({ year: 2016, teams: s.teams, settings: { ...s.settings, ...set }, games: [], nextId: 1 }, seed);
  for (const [set, want] of [[{}, all], [{ midweekKinds: all.slice(0, 4) }, all.slice(0, 4)], [{ midweekKinds: ['one-wed'] }, ['one-wed']], [{ midweekKinds: ['dh-wed', 'one-tue'], midweekFreq: 'every' }, ['dh-wed', 'one-tue']], [{ midweekKinds: [] }, []], [{ midweek: 'doubleheader' }, ['dh-tue']], [{ midweek: 'single' }, ['one-tue']]]) for (let i = 1; i <= 6; i++) {
    const g = make(set, i * 17); assert.deepEqual(Object.keys(kindsIn(g)).sort(), [...want].sort());
    const tot = Object.keys(s.teams).map(t => { const m = {}; for (const x of g) if (x.midweek && (x.home === t || x.away === t)) (m[x.week] ||= []).push(x.order); for (const o of Object.values(m)) assert.ok(o.length <= 2 && new Set(o).size === o.length, `${t} midweek ${o}`); return g.filter(x => x.home === t || x.away === t).length; });
    if (want.some(k => MIDWEEK[k][1].length === 2)) assert.ok(Math.min(...tot) >= 40 && Math.max(...tot) <= 54, /* 40 or 41 about once in 100 schedules with midweek games every week */ `${Math.min(...tot)}-${Math.max(...tot)} games`);
  }
}
const per = {};
for (const g of reg) { per[g.home] = (per[g.home] || 0) + 1; per[g.away] = (per[g.away] || 0) + 1; assert.notEqual(g.home, g.away); }
const counts = Object.values(per);
const hist={}; counts.forEach(c=>hist[c]=(hist[c]||0)+1); console.log('games-per-team histogram', JSON.stringify(hist));
console.log('games per team', Math.min(...counts), '-', Math.max(...counts), 'total', reg.length);
assert.ok(Math.min(...counts) >= 41 && Math.max(...counts) <= 52, 'about 46-50 games per team');
{ // Travel: a lone Thursday game is a short trip, before or after which nobody crosses the country.
  const { generateSchedule } = await import('../js/schedule.js'), { cityPoint, miles } = await import('../js/geo.js');
  assert.deepEqual(cityPoint('Carson, Cali.'), cityPoint('Carson, Calif.'));
  const at = Object.fromEntries(Object.entries(s.teams).map(([n, t]) => [n, cityPoint(t.city)])), D = { Tue: 0, Wed: 1, Thu: 2, Fri: 3, Sat: 4, Sun: 5 }, mid = [], again = [];
  let wild = 0, lone = 0, two = 0; const N = 20;
  for (let i = 1; i <= N; i++) {
    const g = generateSchedule({ year: 2016, teams: s.teams, settings: s.settings, games: [], nextId: 1 }, i * 13), last = {};
    for (const t of Object.keys(s.teams)) {
      const l = g.filter(x => x.week > 3 && (x.home === t || x.away === t)).sort((a, b) => a.week - b.week || a.order - b.order);
      l.forEach((x, k) => {
        const p = l[k - 1], gap = p ? (x.week - p.week) * 7 + D[x.day] - D[p.day] : 9, d = p ? miles(at[p.home], at[x.home]) : 0;
        if (gap === 1 && (p.day === 'Thu' || x.day === 'Thu')) assert.ok(d <= 300, `${t}: ${p.home} ${p.day}, ${x.home} ${x.day}`);
        if (gap <= 2 && x.home === t && p.home !== t && d > 1000) wild++;
        if (x.day === 'Thu') { lone++; assert.ok(!l.some(y => y.week === x.week && y.midweek), `${t}: no midweek game before a Thursday game`); }
        // Two opponents in one midweek are a short drive apart, and nobody goes far for one game and then home.
        const opp = y => (y.home === t ? y.away : y.home), nx = l[k + 1];
        if (x.midweek && p?.midweek && p.week === x.week && opp(p) !== opp(x)) { two++; assert.ok(d <= 250, `${t}: ${p.home} ${p.day}, ${x.home} ${x.day}, ${Math.round(d)} miles`); }
        if (x.midweek === 'single' && x.away === t && nx && nx.week === x.week && nx.home === t) assert.ok(miles(at[t], at[x.home]) <= 500, `${t}: one game at ${x.home}, then home`);
        if (x.midweek && x.away === t && !p?.midweek) mid.push(miles(at[t], at[x.home]));
      });
    }
  }
  mid.sort((a, b) => a - b); console.log(`travel, a season: ${(lone / 2 / N).toFixed(1)} lone Thursday games, ${(wild / N).toFixed(1)} flights home of 1,000+ miles within two days; midweek trips: median ${Math.round(mid[mid.length >> 1])} miles`);
  assert.ok(wild / N < 5 && mid[mid.length >> 1] < 700, 'realistic travel'); assert.ok(two > 0, 'some teams still play two opponents');
}
{ // Neutral-site invitations and matchups don't go by ratings.
  const { generateSchedule } = await import('../js/schedule.js'), o = t => s.teams[t].off + s.teams[t].pit + s.teams[t].def, names = Object.keys(s.teams).sort((a, b) => o(b) - o(a)), n = {};
  for (let i = 1; i <= 40; i++) for (const t of new Set(generateSchedule({ year: 2016, teams: s.teams, settings: s.settings, games: [], nextId: 1 }, i * 11).filter(g => g.showcase).flatMap(g => [`${g.tourney}|${g.home}`, `${g.tourney}|${g.away}`]))) n[t.split('|')[1]] = (n[t.split('|')[1]] || 0) + 1;
  const third = Math.floor(names.length / 3), per = l => l.reduce((a, t) => a + (n[t] || 0), 0) / l.length / 40, top = per(names.slice(0, third)), low = per(names.slice(-third));
  console.log(`neutral-site invitations a year: best third ${top.toFixed(2)}, weakest third ${low.toFixed(2)}`); assert.ok(Math.abs(top - low) < 0.2, 'invitations are not by ratings');
}
{ // One schedule in twelve or so is 5+ games apart, so go by the average of many.
  const { generateSchedule } = await import('../js/schedule.js'), gaps = [];
  for (let i = 1; i <= 30; i++) { const n = {}; for (const g of generateSchedule({ year: 2016 + i % 9, teams: s.teams, settings: s.settings, games: [], nextId: 1 }, i * 7)) for (const t of [g.home, g.away]) n[t] = (n[t] || 0) + 1; gaps.push(Math.max(...Object.values(n)) - Math.min(...Object.values(n))); }
  const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length; console.log('busiest to least busy team, 30 schedules:', avg.toFixed(1));
  assert.ok(avg <= 4.2 && Math.max(...gaps) <= 8, 'season totals stay close together');
}
// Early-season tournaments at a school: weeks 1-3, 3 to 5 teams with no two from the same
// conference, 4 to 6 games each, one field; every team plays one or two; a team in a
// tournament plays nothing else that week.
const tg = reg.filter(g => g.tourney);
const tids = [...new Set(tg.filter(g => !g.showcase).map(g => g.tourney))];
assert.ok(tids.length >= 6, 'tournaments are scheduled');
for (const id of tids) {
  const gs = tg.filter(g => g.tourney === id), ts = [...new Set(gs.flatMap(g => [g.home, g.away]))];
  assert.ok(ts.length >= 3 && ts.length <= 5, `${id}: 3 to 5 teams`);
  assert.equal(new Set(ts.map(t => s.teams[t].conference)).size, ts.length, `${id}: no conference rivals`);
  for (const t of ts) { const n = gs.filter(g => g.home === t || g.away === t).length; assert.ok(n >= 4 && n <= 6, `${id}: ${t} plays ${n}`); }
  assert.ok(gs.every(g => g.week <= 3 && ['Thu', 'Fri', 'Sat', 'Sun'].includes(g.day) && g.label === gs[0].label), `${id}: Thursday-Sunday in weeks 1-3`);
  for (const t of ts) assert.equal(reg.filter(g => g.week === gs[0].week && !g.tourney && (g.home === t || g.away === t)).length, 0, `${t} plays only the tournament that week`);
}
// Big neutral-site tournaments: the size and number of games asked for, one
// ballpark, nobody at home, no conference opponents and no rematches.
{
  const { DEFAULT_SHOWCASES, generateSchedule } = await import('../js/schedule.js'), { gameVenue } = await import('../js/postseason.js');
  const check = (games, list) => { for (const sc of list) {
    const gs = games.filter(g => g.showcase && g.label === sc.name), n = {}, met = new Set();
    for (const g of gs) { assert.ok(g.neutral && !g.confGame && g.week === sc.week && ['Thu', 'Fri', 'Sat', 'Sun'].includes(g.day)); assert.notEqual(s.teams[g.home].conference, s.teams[g.away].conference); for (const t of [g.home, g.away]) n[t] = (n[t] || 0) + 1; met.add([g.home, g.away].sort().join('|')); assert.deepEqual(gameVenue(s, g), { host: null, stadium: sc.stadium, city: sc.city }); }
    assert.equal(Object.keys(n).length, sc.teams, sc.name); assert.ok(Object.values(n).every(x => x === sc.games)); assert.equal(met.size, gs.length, 'no rematches');
    for (const t in n) { assert.equal(games.filter(g => g.type === 'regular' && g.week === sc.week && !g.showcase && (g.home === t || g.away === t)).length, 0, `${t} plays nothing else`); for (const d of ['Thu', 'Fri', 'Sat', 'Sun']) { const o = gs.filter(g => g.day === d && (g.home === t || g.away === t)).map(g => Math.floor((g.order % 1) * 2 + 1e-6)); assert.ok(o.length <= 2 && new Set(o).size === o.length, 'never two games at once'); } }
  } };
  check(reg, DEFAULT_SHOWCASES);
  const make = (showcases, seed) => generateSchedule({ year: 2016, teams: s.teams, settings: { ...s.settings, showcases }, games: [], nextId: 1 }, seed);
  const mine = [{ name: 'Big One', stadium: 'A', city: 'Las Vegas, Nev.', week: 1, teams: 24, games: 6 }, { name: 'Late One', stadium: 'B', city: 'Tampa, Fla.', week: 3, teams: 8, games: 4 }];
  for (let i = 1; i <= 12; i++) {
    check(make(mine, i), mine); assert.ok(!make([], i).some(g => g.showcase));
    const g = make(undefined, i * 31); for (const t of Object.keys(s.teams)) { const k = new Set(g.filter(x => x.tourney && (x.home === t || x.away === t)).map(x => x.tourney)).size; assert.ok(k >= 1 && k <= 2, `${t}: ${k} tournaments`); }
  }
}
// The owner's rules, over many schedules: two games a day at the most, five meetings, and at a
// school's tournament two meetings, four games a day on the field and no late night before an early morning.
{
  const { generateSchedule } = await import('../js/schedule.js'), { firstPitch } = await import('../js/times.js'), sizes = new Set(), uneven = [];
  for (let i = 1; i <= 25; i++) {
    const season = { year: 2016 + i % 9, teams: s.teams, settings: s.settings, games: [], nextId: 1, post: {} }, games = season.games = generateSchedule(season, i * 977), meet = {}, day = {}, ev = {};
    for (const g of games) { const k = [g.home, g.away].sort().join('|'); meet[k] = (meet[k] || 0) + 1; for (const t of [g.home, g.away]) (day[`${t}|${g.week}|${g.day}`] ||= []).push(g); if (g.tourney && !g.showcase) (ev[g.tourney] ||= []).push(g); }
    assert.ok(Math.max(...Object.values(meet)) <= 5, 'five meetings at the most');
    // While there are early tournaments every team has a full weekend: a tournament or a series, never one Thursday game.
    for (let w = 1; w <= (s.settings.tourneyWeeks ?? 3); w++) for (const t of Object.keys(s.teams)) assert.ok(games.filter(g => g.week === w && !g.midweek && (g.home === t || g.away === t)).length >= 3, `${t} has no weekend in week ${w}`);
    for (const [k, l] of Object.entries(day)) { assert.ok(l.length <= 2, `${k}: ${l.length} games`); if (l.length === 2) assert.ok(Math.abs(firstPitch(season, l[0]) - firstPitch(season, l[1])) >= 2 * 3600000, `${k}: time between games`); }
    for (const l of Object.values(ev)) {
      const n = {}, m = {}, d = {}; for (const g of l) { for (const t of [g.home, g.away]) n[t] = (n[t] || 0) + 1; const k = [g.home, g.away].sort().join('|'); m[k] = (m[k] || 0) + 1; (d[g.day] ||= []).push(g); }
      sizes.add(Object.keys(n).length); if (new Set(Object.values(n)).size > 1) uneven.push(l);
      assert.ok(Object.values(n).every(x => x >= 4 && x <= 6) && Math.max(...Object.values(m)) <= 2 && Object.values(d).every(x => x.length <= 4));
      for (const x of Object.values(d)) assert.equal(new Set(x.map(g => firstPitch(season, g))).size, x.length, 'one field, one game at a time');
    }
  }
  { const { setFirstPitch, inputTime, zoneOf } = await import('../js/times.js'), x = { year: 2016, teams: s.teams, settings: s.settings, nextId: 1, post: {} }; x.games = generateSchedule(x, 5);
    for (const g of x.games.slice(0, 60)) for (const t of ['23:45', '13:00', '09:05']) { setFirstPitch(x, g, t); assert.equal(inputTime(x, g), t); assert.ok(g.start >= 300 && g.start < 1740); }
    assert.deepEqual(['Akron, Ohio', 'Nashville, Tenn.', 'Knoxville, Tenn.', 'Tempe, Ariz.', 'Missoula, Mont.', 'Honolulu, Hawaii'].map(zoneOf), ['ET', 'CT', 'ET', 'PT', 'MT', 'HI']); }
  assert.deepEqual([...sizes].sort(), [3, 4, 5]); assert.ok(uneven.length > 20, 'teams at the same tournament can play different numbers of games');
}
for (const t of Object.keys(s.teams)) { const k = new Set(tg.filter(g => g.home === t || g.away === t).map(g => g.tourney)).size; assert.ok(k >= 1 && k <= 2, `${t} plays ${k} tournaments`); }
console.log(`tournaments: ${tids.length}, e.g. ${tg[0].label}`);
// Midweek about every other week, not every week
const midPer = Object.keys(s.teams).map(t => new Set(reg.filter(g => g.midweek && (g.home === t || g.away === t)).map(g => g.week)).size);
assert.ok(Math.max(...midPer) <= 8 && midPer.reduce((a, b) => a + b, 0) / midPer.length >= 3.5, 'midweek sets in about half the weeks');
assert.ok(!reg.some(g => (g.day === 'Tue' || g.day === 'Wed') && (g.week < 4 || g.week === 12)), 'midweek games run weeks 4-11');
for (const conf of ['Horizon', 'Big Ten', 'MAC']) {
  const teams = Object.values(s.teams).filter(t => t.conference === conf).map(t => t.school);
  for (const t of teams) {
    const opps = new Set(reg.filter(g => g.confGame && (g.home === t || g.away === t)).map(g => (g.home === t ? g.away : g.home)));
    assert.equal(opps.size, teams.length - 1, `${t} plays everyone in the ${conf}`);
  }
}
// No team plays twice on the same day
const slot = new Set();
for (const g of reg) for (const t of [g.home, g.away]) { const k = `${t}|${g.week}|${g.day}|${g.order}`; assert.ok(!slot.has(k), k); slot.add(k); }
for (const g of reg) for (const t of [g.home, g.away]) assert.ok(!reg.some(x => x !== g && x.week === g.week && x.day === g.day && !x.series !== !g.series && (x.home === t || x.away === t) && x.series !== g.series), 'one opponent per day');

// Conference play is never longer than 9 weeks; size sets the start.
assert.equal(confWeeksFor(12, 11), 9); assert.equal(confWeeksFor(12, 9), 9); assert.equal(confWeeksFor(12, 5), 8); assert.equal(confWeeksFor(14, 13), 9);
// Bracketology: a full projected field with one bid per conference, even before league play.
{
  const B = bracketology(s);
  assert.equal(B.field.length, 16); assert.equal(B.regionals.length, 4);
  assert.ok(Object.values(B.autos).every(Boolean), 'every conference has a projected bid');
  assert.ok(Object.values(B.autos).every(t => B.field.some(f => f.team === t)), 'projected bids are in the field');
  assert.equal(s.post?.field, undefined, 'bracketology saves nothing');
}
// Hand-entered scores: hits and errors estimated from the line and ratings
{
  const g = reg.find(x => !isFinal(x));
  const e = estimateHE(s, g, [0, 2, 0, 0, 1, 0, null], [1, 0, 0, 0, 0, 1, 0]);
  assert.ok(e.home.H >= 2 && e.away.H >= 1 && e.home.H < 15, 'estimated hits fit the runs');
  applyResult(g, { homeLine: [0, 0, 0, 0, 0, 0, 0, 1], awayLine: [0, 0, 0, 0, 0, 0, 0, 0], home: { R: 1, H: 0, E: 0 }, away: { R: 0, H: 0, E: 0 } }, 'manual');
  assert.equal(backfillHitsErrors(s), 1, 'backfill finds the game with no hits or errors');
  assert.ok(g.homeH + g.homeE + g.awayE >= 0 && g.heEstimated);
  g.final = false; g.homeR = g.awayR = null; g.homeLine = []; g.awayLine = []; g.source = null; delete g.heEstimated;
}
// Conference tiebreakers: pct, head-to-head (restarting for teams still
// tied), common opponents from the top down, RPI, coin flip.
{
  const teams = {};
  for (const t of 'ABCDE') teams[t] = { school: t, conference: 'X' };
  for (const t of 'FG') teams[t] = { school: t, conference: 'Y' };
  const games = [['A', 'B'], ['B', 'C'], ['C', 'A'], ['A', 'D'], ['D', 'B'], ['D', 'C'], ['E', 'A'], ['B', 'E'], ['C', 'E']]
    .map(([w, l], i) => ({ id: i, type: 'regular', confGame: true, final: true, week: 1, order: i, home: w, away: l, homeR: 2, awayR: 1 }));
  const mini = { year: 2030, teams, games };
  const st = confStandings(mini, 'X', records(mini), rpi(mini));
  assert.deepEqual(st.map(x => x.team), ['D', 'A', 'B', 'C', 'E'], 'three-way tie: common opponent D breaks it, then B beats C head-to-head');
  assert.equal(st[1].tb.step, 'common'); assert.equal(st[2].tb.step, 'h2h'); assert.equal(st[3].tb.step, 'h2h'); assert.equal(st[0].tb, null);
  const y = confStandings(mini, 'Y', records(mini), rpi(mini));
  assert.ok(y.every(x => x.tb.step === 'coin'), 'nothing else separates them: coin flip');
  assert.deepEqual(confStandings(mini, 'Y', records(mini), rpi(mini)).map(x => x.team), y.map(x => x.team), 'the coin flip is the same every time');
  // A tie at the top: both teams share the regular-season title; the
  // tiebreaker winner is the top seed.
  teams.H = { school: 'H', conference: 'Z' }; teams.I = { school: 'I', conference: 'Z' }; teams.J = { school: 'J', conference: 'Z' };
  games.push(...[['H', 'I'], ['I', 'H'], ['H', 'J'], ['I', 'J']].map(([w, l], i) => ({ id: 100 + i, type: 'regular', confGame: true, final: true, week: 2, order: i, home: w, away: l, homeR: 3, awayR: 1 })));
  const zc = regSeasonChamps(mini, 'Z');
  assert.deepEqual([...zc].sort(), ['H', 'I'], 'tied teams share the regular-season title');
  assert.equal(regSeasonChamp(mini, 'Z', records(mini, g => g.type === 'regular'), rpi(mini, g => g.type === 'regular')), confStandings(mini, 'Z', records(mini), rpi(mini))[0].team, 'the tiebreaker winner is the top seed');
  mini.overrides = { regChamps: { Z: 'I' } };
  assert.deepEqual(regSeasonChamps(mini, 'Z'), ['I'], 'a commissioner override names one champion');
}
// Only regional hosts show a national seed.
{
  const fake = { settings: { ncaa: { regionals: 4, perRegional: 4, wsSize: 4 } }, post: { field: Array.from({ length: 16 }, (_, i) => ({ team: 'T' + i, seed: i + 1 })) } };
  assert.equal(shownSeed(fake, 'T3'), 4); assert.equal(shownSeed(fake, 'T4'), null);
}
assert.ok(s.polls[0].ranks.length === 15, 'preseason poll is a Top 15');
assert.equal(Object.keys(s.polls[0].ballots).length, 23, '23 voters each turn in a ballot');
assert.ok(Object.values(s.polls[0].ballots).every(b => b.length === 15 && new Set(b).size === 15));

// Double elimination for the Big Ten (8 teams) and Horizon (top 6), single elsewhere
s.settings.confFormat = { 'Big Ten': 'double', 'Horizon': 'double' };
s.settings.confTourney = { 'Big Ten': 8 };
const pre = Object.fromEntries(Object.entries(s.teams).map(([k, t]) => [k, { ...t.base }]));

// Full season, stopping after the conference tournaments to check them
simGames(s, g => g.type === 'regular' || g.type === 'conf');
for (const [conf, ev] of Object.entries(s.post.confT)) {
  const gs = s.games.filter(g => g.event === ev.id);
  const titles = gs.filter(g => /Championship$|· Final$/.test(g.label));
  assert.equal(titles.length, 1, `${conf}: exactly one championship game`);
  assert.ok(!gs.some(g => /if necessary/i.test(g.label)), `${conf}: no if-necessary game`);
  const losses = {};
  for (const g of gs) { const l = g.homeR > g.awayR ? g.away : g.home; losses[l] = (losses[l] || 0) + 1; }
  if (ev.kind === 'double') {
    // Everyone but the champion and the title-game loser is out after two losses; nobody loses three times.
    assert.ok(Object.values(losses).every(n => n <= 2), `${conf}: no team loses three times`);
    const nonChampLosses = Object.entries(losses).filter(([t]) => t !== ev.champion);
    assert.ok(nonChampLosses.length >= ev.size - 1, `${conf}: every other team lost`);
  }
  // Tournament host: a school in the conference; the host is at home, every other game is at its site (neutral).
  assert.equal(s.teams[ev.host]?.conference, conf, `${conf}: host is in the conference`);
  for (const g of gs) assert.ok((g.home === ev.host || g.away === ev.host) ? (!g.neutral && g.home === ev.host) : g.neutral, `${conf}: game site follows the host`);
  console.log(`${conf} (${ev.kind}, ${ev.size} teams): ${gs.length} games, champion ${ev.champion}, at ${ev.host}`);
}
assert.equal(s.post.confT['Big Ten'].kind, 'double');
assert.equal(s.post.confT['Big Ten'].size, 8);
assert.equal(s.post.confT['Big 12'].kind, 'single');
assert.throws(() => setConfFormat(s, 'Big 12', 'double'), /already started/);
// Selection: automatic qualifiers fixed, at-large picks, confirm, then seeds.
{
  assert.equal(s.phase, 'selection');
  const B = selectionBoard(s);
  assert.equal(B.autos.length + B.spots, 16); assert.equal(B.board.length, Math.min(B.spots + 10, B.order.length - B.autos.length - B.ineligible.length));
  for (const t of B.board) { const rr = records(s)[t]; assert.ok(rr.w >= rr.l || B.fill.includes(t), `${t} below .500 on the at-large board`); }
  assert.equal(s.post.fieldConfirmed, false);
  // One list: moving a team in or out always leaves a full field.
  const list = () => s.post.field.map(f => f.team), full = () => { assert.equal(new Set(list()).size, 16); assert.deepEqual(s.post.field.map(f => f.seed), Array.from({ length: 16 }, (_, i) => i + 1)); for (const a of B.autos) assert.ok(list().includes(a), `${a} keeps his automatic bid`); };
  const lastAL = () => [...s.post.field].reverse().find(f => f.bid === 'at-large').team;
  const inn = B.board.find(t => !B.chosen.includes(t)), start = JSON.stringify(s.post.field);
  assert.throws(() => placeTeam(s, B.autos[0], null), /automatic qualifier/);
  if (B.ineligible.length) assert.throws(() => placeTeam(s, B.ineligible[0], 3), /losing record/);
  for (const at of [0, 5, 15]) {
    const gone = lastAL(), d = placeTeam(s, inn, at);
    assert.deepEqual(d, { in: inn, out: gone }); assert.equal(list()[at], inn, `lands on seed ${at + 1}`); assert.ok(!list().includes(gone)); full();
    const back = placeTeam(s, inn, null); assert.equal(back.out, inn); assert.equal(back.in, B.pool.find(t => t !== inn && !JSON.parse(start).some(f => f.team === t && t !== gone))); full();
    s.post.field = JSON.parse(start);
  }
  { const gone = lastAL(), i = list().indexOf(gone); placeTeam(s, inn, 'swap'); assert.equal(list()[i], inn); full(); s.post.field = JSON.parse(start); }
  { const l = list(); placeTeam(s, l[0], 2); assert.deepEqual(list().slice(0, 3), [l[1], l[2], l[0]]); full(); assert.ok(s.post.fieldConfirmed, "the commissioner's own field"); }
  s.post.field = JSON.parse(start); s.post.field.splice(s.post.field.findIndex(f => f.team === lastAL()), 1); assert.ok(fillField(s)); full();
  s.post.field = JSON.parse(start); s.post.fieldConfirmed = false;
  const Q = quadrants(s);
  { const { hexCode } = await import('../js/util.js'); assert.deepEqual(['dc4405', '#DC4405 ', '#d40', '', 'red', '#12345', null].map(hexCode), ['#DC4405', '#DC4405', '#DD4400', null, null, null, null]); }
  const { quadCuts: quadCutsN } = await import('../js/standings.js');
  assert.deepEqual(quadCutsN(300).home, [30, 75, 160], 'NCAA cut-offs at 300 teams');
  const q1 = Object.values(Q).filter(x => x.q === 1).length;
  assert.equal(q1, quadCutsN(Object.keys(s.teams).length).home[0], 'a home game counts as Q1 against the scaled RPI top cut');
  { const { quadOf, gameLocation, quadScore } = await import('../js/standings.js');
    assert.deepEqual([quadOf(30, 'home'), quadOf(31, 'home'), quadOf(50, 'neutral'), quadOf(75, 'away'), quadOf(76, 'away'), quadOf(240, 'away'), quadOf(241, 'away')], [1, 2, 1, 1, 2, 3, 4]);
    assert.equal(gameLocation({ home: 'A', away: 'B' }, 'B'), 'away');
    assert.equal(gameLocation({ home: 'A', away: 'B', neutral: true }, 'A'), 'neutral');
    assert.equal(gameLocation({ home: 'A', away: 'B', neutral: true, site: 'B' }, 'B'), 'home', "playing at your own field counts as home");
    assert.ok(quadScore({ rec: [{ w: 1, l: 0 }, { w: 0, l: 0 }, { w: 0, l: 0 }, { w: 0, l: 0 }] }) > quadScore({ rec: [{ w: 0, l: 0 }, { w: 0, l: 0 }, { w: 0, l: 0 }, { w: 4, l: 1 }] }), 'a Q1 win beats piling up Q4 wins with a Q4 loss');
    // Committee order follows RPI most of all
    const { committeeOrder } = await import('../js/postseason.js');
    const ord = committeeOrder(s), r = rpi(s);
    const avgGap = ord.slice(0, 16).reduce((a, t, i) => a + Math.abs(r[t].rank - (i + 1)), 0) / 16;
    console.log('committee order vs RPI rank, top 16: average gap', avgGap.toFixed(1));
    assert.ok(avgGap < 6, 'committee order stays close to the RPI'); }
  for (const t of Object.keys(s.teams)) { const g = Q[t].rec.reduce((n, x) => n + x.w + x.l, 0); assert.equal(g, s.games.filter(x => isFinal(x) && (x.home === t || x.away === t)).length, 'quadrant records cover every game'); }
}
simGames(s, undefined, { autoLock: true });
// Regionals keep their if-necessary Game 7 structure
for (const ev of s.post.regionals) assert.ok(ev.nodes.some(n => n.key === 'G7'), 'regional still has Game 7');
// Regionals are named after the host's city; older saves named after the
// school are renamed on load, games included.
for (const ev of s.post.regionals) assert.equal(ev.name, `${s.teams[ev.host].city.split(',')[0]} Regional`);
{
  const se = JSON.parse(JSON.stringify(s)), ev = se.post.regionals[0], city = ev.name;
  ev.name = `${ev.host} Regional`;
  for (const g of se.games) if (g.event === ev.id) g.label = g.label.replace(city, ev.name);
  se.post.regionals[1].name = 'My Regional';
  citySiteNames(se);
  assert.equal(ev.name, city);
  assert.ok(se.games.filter(g => g.event === ev.id).every(g => g.label.startsWith(`${city} · `)), 'game labels renamed');
  assert.equal(se.post.regionals[1].name, 'My Regional', 'a custom name is kept');
}
// "If necessary" games flip home and away from the final they follow (any season so far).
{
  let checked = 0;
  for (const se of Object.values(league.seasons)) for (const ev of [...(se.post?.regionals || []), ...(se.post?.mcwsBrackets || []), ...(se.post?.mcws ? [se.post.mcws] : [])]) {
    const gm = k => se.games.find(g => g.event === ev.id && g.node === k);
    const f = gm('G6') || gm('CH'), x = gm('G7') || gm('IF');
    if (f && x) { checked++; assert.ok(x.home === f.away && x.away === f.home, `${ev.name || ev.id}: if-necessary game flips home and away`); if (ev.host && (x.home === ev.host || x.away === ev.host)) assert.equal(x.site || x.home, ev.host, 'still at the host'); }
  }
  console.log('if-necessary games checked:', checked);
}
// Regional weekend: Fri G1-G2, Sat G3-G5, Sun final and if-necessary game (after the final).
for (const ev of s.post.regionals) {
  const day = Object.fromEntries(ev.nodes.map(n => [n.key, n.day]));
  assert.deepEqual(day, { G1: 'Fri', G2: 'Fri', G3: 'Sat', G4: 'Sat', G5: 'Sat', G6: 'Sun', G7: 'Sun' }, 'regional days');
  const gs = s.games.filter(g => g.event === ev.id).sort((a, b) => a.order - b.order);
  assert.deepEqual(gs.map(g => g.node), ev.nodes.filter(n => n.gameId).sort((a, b) => a.t - b.t).map(n => n.key), 'regional games in order');
}

// Changing a host rebuilds the games not yet played at the new site.
{
  const L2 = newLeague(), s2 = currentSeason(L2);
  simGames(s2, g => g.type === 'regular');
  const ev = s2.post.confT['Big Ten'];
  const other = Object.values(s2.teams).find(t => t.conference === 'Big Ten' && t.school !== ev.host && ev.seeds.includes(t.school)).school;
  setConfHost(s2, 'Big Ten', other); afterChange(s2);
  assert.equal(ev.host, other);
  const gs = s2.games.filter(g => g.event === ev.id);
  assert.ok(gs.length && gs.every(g => (g.home === other || g.away === other) ? g.home === other && !g.neutral : g.neutral), 'new host is home, others at its site');
  // Next season picks new hosts, not last year's when there's a choice.
  const nxt = newSeason(s2.year + 1, JSON.parse(JSON.stringify(s2.teams)), s2.settings, s2);
  for (const c of Object.keys(s2.confHosts)) assert.notEqual(nxt.confHosts[c], s2.confHosts[c], `${c}: new host next year`);
}

// Strength of schedule is computed and ranked for every team
const rr = rpi(s);
assert.ok(Object.values(rr).every(x => x.sos > 0 && x.sosRank >= 1), 'every team has an SOS rank');
const sosTop = Object.keys(rr).sort((a, b) => rr[a].sosRank - rr[b].sosRank).slice(0, 3);
console.log('toughest schedules:', sosTop.map(t => `${t} (${s.teams[t].conference}, opp ${rr[t].oppW}-${rr[t].oppL})`).join('; '));

// Ratings moved with results
const moved = Object.entries(s.teams).filter(([k, t]) => t.off !== pre[k].off || t.pit !== pre[k].pit || t.def !== pre[k].def).length;
const drift = Object.entries(s.teams).map(([k, t]) => Math.abs(t.off - pre[k].off) + Math.abs(t.pit - pre[k].pit) + Math.abs(t.def - pre[k].def));
console.log(`ratings moved for ${moved} of ${Object.keys(s.teams).length} teams; biggest total change ${Math.max(...drift)}`);
assert.ok(moved > 30, 'ratings change during the season');
assert.ok(Math.max(...drift) <= 30, 'changes stay modest');
assert.equal(s.phase, 'complete');
assert.ok(s.games.every(isFinal));
for (let w = 1; w <= postWeeks(s).conf; w++) assert.ok(s.polls[w], `poll week ${w}`);
// Voters differ a little, but not wildly, from the published poll
const p6 = s.polls[6], r6 = Object.fromEntries(p6.ranks.map((x, i) => [x.team, i + 1]));
const spread = Object.values(p6.ballots).map(b => b.reduce((acc, t, i) => acc + (r6[t] ? Math.abs(r6[t] - (i + 1)) : 6), 0) / b.length);
console.log('week 6: ballots differ from the poll by', Math.min(...spread).toFixed(2), 'to', Math.max(...spread).toFixed(2), 'spots on average');
assert.ok(Math.max(...spread) < 4 && Math.max(...spread) > 0, 'voters disagree a little, not wildly');
// Poll rules: a ranked team with a losing week never moves up; one that wins every game never drops.
{
  const ws = Object.keys(s.polls).filter(k => k !== 'final').map(Number).sort((a, b) => a - b);
  for (let i = 1; i < ws.length; i++) {
    const a = s.polls[ws[i - 1]].ranks.map(x => x.team), b = s.polls[ws[i]].ranks.map(x => x.team);
    const W = {}, Lo = {};
    for (const g of s.games.filter(g => g.week === ws[i] && isFinal(g))) { const w = g.homeR > g.awayR ? g.home : g.away; const l = w === g.home ? g.away : g.home; W[w] = (W[w] || 0) + 1; Lo[l] = (Lo[l] || 0) + 1; }
    for (const t of a) {
      const now = b.includes(t) ? b.indexOf(t) : 99;
      if ((Lo[t] || 0) > (W[t] || 0)) assert.ok(now >= a.indexOf(t), `week ${ws[i]}: ${t} lost the week but moved up`);
      if ((W[t] || 0) > 0 && !Lo[t]) assert.ok(now <= a.indexOf(t), `week ${ws[i]}: ${t} won every game but dropped`);
    }
  }
}
// A move fits the week: one loss in a winning week costs a few spots, not eight, and nobody leaps on a week with two losses.
{
  const { generatePoll, refreshPolls } = await import('../js/polls.js'), ws = Object.keys(s.polls).filter(k => k !== 'final').map(Number).sort((a, b) => a - b), drops = [];
  for (let i = 1; i < ws.length; i++) {
    const a = s.polls[ws[i - 1]].ranks.map(x => x.team), b = s.polls[ws[i]].ranks.map(x => x.team);
    a.forEach((t, k) => {
      let w = 0, l = 0; for (const g of s.games) if (g.week === ws[i] && isFinal(g) && (g.home === t || g.away === t)) (g.home === t) === (g.homeR > g.awayR) ? w++ : l++;
      const d = (b.includes(t) ? b.indexOf(t) : a.length) - k;
      if (l === 1 && w >= 2) drops.push(d);
      if (l >= 2 && w <= l + 1) assert.ok(d >= -6, `week ${ws[i]}: ${t} climbed ${-d} after going ${w}-${l}`);
    });
  }
  console.log('one loss in a winning week: biggest drop', Math.max(...drops), 'of', drops.length); assert.ok(drops.filter(d => d >= 7).length <= 1 && Math.max(...drops) <= 9);
  // No. 1 loses once to No. 10 and wins three: still in the top five.
  const L1 = newLeague(), s1 = currentSeason(L1); s1.games = []; const T = s1.polls[0].ranks.map(x => x.team), out = Object.keys(s1.teams).filter(t => !T.includes(t)); let id = 1;
  const play = (w, l, hr, ar) => s1.games.push({ id: id++, week: 1, day: 'Fri', order: id, type: 'regular', home: w, away: l, homeR: hr, awayR: ar, homeLine: [hr], awayLine: [ar], final: true, neutral: true });
  play(T[9], T[0], 11, 3); for (let k = 0; k < 3; k++) play(T[0], out[k], 5, 2); for (let k = 1; k < T.length; k++) if (k !== 9) for (let j = 0; j < 3; j++) play(T[k], out[3 + (k + j) % (out.length - 3)], 4, 2);
  const at = p => p.ranks.findIndex(x => x.team === T[0]) + 1, p1 = generatePoll(s1, 1); assert.ok(at(p1) <= 5, `No. 1 fell to ${at(p1)}`);
  // An older save's polls are redone once, bar edited ones.
  s1.polls[1] = { ...p1, ranks: [...p1.ranks].reverse() }; delete s1.pollRules; refreshPolls(s1); assert.equal(at(s1.polls[1]), at(p1)); s1.polls[1] = { ...p1, edited: true, ranks: [] }; delete s1.pollRules; refreshPolls(s1); assert.equal(s1.polls[1].ranks.length, 0);
}
// By the end of the regular season the poll tracks the résumé: the top 5 are all top-12 RPI teams.
{
  const lastW = Math.max(...Object.keys(s.polls).filter(k => k !== 'final').map(Number).filter(w => w <= 12));
  const rr = rpi(s, g => g.week <= lastW);
  assert.ok(s.polls[lastW].ranks.slice(0, 5).every(x => rr[x.team].rank <= 12), 'late-season poll follows results');
}
// The original MCS poll: ranked teams move about a spot and a half a week.
{ const ws = Object.keys(s.polls).filter(k => k !== 'final').map(Number).sort((x, y) => x - y), mv = [];
  for (let i = 1; i < ws.length; i++) { const was = Object.fromEntries(s.polls[ws[i - 1]].ranks.map((x, k) => [x.team, k])); s.polls[ws[i]].ranks.forEach((x, k) => mv.push(Math.abs((was[x.team] ?? 15) - k))); }
  const m = mv.reduce((x, y) => x + y, 0) / mv.length; assert.ok(m > 1 && m < 2.3, `ranked teams move ${m.toFixed(2)} spots a week`); console.log('poll moves', m.toFixed(2), 'spots a week'); }
assert.ok(s.polls.final);
assert.equal(s.polls.final.ranks[0].team, s.post.champion);
assert.equal(s.post.field.length, 16);
assert.equal(new Set(s.post.field.map(f => f.team)).size, 16);
for (const ev of Object.values(s.post.confT)) assert.ok(s.post.field.some(f => f.team === ev.champion), 'auto bid in field');
const recs = records(s), r = rpi(s);
console.log('champion', s.post.champion, recs[s.post.champion].w + '-' + recs[s.post.champion].l, 'runner-up', s.post.runnerUp);
console.log('MCSWS', wsTeams(s).join(', '));
console.log('final top 5', s.polls.final.ranks.slice(0, 5).map(x => `${x.team} ${x.record}`).join(' | '));
console.log('Big Ten', confStandings(s, 'Big Ten').map(x => `${x.team} ${x.cw}-${x.cl}`).join(', '));
const g = s.games.filter(x => x.type === 'regular');
const avg = k => (g.reduce((a, x) => a + x['home' + k] + x['away' + k], 0) / g.length / 2).toFixed(2);
console.log('per team per game: R', avg('R'), 'H', avg('H'), 'E', avg('E'), 'run-rule', (g.filter(x => x.runRule).length / g.length).toFixed(3), 'extras', (g.filter(x => x.awayLine.length > 7).length / g.length).toFixed(3));
for (const x of s.games) { assert.equal(x.homeLine.reduce((a, b) => a + (b || 0), 0), x.homeR); }

// Coaches are people with ids
assert.equal(coachName(league, s.teams['Oklahoma'].coachId), 'JT Gasso');
assert.ok(Object.values(s.teams).every(t => t.coachId), 'every team has a coach');
assert.notEqual(s.teams['Iowa'].coachId, s.teams['Minnesota State'].coachId, 'two coaches named Tim Keirnan stay separate people');
assert.ok(Object.values(s.teams).every(t => !t.staff), 'no pitching staffs');
assert.ok(s.games.every(g => !g.pitching && !g.wp), 'no pitching stats');

// Offseason: new conference, new team, realignment, a team leaves
const d = beginOffseason(league);
assert.equal(d.year, 2017);
addConference(league, 'Summit', { color: '#123456' });
addTeam(league, d.teams, { school: 'Oregon State', conference: 'Summit', coachName: 'Pat Casey' });
// Coaching carousel: Oklahoma hires Green Bay's coach; Green Bay hires a new one
const foore = d.teams['Green Bay'].coachId, gasso = d.teams['Oklahoma'].coachId;
assert.equal(hireCoach(d.teams, 'Oklahoma', foore), 'Green Bay');
assert.equal(d.teams['Green Bay'].coachId, null);
assert.ok(draftWarnings(league).some(w => /Green Bay/.test(w)), 'vacancy is flagged');
assert.ok(availableCoaches(league, d.teams).some(c => c.id === gasso), 'JT Gasso is now available');
hireCoach(d.teams, 'Green Bay', newCoach(league, 'Sam New'));
for (const t of ['Saint Louis', 'UMKC', 'North Dakota State']) d.teams[t].conference = 'Summit';
d.teams['Houston'].conference = 'Big 12';
draftRemoveTeam(league, 'Bemidji State');
assert.deepEqual(draftWarnings(league), []);
// Coaches, prestige and the coaching search. (The player side of the
// offseason is tested in tests/offseason.test.mjs.)
{
  const { coachPrestige, coachResumes, programPrestiges, hireFit, coachShortlist, hireUnnamed, prestigeOf, jobAppeal, STEP_UP, syncOffseason } = await import('../js/league.js');
  const { coachDevelopment } = await import('../js/offseason.js');
  syncOffseason(league);
  const back = Object.values(d.teams).filter(t => t.dev);
  assert.ok(back.length >= 40);
  assert.equal(coachPrestige(null), 45);
  const avgC = coachPrestige({ w: 150, l: 150, seasons: 5, ncaa: 2, mcws: 0, titles: 0 }), star = coachPrestige({ w: 230, l: 70, seasons: 5, ncaa: 5, mcws: 3, titles: 2 });
  assert.ok(avgC >= 45 && avgC <= 55 && star >= 85, `prestige: average ${avgC}, star ${star}`);
  assert.ok(coachPrestige({ w: 50, l: 10, seasons: 1, ncaa: 1, mcws: 1, titles: 1 }) < star, 'one great season counts for less than a long run');
  assert.ok(coachDevelopment(star) > 1 && coachDevelopment(30) < 0 && coachDevelopment(null) < 0 && coachDevelopment(50, 1.8) > coachDevelopment(50, 0.2));
  const pp = programPrestiges(league, d.teams), vals = Object.values(pp).sort((a, b) => a - b), med = vals[vals.length >> 1];
  assert.ok(pp[s.post.champion] > med + 10, `champion prestige ${pp[s.post.champion]} vs median ${med}`);
  assert.equal(hireFit(2020, 'A', 'c1'), hireFit(2020, 'A', 'c1'), 'a hire\'s fit is fixed');
  const fits = Array.from({ length: 400 }, (_, i) => hireFit(2020, 'S' + i, 'c'));
  assert.ok(fits.some(f => f < 0.3) && fits.some(f => f > 1.4), 'some hires flop, some take off');
  const open = back[3].school, list = coachShortlist(league, open);
  assert.ok(list.length >= 5 && list.length <= 6 && list.some(c => c.kind === 'unnamed') && list.every(c => c.label && c.prestige >= 0));
  assert.deepEqual(coachShortlist(league, open), list, 'the shortlist is fixed for the offseason');
  const ap = jobAppeal(d.teams, pp), byAppeal = Object.keys(ap).sort((a, b) => ap[b] - ap[a]);
  for (const sc of [byAppeal[0], byAppeal[byAppeal.length >> 1], byAppeal[byAppeal.length - 1]]) for (const c of coachShortlist(league, sc).filter(c => c.kind === 'head'))
    assert.ok(ap[c.at] <= ap[sc] - STEP_UP, `${c.label} would leave ${c.at} (${ap[c.at]}) for ${sc} (${ap[sc]})`);
  const was = d.teams[open].coachId, cand = list.find(c => c.kind === 'unnamed'), id = hireUnnamed(league, open, cand, 'Pat Assistant');
  assert.equal(coachName(league, d.teams[open].coachId), 'Pat Assistant');
  assert.equal(prestigeOf(league, coachResumes(league), id), cand.prestige, 'his pedigree is his prestige until he coaches');
  hireCoach(d.teams, open, was); syncOffseason(league);
}
assert.ok(s.teams['Bemidji State'], 'history keeps the team');
const s2 = startNextSeason(league);
assert.equal(s2.year, 2017);
assert.ok(!league.draft);
assert.ok(s2.teams['Oregon State'] && !s2.teams['Bemidji State']);
assert.equal(s2.teams['Houston'].conference, 'Big 12');
assert.equal(coachName(league, s2.teams['Oregon State'].coachId), 'Pat Casey');
assert.equal(coachName(league, s2.teams['Oklahoma'].coachId), 'Roman Foore');
// New schedule each season, with conference series flipping home and away
assert.ok(s2.games.some(g => g.type === 'regular') && s2.games.every(g => !g.final || g.type !== 'regular' || true));
const host16 = new Map(s.games.filter(g => g.type === 'regular' && g.confGame).map(g => [[g.home, g.away].sort().join('|'), g.home]));
let flipped = 0, same = 0;
for (const g of s2.games.filter(g => g.type === 'regular' && g.confGame && g.day === 'Fri')) {
  const h = host16.get([g.home, g.away].sort().join('|'));
  if (h) (h === g.home ? same++ : flipped++);
}
console.log(`conference series that met in both years: ${flipped} flipped, ${same} same host`);
assert.equal(same, 0, 'every repeat conference series switches sites');
const summit = Object.values(s2.teams).filter(t => t.conference === 'Summit').map(t => t.school);
assert.equal(summit.length, 4);
for (const t of summit) {
  const opps = new Set(s2.games.filter(g => g.confGame && (g.home === t || g.away === t)).map(g => (g.home === t ? g.away : g.home)));
  assert.equal(opps.size, 3, `${t} plays its new Summit rivals`);
}
assert.ok(s2.games.some(g => g.home === 'Oregon State' || g.away === 'Oregon State'));
assert.ok(s2.carryPoll);
renameTeam(league, s2, 'Oregon State', 'Oregon St.');
assert.ok(s2.teams['Oregon St.']);
simGames(s2, undefined, { autoLock: true });
assert.equal(s2.phase, 'complete');
console.log('2017 champion', s2.post.champion);

// Poll size from the settings
s2.settings.pollSize = 20;
// ---------- Tournament formats ----------
// Each season after this one uses a different format set in the editor.
assert.deepEqual(ncaaProblems({ regionals: 4, perRegional: 4, wsSize: 8 }, 46).length, 1, 'an 8-team MCSWS needs 8 or 16 regionals');
assert.ok(ncaaProblems({ regionals: 16, perRegional: 4, wsSize: 8 }, 46).some(x => /only 46 teams/.test(x)), 'too many qualifiers');
function runFormat(cfg, check) {
  currentSeason(league).settings.ncaa = cfg;
  beginOffseason(league);
  const se = startNextSeason(league);
  assert.equal(se.regWeeks, 12);
  se.settings.confFormat = {};
  simGames(se, undefined, { autoLock: true });
  assert.equal(se.phase, 'complete', `${se.year} finishes`);
  assert.ok(se.games.every(isFinal), `${se.year}: every game played`);
  assert.equal(se.post.field.length, fieldSize(cfg));
  assert.equal(new Set(se.post.field.map(f => f.team)).size, fieldSize(cfg));
  assert.equal(se.post.regionals.length, cfg.regionals);
  assert.ok(se.post.regionals.every((ev, i) => ev.seeds.length === cfg.perRegional + (i < (cfg.playIns || 0) ? 1 : 0) && ev.champion));
  assert.equal(wsTeams(se).length, cfg.wsSize);
  assert.equal(se.polls.final.ranks[0].team, se.post.champion);
  const W = postWeeks(se);
  const weeks = [...new Set(se.games.filter(g => g.type !== 'regular').map(g => weekName(g.week, se)))];
  console.log(`${se.year}: ${fieldSize(cfg)} qualifiers, ${cfg.regionals}×${cfg.perRegional}, MCSWS ${cfg.wsSize} → champion ${se.post.champion} over ${se.post.runnerUp} · weeks: ${weeks.join(', ')}`);
  assert.equal(se.polls[1].ranks.length, 20, 'a Top 20 after changing the setting');
  check(se, W);
}
// 8-team MCSWS: Bracket A and B, then a best-of-three final
runFormat({ regionals: 8, perRegional: 4, wsSize: 8 }, (se, W) => {
  const [A, B] = se.post.mcwsBrackets;
  const q = se.post.regionals.map(ev => ev.champion);
  assert.deepEqual(A.seeds, [q[0], q[3], q[4], q[7]], 'Bracket A: paths 1, 4, 5, 8');
  assert.deepEqual(B.seeds, [q[1], q[2], q[5], q[6]], 'Bracket B: paths 2, 3, 6, 7');
  assert.ok(A.champion && B.champion);
  assert.deepEqual([...se.post.mcwsFinals.seeds].sort(), [A.champion, B.champion].sort());
  const fin = se.games.filter(g => g.event === 'ws-F');
  assert.ok(fin.length >= 2 && fin.length <= 3, 'finals are best of three');
  assert.ok(fin.every(g => g.week === W.finals));
  assert.ok(!se.post.supers, 'no super regionals');
  assert.ok([A.champion, B.champion].includes(se.post.champion));
});
// Super regionals into a 4-team MCSWS, with 3-team regionals
runFormat({ regionals: 8, perRegional: 3, wsSize: 4 }, (se, W) => {
  assert.equal(se.post.supers.length, 4);
  for (const ev of se.post.supers) {
    const gs = se.games.filter(g => g.event === ev.id);
    assert.ok(gs.length >= 2 && gs.length <= 3 && gs.every(g => (g.site || g.home) === ev.host && g.week === W.super), 'supers: best of three at the higher seed');
    assert.ok(ev.seeds.includes(ev.champion));
  }
  assert.deepEqual([...wsTeams(se)].sort(), se.post.supers.map(ev => ev.champion).sort());
  // A 3-team double elimination never makes a team lose three times
  for (const ev of se.post.regionals) {
    const losses = {};
    for (const g of se.games.filter(g => g.event === ev.id)) { const l = g.homeR > g.awayR ? g.away : g.home; losses[l] = (losses[l] || 0) + 1; }
    assert.ok(Object.values(losses).every(n => n <= 2));
    assert.ok((losses[ev.champion] || 0) <= 1);
  }
});
// Two-team regionals (best of three) into a 4-team MCSWS
runFormat({ regionals: 4, perRegional: 2, wsSize: 4 }, se => {
  for (const g of se.games.filter(g => g.event === 'mcws')) assert.equal(g.day, { G1: 'Fri', G2: 'Fri', G4: 'Sat', G3: 'Sun', G5: 'Sun', F1: 'Mon', F2: 'Tue', F3: 'Wed' }[g.node], `4-team MCSWS ${g.node} day`);
  for (const ev of se.post.regionals) assert.ok(se.games.filter(g => g.event === ev.id).length <= 3);
});
// 32 teams, 16 two-team regionals, 8 supers, 8-team MCSWS
runFormat({ regionals: 16, perRegional: 2, wsSize: 8 }, se => {
  assert.equal(se.post.supers.length, 8);
  // MCSWS days: openers Friday, G4 Saturday, G3 and G5 Sunday, bracket finals Monday (both brackets).
  for (const ev of se.post.mcwsBrackets) for (const g of se.games.filter(g => g.event === ev.id)) {
    assert.equal(g.day, { G1: 'Fri', G2: 'Fri', G4: 'Sat', G3: 'Sun', G5: 'Sun', G6: 'Mon', G7: 'Mon' }[g.node], `${ev.name} ${g.node} day`);
  }
  // Super regional Game 2: still at the host's field, but the visitor is the home team.
  for (const ev of se.post.supers) {
    const g2 = se.games.find(g => g.event === ev.id && g.node === 'S2'), g1 = se.games.find(g => g.event === ev.id && g.node === 'S1');
    assert.equal(g1.home, ev.host); assert.ok(!g1.neutral);
    assert.notEqual(g2.home, ev.host, 'Game 2 flips home and away'); assert.equal(g2.site, ev.host, 'Game 2 is still at the host');
  }
  assert.equal(se.post.mcwsBrackets.length, 2);
});
// Play-in games: one Thursday game at a top seed's field for the last spot in its regional
for (const cfg of [{ regionals: 8, perRegional: 2, wsSize: 8, playIns: 4 }, { regionals: 4, perRegional: 4, wsSize: 4, playIns: 4 }, { regionals: 8, perRegional: 3, wsSize: 4, playIns: 2 }, { regionals: 4, perRegional: 5, wsSize: 4, playIns: 1 }]) runFormat(cfg, (se, W) => {
  const B = cfg.regionals * cfg.perRegional, field = [...se.post.field].sort((a, b) => a.seed - b.seed).map(f => f.team), pi = se.games.filter(g => g.node === 'PI');
  assert.equal(pi.length, cfg.playIns); assert.deepEqual(ncaaProblems(cfg, 46), []);
  se.post.regionals.forEach((ev, i) => {
    assert.equal(ev.host, field[i]);
    const gs = se.games.filter(g => g.event === ev.id), g = gs.find(x => x.node === 'PI');
    if (i >= cfg.playIns) { assert.ok(!g); return; }
    assert.deepEqual([g.home, g.away].sort(), [field[B - 1 - i], field[B + i]].sort(), 'the last seeds meet');
    assert.equal(g.day, 'Thu'); assert.equal(g.week, W.regional); assert.equal(gameVenue(se, g).host, ev.host, "at the host's field"); assert.ok(!g.series && !g.bestOf);
    const win = g.homeR > g.awayR ? g.home : g.away, lose = win === g.home ? g.away : g.home;
    assert.equal(gs.filter(x => x.home === lose || x.away === lose).length, 1, 'lose and you are out');
    assert.ok(gs.some(x => x !== g && (x.home === win || x.away === win)) && gs.every(x => x === g || x.order > g.order));
    assert.equal(postseasonFinish(se, lose), 'NCAA play-in game'); assert.match(postseasonDetail(se, lose).text, /lost the play-in game/);
    assert.ok(ev.champion !== lose); if (ev.kind === 'series') { const n = gs.filter(x => x.series).length; assert.ok(n === 2 || n === 3); assert.ok(![lose, ev.champion].includes(runnerUp(ev))); }
  });
});
assert.equal(ncaaProblems({ regionals: 4, perRegional: 4, wsSize: 4, playIns: 5 }, 46).length, 1);
// MCSWS places and history (Participants tab)
{
  const done = Object.values(league.seasons).filter(se => se.post?.champion);
  for (const se of done) {
    const pl = mcwsPlaces(se), ws = wsTeams(se);
    assert.equal(Object.keys(pl).length, ws.length, `${se.year}: every MCSWS team has a place`);
    assert.equal(pl[se.post.champion].place, 1); assert.equal(pl[se.post.runnerUp].place, 2);
    if (ws.length === 8) assert.deepEqual(Object.values(pl).map(x => x.place).sort((a, b) => a - b), [1, 2, 3, 3, 5, 5, 7, 7], '8-team MCSWS places tie');
    if (ws.length === 4) assert.deepEqual(Object.values(pl).map(x => x.place).sort((a, b) => a - b), [1, 2, 3, 4], '4-team MCSWS places');
  }
  const last = Math.max(...done.map(se => se.year));
  const champ = league.seasons[last].post.champion;
  const h = mcwsHistory(league, champ, last + 1);
  assert.ok(h.apps >= 1 && h.last === last && h.best.place === 1 && h.bestYears.includes(last) && h.w > 0, 'history counts the title');
  const games = done.reduce((n, se) => n + se.games.filter(g => g.type === 'mcws' && (g.home === champ || g.away === champ)).length, 0);
  assert.equal(h.w + h.l, games, 'MCSWS W-L counts every MCSWS game');
  assert.equal(mcwsHistory(league, champ, done[0].year).apps, 0, 'nothing before the first season');
}
// Team history: head-to-head, poll history, poll records; conferences A-Z
{
  const { headToHead, teamPollHistory, pollRecords, recordBook } = await import('../js/records.js');
  const { sortConferences } = await import('../js/league.js');
  const t = Object.keys(league.seasons[league.currentYear].teams)[0];
  const h = headToHead(league, t);
  const all = Object.values(league.seasons).flatMap(se => se.games.filter(g => isFinal(g) && (g.home === t || g.away === t)));
  assert.equal(h.reduce((a, r) => a + r.g, 0), all.length, 'H2H covers every game');
  const prog = recordBook(league).programs.find(p => p.team === t);
  assert.equal(h.reduce((a, r) => a + r.w, 0), prog.w, 'H2H wins match program wins');
  for (const r of h) assert.equal(r.w + r.l, r.g);
  const ph = teamPollHistory(league, t);
  for (const x of ph) { assert.ok(x.ranked <= x.polls); if (x.high) assert.ok(x.high <= x.low); }
  const PR = pollRecords(league);
  const p1 = PR.programs.reduce((a, p) => a + p.at1, 0);
  const polls = Object.values(league.seasons).reduce((a, se) => a + Object.keys(se.polls || {}).length, 0);
  assert.equal(p1, polls, 'exactly one #1 per poll');
  for (const m of PR.moves.filter(m => m.to)) assert.equal(m.delta, m.from - m.to);
  const L2 = { conferences: { 'Sun Belt': {}, ACC: {}, 'big West': {} }, seasons: {} };
  sortConferences(L2);
  assert.deepEqual(Object.keys(L2.conferences), ['ACC', 'big West', 'Sun Belt'], 'conferences A-Z');
}
// At-large teams need a .500 record or better
{
  const { atLargeEligible } = await import('../js/postseason.js');
  let checked = 0;
  for (const se of Object.values(league.seasons)) {
    const r = records(se, g => g.type === 'regular' || g.type === 'conf');
    const inF = new Set((se.post?.field || []).map(f => f.team));
    const allEligibleIn = Object.keys(se.teams).every(t => r[t].w < r[t].l || inF.has(t));
    for (const f of se.post?.field || []) if (f.bid === 'at-large') { checked++; assert.ok(r[f.team].w >= r[f.team].l || allEligibleIn, `${se.year} ${f.team} at-large with a losing record while a .500 team sat out`); }
  }
  assert.ok(checked > 0);
  // Force a losing team high in the order and check it is skipped.
  const se = league.seasons[league.currentYear];
  const recs = records(se);
  const loser = Object.keys(se.teams).find(t => recs[t].w < recs[t].l);
  if (loser) {
    assert.equal(atLargeEligible(se, loser), false);
    const B = bracketology(se);
    const f = B.field.find(x => x.team === loser);
    assert.ok(!f || f.bid === 'auto' || B.fill.includes(loser), 'losing team only in as an automatic bid (or to fill a short field)');
    assert.ok(!B.firstOut.includes(loser) && !B.nextOut.includes(loser));
  }
}
{ const { mcwsVenue } = await import('../js/postseason.js');
  assert.deepEqual(mcwsVenue(league.seasons[league.currentYear]), { stadium: 'Firestone Stadium', city: 'Akron, Ohio' });
  assert.deepEqual(mcwsVenue({ settings: {} }), { stadium: 'Firestone Stadium', city: 'Akron, Ohio' }, 'older saves default to Akron'); }
// Play-in, then double elimination: play-in losers are out after one game;
// everyone else needs two losses (the single championship game aside).
{ const { confKind } = await import('../js/postseason.js');
  assert.equal(confKind('playin', 4), 'double', 'play-in needs 5 or more teams');
  assert.equal(confKind('playin', 2), 'single');
  for (let run = 0; run < 3; run++) {
    const Lp = newLeague(), sp = Lp.seasons[Lp.currentYear];
    sp.settings.confFormat = { 'Big Ten': 'playin', Horizon: 'playin', MAC: 'playin', 'Big West': 'playin' };
    sp.settings.confTourney = { 'Big Ten': 8, Horizon: 6, MAC: 5, 'Big West': 7 };
    simGames(sp, g => g.type === 'regular' || g.type === 'conf');
    for (const [c, size] of [['Big Ten', 8], ['Horizon', 6], ['MAC', 5], ['Big West', 7]]) {
      const ev = sp.post.confT[c];
      assert.equal(ev.kind, 'playin', `${c} plays a play-in`);
      const gs = sp.games.filter(g => g.event === ev.id);
      const pre = gs.filter(g => g.node.startsWith('P-'));
      assert.equal(pre.length, size - 4, `${c}: ${size - 4} play-in games`);
      const byes = ev.seeds.slice(0, 8 - size);
      assert.ok(pre.every(g => !byes.includes(g.home) && !byes.includes(g.away)), `${c}: top ${8 - size} seeds have byes`);
      assert.ok(pre.every(g => g.day === pre[0].day) && gs.find(g => g.node === 'CH').day === 'Sun', `${c}: play-in on the first day, final Sunday`);
      const used = [...new Set(gs.map(g => g.day))];
      assert.ok(used.slice(0, -1).every(d => gs.filter(g => g.day === d).length >= 2), `${c}: no day with a lone game before the final`);
      const out = pre.map(g => (g.homeR > g.awayR ? g.away : g.home));
      for (const t of out) assert.equal(gs.filter(g => g.home === t || g.away === t).length, 1, `${t} is out after the play-in`);
      const losses = {}; for (const g of gs) { const l = g.homeR > g.awayR ? g.away : g.home; losses[l] = (losses[l] || 0) + 1; }
      const finalLoser = ev.nodes.find(n => n.key === 'CH').loser;
      for (const t of ev.seeds.filter(t => !out.includes(t) && t !== ev.champion && t !== finalLoser)) assert.equal(losses[t], 2, `${c}: ${t} out after two losses`);
      assert.ok(ev.seeds.includes(ev.champion) && !out.includes(ev.champion));
    }
  }
}
// Hot seat: suggested firings after a season (suggestions only)
{ const { hotSeat } = await import('../js/hotseat.js');
  const Lh = newLeague();
  simGames(Lh.seasons[Lh.currentYear], undefined, { autoLock: true });
  const first = hotSeat(Lh);
  assert.ok(first.every(x => x.level !== 'fire'), 'nobody is told to fire a first-year coach');
  beginOffseason(Lh); startNextSeason(Lh);
  simGames(Lh.seasons[Lh.currentYear], undefined, { autoLock: true });
  beginOffseason(Lh); startNextSeason(Lh);
  const sh = Lh.seasons[Lh.currentYear];
  simGames(sh, undefined, { autoLock: true });
  const before = JSON.stringify(Object.values(sh.teams).map(t => t.coachId));
  const hs = hotSeat(Lh);
  assert.equal(JSON.stringify(Object.values(sh.teams).map(t => t.coachId)), before, 'the list never fires anyone');
  const n = Object.keys(sh.teams).length, fire = hs.filter(x => x.level === 'fire').length;
  console.log('hot seat after 3 seasons:', fire, 'fire,', hs.filter(x => x.level === 'hot').length, 'hot,', hs.filter(x => x.level === 'warm').length, 'warm; top:', hs[0] && `${hs[0].school} (${hs[0].reasons.join('; ')})`);
  assert.ok(fire <= Math.ceil(n * 0.2), 'only a handful of firings suggested');
  assert.ok(hs.every((x, i) => i === 0 || hs[i - 1].score >= x.score), 'hottest first');
  assert.ok(hs.every(x => x.reasons.length || x.cool.length), 'every entry says why');
  assert.ok(!hs.some(x => x.school === sh.post.champion && x.level !== 'warm'), 'the national champion is safe');
  for (const x of hs) assert.equal(sh.teams[x.school].coachId, x.coachId); }
// Independent teams: no conference games, title, tournament or automatic
// bid; they fill their weekends with non-conference series.
{ const { INDEPENDENT, conferences: confsOf, regSeasonChamps: rsc } = await import('../js/standings.js');
  const Li = newLeague();
  simGames(Li.seasons[Li.currentYear], undefined, { autoLock: true });
  const di = beginOffseason(Li);
  for (const t of ['Texas', 'Oakland']) di.teams[t].conference = INDEPENDENT;
  const si = startNextSeason(Li);
  const regi = si.games.filter(g => g.type === 'regular');
  for (const t of ['Texas', 'Oakland']) {
    const gs = regi.filter(g => g.home === t || g.away === t);
    assert.equal(gs.filter(g => g.confGame).length, 0, `${t} plays no conference games`);
    assert.ok(gs.length >= 44, `${t} plays a full schedule (${gs.length})`);
    const weekends = new Set(gs.filter(g => ['Fri', 'Sat', 'Sun'].includes(g.day)).map(g => g.week)).size;
    assert.ok(weekends >= 10, `${t} plays most weekends (${weekends} of 12)`);
  }
  assert.ok(!confsOf(si).includes(INDEPENDENT), 'Independent is not a conference');
  simGames(si, undefined, { autoLock: true });
  assert.equal(rsc(si, INDEPENDENT).length, 0, 'no independent regular-season title');
  assert.ok(!si.post.confT[INDEPENDENT], 'no independent tournament');
  assert.ok(Li.conferences[INDEPENDENT], 'every league has the Independent group');
  assert.throws(() => deleteConference(Li, si, INDEPENDENT), /reserved|can't be deleted/);
  console.log('independents:', ['Texas', 'Oakland'].map(t => `${t} ${regi.filter(g => g.home === t || g.away === t).length} games${si.post.field.some(f => f.team === t) ? ', at-large bid' : ''}`).join('; ')); }
// Added voters: random personality, vote from the next poll, carry into
// later seasons, can be removed.
{ const { addRandomVoter, removeVoter, votersOf, VOTER_PANEL } = await import('../js/polls.js');
  const Lv = newLeague(), sv = Lv.seasons[Lv.currentYear];
  const v1 = addRandomVoter(sv), v2 = addRandomVoter(sv);
  assert.equal(votersOf(sv).length, VOTER_PANEL.length + 2);
  assert.ok(v1.id !== v2.id && v1.name !== v2.name && v1.style && v1.outlet, 'each added voter is a new person');
  simGames(sv, g => g.week === 1);
  assert.ok(sv.polls[1].ballots[v1.id] && sv.polls[1].voters === VOTER_PANEL.length + 2, 'added voters vote in the next poll');
  assert.ok(!sv.polls[0].ballots[v1.id], 'polls already out keep their ballots');
  removeVoter(sv, v2.id);
  assert.equal(votersOf(sv).length, VOTER_PANEL.length + 1);
  simGames(sv, undefined, { autoLock: true });
  beginOffseason(Lv); const nv = startNextSeason(Lv);
  assert.ok(votersOf(nv).some(v => v.id === v1.id), 'added voters stay on the panel next season'); }
// Bigger tournaments: a top 9 with a play-in (8 vs 9, then 8-team double elimination)
{ const L9 = newLeague(), s9 = L9.seasons[L9.currentYear];
  s9.settings.confFormat = { 'Horizon': 'playin' }; s9.settings.confTourney = { 'Horizon': 9 };
  simGames(s9, g => g.type === 'regular' || g.type === 'conf');
  const ev = s9.post.confT['Horizon'];
  assert.equal(ev.kind, 'playin'); assert.equal(ev.seeds.length, 9);
  const gs = s9.games.filter(g => g.event === ev.id);
  const pre = gs.filter(g => g.node.startsWith('P-'));
  assert.equal(pre.length, 1, 'top 9: one play-in game');
  assert.deepEqual([pre[0].home, pre[0].away].sort(), [ev.seeds[7], ev.seeds[8]].sort(), 'seeds 8 and 9 play in');
  const out = pre[0].homeR > pre[0].awayR ? pre[0].away : pre[0].home;
  assert.equal(gs.filter(g => g.home === out || g.away === out).length, 1, 'the play-in loser is out');
  const per = {}; for (const g of gs) for (const t of [g.home, g.away]) per[t + g.day] = (per[t + g.day] || 0) + 1;
  assert.ok(Math.max(...Object.values(per)) <= 2, 'at most a doubleheader per team per day');
  assert.ok(ev.champion && ev.seeds.includes(ev.champion)); }
// Team histories: where the postseason ended, NCAA and conference tournament records
{ const { postseasonDetail, postseasonRecord } = await import('../js/postseason.js');
  const Lp = newLeague(), sp = Lp.seasons[Lp.currentYear];
  simGames(sp, undefined, { autoLock: true });
  for (const f of sp.post.field) {
    const d = postseasonDetail(sp, f.team), r = postseasonRecord(sp, f.team);
    assert.ok(d && d.text && d.tab, `${f.team} has a postseason detail`);
    const ng = sp.games.filter(g => ['regional', 'super', 'mcws'].includes(g.type) && (g.home === f.team || g.away === f.team));
    assert.equal(r.ncaa.w + r.ncaa.l, ng.length, `${f.team}: NCAA record counts every NCAA game`);
    if (d.tab === 'regionals' && !d.text.endsWith('champion')) assert.match(d.text, / · (out in .+|lost series \d-\d)$/);
  }
  assert.equal(postseasonDetail(sp, sp.post.champion).text, 'National champion');
  assert.equal(postseasonRecord(sp, sp.post.champion).ncaa.l <= 3, true);
  for (const ev of Object.values(sp.post.confT)) for (const t of ev.seeds) {
    const c = postseasonRecord(sp, t).conf;
    assert.ok(c && c.ev === ev.id, `${t} conference tournament record`);
    if (t === ev.champion) assert.ok(c.champ && !c.out); else assert.ok(!c.champ && c.out, `${t}: round it went out (${ev.kind})`);
  } }
// Fail-safe: every member of a conference plays the same number of conference games
{
  const { confRounds, confSeriesCounts } = await import('../js/schedule.js');
  const { rng } = await import('../js/util.js');
  for (const n of [5, 7, 9, 11, 12, 13, 15]) for (let k = 0; k < 30; k++) {
    const names = Array.from({ length: n }, (_, i) => `t${i}`);
    assert.equal(new Set(Object.values(confSeriesCounts(confRounds(names, 9, rng(k + n * 100)), names))).size, 1, `${n}-team conference: equal series`);
  }
  for (const se of Object.values(league.seasons)) {
    const per = {};
    for (const g of se.games) if (g.type === 'regular' && g.confGame) for (const t of [g.home, g.away]) per[t] = (per[t] || 0) + 1;
    const byConf = {};
    for (const t of Object.values(se.teams)) (byConf[t.conference] ||= new Set()).add(per[t.school] || 0);
    for (const [c, v] of Object.entries(byConf)) assert.equal(v.size, 1, `${se.year} ${c}: every team plays the same number of conference games (${[...v]})`);
  }
}
// Midweek games lean regional: most visitors travel a short way from home or a weekend site
{
  const { cityPoint, miles } = await import('../js/geo.js');
  assert.deepEqual(cityPoint('Durham, NC'), cityPoint('Durham, N.C.'));
  assert.ok(miles(cityPoint('Austin, Texas'), cityPoint('Norman, Okla.')) < 400 && miles(cityPoint('Austin, Texas'), cityPoint('Seattle, Wash.')) > 1500);
  const se = league.seasons[league.currentYear], at = {};
  for (const x of se.games) if (x.type === 'regular' && x.day !== 'Tue' && x.day !== 'Wed') for (const t of [x.home, x.away]) ((at[t] ||= {})[x.week] ||= (x.site || x.home));
  const trips = se.games.filter(x => x.type === 'regular' && x.midweek && !/Game 2/.test(x.label || '')).map(m => {
    const H = cityPoint(se.teams[m.home].city), v = m.away;
    return Math.min(...[v, at[v]?.[m.week - 1], at[v]?.[m.week]].filter(t => t && se.teams[t]).map(t => miles(cityPoint(se.teams[t].city), H)));
  }).filter(Number.isFinite);
  const share = trips.filter(t => t < 400).length / trips.length;
  console.log(`midweek: ${trips.length} sets, ${(share * 100).toFixed(0)}% within 400 miles of the visitor's home or weekend site`);
  assert.ok(share > 0.45, 'midweek games lean regional');
}
// Conference weekend formats: Saturday doubleheaders
{
  const { generateSchedule, applyConfWeekend, seriesDays } = await import('../js/schedule.js');
  const { newLeague: nl, currentSeason: cs } = await import('../js/league.js');
  const L2 = nl(), s2 = cs(L2);
  s2.settings.confWeekend = { 'Big Ten': 'dh-sun', 'Big 12': 'dh-fri', 'Big West': 'dh-mix' };
  s2.games = generateSchedule(s2);
  const daysOf = conf => {
    const by = {};
    for (const g of s2.games) if (g.type === 'regular' && g.confGame && s2.teams[g.home].conference === conf) (by[g.series] ||= []).push(g);
    return Object.values(by).map(gs => gs.sort((a, b) => a.order - b.order).map(g => g.day + (g.dh ? g.dh : '')).join(' '));
  };
  assert.ok(daysOf('Big Ten').length && daysOf('Big Ten').every(d => d === 'Sat1 Sat2 Sun'), 'Big Ten: Saturday doubleheader, then Sunday');
  assert.ok(daysOf('Big 12').every(d => d === 'Fri Sat1 Sat2'), 'Big 12: Friday, then a Saturday doubleheader');
  assert.deepEqual([...new Set(daysOf('Big West'))].sort(), ['Fri Sat1 Sat2', 'Sat1 Sat2 Sun'], 'Big West: mixed');
  assert.ok(daysOf('MAC').every(d => d === 'Fri Sat Sun'), 'MAC: one game a day');
  assert.ok(s2.games.filter(g => g.type === 'regular' && !g.confGame && g.series && !g.midweek && g.week < Math.min(...s2.games.filter(x => x.confGame).map(x => x.week))).every(g => !g.dh), 'non-conference series are one a day before conference play');
  {
    // Once conference play starts they're done by Saturday, either way round.
    const { applyEarlyDh } = await import('../js/schedule.js'), n = {}, start = Math.min(...s2.games.filter(g => g.confGame).map(g => g.week));
    const tally = games => { const by = {}, out = {}; for (const g of games) if (g.type === 'regular' && !g.confGame && g.series && !g.midweek && g.week >= start) (by[g.series] ||= []).push(g); for (const gs of Object.values(by)) { const d = gs.sort((a, b) => a.order - b.order).map(g => g.day + (g.dh || '')).join(' '); out[d] = (out[d] || 0) + 1; } return out; };
    for (let i = 1; i <= 12; i++) for (const [d, k] of Object.entries(tally(generateSchedule({ year: 2016 + i, teams: s2.teams, settings: s2.settings, games: [], nextId: 1 }, i)))) n[d] = (n[d] || 0) + k;
    assert.deepEqual(Object.keys(n).sort(), ['Fri Sat1 Sat2', 'Fri1 Fri2 Sat']); const share = n['Fri1 Fri2 Sat'] / (n['Fri1 Fri2 Sat'] + n['Fri Sat1 Sat2']); assert.ok(share > 0.35 && share < 0.65, `Friday doubleheaders ${share}`);
    // A season already under way: played series keep their days, the rest move once.
    const old = structuredClone(s2); delete old.earlyDh; const by = {}; for (const g of old.games) if (!g.confGame && g.series && !g.midweek && g.week >= start) (by[g.series] ||= []).push(g);
    for (const gs of Object.values(by)) gs.forEach((g, i) => Object.assign(g, seriesDays()[i])); const [first] = Object.values(by); first[0].homeR = 3; first[0].awayR = 1; first[0].final = true;
    assert.equal(applyEarlyDh(old), Object.keys(by).length - 1); assert.deepEqual(first.map(g => g.day), ['Fri', 'Sat', 'Sun']); assert.equal(tally(old.games)['Fri Sat Sun'], 1); assert.equal(applyEarlyDh(old), 0);
  }
  // Changing the format re-lays unplayed series.
  s2.settings.confWeekend.MAC = 'dh-sun';
  assert.ok(applyConfWeekend(s2, 'MAC') > 0);
  assert.ok(daysOf('MAC').every(d => d === 'Sat1 Sat2 Sun'), 'MAC re-laid');
  assert.deepEqual(seriesDays(undefined).map(x => x.day), ['Fri', 'Sat', 'Sun']);
}
// Selection committee: tiered team-vs-team comparisons and insertion ranking
{
  const { compareTeams, committeeRank, committeeSheet, committeeSeeds, COMMITTEE_TIERS } = await import('../js/postseason.js');
  const base = { rpiRank: 10, rpi: 0.55, sos: 10, q1w: 2, q2w: 2, q3l: 1, q4l: 0, q1p: 0.5, q2p: 0.5, q12p: 0.5, aq: false, reg: false };
  const mk = (stats, h2h = {}) => ({ stat: Object.fromEntries(Object.entries(stats).map(([t, x]) => [t, { ...base, ...x }])), h2h });
  // Tier 1 wins outright: better RPI and more Q1 wins beats a cleaner Q4 record.
  let c = compareTeams(mk({ A: { rpiRank: 5, q1w: 4, q4l: 1 }, B: { rpiRank: 8, q1w: 2, q4l: 0 } }), 'A', 'B');
  assert.deepEqual([c.better, c.tier, c.won, c.lost], ['A', 1, ['rpi', 'q1w'], ['q4l']]);
  // Tier 1 even (1-1, one tie) -> Tier 2 decides on head-to-head and SOS.
  c = compareTeams(mk({ A: { rpiRank: 5, q4l: 1 }, B: { rpiRank: 8, sos: 3 } }, { 'B|A': 2, 'A|B': 1 }), 'A', 'B');
  assert.deepEqual([c.better, c.tier], ['B', 2]);
  // Tier 1 even -> a better overall record helps in Tier 2.
  c = compareTeams(mk({ A: { rpiRank: 5, q4l: 1, wl: 0.6 }, B: { rpiRank: 8, wl: 0.7 } }), 'A', 'B');
  assert.deepEqual([c.better, c.tier, c.won], ['B', 2, ['wl']]);
  // Tiers 1 and 2 even -> Tier 3 (automatic bid).
  c = compareTeams(mk({ A: { aq: true }, B: {} }), 'A', 'B');
  assert.deepEqual([c.better, c.tier, c.won], ['A', 3, ['aq']]);
  // Everything even -> raw RPI.
  c = compareTeams(mk({ A: { rpi: 0.5 }, B: { rpi: 0.6 } }), 'A', 'B');
  assert.deepEqual([c.better, c.tier], ['B', 0]);
  // The owner's example: A over B, C over B, then C over A -> C, A, B.
  const ex = mk({ A: { rpiRank: 1, q1w: 3 }, B: { rpiRank: 2, q1w: 2 }, C: { rpiRank: 3, q1w: 5, q4l: -1 } });
  ex.stat.C.q4l = 0; ex.stat.A.q4l = 1; ex.stat.B.q4l = 1;
  assert.deepEqual(committeeRank(null, ['A', 'B', 'C'], ex), ['C', 'A', 'B']);
  assert.equal(COMMITTEE_TIERS.length, 3);
  // In a real season, every seed beats the seed right below it.
  for (const se of Object.values(league.seasons).filter(x => x.post?.field)) {
    const sh = committeeSheet(se), teams = se.post.field.map(f => f.team);
    const seeds = committeeSeeds(se, teams, sh);
    for (let i = 0; i + 1 < seeds.length; i++) assert.equal(compareTeams(sh, seeds[i], seeds[i + 1]).better, seeds[i], `${se.year}: seed ${i + 1} beats seed ${i + 2}`);
  }
}
// Polls: once a team has played about a fifth of its season, a losing record
// keeps it out of the poll when there are enough winning teams to fill it;
// a ranked team that beats a ranked team up to 5 spots above it passes it.
{
  const { recordRules, seasonLength } = await import('../js/polls.js');
  const Lp = newLeague(), sp = currentSeason(Lp);
  simGames(sp, g => g.type === 'regular');
  assert.ok(seasonLength(sp) > 30);
  for (const [w, p] of Object.entries(sp.polls)) {
    const recs = records(sp, g => g.week <= +w);
    const { barred } = recordRules(sp, recs);
    if (Object.keys(recs).length - barred.size < p.ranks.length) continue;
    for (const x of p.ranks) assert.ok(!barred.has(x.team), `week ${w}: ${x.team} (${x.record}) is ranked with a losing record`);
  }
  console.log('polls and losing records ok');
}
// The NPI (ported from AAU Softball): new dynasties use it; older saves (no
// settings.index) keep the RPI; the committee can go straight down the index.
{
  const { npi, rating, usesNpi, indexName, NPI_DIALS } = await import('../js/standings.js');
  const { committeeSheet, committeeOrder, compareTeams } = await import('../js/postseason.js');
  const Ln = newLeague(), sn = currentSeason(Ln);
  assert.equal(sn.settings.index, 'npi'); assert.equal(indexName(sn), 'NPI');
  simGames(sn, g => g.type === 'regular');
  let t0n = Date.now(); const N = npi(sn); const ms = Date.now() - t0n;
  console.log(`npi: ${ms} ms for a full regular season`);
  assert.ok(ms < 400, 'the NPI is quick enough to call often');
  const teams = Object.keys(sn.teams);
  for (const t of teams) { assert.ok(N[t].npi > 20 && N[t].npi < 90, `${t} NPI ${N[t].npi}`); assert.ok(N[t].adj.w + N[t].adj.l + N[t].adj.t + N[t].dropped === N[t].games); assert.ok(N[t].adj.w >= Math.min(NPI_DIALS.minWins, N[t].adj.w + N[t].dropped)); }
  const best = teams.reduce((a, b) => (N[a].npi > N[b].npi ? a : b));
  assert.equal(N[best].rank, 1);
  assert.deepEqual(rating(sn), N, 'rating() is the NPI when the season uses it');
  // Straight down the index: committee order is NPI order.
  sn.settings.committee = 'index';
  const sh = committeeSheet(sn);
  assert.deepEqual(sh.tiers, []);
  const order = committeeOrder(sn, sh).filter(t => N[t].games);
  assert.deepEqual(order, [...order].sort((a, b) => N[a].rank - N[b].rank), 'straight down the NPI');
  sn.settings.committee = 'tiers';
  assert.ok(committeeSheet(sn).tiers.length === 3);
  // An older save's season (no index) keeps the RPI.
  delete sn.settings.index;
  assert.equal(usesNpi(sn), false); assert.equal(indexName(sn), 'RPI');
  assert.ok('owp' in rating(sn)[best], 'the RPI again');
}
console.log(`ok in ${Date.now() - t0} ms`);

// Every starting team and conference, and every team on the Add list, has a logo.
{ const { logoFor, confLogoFor } = await import('../js/logos.js'), { CONFERENCES } = await import('../js/data.js');
  for (const n of ['Cal State Fullerton', 'Long Beach State', 'UC Santa Barbara', 'Oakland', 'Green Bay', 'Milwaukee', 'St. Thomas', 'Saint Louis', 'Detroit Mercy', 'UW–Whitewater', 'UMKC', 'Bemidji State', 'Hawaii', 'New Haven', 'Penn State', 'Florida State', 'Fresno State', 'South Dakota State', 'Southern Illinois', 'UMass']) if (!/ncaa\/500\/\d+\.png$/.test(logoFor({ school: n }))) throw new Error(`no logo: ${n}`);
  for (const c of [...Object.keys(CONFERENCES), 'SEC', 'Summit League']) if (!confLogoFor(c, {})) throw new Error(`no logo: ${c}`);
  if (confLogoFor('SEC', { logo: 'https://x/y.png' }) !== 'https://x/y.png' || confLogoFor('Independent', {})) throw new Error('own logo first, none for independents'); }

// A No. 1 that opens 3-2 or worse with losses to unranked teams doesn't stay No. 1.
{ const { newLeague, currentSeason, simGames } = await import('../js/league.js'), { generatePoll } = await import('../js/polls.js'), M = newLeague(), z = currentSeason(M);
  simGames(z, g => g.week === 1); const [a, b] = z.polls[0].ranks.map(x => x.team), of = t => z.games.filter(g => g.week === 1 && (g.home === t || g.away === t));
  const set = (g, t, win) => { const h = (g.home === t) === win; g.homeR = h ? 5 : 1; g.awayR = h ? 1 : 5; };
  of(b).forEach(g => set(g, b, true)); of(a).filter(g => g.home !== b && g.away !== b).forEach((g, i) => set(g, a, i > 1));
  const now = generatePoll(z, 1).ranks.map(x => x.team); if (now[0] === a || !(now.indexOf(a) < 12 && now.includes(a))) throw new Error(`${a} is No. ${now.indexOf(a) + 1} after two bad losses`); console.log(`No. 1 with two bad losses falls to No. ${now.indexOf(a) + 1}`); }

// The championship's old name turns into the new one in every saved season; a name typed in Settings stays.
{ const { newLeague: make, migrateLeague: load, simGames: sim, currentSeason: cur } = await import('../js/league.js'), { wsLogo } = await import('../js/ws-logo.js');
  const N = make(), q = cur(N); assert.equal(q.settings.mcwsName, "Men's College Softball World Series"); sim(q, () => true, { autoLock: true });
  const now = JSON.stringify(N), old = JSON.parse(now.replaceAll('College Softball World Series', 'College World Series')); assert.ok(!JSON.stringify(old).includes('Softball World'));
  load(old); assert.ok(!JSON.stringify(old).includes('College World Series') && cur(old).post.champion === q.post.champion && cur(old).games.some(g => /^Men's College Softball World Series/.test(g.label || '')));
  assert.ok(/MCSWS|Softball/.test(wsLogo(q, { year: true })) && wsLogo(q, { size: 30 }).length < wsLogo(q).length);
  cur(old).settings.mcwsName = 'The Finals'; load(old); assert.ok(wsLogo(q, { title: 'Champs' }).includes('<title>Champs</title>')); assert.ok(cur(old).settings.mcwsName === 'The Finals' && wsLogo(cur(old)) === ''); console.log('series name and logo ok'); }
