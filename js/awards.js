// Season awards: player, pitcher and freshman of the year, All-America and
// all-conference teams and all-freshman teams, nationally and for every
// conference.
//
// Each player gets a value in runs from his box scores: what he produced above
// an average player, plus credit for the strength of the pitching (or hitting)
// he faced, plus a little for playing time and for his team winning.
// Conference awards use the regular season and conference tournaments and are
// final when those tournaments end; national awards use every game and are
// final when there's a champion.
//
// A pitcher with a losing record never wins an award for his pitching: not
// Pitcher or Freshman of the Year, and not a spot on any national team or a
// conference's first or second team. The one honor open to him is his
// conference's all-freshman team. (`okPit`: pitched enough; `okArm`: and
// didn't lose more than he won, in the games the award counts.)
//
// awardsOf(season) keeps its answer in season.awards and only works it out
// again when a game, or a team's conference, changes.

import { BAT, PIT } from './game.js?v=20261222214424';
import { playerIndex } from './roster.js?v=20261222214424';
import { seasonStats, qualifiedBat, qualifiedPit } from './stats.js?v=20261222214424';
import { records, isFinal, isIndependent } from './standings.js?v=20261222214424';
import { hashStr } from './util.js?v=20261222214424';

const VERSION = 2;
// The games conference awards count.
export const confGames = g => g.type === 'regular' || g.type === 'conf';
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
    const x = get(p.id, p.school); x.pit = erAll * p.bf - p.er + 0.06 * (p.k - kAll * p.bf) + (facedPit[p.id] || 0) + p.bf * 0.02; x.sched += facedPit[p.id] || 0; x.okPit = qualifiedPit(st, p); x.okArm = x.okPit && p.l <= p.w;
  }
  for (const x of Object.values(out)) { const w = team(x.school); if (x.okBat) x.bat += 8 * w; if (x.okPit) x.pit += 12 * w; }
  return { players: Object.values(out), stats: st };
}

const best = (l, f) => l.reduce((a, b) => (!a || f(b) > f(a) || (f(b) === f(a) && b.id < a.id) ? b : a), null);
const pick = x => (x ? { id: x.id } : null);

// A hitter's case for player of the year. Pitching helps a two-way player, but
// only one who is among the better hitters to begin with.
const hitter = (x, scale) => x.bat + (x.okArm && x.bat >= scale.bat * 0.5 ? Math.max(0, x.pit) * 0.2 : 0);

function chooseTeam(list, slots, used, scale) {
  const out = [];
  for (const [slot, n] of slots) for (let i = 0; i < n; i++) {
    const free = list.filter(x => !used.has(x.id));
    const c = slot === 'P' ? best(free.filter(x => x.okArm), x => x.pit)
      // The utility spot: the best bat left, two-way players included.
      : slot === 'UT' ? best(free.filter(x => x.okBat), x => hitter(x, scale))
        : best(free.filter(x => x.okBat && x.pos === slot), x => x.bat);
    if (c) { used.add(c.id); out.push({ id: c.id, pos: slot === 'UT' ? 'DP/UT' : slot }); }
  }
  return out;
}

const share = (x, scale, arm = x.okPit) => Math.max(x.okBat ? x.bat / scale.bat : -9, arm ? x.pit / scale.pit : -9);
const scaleOf = l => ({ bat: topAverage(l.filter(x => x.okBat), x => x.bat), pit: topAverage(l.filter(x => x.okPit), x => x.pit) });

// A conference's all-freshman team: its best freshmen whatever they play, as
// the real ones do it, since a conference rarely has a regular freshman at
// every position. Up to 12 with at most four pitchers, and about two thirds of
// those who played enough, but at least six if there are that many. The Freshman of the Year is always on it.
const FRESH = 12, FRESH_ARMS = 4;
function freshTeam(list, scale, top) {
  const fr = list.filter(x => x.cls === 1 && (x.okBat || x.okPit)).sort((a, b) => (b.id === top) - (a.id === top) || share(b, scale) - share(a, scale) || (a.id < b.id ? -1 : 1));
  const size = Math.min(FRESH, Math.max(6, Math.ceil(fr.length * 2 / 3))), out = []; let arms = 0;
  for (const x of fr) {
    const pos = x.okPit && (!x.okBat || x.pit / scale.pit >= x.bat / scale.bat) ? 'P' : x.pos || 'UT';
    if (out.length < size && (pos !== 'P' || arms++ < FRESH_ARMS)) out.push({ id: x.id, pos });
  }
  return out;
}
// Adds the all-freshman teams to conference awards that don't have them yet:
// new ones, and ones given out before these teams existed (nothing else moves).
function addFreshTeams(season, conf, reg = null) {
  const todo = Object.entries(conf).filter(([, g]) => !g.freshmen);
  if (!todo.length) return;
  reg ||= playerValues(season, confGames).players;
  const scale = scaleOf(reg);
  for (const [c, g] of todo) g.freshmen = freshTeam(reg.filter(x => season.teams[x.school]?.conference === c), scale, g.freshman?.id);
}

function group(list, scale, { teams, pitchers }) {
  const bats = list.filter(x => x.okBat), arms = list.filter(x => x.okArm), fr = list.filter(x => x.cls === 1 && (x.okBat || x.okArm));
  // Hitters and pitchers are put on one scale, so either can be the top freshman.
  const used = new Set();
  return {
    player: pick(best(bats, x => hitter(x, scale))), pitcher: pick(best(arms, x => x.pit)), freshman: pick(best(fr, x => share(x, scale, x.okArm))),
    teams: Array.from({ length: teams }, () => chooseTeam(list, SLOTS(pitchers), used, scale)),
  };
}
const topAverage = (l, f) => { const v = l.map(f).sort((a, b) => b - a).slice(0, 10); return Math.max(1, v.reduce((a, b) => a + b, 0) / (v.length || 1)); };

function compute(season, keepConf = null) {
  const nat = playerValues(season).players, reg = keepConf ? [] : playerValues(season, confGames).players;
  const size = {}; for (const t of Object.values(season.teams)) size[t.conference] = (size[t.conference] || 0) + 1;
  const conf = keepConf || {}, rs = keepConf ? null : scaleOf(reg);
  if (!keepConf) for (const c of Object.keys(size)) if (!isIndependent(c) && size[c] >= 4) conf[c] = group(reg.filter(x => season.teams[x.school]?.conference === c), rs, { teams: 2, pitchers: 2 });
  addFreshTeams(season, conf, keepConf ? null : reg);
  return { noLosers: true, nat: { ...group(nat, scaleOf(nat), { teams: 3, pitchers: 3 }), freshmen: chooseTeam(nat.filter(x => x.cls === 1), SLOTS(3), new Set(), scaleOf(nat)) }, conf };
}

// Awards picked before the losing-record rule: only a set that breaks it is
// picked again; every other winner stays.
function dropLosers(season, had) {
  if (!had || had.noLosers) return;
  const all = playerValues(season).players, reg = playerValues(season, confGames).players;
  const breaks = (g, list, fresh) => {
    const by = new Map(list.map(x => [x.id, x])), scale = scaleOf(list), bad = id => { const x = by.get(id); return x?.okPit && !x.okArm; };
    const f = by.get(g.freshman?.id);
    return bad(g.pitcher?.id) || [...g.teams, fresh || []].some(t => t.some(w => w.pos === 'P' && bad(w.id))) || (f && bad(f.id) && !(f.okBat && f.bat / scale.bat >= f.pit / scale.pit));
  };
  const conf = {}; let redo = null;
  for (const [c, g] of Object.entries(had.conf || {})) conf[c] = breaks(g, reg) ? (redo ||= compute(season)).conf[c] || g : g;
  if (had.nat && breaks(had.nat, all, had.nat.freshmen)) had.nat = (redo || compute(season)).nat;
  had.conf = conf; had.noLosers = true;
}

// Conference awards are settled once every conference tournament is over,
// national ones once there's a champion. Before that they show who's in front.
export const confFinal = s => !['regular', 'conf'].includes(s.phase);
export const natFinal = s => s.phase === 'complete';

export function awardsOf(season) {
  let n = 0, all = 0, conf = 0;
  for (const g of season.games) if (g.box) {
    const x = g.box.v * (g.id % 997 + 1); n++; all = (all + x) % 9007199254740881; if (confGames(g)) conf = (conf + x) % 9007199254740881;
  }
  if (!n) return null;
  const who = hashStr(Object.values(season.teams).map(t => `${t.school}:${t.conference}`).sort().join('|'));
  const body = `${n}|${all}|${who}`, sig = `${VERSION}|${body}`, had = season.awards;
  dropLosers(season, had);
  // A finished season keeps its winners, even ones picked under older rules.
  if (had && (had.sig === sig || (natFinal(season) && had.sig.slice(had.sig.indexOf('|') + 1) === body))) { addFreshTeams(season, had.conf || {}); return had; }
  // Settled conference awards stay settled while the NCAA tournament goes on
  // (it moves the ratings that strength of schedule uses), unless one of the
  // games they count is changed.
  const confSig = `${VERSION}|${conf}|${who}`, keep = confFinal(season) && had?.settled === confSig ? had.conf : null;
  season.awards = { sig, ...compute(season, keep) };
  if (confFinal(season)) season.awards.settled = confSig;
  return season.awards;
}
// Called after every change to a season: votes the moment awards are due, so
// they don't depend on when someone opens the page.
export function settleAwards(season) {
  if (confFinal(season) && (!season.awards?.settled || natFinal(season))) awardsOf(season);
}

const NTH = ['First', 'Second', 'Third'];
// Every award a player won in a season, national first: [{ text, big, kind,
// conf, n }]. `kind` is player, pitcher, freshman, team or freshteam; `conf` is
// null for national ones; `n` is 0 for a first team, 1 for a second...
// `big` marks the national Player, Pitcher and Freshman of the Year.
export function playerAwards(season, id) {
  if (!confFinal(season)) return [];
  const a = awardsOf(season), out = [];
  if (!a) return out;
  const add = (g, who, name) => {
    const w = k => g[k]?.id === id, conf = name === 'nat' ? null : who;
    if (w('player')) out.push({ text: `${who} Player of the Year`, big: name === 'nat', kind: 'player', conf });
    if (w('pitcher')) out.push({ text: `${who} Pitcher of the Year`, big: name === 'nat', kind: 'pitcher', conf });
    if (w('freshman')) out.push({ text: `${who} Freshman of the Year`, big: name === 'nat', kind: 'freshman', conf });
    g.teams.forEach((t, i) => { if (t.some(x => x.id === id)) out.push({ text: name === 'nat' ? `${NTH[i]}-team All-American` : `${NTH[i]}-team All-${who}`, big: false, kind: 'team', conf, n: i }); });
    if (g.freshmen?.some(x => x.id === id)) out.push({ text: name === 'nat' ? 'Freshman All-American' : `${who} All-Freshman team`, big: false, kind: 'freshteam', conf });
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
