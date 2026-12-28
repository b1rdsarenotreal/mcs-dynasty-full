// Recruiting during the season. Run with `node tests/recruiting.test.mjs`
import assert from 'node:assert/strict';
import { importGuests, clearGuests, newLeague, currentSeason, simGames, syncRecruits, beginOffseason, offseasonPlan, syncOffseason, startNextSeason, addTeam, renameTeam, migrateLeague, hireCoach, clearResult } from '../js/league.js';
import { classesSoFar, roomFor, sendRecruit, weeksDone, lastWeek, SIGNING_DAY, HISTORY, wants, wantLevel } from '../js/recruiting.js';
import { openSpots, ceiling, recruitValue } from '../js/offseason.js';
import { playerIndex, overall } from '../js/roster.js';
import { slim } from '../js/store.js';

const L = newLeague(), s = currentSeason(L), R = s.recruits, card = p => R.cards[p.id], done = () => R.pool.filter(p => card(p).c !== undefined);
const week = w => { simGames(s, g => g.week <= w && g.type === 'regular'); syncRecruits(L); };
// The class is out before the first game, and nobody has decided.
assert.ok(R.year === s.year + 1 && R.w === 0 && R.pool.length > 250 && !done().length);
assert.ok(R.pool.every((p, i) => p.nat === i + 1 && p.home && p.cls === 1 && (card(p).l.length || p.nat > 150)), 'ranked, with early favorites');
assert.ok(R.pool.every(p => { const n = card(p).l.reduce((k, x) => k + x[1], 0); return n <= 104 && card(p).l.every(([, v], i, l) => !i || v <= l[i - 1][1]); }), 'odds add up, best first');
assert.ok(R.pool.every(p => Object.values(wants(p.id)).every(x => wantLevel(x) >= 1 && wantLevel(x) <= 5)));

// The scouts miss badly on a few, both ways, and only the ranges anyone sees are the scouts' idea.
const gems = R.pool.filter(p => p.gem === 1), busts = R.pool.filter(p => p.gem === -1);
assert.ok(gems.length >= 3 && gems.length <= 6 && busts.length >= 2 && busts.length <= 6, `${gems.length} gems, ${busts.length} busts`);
assert.ok(gems.every(p => p.stars <= 3 && p.pot >= 87 && p.see <= 83 && ceiling(p)[1] <= 93) && busts.every(p => p.stars >= 4 && p.pot <= overall(p) && ceiling(p)[1] > p.pot));
assert.ok(R.pool.every(p => { const [lo, hi] = ceiling(p); return lo >= Math.min(98, overall(p)) - 1 && hi > lo && hi - lo <= 15 && hi <= 99; }), 'a range, never below what he is now');
assert.ok(gems.every(p => recruitValue(p) === recruitValue({ ...p, pot: p.see })), 'class rankings go by the scouts');
{ const one = { ...R.pool[60] }, wide = c => { const [lo, hi] = ceiling({ ...one, cls: c }); return hi - lo; }; assert.ok(wide(1) >= wide(2) && wide(2) >= wide(3) && ceiling({ ...one, cls: 4 }) === null, 'narrower every year'); }

// Never more commitments than spots, at any position.
const stay = t => (s.rosters[t].players || []).filter(p => p.cls < 4);
const fits = () => { for (const x of classesSoFar(s)) { const free = [...x.spots]; for (const p of x.list) { const i = free.indexOf(p.pos); assert.ok(i >= 0, `${x.school} has no spot for ${p.name} (${p.pos})`); free.splice(i, 1); } } };
const sizes = []; let before = new Map();
for (let w = 1; w <= 12; w++) {
  week(w); assert.equal(R.w, w); fits(); sizes.push(done().length);
  // A commitment holds unless there's news about it.
  for (const [id, c] of before) if (R.cards[id].c !== c) assert.ok(R.news.some(x => x.id === id && x.w === w && ['flip', 'open'].includes(x.k)), 'nobody moves quietly');
  before = new Map(done().map(p => [p.id, card(p).c]));
}
assert.ok(sizes[2] < 40 && sizes[11] > R.pool.length * 0.4 && sizes[11] < R.pool.length * 0.72, `commitments by week ${sizes}`);
// Nothing already worked out changes: not by asking again, and not by clearing an old result.
{ const was = JSON.stringify(R), g = s.games.find(x => x.week === 5); syncRecruits(L); clearResult(g); syncRecruits(L); assert.equal(JSON.stringify(R), was); simGames(s, x => x.id === g.id); syncRecruits(L); assert.equal(JSON.stringify(R), was); }
const kinds = k => R.news.filter(x => x.k === k);
assert.ok(kinds('visit').length > 60 && kinds('visit').every(x => s.games.some(g => g.week === x.w && g.home === R.schools[x.s])), 'visits are on home weekends');
for (const p of R.pool.slice(0, HISTORY)) assert.equal(card(p).h.length, (card(p).cw ?? 12) + 1, 'his list every week until he commits');
assert.ok(R.pool.filter(p => card(p).n < 8).every((p, i) => card(p).l.length <= 8));

// The commissioner sends one somewhere, changes his mind, and sends him again.
const free = R.pool.find(p => card(p).c === undefined && p.stars >= 4), rooms = roomFor(s, free), to = rooms[rooms.length - 1];
assert.ok(rooms.length > 3); sendRecruit(s, free.id, to); assert.equal(R.schools[card(free).c], to); sendRecruit(s, free.id, ''); assert.equal(card(free).c, undefined); sendRecruit(s, free.id, to); fits();
// Renaming a school keeps its class.
{ const x = classesSoFar(s).find(c => c.school !== to && c.list.length), n = x.list.length; renameTeam(L, s, x.school, 'Test State'); assert.equal(classesSoFar(s).find(c => c.school === 'Test State').list.length, n); renameTeam(L, s, 'Test State', x.school); }
const back = JSON.parse(slim(L)); assert.deepEqual(back.seasons[s.year].recruits, JSON.parse(JSON.stringify(R)), 'saved with the season');

// Signing Day: commitments sign where they said, except a few.
simGames(s, () => true, { autoLock: true }); beginOffseason(L); assert.equal(R.w, lastWeek(s)); assert.equal(weeksDone(s), R.w); fits();
const where = p => Object.fromEntries(Object.entries(p.signees).flatMap(([t, l]) => l.map(x => [x.id, t]))), had = done().filter(p => !card(p).f);
let plan = offseasonPlan(L), at = where(plan); const kept = had.filter(p => at[p.id] === R.schools[card(p).c]).length;
assert.equal(at[free.id], to, 'sent there during the season, signs there');
assert.ok(kept / had.length > 0.93, `${kept} of ${had.length} commitments sign`);
assert.ok(L.draft.pool.every((p, i) => p.id === R.pool[i].id), 'the same class');
assert.ok(R.pool.slice(0, 60).filter(p => at[p.id]).length >= 58, 'the best recruits all sign');
// Fire a coach who has a class coming, and some of it goes elsewhere.
{ const by = Object.values(L.draft.teams).map(t => [t, had.filter(p => R.schools[card(p).c] === t.school)]).sort((a, b) => b[1].length - a[1].length).slice(0, 8); let lost = 0, all = 0; const ids = by.map(([t]) => t.coachId);
  for (const [t] of by) hireCoach(L.draft.teams, t.school, null); plan = syncOffseason(L); at = where(plan); for (const [t, l] of by) for (const p of l) { all++; if (at[p.id] !== t.school) lost++; }
  assert.ok(lost / all > 0.03 && lost / all < 0.5, `${lost} of ${all} leave when the coach does`); assert.ok(Object.values(plan.signees).flat().some(x => x.flip)); by.forEach(([t], i) => hireCoach(L.draft.teams, t.school, ids[i])); }
// Next year: a new class, and this one is kept short. The gems and busts are on rosters now.
const n = startNextSeason(L); assert.ok(n.recruits.pool.length && n.recruits.year === n.year + 1 && n.recruits.w === 0);
assert.ok(s.recruits.done && !s.recruits.pool && s.recruits.top.length === 100 && JSON.stringify(s.recruits).length < 30000);
assert.ok(s.recruits.top.filter(x => x.to).every(x => playerIndex(n).get(x.id)?.school === x.to || n.recruiting.portal.some(e => e.id === x.id)));
assert.ok([...playerIndex(n).values()].every(e => e.p.scout === undefined));
assert.ok([...playerIndex(n).values()].filter(e => e.p.gem).length >= 5);
{ const names = new Set([...playerIndex(n).values()].map(e => e.p.name)); assert.ok(n.recruits.pool.every(p => !names.has(p.name))); }

// A dynasty from before this: a season under way catches up, an offseason under way is left alone.
{ const M = newLeague(), m = currentSeason(M); simGames(m, g => g.week <= 6 && g.type === 'regular'); for (const p of m.recruits.pool) if (p.gem) { p.pot = p.see; delete p.gem; delete p.see; } delete m.recruits.missed; syncRecruits(M); { const g = m.recruits.pool.filter(p => p.gem).length; assert.ok(g >= 5, 'a class scouted before gems gets some'); syncRecruits(M); assert.equal(m.recruits.pool.filter(p => p.gem).length, g, 'once'); } delete m.recruits; migrateLeague(M); syncRecruits(M); assert.equal(m.recruits.w, 6); assert.ok(Object.values(m.recruits.cards).some(c => c.c !== undefined));
  // A school that joins during the season recruits too.
  const n0 = m.recruits.pool.length; addTeam(M, m.teams, { school: 'Auburn', conference: 'Sun Belt', coachName: 'New Guy', off: 74, pit: 70, def: 70 }); syncRecruits(M); assert.ok(m.recruits.schools.includes('Auburn') && m.recruits.pool.length >= n0 && m.recruits.pool.every((p, i) => p.nat === i + 1 && m.recruits.cards[p.id]));
  const O = newLeague(), o = currentSeason(O); simGames(o, () => true, { autoLock: true }); delete o.recruits; O.draft = undefined; delete O.draft;
  O.draft = { year: o.year + 1, teams: structuredClone(o.teams), removed: {}, moves: [], step: 3, calls: { portal: {}, sign: {}, redshirt: {} }, pool: null }; for (const t of Object.values(O.draft.teams)) t.dev = { prev: { off: t.off, pit: t.pit, def: t.def }, coach0: t.coachId };
  assert.equal(syncRecruits(O), 0); assert.ok(!o.recruits); beginOffseason(O); assert.ok(offseasonPlan(O).signees && !o.recruits); startNextSeason(O); assert.ok(currentSeason(O).recruits.pool); }

// The owner's own list of recruits. Every name here is made up.
{ const M = newLeague(), m = currentSeason(M), y = m.year + 1, key = () => JSON.stringify(m.recruits), before = key(), n0 = m.recruits.pool.length;
  const mk = (name, o = {}) => ({ name, country: 'USA', pos: 'CF', bats: 'L', throws: 'R', year: y, grade: 50, ...o });
  const file = { kind: 'mcs-recruits', players: [mk('Testy Ace', { pos: 'P', grade: 76, country: 'AUS', from: 'Australia', shape: { stf: 7, ctl: -6 } }), mk('Testy Twoway', { pos: 'P', hit: 60 }), mk('Testy Weak', { grade: 25 }), mk('Testy Maple', { grade: 22, country: 'CAN', pos: 'C' }), mk('Testy Weak', { grade: 70 }), mk('Testy Later', { year: y + 1 }), mk('Testy Past', { year: y - 1 }), mk('<b>Testy Tag</b>', { pos: '2B' }), mk('No Position', { pos: 'XX' }),
    ...Array.from({ length: 6 }, (_, i) => mk(`Testy Walkon ${i}`, { grade: 21, pos: ['SS', 'C', 'P'][i % 3] }))] };
  assert.throws(() => importGuests(M, { players: [] })); assert.throws(() => importGuests(M, { kind: 'mcs-recruits', players: [{ name: 'x' }] }));
  const x = importGuests(M, file); assert.deepEqual([x.total, x.now, x.later, x.past], [13, 11, 1, 1]);
  const P = m.recruits.pool, g = n => P.find(p => p.name === n), ace = g('Testy Ace');
  assert.ok(P.length === n0 + 11 && P.every((p, i) => p.nat === i + 1 && m.recruits.cards[p.id]) && m.recruits.w === 0 && m.recruits.cards[ace.id].l.length, 'ranked with everyone else, with a list of schools');
  assert.ok(ace.stars >= 4 && ace.country === 'AUS' && ace.home === 'Australia' && ace.stf > ace.ctl && ace.bats === 'L' && g('Testy Twoway').con && !ace.con && g('Testy Weak').nat > ace.nat && !g('Testy Weak').country && /, Canada$/.test(g('Testy Maple').home) && !P.some(p => /[<>]/.test(p.name)));
  const once = key(); syncRecruits(M); assert.equal(key(), once, 'looking again changes nothing'); importGuests(M, file); assert.equal(key(), once, 'nor does loading the same file twice');
  clearGuests(M); assert.ok(key() === before && !M.guests, 'and they can be taken out again'); importGuests(M, file);
  simGames(m, g => g.week <= 4 && g.type === 'regular'); syncRecruits(M); const ids = m.recruits.pool.map(p => p.id).sort().join(), decided = m.recruits.pool.filter(p => m.recruits.cards[p.id].c !== undefined).map(p => p.id);
  importGuests(M, { ...file, players: [...file.players, mk('Testy Late', { pos: 'P' })] }); assert.ok(m.recruits.pool.length === ids.split(',').length + 1 && m.recruits.w === 4 && decided.every(id => m.recruits.cards[id].c !== undefined), 'after week 1 the race goes on and he joins it');
  simGames(m, () => true, { autoLock: true }); beginOffseason(M); const n = startNextSeason(M), ix = [...playerIndex(n).values()].map(e => e.p);
  assert.ok(M.guests.filter(q => q.year === y && q.country !== 'AUS').every(q => ix.some(p => p.id === q.id)), 'every American and Canadian makes a team');
  assert.ok(n.recruits.pool.some(p => p.name === 'Testy Later') && !ix.some(p => p.sure) && Object.values(n.rosters).every(r => r.players.length >= 25)); }

// Starting the season over: everything but the schedule is exactly as it was on the first day.
{ const { restartSeason } = await import('../js/league.js'), M = newLeague(); let m = currentSeason(M); simGames(m, () => true, { autoLock: true }); syncRecruits(M); beginOffseason(M); startNextSeason(M); m = currentSeason(M);
  simGames(m, () => false); const day1 = () => { const x = structuredClone(M), c = x.seasons[x.currentYear]; for (const k of ['games', 'nextId', 'rosterRev', 'earlyDh']) delete c[k]; delete x.savedAt; return x; }, was = day1(), old = JSON.stringify(m.games.map(g => [g.week, g.day, g.home, g.away])), past = JSON.stringify(M.seasons[m.year - 1]);
  const p = m.recruits.pool[0], school = m.recruits.schools[3]; simGames(m, g => g.week <= 3 && g.type === 'regular'); syncRecruits(M); m.overrides.regChamps['Big Ten'] = 'Michigan'; m.awardCalls = { poy: 'x' };
  assert.ok(m.polls[2] && m.recruits.w >= 2 && Object.values(m.teams).some(t => t.off !== t.base.off)); restartSeason(M);
  assert.deepEqual(day1(), was); assert.equal(JSON.stringify(M.seasons[m.year - 1]), past, 'earlier seasons are untouched');
  assert.ok(m.games.length > 900 && !m.games.some(g => g.final || g.box || g.type !== 'regular') && JSON.stringify(m.games.map(g => [g.week, g.day, g.home, g.away])) !== old, 'a new schedule');
  sendRecruit(m, p.id, school); simGames(m, g => g.week <= 2 && g.type === 'regular'); syncRecruits(M); restartSeason(M); const c = m.recruits.cards[p.id]; assert.ok(m.recruits.w === 0 && c.f && m.recruits.schools[c.c] === school && c.cw === 0, 'a recruit you sent stays sent');
  // From the end of the year too, until the offseason opens; then on as usual.
  simGames(m, () => true, { autoLock: true }); syncRecruits(M); assert.equal(m.phase, 'complete'); restartSeason(M); assert.ok(m.phase === 'regular' && !m.post.champion && !m.awards?.national && Object.keys(m.polls).join() === '0');
  simGames(m, () => true, { autoLock: true }); syncRecruits(M); beginOffseason(M); assert.throws(() => restartSeason(M), /offseason/); const n = startNextSeason(M); assert.ok(n.recruits.pool && n.year === m.year + 1); }

// Over several seasons: winning helps, flips are rare, and nobody signs all the stars.
{ const M = newLeague(); let flips = 0, com = 0, most = 0, up = 0, down = 0;
  for (let y = 0; y < 4; y++) { const m = currentSeason(M); simGames(m, () => true, { autoLock: true }); syncRecruits(M); const r = m.recruits; flips += r.news.filter(x => x.k === 'flip').length; com += r.news.filter(x => x.k === 'commit').length; assert.ok(r.pool.length < 700);
    beginOffseason(M); const p = offseasonPlan(M); for (const l of Object.values(p.signees)) most = Math.max(most, l.filter(x => x.p.stars >= 4).length); startNextSeason(M); }
  console.log(`recruiting ok: ${R.pool.length} recruits, commitments by week ${sizes.join(' ')}, ${kept} of ${had.length} signed as promised, ${(100 * flips / com).toFixed(1)}% flip during the season, most 4-5 stars in a class ${most}`);
  assert.ok(flips / com > 0.005 && flips / com < 0.09, `${flips} flips of ${com}`); assert.ok(most <= 12); }
