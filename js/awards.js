// Season awards: player, pitcher and freshman of the year, All-America and
// all-conference teams, nationally and for every conference.
//
// Each player gets a value in runs from his box scores: what he produced above
// an average player, plus credit for the strength of the pitching (or hitting)
// he faced, plus a little for playing time and for his team winning.
// Conference awards use the regular season; national awards use every game.
//
// awardsOf(season) keeps its answer in season.awards and only works it out
// again when a game, or a team's conference, changes.

import { BAT, PIT } from './game.js?v=20261222140034';
import { playerIndex } from './roster.js?v=20261222140034';
import { seasonStats, qualifiedBat, qualifiedPit } from './stats.js?v=20261222140034';
import { records, isFinal, isIndependent } from './standings.js?v=20261222140034';
import { hashStr } from './util.js?v=20261222140034';

const VERSION = 1;
// Runs a plate appearance is worth per point of the opponent's rating.
const OPP = 0.0037;
const SLOTS = n => [['P', n], ['C', 1], ['1B', 1], ['2B', 1], ['3B', 1], ['SS', 1], ['OF', 3], ['UT', 1]];
const FAMILY = { LF: 'OF', CF: 'OF', RF: 'OF' };

// { id: { id, school, cls, bat, pit, total, pos, sched } } in runs. `sched` is the
// part that comes from who he played.
export function playerValues(season, filter = null) {
  const st = seasonStats(season, filter), ix = playerIndex(season), recs = records(season, filter || undefined);
  const T = Object.values(season.teams), avg = k => T.reduce((n, t) => n + t[k], 0) / (T.length || 1), off = avg('off'), arm = avg('pit');
  const facedBat = {}, facedPit = {}, pos = {};
  for (const g of season.games) {
    const B = g.box; if (!B || !isFinal(g) || (filter && !filter(g))) continue;
    for (const k of ['away', 'home']) {
      const opp = season.teams[k === 'home' ? g.away : g.home]; if (!opp) continue;
      for (const x of B[k].bat) {
        const id = B.ids[x[0]], pa = x[BAT.AB] + x[BAT.BB] + x[BAT.HBP] + x[BAT.SF];
        facedBat[id] = (facedBat[id] || 0) + pa * (opp.pit - arm) * OPP;
        if (!x[BAT.IN]) { const p = x[BAT.POS].split('/')[0], f = p === 'P' ? 'DP' : FAMILY[p] || p; (pos[id] ||= {})[f] = (pos[id][f] || 0) + 1; }
      }
      for (const x of B[k].pit) { const id = B.ids[x[0]]; facedPit[id] = (facedPit[id] || 0) + x[PIT.BF] * (opp.off - off) * OPP; }
    }
  }
  const lw = b => 0.47 * (b.h - b.d - b.t - b.hr) + 0.78 * b.d + 1.07 * b.t + 1.4 * b.hr + 0.32 * (b.bb + b.hbp) + 0.18 * b.sb - 0.4 * b.cs - 0.12 * b.e;
  const all = Object.values(st.teams), sum = (o, k) => all.reduce((n, t) => n + t[o][k], 0);
  const paAll = sum('bat', 'pa') || 1, lwAll = all.reduce((n, t) => n + lw(t.bat), 0) / paAll, bfAll = sum('pit', 'bf') || 1, erAll = sum('pit', 'er') / bfAll, kAll = sum('pit', 'k') / bfAll;
  const out = {}, get = (id, school) => (out[id] ||= { id, school, cls: ix.get(id)?.p.cls, bat: 0, pit: 0, sched: 0, okBat: false, okPit: false, pos: null });
  const team = s => { const r = recs[s]; return r && r.w + r.l ? r.w / (r.w + r.l) - 0.5 : 0; };
  for (const b of Object.values(st.bat)) {
    if (!b.pa || !ix.has(b.id)) continue;
    const x = get(b.id, b.school); x.bat = lw(b) - lwAll * b.pa + (facedBat[b.id] || 0) + b.pa * 0.02; x.sched += facedBat[b.id] || 0; x.okBat = qualifiedBat(st, b);
    x.pos = Object.entries(pos[b.id] || {}).sort((p, q) => q[1] - p[1])[0]?.[0] || null;
  }
  for (const p of Object.values(st.pit)) {
    if (!p.bf || !ix.has(p.id)) continue;
    const x = get(p.id, p.school); x.pit = erAll * p.bf - p.er + 0.06 * (p.k - kAll * p.bf) + (facedPit[p.id] || 0) + p.bf * 0.02; x.sched += facedPit[p.id] || 0; x.okPit = qualifiedPit(st, p);
  }
  for (const x of Object.values(out)) { const w = team(x.school); if (x.okBat) x.bat += 8 * w; if (x.okPit) x.pit += 12 * w; }
  return { players: Object.values(out), stats: st };
}

const best = (l, f) => l.reduce((a, b) => (!a || f(b) > f(a) || (f(b) === f(a) && b.id < a.id) ? b : a), null);
const pick = x => (x ? { id: x.id } : null);

// A hitter's case for player of the year. Pitching helps a two-way player, but
// only one who is among the better hitters to begin with.
const hitter = (x, scale) => x.bat + (x.okPit && x.bat >= scale.bat * 0.5 ? Math.max(0, x.pit) * 0.2 : 0);

function chooseTeam(list, slots, used, scale) {
  const out = [];
  for (const [slot, n] of slots) for (let i = 0; i < n; i++) {
    const free = list.filter(x => !used.has(x.id));
    const c = slot === 'P' ? best(free.filter(x => x.okPit), x => x.pit)
      // The utility spot: the best bat left, two-way players included.
      : slot === 'UT' ? best(free.filter(x => x.okBat), x => hitter(x, scale))
        : best(free.filter(x => x.okBat && x.pos === slot), x => x.bat);
    if (c) { used.add(c.id); out.push({ id: c.id, pos: slot === 'UT' ? 'DP/UT' : slot }); }
  }
  return out;
}

function group(list, scale, { teams, pitchers }) {
  const bats = list.filter(x => x.okBat), arms = list.filter(x => x.okPit), fr = list.filter(x => x.cls === 1 && (x.okBat || x.okPit));
  // Hitters and pitchers are put on one scale, so either can be the top freshman.
  const share = x => Math.max(x.okBat ? x.bat / scale.bat : -9, x.okPit ? x.pit / scale.pit : -9);
  const used = new Set();
  return {
    player: pick(best(bats, x => hitter(x, scale))), pitcher: pick(best(arms, x => x.pit)), freshman: pick(best(fr, share)),
    teams: Array.from({ length: teams }, () => chooseTeam(list, SLOTS(pitchers), used, scale)),
  };
}
const topAverage = (l, f) => { const v = l.map(f).sort((a, b) => b - a).slice(0, 10); return Math.max(1, v.reduce((a, b) => a + b, 0) / (v.length || 1)); };

function compute(season) {
  const scaleOf = l => ({ bat: topAverage(l.filter(x => x.okBat), x => x.bat), pit: topAverage(l.filter(x => x.okPit), x => x.pit) });
  const nat = playerValues(season).players, reg = playerValues(season, g => g.type === 'regular').players;
  const size = {}; for (const t of Object.values(season.teams)) size[t.conference] = (size[t.conference] || 0) + 1;
  const conf = {}, rs = scaleOf(reg);
  for (const c of Object.keys(size)) if (!isIndependent(c) && size[c] >= 4) conf[c] = group(reg.filter(x => season.teams[x.school]?.conference === c), rs, { teams: 2, pitchers: 2 });
  return { nat: { ...group(nat, scaleOf(nat), { teams: 3, pitchers: 3 }), freshmen: chooseTeam(nat.filter(x => x.cls === 1), SLOTS(3), new Set(), scaleOf(nat)) }, conf };
}

// Conference awards are final once the regular season is over, national ones
// once there's a champion. Before that they show who's in front.
export const confFinal = s => { const reg = s.games.filter(g => g.type === 'regular'); return reg.length > 0 && reg.every(isFinal); };
export const natFinal = s => s.phase === 'complete';

export function awardsOf(season) {
  let n = 0, sum = 0;
  for (const g of season.games) if (g.box) { n++; sum = (sum + g.box.v * (g.id % 997 + 1)) % 9007199254740881; }
  if (!n) return null;
  const sig = `${VERSION}|${n}|${sum}|${hashStr(Object.values(season.teams).map(t => `${t.school}:${t.conference}`).sort().join('|'))}`;
  if (season.awards?.sig !== sig) season.awards = { sig, ...compute(season) };
  return season.awards;
}

const NTH = ['First', 'Second', 'Third'];
// Every award a player won in a season: [{ text, big }], national first.
export function playerAwards(season, id) {
  if (!confFinal(season)) return [];
  const a = awardsOf(season), out = [];
  if (!a) return out;
  const add = (g, who, name) => {
    const w = k => g[k]?.id === id;
    if (w('player')) out.push({ text: `${who} Player of the Year`, big: name === 'nat' });
    if (w('pitcher')) out.push({ text: `${who} Pitcher of the Year`, big: name === 'nat' });
    if (w('freshman')) out.push({ text: `${who} Freshman of the Year`, big: name === 'nat' });
    g.teams.forEach((t, i) => { if (t.some(x => x.id === id)) out.push({ text: name === 'nat' ? `${NTH[i]}-team All-American` : `${NTH[i]}-team All-${who}`, big: false }); });
    if (g.freshmen?.some(x => x.id === id)) out.push({ text: 'Freshman All-American', big: false });
  };
  if (natFinal(season)) add(a.nat, 'National', 'nat');
  for (const [c, g] of Object.entries(a.conf)) add(g, c, 'conf');
  return out;
}
// The players from one school who won anything in a season.
export function schoolAwards(season, school) {
  const out = [];
  for (const p of season.rosters?.[school]?.players || []) { const l = playerAwards(season, p.id); if (l.length) out.push({ p, list: l }); }
  return out.sort((a, b) => b.list.filter(x => x.big).length - a.list.filter(x => x.big).length || b.list.length - a.list.length);
}
