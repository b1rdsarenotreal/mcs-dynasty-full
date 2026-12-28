// First pitch times and calendar dates. Nothing is saved: a game's time is worked out from
// where it's played and what else is on that field that day, so every season has them, and it's
// the same every visit. `g.start` (minutes after midnight at the ballpark) is a time the
// commissioner set. Times are local to the ballpark and shown in the device's own time zone.
import { cityPoint, stateOf } from './geo.js?v=20261228103436';
import { DAY_ORDER } from './schedule.js?v=20261228103436';
import { allEvents, gameVenue } from './postseason.js?v=20261228103436';
import { hashStr } from './util.js?v=20261228103436';

const DAY = 86400000, MIN = 60000, GAP = 150; // minutes from one first pitch to the next on a field
// Hours from UTC. The season runs May to September, so it's daylight time everywhere that has it.
const OFFSET = { ET: -4, CT: -5, MT: -6, PT: -7, AK: -8, HI: -10 };
const ZONES = { CT: 'AL AR IL IA KS LA MN MS MO NE ND OK SD TX WI', MT: 'CO ID MT NM UT WY', PT: 'AZ CA NV OR WA', AK: 'AK', HI: 'HI' }; // Arizona has no daylight time, so in summer it's with California
const ZONE = Object.fromEntries(Object.entries(ZONES).flatMap(([z, l]) => l.split(' ').map(s => [s, z])));
// The time zone of a city. States with two zones are split by where the city is.
export function zoneOf(city) {
  const st = stateOf(city), p = cityPoint(city);
  if (!st || !p) return 'CT';
  const [lat, lng] = p;
  if (st === 'FL') return lng < -85.2 ? 'CT' : 'ET';
  if (st === 'TN') return lng < -85.4 ? 'CT' : 'ET';
  if (st === 'KY') return lng < -86 ? 'CT' : 'ET';
  if (st === 'IN') return (lat < 38.3 && lng < -87) || (lat > 41 && lng < -86.9) ? 'CT' : 'ET';
  if (st === 'TX') return lng < -105 ? 'MT' : 'CT';
  if (st === 'SD') return lng < -101 ? 'MT' : 'CT';
  if (st === 'ID') return lat > 45.5 ? 'PT' : 'MT';
  return ZONE[st] || 'ET';
}

// The calendar day of a game, as midnight UTC: week 1 is the week of May's first Thursday, when
// the early tournaments start, and each week after is seven days later. NCAA games played Monday
// to Wednesday after a weekend belong to the following days.
export function gameDay(season, g) {
  const may1 = new Date(Date.UTC(season.year, 4, 1)), thu = 1 + ((4 - may1.getUTCDay() + 7) % 7);
  let d = (g.week - 1) * 7 + (DAY_ORDER[g.day] ?? 0);
  if (['regional', 'super', 'mcws'].includes(g.type) && ['Mon', 'Tue', 'Wed'].includes(g.day)) d += 7;
  return Date.UTC(season.year, 4, thu - 3) + d * DAY;
}

const roll = k => (hashStr(k) >>> 0) / 4294967296;
const pick = (list, x) => { let t = x * list.reduce((n, o) => n + o[1], 0); for (const [v, w] of list) if ((t -= w) < 0) return v; return list[list.length - 1][0]; };
const h = (hr, m = 0) => hr * 60 + m;
// First pitch at the ballpark, with how often: a day's only game, and the first of a doubleheader.
const EVENING = [[h(18), 38], [h(17), 18], [h(19), 14], [h(18, 30), 10], [h(16), 12], [h(15), 8]];
const ONE = { Fri: [[h(18), 36], [h(17), 14], [h(19), 14], [h(18, 30), 12], [h(16), 10], [h(15), 6], [h(13), 4], [h(12), 4]], Sat: [[h(13), 22], [h(14), 20], [h(12), 16], [h(15), 12], [h(16), 10], [h(18), 12], [h(11), 6], [h(19), 2]], Sun: [[h(12), 30], [h(13), 30], [h(11), 18], [h(14), 12], [h(10), 5], [h(16), 5]] };
const TWO = { Sat: [[h(12), 30], [h(13), 25], [h(11), 15], [h(14), 15], [h(16), 10], [h(17), 5]], Sun: [[h(11), 40], [h(12), 40], [h(10), 20]] };
const TWO_WEEKDAY = [[h(16), 30], [h(15), 30], [h(14), 15], [h(17), 15], [h(13), 10]];
// Summer afternoons in the South and the desert: from June a good share of Saturdays wait for the evening.
function heat(season, g, city, min, key) {
  const p = cityPoint(city);
  return g.day === 'Sat' && p && p[0] < 36.5 && new Date(gameDay(season, g)).getUTCMonth() >= 5 && min >= h(12) && min <= h(15) && roll(`heat|${key}`) < 0.4 ? min + (min <= h(13) ? h(5) : h(4)) : min;
}
// `n` games in a row on one field.
function fieldDay(n, day, key) {
  const x = roll(`field|${key}`), sun = day === 'Sun', weekday = !sun && day !== 'Sat';
  if (n === 1) return [pick(ONE[day] || EVENING, x)];
  const gap = n <= 5 ? GAP : n === 6 ? 135 : 120;
  const from = n === 2 ? pick(sun ? TWO.Sun : weekday ? [[h(16, 30), 40], [h(16), 30], [h(17), 20], [h(14), 10]] : [[h(12), 30], [h(13), 30], [h(16), 25], [h(17), 15]], x)
    : n === 3 ? pick(sun ? [[h(10), 50], [h(11), 50]] : weekday ? [[h(13), 40], [h(14), 40], [h(12), 20]] : [[h(12), 45], [h(13), 35], [h(11), 20]], x)
      : n === 4 ? pick(sun ? [[h(9), 40], [h(10), 60]] : [[h(10), 45], [h(11), 40], [h(12), 15]], x) : n <= 6 ? h(9) : h(8, 30);
  return Array.from({ length: n }, (_, i) => from + i * gap);
}
// The World Series is on television, so its times are Eastern wherever it's played.
const SERIES_TV = { 1: [h(19)], 2: [h(16), h(19)], 3: [h(13), h(16), h(19)], 4: [h(12), h(14, 30), h(19), h(21, 30)] };

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id - b.id;
const nodeOrder = (n, type) => n.t ?? DAY_ORDER[n.day] + (type !== 'conf' && ['Mon', 'Tue', 'Wed'].includes(n.day) ? 7 : 0) + (n.key === 'G6' ? 0.5 : 0) + (n.depth || 0) * 0.01;

// Minutes after midnight at the ballpark.
function minutes(season, g, city) {
  const id = `${season.year}|${g.week}|${g.day}`;
  if (g.type !== 'regular' && g.event) {
    const evs = allEvents(season), ev = evs.find(e => e.id === g.event), mine = ev?.nodes.find(n => n.key === g.node);
    if (mine && !(ev.kind === 'custom' && mine.homeField)) {
      // Every game of the day at that field, its if-necessary games too, so a time doesn't move
      // when the next matchup is set.
      const P = season.post || {}, weekOf = e => season.games.find(x => x.event === e.id)?.week;
      const all = (g.type === 'mcws' ? [P.mcws, ...(P.mcwsBrackets || []), P.mcwsFinals].filter(e => e && (e === ev || weekOf(e) === g.week)) : [ev])
        .flatMap(e => e.nodes.map((n, i) => ({ n, i })).filter(({ n }) => n.day === g.day && !(n.winner && !n.gameId) && !(e.kind === 'custom' && n.homeField)));
      all.sort((a, b) => nodeOrder(a.n, g.type) - nodeOrder(b.n, g.type) || a.i - b.i);
      const at = all.findIndex(x => x.n === mine), n = all.length;
      if (at >= 0) {
        if (g.type === 'mcws') return (SERIES_TV[Math.min(4, n)][at] ?? h(21, 30)) + (OFFSET[zoneOf(city)] - OFFSET.ET) * 60;
        if (n <= 7) return fieldDay(n, g.day, `${id}|${g.event}`)[at];
        // More than one field can hold: two fields, and a game never starts with one it waits for.
        let slot = 0, on = [];
        for (const { n: x } of all) { const waits = [x.a, x.b].some(r => r && on.some(y => y.key === (r.w || r.l))); if (on.length === 2 || waits) { slot++; on = []; } on.push(x); if (x === mine) break; }
        return h(9) + Math.min(slot, 6) * (n > 10 ? 120 : 135);
      }
    }
  }
  if (g.tourney) {
    const l = season.games.filter(x => x.tourney === g.tourney && x.day === g.day && x.week === g.week).sort(byOrder);
    if (!g.showcase) return fieldDay(Math.max(1, l.length), g.day, `${id}|${g.tourney}`)[Math.max(0, l.indexOf(g))];
    // A complex with several fields: the first games of the day, then the teams' second ones.
    const half = x => (x.order % 1 >= 0.5 ? 1 : 0), a = l.filter(x => !half(x)), b = l.filter(half);
    const fields = Math.max(3, Math.ceil(Math.max(a.length, b.length) / (b.length ? 2 : 3))), first = Math.ceil(a.length / fields), n = first + Math.ceil(b.length / fields);
    return fieldDay(n, g.day, `${id}|${g.tourney}`)[half(g) ? first + Math.floor(b.indexOf(g) / fields) : Math.floor(a.indexOf(g) / fields)];
  }
  const l = season.games.filter(x => x.week === g.week && x.day === g.day && x.home === g.home && !x.tourney && x.type === g.type).sort(byOrder), key = `${id}|${l[0]?.series || g.home}`;
  const base = l.length > 1 ? pick(TWO[g.day] || TWO_WEEKDAY, roll(`dh|${key}`)) : pick(ONE[g.day] || EVENING, roll(`one|${key}`));
  return heat(season, g, city, base, key) + Math.max(0, l.indexOf(g)) * GAP;
}

// First pitch, in milliseconds like Date.now(). null for a game without teams.
const cityOf = (season, g) => gameVenue(season, g).city || season.teams[g.home]?.city || '';
export function firstPitch(season, g) {
  if (!g.home || !g.day) return null;
  const city = cityOf(season, g);
  return gameDay(season, g) + (g.start ?? minutes(season, g, city)) * MIN - OFFSET[zoneOf(city)] * 60 * MIN;
}
// A new time from the score entry, "HH:MM" in the device's time zone, kept as minutes at the ballpark.
export function setFirstPitch(season, g, hhmm) {
  const [hr, mi] = String(hhmm).split(':').map(Number), now = firstPitch(season, g);
  if (!Number.isFinite(hr) || !Number.isFinite(mi) || now === null) return;
  const d = new Date(now); d.setHours(hr, mi, 0, 0);
  const m = Math.round((d.getTime() + OFFSET[zoneOf(cityOf(season, g))] * 60 * MIN - gameDay(season, g)) / MIN);
  g.start = ((((m - 300) % 1440) + 1440) % 1440) + 300; // a game day is 5 AM to 5 AM, so a late start stays on its day
}
// Sorts games by first pitch.
export const byFirstPitch = season => { const at = new Map(), t = g => { if (!at.has(g)) at.set(g, firstPitch(season, g) ?? Infinity); return at.get(g); }; return (a, b) => { const x = t(a), y = t(b); return x === y ? 0 : x - y; }; };

// ---------- on the page ----------
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// "10:00 AM" on this device; with the day too when it's a different one here than at the ballpark.
export function timeText(season, g) {
  const t = firstPitch(season, g); if (t === null) return '';
  const here = WD[new Date(t).getDay()], there = WD[new Date(gameDay(season, g)).getUTCDay()];
  return `${new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${here === there ? '' : ` ${here}`}`;
}
export const inputTime = (season, g) => { const t = firstPitch(season, g); if (t === null) return ''; const d = new Date(t), p = x => String(x).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}`; };
// "PDT", as it is on the game's own date.
export const zoneText = (season, g) => new Date(firstPitch(season, g) ?? gameDay(season, g)).toLocaleTimeString('en-US', { timeZoneName: 'short' }).split(' ').pop();
export const gameDate = (season, g) => new Date(gameDay(season, g)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
