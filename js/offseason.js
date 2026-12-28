// The offseason, player by player. Seniors graduate, everyone else gets
// better or worse, a national class of recruits (named players with hometowns,
// stars and ratings) signs on Signing Day, players enter the transfer portal
// and pick a new school, and recruits still looking fill what's left. A team's OFF, PIT and DEF for the new season are worked out
// from the roster it ends up with; nothing is added on top.
//
// `planOffseason` works it all out from the draft as it stands, and gives the
// same answer every time for the same draft, so changing a coach or sending a
// player somewhere else reworks only what that change touches.

import { rng, normal, clamp, hashStr } from './util.js?v=20261228130305';
import { usHome, INTL_SHARE, pickCountry, countryEdge, canadaPoint } from './hotbeds.js?v=20261228130305';
import { cityPoint, miles } from './geo.js?v=20261228130305';
import { HIT_NEEDS, HITTERS, PITCHERS, BAT_KEYS, ARM_KEYS, batOvr, armOvr, overall, isPitcher, current, makePlayer, rosterLevels, fitRoster, buildRoster, fitAt, canPlay, pickLineup } from './roster.js?v=20261228130305';
import { seasonStats } from './stats.js?v=20261228130305';
import { records } from './standings.js?v=20261228130305';

export const RATING_KEYS = ['off', 'pit', 'def'];
export const starsLabel = n => '★'.repeat(n);
const yy = y => String(y % 100).padStart(2, '0');
const cl = x => clamp(Math.round(x), 30, 99);

// ---------- the national class ----------

export const CLASS_SD = 10.5;    // how spread out the national class is
export const FRESHMAN_GAP = 9.5; // a typical freshman is this far below a typical starter

// The recruits for one season: enough at every position for the league's
// holes, with some left over. `level` is the talent the league is meant to
// average and `now` what it does average; the class leans toward closing the
// gap, which keeps talent from drifting up or down over the decades.
// `extra`: a few more for a class already scouted (a school came in late).
// Leans a class toward the talent the dynasty started with, so it doesn't drift.
export const classLean = (level, now) => Object.fromEntries(RATING_KEYS.map(k => [k, clamp((level[k] - now[k]) * 1.4, -7, 7)]));
export function nationalClass({ year, counts, level, now, names, extra = '' }) {
  const r = rng(hashStr(`class|${year}${extra ? `|${extra}` : ''}`)), src = { year, nextPid: 1, tag: `${yy(year)}r${extra ? `${hashStr(extra).toString(36)}-` : ''}` }, out = [];
  const lean = classLean(level, now);
  for (const [pos, n] of Object.entries(counts)) for (let i = 0; i < n; i++) {
    const country = r() < INTL_SHARE ? pickCountry(r) : null, z = normal(r) + (country ? countryEdge(country) / CLASS_SD : 0), glove = level.def + lean.def - 5.5 + z * 2.5 + normal(r) * 4.5;
    const p = pos === 'P'
      ? makePlayer(src, r, { country, pos, cls: 1, arm: level.pit + lean.pit - FRESHMAN_GAP + 1 + z * CLASS_SD, talent: r() < 0.13 ? level.off + lean.off - FRESHMAN_GAP + z * 4 + normal(r) * 6 : null, glove, names, nums: new Set() })
      : makePlayer(src, r, { country, pos, cls: 1, talent: level.off + lean.off - FRESHMAN_GAP + z * CLASS_SD, glove, names, nums: new Set() });
    p.home ||= usHome(r);
    p.pot = cl(overall(p) + clamp(6.8 + normal(r) * 3.4, 0, 17));
    // Scouts see most of it: what he is, some of what he'll be, and a miss now and then.
    p.scout = Math.round((overall(p) * 0.6 + p.pot * 0.4 + normal(r) * 2.4) * 100) / 100;
    out.push(p);
  }
  out.sort((a, b) => b.scout - a.scout || a.id.localeCompare(b.id));
  out.forEach((p, i) => { const q = i / out.length; p.stars = q < 0.03 ? 5 : q < 0.15 ? 4 : q < 0.5 ? 3 : 2; p.nat = i + 1; });
  if (!extra) scoutMisses(out, year);
  return out;
}
// The ones the scouts got badly wrong, picked once the class is ranked: about
// four hidden gems among the two- and three-stars, who end up far better than
// anyone thought, and as many busts near the top, whose promise never turns into anything. `gem` is 1 or -1,
// `pot` where he's really headed and `see` where the scouts think he is. Nothing
// on screen, and no coach, goes by `gem` or `pot`: they show and use `ceiling`.
const MISSES = 1 / 80;
export function scoutMisses(pool, year) {
  const r = rng(hashStr(`miss|${year}`)), n = Math.max(1, Math.round(pool.length * MISSES));
  const some = (list, set) => { const l = [...list]; for (let i = 0; i < n && l.length; i++) { const p = l.splice(Math.floor(r() * l.length), 1)[0]; p.see = p.pot; set(p); } };
  some(pool.filter(p => p.stars <= 3 && p.nat > pool.length * 0.2 && p.nat <= pool.length * 0.75 && p.pot <= 83 && overall(p) >= 58), p => { p.gem = 1; p.pot = cl(clamp(p.pot + 13 + r() * 7, 87, 97)); });
  some(pool.filter(p => p.stars >= 4 && overall(p) <= 82 && p.pot - overall(p) >= 4), p => { p.gem = -1; p.pot = cl(overall(p) - 3 + r() * 3); });
}
export const classCounts = holes => Object.fromEntries(Object.entries(holes).map(([k, n]) => [k, Math.ceil(n * 1.1) + 2]));

// ---------- redshirts ----------
// A young player who hardly got in all season can keep that year of
// eligibility: he comes back in the same class. The guardrails:
//   - only freshmen and sophomores, once in a career
//   - no more than REDSHIRT.team from one school a year
//   - he can't have played more than REDSHIRT's limits
//   - he develops at about half speed that year, toward the same potential
//   - he stays at his school that offseason instead of entering the portal
// The coach asks it of players with room to grow. The commissioner can choose
// for him, inside the same limits, or turn redshirts off in Settings.
export const REDSHIRT = { team: 2, classes: 2, games: 10, pa: 15, armGames: 5, bf: 25, room: 5, grow: 0.5, odds: 0.35 };
export function canRedshirt(p, st) {
  const b = st.bat[p.id], a = st.pit[p.id], arm = isPitcher(p);
  if (p.cls > REDSHIRT.classes || p.rs) return false;
  return Math.max(b?.g || 0, a?.g || 0) <= (arm ? REDSHIRT.armGames : REDSHIRT.games) && (b?.pa || 0) <= REDSHIRT.pa && (a?.bf || 0) <= REDSHIRT.bf;
}
// One school's redshirts: { pool: everyone who could, picked: those who do }.
function redshirts(players, st, year, calls) {
  const pool = players.filter(p => canRedshirt(p, st)), room = p => (p.see ?? potential(p)) - overall(p);
  const asked = pool.filter(p => calls[p.id] === true).slice(0, REDSHIRT.team);
  const more = pool.filter(p => calls[p.id] === undefined && room(p) >= REDSHIRT.room && rng(hashStr(`rs|${year}|${p.id}`))() < REDSHIRT.odds).sort((a, b) => potential(b) - potential(a) || (a.id < b.id ? -1 : 1));
  return { pool: pool.map(p => p.id), picked: [...asked, ...more].slice(0, REDSHIRT.team).map(p => p.id) };
}

// ---------- development ----------

// What a player should grow into by his senior year. Recruits have one;
// players from before that existed get one that fits their class.
const GROWTH_LEFT = [0, 6.8, 4, 1.8, 0];
export function potential(p) {
  if (p.pot != null) return p.pot;
  const r = rng(hashStr(`pot|${p.id}`));
  return cl(overall(p) + GROWTH_LEFT[p.cls] + normal(r) * 2.6);
}

// What anyone can tell about where he'll end up: a range, [low, high]. It's wide for
// a recruit or a freshman and closes in as he plays; a senior is what he is
// (null). What the scouts missed comes out over those years too.
const UNSURE = [0, 7, 5.5, 4], KNOWN = [0, 0, 0.45, 0.8], GROW = [0, 16, 9.5, 4.5];
export function ceiling(p) {
  if (!(p.cls >= 1 && p.cls < 4)) return null;
  // Nobody expects more than there's time for.
  const most = overall(p) + GROW[p.cls], real = Math.min(potential(p), most), seen = Math.min(p.see ?? potential(p), most), half = UNSURE[p.cls], off = (rng(hashStr(`see|${p.id}`))() * 2 - 1) * half * 0.7;
  const mid = seen + (real - seen) * KNOWN[p.cls] + off - 1, now = Math.round(overall(p));
  const hi = clamp(Math.max(Math.round(mid + half), now + 1), 31, 99), lo = clamp(Math.max(Math.round(mid - half), now), 30, hi - 1);
  return [lo, hi];
}
export const ceilingText = p => { const c = ceiling(p); return c ? `${c[0]}–${c[1]}` : '–'; };

// How a player hit or pitched against what his rating promised, from -1.5 to
// 1.5, for everyone who played enough last season.
export function overAchievers(season) {
  const st = seasonStats(season), out = {}, all = new Map();
  for (const [school, ros] of Object.entries(season.rosters || {})) for (const p of ros.players) all.set(p.id, current(p, ros, season.teams[school]));
  const fit = (list, x, y, sign) => {
    if (list.length < 20) return;
    const n = list.length, mx = list.reduce((a, b) => a + x(b), 0) / n, my = list.reduce((a, b) => a + y(b), 0) / n;
    const slope = list.reduce((a, b) => a + (x(b) - mx) * (y(b) - my), 0) / (list.reduce((a, b) => a + (x(b) - mx) ** 2, 0) || 1);
    const res = list.map(b => [b.id, y(b) - my - slope * (x(b) - mx)]), sd = Math.sqrt(res.reduce((a, [, v]) => a + v * v, 0) / n) || 1;
    for (const [id, v] of res) { const z = clamp((sign * v / sd) * 0.6, -1.5, 1.5); if (out[id] === undefined || Math.abs(z) > Math.abs(out[id])) out[id] = z; }
  };
  fit(Object.values(st.bat).filter(b => b.pa >= 60 && all.get(b.id)?.con !== undefined), b => batOvr(all.get(b.id)), b => b.ops, 1);
  fit(Object.values(st.pit).filter(p => p.outs >= 75 && all.get(p.id)?.stf !== undefined), p => armOvr(all.get(p.id)), p => Math.min(p.era, 9), -1);
  return out;
}

// How much of the rating a team won or lost during the season its players keep.
export const CARRY = 0.96;
const NOISE = { small: 0.6, normal: 1, big: 1.6 };
// One offseason for one player. He heads toward his potential; his coach, how
// his season went and plain luck push him past it or short of it. Most change
// a few points. About one in twelve takes a real jump or a real step back.
export function developPlayer(p0, { year, form, coach = 0, perf = 0, size = 'normal', redshirt = false }) {
  const p = { ...p0, alt: [...(p0.alt || [])] }, r = rng(hashStr(`dev|${year}|${p.id}`)), L = NOISE[size] ?? 1;
  delete p.from;
  // What the team gained or lost through its results stays with its players.
  for (const k of BAT_KEYS) if (p[k] !== undefined) p[k] += form.off * CARRY;
  for (const k of ARM_KEYS) if (p[k] !== undefined) p[k] += form.pit * CARRY;
  p.fld += form.def * CARRY;
  // Half of it moves his potential too, so a rough season isn't simply made up later,
  // and playing for a team that did better than expected helps a little.
  const was = overall(p), pot = potential(p0) + (was - overall(p0)) * 0.5, left = 4 - p0.cls;
  const mine = isPitcher(p) ? form.pit : form.off * 0.75 + form.def * 0.25, results = clamp(mine * 0.38, -2.4, 2.4);
  const plan = clamp(((pot - was) / left) * (p0.cls === 1 ? 1.15 : 1), -1, p0.gem === 1 ? 8 : 5) * (redshirt ? REDSHIRT.grow : 1);
  const x = r(), jump = x < 0.045 ? 2.5 + r() * 4 : x > 0.96 ? -(2 + r() * 3.5) : 0;
  let d = plan + coach + perf + results + (normal(r) * 2 + jump) * L * (redshirt ? 0.7 : 1);
  d = clamp(d, -7, p0.gem === 1 ? 11 : 9);
  if (was + d > 88) d -= (was + d - 88) * 0.4; // it's hard to improve near the top
  const main = isPitcher(p) ? ARM_KEYS : BAT_KEYS;
  for (const k of main) p[k] = cl(p[k] + d + normal(r) * 1.6);
  if (isPitcher(p) && p.con !== undefined) for (const k of BAT_KEYS) p[k] = cl(p[k] + d * 0.6 + normal(r) * 2);
  p.fld = cl(p.fld + d * 0.45 + normal(r) * 1.2);
  if (p.spd !== undefined) p.spd = cl(p.spd + normal(r) * 0.9);
  if (p.sta !== undefined) p.sta = cl(p.sta + 1 + normal(r) * 1.5);
  if (redshirt) p.rs = year - 1; else p.cls = p0.cls + 1;
  p.pot = cl(pot + (d - plan - results) * 0.45);
  return p;
}

// What a coach is worth to each of his players in an offseason, in rating
// points. A new hire's first year can go better or worse (`fit`, 1 = as expected).
export function coachDevelopment(prestige, fit = null) {
  if (prestige == null) return -0.7; // nobody running the offseason
  return Math.round((clamp((prestige - 50) / 25, -1.2, 1.7) + (fit == null ? 0 : (fit - 1) * 0.9)) * 10) / 10;
}

// ---------- the whole offseason ----------

const OVR = lv => 0.4 * lv.off + 0.4 * lv.pit + 0.2 * lv.def;
const posCount = list => { const n = {}; for (const p of list) n[p.pos] = (n[p.pos] || 0) + 1; return n; };
const hittersOf = list => list.filter(p => !isPitcher(p)), armsOf = list => list.filter(isPitcher);
// Positions a roster still has to fill, the emptiest first.
export function openSpots(list) {
  const have = posCount(list), need = [], seen = {};
  for (const pos of HIT_NEEDS) { seen[pos] = (seen[pos] || 0) + 1; if (seen[pos] > (have[pos] || 0)) need.push([pos, seen[pos]]); }
  const room = Math.max(0, HITTERS - hittersOf(list).length);
  const spots = need.sort((a, b) => a[1] - b[1]).slice(0, room).map(([pos]) => pos);
  for (let i = armsOf(list).length; i < PITCHERS; i++) spots.push('P');
  return spots;
}
// The man to beat for playing time: the best at a position, or a second starter.
export function incumbent(list, pos) {
  const l = list.filter(p => p.pos === pos).map(overall).sort((a, b) => b - a);
  return (pos === 'P' ? l[1] ?? (l[0] ?? 50) - 6 : l[0]) ?? 45;
}

// ---------- playing time ----------
// How a player compares with the man whose job he'd take on this roster, in rating
// points. Checked against five real seasons: at 0 he's a regular a bit more than half
// the time, at +4 nearly always, at -4 one time in ten. A hitter needs a spot in
// the lineup he can play, a pitcher one of the top two arms.
export function jobEdge(p, list, usual = null) {
  if (isPitcher(p)) { const a = list.filter(q => q !== p && isPitcher(q)).map(armOvr).sort((x, y) => y - x); return a.length < 2 ? 12 : armOvr(p) - a[1]; }
  const lu = usual || usualNine(list.filter(q => q !== p));
  let best = -99;
  for (const { p: q, pos } of lu) best = Math.max(best, pos === 'DP' ? batOvr(p) - batOvr(q) : canPlay(p, pos) ? fitAt(p, pos) - fitAt(q, pos) : -99);
  return lu.length < 9 ? Math.max(best, 6) : best;
}
const usualNine = list => { const by = new Map(list.map(q => [q.id, q])); return pickLineup({ players: list }).map(x => ({ p: by.get(x.id), pos: x.pos })); };
// What he can expect at his school once everyone is in place.
export const roleText = m => (m >= 2 ? 'Should play' : m >= -3 ? 'Fights for a job' : 'Backup');

// ---------- a new school's first players ----------
// The owner's rule: the players a new school starts with signed while it was
// being built. They sat out that year, so it's their redshirt and they have a year of
// eligibility more than they would. In their second year of college they're
// redshirt freshmen, and so on. About a third of the oldest group (two at least) are in
// their fifth year, so they play this one season and the school has spots to recruit for.
// The extra year isn't extra growth: they head for the same potential.
// `fifth`: all of the oldest are (the race for their spots has begun).
export function signedEarly(players, year, { fifth = false } = {}) {
  const group = players.filter(p => p.cls >= 2 && !p.rs), oldest = group.filter(p => p.cls === 4).sort((a, b) => hashStr(`fifth|${a.id}`) - hashStr(`fifth|${b.id}`));
  const last = new Set(fifth ? oldest : oldest.slice(0, Math.max(2, Math.round(oldest.length / 3))));
  for (const p of group) { p.pot ??= potential(p); p.rs = year - 1; p.early = true; if (!last.has(p)) p.cls--; }
  return players;
}

// The roster a school new to the dynasty starts with: players built for the
// ratings it was given, minus this year's freshmen. It signs those like
// everybody else.
export function newSchoolRoster(year, t, names) {
  const g = t.dev ? t.dev.prev : t.given || t;
  return buildRoster({ year, nextPid: 1, tag: `${yy(year)}n${hashStr(t.school).toString(36)}-` }, { school: t.school, city: t.city, off: g.off, pit: g.pit, def: g.def }, names).players.filter(p => p.cls > 1);
}

// ctx: { year, last, teams, prestige {school}, coachP {coachId}, size,
//        frozen (ratings stay the same between seasons), pool, names,
//        redshirts (false = off),
//        overrides: { portal: {playerId: school|''}, sign: {recruitId: school}, redshirt: {playerId: true|false} } }
export function planOffseason(ctx) {
  const { year, last, teams, prestige = {}, coachP = {}, size = 'normal', pool = [], overrides = {} } = ctx;
  // A call that sends someone to a school that has since left no longer counts.
  const forceP = Object.fromEntries(Object.entries(overrides.portal || {}).filter(([, to]) => to === '' || teams[to]));
  const names = new Set(ctx.names || []), forceR = overrides.sign || {};
  const schools = Object.keys(teams).sort(), recs = records(last), ach = ctx.achievers || overAchievers(last);
  const st = ctx.stats || seasonStats(last);
  const R = {}, note = {}, entries = [], changes = {};
  const appeal = Object.fromEntries(schools.map(s => [s, ((prestige[s] ?? 50) - 50) / 17]));
  const zCoach = Object.fromEntries(schools.map(s => [s, ((teams[s].coachId ? coachP[teams[s].coachId] ?? 45 : 32) - 50) / 17]));
  const spot = Object.fromEntries(schools.map(s => [s, cityPoint(teams[s].city)]));
  const far = (home, s) => { const h = cityPoint(home) || canadaPoint(home); return h && spot[s] ? miles(h, spot[s]) : 800; };
  const wpOf = s => { const x = recs[s]; return x && x.w + x.l ? x.w / (x.w + x.l) : 0.5; };

  // 1. Graduation and development.
  const homeless = [], rs = {};
  for (const [school, ros] of Object.entries(last.rosters || {})) {
    const lt = last.teams[school], t = teams[school];
    if (!lt) continue;
    const base = lt.base || lt, form = Object.fromEntries(RATING_KEYS.map(k => [k, lt[k] - ros.base[k]]));
    const grads = ros.players.filter(p => p.cls >= 4), coach = t?.dev?.coach ?? 0;
    const sit = new Set();
    if (t?.dev && ctx.redshirts !== false) { rs[school] = redshirts(ros.players, st, year, overrides.redshirt || {}); rs[school].picked.forEach(id => sit.add(id)); }
    const back = ros.players.filter(p => p.cls < 4).map(p => {
      const old = overall(current(p, ros, lt)), q = developPlayer(p, { year, form, coach, perf: ach[p.id] || 0, size, redshirt: sit.has(p.id) });
      changes[p.id] = { from: old, to: overall(q) };
      return q;
    });
    if (!t || !t.dev) { homeless.push(...back.map(p => [p, school])); continue; }
    R[school] = back;
    note[school] = { last: { off: lt.off, pit: lt.pit, def: lt.def }, base, grads: grads.map(p => p.id), start: rosterLevels({ players: ros.players.map(p => current(p, ros, lt)) }), stay: rosterLevels({ players: ros.players.filter(p => p.cls < 4).map(p => current(p, ros, lt)) }), dev: rosterLevels({ players: back }) };
  }
  for (const s of schools) if (!R[s]) {
    R[s] = newSchoolRoster(year, teams[s], names);
    const g = teams[s].dev ? teams[s].dev.prev : teams[s].given || teams[s];
    note[s] = { isNew: true, cap: { pit: g.pit + 3, off: g.off + 3 }, own: new Set(R[s].map(p => p.id)), dev: rosterLevels({ players: R[s] }) };
  }

  // Nobody much better than a brand-new school picks it in its first year.
  const wary = (p, s) => note[s].isNew && overall(p) > note[s].cap[isPitcher(p) ? 'pit' : 'off'];

  // 2. Signing Day: recruits sign, the best first, at schools with a spot at
  // their position.
  const race = ctx.race || null, signees = {}, byId = new Map(pool.map(p => [p.id, p])), signed = new Set();
  const sign = (p, s, more = {}) => { const q = { ...p, alt: [...(p.alt || [])] }; delete q.scout; delete q.sure; R[s].push(q); signed.add(p.id); (signees[s] ||= []).push({ id: p.id, p: q, ...more }); };
  for (const [id, s] of Object.entries(forceR)) if (byId.has(id) && R[s]) sign(byId.get(id), s, { forced: true });
  // Commitments made during the season (js/recruiting.js) sign first. Some waver
  // when the coach they picked is gone, and pick again with everybody else.
  const flips = {};
  if (race) {
    const spots = Object.fromEntries(schools.map(s => [s, openSpots(R[s])]));
    for (const p of pool) {
      const c = race.commits[p.id]; if (!c || signed.has(p.id)) continue;
      const t = teams[c.school], i = spots[c.school]?.indexOf(p.pos) ?? -1;
      if (!t || i < 0 || race.wavers(p.id, !!t.dev && (t.coachId || null) !== (t.dev.coach0 ?? null))) { flips[p.id] = c.school; continue; }
      spots[c.school].splice(i, 1); sign(p, c.school, { since: c.w });
    }
  }
  const recruit = late => {
    const spots = Object.fromEntries(schools.map(s => [s, openSpots(R[s])]));
    for (const p of pool) {
      if (signed.has(p.id)) continue;
      const r = rng(hashStr(`sign|${p.id}`)), ovr = overall(p);
      let best = null, bv = -Infinity;
      for (const s of schools) {
        const taste = race ? 0 : normal(r);
        if (!spots[s].includes(p.pos) || wary(p, s)) continue;
        const v = race ? race.value(p, s, { appeal: appeal[s], coach: zCoach[s], edge: ovr - incumbent(R[s], p.pos), far: far(p.home, s) }) : appeal[s] * 1.5 + zCoach[s] * 0.45 + clamp((ovr - incumbent(R[s], p.pos)) / 8, -1.2, 1) * 0.6 - (p.country && p.country !== 'CAN' ? 0.7 : far(p.home, s) / 850) + taste * 1.15;
        if (v > bv) { bv = v; best = s; }
      }
      if (!best) continue;
      spots[best].splice(spots[best].indexOf(p.pos), 1); sign(p, best, { ...(late ? { late: true } : {}), ...(flips[p.id] && flips[p.id] !== best ? { flip: flips[p.id] } : {}) });
    }
    return spots;
  };
  recruit(false);
  // Some recruits always make a team (`sure`, see js/guests.js). One nobody had
  // room for takes the place of a made-up recruit near the back of a class.
  for (const p of pool) {
    if (!p.sure || signed.has(p.id)) continue;
    let best = null, bv = -Infinity;
    for (const s of schools) for (const x of signees[s] || []) {
      const q = byId.get(x.id); if (x.forced || q.sure || q.pos !== p.pos) continue;
      const v = (race ? race.value(p, s, { appeal: appeal[s], coach: zCoach[s], edge: overall(p) - incumbent(R[s], p.pos), far: far(p.home, s) }) : 0) - Math.max(0, overall(q) - 45) / 3 - (x.since !== undefined ? 4 : 0);
      if (v > bv) { bv = v; best = [s, x]; }
    }
    if (!best) continue;
    const [s, x] = best;
    R[s] = R[s].filter(q => q.id !== x.id); signees[s] = signees[s].filter(y => y !== x); signed.delete(x.id);
    sign(p, s);
  }
  for (const s of schools) note[s].signed = rosterLevels({ players: R[s] });
  const classes = rankClasses(signees, schools);

  // 3. Who enters the portal. This year's recruits don't.
  for (const s of schools) {
    if (note[s].isNew) continue;
    const t = teams[s], lost = [], lv = OVR(note[s].dev), T = st.teams[s];
    const changed = (t.coachId || null) !== (t.dev.coach0 ?? null);
    for (const p of R[s]) {
      if (signed.has(p.id)) continue;
      const forced = forceP[p.id];
      if (p.rs === year - 1 && forced === undefined) continue; // he redshirted to stay
      const u = rng(hashStr(`portal|${year}|${p.id}`))(), b = st.bat[p.id], a = st.pit[p.id], ovr = overall(p);
      const plays = !T || (isPitcher(p) ? (a?.outs || 0) > T.pit.outs * 0.17 : (b?.gs || 0) > T.g * 0.45);
      const why = [[0.03, 'fresh start']];
      if (!plays && p.cls >= 3) why.push([ovr > lv - 16 ? 0.2 : 0.11, 'more playing time']); else if (!plays) why.push([0.085, 'more playing time']);
      if (changed) why.push([0.09, t.coachId ? 'coaching change' : 'no head coach']); else if (!t.coachId) why.push([0.1, 'no head coach']);
      if (wpOf(s) < 0.42) why.push([0.04, 'losing season']);
      if (plays && ovr > lv + 7 && appeal[s] < 0.4) why.push([0.15, 'moving up']);
      const chance = why.reduce((n, [w]) => n + w, 0);
      if (forced === undefined && u >= chance) continue;
      lost.push({ id: p.id, p, from: s, edge0: jobEdge(p, R[s]), plays, reason: forced !== undefined && u >= chance ? 'commissioner' : why.sort((x, y) => y[0] - x[0])[0][1], u: forced !== undefined ? -1 : u });
    }
    // Never more than five from one school unless its commissioner says so.
    lost.sort((x, y) => x.u - y.u); entries.push(...lost.filter((e, i) => i < 5 || e.u < 0));
  }
  for (const [p, from] of homeless) entries.push({ id: p.id, p, from, edge0: 0, plays: false, reason: 'program left', u: 0 });

  // Where they go. The best players choose first: a program's standing, a
  // chance to play, the coach and the trip home, with plenty of personal taste.
  entries.sort((a, b) => overall(b.p) - overall(a.p) || a.id.localeCompare(b.id));
  for (const e of entries) if (R[e.from]) R[e.from] = R[e.from].filter(p => p.id !== e.id);
  const took = {};
  const stay = e => { e.to = null; if (R[e.from]) R[e.from].push(e.p); };
  const join = (e, s) => { e.to = s; R[s].push({ ...e.p, from: e.from }); took[s] = (took[s] || 0) + 1; };
  for (const e of entries) if (forceP[e.id] !== undefined) { e.override = true; if (forceP[e.id] && R[forceP[e.id]]) join(e, forceP[e.id]); else stay(e); }
  // The usual lineup of a roster as it stands.
  const nines = {}, nine = s => { const c = nines[s]; return c && c.list === R[s] && c.n === R[s].length ? c.lu : (nines[s] = { list: R[s], n: R[s].length, lu: usualNine(R[s]) }).lu; };
  // Players still looking hold no roster spot until they choose.
  const undecided = {};
  for (const e of entries) if (!e.override) undecided[e.from] = (undecided[e.from] || 0) + 1;
  for (const e of entries) {
    if (e.override) continue;
    undecided[e.from]--;
    const r = rng(hashStr(`dest|${year}|${e.id}`)), ovr = overall(e.p), wantUp = e.reason === 'moving up';
    // Nobody changes schools to sit (the owner: that should be the exception). A player who
    // has a job wants one at the next school, and one who hasn't wants a better chance than
    // he has now. He can misjudge it by a point or two, and about one regular in six (one
    // in twenty of the rest) would rather be part of a big program, whatever his role.
    const x = rng(hashStr(`role|${year}|${e.id}`)), dream = x() < (e.plays ? 0.16 : 0.05), off = normal(x) * 1.3;
    const least = dream ? -Infinity : e.plays ? Math.min(1, e.edge0) : e.reason === 'program left' ? -6 : Math.max(0, Math.min(1.5, e.edge0 + 2));
    let best = null, bv = -Infinity;
    for (const s of schools) {
      const taste = normal(r); // drawn for every school, so one change doesn't reshuffle the rest
      if (s === e.from || (took[s] || 0) >= 3 || wary(e.p, s)) continue;
      // Signing Day filled the rosters, so a team can run two over, counting its
      // own players in the portal who may still come back and the positions it
      // will have to fill if they don't.
      const list = R[s], n = posCount(list)[e.p.pos] || 0;
      if (list.length + 1 + Math.max(undecided[s] || 0, openSpots([...list, e.p]).length) > HITTERS + PITCHERS + 2) continue;
      if (isPitcher(e.p) ? n > PITCHERS : n >= 3 || hittersOf(list).length > HITTERS) continue;
      const edge = ovr - incumbent(list, e.p.pos);
      if (edge < -17) continue; // they aren't interested in him
      const job = jobEdge(e.p, list, nine(s)) + off;
      if (job < least) continue;
      const v = appeal[s] * (wantUp ? 1.7 : 1) + clamp(job / 4, -1.6, 1.2) * (dream ? 0.3 : e.reason === 'more playing time' ? 1.5 : 1) + zCoach[s] * 0.35 - far(teams[e.from]?.city || '', s) / 1500 - (took[s] || 0) * 0.5 + taste * 1.05;
      if (v > bv) { bv = v; best = s; }
    }
    if (best && bv > -1.3) join(e, best); else if (R[e.from]) { stay(e); e.withdrew = true; } else e.to = null;
  }
  for (const s of schools) note[s].portal = rosterLevels({ players: R[s] });

  // 4. Recruits still looking take the spots the portal opened up.
  const spots = recruit(true);
  // Walk-ons for any holes left.
  for (const s of schools) if (spots[s].length) {
    const r = rng(hashStr(`walkon|${year}|${s}`)), src = { year, nextPid: 1, tag: `${yy(year)}w${hashStr(s).toString(36)}-` }, lv = note[s].dev;
    for (const pos of spots[s]) {
      const p = makePlayer(src, r, { pos, cls: 1, talent: pos === 'P' ? null : lv.off - 14 + normal(r) * 4, arm: lv.pit - 14 + normal(r) * 4, glove: lv.def - 8, names, nums: new Set() });
      p.home = teams[s].city || usHome(r); p.stars = 1; p.pot = cl(overall(p) + 5 + normal(r) * 3);
      sign(p, s, { late: true });
    }
  }

  // A new school should be as good as it was said to be, whoever it signed, so
  // the players it came with (nobody has seen them yet) are fitted to that.
  for (const s of schools) if (note[s].isNew) {
    const t = teams[s], want = t.dev ? t.dev.prev : t.given || t, own = R[s].filter(p => note[s].own.has(p.id)), moved = { off: 0, pit: 0, def: 0 };
    for (let i = 0; i < 8; i++) {
      const lv = rosterLevels({ players: R[s] });
      for (const [k, keys] of [['off', BAT_KEYS], ['pit', ARM_KEYS], ['def', ['fld']]]) {
        const d = clamp(Math.round((want[k] - lv[k]) * 1.3), -10 - moved[k], 10 - moved[k]); moved[k] += d;
        if (d) for (const p of own) for (const x of keys) if (p[x] !== undefined) p[x] = cl(p[x] + d);
      }
    }
    if (!t.dev && ctx.redshirts !== false) signedEarly(own, year);
    delete note[s].own;
  }
  for (const e of entries) { const s = e.to || e.from, p = R[s]?.find(q => q.id === e.id); if (p) e.role = jobEdge(p, R[s]); }

  // 5. Uniform numbers, and each team's ratings from its players.
  const rosters = {}, levels = {};
  for (const s of schools) {
    const nums = new Set();
    for (const p of R[s]) { let n = p.num; while (nums.has(n)) n = (n + 7) % 100; p.num = n; nums.add(n); }
    const lv = rosterLevels({ players: R[s] });
    levels[s] = Object.fromEntries(RATING_KEYS.map(k => [k, clamp(Math.round(lv[k]), 40, 99)]));
    rosters[s] = { base: { ...levels[s] }, players: R[s] };
    // "Ratings stay the same between seasons": same players, held to last year's ratings.
    if (ctx.frozen && teams[s].dev) { rosters[s].base = { ...teams[s].dev.prev }; fitRoster(rosters[s]); levels[s] = { ...rosters[s].base }; }
    const n = note[s];
    if (!n.isNew) n.parts = { seniors: OVR(n.stay) - OVR(n.start), development: OVR(n.dev) - OVR(n.stay), freshmen: OVR(n.signed) - OVR(n.dev) + OVR(lv) - OVR(n.portal), portal: OVR(n.portal) - OVR(n.signed) };
  }
  return { rosters, levels, redshirts: rs, entries, signees, classes, changes, note, unsigned: pool.filter(p => !signed.has(p.id)).length, late: Object.values(signees).flat().filter(x => x.late && x.p.stars > 1).length };
}

// Class rankings, as of Signing Day: the sum of what each signee is worth, so a star counts far
// more than an extra body.
export const recruitValue = p => Math.exp((overall(p) * 0.55 + (p.see ?? p.pot ?? overall(p)) * 0.45 - 60) / 9) * 3;
function rankClasses(signees, schools) {
  const val = s => (signees[s] || []).reduce((n, x) => n + recruitValue(x.p), 0);
  const order = schools.map(s => [s, val(s)]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return Object.fromEntries(order.map(([s, v], i) => {
    const q = (i + 1) / order.length, list = signees[s] || [];
    return [s, { rank: i + 1, value: Math.round(v * 10) / 10, stars: q <= 0.08 ? 5 : q <= 0.3 ? 4 : q <= 0.7 ? 3 : 2, size: list.length, top: list.filter(x => x.p.stars >= 4).length }];
  }));
}

