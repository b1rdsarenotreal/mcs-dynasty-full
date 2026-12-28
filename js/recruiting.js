// Recruiting, all season long. Next year's class is ranked before the first
// game, and every week of the season each recruit looks at his schools again:
// he narrows his list (five, three, two), visits, and one week commits.
//
// `season.recruits` holds the race, and it's kept as it happens, like the polls:
// a week is worked out once, when its last game is final, and never again.
//   { year, w (weeks worked out), pool (the class), schools (names; everything
//     else points at one by its place here, so renaming a school is safe),
//     staff [coach ids], cards { recruitId: card }, news [...] }
// A card: l [[school, %]] his list, best first; d the week he decides (99 =
// Signing Day); c the school he's committed to and cw the week; f sent there by
// the commissioner; v his next visit [school, week]; b { school: what a visit was
// worth }; h his list week by week (top HISTORY recruits only).
// News: { w, k: 'commit' | 'flip' | 'open' | 'visit' | 'cut' | 'lead' | 'call', id, s, from, n }.
//
// Who he picks is the same question as on Signing Day (planOffseason in
// js/offseason.js): the program, the coach, his chance to play, the trip home and
// his own taste. In here a good season also pulls and a bad one pushes. The class
// goes in order, best first, each holding a spot at the school he'd pick, so an
// early commitment never takes the spot of a better recruit who wants it.

import { rng, normal, clamp, hashStr } from './util.js?v=20261228135908';
import { cityPoint, miles } from './geo.js?v=20261228135908';
import { canadaPoint } from './hotbeds.js?v=20261228135908';
import { overall, current } from './roster.js?v=20261228135908';
import { records, isFinal, winnerOf } from './standings.js?v=20261228135908';
import { regWeeksOf, postWeeks } from './postseason.js?v=20261228135908';
import { openSpots, incumbent, recruitValue, ceilingText } from './offseason.js?v=20261228135908';

export const HISTORY = 150, SIGNING_DAY = 99;
const roll = key => rng(hashStr(key))();

// What matters to him, each about 1 on average.
export const WANTS = { win: 'Winning', home: 'Close to home', play: 'Playing early', coach: 'The coach' };
const LOW = 0.45, WIDE = 1.1;
export function wants(id) {
  const r = rng(hashStr(`wants|${id}`));
  return { win: LOW + WIDE * r(), home: LOW + WIDE * r(), play: LOW + WIDE * r(), coach: LOW + WIDE * r() };
}
export const wantLevel = x => clamp(Math.ceil(((x - LOW) / WIDE) * 5), 1, 5);

// How much he likes one school. `at` is the school's place in recruits.schools
// (or its name, for one new to the dynasty). x: { appeal, coach, edge, far, form }.
const TASTE = 1.1, PULL = 1.6;
const tastes = new Map();
const taste = (id, at) => { const k = `${id}|${at}`; let v = tastes.get(k); if (v === undefined) { if (tastes.size > 60000) tastes.clear(); tastes.set(k, (v = normal(rng(hashStr(`taste|${k}`))))); } return v; };
export function liking(p, at, x, w = wants(p.id)) {
  const trip = p.country && p.country !== 'CAN' ? 0.7 : w.home * x.far / 850;
  return w.win * (x.appeal * PULL + (x.form || 0)) + w.coach * x.coach * 0.45 + w.play * clamp(x.edge / 8, -1.2, 1) * 0.6 - trip + taste(p.id, at) * TASTE;
}
export const tripHome = (home, spot) => { const h = cityPoint(home) || canadaPoint(home); return h && spot ? miles(h, spot) : 800; };

// ---------- the calendar ----------

export function lastWeek(season) { return Math.max(...Object.values(postWeeks(season))); }
// Weeks that are completely over.
export function weeksDone(season) {
  const end = lastWeek(season), R = regWeeksOf(season);
  if (season.phase === 'complete') return end;
  const open = {}, any = new Set(); for (const g of season.games) { any.add(g.week); if (!isFinal(g)) open[g.week] = true; }
  let w = 0;
  while (w < end && !open[w + 1] && any.has(w + 1) && (w + 1 <= R || [...any].some(x => x > w + 1))) w++;
  return w;
}
// When he decides. Few do early, most as the season goes on, and more than a
// quarter wait for Signing Day; the very best take a little longer.
function decides(p, season) {
  const R = regWeeksOf(season), end = lastWeek(season), u = clamp(roll(`decide|${p.id}`) + (p.stars === 5 ? 0.08 : 0), 0, 1);
  if (u > 0.73) return SIGNING_DAY;
  if (u > 0.6) return R + 1 + Math.floor(((u - 0.6) / 0.13) * (end - R)); // during the postseason
  return Math.max(2, Math.ceil(R * Math.pow(u / 0.6, 0.65)));
}
// How far along he is, 0 to 1, and how many schools he's down to.
const along = (card, w, end) => clamp(w / (card.d === SIGNING_DAY ? end + 3 : card.d), 0, 1);
const listSize = f => (f < 0.3 ? 8 : f < 0.58 ? 5 : f < 0.8 ? 3 : 2);
export const STAGES = { 8: 'Open', 5: 'Top five', 3: 'Top three', 2: 'Final two' };

// ---------- starting ----------

export function newRace(season, pool) {
  const schools = Object.keys(season.teams).sort();
  const R = { year: season.year + 1, w: -1, pool, schools, staff: schools.map(s => season.teams[s].coachId || null), cards: {}, news: [] };
  for (const p of pool) R.cards[p.id] = { l: [], d: decides(p, season) };
  return R;
}
// More recruits, for a school that came in after the class was scouted.
export function joinRace(season, extra) {
  const R = season.recruits;
  R.pool = mergeClass(R.pool, extra);
  for (const p of extra) R.cards[p.id] = { l: [], d: Math.max(decides(p, season), R.w + 2) };
}
// Two groups of recruits ranked as one class.
export function mergeClass(a, b) {
  const out = [...a, ...b].map(p => ({ ...p })).sort((x, y) => (y.scout ?? 0) - (x.scout ?? 0) || x.id.localeCompare(y.id));
  out.forEach((p, i) => { p.nat = i + 1; p.stars = starsAt(i / out.length); });
  return out;
}
export const starsAt = q => (q < 0.03 ? 5 : q < 0.15 ? 4 : q < 0.5 ? 3 : 2);

// ---------- a week ----------

// His list after week w. Weeks he sat out (he was committed) repeat the last one.
const note = (c, w, l) => { const h = (c.h ||= []); while (h.length < w) h.push(h[h.length - 1] || []); h[w] = l; };

// What a school's season is doing for it: how it's playing against what's
// expected of the program, its ranking, and what happened this week.
function forms(season, w, appeal) {
  const all = records(season, g => g.week <= w), now = records(season, g => g.week === w), out = {}, wp = x => (x && x.w + x.l ? x.w / (x.w + x.l) : 0.5);
  const poll = season.polls?.[w] || (w > regWeeksOf(season) ? season.polls?.final : null), rank = {}; (poll?.ranks || []).forEach((x, i) => { rank[x.team] = i + 1; });
  const was = {}; (season.polls?.[w - 1]?.ranks || []).forEach((x, i) => { was[x.team] = i + 1; });
  const big = {}; for (const g of season.games) if (g.week === w && isFinal(g)) { const t = winnerOf(g), o = t === g.home ? g.away : g.home; if (was[o] <= 15) big[t] = Math.min(0.2, (big[t] || 0) + 0.1); }
  const size = poll?.ranks?.length || 25;
  for (const s of Object.keys(season.teams)) {
    const x = all[s], n = x ? x.w + x.l : 0, wk = now[s];
    let v = (wp(x) - (0.5 + appeal[s] * 0.1)) * 1.9 * Math.min(1, n / 20) + (rank[s] ? 0.22 * (size + 1 - rank[s]) / size : 0);
    if (wk && wk.w + wk.l) v += (wp(wk) - 0.5) * 0.3 + (big[s] || 0);
    if (season.post?.champion === s && w >= lastWeek(season)) v += 0.35;
    out[s] = clamp(v, -0.8, 0.9);
  }
  return out;
}

// facts: { appeal {school}, coach {school}, both on the scale Signing Day uses }.
export function advanceRace(season, facts, through = weeksDone(season)) {
  const R = season.recruits;
  if (!R?.pool) return 0;
  let n = 0;
  const T = season.teams, at = R.schools.map((s, i) => [s, i]).filter(([s]) => T[s]);
  if (R.w >= through) return 0;
  // What doesn't change during the season.
  const stay = {}, spot = {}, best = {};
  for (const [s] of at) { stay[s] = (season.rosters[s]?.players || []).filter(p => p.cls < 4).map(p => ({ ...p })); spot[s] = cityPoint(T[s].city); best[s] = {}; }
  const inc = (s, pos) => (best[s][pos] ??= incumbent(stay[s], pos) + 1.5); // they'll be better by next year
  const trips = new Map(), W = new Map(R.pool.map(p => [p.id, wants(p.id)]));
  const trip = (p, s) => { const k = `${p.home}|${s}`; let d = trips.get(k); if (d === undefined) trips.set(k, (d = tripHome(p.home, spot[s]))); return d; };
  const end = lastWeek(season);
  while (R.w < through) {
    const w = ++R.w, form = w ? forms(season, w, facts.appeal) : {}, news = (k, id, s, more = {}) => R.news.push({ w, k, id, s, ...more });
    n++;
    const val = (p, s, i) => liking(p, i, { appeal: facts.appeal[s], coach: facts.coach[s], edge: overall(p) - inc(s, p.pos), far: trip(p, s), form: form[s] || 0 }, W.get(p.id)) + (R.cards[p.id].b?.[i] || 0);
    // This weekend's visits: they nearly always help, more so if the team wins.
    if (w) for (const p of R.pool) {
      const c = R.cards[p.id]; if (!c.v || c.v[1] !== w) continue;
      const i = c.v[0], s = R.schools[i]; delete c.v;
      if (c.c !== undefined || !T[s]) continue;
      const gs = season.games.filter(g => g.week === w && g.home === s && isFinal(g)), won = gs.filter(g => winnerOf(g) === s).length > gs.length / 2;
      (c.b ||= {})[i] = Math.round((0.1 + 0.35 * roll(`visit|${p.id}|${i}`) + (won ? 0.12 : -0.08)) * 100) / 100; news('visit', p.id, i);
    }
    // Spots left once everyone who has committed is counted.
    const left = {}; for (const [s] of at) left[s] = openSpots(stay[s]);
    const take = (s, pos) => { const k = left[s].indexOf(pos); if (k >= 0) left[s].splice(k, 1); return k >= 0; };
    for (const p of R.pool) { const c = R.cards[p.id]; if (c.c === undefined) continue; if (T[R.schools[c.c]]) take(R.schools[c.c], p.pos); else { news('open', p.id, c.c); delete c.c; delete c.cw; delete c.f; c.d = w + 2; } }
    const today = [], open = Object.fromEntries(Object.entries(left).map(([s, l]) => [s, [...l]])); // open: before anyone undecided is counted
    const fill = (s, pos) => { const k = open[s].indexOf(pos); if (k >= 0) open[s].splice(k, 1); };
    for (const p of R.pool) {
      const c = R.cards[p.id]; if (c.c !== undefined) continue;
      const f = along(c, w, end), size = listSize(f), had = c.l.map(x => x[0]), cutBefore = c.n || 8, can = [];
      for (const [s, i] of at) if (left[s].includes(p.pos)) can.push([i, val(p, s, i)]);
      can.sort((a, b) => b[1] - a[1]);
      // Once he has made a list, he sticks to it as long as those schools have a spot.
      const mine = cutBefore < 8 ? can.filter(([i]) => had.includes(i)) : can, l = [...mine, ...can.filter(x => !mine.includes(x))].slice(0, Math.max(2, Math.min(size, mine.length)));
      if (!l.length) { c.l = []; if (p.nat <= HISTORY) note(c, w, []); continue; }
      const heat = 0.95 + 0.85 * f, e = (size === 8 ? can.slice(0, 14) : l).map(([, v]) => Math.exp((v - l[0][1]) * heat)), sum = e.reduce((a, b) => a + b, 0);
      const lead = had[0]; c.l = l.map(([i], k) => [i, Math.max(1, Math.round((e[k] / sum) * (l.length > 1 ? 97 : 100)))]);
      take(R.schools[l[0][0]], p.pos);
      if (p.nat <= HISTORY) note(c, w, c.l.slice(0, 5));
      if (size < cutBefore) { c.n = size; if (p.nat <= 60) news('cut', p.id, l[0][0], { n: Math.min(size, l.length) }); }
      if (w && p.nat <= 60 && lead !== undefined && lead !== l[0][0] && had.includes(l[0][0])) news('lead', p.id, l[0][0], { from: lead });
      // He's ready, or it has been one school for a while.
      if (w && (w >= c.d || (c.l[0][1] >= 85 && f > 0.6 && roll(`rush|${p.id}|${w}`) < 0.2))) today.push([p, c, l[0][0]]);
      else if (w < regWeeksOf(season) && size <= 5 && !c.v && p.nat <= 250 && roll(`trip|${p.id}|${w}`) < 0.3) {
        // Next weekend's visit, to one of his top three that's at home.
        const go = l.slice(0, 3).map(x => x[0]).filter(i => !c.b?.[i] && season.games.some(g => g.week === w + 1 && g.home === R.schools[i] && !g.neutral && ['Fri', 'Sat', 'Sun'].includes(g.day)));
        if (go.length) c.v = [go[Math.floor(roll(`where|${p.id}|${w}`) * go.length)], w + 1];
      }
    }
    // Second thoughts: a commitment is hard to break, but a much better fit with
    // a spot open, usually because his school's season fell apart, can do it.
    for (const [p, , i] of today) fill(R.schools[i], p.pos);
    if (w) for (const p of R.pool) {
      const c = R.cards[p.id]; if (c.c === undefined || c.f || c.cw === w || c.flip) continue;
      const mine = R.schools[c.c], v0 = val(p, mine, c.c); let to = null, bv = v0 + 1.3;
      for (const [s, i] of at) if (i !== c.c && open[s].includes(p.pos)) { const v = val(p, s, i); if (v > bv) { bv = v; to = i; } }
      if (to === null || roll(`flip|${p.id}|${w}`) > 0.016) continue;
      open[mine].push(p.pos); fill(R.schools[to], p.pos);
      news('flip', p.id, to, { from: c.c }); c.c = to; c.cw = w; c.flip = 1; c.l = [[to, 100]]; if (c.h) note(c, w, [[to, 100]]);
    }
    for (const [p, c, i] of today) { c.c = i; c.cw = w; c.l = [[i, 100]]; delete c.v; if (c.h) note(c, w, [[i, 100]]); news('commit', p.id, i); }
  }
  return n;
}

// A roster changed so that fewer spots open up: the last to commit there look around again.
// The commissioner's own calls stay.
export function reopenFull(season, schools) {
  const R = season.recruits; if (!R?.pool) return 0;
  let n = 0;
  for (const s of schools) {
    const i = R.schools.indexOf(s), left = openSpots((season.rosters[s]?.players || []).filter(p => p.cls < 4));
    const mine = R.pool.filter(p => R.cards[p.id].c === i).sort((a, b) => (R.cards[b.id].f || 0) - (R.cards[a.id].f || 0) || R.cards[a.id].cw - R.cards[b.id].cw || a.nat - b.nat);
    for (const p of mine) {
      const c = R.cards[p.id], k = left.indexOf(p.pos); if (k >= 0) { left.splice(k, 1); continue; }
      if (c.f) continue;
      delete c.c; delete c.cw; c.l = []; delete c.n; if (c.d !== SIGNING_DAY) c.d = Math.max(c.d, R.w + 2);
      R.news.push({ w: Math.max(0, R.w), k: 'open', id: p.id, s: i, full: 1 }); n++;
    }
  }
  return n;
}

// A new head coach during the season: some of his school's commitments think again.
export function staffChanges(season) {
  const R = season.recruits; if (!R?.pool) return;
  R.schools.forEach((s, i) => {
    const id = season.teams[s]?.coachId || null;
    if (!season.teams[s] || R.staff[i] === id) return;
    R.staff[i] = id;
    for (const p of R.pool) { const c = R.cards[p.id]; if (c.c === i && !c.f && roll(`newcoach|${p.id}|${id}`) < 0.35) { delete c.c; delete c.cw; c.d = R.w + 2; R.news.push({ w: Math.max(0, R.w), k: 'open', id: p.id, s: i }); } }
  });
}

// ---------- the commissioner ----------

// Schools with a spot at his position that nobody has committed to.
export function roomFor(season, p) {
  const R = season.recruits, used = {};
  for (const q of R.pool) { const c = R.cards[q.id]; if (q.id !== p.id && c.c !== undefined && q.pos === p.pos) used[c.c] = (used[c.c] || 0) + 1; }
  return R.schools.filter((s, i) => season.teams[s] && openSpots((season.rosters[s]?.players || []).filter(x => x.cls < 4)).filter(x => x === p.pos).length > (used[i] || 0));
}
export function sendRecruit(season, id, school) {
  const R = season.recruits, c = R.cards[id], w = Math.max(0, R.w);
  R.news = R.news.filter(x => !(x.id === id && x.k === 'call'));
  if (!school) { if (c.f) { delete c.c; delete c.cw; delete c.f; c.l = []; delete c.n; c.d = c.d === SIGNING_DAY ? c.d : Math.max(c.d, w + 1); } return; }
  const i = R.schools.indexOf(school); if (i < 0) return;
  Object.assign(c, { c: i, cw: w, f: 1, l: [[i, 100]] }); delete c.v;
  R.news.push({ w, k: 'call', id, s: i });
}

// ---------- reading it ----------

// Classes so far: [{ school, ids, value, spots, rank }], best first.
export function classesSoFar(season) {
  const R = season.recruits, by = {};
  for (const p of R.pool) { const c = R.cards[p.id].c; if (c !== undefined) (by[R.schools[c]] ||= []).push(p); }
  const list = Object.keys(season.teams).map(s => ({ school: s, list: by[s] || [], value: (by[s] || []).reduce((n, p) => n + recruitValue(p), 0), spots: openSpots((season.rosters[s]?.players || []).filter(p => p.cls < 4)) }));
  return list.sort((a, b) => b.value - a.value || a.school.localeCompare(b.school)).map((x, i) => ({ ...x, rank: i + 1 }));
}
// Schools moving up and down with the best recruits since the week before.
export function movers(season) {
  const R = season.recruits, n = {};
  for (const p of R.pool.slice(0, HISTORY)) {
    const h = R.cards[p.id].h || []; if (h.length < 2 || h.length <= R.w) continue;
    const a = Object.fromEntries(h[h.length - 2]), b = Object.fromEntries(h[h.length - 1]);
    for (const i of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = (b[i] || 0) - (a[i] || 0); if (Math.abs(d) >= 4) { const x = (n[i] ||= { up: 0, down: 0 }); d > 0 ? x.up++ : x.down++; } }
  }
  return Object.entries(n).map(([i, x]) => ({ school: R.schools[i], ...x, net: x.up - x.down })).filter(x => season.teams[x.school]).sort((a, b) => b.net - a.net || b.up - a.up);
}

// ---------- Signing Day ----------

// What the offseason needs to know: who's committed where, and how each
// recruit sees a school after the season he watched.
export function signingFacts(season) {
  const R = season?.recruits; if (!R?.pool) return null;
  const place = Object.fromEntries(R.schools.map((s, i) => [s, i])), commits = {};
  for (const p of R.pool) { const c = R.cards[p.id]; if (c.c !== undefined && !c.f) commits[p.id] = { school: R.schools[c.c], w: c.cw }; }
  return {
    commits,
    // About a third think again when the coach they committed to is gone, and a few just do.
    wavers: (id, newCoach) => roll(`signing|${id}`) < (newCoach ? 0.35 : 0.02),
    value: (p, s, x) => {
      const i = place[s], c = R.cards[p.id];
      return liking(p, i ?? s, x) + (c?.b?.[i] || 0) + (c?.c === undefined && c?.l?.some(([k]) => k === i) ? 0.45 : 0) + (c?.c === i && i !== undefined ? 0.35 : 0);
    },
  };
}
// What's kept once the class has signed.
export const ARCHIVE = 100;
export function archiveRace(season, plan) {
  const R = season.recruits; if (!R?.pool) return;
  const where = {}; for (const [s, l] of Object.entries(plan.signees)) for (const x of l) where[x.id] = s;
  season.recruits = { year: R.year, done: true, top: R.pool.slice(0, ARCHIVE).map(p => { const c = R.cards[p.id], had = c?.c !== undefined ? R.schools[c.c] : null; return { id: p.id, name: p.name, pos: p.pos, home: p.home, nat: p.nat, stars: p.stars, ovr: overall(p), pot: ceilingText(p), to: where[p.id] || null, w: had && had === where[p.id] ? c.cw : null, from: had && had !== where[p.id] ? had : null }; }) };
}
