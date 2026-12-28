// Season awards: player, pitcher and freshman of the year, All-America and
// all-conference teams and all-freshman teams, nationally and for every
// conference.
//
// Each player gets a value in runs from his box scores: what he produced above
// an average player, plus credit for the strength of the pitching (or hitting)
// he faced, plus a little for playing time and for his team winning. His WAR
// (js/stats.js) then counts for about a third of the case, so his position,
// glove and strikeouts matter too, but it never decides an award by itself.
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
// The MCSWS all-tournament team and its Most Outstanding Player (`awards.ws`) go
// by the NCAA tournament alone; see worldSeries.
//
// awardsOf(season) keeps its answer in season.awards and only works it out
// again when a game, or a team's conference, changes.

import { BAT, PIT } from './game.js?v=20261228094940';
import { playerIndex } from './roster.js?v=20261228094940';
import { seasonStats, qualifiedBat, qualifiedPit, swingRuns } from './stats.js?v=20261228094940';
import { records, isFinal, isIndependent, rating, regSeasonChamps } from './standings.js?v=20261228094940';
import { wsTeams } from './postseason.js?v=20261228094940';
import { fitExpected, expectedPct } from './hotseat.js?v=20261228094940';
import { ovr } from './sim.js?v=20261228094940';
import { hashStr, wsShort } from './util.js?v=20261228094940';

// Raise this when the formula changes. Finished seasons keep their winners
// unless they were picked before version REPICK: the owner asked for every award
// already given to be picked again when WAR came in.
const VERSION = 3, REPICK = 3;
// How much of a player's case is his WAR.
const WAR_SHARE = 0.35;
// The games conference awards count.
export const confGames = g => g.type === 'regular' || g.type === 'conf';
// Runs a plate appearance is worth per point of the opponent's rating.
const OPP = 0.0037;
const SLOTS = n => [['P', n], ['C', 1], ['1B', 1], ['2B', 1], ['3B', 1], ['SS', 1], ['OF', 3], ['UT', 1]];
const FAMILY = { LF: 'OF', CF: 'OF', RF: 'OF' };

// { id: { id, school, cls, bat, pit, total, pos, sched } } in runs. `sched` is the
// part that comes from who he played.
// `credit` is how much his team's winning adds (1 as for season awards).
export function playerValues(season, filter = null, credit = 1) {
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
  const lw = b => swingRuns(b) - 0.12 * b.e;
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
  for (const x of Object.values(out)) { const w = team(x.school) * credit; if (x.okBat) x.bat += 8 * w; if (x.okPit) x.pit += 12 * w; }
  // WAR in runs, blended in.
  const blend = (v, war) => v * (1 - WAR_SHARE) + war * (st.perWin || 9) * WAR_SHARE;
  for (const x of Object.values(out)) { if (st.bat[x.id]?.pa) x.bat = blend(x.bat, st.bat[x.id].war); if (st.pit[x.id]?.bf) x.pit = blend(x.pit, st.pit[x.id].war); }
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
function group(list, scale, { teams, pitchers }, fresh = false) {
  const bats = list.filter(x => x.okBat), arms = list.filter(x => x.okArm), fr = list.filter(x => x.cls === 1 && (x.okBat || x.okArm));
  // Hitters and pitchers are put on one scale, so either can be the top freshman.
  const used = new Set();
  const out = {
    player: pick(best(bats, x => hitter(x, scale))), pitcher: pick(best(arms, x => x.pit)), freshman: pick(best(fr, x => share(x, scale, x.okArm))),
    teams: Array.from({ length: teams }, () => chooseTeam(list, SLOTS(pitchers), used, scale)),
  };
  if (fresh) out.freshmen = freshTeam(list, scale, out.freshman?.id);
  return out;
}
const topAverage = (l, f, n = 10) => { const v = l.map(f).sort((a, b) => b - a).slice(0, n); return Math.max(1, v.reduce((a, b) => a + b, 0) / (v.length || 1)); };

function compute(season, keepConf = null) {
  const nat = playerValues(season).players, reg = keepConf ? [] : playerValues(season, confGames).players;
  const size = {}; for (const t of Object.values(season.teams)) size[t.conference] = (size[t.conference] || 0) + 1;
  const conf = keepConf || {}, rs = keepConf ? null : scaleOf(reg);
  if (!keepConf) for (const c of Object.keys(size)) if (!isIndependent(c) && size[c] >= 4) conf[c] = group(reg.filter(x => season.teams[x.school]?.conference === c), rs, { teams: 2, pitchers: 2 }, true);
  return { nat: { ...group(nat, scaleOf(nat), { teams: 3, pitchers: 3 }), freshmen: chooseTeam(nat.filter(x => x.cls === 1), SLOTS(3), new Set(), scaleOf(nat)) }, conf };
}

// The games of the NCAA tournament, and of the MCSWS itself.
export const ncaaGames = g => g.type === 'regional' || g.type === 'super' || g.type === 'mcws';
const wsGames = g => g.type === 'mcws';
// The MCSWS all-tournament team and Most Outstanding Player: { mop, team }, or
// null before the MCSWS starts. Only for players on the teams that got there,
// from their NCAA tournament games and nothing earlier, with games at the MCSWS
// counting twice. He has to have played a regular part at the MCSWS too. The
// losing-record rule goes by the MCSWS, the tournament and his whole season.
// What the numbers miss: a little for his team winning, and for the Most
// Outstanding Player a good head start for being on the champion.
const WS_TEAM = 12, WS_ARMS = [2, 4], WS_CREDIT = 0.15, CHAMP_EDGE = 0.25;
// Takes back the credit a season's awards give for each time up, so a cold bat
// doesn't make it by playing for a team that went far.
const WS_VOLUME = 0.04;
function wsCase(season) {
  const { players, stats } = playerValues(season, ncaaGames, WS_CREDIT), { players: there, stats: mcws } = playerValues(season, wsGames, WS_CREDIT), at = new Map(there.map(x => [x.id, x])), year = seasonStats(season).pit;
  const list = players.filter(x => at.has(x.id)).map(x => {
    const w = at.get(x.id), okPit = x.okPit && w.okPit;
    return { ...x, bat: x.bat + w.bat - WS_VOLUME * (stats.bat[x.id]?.pa + mcws.bat[x.id]?.pa || 0), pit: x.pit + w.pit, okBat: x.okBat && w.okBat, okPit, okArm: okPit && x.okArm && w.okArm && year[x.id].l <= year[x.id].w };
  });
  // Hitters and pitchers on one scale: the best eight bats and best five arms.
  const scale = { bat: topAverage(list.filter(x => x.okBat), x => x.bat, 8), pit: topAverage(list.filter(x => x.okArm), x => x.pit, 5) };
  return { list, scale, can: list.filter(x => x.okBat || x.okArm), worth: x => share(x, scale, x.okArm) + (x.school === season.post?.champion ? CHAMP_EDGE : 0), isArm: x => x.okArm && (!x.okBat || x.pit / scale.pit > x.bat / scale.bat) };
}
function worldSeries(season) {
  if (!season.games.some(g => wsGames(g) && isFinal(g) && g.box)) return null;
  const { list, scale, can, worth, isArm } = wsCase(season), mop = best(can, worth);
  if (!mop) return null;
  // The best twelve whatever they play, as the real ones do it: with four or
  // eight teams there, filling every position would put cold bats on it. He
  // leads it, and two to four of them are pitchers.
  const order = l => l.sort((a, b) => (b.id === mop.id) - (a.id === mop.id) || share(b, scale, b.okArm) - share(a, scale, a.okArm) || (a.id < b.id ? -1 : 1));
  const arms = order(list.filter(isArm)), rest = order(list.filter(x => x.okBat && !isArm(x)));
  const team = arms.slice(0, WS_ARMS[0]);
  for (const x of order([...arms.slice(WS_ARMS[0], WS_ARMS[1]), ...rest])) if (team.length < WS_TEAM) team.push(x);
  // What he did in the tournament: a pitcher's line, or a hitter's.
  return { mop: { id: mop.id, arm: isArm(mop) }, team: team.map(x => ({ id: x.id, pos: isArm(x) ? 'P' : x.pos === 'DP' || !x.pos ? 'DP/UT' : x.pos })) };
}

// ---------- Coach of the Year ----------
// Winning, and above all winning more than his roster should have: preseason
// ratings set an expected winning percentage (as for the hot seat), and what he
// did beyond it counts one and a half times. Titles add a little. He needs a
// winning record. Conference awards count the regular season and conference
// tournament; the national one counts everything. A list, best case first:
// [{ id, school, w, l, exp, worth }].
const BEYOND = 1.5, COACH_GAMES = 10;
function coachCases(season, filter = null, conf = null) {
  const recs = records(season, filter || undefined), pre = Object.fromEntries(Object.values(season.teams).map(t => [t.school, ovr(t.base || t)])), f = { pre, fit: fitExpected(pre, recs) };
  const T = Object.values(season.teams).filter(t => t.coachId && (!conf || t.conference === conf)), ws = new Set(wsTeams(season)), titles = new Set(), regs = new Set();
  const reg = records(season, g => g.type === 'regular'), r = rating(season, g => g.type === 'regular');
  if (confFinal(season) || season.phase === 'conf') for (const c of new Set(T.map(t => t.conference))) if (!isIndependent(c)) { for (const t of regSeasonChamps(season, c, reg, r)) regs.add(t); const w = season.post?.confT?.[c]?.champion; if (w) titles.add(w); }
  const out = [];
  for (const t of T) {
    const x = recs[t.school]; if (!x || x.w + x.l < COACH_GAMES || x.w <= x.l) continue;
    const p = x.w / (x.w + x.l), exp = expectedPct(f, t.school);
    const extra = conf ? (regs.has(t.school) ? 0.08 : 0) + (titles.has(t.school) ? 0.03 : 0) : (regs.has(t.school) ? 0.03 : 0) + (titles.has(t.school) ? 0.02 : 0) + (ws.has(t.school) ? 0.04 : 0) + (season.post?.champion === t.school ? 0.08 : 0);
    out.push({ id: t.coachId, school: t.school, w: x.w, l: x.l, exp, worth: p + BEYOND * (p - exp) + extra });
  }
  return out.sort((a, b) => b.worth - a.worth || (a.id < b.id ? -1 : 1));
}
// Kept in season.awards.coach = { nat, conf }. Like the players' awards, a
// finished season keeps its winner and conference awards settle when the
// conference tournaments end.
function coachAwards(season, a, old, body, confSig) {
  const key = `${body}|${hashStr(Object.values(season.teams).map(t => `${t.school}:${t.coachId}`).sort().join('|'))}`;
  if (old && (old.key === key || (old.final && old.body === body))) return old;
  const top = l => (l[0] ? { id: l[0].id, school: l[0].school, w: l[0].w, l: l[0].l, exp: Math.round(l[0].exp * 1000) / 1000 } : null);
  const conf = confFinal(season) && old?.settled === confSig ? old.conf : Object.fromEntries(Object.keys(a.conf).map(c => [c, top(coachCases(season, confGames, c))]));
  return { key, body, nat: top(coachCases(season)), conf, ...(confFinal(season) ? { settled: confSig } : {}), ...(natFinal(season) ? { final: true } : {}) };
}

// Conference awards are settled once every conference tournament is over,
// national ones once there's a champion. Before that they show who's in front.
export const confFinal = s => !['regular', 'conf'].includes(s.phase);
export const natFinal = s => s.phase === 'complete';

// The awards as given: the ones worked out here, with the commissioner's
// changes to the national ones on top.
export const awardsOf = season => withCalls(season, workedOut(season));
function workedOut(season) {
  let n = 0, all = 0, conf = 0;
  for (const g of season.games) if (g.box) {
    const x = g.box.v * (g.id % 997 + 1); n++; all = (all + x) % 9007199254740881; if (confGames(g)) conf = (conf + x) % 9007199254740881;
  }
  if (!n) return null;
  const who = hashStr(Object.values(season.teams).map(t => `${t.school}:${t.conference}`).sort().join('|'));
  const body = `${n}|${all}|${who}`, sig = `${VERSION}|${body}`, had = season.awards, confSig = `${VERSION}|${conf}|${who}`;
  // A finished season keeps its winners if the formula changes later on.
  if (had && (had.sig === sig || (natFinal(season) && parseInt(had.sig) >= REPICK && had.sig.slice(had.sig.indexOf('|') + 1) === body))) {
    // Seasons finished before the MCSWS awards existed gain them; nothing else moves.
    if (had.ws === undefined) had.ws = worldSeries(season);
    had.coach = coachAwards(season, had, had.coach, body, confSig);
    return had;
  }
  // Settled conference awards stay settled while the NCAA tournament goes on
  // (it moves the ratings that strength of schedule uses), unless one of the
  // games they count is changed.
  const keep = confFinal(season) && had?.settled === confSig ? had.conf : null;
  season.awards = { sig, ...compute(season, keep), ws: worldSeries(season) };
  if (confFinal(season)) season.awards.settled = confSig;
  season.awards.coach = coachAwards(season, season.awards, had?.coach, body, confSig);
  return season.awards;
}
// ---------- the commissioner's picks ----------
// `season.awardCalls[kind] = { id, pos }` replaces a national winner: player,
// pitcher, freshman or mop, or coach (its id is a coach's). `season.awards` is left as it was worked out, so a
// pick can be taken back and survives awards being worked out again. A pick only
// counts while the season is over and he's still on a roster.
export const CALLS = ['player', 'pitcher', 'freshman', 'mop'];
const applied = new WeakMap();
function withCalls(season, a) {
  const calls = season.awardCalls;
  if (!a || !calls || !natFinal(season)) return a;
  const key = JSON.stringify([calls, !!a.ws, a.coach?.key]), had = applied.get(a);
  if (had?.key === key) return had.out;
  const ix = playerIndex(season), use = CALLS.filter(k => calls[k] && ix.has(calls[k].id) && (k !== 'mop' || a.ws)), out = { ...a, nat: { ...a.nat }, ws: a.ws && { ...a.ws } };
  const won = k => ({ id: calls[k].id, arm: calls[k].pos === 'P', call: true });
  for (const k of use) if (k === 'mop') out.ws.mop = won(k); else out.nat[k] = won(k);
  // An award winner is always on the team that goes with it.
  const keep = new Set(['player', 'pitcher'].map(k => out.nat[k]?.id));
  for (const k of ['player', 'pitcher']) if (use.includes(k)) out.nat.teams = putFirst(out.nat.teams, calls[k], keep);
  if (use.includes('freshman')) [out.nat.freshmen] = putFirst([out.nat.freshmen], calls.freshman, new Set());
  if (use.includes('mop')) { const arm = x => (x.pos === 'P' ? 'P' : 'bat'), [t] = putFirst([out.ws.team], calls.mop, new Set(), arm); out.ws.team = t; }
  if (calls.coach && a.coach && season.teams[calls.coach.school]?.coachId === calls.coach.id) out.coach = { ...a.coach, nat: { ...calls.coach, call: true } };
  applied.set(a, { key, out });
  return out;
}
// Puts a player on the first of a set of teams at his position. Whoever he
// replaces moves down a team, and so on, until the spot he left is filled or
// the last man is off the bottom team.
function putFirst(teams, { id, pos }, keep, type = x => x.pos) {
  if (teams[0].some(x => x.id === id)) return teams;
  const out = teams.map(t => [...t]), from = out.findIndex(t => t.some(x => x.id === id));
  let man = from < 0 ? { id, pos } : out[from].find(x => x.id === id);
  if (from >= 0) out[from] = out[from].filter(x => x.id !== id);
  for (let i = 0; i < out.length; i++) {
    if (i === from) { out[i].push(man); break; }
    const same = out[i].map((x, j) => j).filter(j => type(out[i][j]) === type(man)), j = same.filter(j => !keep.has(out[i][j].id)).pop() ?? same.pop();
    if (j === undefined) { out[i].push(man); break; }
    const down = out[i][j]; out[i][j] = man; man = down;
  }
  // Back in the order teams are listed in.
  const at = l => SLOTS(1).findIndex(([k]) => k === (l.pos === 'DP/UT' ? 'UT' : l.pos));
  return out.map(t => t.map((x, i) => [x, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(([x]) => x));
}
// Everyone who could be given a national award, best case first: [{ id, pos }].
// He has to have played enough, and a pitcher needs a record that isn't a
// losing one. For Player of the Year, hitters come first and then pitchers.
export function awardChoices(season, kind) {
  if (kind === 'coach') return coachCases(season).map(({ worth, ...x }) => x);
  const spot = x => (x.pos === 'DP' || !x.pos ? 'DP/UT' : x.pos), line = (l, f) => [...l].sort((a, b) => f(b) - f(a) || (a.id < b.id ? -1 : 1));
  if (kind === 'mop') { if (!workedOut(season)?.ws) return []; const w = wsCase(season); return line(w.can, w.worth).map(x => ({ id: x.id, pos: w.isArm(x) ? 'P' : spot(x) })); }
  const l = playerValues(season).players, scale = scaleOf(l), arms = l.filter(x => x.okArm), P = x => ({ id: x.id, pos: 'P' });
  if (kind === 'pitcher') return line(arms, x => x.pit).map(P);
  if (kind === 'freshman') return line(l.filter(x => x.cls === 1 && (x.okBat || x.okArm)), x => share(x, scale, x.okArm)).map(x => ({ id: x.id, pos: x.okArm && (!x.okBat || x.pit / scale.pit > x.bat / scale.bat) ? 'P' : spot(x) }));
  return [...line(l.filter(x => x.okBat), x => hitter(x, scale)).map(x => ({ id: x.id, pos: spot(x) })), ...line(arms.filter(x => !x.okBat), x => x.pit).map(P)];
}
// Who the numbers picked, whatever the commissioner did.
export const numbersPick = (season, kind) => { const a = workedOut(season); return (kind === 'coach' ? a?.coach?.nat : kind === 'mop' ? a?.ws?.mop : a?.nat[kind]) || null; };
// Gives a national award to a player, or (id = null) back to the numbers' pick.
export function setAwardCall(season, kind, id) {
  if (kind !== 'coach' && !CALLS.includes(kind)) throw new Error('That award can\'t be changed.');
  if (!natFinal(season)) throw new Error('National awards can be changed once a champion is crowned.');
  const calls = { ...season.awardCalls };
  if (!id || id === numbersPick(season, kind)?.id) delete calls[kind];
  else {
    const c = awardChoices(season, kind).find(x => x.id === id);
    if (!c) throw new Error('He can\'t win this award.');
    calls[kind] = c;
  }
  if (Object.keys(calls).length) season.awardCalls = calls; else delete season.awardCalls;
}

// Called after every change to a season: votes the moment awards are due, so
// they don't depend on when someone opens the page.
export function settleAwards(season) {
  if (confFinal(season) && (!season.awards?.settled || natFinal(season))) awardsOf(season);
}

// The awards a coach won in a season, national first, as for players.
export function coachWon(season, id) {
  const a = confFinal(season) ? awardsOf(season)?.coach : null, out = [];
  if (a && natFinal(season) && a.nat?.id === id) out.push({ text: 'National Coach of the Year', big: true, kind: 'coach', conf: null, school: a.nat.school });
  if (a) for (const [c, w] of Object.entries(a.conf)) if (w?.id === id) out.push({ text: `${c} Coach of the Year`, big: false, kind: 'coach', conf: c, school: w.school });
  return out;
}
const NTH = ['First', 'Second', 'Third'];
// Every award a player won in a season, national first: [{ text, big, kind,
// conf, n }]. `kind` is player, pitcher, freshman, team, freshteam, mop or
// wsteam (the MCSWS ones, with its short name in `ws`); `conf` is
// null for national ones; `n` is 0 for a first team, 1 for a second...
// `big` marks the national Player, Pitcher and Freshman of the Year and the
// MCSWS Most Outstanding Player.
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
  if (natFinal(season) && a.ws) {
    const ws = wsShort(season.settings?.mcwsName);
    if (a.ws.mop.id === id) out.push({ text: `${ws} Most Outstanding Player`, big: true, kind: 'mop', conf: null, ws });
    if (a.ws.team.some(x => x.id === id)) out.push({ text: `${ws} All-Tournament team`, big: false, kind: 'wsteam', conf: null, ws });
  }
  for (const [c, g] of Object.entries(a.conf)) add(g, c, 'conf');
  return out;
}
// The players from one school who won anything in a season.
export function schoolAwards(season, school) {
  const out = [];
  for (const p of season.rosters?.[school]?.players || []) { const l = playerAwards(season, p.id); if (l.length) out.push({ p, list: l }); }
  return out.sort((a, b) => b.list.filter(x => x.big).length - a.list.filter(x => x.big).length || b.list.length - a.list.length);
}
