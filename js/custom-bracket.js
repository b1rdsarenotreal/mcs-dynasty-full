// Custom brackets: what the bracket builder (js/views-brackets.js) saves and
// js/postseason.js plays as a conference tournament. From NWCAA Dynasty's
// js/bracket-core.js (December 2026); the format is the same, so brackets can
// be brought over from there and from AAU Dynasty. It has no imports.
//
// A bracket:
//   { v: 1, id, name, teams: N, updated,
//     pools: [{ key: 'A', name: 'Pool A', seeds: [0, 3, 4, 7] }],   // optional
//     games: [{ key, code, label, day, order, a, b, pool?, cond?, flip?, sec?, col? }],
//     final: ['CH', 'IF'] }        // the games that can crown the champion, in order
// Seeds are 0-based (seed 0 is the No. 1 seed). A game's slots (a, b) are refs:
//   { seed: i }               the i-th seed
//   { bye: true }             nobody: the other team moves on
//   { w: key } / { l: key }   the winner / loser of a game
//   { pool: 'A', place: 1 }   a pool's 1st (2nd, ...) place team, once its games are done
//   { place: 2, rank: 1 }     the best (rank 1), second best ... of all pools' 2nd-place teams
// A game with `pool` counts in that pool's standings (wins, then head to
// head between two tied teams, then run/goal/point difference in pool
// games, then fewer allowed, then the better seed).
// `cond` makes a game happen only sometimes:
//   { ifWins: 'CH', slot: 'b' }      only if game CH's b team (the team from
//                                     the elimination bracket) won it: the
//                                     "if necessary" game
//   { split: ['F1', 'F2'] }          only if F1 and F2 had different winners
//   { untilWins: 3, games: [...] }   only while nobody has 3 wins in those games
// `series: 'QF1'` makes games one series, best of as many games as it has
// (game 2 flips home and away; the last is played only while needed, with
// `cond` untilWins); { sw: 'QF1' } / { sl: 'QF1' } are its winner / loser.
// { rs: 2, of: [refs] } re-seeds: the 2nd-best original seed among those
// teams, once they're all known (a seed with a bye is in the list as
// { seed }; a re-seed ref can be in it too).
// `site: 'home'` plays a game at the higher seed's home field (a flipped
// game stays there, the visitor listed as the home team); otherwise it's at
// the tournament's host site.
// `flip: key` swaps home and away from that game (series game 2, the
// if-necessary game). `day` is the day of the tournament week (Mon–Sun) and
// `order` the order within the day. `sec` ('W', 'L', 'F', 'P') and `col` are
// the editor's layout hints.

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DAY_NAMES = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
export const BYE = 'BYE';
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
export const ordinal = n => ORD[n] || `${n}th`;

// When a game is played: day, then order (also the order to play them).
export const gameTime = g => DAYS.indexOf(g.day) * 100 + (+g.order || 0);

// ---------- playing a bracket ----------
// An event is { seeds: [team, ...], pools, nodes: games with winner, loser,
// rw (the winner's runs/goals/points) and rl, final }. The apps keep their
// own events; these functions read them.
const nodeOf = (ev, key) => ev.nodes.find(n => n.key === key);

export function poolStandings(ev, key) {
  const pool = (ev.pools || []).find(p => p.key === key);
  if (!pool) return null;
  const teams = pool.seeds.map(i => ev.seeds[i] ?? BYE).filter(t => t !== BYE);
  const games = ev.nodes.filter(n => n.pool === key);
  const rec = Object.fromEntries(teams.map(t => [t, { team: t, w: 0, l: 0, t: 0, f: 0, a: 0, seed: ev.seeds.indexOf(t) }]));
  for (const n of games) {
    if (!n.winner) continue;
    const W = rec[n.winner], L = rec[n.loser];
    if (n.tie) { if (W) { W.t++; W.f += n.rw || 0; W.a += n.rl || 0; } if (L) { L.t++; L.f += n.rl || 0; L.a += n.rw || 0; } continue; }
    if (W) { W.w++; W.f += n.rw || 0; W.a += n.rl || 0; }
    if (L) { L.l++; L.f += n.rl || 0; L.a += n.rw || 0; }
  }
  const pct = r => (r.w + r.l + r.t ? (r.w + r.t / 2) / (r.w + r.l + r.t) : 0);
  const h2h = (x, y) => games.filter(n => n.winner && !n.tie && ((n.winner === x && n.loser === y) || (n.winner === y && n.loser === x))).reduce((s, n) => s + (n.winner === x ? 1 : -1), 0);
  const list = Object.values(rec).sort((x, y) => pct(y) - pct(x) || (y.f - y.a) - (x.f - x.a) || x.a - y.a || x.seed - y.seed);
  // Head to head settles two teams tied on record.
  for (let i = 0; i + 1 < list.length; i++) {
    const x = list[i], y = list[i + 1];
    if (pct(x) !== pct(y)) continue;
    if ((i > 0 && pct(list[i - 1]) === pct(x)) || (i + 2 < list.length && pct(list[i + 2]) === pct(x))) continue;
    if (h2h(y.team, x.team) > 0) [list[i], list[i + 1]] = [y, x];
  }
  return { teams: list, done: games.length > 0 && games.every(n => n.winner) };
}

// A series' winner and loser once a team has won most of its games.
export function seriesResult(ev, key) {
  const games = ev.nodes.filter(n => n.series === key);
  if (!games.length) return null;
  const need = Math.floor(games.length / 2) + 1, wins = {};
  let a = null, b = null;
  for (const g of games) {
    if (!g.winner) continue;
    if (g.loser === BYE) return { winner: g.winner, loser: BYE };
    if (g.tie) continue;
    wins[g.winner] = (wins[g.winner] || 0) + 1;
    if (!a) { a = g.winner; b = g.loser; }
  }
  const w = Object.keys(wins).find(t => wins[t] >= need);
  return w ? { winner: w, loser: w === a ? b : a } : null;
}

export function resolveRef(ev, ref) {
  if (!ref) return null;
  if (ref.bye) return BYE;
  if ('seed' in ref) return ev.seeds[ref.seed] ?? BYE;
  if (ref.w || ref.l) { const n = nodeOf(ev, ref.w || ref.l); return n ? (ref.w ? n.winner : n.loser) || null : null; }
  if (ref.sw || ref.sl) { const r = seriesResult(ev, ref.sw || ref.sl); return r ? (ref.sw ? r.winner : r.loser) || null : null; }
  if (ref.rs) {
    const teams = [];
    for (const x of ref.of || []) { const t = resolveRef(ev, x); if (!t) return null; if (t !== BYE) teams.push(t); }
    teams.sort((x, y) => ev.seeds.indexOf(x) - ev.seeds.indexOf(y));
    return teams[ref.rs - 1] || BYE;
  }
  if (ref.pool) { const st = poolStandings(ev, ref.pool); return st?.done ? st.teams[ref.place - 1]?.team || BYE : null; }
  if (ref.place) {
    const rows = [];
    for (const p of ev.pools || []) { const st = poolStandings(ev, p.key); if (!st?.done) return null; if (st.teams[ref.place - 1]) rows.push(st.teams[ref.place - 1]); }
    const pct = r => (r.w + r.l + r.t ? (r.w + r.t / 2) / (r.w + r.l + r.t) : 0);
    rows.sort((x, y) => pct(y) - pct(x) || (y.f - y.a) - (x.f - x.a) || x.a - y.a || x.seed - y.seed);
    return rows[ref.rank - 1]?.team || BYE;
  }
  return null;
}

// Whether a game happens: 'yes', 'no', or 'wait' (not known yet).
export function condState(ev, node) {
  const c = node.cond;
  if (!c) return 'yes';
  if (c.ifWins) {
    const g = nodeOf(ev, c.ifWins);
    if (!g?.winner) return 'wait';
    return g.winner === resolveRef(ev, g[c.slot || 'b']) ? 'yes' : 'no';
  }
  if (c.split) {
    const [x, y] = c.split.map(k => nodeOf(ev, k));
    if (!x?.winner || !y?.winner) return 'wait';
    return x.winner !== y.winner ? 'yes' : 'no';
  }
  if (c.untilWins) {
    const wins = {};
    for (const k of c.games || []) {
      const g = nodeOf(ev, k);
      if (!g) continue;
      if (!g.winner) { if (condState(ev, g) === 'no') continue; return 'wait'; }
      wins[g.winner] = (wins[g.winner] || 0) + 1;
    }
    return Object.values(wins).some(n => n >= c.untilWins) ? 'no' : 'yes';
  }
  return 'yes';
}

// The champion: the winner of the last game in `final` that was played; a
// game that turned out not to be needed is skipped.
export function bracketChampion(ev) {
  const fin = ev.final?.length ? ev.final : [ev.nodes[ev.nodes.length - 1]?.key];
  for (let i = fin.length - 1; i >= 0; i--) {
    const n = nodeOf(ev, fin[i]);
    if (!n) continue;
    if (n.winner) return n.winner === BYE ? null : n.winner;
    if (condState(ev, n) === 'no') continue;
    return null;
  }
  return null;
}

// ---------- describing ----------
export function refText(br, ref) {
  if (!ref) return '—';
  if (ref.bye) return 'Bye';
  if ('seed' in ref) return `No. ${ref.seed + 1} seed`;
  if (ref.w || ref.l) { const g = br.games.find(x => x.key === (ref.w || ref.l)); return `${ref.w ? 'Winner' : 'Loser'} of ${g?.code || ref.w || ref.l}`; }
  if (ref.sw || ref.sl) return `${ref.sw ? 'Winner' : 'Loser'} of the ${ref.sw || ref.sl} series`;
  if (ref.rs) return `${ref.rs === 1 ? 'Best' : `${ordinal(ref.rs)}-best`} seed left`;
  if (ref.pool) { const p = (br.pools || []).find(x => x.key === ref.pool); return `${p?.name || 'Pool ' + ref.pool} ${ordinal(ref.place)}`; }
  if (ref.place) return `${ref.rank === 1 ? 'Best' : ordinal(ref.rank) + '-best'} ${ordinal(ref.place)}-place team`;
  return '—';
}
export function condText(br, g) {
  const c = g.cond;
  if (!c) return '';
  const code = k => br.games.find(x => x.key === k)?.code || k;
  if (c.ifWins) return `Only if ${refText(br, br.games.find(x => x.key === c.ifWins)?.[c.slot || 'b'])} wins ${code(c.ifWins)}`;
  if (c.split) return `Only if ${code(c.split[0])} and ${code(c.split[1])} split`;
  if (c.untilWins) return `Only until a team wins ${c.untilWins} of ${(c.games || []).map(code).join(', ')}`;
  return '';
}

// ---------- checking ----------
// Errors stop a bracket from being played; warnings are worth a look.
export function validate(br) {
  const errors = [], warnings = [];
  const N = br.teams | 0;
  if (!(N >= 2 && N <= 32)) errors.push('A bracket needs 2 to 32 teams.');
  const keys = new Set();
  for (const g of br.games || []) { if (keys.has(g.key)) errors.push(`Two games are called ${g.key}.`); keys.add(g.key); }
  const byKey = Object.fromEntries((br.games || []).map(g => [g.key, g]));
  const poolKeys = new Set((br.pools || []).map(p => p.key));
  const entered = new Map(); // seed -> where it first plays
  const seriesKeys = new Set((br.games || []).filter(g => g.series).map(g => g.series));
  const seriesEnd = k => Math.max(...(br.games || []).filter(x => x.series === k).map(gameTime));
  // Where a team comes from, for games and re-seeds alike: the error, if any.
  const sourceError = (g, r) => {
    if (r.w || r.l) {
      const src = byKey[r.w || r.l];
      if (!src) return `${g.code}: game ${r.w || r.l} doesn't exist.`;
      if (gameTime(src) >= gameTime(g)) return `${g.code} comes before (or with) ${src.code}, which it waits on.`;
    } else if (r.sw || r.sl) {
      if (!seriesKeys.has(r.sw || r.sl)) return `${g.code}: series ${r.sw || r.sl} doesn't exist.`;
      if (seriesEnd(r.sw || r.sl) >= gameTime(g)) return `${g.code} comes before the ${r.sw || r.sl} series ends.`;
    }
    return null;
  };
  const rsSeeds = new Set(), consumed = new Set(), rsGroups = {};
  const walkRs = (g, r) => {
    const k = JSON.stringify(r.of || []);
    (rsGroups[k] ||= []).push(r.rs);
    if (!(r.of || []).length) errors.push(`${g.code}: a re-seed needs teams to choose from.`);
    if (r.rs > (r.of || []).length) errors.push(`${g.code}: re-seeded No. ${r.rs} of only ${(r.of || []).length} teams.`);
    for (const x of r.of || []) {
      if ('seed' in x) rsSeeds.add(x.seed);
      else if (x.rs) walkRs(g, x);
      else { const e = sourceError(g, x); if (e) errors.push(e); if (x.w) consumed.add('W:' + x.w); if (x.l) consumed.add('L:' + x.l); if (x.sw) consumed.add('SW:' + x.sw); if (x.sl) consumed.add('SL:' + x.sl); }
    }
  };
  for (const p of br.pools || []) {
    if (!p.seeds?.length) errors.push(`${p.name} has no teams.`);
    for (const s of p.seeds || []) { if (s < 0 || s >= N) errors.push(`${p.name} has a seed outside 1–${N}.`); if (entered.has(s)) errors.push(`No. ${s + 1} seed is placed twice.`); entered.set(s, p.name); }
    const pg = (br.games || []).filter(g => g.pool === p.key);
    if (!pg.length) errors.push(`${p.name} has no games.`);
    for (const g of pg) for (const r of [g.a, g.b]) if (!(r && 'seed' in r && p.seeds.includes(r.seed))) errors.push(`${g.code}: a ${p.name} game must be between ${p.name} teams.`);
  }
  for (const g of br.games || []) {
    if (!DAYS.includes(g.day)) errors.push(`${g.code}: pick a day.`);
    for (const side of ['a', 'b']) {
      const r = g[side];
      if (!r) { errors.push(`${g.code}: both teams need a source.`); continue; }
      if (r.bye) { if (g.pool) errors.push(`${g.code}: a pool game can't be against a bye.`); continue; }
      if ('seed' in r) {
        if (r.seed < 0 || r.seed >= N) errors.push(`${g.code}: seed ${r.seed + 1} is outside 1–${N}.`);
        else if (!g.pool) { if (entered.has(r.seed) && entered.get(r.seed) !== g.code) errors.push(`No. ${r.seed + 1} seed is placed twice (${entered.get(r.seed)} and ${g.code}).`); entered.set(r.seed, g.code); }
      } else if (r.w || r.l || r.sw || r.sl) {
        const e = sourceError(g, r); if (e) errors.push(e);
      } else if (r.rs) {
        walkRs(g, r);
      } else if (r.pool) {
        if (!poolKeys.has(r.pool)) errors.push(`${g.code}: pool ${r.pool} doesn't exist.`);
        else { const last = Math.max(...(br.games || []).filter(x => x.pool === r.pool).map(gameTime)); if (last >= gameTime(g)) errors.push(`${g.code} comes before ${r.pool}'s pool games end.`); }
        const p = (br.pools || []).find(x => x.key === r.pool);
        if (p && r.place > p.seeds.length) errors.push(`${g.code}: ${p.name} has only ${p.seeds.length} teams.`);
      } else if (r.place) {
        if (!(br.pools || []).length) errors.push(`${g.code}: there are no pools.`);
      }
    }
  }
  // Each winner and loser should go somewhere at most once.
  const used = {};
  for (const g of br.games || []) for (const r of [g.a, g.b]) if (r && (r.w || r.l || r.sw || r.sl)) { const k = r.w ? 'W:' + r.w : r.l ? 'L:' + r.l : r.sw ? 'SW:' + r.sw : 'SL:' + r.sl; used[k] = (used[k] || 0) + 1; }
  const what = k => (k.startsWith('S') ? `the ${k.slice(3)} series` : byKey[k.slice(2)]?.code || k.slice(2));
  for (const [k, n] of Object.entries(used)) if (n > 1) errors.push(`The ${k[0] === 'W' || k.startsWith('SW') ? 'winner' : 'loser'} of ${what(k)} is sent to ${n} games.`);
  for (const k of consumed) if (used[k]) errors.push(`The ${k[0] === 'W' || k.startsWith('SW') ? 'winner' : 'loser'} of ${what(k)} is both re-seeded and sent to a game.`);
  for (const [k, ranks] of Object.entries(rsGroups)) {
    const n = JSON.parse(k).length, seen = new Set();
    for (const r of ranks) { if (seen.has(r)) errors.push(`Re-seeded No. ${r} is sent to two games.`); seen.add(r); }
    if (n && seen.size < n) warnings.push(`A re-seeded round leaves ${n - seen.size} team(s) without a game.`);
  }
  for (const s of rsSeeds) { if (entered.has(s)) errors.push(`No. ${s + 1} seed is placed twice (${entered.get(s)} and a re-seed).`); else entered.set(s, 're-seed'); }
  for (const k of seriesKeys) { const n = (br.games || []).filter(x => x.series === k).length; if (n < 2) warnings.push(`The ${k} series has only one game.`); }
  for (const s of Array.from({ length: N }, (_, i) => i)) if (!entered.has(s)) errors.push(`No. ${s + 1} seed never plays.`);
  // Pool places used twice.
  const places = {};
  for (const g of br.games || []) for (const r of [g.a, g.b]) if (r?.pool) { const k = `${r.pool}${r.place}`; places[k] = (places[k] || 0) + 1; }
  for (const [k, n] of Object.entries(places)) if (n > 1) errors.push(`Pool ${k[0]}'s ${ordinal(+k.slice(1))} place is sent to ${n} games.`);
  if (!(br.final || []).length || br.final.some(k => !byKey[k])) errors.push('Pick the game (or games) that decide the champion.');
  for (const g of br.games || []) {
    const c = g.cond;
    if (!c) continue;
    for (const k of c.ifWins ? [c.ifWins] : c.split || c.games || []) if (!byKey[k]) errors.push(`${g.code}: its condition names a game that doesn't exist.`);
  }
  // A winner nobody plays (except the champion's games): a dead end.
  if (!errors.length) {
    const fin = new Set(br.final);
    for (const g of br.games) if (!g.pool && !g.series && !fin.has(g.key) && !used['W:' + g.key] && !consumed.has('W:' + g.key) && !(br.games.some(x => x.cond && (x.cond.ifWins === g.key || x.cond.split?.includes(g.key) || x.cond.games?.includes(g.key)))))
      warnings.push(`The winner of ${g.code} doesn't go anywhere.`);
    for (const k of seriesKeys) if (!used['SW:' + k] && !consumed.has('SW:' + k) && !br.games.some(x => x.series === k && fin.has(x.key))) warnings.push(`The winner of the ${k} series doesn't go anywhere.`);
  }
  // The owner's rule: nobody ever plays more than two games in a day. Played out many ways to see if anyone could.
  if (!errors.length) {
    let x = 7; const days = new Set(), r = () => (x = (x * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 60; i++) for (const d of simulate(br, r).heavyDays) days.add(d);
    for (const d of DAYS) if (days.has(d)) errors.push(`A team could play three games on ${DAY_NAMES[d]}. Two is the most in a day, so move a game to another day.`);
  }
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

// Play a bracket with made-up results (better seeds win a bit more often):
// the champion, every game's teams and winner, and how many games each team
// played on a day (warnings for three or more).
export function simulate(br, rand = Math.random) {
  const seeds = Array.from({ length: br.teams }, (_, i) => `Seed ${i + 1}`);
  const ev = { seeds, pools: br.pools || [], final: br.final, nodes: br.games.map(g => ({ ...g, winner: null, loser: null })) };
  const order = [...ev.nodes].sort((x, y) => gameTime(x) - gameTime(y));
  const played = [];
  for (let pass = 0; pass < order.length + 2; pass++) {
    let moved = false;
    for (const n of order) {
      if (n.winner || n.skip) continue;
      const st = condState(ev, n);
      if (st === 'no') { n.skip = true; moved = true; continue; }
      if (st === 'wait') continue;
      const a = resolveRef(ev, n.a), b = resolveRef(ev, n.b);
      if (!a || !b) continue;
      if (a === BYE || b === BYE) { n.winner = a === BYE ? b : a; n.loser = BYE; moved = true; continue; }
      const sa = seeds.indexOf(a), sb = seeds.indexOf(b);
      const pA = 0.5 + Math.max(-0.25, Math.min(0.25, (sb - sa) * 0.03));
      const aw = rand() < pA;
      n.winner = aw ? a : b; n.loser = aw ? b : a; n.rw = 3 + Math.floor(rand() * 5); n.rl = Math.floor(rand() * n.rw);
      n.teams = [a, b]; played.push(n); moved = true;
    }
    if (!moved) break;
  }
  const perDay = {};
  for (const n of played) for (const t of n.teams) { const k = `${t}|${n.day}`; perDay[k] = (perDay[k] || 0) + 1; }
  const heavy = Object.entries(perDay).filter(([, c]) => c >= 3).map(([k, c]) => `${k.split('|')[0]} plays ${c} games on ${DAY_NAMES[k.split('|')[1]]}`);
  const heavyDays = [...new Set(Object.entries(perDay).filter(([, c]) => c >= 3).map(([k]) => k.split('|')[1]))];
  const stuck = ev.nodes.filter(n => !n.winner && !n.skip).map(n => n.code);
  const champion = bracketChampion(ev);
  const games = Object.values(perDay).length ? Math.max(...seeds.map(t => played.filter(n => n.teams.includes(t)).length)) : 0;
  return { champion, nodes: ev.nodes, played: played.length, stuck, heavy, heavyDays, maxGames: games };
}

// ---------- templates ----------
const pad = (n, w = 2) => String(n).padStart(w, '0');
let uid = 0;
export const newId = () => `b-${Date.now().toString(36)}${(uid++).toString(36)}`;
// Days for rounds that end on `last` (default Sunday).
function roundDays(count, last = 'Sun') {
  const end = DAYS.indexOf(last);
  return Array.from({ length: count }, (_, i) => DAYS[Math.max(0, end - (count - 1 - i))]);
}
// Finals as one game or a best of three (G2 flips home and away, G3 only if
// they split). `site` 'home' plays them at the higher seed's field.
function addFinal(games, a, b, day, series, labelBase = 'Championship', site = null) {
  const at = site === 'home' ? { site: 'home' } : {};
  if (series !== 3) { games.push({ key: 'CH', code: 'Final', label: labelBase, day, order: 99, a, b, sec: 'F', col: 0, ...at }); return ['CH']; }
  const d = DAYS.indexOf(day), d1 = DAYS[Math.max(0, d - 1)];
  games.push({ key: 'F1', code: 'Final 1', label: `${labelBase} (game 1)`, day: d1, order: 98, a, b, sec: 'F', col: 0, ...at });
  games.push({ key: 'F2', code: 'Final 2', label: `${labelBase} (game 2)`, day, order: 98, a: { w: 'F1' }, b: { l: 'F1' }, flip: 'F1', sec: 'F', col: 1, ...at });
  // Game 2 is the same two teams: slot a/b refer to F1's winner/loser.
  games.push({ key: 'F3', code: 'Final 3', label: `${labelBase} (game 3, if necessary)`, day, order: 99, a: { w: 'F2' }, b: { l: 'F2' }, cond: { split: ['F1', 'F2'] }, sec: 'F', col: 2, ...at });
  return ['F1', 'F2', 'F3'];
}
// A best-of-three series (`series` = its code): game 1 on `day1`, games 2
// and 3 on `day2` (game 2 flips home and away; game 3 only if they split).
// Returns the ref to its winner.
function addSeries(games, { key, code, label, a, b, day1, day2, order, col, site }) {
  const at = site === 'home' ? { site: 'home' } : {};
  const k = n => `${key}-G${n}`;
  games.push({ key: k(1), code: `${code} G1`, label: `${label} (game 1)`, day: day1, order, a, b, series: code, sec: 'W', col, ...at });
  games.push({ key: k(2), code: `${code} G2`, label: `${label} (game 2)`, day: day2, order, a: { w: k(1) }, b: { l: k(1) }, flip: k(1), series: code, sec: 'W', col, ...at });
  games.push({ key: k(3), code: `${code} G3`, label: `${label} (game 3, if necessary)`, day: day2, order: order + 50, a: { w: k(2) }, b: { l: k(2) }, cond: { untilWins: 2, games: [k(1), k(2)] }, series: code, sec: 'W', col, ...at });
  return { sw: code };
}
const ROUND_NAMES = ['Final', 'Semifinal', 'Quarterfinal'];
const roundName = (fromEnd, ri) => ROUND_NAMES[fromEnd] || `Round ${ri + 1}`;

// Single elimination. `entry[i]` is the round the (i+1)-th seed starts in
// (1 = first round; 2 = a bye; 3 = a double bye ...). With no entry, the
// field is padded to a power of two and the top seeds get the byes. Each
// round pairs the best remaining slot (by the best seed that can reach it)
// with the worst; with `reseed`, every round after the first pairs the best
// seed left with the worst left instead. `best[r]` (1 or 3) and `sites[r]`
// ('host' or 'home') set each round's games (r from 0; the last is the
// final, which `finalSeries` 3 also makes a best of three).
export function singleElimTemplate({ teams, entry = null, finalSeries = 1, best = [], sites = [], reseed = false }) {
  const N = teams;
  if (!entry) {
    const p = 2 ** Math.ceil(Math.log2(Math.max(2, N)));
    entry = Array.from({ length: N }, (_, i) => (i < p - N ? 2 : 1));
  }
  // The rounds' pairings (refs filled in once the games exist).
  const plan = [];
  let alive = [];
  for (let r = 1; r <= 12; r++) {
    const fresh = entry.map((e, i) => (e === r ? { ref: { seed: i }, top: i } : null)).filter(Boolean);
    alive = [...alive, ...fresh].sort((x, y) => x.top - y.top);
    const later = entry.some(e => e > r);
    if (alive.length === 1 && !later) break;
    if (alive.length < 2) continue;
    if (reseed && plan.length && alive.some(x => !('seed' in x.ref))) {
      const of = alive.map(x => x.ref);
      alive = alive.map((x, i) => ({ ref: { rs: i + 1, of }, top: i }));
    }
    const carry = alive.length % 2 ? [alive.shift()] : [];
    const pairs = [];
    for (let i = 0; i < alive.length / 2; i++) pairs.push([alive[i], alive[alive.length - 1 - i]]);
    plan.push(pairs);
    alive = [...carry, ...pairs.map((pair, i) => ({ ref: { round: plan.length, i }, top: Math.min(pair[0].top, pair[1].top) }))];
  }
  const R = plan.length;
  const bestOf = ri => (ri === R - 1 && finalSeries === 3 ? 3 : best[ri] === 3 ? 3 : 1);
  const slots = plan.map((_, ri) => (bestOf(ri) === 3 ? 2 : 1));
  const days = roundDays(slots.reduce((a, b) => a + b, 0));
  const games = [], outRef = {}; // `${round}-${i}` -> the winner's ref
  let final = [], d = 0;
  // A placeholder { round, i } becomes the ref to that game's (series') winner.
  const fix = ref => (ref.round ? outRef[`${ref.round}-${ref.i}`] : ref.rs ? { rs: ref.rs, of: ref.of.map(fix) } : ref);
  plan.forEach((pairs, ri) => {
    const fromEnd = R - 1 - ri, name = roundName(fromEnd, ri), site = sites[ri] === 'home' ? 'home' : null;
    const day1 = days[d], day2 = days[d + slots[ri] - 1];
    d += slots[ri];
    pairs.forEach(([x, y], i) => {
      const a = fix(x.ref), b = fix(y.ref);
      if (fromEnd === 0) { final = addFinal(games, a, b, day2, bestOf(ri), 'Championship', site); return; }
      const key = `R${ri + 1}-${i + 1}`, code = fromEnd <= 2 ? `${['F', 'SF', 'QF'][fromEnd]}${pairs.length > 1 ? i + 1 : ''}` : key;
      if (bestOf(ri) === 3) outRef[`${ri + 1}-${i}`] = addSeries(games, { key, code, label: name, a, b, day1, day2, order: ri * 10 + i + 1, col: ri, site });
      else { games.push({ key, code, label: name, day: day1, order: ri * 10 + i + 1, a, b, sec: 'W', col: ri, ...(site ? { site } : {}) }); outRef[`${ri + 1}-${i}`] = { w: key }; }
    });
  });
  return { teams: N, pools: [], games, final, roundNames: plan.map((_, ri) => roundName(R - 1 - ri, ri)) };
}

// Double elimination (the field padded to a power of two with byes for the
// top seeds), an elimination bracket fed by the winners' bracket losers, and
// a championship between the two bracket winners, plus an "if necessary"
// game when the team from the elimination bracket wins it.
export function doubleElimTemplate({ teams, ifNecessary = true }) {
  const N = teams, p = 2 ** Math.ceil(Math.log2(Math.max(4, N))), k = Math.log2(p);
  const order = seedOrder(p);
  const games = [];
  const W = [];
  let refs = [];
  const slot = s => (s < N ? { seed: s } : { bye: true });
  for (let i = 0; i < order.length; i += 2) refs.push(slot(order[i]), slot(order[i + 1]));
  for (let r = 1; r <= k; r++) {
    W[r] = [];
    const next = [];
    for (let i = 0; i < refs.length; i += 2) {
      const key = `W${r}-${i / 2 + 1}`, last = r === k;
      games.push({ key, code: last ? 'W-Final' : `W${r}-${i / 2 + 1}`, label: last ? 'Winners final' : `Winners round ${r}`, a: refs[i], b: refs[i + 1], sec: 'W', col: r - 1 });
      W[r].push(key); next.push({ w: key });
    }
    refs = next;
  }
  let lr = 1, prev = [];
  const addL = (pairs, label) => {
    const keys = pairs.map(([a, b], i) => { const key = `L${lr}-${i + 1}`; games.push({ key, code: pairs.length > 1 ? key : `L${lr}`, label, a, b, sec: 'L', col: lr - 1 }); return key; });
    lr++; return keys;
  };
  prev = addL(Array.from({ length: W[1].length / 2 }, (_, i) => [{ l: W[1][2 * i] }, { l: W[1][2 * i + 1] }]), 'Elimination round 1');
  for (let j = 1; j <= k - 1; j++) {
    const drop = [...W[j + 1]].reverse(), last = j === k - 1;
    prev = addL(prev.map((key, i) => [{ w: key }, { l: drop[i] }]), last ? 'Elimination final' : `Elimination round ${lr}`);
    if (!last) prev = addL(Array.from({ length: prev.length / 2 }, (_, i) => [{ w: prev[2 * i] }, { w: prev[2 * i + 1] }]), `Elimination round ${lr}`);
  }
  games.push({ key: 'CH', code: 'Final', label: 'Championship', a: { w: W[k][0] }, b: { w: prev[0] }, sec: 'F', col: 0 });
  if (ifNecessary) games.push({ key: 'IF', code: 'If necessary', label: 'Championship (if necessary)', a: { w: 'CH' }, b: { l: 'CH' }, cond: { ifWins: 'CH', slot: 'b' }, flip: 'CH', sec: 'F', col: 1 });
  // Days: by depth, the championship on Sunday (the if-necessary game right after).
  const byKey = Object.fromEntries(games.map(g => [g.key, g]));
  const depth = g => g._d ??= 1 + Math.max(0, ...[g.a, g.b].map(r => (r && (r.w || r.l) && r.w !== 'CH' && r.l !== 'CH' ? depth(byKey[r.w || r.l]) : 0)));
  const max = Math.max(...games.filter(g => g.key !== 'IF').map(depth));
  const spread = Math.min(7, max) / max;
  for (const g of games) { const d = g.key === 'IF' ? max : depth(g); g.day = DAYS[Math.max(0, 6 - Math.round((max - d) * spread))]; g.order = g.key === 'IF' ? max + 1 : d; delete g._d; }
  return { teams: N, pools: [], games, final: ifNecessary ? ['CH', 'IF'] : ['CH'], roundNames: [] };
}
// The standard bracket order of seeds (0-based) for a field of p.
function seedOrder(p) {
  let o = [0];
  while (o.length < p) { const n = o.length * 2; o = o.flatMap(s => [s, n - 1 - s]); }
  return o;
}

// Pool play: the teams dealt into pools like a snake (1, 2, 3, 4, then 8,
// 7, 6, 5 ...), a round robin in each pool, then the playoff:
//   'final'  the two pool winners (two pools), or the best two pool winners
//   'semis'  semifinals and a final: two pools send their top two (A1 v B2,
//            B1 v A2); four pools send their winners (A v D, B v C);
//            three pools send the winners and the best second-place team
// `poolDays` is how many days the pool games take.
// `best[r]` and `sites[r]` set the playoff rounds (semifinals, final) as in
// singleElimTemplate.
export function poolPlayTemplate({ teams, pools = 2, advance = 'semis', poolDays = 2, finalSeries = 1, best = [], sites = [] }) {
  const N = teams, P = Math.max(1, Math.min(pools, Math.floor(N / 2)));
  const letters = 'ABCDEFGH';
  const pl = Array.from({ length: P }, (_, i) => ({ key: letters[i], name: `Pool ${letters[i]}`, seeds: [] }));
  for (let s = 0; s < N; s++) { const row = Math.floor(s / P), i = s % P; pl[row % 2 ? P - 1 - i : i].seeds.push(s); }
  const semisRound = !(advance === 'final' || P === 1);
  const fs = finalSeries === 3 || best[semisRound ? 1 : 0] === 3 ? 3 : 1, ss = semisRound && best[0] === 3 ? 3 : 1;
  const siteOf = r => (sites[r] === 'home' ? 'home' : null);
  const playoffDays = (fs === 3 ? 2 : 1) + (semisRound ? (ss === 3 ? 2 : 1) : 0);
  // More days than asked for if that's what it takes to keep everyone at two games a day.
  const biggest = Math.max(...pl.map(p => p.seeds.length));
  poolDays = Math.min(7 - playoffDays, Math.max(poolDays, Math.ceil((biggest - (biggest % 2 ? 0 : 1)) / 2)));
  const allDays = roundDays(poolDays + playoffDays);
  const games = [];
  for (const p of pl) {
    const rr = roundRobin(p.seeds);
    rr.forEach((round, ri) => {
      const day = allDays[Math.min(poolDays - 1, Math.floor(ri * poolDays / rr.length))];
      round.forEach(([x, y], gi) => games.push({ key: `${p.key}${ri + 1}-${gi + 1}`, code: `${p.key}${games.filter(g => g.pool === p.key).length + 1}`, label: `${p.name}`, day, order: ri * 10 + gi + 1, a: { seed: x }, b: { seed: y }, pool: p.key, sec: 'P', col: ri }));
    });
  }
  const playDays = allDays.slice(poolDays);
  let final = [];
  if (advance === 'final' || P === 1) {
    const [a, b] = P === 1 ? [{ pool: 'A', place: 1 }, { pool: 'A', place: 2 }] : P === 2 ? [{ pool: 'A', place: 1 }, { pool: 'B', place: 1 }] : [{ place: 1, rank: 1 }, { place: 1, rank: 2 }];
    final = addFinal(games, a, b, playDays[playDays.length - 1], fs, 'Championship', siteOf(0));
  } else {
    let semis;
    if (P === 2) semis = [[{ pool: 'A', place: 1 }, { pool: 'B', place: 2 }], [{ pool: 'B', place: 1 }, { pool: 'A', place: 2 }]];
    else if (P === 3) semis = [[{ place: 1, rank: 1 }, { place: 2, rank: 1 }], [{ place: 1, rank: 2 }, { place: 1, rank: 3 }]];
    else semis = [[{ pool: 'A', place: 1 }, { pool: 'D', place: 1 }], [{ pool: 'B', place: 1 }, { pool: 'C', place: 1 }]];
    const won = semis.map(([a, b], i) => {
      if (ss === 3) return addSeries(games, { key: `SF${i + 1}`, code: `SF${i + 1}`, label: 'Semifinal', a, b, day1: playDays[0], day2: playDays[1], order: i + 1, col: 0, site: siteOf(0) });
      games.push({ key: `SF${i + 1}`, code: `SF${i + 1}`, label: 'Semifinal', day: playDays[0], order: i + 1, a, b, sec: 'W', col: 0, ...(siteOf(0) ? { site: 'home' } : {}) });
      return { w: `SF${i + 1}` };
    });
    final = addFinal(games, won[0], won[1], playDays[playDays.length - 1], fs, 'Championship', siteOf(1));
  }
  return { teams: N, pools: pl, games, final, roundNames: semisRound ? ['Semifinal', 'Final'] : ['Final'] };
}
// A round robin (circle method): rounds of pairs.
export function roundRobin(list) {
  const t = [...list];
  if (t.length % 2) t.push(null);
  const n = t.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const round = [];
    for (let i = 0; i < n / 2; i++) { const x = t[i], y = t[n - 1 - i]; if (x != null && y != null) round.push(r % 2 ? [y, x] : [x, y]); }
    rounds.push(round);
    t.splice(1, 0, t.pop());
  }
  return rounds;
}

// A bracket ready to save: id, name, version.
export function finish(br, name) {
  return { v: 1, id: br.id || newId(), name: name || br.name || 'New bracket', teams: br.teams, pools: br.pools || [], games: br.games, final: br.final, updated: new Date().toISOString() };
}
export const TEMPLATES = [
  ['single', 'Single elimination (byes for the top seeds)'],
  ['byes', 'Single elimination with your own byes (double, triple ...)'],
  ['double', 'Double elimination'],
  ['pool-final', 'Pool play to a final'],
  ['pool-semis', 'Pool play to semifinals and a final'],
  ['blank', 'Blank: build it game by game'],
];
export { pad };
