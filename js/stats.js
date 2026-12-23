// Player and team statistics, added up from every game's box score.

import { BAT, PIT } from './game.js?v=20261222163457';
import { playerIndex } from './roster.js?v=20261222163457';
import { isFinal } from './standings.js?v=20261222163457';

const newBat = () => ({ g: 0, gs: 0, ab: 0, r: 0, h: 0, rbi: 0, bb: 0, k: 0, d: 0, t: 0, hr: 0, sb: 0, cs: 0, hbp: 0, sf: 0, gdp: 0, sh: 0, e: 0 });
const newPit = () => ({ g: 0, gs: 0, cg: 0, sho: 0, w: 0, l: 0, sv: 0, bf: 0, outs: 0, h: 0, r: 0, er: 0, bb: 0, k: 0, hr: 0, hbp: 0, np: 0, wp: 0 });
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
  return { bat, pit, teams, games };
}

// Enough playing time to lead the league in a rate stat: two plate
// appearances, or two thirds of an inning, for each game the team has played.
export const qualifiedBat = (st, b) => b.pa >= 2 * (st.teams[b.school]?.g || 0);
export const qualifiedPit = (st, p) => p.outs >= 2 * (st.teams[p.school]?.g || 0);

export const playerOf = (season, id) => playerIndex(season).get(id) || null;
