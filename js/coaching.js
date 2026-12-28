// Coaches' ratings and assistant coaches (the owner's design, December 2026).
//
// A head coach has three ratings, 0-100, 50 = average:
//   dev  Development   how much his players improve in the offseason
//   rec  Recruiting    how much recruits and transfers like his school
//   mgr  Team manager  his decisions in games (js/game.js, js/lineups.js)
// They're kept on the coach (`coach.skills`), move a little when a new season
// starts (`growSkills`, from what he did last season) and the commissioner can
// change them. `coach.log[year]` is what they were going into that season.
//
// Every team has two assistants, `team.aides = { p, h }` (pitching and hitting
// coach), each { name, since }, and { pid, alma, grad } if he played in the dynasty. They have names and nothing else. When one gets
// a head coaching job his ratings are rolled: how his team did while he was
// there sets the baseline, he leans toward his old boss, and luck does the rest.
//
// Coaches only ever move when the commissioner moves them.

import { rng, normal, clamp, hashStr } from './util.js?v=20261228094940';
import { records } from './standings.js?v=20261228094940';
import { ovr } from './sim.js?v=20261228094940';
import { fitExpected, expectedPct } from './hotseat.js?v=20261228094940';
import { wsTeams } from './postseason.js?v=20261228094940';
import { overall, isPitcher } from './roster.js?v=20261228094940';
import { playerName } from './names.js?v=20261228094940';

export const SKILLS = { dev: 'Development', rec: 'Recruiting', mgr: 'Team manager' };
export const SKILL_KEYS = Object.keys(SKILLS);
export const skillNote = { dev: 'How much his players improve in the offseason', rec: 'How much recruits and transfers like his school', mgr: 'His decisions in games: pitching changes, matchups, lineups, pinch hitters and adjustments' };
export const AIDES = { p: 'Pitching coach', h: 'Hitting coach' };
const cl = x => clamp(Math.round(x * 10) / 10, 5, 99);
const roll = (id, k, sd) => normal(rng(hashStr(`skill|${k}|${id}`))) * sd;

export const skillsOf = (league, id) => league.coaches?.[id]?.skills || null;
// Rounded for the page: { dev, rec, mgr }.
export const shownSkills = (league, id) => { const s = skillsOf(league, id); return s && Object.fromEntries(SKILL_KEYS.map(k => [k, Math.round(s[k])])); };
export const skillLabel = v => (v >= 80 ? 'Elite' : v >= 65 ? 'Great' : v >= 55 ? 'Good' : v >= 45 ? 'Average' : v >= 35 ? 'Below average' : 'Weak');

// What recruiting is worth, on the scale js/recruiting.js and js/offseason.js
// already used for a coach's prestige. Nobody in charge is a 32.
const REC = 1.6;
export const recruitPull = (league, id) => { const s = skillsOf(league, id); return s ? 50 + (s.rec - 50) * REC : 32; };

// ---------- how he did ----------

const spread = l => { const m = l.reduce((a, b) => a + b, 0) / (l.length || 1); return [m, Math.sqrt(l.reduce((a, b) => a + (b - m) ** 2, 0) / (l.length || 1)) || 1]; };
// Straight-line fit of y on x: what each point is above it, in SDs.
function above(pts) {
  if (pts.length < 6) return {};
  const [mx] = spread(pts.map(p => p.x)), [my] = spread(pts.map(p => p.y));
  const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0), b = sxx ? pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx : 0;
  const res = pts.map(p => p.y - my - b * (p.x - mx)), sd = spread(res)[1];
  return Object.fromEntries(pts.map((p, i) => [p.id, clamp(res[i] / sd, -2.5, 2.5)]));
}
// How every team's coach did in a finished season, in SDs from what a team like
// his usually does: { school: { dev, rec, mgr } }. `next` is the season after it,
// where the class he signed and the players he developed are.
export function coachGrades(season, next = null) {
  const recs = records(season), T = Object.values(season.teams).filter(t => recs[t.school]?.w + recs[t.school]?.l), out = {};
  const pre = Object.fromEntries(T.map(t => [t.school, ovr(t.base || t)])), f = { pre, fit: fitExpected(pre, recs) }, ws = new Set(wsTeams(season));
  const over = T.map(t => recs[t.school].w / (recs[t.school].w + recs[t.school].l) - expectedPct(f, t.school)), [, sd] = spread(over);
  T.forEach((t, i) => { out[t.school] = { dev: 0, rec: 0, mgr: clamp(over[i] / sd + (season.post?.champion === t.school ? 0.8 : ws.has(t.school) ? 0.3 : 0), -2.5, 2.5) }; });
  if (!next) return out;
  const cls = next.recruiting?.classes || {};
  const rec = above(T.filter(t => cls[t.school]?.rank).map(t => ({ id: t.school, x: pre[t.school], y: -cls[t.school].rank })));
  // Players who were on his roster, against others in their class.
  const now = new Map(); for (const r of Object.values(next.rosters || {})) for (const p of r.players) now.set(p.id, p);
  const got = {}, all = {};
  for (const t of T) for (const p of season.rosters?.[t.school]?.players || []) { const q = now.get(p.id); if (q) { const d = overall(q) - overall(p); (all[p.cls] ||= []).push(d); (got[t.school] ||= []).push([p.cls, d]); } }
  const avg = Object.fromEntries(Object.entries(all).map(([c, l]) => [c, spread(l)[0]]));
  const dev = above(Object.entries(got).filter(([, l]) => l.length >= 5).map(([s, l]) => ({ id: s, x: pre[s], y: l.reduce((a, [c, d]) => a + d - avg[c], 0) / l.length })));
  for (const s of Object.keys(out)) { out[s].rec = rec[s] ?? 0; out[s].dev = dev[s] ?? 0; }
  return out;
}

// ---------- giving coaches their ratings ----------

const doneYears = league => Object.keys(league.seasons).map(Number).sort((a, b) => a - b).filter(y => league.seasons[y].phase === 'complete');
// Gives ratings to every coach without them. One with a history in the dynasty
// is rated on it: his record (`prestige(id)`) and how he did at each part of the
// job. Anyone else is a roll around average, a bit better at a better program
// (`program[school]`, for a brand new dynasty).
export function rateCoaches(league, prestige, program = {}) {
  const todo = Object.values(league.coaches || {}).filter(c => !c.skills);
  if (!todo.length) return false;
  const sum = {}, ids = new Set(todo.map(c => c.id));
  for (const y of doneYears(league)) {
    if (!Object.values(league.seasons[y].teams).some(t => ids.has(t.coachId))) continue;
    const se = league.seasons[y], g = coachGrades(se, league.seasons[y + 1] || null);
    for (const t of Object.values(se.teams)) if (t.coachId && g[t.school]) { const x = (sum[t.coachId] ||= { n: 0, dev: 0, rec: 0, mgr: 0 }); x.n++; for (const k of SKILL_KEYS) x[k] += g[t.school][k]; }
  }
  for (const c of todo) {
    const x = sum[c.id];
    c.skills = Object.fromEntries(SKILL_KEYS.map(k => [k, cl(x ? 50 + (prestige(c.id) - 50) * 0.4 + (11 * x[k]) / (x.n + 1.5) + roll(c.id, k, 5) : 49 + ((program[c.id] ?? 50) - 50) * 0.2 + roll(c.id, k, 11))]));
  }
  return true;
}

// Once a year, as the next season starts: last season's coaches move a little,
// by what they did, with a pull back toward average so nobody runs away.
export function growSkills(league, season, next) {
  const g = coachGrades(season, next);
  for (const c of Object.values(league.coaches || {})) if (c.skills) (c.log ||= {})[season.year] ||= { ...c.skills };
  for (const t of Object.values(season.teams)) {
    const c = league.coaches?.[t.coachId], x = g[t.school];
    if (!c?.skills || !x) continue;
    for (const k of SKILL_KEYS) c.skills[k] = cl(c.skills[k] + clamp(1.9 * x[k] - 0.02 * (c.skills[k] - 50) + roll(`${c.id}|${season.year}`, k, 0.8), -5, 6));
  }
  for (const c of Object.values(league.coaches || {})) if (c.skills) c.log[next.year] = { ...c.skills };
}
// How much a rating moved going into `year`, or 0.
export const skillMove = (league, id, k, year) => { const l = league.coaches?.[id]?.log, a = l?.[year - 1], b = l?.[year]; return a && b ? Math.round(b[k]) - Math.round(a[k]) : 0; };

// ---------- assistants ----------

// Names and player ids already in coaching.
function staffed(league) {
  const names = new Set(), pids = new Set(), add = x => { names.add(x.name); if (x.pid) pids.add(x.pid); };
  Object.values(league.coaches || {}).forEach(add);
  for (const T of [league.seasons[league.currentYear]?.teams, league.draft?.teams]) for (const t of Object.values(T || {})) Object.values(t.aides || {}).forEach(add);
  return { names, pids };
}
// The owner's idea: players who have graduated from the dynasty go into the pool.
// [{ pid, name, school, grad, role, ovr }], those whose last season was before `year`.
export function formerPlayers(league, year) {
  const out = [];
  for (const y of Object.keys(league.seasons).map(Number)) {
    if (y >= year || league.seasons[y].phase !== 'complete') continue;
    for (const [school, ros] of Object.entries(league.seasons[y].rosters || {})) for (const p of ros.players) if (p.cls >= 4) out.push({ pid: p.id, name: p.name, school, grad: y, role: isPitcher(p) ? 'p' : 'h', ovr: overall(p) });
  }
  return out;
}
const fromPlayer = (x, since) => ({ name: x.name, since, pid: x.pid, alma: x.school, grad: x.grad });
// Who could fill an assistant's job: former players (his old school's first, then
// the best from anywhere) and a couple of outside names. Best ones first.
export function aidePool(league, school, role, year, { alumni = 4, others = 3, outside = 2 } = {}) {
  const got = staffed(league), free = formerPlayers(league, year).filter(x => x.role === role && !got.pids.has(x.pid) && !got.names.has(x.name));
  // Not everyone wants to coach: about a third do, and it stays that way.
  const keen = free.filter(x => rng(hashStr(`coaching|${x.pid}`))() < 0.35).sort((a, b) => b.ovr - a.ovr || (a.pid < b.pid ? -1 : 1));
  const mine = keen.filter(x => x.school === school).slice(0, alumni), r = rng(hashStr(`pool|${school}|${role}|${year}`));
  const rest = keen.filter(x => x.school !== school).map(x => [x, x.ovr + normal(r) * 7]).sort((a, b) => b[1] - a[1]).slice(0, others + alumni - mine.length).map(([x]) => x);
  return [...mine, ...rest].map(x => fromPlayer(x, year)).concat(Array.from({ length: outside }, () => ({ name: playerName(r, got.names), since: year })));
}
// A new assistant: a former player about four times in ten, once there are some.
export function newAide(league, school, role, year, salt = '') {
  const r = rng(hashStr(`aide|${school}|${role}|${year}|${salt}`));
  if (r() < 0.4) { const l = aidePool(league, school, role, year, { alumni: 3, others: 1, outside: 0 }); if (l.length) return l[Math.floor(r() * r() * l.length)]; }
  return { name: playerName(r, staffed(league).names), since: year };
}
// Two assistants for any team without them. Those a team already had when this
// came in have been there up to five years.
export function fillAides(league, teams, year, settled = false) {
  for (const t of Object.values(teams)) for (const role of Object.keys(AIDES)) {
    if (t.aides?.[role]) continue;
    const since = settled ? Math.max(Math.min(...Object.keys(league.seasons).map(Number)), year - Math.floor(rng(hashStr(`since|${t.school}|${role}`))() * 5)) : year;
    (t.aides ||= {})[role] = newAide(league, t.school, role, since);
  }
}

// What an assistant would bring as a head coach. `team` is how good his program
// was while he was there (0-100), `boss` the head coach he worked for.
export function aideOutlook(league, { team, years, boss }) {
  const base = Math.round(clamp(46 + (team - 50) * 0.35 + Math.min(4, years * 0.8), 36, 68)), b = skillsOf(league, boss);
  const mean = Object.fromEntries(SKILL_KEYS.map(k => [k, base + (b ? (b[k] - 50) * 0.35 : 0)]));
  // What his boss is known for, if anything.
  const best = b && SKILL_KEYS.reduce((x, k) => (b[k] > b[x] ? k : x));
  return { base, mean, like: best && b[best] >= 60 ? best : null };
}
// Luck: about one hire in six is 9 points better or worse than he looked.
export const rollSkills = (id, mean) => Object.fromEntries(SKILL_KEYS.map(k => [k, cl(clamp(mean[k] + roll(id, k, 9), 20, 90))]));
