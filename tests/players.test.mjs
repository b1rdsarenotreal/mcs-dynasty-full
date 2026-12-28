// Player-level tests: rosters, box scores, line-score matching and rollover.
// Run with `node tests/players.test.mjs`
import assert from 'node:assert/strict';
import { newLeague, currentSeason, simGames, lineResult, startNextSeason, applyResult, backfillBoxes, addTeam, renameTeam, afterChange, rebuildSchedule } from '../js/league.js';
import { rosterLevels, pickLineup, playerIndex, HITTERS, PITCHERS, isPitcher } from '../js/roster.js';
import { seasonStats } from '../js/stats.js';
import { BAT, PIT } from '../js/game.js';
import { simulateGame } from '../js/sim.js';
import { simResult } from '../js/league.js';
import { slim, attachDeep } from '../js/store.js';
import { libraryTeams, readLibrary } from '../js/library.js';

const L = newLeague(), s = currentSeason(L);

// Rosters: 25 players built to match the team.
for (const [school, ros] of Object.entries(s.rosters)) {
  assert.equal(ros.players.length, HITTERS + PITCHERS, school);
  assert.equal(ros.players.filter(isPitcher).length, PITCHERS);
  const lv = rosterLevels(ros), t = s.teams[school];
  for (const k of ['off', 'pit', 'def']) assert.ok(Math.abs(lv[k] - t.base[k]) <= 2, `${school} ${k}: roster ${lv[k].toFixed(1)}, team ${t.base[k]}`);
  const lu = pickLineup(ros);
  assert.equal(new Set(lu.map(x => x.id)).size, 9); assert.equal(new Set(lu.map(x => x.pos)).size, 9);
}
assert.equal(new Set(Object.values(s.rosters).flatMap(r => r.players.map(p => p.id))).size, 45 * 25, 'ids are unique');

// A box score adds up to its line score, both ways.
const sum = (rows, i) => rows.reduce((n, x) => n + x[i], 0), total = l => l.reduce((n, x) => n + (x || 0), 0);
function balanced(res, homeLine, awayLine) {
  assert.deepEqual(res.homeLine, homeLine); assert.deepEqual(res.awayLine, awayLine);
  for (const [k, line, o] of [['home', homeLine, 'away'], ['away', awayLine, 'home']]) {
    const B = res.box[k], O = res.box[o];
    assert.equal(res[k].R, total(line));
    assert.equal(sum(B.bat, BAT.R), res[k].R); assert.equal(sum(O.pit, PIT.R), res[k].R);
    assert.equal(sum(B.bat, BAT.H), res[k].H); assert.equal(sum(O.pit, PIT.H), res[k].H);
    assert.equal(sum(B.bat, BAT.K), sum(O.pit, PIT.K)); assert.equal(sum(B.err, 1), res[k].E);
    assert.ok(sum(O.pit, PIT.ER) <= res[k].R && sum(B.bat, BAT.RBI) <= res[k].R);
    // Plate appearances = outs + runs + left on base (outs on the bases aside).
    const pa = sum(B.bat, BAT.AB) + sum(B.bat, BAT.BB) + sum(B.bat, BAT.HBP) + sum(B.bat, BAT.SF) + sum(B.bat, BAT.SH);
    assert.equal(pa, sum(O.pit, PIT.BF));
    const tb = res.box.plays.filter((_, i) => i % 2 === (k === 'home' ? 1 : 0)).flat().filter(e => e[0] === 'tb').length;
    assert.equal(pa + tb, sum(O.pit, PIT.OUTS) + res[k].R + B.lob, 'every batter is out, scored or left on');
    if (k === 'away') assert.equal(sum(O.pit, PIT.OUTS), line.length * 3);
  }
  const winner = res.home.R > res.away.R ? 'home' : 'away', loser = winner === 'home' ? 'away' : 'home';
  assert.ok(res.box[winner].pit.some(p => p[0] === res.box.w), 'the winner pitched for the winning team');
  assert.ok(res.box[loser].pit.some(p => p[0] === res.box.l), 'the loser pitched for the losing team');
}
const g = s.games[0];
for (let i = 0; i < 300; i++) { const r = simResult(s, s.games[i], i + 1); balanced(r, r.homeLine, r.awayLine); }

// Typed line scores, with and without hits and errors.
const LINES = [
  [[0, 2, 0, 0, 1, 0, null], [1, 0, 0, 0, 0, 1, 0], {}], [[0, 0, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0], {}],
  [[0, 0, 0, 0, 0], [0, 12, 0, 0, 1], { away: { H: 11, E: 0 }, home: { H: 2, E: 3 } }], [[0, 0, 0, 0, 0, 0, 0, 0, 2], [0, 0, 0, 0, 0, 0, 0, 0, 1], {}],
  [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 1], { home: { H: 0, E: 0 }, away: { H: 1, E: 0 } }], [[0, 0, 3, 0, 5], [0, 0, 0, 0, 0], { home: { H: 9, E: 0 }, away: { H: 1, E: 2 } }],
];
for (const [h, a, he] of LINES) {
  const r = lineResult(s, g, h, a, he); assert.ok(r); balanced(r, h, a);
  if (he.home) assert.deepEqual([r.home.H, r.home.E, r.away.H, r.away.E, r.exact], [he.home.H, he.home.E, he.away.H, he.away.E, true]);
}

// The player engine keeps the team engine's balance.
{
  const [A, B] = [s.teams.Oklahoma, s.teams.Michigan], gm = { ...g, home: 'Oklahoma', away: 'Michigan', neutral: true, id: 999999 };
  let w1 = 0, w2 = 0, r1 = 0, r2 = 0; const N = 3000;
  for (let i = 0; i < N; i++) { const x = simResult(s, gm, i + 1), y = simulateGame(A, B, gm, { seed: i + 1 }); w1 += x.home.R > x.away.R; w2 += y.home.R > y.away.R; r1 += x.home.R + x.away.R; r2 += y.home.R + y.away.R; }
  assert.ok(Math.abs(w1 - w2) / N < 0.08, `win rate ${w1 / N} vs ${w2 / N}`); assert.ok(Math.abs(r1 - r2) / N / 2 < 0.7, `runs ${r1 / N / 2} vs ${r2 / N / 2}`);
}

// Even the widest mismatch in a big league stays believable: 20 runs is rare, 30 never happens
// (the owner caught 39-0 and a 25-run inning), and the better team still wins.
{
  const [A, B] = [s.teams.Oklahoma, s.teams.Michigan], keep = [{ ...A }, { ...B }], gm = { ...g, home: 'Oklahoma', away: 'Michigan', neutral: true, id: 999998 }, N = 1500;
  Object.assign(A, { off: 92, pit: 92, def: 80 }); Object.assign(B, { off: 54, pit: 51, def: 58 });
  let c20 = 0, top = 0, inning = 0, w = 0;
  for (let i = 0; i < N; i++) { const x = simResult(s, gm, i + 1); c20 += x.home.R >= 20; top = Math.max(top, x.home.R); inning = Math.max(inning, ...x.homeLine); w += x.home.R > x.away.R; }
  console.log(`widest mismatch: 20+ ${(c20 / N * 100).toFixed(1)}%, most ${top}, biggest inning ${inning}, won ${(w / N * 100).toFixed(1)}%`);
  assert.ok(c20 / N < 0.06 && top < 34 && inning < 22 && w / N > 0.95);
  Object.assign(A, keep[0]); Object.assign(B, keep[1]);
}

// Coaches manage like real ones: rates per team per game from 20 real college
// box scores (about 1 pinch hitter, 1.3 pinch runners, 2.2 pitchers, one
// complete game in four or five, 3.7 pitches a batter).
{
  const c = { ph: 0, pr: 0, pit: 0, cg: 0, np: 0, bf: 0, sh: 0 }, N = 2500;
  for (let i = 0; i < N; i++) {
    const x = simResult(s, s.games[i % s.games.length], i + 1).box;
    for (const e of x.plays.flat()) { if (e[0] === 'ph') c.ph++; if (e[0] === 'pr') c.pr++; }
    for (const S of [x.home, x.away]) { c.pit += S.pit.length; c.cg += S.pit.length === 1; c.np += sum(S.pit, PIT.NP); c.bf += sum(S.pit, PIT.BF); c.sh += sum(S.bat, BAT.SH); }
  }
  const per = k => c[k] / N / 2, within = (v, lo, hi, what) => assert.ok(v > lo && v < hi, `${what}: ${v.toFixed(2)}`);
  within(per('ph'), 0.8, 1.35, 'pinch hitters'); within(per('pr'), 0.8, 1.6, 'pinch runners'); within(per('pit'), 1.9, 2.45, 'pitchers'); within(per('cg'), 0.17, 0.33, 'complete games'); within(per('sh'), 0.2, 0.5, 'sacrifice bunts'); within(c.np / c.bf, 3.5, 3.9, 'pitches per batter');
}

// A full season, then the next: stats add up and rosters carry on.
applyResult(g, lineResult(s, g, [0, 0, 1, 0, 0, 0, 0], [0, 0, 0, 0, 0, 2, 0]), 'manual');
delete g.box; afterChange(s);
assert.equal(backfillBoxes(s), 1); assert.ok(g.box && g.awayR === 2);
// Conference awards wait for every conference tournament, then never move;
// national awards wait for the champion.
{
  const { awardsOf, playerAwards, confFinal, natFinal } = await import('../js/awards.js');
  const all = () => Object.values(s.rosters).flatMap(r => r.players).flatMap(p => playerAwards(s, p.id));
  simGames(s, x => x.type === 'regular'); assert.ok(s.games.filter(x => x.type === 'regular').every(x => x.final));
  assert.ok(!confFinal(s) && all().length === 0, 'nothing is given out after the regular season');
  simGames(s, x => x.type === 'conf', { max: 4 }); assert.ok(!confFinal(s) && all().length === 0, 'or during the tournaments');
  simGames(s, x => x.type === 'conf'); assert.ok(confFinal(s) && !natFinal(s));
  const c0 = JSON.stringify(s.awards.conf), given = all(); assert.ok(given.length > 100 && !given.some(x => /National|American/.test(x.text)), 'conference awards only');
  simGames(s, () => true, { autoLock: true, max: 8 }); assert.ok(!natFinal(s) && !all().some(x => /National|American/.test(x.text)));
  simGames(s, () => true, { autoLock: true });
  awardsOf(s); assert.equal(JSON.stringify(s.awards.conf), c0, 'the NCAA tournament does not change conference awards');
  assert.ok(all().some(x => x.text === 'National Player of the Year'));
}
assert.equal(s.phase, 'complete');
const st = seasonStats(s), W = Object.values(st.pit).reduce((n, p) => n + p.w, 0);
assert.equal(W, s.games.filter(x => x.final).length); assert.equal(st.games, W);
assert.equal(Object.values(st.bat).reduce((n, b) => n + b.r, 0), s.games.reduce((n, x) => n + x.homeR + x.awayR, 0));

// Weekends: usually the No. 1 in Games 1 and 3 and the No. 2 in Game 2, now and
// then three arms, and only rarely one arm in all three.
{
  const { formOf } = await import('../js/lineups.js'), n = { ABA: 0, ABC: 0, AAB: 0, ABB: 0, AAA: 0 }; let sets = 0;
  for (const t of Object.keys(s.teams)) {
    const wk = {}; for (const x of s.games) if (x.type === 'regular' && !x.midweek && (x.home === t || x.away === t)) (wk[x.week] ||= []).push(x);
    for (const l of Object.values(wk)) if (l.length === 3) { const seen = {}; l.sort((a, b) => a.order - b.order || a.id - b.id); n[l.map(x => (seen[x.box.ids[x.box[x.home === t ? 'home' : 'away'].pit[0][0]]] ??= 'ABC'[Object.keys(seen).length])).join('')]++; sets++; }
  }
  const p = k => n[k] / sets; assert.ok(p('ABA') > 0.5 && p('ABA') < 0.72 && p('ABC') > 0.12 && p('AAA') < 0.09 && p('AAA') > 0, JSON.stringify(n));
  // A hot bench bat takes a cold regular's job.
  let won = 0; for (const [t, ros] of Object.entries(s.rosters)) { const a = pickLineup(ros), b = pickLineup(ros, { form: formOf(s, t).bat }); won += b.filter(x => !a.some(y => y.id === x.id)).length; }
  assert.ok(won > 15 && won < 100, `${won} jobs won on form at 45 schools`);
  const ros = s.rosters.Texas, ss = pickLineup(ros).find(x => x.pos === 'SS').id, sub = ros.players.find(x => x.pos === 'SS' && !pickLineup(ros).some(y => y.id === x.id));
  if (sub) { const l = pickLineup(ros, { form: { [ss]: -40, [sub.id]: 40 } }); assert.ok(l.some(x => x.id === sub.id) && !l.some(x => x.id === ss)); }
  const lv = JSON.stringify(rosterLevels(ros)); formOf(s, 'Texas'); assert.equal(JSON.stringify(rosterLevels(ros)), lv, 'form never touches team ratings');
}

// WAR: adds up to the wins teams have above a replacement team's, and follows
// who really won.
{
  const T = Object.entries(st.teams).map(([t, v]) => { const l = s.games.filter(x => x.box && (x.home === t || x.away === t)), w = l.filter(x => (x.homeR > x.awayR) === (x.home === t)).length; return [v.bat.war + v.pit.war, w - 0.294 * l.length]; });
  const mean = i => T.reduce((n, x) => n + x[i], 0) / T.length, a = mean(0), b = mean(1), cov = (i, j) => T.reduce((n, x) => n + (x[i] - mean(i)) * (x[j] - mean(j)), 0);
  assert.ok(Math.abs(a - b) < 1, `team WAR ${a.toFixed(1)}, wins above replacement ${b.toFixed(1)}`);
  assert.ok(cov(0, 1) / Math.sqrt(cov(0, 0) * cov(1, 1)) > 0.8, 'better teams have more WAR');
  const own = Object.values(st.bat).filter(x => x.school === 'Texas').reduce((n, x) => n + x.war, 0);
  assert.ok(Math.abs(own - st.teams.Texas.bat.war) < 1e-6, 'players add up to the team');
  assert.ok([...Object.values(st.bat), ...Object.values(st.pit)].every(x => Number.isFinite(x.war)));
  const top = Math.max(...Object.values(st.bat).map(x => x.war)); assert.ok(top > 2 && top < 8, `best hitter: ${top.toFixed(1)} WAR`);
}

// Awards: from the numbers, final when the games are, one set per conference.
{
  const { awardsOf, playerValues, playerAwards, schoolAwards } = await import('../js/awards.js');
  const a = awardsOf(s), ix = playerIndex(s), all = playerValues(s).players;
  assert.equal(awardsOf(s), a, 'kept until something changes');
  assert.ok(a.nat.player && a.nat.pitcher && a.nat.freshman && a.nat.teams.length === 3);
  assert.equal(ix.get(a.nat.freshman.id).p.cls, 1); assert.ok(a.nat.freshmen.every(x => ix.get(x.id).p.cls === 1));
  const ids = a.nat.teams.flat().map(x => x.id); assert.equal(new Set(ids).size, ids.length, 'nobody is on two All-America teams');
  for (const t of a.nat.teams) assert.deepEqual(t.map(x => x.pos), ['P', 'P', 'P', 'C', '1B', '2B', '3B', 'SS', 'OF', 'OF', 'OF', 'DP/UT']);
  const poy = st.bat[a.nat.player.id], avgs = Object.values(st.bat).filter(b => b.pa > 100).map(b => b.ops).sort((x, y) => y - x);
  assert.ok(poy.ops > avgs[Math.floor(avgs.length * 0.15)], `the player of the year can hit: ${poy.ops.toFixed(3)} OPS`);
  assert.equal(Object.keys(a.conf).length, 6);
  for (const [c, g] of Object.entries(a.conf)) for (const w of [g.player, g.pitcher, g.freshman, ...g.teams.flat()]) if (w) assert.equal(s.teams[ix.get(w.id).school].conference, c);
  // Every conference has an all-freshman team, led by its Freshman of the Year.
  for (const [c, g] of Object.entries(a.conf)) {
    assert.ok(g.freshmen.length >= 4 && g.freshmen.length <= 12, `${c}: ${g.freshmen.length} freshmen`); assert.equal(g.freshmen[0].id, g.freshman.id); assert.ok(g.freshmen.filter(x => x.pos === 'P').length <= 4);
    for (const w of g.freshmen) { assert.equal(ix.get(w.id).p.cls, 1); assert.equal(s.teams[ix.get(w.id).school].conference, c); }
    assert.ok(playerAwards(s, g.freshman.id).some(x => x.text === `${c} All-Freshman team` && x.kind === 'freshteam' && x.conf === c));
  }
  // No pitcher with a losing record wins anything but a conference all-freshman spot.
  {
    const { confGames } = await import('../js/awards.js'), reg = seasonStats(s, confGames);
    const clean = aw => { for (const [g, S, nat] of [[aw.nat, st, true], ...Object.values(aw.conf).map(g => [g, reg, false])]) {
      const ok = id => S.pit[id].w >= S.pit[id].l;
      if (g.pitcher) assert.ok(ok(g.pitcher.id));
      for (const w of [...g.teams.flat(), ...(nat ? g.freshmen : [])]) if (w.pos === 'P') assert.ok(ok(w.id), `${S.pit[w.id].w}-${S.pit[w.id].l}`);
      if (g.freshman && ix.get(g.freshman.id).p.con === undefined) assert.ok(ok(g.freshman.id));
    } };
    clean(a);
  }
  // Awards from before WAR are picked again, even in a finished season. Ones
  // picked since then stay put if the formula changes later.
  {
    const was = structuredClone(a), c = Object.keys(a.conf)[0], wrong = v => { const o = structuredClone(was); o.sig = o.sig.replace(/^\d+/, v); o.settled = o.settled.replace(/^\d+/, v); o.nat.player = { ...o.nat.teams[2][4] }; o.conf[c].pitcher = null; delete o.conf[c].freshmen; return o; };
    assert.equal(s.phase, 'complete');
    s.awards = wrong(2); const now = awardsOf(s); assert.deepEqual(now.nat, was.nat, 'old awards are redone'); assert.ok(now.conf[c].pitcher && now.conf[c].freshmen);
    s.awards = wrong(99); assert.equal(awardsOf(s).nat.player.id, was.nat.teams[2][4].id, 'later ones are kept');
    s.awards = a;
  }
  // MCSWS all-tournament team and Most Outstanding Player: only players whose
  // teams got there, only NCAA tournament games, and the losing-record rule.
  {
    const { ncaaGames } = await import('../js/awards.js'), ws = a.ws, there = new Set(s.games.filter(g => g.type === 'mcws').flatMap(g => [g.home, g.away])), post = seasonStats(s, ncaaGames);
    assert.equal(ws.team.length, 12); assert.equal(new Set(ws.team.map(x => x.id)).size, 12); assert.ok(ws.team.some(x => x.id === ws.mop.id));
    const arms = ws.team.filter(x => x.pos === 'P'); assert.ok(arms.length >= 1 && arms.length <= 4, `${arms.length} pitchers`);
    for (const x of ws.team) assert.ok(there.has(ix.get(x.id).school));
    for (const x of arms) assert.ok(post.pit[x.id].w >= post.pit[x.id].l && st.pit[x.id].w >= st.pit[x.id].l);
    const won = playerAwards(s, ws.mop.id).map(x => x.text); assert.ok(won.includes('MCSWS Most Outstanding Player') && won.includes('MCSWS All-Tournament team'));
    // Nothing before the NCAA tournament counts.
    const z = structuredClone(s); z.awards = null; for (const g of z.games) if (g.type === 'regular' && g.box) for (const k of ['away', 'home']) for (const b of g.box[k].bat) b[5] = 0;
    assert.deepEqual(awardsOf(z).ws, ws);
    // A season finished before these existed gains them and keeps its winners.
    const old = structuredClone(a); delete old.ws; s.awards = old; assert.deepEqual(awardsOf(s), a); s.awards = a;
  }
  // The commissioner can give a national award to someone else, and take it back.
  {
    const { setAwardCall, awardChoices, numbersPick, CALLS } = await import('../js/awards.js'), raw = JSON.stringify(a), nat = id => playerAwards(s, id).filter(x => !x.conf).map(x => x.text);
    const text = { player: 'National Player of the Year', pitcher: 'National Pitcher of the Year', freshman: 'National Freshman of the Year', mop: 'MCSWS Most Outstanding Player' };
    for (const k of CALLS) {
      const list = awardChoices(s, k), was = numbersPick(s, k); assert.equal(list[0].id, was.id, `${k}: the original pick is the strongest case`);
      for (const c of [list[1], list[Math.min(25, list.length - 1)], list[list.length - 1]]) {
        setAwardCall(s, k, c.id); const now = awardsOf(s), won = k === 'mop' ? now.ws.mop : now.nat[k];
        assert.equal(won.id, c.id); assert.ok(won.call && nat(c.id).includes(text[k]) && !nat(was.id).includes(text[k]));
        // On the team that goes with it, and the teams keep their shape.
        assert.ok(nat(c.id).includes({ player: 'First-team All-American', pitcher: 'First-team All-American', freshman: 'Freshman All-American', mop: 'MCSWS All-Tournament team' }[k]));
        assert.deepEqual(now.nat.teams.map(t => t.map(x => x.pos)), a.nat.teams.map(t => t.map(x => x.pos))); assert.equal(new Set(now.nat.teams.flat().map(x => x.id)).size, 36);
        assert.equal(now.nat.freshmen.length, a.nat.freshmen.length); assert.equal(new Set(now.ws.team.map(x => x.id)).size, 12); assert.ok(now.nat.teams[0].some(x => x.id === now.nat.pitcher.id));
      }
      if (k !== 'mop') for (const c of list) if (c.pos === 'P') assert.ok(st.pit[c.id].w >= st.pit[c.id].l, 'no losing records to choose from');
      const loser = Object.values(st.pit).find(p => p.l > p.w && !list.some(x => x.id === p.id)); if (loser) assert.throws(() => setAwardCall(s, k, loser.id), /can't win/);
      // Kept with the save and when the awards are worked out again.
      { const z = structuredClone(s); z.awards = null; const x = awardsOf(z), y = awardsOf(s); assert.deepEqual([x.nat, x.ws], [y.nat, y.ws]); }
      setAwardCall(s, k, null); assert.equal(s.awardCalls, undefined); assert.equal(awardsOf(s), a);
    }
    assert.equal(JSON.stringify(s.awards), raw, 'what the numbers said is untouched');
    s.phase = 'mcws'; assert.throws(() => setAwardCall(s, 'player', a.nat.teams[1][3].id), /champion/); s.phase = 'complete';
  }
  // Splits add up to the season line, on both sides, for everybody.
  {
    const { seasonSplits } = await import('../js/stats.js'), { platoon, batSide } = await import('../js/roster.js'), x = seasonSplits(s), KS = ['ab', 'h', 'd', 't', 'hr', 'rbi', 'bb', 'k', 'hbp', 'sf', 'sh'];
    let n = 0; const add = (l, k) => (l?.L?.[k] || 0) + (l?.R?.[k] || 0);
    for (const b of Object.values(st.bat)) if (b.pa) { n++; for (const k of KS) assert.equal(add(x.bat[b.id], k), b[k], `${b.id} ${k}: ${add(x.bat[b.id], k)} not ${b[k]}`); }
    for (const p of Object.values(st.pit)) { for (const k of ['h', 'bb', 'k', 'hr', 'hbp']) assert.equal(add(x.pit[p.id], k), p[k], `${p.id} allowed ${k}`); assert.equal(add(x.pit[p.id], 'pa'), p.bf); }
    assert.ok(n > 500); const id = Object.keys(x.bat)[5]; assert.deepEqual(seasonSplits(s, id).bat[id], x.bat[id], 'one player at a time gives the same');
    // The other hand helps, the same hand hurts, and it evens out over a normal mix.
    const P = h => ({ throws: h }), all = Object.values(s.rosters).flatMap(r => r.players), arms = all.filter(p => p.stf !== undefined), bats = all.filter(p => p.con !== undefined);
    const { splitSize, sideRatings, armOvr } = await import('../js/roster.js'), rev = bats.filter(b => splitSize(b.id) < 0).length / bats.length; assert.ok(rev > 0.01 && rev < 0.08, `${rev} reverse splits`);
    for (const b of bats) if (b.bats !== 'S') assert.ok((platoon(b, P(b.bats === 'L' ? 'R' : 'L')) > platoon(b, P(b.bats))) === (splitSize(b.id) > 0)); else assert.equal(batSide(b, P('L')), 'R');
    const lefty = arms.filter(p => p.throws === 'L').length / arms.length; for (const h of ['L', 'R']) { const l = bats.filter(b => b.bats === h), v = l.reduce((t, b) => t + platoon(b, P('L')) * lefty + platoon(b, P('R')) * (1 - lefty), 0) / l.length; assert.ok(Math.abs(v) < 0.5, `${h} hitters gain ${v}`); }
    // Pitchers have their own splits: they differ, a few are reversed, and they even out over the hitters they face.
        { const size = arms.map(p => splitSize(p.id, 'arm')), back = size.filter(x => x < 0).length / size.length; assert.ok(back > 0.01 && back < 0.13 && Math.max(...size) > 1.8 && size.some(x => x > 0 && x < 0.4), `${back} reverse arms`);
      const gain = p => bats.reduce((t, b) => t + platoon(b, p), 0) / bats.length; assert.ok(arms.every(p => Math.abs(gain(p)) < 0.8), 'no pitcher gains overall');
      const lefties = arms.filter(p => p.throws === 'L').map(p => sideRatings(p)), m = k => lefties.reduce((t, x) => t + x[k], 0) / lefties.length; assert.ok(m('L') - m('R') > 4, 'left-handed pitchers are tougher on left-handed hitters');
      const p = arms.find(p => p.throws === 'L' && splitSize(p.id, 'arm') > 1), x = sideRatings(p); assert.ok(x.L > armOvr(p) && x.R < armOvr(p)); }
  }
  // Coach of the Year.
  {
    const { coachWon, awardChoices, setAwardCall, numbersPick, awardsOf: of } = await import('../js/awards.js'), c = of(s).coach, coachOf = t => s.teams[t].coachId;
    assert.ok(c.nat && coachOf(c.nat.school) === c.nat.id && c.nat.w > c.nat.l); for (const [k, w] of Object.entries(c.conf)) if (w) assert.ok(s.teams[w.school].conference === k && w.w > w.l && coachWon(s, w.id).some(x => x.conf === k));
    const l = awardChoices(s, 'coach'); assert.equal(l[0].id, c.nat.id); assert.ok(l.length > 5 && l.every(x => x.w > x.l));
    setAwardCall(s, 'coach', l[4].id); assert.equal(of(s).coach.nat.id, l[4].id); assert.ok(coachWon(s, l[4].id).some(x => x.big) && !coachWon(s, c.nat.id).some(x => x.big)); assert.equal(numbersPick(s, 'coach').id, c.nat.id);
    setAwardCall(s, 'coach', null); assert.equal(s.awardCalls, undefined); assert.equal(of(s).coach.nat.id, c.nat.id);
    // Seasons finished before this award existed gain it, and their players' awards don't move.
    const z = structuredClone(s), was = JSON.stringify([z.awards.nat, z.awards.conf, z.awards.ws]); delete z.awards.coach; assert.deepEqual(of(z).coach, c); assert.equal(JSON.stringify([z.awards.nat, z.awards.conf, z.awards.ws]), was);
    // A finished season keeps its winner whoever coaches the school now.
    z.teams[c.nat.school].coachId = 'someone'; assert.equal(of(z).coach.nat.id, c.nat.id);
  }
  // Same line against better opponents is worth more.
  const by = [...all].filter(x => x.okPit).sort((x, y) => x.sched - y.sched); assert.ok(by[0].sched < 0 && by[by.length - 1].sched > 0, 'who you play counts');
  assert.ok(playerAwards(s, a.nat.player.id).some(x => x.text === 'National Player of the Year' && x.big));
  assert.ok(schoolAwards(s, ix.get(a.nat.pitcher.id).school).some(x => x.p.id === a.nat.pitcher.id));
}

// Saving splits box scores and rosters off, and puts them back.
{
  const back = JSON.parse(slim(L)), se = back.seasons[2016];
  assert.ok(!se.rosters && !se.games.some(x => x.box));
  attachDeep(se, JSON.stringify({ rosters: s.rosters, box: Object.fromEntries(s.games.map(x => [x.id, x.box])) }));
  assert.deepEqual(seasonStats(se).bat, st.bat);
}

const s2 = startNextSeason(L), i1 = playerIndex(s), i2 = playerIndex(s2);
let stayed = 0;
for (const [id, { p }] of i1) { const n = i2.get(id)?.p; if (p.cls === 4) assert.ok(!n, 'seniors leave'); else if (n) { stayed++; assert.equal(n.cls, p.cls + (n.rs && n.rs !== p.rs ? 0 : 1)); assert.equal(n.name, p.name); } }
assert.ok(stayed > 700, `${stayed} players came back`);
for (const [school, ros] of Object.entries(s2.rosters)) { assert.ok(ros.players.length >= 25 && ros.players.length <= 28, `${school}: ${ros.players.length} players`); assert.equal(new Set(ros.players.map(p => p.num)).size, ros.players.length, `${school} numbers`); }

// New teams get a roster; a renamed team keeps its players.
const lib = libraryTeams(L, s2.teams); assert.ok(lib.some(t => t.school === 'Auburn') && !lib.some(t => t.school === 'Texas'));
addTeam(L, s2.teams, { ...lib.find(t => t.school === 'Auburn'), conference: 'Sun Belt', coachName: 'Test Coach' }); afterChange(s2);
assert.equal(s2.rosters.Auburn.players.length, 25);
const one = s2.rosters.Texas.players[0].id; renameTeam(L, s2, 'Texas', 'Texas Austin');
assert.equal(playerIndex(s2).get(one).school, 'Texas Austin');
// The hotbed teams can all join a new dynasty and play a full season.
{ const M = newLeague(), z = currentSeason(M), at = { 'Penn State': 'Big Ten', Washington: 'Big West', 'Florida State': 'Sun Belt', 'Oklahoma State': 'Big 12', 'Fresno State': 'Big West', 'South Dakota State': 'MAC', UMass: 'MAC', 'Southern Illinois': 'Horizon' }, all = libraryTeams(M, z.teams);
  for (const [school, conference] of Object.entries(at)) { const t = all.find(x => x.school === school); assert.ok(t?.stadium && t.city && t.mascot, school); addTeam(M, z.teams, { ...t, conference }); }
  assert.equal(new Set(Object.values(z.teams).map(t => t.abbr)).size, 53, 'no two teams share an abbreviation');
  rebuildSchedule(z); afterChange(z); simGames(z, () => true, { autoLock: true }); assert.equal(z.phase, 'complete');
  for (const s of Object.keys(at)) { const n = z.games.filter(x => x.type === 'regular' && (x.home === s || x.away === s)).length; assert.ok(n >= 40, `${s}: ${n} games`); assert.ok(z.rosters[s].players.length >= 25); } }
const read = readLibrary(L); assert.ok(read.teams.length === 46 && read.conferences['Sun Belt'] && read.teams.find(t => t.school === 'Auburn').coach === 'Test Coach');
// A name is used once in the whole dynasty.
{
  for (let y = 0; y < 25; y++) { L.seasons[L.currentYear].phase = 'complete'; startNextSeason(L); }
  const who = new Map();
  for (const se of Object.values(L.seasons)) for (const { players } of Object.values(se.rosters)) for (const p of players) { if (who.has(p.name)) assert.equal(who.get(p.name), p.id, `two players named ${p.name}`); who.set(p.name, p.id); }
  assert.ok(who.size > 8000); console.log(`${who.size} players over ${Object.keys(L.seasons).length} seasons, every name different`);
}
// Team record books: the top fives match the raw stats, and careers add up.
{
  const B = newLeague(); let k = currentSeason(B); for (let y = 0; y < 3; y++) { simGames(k, () => true, { autoLock: true }); if (y < 2) k = startNextSeason(B); }
  const { teamBook } = await import('../js/teambook.js'), b = teamBook(B, 'Texas'), yrs = Object.values(B.seasons).map(se => seasonStats(se));
  assert.equal(b.seasons, 3);
  const get = (span, kind, key) => b[span][kind].find(([c]) => c[0] === key)[1];
  const hrs = yrs.flatMap(x => Object.values(x.bat).filter(p => p.school === 'Texas').map(p => p.hr)).sort((p, q) => q - p).slice(0, 5);
  assert.deepEqual(get('season', 'bat', 'hr').map(x => x.line.hr), hrs);
  const c = get('career', 'pit', 'k')[0], want = yrs.reduce((n, x) => n + (x.pit[c.id]?.school === 'Texas' ? x.pit[c.id].k : 0), 0); assert.equal(c.line.k, want);
  for (const span of ['season', 'career']) for (const kind of ['bat', 'pit']) for (const [cat, rows] of b[span][kind]) { assert.ok(rows.length <= 5); for (let i = 1; i < rows.length; i++) assert.ok(cat[3] ? rows[i - 1].line[cat[0]] <= rows[i].line[cat[0]] : rows[i - 1].line[cat[0]] >= rows[i].line[cat[0]], cat[0]); }
  assert.ok(get('season', 'bat', 'avg').every(x => x.line.pa >= 100));
}
// Every award can be drawn as a badge.
{ const { playerAwards } = await import('../js/awards.js'), { newLeague, currentSeason, simGames } = await import('../js/league.js'), M = newLeague(), z = currentSeason(M);
  simGames(z, () => true, { autoLock: true }); const l = Object.values(z.rosters).flatMap(r => r.players).flatMap(p => playerAwards(z, p.id));
  assert.ok(l.length > 100 && l.every(x => ['player', 'pitcher', 'freshman', 'team', 'freshteam', 'mop', 'wsteam'].includes(x.kind) && (x.kind !== 'team' || x.n < 3) && (x.conf === null || z.teams && M.conferences[x.conf])));
  assert.equal(l.filter(x => x.big).length, 4); assert.equal(l.filter(x => x.kind === 'wsteam').length, 12); assert.ok(l.filter(x => x.big).every(x => !x.conf)); }
// Total rows: counts add up, rates come from the added-up counts.
{ const { totalLine } = await import('../js/stats.js');
  const b = totalLine('bat', [{ g: 1, ab: 4, h: 4 }, { g: 2, ab: 6, h: 1, hr: 1 }]); assert.equal(b.g, 3); assert.equal(b.avg, 0.5); assert.equal(b.tb, 8);
  const p = totalLine('pit', [{ outs: 0, er: 2, era: Infinity }, { outs: 42, er: 2, k: 14 }]); assert.equal(p.era, 2); assert.equal(p.k7, 7); }
console.log('players ok');
