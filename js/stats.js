// Player and team statistics, added up from every game's box score.

import { BAT, PIT } from './game.js?v=20261225123500';
import { playerIndex, batSide } from './roster.js?v=20261225123500';
import { isFinal } from './standings.js?v=20261225123500';

export const newBat = () => ({ g: 0, gs: 0, ab: 0, r: 0, h: 0, rbi: 0, bb: 0, k: 0, d: 0, t: 0, hr: 0, sb: 0, cs: 0, hbp: 0, sf: 0, gdp: 0, sh: 0, e: 0, war: 0 });
const newPit = () => ({ g: 0, gs: 0, cg: 0, sho: 0, w: 0, l: 0, sv: 0, bf: 0, outs: 0, h: 0, r: 0, er: 0, bb: 0, k: 0, hr: 0, hbp: 0, np: 0, wp: 0, war: 0 });
const BK = [['ab', BAT.AB], ['r', BAT.R], ['h', BAT.H], ['rbi', BAT.RBI], ['bb', BAT.BB], ['k', BAT.K], ['d', BAT.D], ['t', BAT.T], ['hr', BAT.HR], ['sb', BAT.SB], ['cs', BAT.CS], ['hbp', BAT.HBP], ['sf', BAT.SF], ['gdp', BAT.GDP], ['sh', BAT.SH]];
const PK = [['bf', PIT.BF], ['outs', PIT.OUTS], ['h', PIT.H], ['r', PIT.R], ['er', PIT.ER], ['bb', PIT.BB], ['k', PIT.K], ['hr', PIT.HR], ['hbp', PIT.HBP], ['np', PIT.NP], ['wp', PIT.WP]];

export function rates(b) {
  const on = b.ab + b.bb + b.hbp + b.sf, pa = on + b.sh, tb = b.h + b.d + 2 * b.t + 3 * b.hr;
  const avg = b.ab ? b.h / b.ab : 0, obp = on ? (b.h + b.bb + b.hbp) / on : 0, slg = b.ab ? tb / b.ab : 0;
  return Object.assign(b, { pa, tb, avg, obp, slg, ops: obp + slg });
}
// ERA per seven innings, as in college softball.
export function pitchRates(p) {
  const ip = p.outs / 3;
  return Object.assign(p, { era: p.outs ? (p.er * 7) / ip : p.er ? Infinity : 0, whip: p.outs ? (p.h + p.bb) / ip : 0, k7: p.outs ? (p.k * 7) / ip : 0, bb7: p.outs ? (p.bb * 7) / ip : 0, baa: p.bf - p.bb - p.hbp ? p.h / (p.bf - p.bb - p.hbp) : 0 });
}
// Several lines added into one ('bat' or 'pit'). Averages, ERA and the like
// come from the added-up numbers, not from averaging the lines.
export function totalLine(kind, lines) {
  const t = kind === 'bat' ? newBat() : newPit();
  for (const x of lines) for (const k of Object.keys(t)) t[k] += x[k] || 0;
  return kind === 'bat' ? rates(t) : pitchRates(t);
}
export const ipText = outs => `${Math.floor(outs / 3)}.${outs % 3}`;

// One player's line from one game's box, or null: { bat, pit, dec }.
export function gameLine(g, id) {
  const B = g.box, i = B ? B.ids.indexOf(id) : -1;
  if (i < 0) return null;
  for (const k of ['away', 'home']) {
    const bat = B[k].bat.find(x => x[0] === i), pit = B[k].pit.find(x => x[0] === i);
    if (bat || pit) return { side: k, bat: bat || null, pit: pit || null, dec: B.w === i ? 'W' : B.l === i ? 'L' : B.s === i ? 'SV' : '' };
  }
  return null;
}

// { bat: { id: line }, pit: { id: line }, teams: { school: { bat, pit, g } }, games }
export function seasonStats(season, filter = null) {
  const bat = {}, pit = {}, teams = {};
  let games = 0;
  for (const g of season.games) {
    const B = g.box;
    if (!B || !isFinal(g) || (filter && !filter(g))) continue;
    games++;
    for (const k of ['away', 'home']) {
      const S = B[k], school = g[k], T = (teams[school] ||= { g: 0, bat: newBat(), pit: newPit() });
      T.g++; T.bat.g++; T.pit.g++; T.pit.gs++;
      for (const x of S.bat) {
        const b = (bat[B.ids[x[0]]] ||= Object.assign(newBat(), { id: B.ids[x[0]], school }));
        b.g++; if (!x[BAT.IN]) b.gs++;
        for (const [n, i] of BK) { const v = x[i] || 0; b[n] += v; T.bat[n] += v; }
      }
      for (const [i, n] of S.err) { const id = B.ids[i]; (bat[id] ||= Object.assign(newBat(), { id, school })).e += n; T.bat.e += n; }
      const opp = k === 'home' ? g.awayR : g.homeR;
      S.pit.forEach((x, n) => {
        const id = B.ids[x[0]], p = (pit[id] ||= Object.assign(newPit(), { id, school }));
        p.g++; if (!n) p.gs++;
        if (S.pit.length === 1) { p.cg++; T.pit.cg++; if (!opp) p.sho++; }
        if (B.w === x[0]) { p.w++; T.pit.w++; } if (B.l === x[0]) { p.l++; T.pit.l++; } if (B.s === x[0]) { p.sv++; T.pit.sv++; }
        for (const [nm, i] of PK) { const v = x[i] || 0; p[nm] += v; T.pit[nm] += v; }
      });
      if (!opp) T.pit.sho++;
    }
  }
  Object.values(bat).forEach(rates); Object.values(pit).forEach(pitchRates);
  for (const T of Object.values(teams)) { rates(T.bat); pitchRates(T.pit); }
  const st = { bat, pit, teams, games };
  addWar(season, st, filter);
  return st;
}

// ---------- left/right splits ----------
// Read from the plays of every game, so they go back as far as the box scores
// do. { bat: { id: { L, R } }, pit: { id: { L, R } } }: a hitter's lines against
// left- and right-handed pitchers, and what left- and right-handed batters did
// against a pitcher. `only` is one player, to skip the games he wasn't in.
const PA_KIND = new Set(['k', 'go', 'fo', 'po', 'lo', 'fc', 'dp', 'sf', 'sh', 'bb', 'ibb', 'hbp', 'sgl', 'dbl', 'tri', 'hr', 'err']);
const HIT_KEY = { sgl: null, dbl: 'd', tri: 't', hr: 'hr' };
export function seasonSplits(season, only = null, filter = null) {
  const ix = playerIndex(season), bat = {}, pit = {};
  const line = (o, id, hand) => ((o[id] ||= {})[hand] ||= Object.assign(newBat(), { id }));
  for (const g of season.games) {
    const B = g.box; if (!B || !isFinal(g) || (filter && !filter(g)) || (only && !B.ids.includes(only))) continue;
    const who = B.ids.map(id => ix.get(id)?.p || null);
    for (const half of B.plays) for (const [kind, i, j, , scored] of half) {
      if (!PA_KIND.has(kind)) continue;
      const b = who[i], p = who[j]; if (!b || !p || (only && b.id !== only && p.id !== only)) continue;
      const lines = [];
      if (!only || b.id === only) lines.push(line(bat, b.id, p.throws === 'L' ? 'L' : 'R'));
      if (!only || p.id === only) lines.push(line(pit, p.id, batSide(b, p)));
      for (const x of lines) {
        if (kind === 'bb' || kind === 'ibb') x.bb++; else if (kind === 'hbp' || kind === 'sf' || kind === 'sh') x[kind]++; else x.ab++;
        if (kind === 'k') x.k++;
        if (kind in HIT_KEY) { x.h++; if (HIT_KEY[kind]) x[HIT_KEY[kind]]++; }
        if (kind !== 'err' && kind !== 'dp') x.rbi += scored.length;
      }
    }
  }
  for (const o of [bat, pit]) for (const x of Object.values(o)) for (const l of Object.values(x)) rates(l);
  return { bat, pit };
}

// ---------- WAR ----------
// Wins above replacement: how many more games a team wins with this player than
// with the kind any program could find on its bench. It is worked out in runs
// and turned into wins, as in the pros:
//   hitters   what each time up was worth against an average hitter, steals,
//             errors against others at his position, and how hard the position is
//   pitchers  runs he saved against an average pitcher, half from what scored
//             and half from what he controls (strikeouts, walks, homers)
// Both are adjusted for the opponents faced and get credit for playing time.
// A team of replacement players would win 29.4% of its games, so there are
// always about 0.2 WAR to go around for every game a team plays.
const REPLACEMENT = 0.294, BAT_SHARE = 0.57;
// Runs per plate appearance for each point of the opponent's rating.
const OPPONENT = 0.0037;
// Runs a season of 162 games at each position is worth.
const POSITION = { C: 12.5, SS: 7.5, CF: 2.5, '2B': 2.5, '3B': 2.5, LF: -7.5, RF: -7.5, '1B': -12.5, DP: -17.5, P: -17.5 };
export const swingRuns = b => 0.47 * (b.h - b.d - b.t - b.hr) + 0.78 * b.d + 1.07 * b.t + 1.4 * b.hr + 0.32 * (b.bb + b.hbp) + 0.18 * b.sb - 0.4 * b.cs;

function addWar(season, st, filter) {
  const all = Object.values(st.teams), G = all.reduce((n, t) => n + t.g, 0);
  if (!G) return;
  const sum = (o, k) => all.reduce((n, t) => n + t[o][k], 0), T = Object.values(season.teams), avg = k => T.reduce((n, t) => n + t[k], 0) / (T.length || 1), off = avg('off'), arm = avg('pit');
  // Runs a win costs in this league, from how much teams score.
  const perWin = Math.max(4, (4 * sum('bat', 'r')) / G / 1.83);
  const faced = {}, spot = {}, starts = {}, errs = {};
  const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  for (const g of season.games) {
    const B = g.box; if (!B || !isFinal(g) || (filter && !filter(g))) continue;
    for (const k of ['away', 'home']) {
      const opp = season.teams[k === 'home' ? g.away : g.home], at = {};
      for (const x of B[k].bat) {
        const id = B.ids[x[0]], pos = x[BAT.POS].split('/')[0];
        if (opp) add(faced, id, (x[BAT.AB] + x[BAT.BB] + x[BAT.HBP] + x[BAT.SF]) * (opp.pit - arm) * OPPONENT);
        at[x[0]] = pos;
        if (!x[BAT.IN] && pos in POSITION) { add((spot[id] ||= {}), pos, 1); add(starts, pos, 1); }
      }
      if (opp) for (const x of B[k].pit) add(faced, `p${B.ids[x[0]]}`, x[PIT.BF] * (opp.off - off) * OPPONENT);
      for (const [i, n] of B[k].err) if (starts[at[i]] !== undefined || at[i] in POSITION) { add(errs, at[i], n); add((spot[B.ids[i]] ||= {}), `e${at[i]}`, n); }
    }
  }
  const started = Object.values(starts).reduce((a, b) => a + b, 0) || 1, usual = Object.entries(starts).reduce((n, [p, k]) => n + k * POSITION[p], 0) / started;
  const paAll = sum('bat', 'pa') || 1, swing = all.reduce((n, t) => n + swingRuns(t.bat), 0) / paAll;
  const spare = (0.5 - REPLACEMENT) * G * perWin, perPa = (spare * BAT_SHARE) / paAll;
  for (const b of Object.values(st.bat)) {
    let field = 0;
    for (const [k, n] of Object.entries(spot[b.id] || {})) field += k in POSITION ? (n * (POSITION[k] - usual)) / 162 + 0.45 * n * ((errs[k] || 0) / (starts[k] || 1)) : -0.45 * n;
    b.war = (swingRuns(b) - swing * b.pa + (faced[b.id] || 0) + field + perPa * b.pa) / perWin;
    if (st.teams[b.school]) st.teams[b.school].bat.war += b.war;
  }
  const outs = sum('pit', 'outs') || 1, own = p => (13 * p.hr + 3 * (p.bb + p.hbp) - 2 * p.k) / 9, er = sum('pit', 'er') / outs, level = er - all.reduce((n, t) => n + own(t.pit), 0) / outs, perOut = (spare * (1 - BAT_SHARE)) / outs;
  for (const p of Object.values(st.pit)) {
    p.war = (er * p.outs - 0.5 * p.er - 0.5 * (own(p) + level * p.outs) + (faced[`p${p.id}`] || 0) + perOut * p.outs) / perWin;
    if (st.teams[p.school]) st.teams[p.school].pit.war += p.war;
  }
  st.perWin = perWin;
}

// Enough playing time to lead the league in a rate stat: two plate
// appearances, or two thirds of an inning, for each game the team has played.
export const qualifiedBat = (st, b) => b.pa >= 2 * (st.teams[b.school]?.g || 0);
export const qualifiedPit = (st, p) => p.outs >= 2 * (st.teams[p.school]?.g || 0);

export const playerOf = (season, id) => playerIndex(season).get(id) || null;
