// The player-driven offseason. Run with `node tests/offseason.test.mjs`
import assert from 'node:assert/strict';
import { newLeague, currentSeason, simGames, beginOffseason, syncOffseason, startNextSeason, addTeam, draftRemoveTeam, hireCoach, migrateLeague, afterChange, draftSchedule, syncRecruits } from '../js/league.js';
import { overall, current, rosterLevels, isPitcher, playerIndex, refreshTeam } from '../js/roster.js';
import { slim } from '../js/store.js';

const L = newLeague(), s = currentSeason(L), K = ['off', 'pit', 'def'];
simGames(s, () => true, { autoLock: true });
const d = beginOffseason(L);
let plan = syncOffseason(L);
const snap = p => JSON.stringify([p.rosters, p.levels, p.entries.map(e => [e.id, e.to])]);
assert.equal(snap(syncOffseason(L)), snap(plan), 'working it out again changes nothing');

// Ratings come only from the players.
const check = (rosters, teams) => { for (const [k, ros] of Object.entries(rosters)) { const lv = rosterLevels(ros); for (const x of K) assert.equal(teams[k][x], Math.min(99, Math.max(40, Math.round(lv[x]))), `${k} ${x} is its roster's level`); assert.ok(ros.players.length >= 25 && ros.players.length <= 28, `${k} has ${ros.players.length}`); assert.ok(ros.players.filter(isPitcher).length >= 8); } };
check(plan.rosters, d.teams);
const all = Object.values(plan.rosters).flatMap(r => r.players);
assert.equal(new Set(all.map(p => p.id)).size, all.length, 'nobody is on two teams');
assert.equal(new Set(all.map(p => p.name)).size, all.length, 'every name is different');

// Seniors leave; the portal moves the same people, with their classes and names.
const was = new Map(Object.entries(s.rosters).flatMap(([k, r]) => r.players.map(p => [p.id, { k, p }])));
for (const { p } of was.values()) if (p.cls === 4) assert.ok(!all.some(q => q.id === p.id), 'a senior graduated');
const moved = plan.entries.filter(e => e.to);
// Signing Day comes before the portal: nobody who just signed transfers, and
// late signees only take what the portal left.
{ const early = Object.values(plan.signees).flat().filter(x => !x.late), late = Object.values(plan.signees).flat().filter(x => x.late); assert.ok(early.length > 200 && late.length > 5 && late.length < 80, `${early.length} on Signing Day, ${late.length} late`); const ids = new Set(d.pool.map(p => p.id)); assert.ok(plan.entries.every(e => !ids.has(e.id))); }
assert.ok(moved.length > 40 && moved.length < 140, `${moved.length} transfers`);
for (const e of moved) { const q = plan.rosters[e.to].players.find(p => p.id === e.id); assert.ok(q && q.name === was.get(e.id).p.name && q.cls === was.get(e.id).p.cls + 1 && q.from === e.from); assert.ok(!plan.rosters[e.from].players.some(p => p.id === e.id)); }
const into = {}; for (const e of moved) into[e.to] = (into[e.to] || 0) + 1;
assert.ok(Object.values(into).every(n => n <= 3) && Object.keys(into).length > 25, 'transfers spread out');

// Development is realistic: most change a little, a few a lot, and both ways.
const ch = Object.values(plan.changes).map(c => c.to - c.from).sort((a, b) => a - b), q = p => ch[Math.floor(p * ch.length)];
assert.ok(q(0.5) >= 1 && q(0.5) <= 4, `median change ${q(0.5)}`);
assert.ok(q(0.05) >= -7 && q(0.05) <= -1 && q(0.95) <= 10 && q(0.95) >= 5, `5% ${q(0.05)}, 95% ${q(0.95)}`);
assert.ok(ch[0] >= -16 && ch[ch.length - 1] <= 16, `extremes ${ch[0]} to ${ch[ch.length - 1]}`);

// Results count: teams that beat expectations develop at least as well as
// teams that fell short.
// One season is mostly luck, so three are averaged.
{ const o = t => 0.4 * t.off + 0.4 * t.pit + 0.2 * t.def, m = l => l.reduce((n, x) => n + x[1], 0) / l.length;
  const gap = (se, pl) => { const by = Object.values(se.teams).map(t => [o(t) - o(t.base), pl.note[t.school].parts.development]).sort((a, b) => a[0] - b[0]); return m(by.slice(-15)) - m(by.slice(0, 15)); };
  const gaps = [gap(s, plan)]; for (let i = 0; i < 2; i++) { const X = newLeague(), x = currentSeason(X); simGames(x, () => true, { autoLock: true }); beginOffseason(X); gaps.push(gap(x, syncOffseason(X))); }
  assert.ok(gaps.reduce((a, b) => a + b, 0) / 3 > -0.3, `teams over expectations develop better: ${gaps.map(g => g.toFixed(1)).join(' ')}`); }

// Recruits: named people with stars and hometowns; better programs sign better ones.
assert.ok(d.pool.every(p => p.name && p.home && p.stars >= 2 && (p.pot >= overall(p) || p.gem === -1) && p.cls === 1));
const avg = l => l.reduce((a, b) => a + b, 0) / l.length, starOf = n => avg(d.pool.filter(p => p.stars === n).map(overall));
assert.ok(starOf(5) > starOf(4) && starOf(4) > starOf(3) && starOf(3) > starOf(2));
const order = Object.values(d.teams).sort((a, b) => b.dev.prestige - a.dev.prestige).map(t => t.school), rk = l => avg(l.map(k => plan.classes[k].rank));
assert.ok(rk(order.slice(0, 12)) < rk(order.slice(-12)) - 6, 'big programs recruit better');
assert.ok(d.pool.filter(p => p.stars >= 4).some(p => overall(p) < overall(d.pool.find(x => x.stars === 3))), 'scouts miss sometimes');

// The commissioner's calls.
const e0 = moved[0], star = d.pool[0], weak = order.filter(k => k !== 'Bemidji State' && k !== e0.from).pop(), before = { ...d.teams[weak] };
d.calls.portal[e0.id] = ''; d.calls.sign[star.id] = weak;
const mover = plan.rosters.Texas.players.find(p => plan.changes[p.id] && !p.from && p.id !== e0.id); d.calls.portal[mover.id] = 'Iowa';
plan = syncOffseason(L);
assert.ok(plan.rosters[e0.from].players.some(p => p.id === e0.id), 'he stays'); assert.ok(plan.rosters[weak].players.some(p => p.id === star.id), 'the top recruit signs where he was sent');
assert.ok(plan.rosters.Iowa.players.some(p => p.id === mover.id && p.from === 'Texas'));
check(plan.rosters, d.teams);
assert.ok(K.some(k => d.teams[weak][k] >= before[k]));

// Coaches matter: the same roster develops better under a better coach.
{ const t = d.teams[weak], id = t.coachId, dev = () => avg(Object.keys(plan.changes).filter(i => was.get(i).k === weak).map(i => plan.changes[i].to));
  const a = dev(); t.dev.coach0 = null; hireCoach(d.teams, weak, null); plan = syncOffseason(L); const b = dev();
  assert.ok(d.teams[weak].dev.coach < 0); hireCoach(d.teams, weak, id); t.dev.coach0 = id; plan = syncOffseason(L); assert.equal(dev(), a); assert.notEqual(a, b); }

// A new school brings upperclassmen for the ratings it was given and recruits
// its freshmen like everybody else; a school that leaves sends its players to
// the portal. The class everyone followed all season stays, with more recruits if they're needed.
d.step = 3; const oldPool = d.pool.length;
addTeam(L, d.teams, { school: 'Auburn', conference: 'Sun Belt', coachName: 'New Guy', off: 74, pit: 61, def: 68 }); const sent = plan.rosters.UCLA.players.find(p => plan.changes[p.id] && !p.from && p.id !== e0.id); d.calls.portal[sent.id] = 'Bemidji State';
draftRemoveTeam(L, 'Bemidji State');
plan = syncOffseason(L); syncOffseason(L);
assert.ok(!plan.entries.find(e => e.id === sent.id)?.override, 'a call to a school that left no longer counts'); delete d.calls.portal[sent.id]; plan = syncOffseason(L);
assert.ok(d.step === 1 && d.calls.sign[star.id] === weak && d.pool.some(p => p.id === star.id), 'back to step 1, with the same recruits and calls'); assert.ok(d.pool.length >= oldPool && d.pool.every((p, i) => p.nat === i + 1), 'and more recruits if they are needed');
assert.ok(Math.abs(d.teams.Auburn.off - 74) <= 3 && Math.abs(d.teams.Auburn.pit - 61) <= 4, `Auburn ${d.teams.Auburn.off} / ${d.teams.Auburn.pit}`); check(plan.rosters, d.teams);
assert.ok(plan.signees.Auburn.filter(x => x.p.stars > 1).length >= 3 && plan.classes.Auburn && plan.rosters.Auburn.players.filter(p => p.cls === 1 && !p.early).every(p => plan.signees.Auburn.some(x => x.id === p.id)), 'Auburn recruits');
// A conference move changes nothing about who signs.
{ const pool = d.pool, was = snap(plan); d.step = 5; d.teams.Houston.conference = 'Big 12'; plan = syncOffseason(L); assert.ok(d.pool === pool && d.step === 5 && snap(plan) === was); d.step = 1; }
d.calls.sign[d.pool[0].id] = weak; plan = syncOffseason(L); const star2 = d.pool[0];
assert.ok(plan.entries.filter(e => e.from === 'Bemidji State').length > 10 && !plan.rosters['Bemidji State']);

// Saving mid-offseason and starting the season give the same rosters.
const back = JSON.parse(slim(L)); assert.ok(back.draft.pool.length && back.draft.calls.sign[star2.id] === weak && back.draft.scoutedFor);
const games = l => JSON.stringify(l.filter(g => g.type === 'regular').map(g => [g.week, g.day, g.home, g.away, g.series, g.label]));
const plain = games(draftSchedule(L)); d.scheduleSeed = 12345; const preview = games(draftSchedule(L)); assert.notEqual(plain, preview, 'shuffling draws a new schedule');
const want = JSON.stringify(plan.rosters), s2 = startNextSeason(L);
assert.equal(games(s2.games), preview, 'the schedule is the one previewed'); assert.equal(JSON.stringify(s2.rosters), want); check(s2.rosters, s2.teams);
assert.ok(!L.draft && Object.values(s2.teams).every(t => !t.dev && !t.units && !t.given));
assert.ok(s2.recruiting.portal.every(e => playerIndex(s2).has(e.id)) && s2.recruiting.signees[weak].includes(star2.id));

// Editing a player moves his team's ratings.
{ const ros = s2.rosters.Texas, b4 = rosterLevels(ros), off = s2.teams.Texas.off, best = ros.players.filter(p => !isPitcher(p)).sort((a, b) => b.con + b.pow + b.eye - a.con - a.pow - a.eye).slice(0, 3);
  for (const p of best) for (const k of ['con', 'pow', 'eye']) p[k] -= 30; refreshTeam(s2, 'Texas', b4); afterChange(s2); assert.ok(s2.teams.Texas.off < off, `Texas OFF ${off} -> ${s2.teams.Texas.off}`); }

// An offseason saved by the old version (rating points, class units) is picked up.
{ const M = newLeague(), m = currentSeason(M); simGames(m, () => true, { autoLock: true });
  const teams = JSON.parse(JSON.stringify(m.teams)); for (const t of Object.values(teams)) { t.units = []; t.dev = { pts: 3, start: {}, prev: { off: t.off, pit: t.pit, def: t.def }, coach0: t.coachId }; t.off += 3; }
  teams.Houston.conference = 'Big 12'; M.draft = { year: 2017, teams, removed: {}, moves: [], recruit: { stars: {}, portal: {} }, plan: {} };
  migrateLeague(M); const od = beginOffseason(M); assert.ok(od.pool.length && !od.recruit); const n = startNextSeason(M); assert.equal(n.teams.Houston.conference, 'Big 12'); check(n.rosters, n.teams); }

// Eight full seasons: talent neither drifts nor bunches up, and teams rise and fall.
{ const M = newLeague(), o = t => 0.4 * t.off + 0.4 * t.pit + 0.2 * t.def; const sds = []; let sd = 0, m = 0;
  for (let y = 0; y < 8; y++) { simGames(currentSeason(M), () => true, { autoLock: true }); const n = startNextSeason(M), v = Object.values(n.teams).map(o); m = avg(v); sd = Math.sqrt(avg(v.map(x => (x - m) ** 2))); assert.ok(m > 66 && m < 75, `${n.year}: average ${m.toFixed(1)}`); assert.ok(sd > 4.5, `${n.year}: spread ${sd.toFixed(1)}`); if (y > 1) sds.push(sd); }
  assert.ok(avg(sds) > 5.2 && avg(sds) < 7.8, `average spread ${avg(sds).toFixed(1)}`); }

// Hometowns and international players.
{ const { STATE_WEIGHT, COUNTRIES, canadaPoint } = await import('../js/hotbeds.js'), { WORLD } = await import('../js/names-world.js'), { cityPoint } = await import('../js/geo.js');
  const M = newLeague(), P = Object.values(currentSeason(M).rosters).flatMap(r => r.players); let n = 0, all = 0, jpn = 0, can = 0;
  const look = l => { for (const p of l) { assert.ok(p.home, `${p.name} has a hometown`); all++; if (!p.country) { assert.ok(STATE_WEIGHT[p.home.split(', ').pop()], p.home); assert.ok(cityPoint(p.home), p.home); continue; }
    n++; if (p.country === 'JPN') jpn++; if (p.country === 'CAN') { can++; assert.ok(canadaPoint(p.home), p.home); } const c = WORLD[p.country]; assert.ok(COUNTRIES[p.country]); assert.ok(c.first.some(f => p.name.startsWith(f + ' ') && c.last.includes(p.name.slice(f.length + 1))), `${p.name} is a ${p.country} name`); } };
  look(P); for (let y = 0; y < 3; y++) { simGames(currentSeason(M), () => true, { autoLock: true }); look(beginOffseason(M).pool); startNextSeason(M); }
  assert.ok(can / all > 0.02 && can / all < 0.042, `${can} of ${all} Canadian`); assert.ok((n - can) / all > 0.02 && (n - can) / all < 0.05, `${n - can} of ${all} from everywhere else`); assert.ok(jpn < (n - can) * 0.12, `${jpn} from Japan`);

  // The league's record book.
  const { leagueBook } = await import('../js/teambook.js'), { BAT } = await import('../js/game.js'), b = leagueBook(M);
  assert.equal(b.seasons, 3); for (const k of ['game', 'season', 'career']) for (const s of ['bat', 'pit']) for (const [c, rows] of b[k][s]) assert.ok(rows.length <= 10 && (rows.length === 10 || k === 'career' || c[0] === 't'), `${k} ${c[1]} ${rows.length}`);
  const seasons = Object.values(M.seasons), hits = seasons.flatMap(s => s.games).filter(g => g.box).flatMap(g => [...g.box.home.bat, ...g.box.away.bat].map(x => x[BAT.H]));
  assert.equal(b.game.bat.find(x => x[0][0] === 'h')[1][0].v, Math.max(...hits), 'most hits in a game');
  // Redshirts: same class a year later, inside the limits, once in a career.
  { const { canRedshirt, REDSHIRT } = await import('../js/offseason.js'), { seasonStats } = await import('../js/stats.js'), { offseasonPlan } = await import('../js/league.js'), yy = Object.keys(M.seasons).map(Number); let total = 0, again = 0;
    for (const y of yy.slice(1)) { const now = playerIndex(M.seasons[y]), was = M.seasons[y - 1], st = seasonStats(was), old = playerIndex(was), team = {};
      for (const [id, e] of now) { const o = old.get(id); if (!o) { assert.ok(!e.p.rs); continue; }
        if (e.p.rs === y - 1) { total++; assert.ok(canRedshirt(o.p, st)); assert.equal(e.p.cls, o.p.cls); assert.equal(e.school, o.school, 'he stays'); team[e.school] = (team[e.school] || 0) + 1; } else { assert.equal(e.p.cls, o.p.cls + 1); if (o.p.rs) { again++; assert.equal(e.p.rs, o.p.rs, 'kept for his career'); } } }
      assert.ok(Object.values(team).every(n => n <= REDSHIRT.team)); }
    assert.ok(total / (yy.length - 1) > 12 && total / (yy.length - 1) < 48, `${total} redshirts in ${yy.length - 1} offseasons`); assert.ok(again > 5);
    // The commissioner's say, and the switch.
    const Z = structuredClone(M); simGames(currentSeason(Z), () => true, { autoLock: true }); beginOffseason(Z); let p = offseasonPlan(Z); const [school, x] = Object.entries(p.redshirts).find(([, v]) => v.picked.length && v.pool.length > v.picked.length + 1), others = x.pool.filter(id => !x.picked.includes(id));
    Z.draft.calls.redshirt = { [x.picked[0]]: false, [others[0]]: true }; p = syncOffseason(Z); assert.ok(!p.redshirts[school].picked.includes(x.picked[0]) && p.redshirts[school].picked.includes(others[0])); assert.equal(p.rosters[school].players.find(q => q.id === others[0]).rs, Z.currentYear);
    Z.draft.calls.redshirt = Object.fromEntries(x.pool.map(id => [id, true])); p = syncOffseason(Z); assert.equal(p.redshirts[school].picked.length, REDSHIRT.team, 'never more than the limit');
    currentSeason(Z).settings.redshirts = false; p = syncOffseason(Z); assert.ok(Object.values(p.rosters).every(r => r.players.every(q => q.rs !== Z.currentYear))); }
  // Ratings move because one team did better than another, never the whole league at once.
  for (const se of Object.values(M.seasons)) for (const k of ['off', 'pit', 'def']) { const T = Object.values(se.teams), d = T.reduce((n, t) => n + t[k] - t.base[k], 0) / T.length; assert.ok(Math.abs(d) < 0.35, `${se.year} ${k} moved ${d.toFixed(2)}`); }
  // Previous schools: this year's transfers, and earlier ones who are still around.
  const { previousSchools } = await import('../js/roster.js'), y1 = M.currentYear, ys = Object.keys(M.seasons).map(Number); let fresh = 0, older = 0;
  for (const [school, ros] of Object.entries(M.seasons[y1].rosters)) for (const p of ros.players) {
    const l = previousSchools(M, y1, p.id), was = ys.map(y => playerIndex(M.seasons[y]).get(p.id)?.school).filter(Boolean);
    assert.equal(l.length, was.filter((x, i) => i && x !== was[i - 1]).length); if (l.length) assert.ok(l[0] !== school);
    if (p.from) { fresh++; assert.equal(l[0], p.from); } else if (l.length) older++;
  }
  assert.ok(fresh > 20 && older > 5, `${fresh} new transfers, ${older} from earlier years`); assert.ok([...playerIndex(M.seasons[ys[0]]).keys()].every(id => !previousSchools(M, ys[0], id).length));
  // Career totals add every season at every school.
  const top = b.career.bat.find(x => x[0][0] === 'hr')[1][0], hrs = seasons.flatMap(s => s.games).filter(g => g.box).flatMap(g => [...g.box.home.bat, ...g.box.away.bat].filter(x => g.box.ids[x[0]] === top.id)).reduce((t, x) => t + x[BAT.HR], 0);
  assert.equal(top.line.hr, hrs, 'career home runs'); assert.ok(b.career.bat.concat(b.career.pit).some(([, rows]) => rows.some(x => x.teams.length > 1)), 'some leaders played for two schools'); }
console.log(`offseason ok: ${moved.length} transfers, ${d.pool.length} recruits, player change ${q(0.05)} / ${q(0.5)} / ${q(0.95)}`);

// Coaches' ratings and assistants.
{ const { hireAide, aideCandidate, coachShortlist, setSkill, syncStaffs, syncRecruits, simResult } = await import('../js/league.js'), C = await import('../js/coaching.js');
  const M = newLeague(), s0 = currentSeason(M), rated = l => Object.values(l.coaches).every(c => C.SKILL_KEYS.every(k => c.skills[k] >= 5 && c.skills[k] <= 99));
  assert.ok(rated(M) && s0.rated && Object.values(s0.iq).some(x => x > 0.2) && Object.values(s0.iq).some(x => x < -0.1));
  const aides = T => Object.values(T).flatMap(t => Object.values(t.aides)); assert.equal(new Set(aides(s0.teams).map(a => a.name)).size, Object.keys(s0.teams).length * 2, 'two assistants each, every name different');
  const once0 = JSON.stringify(M), once = JSON.stringify([M.coaches, s0.teams]); syncStaffs(M); assert.equal(JSON.stringify([M.coaches, s0.teams]), once, 'nothing already there changes');
  // Recruiting is won during the season: great recruiters lead for more of the top 100.
  const lists = v => { const X = JSON.parse(once0), x = currentSeason(X); for (const [i, t] of Object.values(x.teams).entries()) if (i % 4 === 0) setSkill(X, t.coachId, 'rec', v); delete x.recruits; syncRecruits(X); const R = x.recruits, mine = new Set(R.schools.filter(k => Object.keys(x.teams).indexOf(k) % 4 === 0)); return R.pool.slice(0, 100).filter(p => mine.has(R.schools[R.cards[p.id].l[0]?.[0]])).length; };
  const top = lists(90), low = lists(10); assert.ok(top > low * 1.4, `first on ${top} of the top 100's lists with great recruiters, ${low} with poor ones`);
  simGames(s0, () => true, { autoLock: true }); const who = Object.fromEntries(Object.values(s0.teams).map(t => [t.school, t.coachId])); beginOffseason(M); let D = M.draft; assert.ok(D.rated);
  // Development and recruiting ratings do what they say.
  const mid = Object.values(D.teams).sort((a, b) => a.dev.prestige - b.dev.prestige)[Math.floor(Object.keys(D.teams).length / 2)], id = mid.coachId, sk = { ...M.coaches[id].skills };
  const got = () => { const pl = syncOffseason(M), l = s0.rosters[mid.school].players.filter(p => pl.changes[p.id]).map(p => pl.changes[p.id].to - pl.changes[p.id].from); return [l.reduce((a, b) => a + b, 0) / l.length, pl.classes[mid.school].rank]; };
  setSkill(M, id, 'dev', 95); const hi = got(); setSkill(M, id, 'dev', 8); const lo = got();
  assert.ok(hi[0] > lo[0] + 1, `development ${hi[0].toFixed(1)} vs ${lo[0].toFixed(1)}`); M.coaches[id].skills = sk; syncOffseason(M);
  // Assistants from better programs look better, and lean toward their boss.
  const o = (team, boss) => C.aideOutlook(M, { team, years: 3, boss }); assert.ok(o(85).base > o(50).base + 8 && o(50).base > o(20).base + 6);
  M.coaches.zz = { id: 'zz', name: 'Boss', skills: { dev: 50, rec: 90, mgr: 50 } }; assert.ok(o(50, 'zz').mean.rec > o(50, 'zz').mean.dev + 10 && o(50, 'zz').like === 'rec'); delete M.coaches.zz;
  // Former players join the pool, their own school's first.
  const old = C.formerPlayers(M, D.year); assert.ok(old.length > 100 && old.every(x => x.grad === s0.year)); const pool = C.aidePool(M, mid.school, 'p', D.year); assert.ok(pool.some(x => x.pid) && pool.some(x => !x.pid) && new Set(pool.map(x => x.name)).size === pool.length);
  for (const sc of Object.keys(D.teams)) for (const k of ['p', 'h']) for (const x of C.aidePool(M, sc, k, D.year)) if (x.pid) assert.equal(old.find(q => q.pid === x.pid).role, k);
  const player = pool.find(x => x.pid); mid.aides.p = { ...player };
  // Hiring one: he brings his name and his past, and his old school finds someone new.
  const other = Object.values(D.teams).find(t => t.school !== mid.school), cand = aideCandidate(M, mid.school, 'p'), nid = hireAide(M, other.school, cand), c = M.coaches[nid];
  assert.ok(other.coachId === nid && c.name === player.name && c.pid === player.pid && c.under === id && C.SKILL_KEYS.every(k => Math.abs(c.skills[k] - cand.mean[k]) < 40) && mid.aides.p.name !== player.name);
  assert.ok(coachShortlist(M, other.school).some(x => x.kind === 'aide') && coachShortlist(M, other.school).some(x => x.own));
  const n = startNextSeason(M); for (const t of Object.values(n.teams)) if (who[t.school] && t.school !== other.school) assert.equal(t.coachId, who[t.school], 'only the commissioner moves coaches');
  const moved = Object.values(M.coaches).filter(x => x.log?.[n.year] && C.SKILL_KEYS.some(k => x.log[n.year][k] !== x.log[s0.year][k])); assert.ok(moved.length > 30 && moved.every(x => C.SKILL_KEYS.every(k => Math.abs(x.log[n.year][k] - x.log[s0.year][k]) <= 6.1)));
  assert.ok(rated(M) && aides(n.teams).every(a => a.name));
  // A dynasty from before ratings: its coaches are rated on what they did, and the season under way isn't touched.
  const Q = JSON.parse(JSON.stringify(M)), q = Q.seasons[n.year]; for (const x of Object.values(Q.coaches)) { delete x.skills; delete x.log; } for (const se of Object.values(Q.seasons)) { delete se.rated; delete se.iq; for (const t of Object.values(se.teams)) delete t.aides; }
  const race = JSON.stringify(q.recruits); migrateLeague(Q); assert.ok(rated(Q) && !q.iq && JSON.stringify(q.recruits) === race && aides(q.teams).length === Object.keys(q.teams).length * 2);
  // A better manager wins a bit more with the same team, and only a bit.
  const g = n.games.find(x => x.type === 'regular'), A = n.teams[g.home], B = n.teams[g.away]; Object.assign(B, { off: A.off, pit: A.pit, def: A.def }); const N = 3000; let w = 0;
  for (let i = 0; i < N; i++) { const up = i % 2; n.iq[g.home] = up ? 0.8 : -0.48; n.iq[g.away] = up ? -0.48 : 0.8; const x = simResult(n, { ...g, neutral: true, id: 9e5 }, i + 1); w += (x.home.R > x.away.R) === !!up; }
  console.log(`a great manager against a poor one, same teams: ${(w / N * 100).toFixed(1)}%`); assert.ok(w / N > 0.515 && w / N < 0.61); console.log('coaching ok'); }

// Transfers keep playing: most regulars who change schools have a job at the next one, and most
// players who leave to play more get to. And a new school's first players sat out the year before.
{
  const { seasonStats } = await import('../js/stats.js'), { classOf } = await import('../js/roster.js'), { signedEarly } = await import('../js/offseason.js');
  const M = newLeague(); let kept = 0, regulars = 0, got = 0, benched = 0, early = null;
  const plays = (st, p, s) => { const T = st.teams[s]; return p.pos === 'P' ? (st.pit[p.id]?.outs || 0) > T.pit.outs * 0.17 : (st.bat[p.id]?.gs || 0) > T.g * 0.45; };
  for (let y = 0; y < 4; y++) {
    const a = currentSeason(M); simGames(a, () => true, { autoLock: true }); beginOffseason(M);
    if (y === 0) { addTeam(M, M.draft.teams, { school: 'Brand New', city: 'Dayton, Ohio', conference: Object.values(M.draft.teams)[0].conference, off: 68, pit: 68, def: 68 }); syncOffseason(M); }
    const b = startNextSeason(M);
    if (y === 0) {
      const L0 = b.rosters['Brand New'].players; early = L0.filter(p => p.early);
      assert.ok(early.length >= 14 && early.every(p => p.rs === b.year - 1 && /^R-/.test(classOf(p)) && p.pot >= 30), 'signed while the school was being built');
      assert.ok(L0.filter(p => !p.early && !p.from).every(p => p.cls === 1 && !p.rs), 'and true freshmen, besides any transfers');
      assert.ok(L0.every(p => p.cls < 4 || p.from), 'no seniors, bar a transfer');
      assert.ok(Object.entries(b.rosters).every(([s, r]) => s === 'Brand New' || !r.players.some(p => p.early)), 'only at a new school');
    }
    simGames(b, () => true, { autoLock: true });
    const sa = seasonStats(a), sb = seasonStats(b);
    for (const e of b.recruiting.portal) { const p = a.rosters[e.from].players.find(q => q.id === e.id), now = plays(sb, p, e.to); if (plays(sa, p, e.from)) { regulars++; kept += now; } else { benched++; got += now; } }
  }
  assert.ok(kept / regulars > 0.72 && kept < regulars, `regulars who still play: ${kept} of ${regulars}`); assert.ok(got / benched > 0.72, `bench players who get to play: ${got} of ${benched}`);
  // Nobody is redshirted twice, and with redshirts off there are still no seniors.
  const group = [2, 3, 4, 4, 4, 1].map((cls, i) => ({ id: `t${i}`, cls, pos: 'LF', con: 60, pow: 60, eye: 60, fld: 60 })); group[0].rs = 2015;
  { const moved = { id: 'tr', cls: 4, pos: 'LF', con: 60, pow: 60, eye: 60, fld: 60, from: 'UCLA' }; signedEarly([moved], 2017); assert.ok(moved.cls === 4 && !moved.rs && !moved.early, 'a transfer played last season'); }
  const off = structuredClone(group); signedEarly(group, 2017); assert.deepEqual(group.map(p => [p.cls, p.rs]), [[2, 2015], [2, 2016], [3, 2016], [3, 2016], [3, 2016], [1, undefined]]);
  signedEarly(off, 2017, false); assert.deepEqual(off.map(p => [p.cls, p.rs, p.early]), [[2, 2015, undefined], [3, undefined, undefined], [3, undefined, undefined], [3, undefined, undefined], [3, undefined, undefined], [1, undefined, undefined]]);
  // Added during a season, a school gets the same; in the dynasty's first season nobody does.
  const se = currentSeason(M); addTeam(M, se.teams, { school: 'Midyear', city: 'Akron, Ohio', conference: Object.values(se.teams)[0].conference }); assert.ok(se.rosters.Midyear.players.filter(p => p.cls > 1 || p.early).every(p => p.early));
  assert.ok(se.rosters.Midyear.players.every(p => p.cls < 4));
  // A season that began with those seniors left as seniors: they become juniors once, and
  // recruits who took their spots look again, except where the commissioner sent them.
  {
    const { sendRecruit } = await import('../js/recruiting.js'), { openSpots } = await import('../js/offseason.js');
    M.seasons[se.year - 1].teams.Midyear = undefined; delete M.seasons[se.year - 1].teams.Midyear;
    const own = se.rosters.Midyear.players.filter(p => p.early && p.cls === 3); for (const p of own) p.cls = 4; se.early = true; syncRecruits(M);
    const R = se.recruits, i = R.schools.indexOf('Midyear'), used = new Set(), picks = [];
    for (const p of own) { const q = R.pool.find(q => q.pos === p.pos && !used.has(q.id) && R.cards[q.id].c === undefined); if (q) { used.add(q.id); picks.push(q.id); } }
    assert.ok(R.w > 0 && picks.length >= 2); sendRecruit(se, picks[0], 'Midyear'); for (const id of picks.slice(1)) Object.assign(R.cards[id], { c: i, cw: R.w, l: [[i, 100]] });
    migrateLeague(M); assert.ok(own.every(p => p.cls === 3)); assert.equal(R.cards[picks[0]].c, i, 'the commissioner\'s call stays');
    const left = openSpots(se.rosters.Midyear.players.filter(p => p.cls < 4)), still = picks.slice(1).filter(id => R.cards[id].c === i); assert.ok(still.length <= left.length && still.length < picks.length - 1, 'no more commitments than spots');
    const was = JSON.stringify([se.rosters.Midyear, R.cards]); migrateLeague(M); assert.equal(JSON.stringify([se.rosters.Midyear, R.cards]), was, 'only once');
  }
  const Z = newLeague(), z = currentSeason(Z); addTeam(Z, z.teams, { school: 'First Year', city: 'Akron, Ohio', conference: Object.values(z.teams)[0].conference }); assert.ok(!z.rosters['First Year'].players.some(p => p.early));
  console.log(`transfers: ${kept} of ${regulars} regulars still play, ${got} of ${benched} from the bench get to`);
}
