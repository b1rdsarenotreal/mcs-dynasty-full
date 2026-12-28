// League (dynasty) lifecycle: creating the league, saving results,
// simulating, adding teams and conferences, and rolling into new seasons.

import { START_YEAR, CONFERENCES, COACHES, seedTeams, makeTeam, fillSite } from './data.js?v=20261228135908';
import { applyEarlyDh, generateSchedule, blankGame, DAY_ORDER, DEFAULT_REG_WEEKS, confWeeksFor, confRounds, confSeriesCounts } from './schedule.js?v=20261228135908';
import { simulate, simulateLine } from './lineups.js?v=20261228135908';
import { ensureRosters, usedNames, playerIndex } from './roster.js?v=20261228135908';
import { estimateHitsErrors } from './sim.js?v=20261228135908';
import { planOffseason, nationalClass, scoutMisses, classCounts, openSpots, overAchievers, coachDevelopment, newSchoolRoster, signedEarly, RATING_KEYS } from './offseason.js?v=20261228135908';
import { newRace, sendRecruit, joinRace, mergeClass, advanceRace, staffChanges, signingFacts, archiveRace, reopenFull } from './recruiting.js?v=20261228135908';
import { rateCoaches, growSkills, skillsOf, recruitPull, fillAides, newAide, aideOutlook, rollSkills, SKILL_KEYS, AIDES } from './coaching.js?v=20261228135908';
import { guestClass, readGuests, isGuest } from './guests.js?v=20261228135908';
import { awardsOf, settleAwards } from './awards.js?v=20261228135908';
import { seasonStats } from './stats.js?v=20261228135908';
import { generatePoll, POLL_RULES, refreshPolls, releaseDuePolls } from './polls.js?v=20261228135908';
import { replayRatings, ensureBase } from './ratings.js?v=20261228135908';
import { progress, lockField, postWeeks, allEvents, regWeeksOf, DEFAULT_NCAA, pickConfHosts, citySiteNames, wsTeams } from './postseason.js?v=20261228135908';
import { isFinal, records, INDEPENDENT, NPI_DIALS } from './standings.js?v=20261228135908';
import { rng, normal, clamp, hashStr } from './util.js?v=20261228135908';

export const SCHEMA_VERSION = 4;

export function defaultSettings() {
  return {
    volatility: 1, runRule: true, tiebreaker: true, confTourney: {}, confFormat: {}, index: 'npi', committee: 'tiers', npi: { ...NPI_DIALS }, mcwsName: "Men's College Softball World Series", mcwsVenue: 'Firestone Stadium', mcwsCity: 'Akron, Ohio', development: 'normal', form: 'normal',
    regWeeks: DEFAULT_REG_WEEKS, midweek: 'mixed', midweekFreq: 'half', tourneyWeeks: 3, midweekStart: 4, midweekSkipLast: true, ncaa: { ...DEFAULT_NCAA },
  };
}

export function newSeason(year, teams, settings = defaultSettings(), prev = null, seed = undefined) {
  const season = {
    year, teams, games: [], polls: {}, post: {}, phase: 'regular', nextId: 1, evenForm: true, rated: true,
    settings: JSON.parse(JSON.stringify(settings)), overrides: { regChamps: {}, autoBids: {} }, carryPoll: null, pollRules: POLL_RULES,
  };
  season.games = generateSchedule(season, seed, prev);
  pickConfHosts(season, prev);
  return season;
}

export function newLeague({ name = 'MCS Dynasty Full', year = START_YEAR, teams = seedTeams(), conferences = CONFERENCES } = {}) {
  const season = newSeason(year, teams);
  ensureRosters(season);
  season.polls[0] = generatePoll(season, 0);
  const league = {
    schema: SCHEMA_VERSION, name, currentYear: year,
    conferences: JSON.parse(JSON.stringify(conferences)),
    coaches: {}, nextCoachId: 1,
    seasons: { [year]: season },
  };
  ensureIndependent(league);
  for (const t of Object.values(teams)) { t.coachId = t.coach ? newCoach(league, t.coach) : null; delete t.coach; }
  syncStaffs(league);
  syncRecruits(league);
  return league;
}

// ---------- coaches ----------
// Coaches are people in the dynasty: league.coaches[id] = { id, name }, and
// each season's team points at one with coachId. Hiring a coach who is at
// another program leaves that program's job open.

export function newCoach(league, name) {
  name = String(name || '').trim();
  if (!name) throw new Error('Give the coach a name.');
  league.coaches ||= {};
  league.nextCoachId ||= 1;
  const id = `c${league.nextCoachId++}`;
  league.coaches[id] = { id, name };
  return id;
}

// Every coach has ratings and every team has two assistants. Called whenever a
// coach or a team might be new; it changes nothing that's already there.
export function syncStaffs(league) {
  const se = currentSeason(league); if (!se) return;
  const d = league.draft;
  // The ratings run seasons that start with them. An offseason that hasn't got
  // to Signing Day uses them too (`draft.rated`).
  if (d && d.rated === undefined) d.rated = !!se.rated || (d.step ?? 1) <= 2;
  if (Object.values(league.coaches || {}).some(c => !c.skills)) {
    const old = Object.keys(league.seasons).length > 1 || se.phase === 'complete', res = old ? coachResumes(league) : {};
    const prog = programPrestiges(league, se.teams), at = Object.fromEntries(Object.values(se.teams).filter(t => t.coachId).map(t => [t.coachId, old ? 50 : prog[t.school]]));
    rateCoaches(league, id => prestigeOf(league, res, id), at);
  }
  fillAides(league, se.teams, se.year, !se.rated || Object.keys(league.seasons).length === 1);
  if (d) fillAides(league, d.teams, d.year);
  // What each team's manager is worth in games this season, -1 to 1.
  if (se.rated) se.iq = Object.fromEntries(Object.values(se.teams).map(t => [t.school, managerIq(skillsOf(league, t.coachId)?.mgr ?? 40)]));
}
// A poor manager counts a bit less than a sharp one: the choices the game makes
// for an average one leave more room to do worse.
export const managerIq = v => { const x = clamp((v - 50) / 50, -1, 1); return Math.round((x < 0 ? x * 0.6 : x) * 100) / 100; };
export function setSkill(league, id, k, v) {
  const c = league.coaches?.[id]; if (!c?.skills || !SKILL_KEYS.includes(k)) return;
  c.skills[k] = clamp(Math.round(Number(v) || 0), 5, 99);
  const y = String(league.currentYear); if (c.log?.[y] && !league.draft) c.log[y][k] = c.skills[k];
}

export const coachName = (league, id) => (id && league.coaches?.[id]?.name) || '';

// The school a coach leads in a set of teams, if any.
export function coachSchool(teams, id) {
  return id ? Object.values(teams).find(t => t.coachId === id)?.school || null : null;
}

// Put coach `id` (or nobody, with null) in charge of `school`. Returns the
// school the coach left, if any; that job is now open.
export function hireCoach(teams, school, id) {
  const from = coachSchool(teams, id);
  if (from && from !== school) teams[from].coachId = null;
  teams[school].coachId = id || null;
  return from && from !== school ? from : null;
}

// Coaches not leading any team in `teams`.
export function availableCoaches(league, teams) {
  const busy = new Set(Object.values(teams).map(t => t.coachId).filter(Boolean));
  return Object.values(league.coaches || {}).filter(c => !busy.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
}

export const currentSeason = league => league.seasons[league.currentYear];

// ---------- results ----------

export function applyResult(g, res, source = 'sim') {
  g.homeLine = res.homeLine; g.awayLine = res.awayLine;
  g.homeR = res.home.R; g.homeH = res.home.H; g.homeE = res.home.E;
  g.awayR = res.away.R; g.awayH = res.away.H; g.awayE = res.away.E;
  g.runRule = !!res.runRule;
  g.final = true; g.source = source;
  if (res.box) g.box = res.box; else delete g.box;
}

export function clearResult(g) {
  Object.assign(g, { final: false, homeLine: [], awayLine: [], homeR: null, homeH: null, homeE: null, awayR: null, awayH: null, awayE: null, source: null, runRule: false });
  delete g.heEstimated; delete g.box;
}

// Hits and errors for a hand-entered line score, from the teams' ratings.
export function estimateHE(season, g, homeLine, awayLine) {
  const s = season.settings;
  return estimateHitsErrors(season.teams[g.home], season.teams[g.away], g, homeLine, awayLine, {
    seed: hashStr(`${season.year}|${g.id}|${homeLine.join(',')}|${awayLine.join(',')}`), volatility: s.volatility, tiebreaker: s.tiebreaker,
  });
}

// Hand-entered games saved before hits and errors were estimated have 0 hits
// and 0 errors for both teams. Fill those in. Returns how many were updated.
export function backfillHitsErrors(season) {
  let n = 0;
  for (const g of season.games) {
    if (!g.final || g.source !== 'manual' || !season.teams[g.home] || !season.teams[g.away]) continue;
    if (g.homeH || g.awayH || g.homeE || g.awayE || (g.homeR + g.awayR) === 0) continue;
    const e = estimateHE(season, g, g.homeLine, g.awayLine);
    g.homeH = e.home.H; g.homeE = e.home.E; g.awayH = e.away.H; g.awayE = e.away.E; g.heEstimated = true;
    n++;
  }
  return n;
}

export const simResult = (season, g, seed) => simulate(season, g, seed);

// A game with a full box score that ends in this line score (see lineups.js).
export const lineResult = (season, g, homeLine, awayLine, he, seed) => simulateLine(season, g, homeLine, awayLine, he, seed);

// Box scores for played games that don't have one (games from before there
// were players). Scores, hits and errors stay as they are. Returns how many.
export function backfillBoxes(season) {
  let n = 0;
  const todo = season.games.filter(g => g.final && !g.box && season.teams[g.home] && season.teams[g.away]).sort((a, b) => a.week - b.week || a.order - b.order || a.id - b.id);
  for (const g of todo) {
    const res = lineResult(season, g, g.homeLine, g.awayLine, { home: { H: g.homeH, E: g.homeE }, away: { H: g.awayH, E: g.awayE } });
    if (!res) continue;
    g.box = res.box; g.homeH = res.home.H; g.homeE = res.home.E; g.awayH = res.away.H; g.awayE = res.away.E;
    n++;
  }
  return n;
}

// After any change: advance brackets and release polls that are due.
export function afterChange(season) {
  ensureRosters(season);
  replayRatings(season);
  progress(season);
  releaseDuePolls(season, postWeeks(season).conf);
  settleAwards(season);
}

// Simulate unplayed games matching `filter`, in calendar order. Postseason
// games appear as earlier rounds finish, so keep going until none are left.
export function simGames(season, filter = () => true, { max = 2000, autoLock = false } = {}) {
  let n = 0;
  for (;;) {
    afterChange(season);
    if (autoLock && season.phase === 'selection') { lockField(season); afterChange(season); }
    const next = season.games.filter(g => !isFinal(g) && filter(g)).sort((a, b) => a.week - b.week || a.order - b.order || a.id - b.id)[0];
    if (!next || n >= max) break;
    applyResult(next, simResult(season, next));
    n++;
  }
  afterChange(season);
  return n;
}

// ---------- editing ----------

export function addGame(season, fields) {
  const g = blankGame(season, { ...fields, order: DAY_ORDER[fields.day] ?? 4 });
  season.games.push(g);
  return g;
}

export function deleteGame(season, id) { season.games = season.games.filter(g => g.id !== id); }

// Adds a team to a set of teams (a season's, or the offseason draft's).
export function addTeam(league, teams, fields) {
  fields = { ...fields, school: fields.school?.trim() };
  if (!fields.school) throw new Error('Give the team a name.');
  if (teams[fields.school]) throw new Error('There is already a team with that name.');
  if (!league.conferences[fields.conference]) throw new Error('Pick a conference.');
  const { coachId = null, coachName: newName = '' } = fields;
  delete fields.coach;
  teams[fields.school] = makeTeam({ ...fields, coachId: null });
  delete teams[fields.school].coach;
  if (teams === league.draft?.teams) teams[fields.school].given = { off: teams[fields.school].off, pit: teams[fields.school].pit, def: teams[fields.school].def };
  if (coachId) hireCoach(teams, fields.school, coachId);
  else if (newName.trim()) teams[fields.school].coachId = newCoach(league, newName);
  // Added during a season, the team gets players right away.
  const se = Object.values(league.seasons).find(s => s.teams === teams);
  if (se) { ensureRosters(se, takenNames(league)); newSchools(league, se, [fields.school]); }
  syncStaffs(league);
  return teams[fields.school];
}

// The players a school new to the dynasty starts with have a redshirt year behind
// them (signedEarly in js/offseason.js). Not in the dynasty's first season, when everyone is new.
function newSchools(league, se, list) {
  const before = league.seasons[se.year - 1]; if (!before) return 0;
  list = list.filter(s => !before.teams[s] && se.rosters?.[s]);
  for (const s of list) signedEarly(se.rosters[s].players, se.year, se.settings?.redshirts !== false);
  if (list.length) se.rosterRev = (se.rosterRev || 0) + 1;
  return list.length;
}
// The schools that joined for the season under way when this came in, one time. At first
// (`early` is true) some or all of their seniors were left as seniors; the owner wanted
// them to have the year too, so they become juniors. It also tagged transfers.
const EARLY = 2;
function upgradeNewSchools(league) {
  const se = currentSeason(league); if (!se?.rosters || se.early === EARLY) return;
  const had = se.early; se.early = EARLY;
  if (!league.seasons[se.year - 1]) return;
  const fresh = Object.keys(se.teams).filter(s => !league.seasons[se.year - 1].teams[s] && se.rosters[s]);
  if (!had) { if (league.draft || se.phase === 'complete' || !newSchools(league, se, fresh)) return; }
  else {
    const last = playerIndex(league.seasons[se.year - 1]);
    for (const s of fresh) for (const p of se.rosters[s].players) if (p.early && p.rs === se.year - 1) {
      // A transfer played somewhere else last season, so he's back in the class he was in.
      const was = p.from && last.get(p.id)?.p; if (was) { p.cls = Math.min(4, was.cls + 1); delete p.rs; delete p.early; } else if (p.cls === 4) p.cls = 3;
    }
    se.rosterRev = (se.rosterRev || 0) + 1;
  }
  if (league.draft || !se.recruits?.pool) return;
  if (se.recruits.w <= 0) restartRace(se, se.recruits.pool); else reopenFull(se, fresh);
}

// Removes the team and its unplayed games. Played games stay in the record.
export function removeTeam(season, school) {
  delete season.teams[school];
  season.games = season.games.filter(g => isFinal(g) || (g.home !== school && g.away !== school));
}

export function renameTeam(league, season, from, to) {
  to = to.trim();
  if (!to || to === from) return;
  if (season.teams[to]) throw new Error('There is already a team with that name.');
  for (const s of Object.values(league.seasons)) {
    const R = s.recruits;
    if (R?.schools) R.schools = R.schools.map(x => (x === from ? to : x));
    for (const x of R?.top || []) { if (x.to === from) x.to = to; if (x.from === from) x.from = to; }
    if (!s.teams[from]) continue;
    s.teams[to] = { ...s.teams[from], school: to };
    delete s.teams[from];
    for (const k of ['rosters', 'lineups', 'iq']) if (s[k]?.[from]) { s[k][to] = s[k][from]; delete s[k][from]; }
    s.rosterRev = (s.rosterRev || 0) + 1;
    const swap = x => (x === from ? to : x);
    for (const g of s.games) { g.home = swap(g.home); g.away = swap(g.away); }
    for (const p of Object.values(s.polls || {})) { for (const r of p.ranks) r.team = swap(r.team); for (const r of p.others || []) r.team = swap(r.team); }
    const post = s.post || {};
    for (const k of Object.keys(post.sigs || {})) if (post.sigs[k]) post.sigs[k] = post.sigs[k].split('|').map(swap).join('|');
    for (const ev of allEvents(s)) {
      ev.seeds = ev.seeds.map(swap); ev.champion = swap(ev.champion); if (ev.host) ev.host = swap(ev.host);
      for (const n of ev.nodes) { n.winner = swap(n.winner); n.loser = swap(n.loser); }
    }
    if (post.field) for (const f of post.field) f.team = swap(f.team);
    post.champion = swap(post.champion); post.runnerUp = swap(post.runnerUp);
    for (const c of Object.keys(s.confHosts || {})) s.confHosts[c] = swap(s.confHosts[c]);
  }
}

// Keep conferences (and each season's conference tournaments) in A–Z order,
// so every list built from them reads alphabetically.
export function sortConferences(league) {
  const az = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  const sortObj = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => az(a, b)));
  if (league.conferences) league.conferences = sortObj(league.conferences);
  for (const s of Object.values(league.seasons || {})) if (s.post?.confT) s.post.confT = sortObj(s.post.confT);
  return league;
}

export function addConference(league, name, { abbr, color = '#555555' } = {}) {
  name = name.trim();
  if (!name) throw new Error('Give the conference a name.');
  if (league.conferences[name]?.retired) { delete league.conferences[name].retired; league.conferences[name].color = color; return; }
  if (league.conferences[name]) throw new Error('That conference already exists.');
  league.conferences[name] = { abbr: abbr || name.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 4), color };
  sortConferences(league);
}

export function renameConference(league, from, to) {
  to = to.trim();
  if (from === INDEPENDENT || to === INDEPENDENT) throw new Error('Independent is reserved for teams without a conference.');
  if (!to || to === from) return;
  if (league.conferences[to]) throw new Error('That conference already exists.');
  league.conferences[to] = league.conferences[from];
  delete league.conferences[from];
  for (const s of Object.values(league.seasons)) {
    for (const t of Object.values(s.teams)) if (t.conference === from) t.conference = to;
    for (const k of ['confTourney', 'confFormat']) if (s.settings[k]?.[from] != null) { s.settings[k][to] = s.settings[k][from]; delete s.settings[k][from]; }
    for (const k of ['regChamps', 'autoBids']) if (s.overrides?.[k]?.[from]) { s.overrides[k][to] = s.overrides[k][from]; delete s.overrides[k][from]; }
    if (s.post?.confT?.[from]) { s.post.confT[to] = { ...s.post.confT[from], conf: to }; delete s.post.confT[from]; }
    for (const f of s.post?.field || []) if (f.conf === from) f.conf = to;
    if (s.awards?.conf?.[from]) { s.awards.conf[to] = s.awards.conf[from]; delete s.awards.conf[from]; }
  }
  sortConferences(league);
}

export function deleteConference(league, season, name) {
  if (name === INDEPENDENT) throw new Error('Independent can\'t be deleted; it holds teams without a conference.');
  if (Object.values(season.teams).some(t => t.conference === name)) throw new Error('Move its teams to another conference first.');
  const usedEarlier = Object.values(league.seasons).some(s => Object.values(s.teams).some(t => t.conference === name));
  if (!usedEarlier) delete league.conferences[name];
  else league.conferences[name].retired = true;
}

// Rebuild the regular-season schedule (only before any regular-season game is played).
export function rebuildSchedule(season, prev = null) {
  if (season.games.some(g => g.type === 'regular' && isFinal(g))) throw new Error('Games have already been played this season.');
  season.games = season.games.filter(g => g.type !== 'regular');
  season.games.push(...generateSchedule(season, hashStr(`${season.year}-${Date.now()}`), prev));
  season.polls = {};
  season.polls[0] = generatePoll(season, 0);
}

// Back to the start of the season being played, with a new schedule (the owner asked for this
// when the schedule rules changed two weeks into 2021). Everything a season adds as it goes is
// taken out: results, box scores, polls, awards, the postseason and the recruiting race so far.
// What the offseason settled stays: rosters, preseason ratings, coaches, the class of recruits (and
// the ones the commissioner sent somewhere), the preseason poll, settings and lineups he set.
// Earlier seasons aren't touched.
export function restartSeason(league) {
  const se = currentSeason(league);
  if (league.draft) throw new Error(`The ${se.year + 1} offseason has begun, so ${se.year} can't start over.`);
  const first = se.polls?.[0], R = se.recruits?.pool ? se.recruits : null;
  const sent = R ? Object.entries(R.cards).filter(([, c]) => c.f).map(([id, c]) => [id, R.schools[c.c]]) : [];
  se.games = []; se.post = {}; se.phase = 'regular'; se.overrides = { regChamps: {}, autoBids: {} };
  delete se.awards; delete se.awardCalls;
  se.evenForm = true; se.pollRules = POLL_RULES;
  replayRatings(se); // no games, so everyone is back to his preseason rating
  rebuildSchedule(se, league.seasons[se.year - 1] || null);
  se.earlyDh = true; // the new schedule already has it
  if (first) se.polls = { 0: first };
  se.rosterRev = (se.rosterRev || 0) + 1;
  if (R) {
    se.recruits = Object.assign(newRace(se, R.pool.map(p => ({ ...p }))), { missed: R.missed });
    for (const [id, school] of sent) if (se.teams[school]) sendRecruit(se, id, school);
  }
  syncStaffs(league); syncRecruits(league); afterChange(se);
  return se;
}

// ---------- next season ----------

// The offseason itself (development, the portal, recruiting) is in
// js/offseason.js; this part keeps the draft and the coaches.
export { RATING_KEYS };
// ---------- coaches and development ----------
// Every coach's career in the dynasty: record, seasons, NCAA and MCSWS trips, titles.
export function coachResumes(league) {
  const out = {};
  for (const y of Object.keys(league.seasons).map(Number).sort((a, b) => a - b)) {
    const se = league.seasons[y], recs = records(se), ws = new Set(wsTeams(se)), field = new Set((se.post?.field || []).map(f => f.team));
    for (const t of Object.values(se.teams)) {
      if (!t.coachId || !recs[t.school]) continue;
      const c = (out[t.coachId] ||= { w: 0, l: 0, seasons: 0, ncaa: 0, mcws: 0, titles: 0 });
      c.w += recs[t.school].w; c.l += recs[t.school].l; c.seasons++;
      if (field.has(t.school)) c.ncaa++;
      if (ws.has(t.school)) c.mcws++;
      if (se.post?.champion === t.school) c.titles++;
    }
  }
  return out;
}
// Prestige, 0-100 (50 = an average head coach): winning percentage, how often
// his teams make the NCAA tournament, MCSWS trips and national titles. A short
// career counts for less, so a coach with one great season isn't an "Elite"
// name yet. A coach with no seasons in the dynasty is a little below average.
// A coach hired from the shortlist starts from his pedigree (`seed`, e.g. 58
// for a blue blood's assistant) instead, and his record takes over as he
// coaches.
export function coachPrestige(res, seed = 45) {
  if (!res || !res.seasons) return seed;
  const g = res.w + res.l, pct = g ? res.w / g : 0.5;
  const raw = (pct - 0.5) * 60 + (res.ncaa / res.seasons - 0.35) * 20 + Math.min(16, res.mcws * 4) + Math.min(21, res.titles * 7);
  const base = 50 + (seed - 45) * (2 / (res.seasons + 2));
  return clamp(Math.round(base + raw * (res.seasons / (res.seasons + 2))), 0, 100);
}
// A coach's prestige from the league: his record plus any pedigree.
export const prestigeOf = (league, resumes, id) => coachPrestige(resumes[id], league.coaches?.[id]?.seed ?? 45);
export const prestigeLabel = p => (p >= 80 ? 'Elite' : p >= 66 ? 'Proven' : p >= 54 ? 'Solid' : p >= 44 ? 'Average' : 'Struggling');
// Program prestige, 0-100 (50 = an average program): how good a school has
// been lately. Each past season counts its winning percentage, NCAA bid,
// MCSWS trip, national title and final poll rank, and older seasons fade
// (each year back counts 75% as much). A school with little history leans
// on its current talent, so a powerhouse starts out looking like one.
export const PRESTIGE_FADE = 0.75;
export function programPrestiges(league, teams) {
  const years = Object.keys(league.seasons).map(Number).sort((a, b) => b - a);
  const out = {};
  const per = years.map(y => {
    const se = league.seasons[y];
    if (se.phase !== 'complete') return null;
    const recs = records(se), ws = new Set(wsTeams(se)), field = new Set((se.post?.field || []).map(f => f.team));
    const fin = Object.fromEntries((se.polls?.final?.ranks || []).map((x, i) => [x.team, i + 1]));
    const size = se.polls?.final?.ranks?.length || 25;
    return { recs, ws, field, fin, size, champ: se.post?.champion };
  }).filter(Boolean);
  for (const t of Object.values(teams)) {
    let sum = 0, wsum = 0, w = 1;
    for (const x of per) {
      const r = x.recs[t.school];
      if (r && r.w + r.l) {
        const wp = r.w / (r.w + r.l), rk = x.fin[t.school];
        const v = (wp - 0.5) * 80 + (x.field.has(t.school) ? 8 : -3) + (x.ws.has(t.school) ? 10 : 0) + (x.champ === t.school ? 12 : 0) + (rk ? 10 * (x.size + 1 - rk) / x.size : 0);
        sum += v * w; wsum += w;
      }
      w *= PRESTIGE_FADE;
    }
    // Talent stands in for missing history (worth about 1.5 seasons).
    // (In the offseason, last season's talent, so placing points doesn't move it.)
    const g = t.dev?.prev || t.given || t, prior = (0.4 * g.off + 0.4 * g.pit + 0.2 * g.def - 70) * 1.6;
    out[t.school] = clamp(Math.round(50 + (sum + prior * 1.5) / (wsum + 1.5)), 0, 100);
  }
  return out;
}
export const programLabel = p => (p >= 80 ? 'Blue blood' : p >= 65 ? 'Power' : p >= 52 ? 'Established' : p >= 40 ? 'Middle' : 'Building');
// A new coach's first year is a roll: most hires land near what his prestige
// promises, some take off, and some flop. A bigger program magnifies it
// (more to work with, more pressure). `fit` is the multiplier, fixed for a
// given school, coach and year so it doesn't change when the page redraws.
export function hireFit(year, school, coachId) {
  const r = rng(hashStr(`fit|${year}|${school}|${coachId}`));
  return clamp(1 + normal(r) * 0.65, -0.6, 1.9);
}
export const fitLabel = f => (f >= 1.4 ? 'Great fit' : f >= 0.8 ? 'Good fit' : f >= 0.3 ? 'Slow start' : 'Rough fit');
// Work out each draft team's coach right now (after any coaching change):
// whether he's new, how the hire fits, and what he's worth to his players'
// development. `dev.coach0` is the coach who finished last season.
export function syncCoaches(league, teams = league.draft?.teams) {
  if (!teams) return;
  const year = league.draft?.year ?? league.currentYear + 1, res = coachResumes(league), prog = programPrestiges(league, teams);
  for (const t of Object.values(teams)) {
    if (!t.dev) continue;
    const isNew = (t.coachId || null) !== (t.dev.coach0 ?? null);
    t.dev.prestige = prog[t.school];
    t.dev.coachNew = isNew;
    t.dev.fit = isNew && t.coachId ? hireFit(year, t.school, t.coachId) : null;
    t.dev.coach = coachDevelopment(t.coachId ? (league.draft?.rated && skillsOf(league, t.coachId)?.dev) || prestigeOf(league, res, t.coachId) : null, t.dev.fit);
  }
}

// ---------- the offseason plan ----------
// Works out the whole offseason from the draft as it stands (see
// js/offseason.js) and puts the resulting ratings on the draft's teams.
// The commissioner's calls are in draft.calls = { portal: { playerId: school
// or '' to stay }, sign: { recruitId: school }, redshirt: { playerId: true | false } }.
const plans = new WeakMap(); // draft -> its latest plan
export const offseasonPlan = league => (league.draft && plans.get(league.draft)) || syncOffseason(league);
const seasonFacts = new WeakMap(); // finished season -> what doesn't change during the offseason
export function syncOffseason(league) {
  const d = league.draft, last = currentSeason(league);
  if (!d) return null;
  if (!d.pool) upgradeDraft(league);
  // A team came or went, so there's a different set of open spots: a new class
  // is scouted, and Signing Day starts over.
  const who = Object.keys(d.teams).sort().join('|');
  if (d.scoutedFor === undefined && Object.values(d.teams).every(t => t.dev)) d.scoutedFor = who;
  if (d.scoutedFor !== who) { scoutClass(league); if (!last.recruits?.pool) d.calls.sign = {}; d.step = 1; }
  syncStaffs(league);
  syncCoaches(league);
  if (!seasonFacts.has(last)) seasonFacts.set(last, { stats: seasonStats(last), achievers: overAchievers(last) });
  const res = coachResumes(league), coachP = Object.fromEntries(Object.keys(league.coaches || {}).map(id => [id, d.rated ? recruitPull(league, id) : prestigeOf(league, res, id)]));
  const names = takenNames(league); for (const p of d.pool) names.add(p.name);
  const size = last.settings?.development ?? 'normal';
  const plan = planOffseason({ year: d.year, last, teams: d.teams, prestige: Object.fromEntries(Object.values(d.teams).map(t => [t.school, t.dev?.prestige ?? 50])), coachP, size, frozen: size === 'none', redshirts: last.settings?.redshirts, pool: d.pool, race: signingFacts(last), names, overrides: d.calls, ...seasonFacts.get(last) });
  for (const t of Object.values(d.teams)) {
    // The ratings a new school was given shape the players it starts with.
    if (!t.dev) t.given ||= { off: t.off, pit: t.pit, def: t.def };
    Object.assign(t, plan.levels[t.school]); t.base = { ...plan.levels[t.school] };
  }
  plans.set(d, plan);
  return plan;
}

const averages = teams => { const l = Object.values(teams); return Object.fromEntries(RATING_KEYS.map(k => [k, l.reduce((n, t) => n + (t.base?.[k] ?? t[k]), 0) / (l.length || 1)])); };

function makeDraft(league) {
  const prev = currentSeason(league), year = prev.year + 1;
  ensureRosters(prev);
  const teams = JSON.parse(JSON.stringify(prev.teams));
  for (const t of Object.values(teams)) { delete t.units; t.dev = { prev: { off: t.off, pit: t.pit, def: t.def }, coach0: t.coachId || null }; }
  league.draft = { year, teams, removed: {}, moves: [], step: 1, calls: { portal: {}, sign: {}, redshirt: {} }, pool: null };
  // Recruits the commissioner sent somewhere during the season stay sent.
  syncRecruits(league);
  const R = prev.recruits; if (R?.pool) for (const [id, c] of Object.entries(R.cards)) if (c.f && teams[R.schools[c.c]]) league.draft.calls.sign[id] = R.schools[c.c];
  scoutClass(league);
  return league.draft;
}
// The national class for the draft: sized to the holes seniors leave, and
// the spots new schools have to fill.
function scoutClass(league) {
  const d = league.draft, prev = currentSeason(league), holes = {}, race = prev.recruits?.pool;
  const list = t => (t.dev ? (prev.rosters[t.school]?.players || []).filter(p => p.cls < 4) : newSchoolRoster(d.year, t, new Set()));
  for (const t of Object.values(d.teams)) for (const pos of openSpots(list(t))) holes[pos] = (holes[pos] || 0) + 1;
  league.talentLevel ||= averages(league.seasons[Math.min(...Object.keys(league.seasons).map(Number))].teams);
  d.scoutedFor = Object.keys(d.teams).sort().join('|');
  // The class everyone followed all season, plus enough for any new schools.
  if (race) { const extra = moreRecruits(league, prev, race, holes, d.scoutedFor); d.pool = extra.length ? mergeClass(race, extra) : race.map(p => ({ ...p })); return; }
  d.pool = nationalClass({ year: d.year, counts: classCounts(holes), level: league.talentLevel, now: averages(prev.teams), names: takenNames(league) });
  if (league.guests) d.pool = mergeClass(d.pool, guestClass(league, d.year, averages(prev.teams)));
}
// Names already spoken for, those in the owner's own list included.
function takenNames(league) { const n = usedNames(Object.values(league.seasons)); for (const g of league.guests || []) n.add(g.name); return n; }
// Recruits to cover open spots the class wasn't scouted for.
function moreRecruits(league, season, pool, holes, key) {
  const have = {}, counts = {}; for (const p of pool) have[p.pos] = (have[p.pos] || 0) + 1;
  for (const [pos, n] of Object.entries(classCounts(holes))) if (n > (have[pos] || 0)) counts[pos] = n - (have[pos] || 0);
  if (!Object.keys(counts).length) return [];
  const names = takenNames(league); for (const p of pool) names.add(p.name);
  return nationalClass({ year: season.year + 1, counts, level: league.talentLevel, now: averages(season.teams), names, extra: key });
}
// Recruiting for the season being played: scouts the class if there isn't one,
// and works out every week that has finished since last time. An offseason that
// was already under way when this came in keeps the class it had.
// Players from the owner's file join the class of their year. Before the first
// week is over the race simply starts again with them in it; after that they join
// it as it stands.
function joinGuests(league, se) {
  const R = se.recruits, have = new Set(R.pool.map(p => p.id));
  if (!league.guests?.some(g => g.year === R.year && !have.has(g.id))) return;
  const more = guestClass(league, R.year, averages(se.teams)).filter(p => !have.has(p.id));
  if (R.w > 0) return joinRace(se, more);
  restartRace(se, mergeClass(R.pool.filter(p => !more.some(g => g.name === p.name)), more));
}
function restartRace(se, pool) {
  const old = se.recruits, calls = Object.entries(old.cards).filter(([, c]) => c.f);
  se.recruits = Object.assign(newRace(se, pool), { missed: old.missed });
  for (const [id, c] of calls) if (se.recruits.cards[id]) { se.recruits.cards[id] = c; se.recruits.news.push(...old.news.filter(n => n.id === id && n.k === 'call')); }
}
// Loads the file. The list replaces the one before it; a class that is already
// being recruited after week 1 only gains players. Returns what happened.
export function importGuests(league, data) {
  const list = readGuests(data), se = currentSeason(league), was = new Set(Object.values(league.seasons).flatMap(s => Object.values(s.rosters || {}).flatMap(r => (r.players || []).map(p => p.id))));
  league.guests = list;
  dropGuests(league, se);
  const next = league.draft ? league.draft.year + 1 : se.year + 1;
  if (!league.draft) syncRecruits(league);
  return { total: list.length, now: league.draft ? 0 : list.filter(g => g.year === next).length, later: list.filter(g => g.year > next || (league.draft && g.year === next)).length, past: list.filter(g => g.year < next && !was.has(g.id)).length, year: next };
}
export function clearGuests(league) { delete league.guests; dropGuests(league, currentSeason(league)); if (!league.draft) syncRecruits(league); }
function dropGuests(league, se) {
  const R = se?.recruits; if (league.draft || !R?.pool || R.w > 0 || !R.pool.some(isGuest)) return;
  restartRace(se, mergeClass(R.pool.filter(p => !isGuest(p)), []));
}
export function syncRecruits(league) {
  const se = currentSeason(league);
  if (se) syncStaffs(league);
  if (!se || (!se.recruits && league.draft)) return 0;
  if (se.recruits && !se.recruits.pool) return 0;
  ensureRosters(se);
  const names = Object.keys(se.teams), holes = {};
  const fresh = !se.recruits, added = fresh ? [] : names.filter(s => !se.recruits.schools.includes(s));
  if (fresh || added.length) for (const s of names) for (const pos of openSpots((se.rosters[s]?.players || []).filter(p => p.cls < 4))) holes[pos] = (holes[pos] || 0) + 1;
  if (fresh) {
    league.talentLevel ||= averages(league.seasons[Math.min(...Object.keys(league.seasons).map(Number))].teams);
    se.recruits = newRace(se, nationalClass({ year: se.year + 1, counts: classCounts(holes), level: league.talentLevel, now: averages(se.teams), names: takenNames(league) }));
  } else if (added.length) {
    for (const s of added) { se.recruits.schools.push(s); se.recruits.staff.push(se.teams[s].coachId || null); }
    joinRace(se, moreRecruits(league, se, se.recruits.pool, holes, names.sort().join('|')));
  }
  // A class scouted before there were hidden gems gets its share.
  if (!se.recruits.missed) { if (!fresh && !se.recruits.pool.some(p => p.gem)) scoutMisses(se.recruits.pool, se.recruits.year); se.recruits.missed = true; }
  joinGuests(league, se);
  staffChanges(se);
  // Programs and coaches as they stood before this season.
  const past = { ...league, draft: null, seasons: Object.fromEntries(Object.entries(league.seasons).filter(([y]) => +y < se.year)) };
  const prog = programPrestiges(past, Object.fromEntries(Object.entries(se.teams).map(([s, t]) => [s, { ...t, ...(t.base || {}) }]))), res = coachResumes(past);
  const appeal = Object.fromEntries(names.map(s => [s, ((prog[s] ?? 50) - 50) / 17])), coach = Object.fromEntries(names.map(s => [s, ((!se.teams[s].coachId ? 32 : se.rated ? recruitPull(league, se.teams[s].coachId) : prestigeOf(league, res, se.teams[s].coachId)) - 50) / 17]));
  return advanceRace(se, { appeal, coach });
}
// An offseason that was under way before players ran it: coaches, conference
// moves and new teams stay; the old rating points are dropped.
function upgradeDraft(league) {
  const d = league.draft;
  for (const t of Object.values({ ...d.teams, ...d.removed })) {
    delete t.units;
    const old = currentSeason(league).teams[t.school];
    if (old) t.dev = { prev: { off: old.off, pit: old.pit, def: old.def }, coach0: old.coachId || null };
  }
  delete d.recruit; delete d.plan;
  d.calls = { portal: {}, sign: {}, redshirt: {} };
  ensureRosters(currentSeason(league));
  scoutClass(league);
}

// ---------- the coaching search ----------
// How attractive a head coaching job is, 0-100: mostly the program's
// prestige, then its conference (the members' average prestige) and the
// talent on hand. A coach only leaves for a job at least STEP_UP better.
export const STEP_UP = 8;
export function jobAppeal(teams, prog) {
  const conf = {};
  for (const t of Object.values(teams)) if (t.conference !== INDEPENDENT) (conf[t.conference] ||= []).push(prog[t.school] ?? 50);
  const avg = l => l.reduce((a, b) => a + b, 0) / l.length;
  return Object.fromEntries(Object.values(teams).map(t => {
    const g = t.dev?.prev || t, talent = clamp(50 + (0.4 * g.off + 0.4 * g.pit + 0.2 * g.def - 70) * 2.5, 0, 100);
    const p = prog[t.school] ?? 50, c = conf[t.conference] ? avg(conf[t.conference]) : p;
    return [t.school, Math.round(0.5 * p + 0.3 * c + 0.2 * talent)];
  }));
}
// When a job opens, a shortlist of about six: the best coaches without a
// job, head coaches at smaller programs who have been winning, and unnamed
// candidates (a top program's assistant, a small-school winner) who get a
// name when hired. Fixed for a given school and offseason.
export function coachShortlist(league, school) {
  const d = league.draft, year = d?.year ?? 0, T = d?.teams || {};
  const res = coachResumes(league), prog = programPrestiges(league, T);
  const r = rng(hashStr(`search|${year}|${school}`));
  const myP = prog[school] ?? 50;
  const busy = new Set(Object.values(T).map(t => t.coachId).filter(Boolean));
  const out = [];
  // Sitting head coaches for whom this job is a clear step up (a better job
  // by program, conference and roster), who coached their team last season.
  // They come first: a search committee calls winning head coaches.
  const appeal = jobAppeal(T, prog), mine = appeal[school] ?? 50;
  const climbers = Object.values(T).filter(t => t.school !== school && t.coachId && !(t.dev?.coach0 && t.dev.coach0 !== t.coachId) && res[t.coachId]?.seasons >= 2 && (appeal[t.school] ?? 50) <= mine - STEP_UP)
    .map(t => ({ t, p: prestigeOf(league, res, t.coachId) })).filter(x => x.p >= 50).sort((a, b) => b.p - a.p);
  for (const { t, p } of climbers.slice(0, 3)) out.push({ kind: 'head', id: t.coachId, label: coachName(league, t.coachId), note: `Head coach at ${t.school} · ${res[t.coachId].w}-${res[t.coachId].l} · step up: job ${appeal[t.school]} → ${mine}`, prestige: p, at: t.school });
  // Available coaches (fired or between jobs), only the credible ones, and
  // fewer when there are head coaches to call.
  const free = Object.values(league.coaches || {}).filter(c => !busy.has(c.id) && res[c.id]?.seasons).map(c => ({ c, p: prestigeOf(league, res, c.id) })).filter(x => x.p >= 45).sort((a, b) => b.p - a.p);
  for (const { c, p } of free.slice(0, out.length >= 2 ? 1 : 2)) out.push({ kind: 'available', id: c.id, label: c.name, note: `Available · ${res[c.id].w}-${res[c.id].l} career`, prestige: p });
  // Assistants from the best programs, and a small-school winner without a name yet.
  const powers = Object.keys(T).filter(s => s !== school).sort((a, b) => (prog[b] ?? 50) - (prog[a] ?? 50)).slice(0, 8);
  const pick = () => powers.splice(Math.floor(r() * powers.length), 1)[0];
  // One of the school's own assistants, the one who has been there longer.
  const own = Object.keys(AIDES).filter(k => T[school]?.aides?.[k] && T[school].dev).map(k => aideCandidate(league, school, k)).sort((a, b) => b.years - a.years || b.prestige - a.prestige)[0];
  while (out.length < (own ? 4 : 5) && powers.length) out.push(aideCandidate(league, pick(), r() < 0.5 ? 'p' : 'h'));
  if (own) out.push({ ...own, own: true });
  const small = ['a Division II', 'a junior college', 'an NAIA'][Math.floor(r() * 3)];
  out.push({ kind: 'unnamed', key: `small|${year}`, label: `Coach of the year at ${small} program`, note: 'A proven winner at a lower level. Higher risk.', prestige: clamp(Math.round(48 + normal(r) * 5), 38, 62), role: 'small-school head coach' });
  // Best candidates first.
  return out.slice(0, 6).sort((a, b) => b.prestige - a.prestige);
}
// An assistant as a candidate for a head coaching job.
export function aideCandidate(league, from, role) {
  const T = league.draft?.teams || currentSeason(league).teams, a = T[from].aides[role], next = league.draft?.year ?? league.currentYear;
  // How good the program was in his seasons there, and who he worked for.
  const past = { ...league, draft: null, seasons: Object.fromEntries(Object.entries(league.seasons).filter(([y]) => +y >= a.since)) };
  const team = programPrestiges(past, { [from]: T[from] })[from], years = Math.max(0, next - a.since);
  const boss = currentSeason(league).teams[from]?.coachId || null, o = aideOutlook(league, { team, years, boss });
  return { kind: 'aide', key: `${from}|${role}`, label: a.name, note: `${from} ${AIDES[role].toLowerCase()}, ${years ? `${years} season${years === 1 ? '' : 's'}` : 'new this year'}${a.pid ? ` · played at ${a.alma}` : ''}`, pid: a.pid, prestige: Math.round(o.base), from, role, team, years, boss, ...o };
}
// Hire an assistant as a head coach: his ratings are rolled now, and his old
// school gets a new assistant.
export function hireAide(league, school, cand) {
  const T = league.draft?.teams || currentSeason(league).teams, year = league.draft?.year ?? league.currentYear, was = T[cand.from].aides[cand.role], id = newCoach(league, was.name);
  Object.assign(league.coaches[id], { seed: cand.prestige, from: `${cand.from} ${AIDES[cand.role].toLowerCase()}`, under: cand.boss || undefined, skills: rollSkills(`${id}|${year}|${school}`, cand.mean) });
  if (was.pid) Object.assign(league.coaches[id], { pid: was.pid, alma: was.alma, grad: was.grad });
  T[cand.from].aides[cand.role] = newAide(league, cand.from, cand.role, year, id);
  hireCoach(T, school, id);
  return id;
}
// Hire an unnamed shortlist candidate: he becomes a coach in the dynasty with
// his pedigree as a starting prestige.
export function hireUnnamed(league, school, cand, name) {
  const id = newCoach(league, name);
  league.coaches[id].seed = cand.prestige;
  league.coaches[id].from = cand.label;
  league.coaches[id].skills = rollSkills(`${id}|${school}`, Object.fromEntries(SKILL_KEYS.map(k => [k, cand.prestige])));
  hireCoach(league.draft.teams, school, id);
  return id;
}

// ---------- offseason ----------
// Once the champion is crowned, next season's teams live in a draft the
// commissioner can change: move teams between conferences, add or remove
// teams, change coaches and ratings. Starting the season builds the schedule.

export function beginOffseason(league) {
  const prev = currentSeason(league);
  if (prev.phase !== 'complete') throw new Error('Finish the season first.');
  if (!league.draft || league.draft.year !== prev.year + 1) makeDraft(league);
  syncOffseason(league);
  return league.draft;
}

export function draftRemoveTeam(league, school) {
  const d = league.draft;
  d.removed[school] = d.teams[school];
  delete d.teams[school];
}

export function draftRestoreTeam(league, school) {
  const d = league.draft;
  if (!d.removed[school]) return;
  if (!league.conferences[d.removed[school].conference] || league.conferences[d.removed[school].conference].retired) {
    d.removed[school].conference = Object.keys(league.conferences).find(c => !league.conferences[c].retired);
  }
  d.teams[school] = d.removed[school];
  delete d.removed[school];
}

// The five steps of an offseason. `draft.step` is the furthest one reached.
export const OFF_STEPS = ['Teams and conferences', 'Coaching carousel', 'Signing Day', 'Transfer portal', 'Schedule'];

// Next season's schedule as the draft stands, the same one startNextSeason
// will build. `draft.scheduleSeed` changes when it's shuffled.
export function draftSchedule(league) {
  const d = league.draft, prev = currentSeason(league);
  return generateSchedule({ year: d.year, teams: d.teams, settings: prev.settings, games: [], nextId: 1 }, d.scheduleSeed, prev);
}

// Problems that would make next season's schedule lopsided.
export function draftWarnings(league) {
  const out = [];
  const count = {};
  for (const t of Object.values(league.draft.teams)) count[t.conference] = (count[t.conference] || 0) + 1;
  for (const [c, n] of Object.entries(count)) {
    if (n === 1) out.push(`${c} has only one team, so it has no conference games. It still gets an automatic bid.`);
    const R = currentSeason(league).settings.regWeeks ?? DEFAULT_REG_WEEKS;
    const rounds = n % 2 ? n : n - 1, fits = confWeeksFor(R, rounds);
    if (rounds > fits) out.push(`${c} has ${n} teams. Conference play is capped at ${fits} weeks, so each team plays ${(() => { const names = Array.from({ length: n }, (_, i) => `t${i}`); return confSeriesCounts(confRounds(names, fits, rng(n)), names).t0; })()} of its ${n - 1} conference opponents (which ones changes every season). Every member plays the same number of conference series.`);
  }
  if (Object.keys(league.draft.teams).length < 16) out.push('The NCAA field needs at least 16 teams.');
  const open = Object.values(league.draft.teams).filter(t => !t.coachId).map(t => t.school).sort();
  if (open.length) out.push(`No head coach yet: ${open.join(', ')}.`);
  return out;
}

export function startNextSeason(league) {
  const prev = currentSeason(league);
  const year = prev.year + 1;
  if (league.draft?.year !== year) makeDraft(league);
  if (Object.keys(league.draft.teams).length < 16) throw new Error('The NCAA field needs at least 16 teams.');
  awardsOf(prev); // settled, and saved with the season
  const plan = syncOffseason(league), { teams, moves = [], scheduleSeed } = league.draft;
  const added = Object.values(teams).filter(t => !t.dev);
  // New schools change what an average team is.
  if (added.length) { const n = Object.keys(teams).length; for (const k of RATING_KEYS) league.talentLevel[k] = (league.talentLevel[k] * (n - added.length) + added.reduce((x, t) => x + t[k], 0)) / n; }
  delete league.draft;
  for (const t of Object.values(teams)) { delete t.dev; delete t.given; delete t.units; }
  const season = newSeason(year, teams, prev.settings, prev, scheduleSeed);
  // Custom tournament brackets: the builder's latest version.
  for (const id of Object.keys(season.settings.customBrackets || {})) { const b = (league.brackets || []).find(x => x.id === id); if (b) season.settings.customBrackets[id] = JSON.parse(JSON.stringify(b)); }
  season.rosters = plan.rosters; season.nextPid = 1; season.rosterRev = 1; season.early = EARLY;
  season.coachMoves = moves;
  archiveRace(prev, plan);
  season.recruiting = {
    classes: plan.classes,
    signees: Object.fromEntries(Object.entries(plan.signees).map(([s, l]) => [s, l.map(x => x.id)])),
    portal: plan.entries.filter(e => e.to).map(e => ({ id: e.id, from: e.from, to: e.to, reason: e.reason })),
  };
  season.carryPoll = prev.polls.final || null;
  season.polls[0] = generatePoll(season, 0);
  league.seasons[year] = season;
  league.currentYear = year;
  growSkills(league, prev, season);
  syncStaffs(league);
  syncRecruits(league);
  return season;
}

export function seasonWeeks(season) {
  const weeks = [...new Set(season.games.map(g => g.week))].sort((a, b) => a - b);
  return weeks;
}

// Name of a week in `season`: regular-season weeks are "Week n"; the weeks
// after are named for their stage.
export function weekName(w, season) {
  if (season) {
    const W = postWeeks(season);
    const names = { [W.conf]: 'Conf. Tournaments', [W.regional]: 'Regionals', [W.mcws]: 'MCSWS' };
    if (W.super) names[W.super] = 'Super Regionals';
    if (W.finals) names[W.finals] = 'MCSWS Finals';
    if (names[w]) return names[w];
  }
  return `Week ${w}`;
}
export const isRegularWeek = (w, season) => w <= regWeeksOf(season);

// Bring an older save up to date: no pitching staffs (v2), coaches as
// people and preseason ratings for in-season movement (v3), season length,
// midweek format and NCAA tournament format as settings (v4).
// Every league has an Independent "conference" for teams without one.
export function ensureIndependent(league) {
  league.conferences ||= {};
  league.conferences[INDEPENDENT] ||= { abbr: 'Ind.', color: '#5f6b7a' };
  delete league.conferences[INDEPENDENT].retired;
}

// Baseball already has the MCWS, so the owner renamed the championship. Seasons
// saved under the old name take the new one; a name typed in Settings stays.
const OLD_SERIES = "Men's College World Series", SERIES = "Men's College Softball World Series";
function renameSeries(league) {
  for (const se of Object.values(league.seasons || {})) {
    if (se.settings?.mcwsName !== OLD_SERIES) continue;
    se.settings.mcwsName = SERIES;
    for (const g of se.games) if (g.type === 'mcws' && g.label) g.label = g.label.replace(OLD_SERIES, SERIES);
  }
}
export function migrateLeague(league) {
  ensureIndependent(league);
  sortConferences(league);
  // Home fields for teams saved before they existed.
  for (const teams of [...Object.values(league.seasons || {}).map(se => se.teams), ...(league.draft ? [league.draft.teams] : [])]) for (const t of Object.values(teams || {})) fillSite(t);
  // Regionals and super regionals are named after the host's city.
  for (const se of Object.values(league.seasons || {})) citySiteNames(se);
  if (league.seasons?.[league.currentYear]) { applyEarlyDh(league.seasons[league.currentYear]); refreshPolls(league.seasons[league.currentYear]); }
  renameSeries(league);
  const v = league.schema || 1;
  if (v >= SCHEMA_VERSION) { syncStaffs(league); upgradeNewSchools(league); return league; }
  if (v < 4) {
    for (const se of Object.values(league.seasons)) {
      // Seasons already scheduled keep their length; new schedules use the settings.
      se.regWeeks ??= Math.max(1, ...se.games.filter(g => g.type === 'regular').map(g => g.week)) || 14;
      se.settings.regWeeks ??= DEFAULT_REG_WEEKS;
      se.settings.midweek ??= 'mixed';
      se.settings.ncaa ??= { ...DEFAULT_NCAA };
      if (se.post?.regionals && !se.post.cfg) se.post.cfg = { ...DEFAULT_NCAA };
      (se.post?.regionals || []).forEach((ev, i) => { ev.path ??= i; });
    }
  }
  const allTeams = () => [...Object.keys(league.seasons).map(Number).sort((a, b) => a - b).map(y => league.seasons[y].teams), ...(league.draft ? [league.draft.teams] : [])];
  for (const se of Object.values(league.seasons)) {
    for (const g of se.games) { for (const k of ['pitching', 'wp', 'lp', 'sv', 'homeStarter', 'awayStarter', 'homeSlot', 'awaySlot']) delete g[k]; }
    se.settings.form ??= 'normal';
    se.settings.confFormat ??= {};
  }
  if (v < 3) {
    league.coaches ||= {};
    league.nextCoachId ||= 1;
    const ids = new Map(); // "school|name" -> id, so a coach stays one person across seasons
    for (const teams of allTeams()) {
      for (const t of Object.values(teams)) {
        delete t.staff;
        const name = (t.coach ?? COACHES[t.school] ?? '').trim();
        if (name && !t.coachId) {
          const k = `${t.school}|${name}`;
          if (!ids.has(k)) ids.set(k, newCoach(league, name));
          t.coachId = ids.get(k);
        }
        t.coachId ??= null;
        delete t.coach;
        ensureBase(t);
      }
    }
  }
  league.schema = SCHEMA_VERSION;
  syncStaffs(league);
  return league;
}
