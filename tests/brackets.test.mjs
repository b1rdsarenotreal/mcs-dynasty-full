// Conference tournaments built in the bracket builder.
import assert from 'node:assert/strict';
import { newLeague, currentSeason, simGames, startNextSeason, renameConference } from '../js/league.js';
import * as CB from '../js/custom-bracket.js';
import { setConfFormat, customPlan, refreshCustomBracket, confTourneyStarted, runnerUp, postseasonRecord } from '../js/postseason.js';
import { winnerOf, isFinal } from '../js/standings.js';
const save = (b, id) => CB.finish({ ...b, id }, id);
const pool = save(CB.poolPlayTemplate({ teams: 8, pools: 2, advance: 'semis' }), 'pool');
const de = save(CB.doubleElimTemplate({ teams: 6 }), 'de');
const ser = save(CB.singleElimTemplate({ teams: 8, reseed: true, best: [1, 3, 1], sites: ['home'] }), 'ser');
const pf = save(CB.poolPlayTemplate({ teams: 6, pools: 2, advance: 'final', finalSeries: 3 }), 'pf');

// Every template at every size can be saved and always finds a champion.
for (let n = 2; n <= 16; n++) for (const b of [CB.singleElimTemplate({ teams: n }), CB.singleElimTemplate({ teams: n, reseed: true, finalSeries: 3 }), CB.doubleElimTemplate({ teams: n }), ...(n >= 4 ? [CB.poolPlayTemplate({ teams: n, pools: 2, advance: 'final' })] : []), ...(n >= 6 ? [CB.poolPlayTemplate({ teams: n, pools: 3 })] : [])]) {
  assert.deepEqual(CB.validate(b).errors, [], `${n} teams`); const r = CB.simulate(b); assert.ok(r.champion && !r.stuck.length, `${n} teams: ${r.stuck}`); }

const L = newLeague(), s = currentSeason(L), ST = s.settings; L.brackets = [pool, de, ser, pf];
ST.customBrackets = Object.fromEntries(L.brackets.map(b => [b.id, JSON.parse(JSON.stringify(b))]));
Object.assign(ST.confFormat, { 'Big Ten': 'custom:pool', 'Big West': 'custom:de', 'Sun Belt': 'custom:ser', 'Big 12': 'custom:pf', MAC: 'custom:ser' });
assert.equal(customPlan(s, 'MAC').custom, null, 'an 8-team bracket needs 8 teams'); assert.equal(customPlan(s, 'Big Ten').size, 8);
simGames(s, g => g.type === 'regular');
const T = s.post.confT; assert.equal(T['Big Ten'].kind, 'custom'); assert.equal(T.MAC.kind, 'single', 'falls back to single elimination');
// Until it starts, a tournament can switch formats both ways, and takes edits.
setConfFormat(s, 'Big Ten', 'double'); assert.equal(T['Big Ten'].kind, 'double'); assert.ok(!T['Big Ten'].pools); setConfFormat(s, 'Big Ten', 'custom:pool'); assert.equal(T['Big Ten'].pools.length, 2);
assert.deepEqual(refreshCustomBracket(s, { ...de, name: 'Renamed' }), { late: [], small: [] }); assert.equal(T['Big West'].bracketName, 'Renamed');
simGames(s, g => g.type === 'conf');
const seedOf = (ev, t) => ev.seeds.indexOf(t), gamesOf = ev => s.games.filter(g => g.event === ev.id);
for (const c of ['Big Ten', 'Big West', 'Sun Belt', 'Big 12']) { const ev = T[c], games = gamesOf(ev);
  assert.ok(ev.seeds.includes(ev.champion), `${c} has a champion`); assert.ok(ev.seeds.includes(runnerUp(ev)) && runnerUp(ev) !== ev.champion);
  assert.ok(games.every(g => isFinal(g) && g.box && g.day === ev.nodes.find(n => n.key === g.node).day), 'every game is played, with a box score, on the bracket\'s day');
  assert.equal(postseasonRecord(s, ev.champion).conf.champ, true); assert.ok(confTourneyStarted(s, c)); }
{ const ev = T['Big Ten'], a = CB.poolStandings(ev, 'A'), b = CB.poolStandings(ev, 'B'), sf = gamesOf(ev).find(g => g.node === 'SF1');
  assert.equal(gamesOf(ev).filter(g => ev.nodes.find(n => n.key === g.node).pool).length, 12); assert.deepEqual(new Set([sf.home, sf.away]), new Set([a.teams[0].team, b.teams[1].team]), 'A1 plays B2'); }
{ const ev = T['Big West'], ch = gamesOf(ev).find(g => g.node === 'CH'), w = ev.nodes.find(n => n.code === 'W-Final').winner; assert.equal(gamesOf(ev).some(g => g.node === 'IF'), winnerOf(ch) !== w, 'the if-necessary game only when needed'); }
{ const ev = T['Sun Belt'], g = gamesOf(ev), r1 = g.filter(x => /^R1-/.test(x.node)); assert.equal(r1.length, 4);
  for (const x of r1) assert.ok(!x.neutral && seedOf(ev, x.home) < seedOf(ev, x.away), 'round one at the better seed\'s field');
  for (const k of new Set(ev.nodes.filter(n => n.series).map(n => n.series))) { const w = {}, sg = g.filter(x => ev.nodes.find(n => n.key === x.node).series === k); sg.forEach(x => (w[winnerOf(x)] = (w[winnerOf(x)] || 0) + 1)); assert.equal(Math.max(...Object.values(w)), 2); assert.equal(sg.length, Object.keys(w).length + 1, 'game 3 only after a split'); }
  const left = r1.map(winnerOf).sort((a, b) => seedOf(ev, a) - seedOf(ev, b)), g1 = g.find(x => x.node === 'R2-1-G1'); assert.deepEqual(new Set([g1.home, g1.away]), new Set([left[0], left[3]]), 'best seed left plays the worst'); }
// Too late to change, and the season keeps the copy it played.
assert.throws(() => setConfFormat(s, 'Big Ten', 'single'), /already started/); assert.equal(ST.confFormat['Big Ten'], 'custom:pool');
assert.deepEqual(refreshCustomBracket(s, { ...pool, name: 'New name' }).late, ['Big Ten']); assert.equal(T['Big Ten'].bracketName, 'pool');
// The rest of the postseason and the next season work, with the newest version.
simGames(s, () => true, { autoLock: true }); assert.ok(s.post.champion);
L.brackets[0] = { ...pool, name: 'Pool play, 2017' }; const n = startNextSeason(L); assert.equal(n.settings.customBrackets.pool.name, 'Pool play, 2017');
renameConference(L, 'Big Ten', 'Great Lakes'); assert.equal(customPlan(n, 'Great Lakes').custom.name, 'Pool play, 2017', 'a renamed conference keeps its bracket');
simGames(n, g => g.type === 'regular' || g.type === 'conf'); assert.ok(n.post.confT['Great Lakes'].champion);
console.log('brackets ok');
