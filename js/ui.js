// Shared UI state and pieces used by every page: the league, saving,
// team labels and logos, game cards, and the game editor.

import { saveLeague } from './store.js?v=20261228135908';
import { logoFor, confLogoFor, ncaaLogoFor } from './logos.js?v=20261228135908';
import { LOGO_ALIASES } from './data.js?v=20261228135908';
import { ovr, winProbability } from './sim.js?v=20261228135908';
import { records, isFinal, winnerOf, sameConf } from './standings.js?v=20261228135908';
import { latestPoll, pollRankMap } from './polls.js?v=20261228135908';
import { afterChange, syncRecruits, applyResult, clearResult, simResult, deleteGame, weekName, lineResult } from './league.js?v=20261228135908';
import { wsLogo, hasWsLogo } from './ws-logo.js?v=20261228135908';
import { regWeeksOf, shownSeed, mcwsVenue, gameVenue } from './postseason.js?v=20261228135908';
import { isPitcher, isTwoWay, sideRatings, overall, batOvr } from './roster.js?v=20261228135908';
import { MAX_PER_DAY, DAY_ORDER } from './schedule.js?v=20261228135908';
import { timeText, inputTime, setFirstPitch, gameDate } from './times.js?v=20261228135908';
import { playerBox, boxOverview, decisionLine, baseMark } from './boxscore.js?v=20261228135908';
import { esc, hexCode } from './util.js?v=20261228135908';

export { esc };
export const ctx = { league: null, render: () => {} };
export const app = document.getElementById('app');
export const modal = document.getElementById('modal');
export const S = () => ctx.league.seasons[ctx.league.viewYear];
export const $ = (sel, root = app) => root.querySelector(sel);
export const $$ = (sel, root = app) => [...root.querySelectorAll(sel)];
export const sum = a => a.reduce((s, x) => s + (Number(x) || 0), 0);
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DAY_NAMES = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };

let saveTimer;
export function persist() { clearTimeout(saveTimer); saveTimer = setTimeout(() => saveLeague(ctx.league), 200); }
export function flushSave() { clearTimeout(saveTimer); return saveLeague(ctx.league); }

// Save and redraw after a change to results.
export function changed({ progress = true } = {}) {
  if (progress) { afterChange(S()); syncRecruits(ctx.league); }
  cache.reset();
  persist();
  ctx.render();
}

export function toast(msg, error = false) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'toast show' + (error ? ' error' : '');
  clearTimeout(t._t); t._t = setTimeout(() => (t.className = 'toast'), error ? 5000 : 2600);
}

// Per-render caches.
export const cache = {
  _recs: null, _ranks: null,
  reset() { this._recs = null; this._ranks = null; this._at = {}; this._series = null; this._tg = null; this._stats = null; this._splits = null; },
  recs() { return (this._recs ||= records(S())); },
  ranks() { return (this._ranks ||= pollRankMap(latestPoll(S()))); },
  // Ranks as they stood when a game in `week` was played: the most recent
  // poll released before that week (week 1 uses the preseason poll).
  // Games in weeks with no earlier poll yet use the latest one.
  _at: {},
  ranksAt(week) {
    const s = S();
    const key = Object.keys(s.polls || {}).filter(k => k !== 'final').map(Number).filter(w => w < week).sort((a, b) => b - a)[0];
    if (key === undefined) return this.ranks();
    return (this._at[key] ||= pollRankMap(s.polls[key]));
  },
};

// ---------- teams and logos ----------

export function teamInfo(name) {
  const s = S();
  if (s.teams[name]) return s.teams[name];
  const ys = Object.keys(ctx.league.seasons).map(Number).sort((a, b) => b - a);
  for (const y of ys) if (ctx.league.seasons[y].teams[name]) return ctx.league.seasons[y].teams[name];
  return null;
}
export const teamNames = () => Object.keys(S().teams).sort((a, b) => a.localeCompare(b));
export const teamHref = name => `#/team/${encodeURIComponent(name)}`;
export const confHref = c => `#/conference/${encodeURIComponent(c)}`;

function initials(name) { return name.replace(/[^A-Za-z0-9 &–-]/g, '').split(/[\s&–-]+/).filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase(); }

export function logoImg(t, size = 18) {
  if (!t) return `<span class="dot" style="background:#999"></span>`;
  const url = logoFor(t, LOGO_ALIASES);
  const badge = `<span class="tbadge" style="width:${size}px;height:${size}px;font-size:${Math.max(7, size * 0.38)}px;background:${esc(t.color)};color:${esc(readableOn(t.color, t.altColor))}">${esc(t.abbr || initials(t.school))}</span>`;
  if (!url) return badge;
  return `<span class="logo" style="width:${size}px;height:${size}px"><img src="${esc(url)}" alt="" width="${size}" height="${size}" loading="lazy" onerror="this.parentNode.outerHTML=this.parentNode.dataset.fb" ></span>`.replace('class="logo"', `class="logo" data-fb="${esc(badge)}"`);
}

// Pick the alt color for text on the primary color if it contrasts; else white or black.
const lum = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return 0.5; const n = parseInt(m[1], 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
export const contrast = (a, b) => ratio(lum(a), lum(b));
export function readableOn(bg, alt) {
  const lb = lum(bg);
  if (alt && ratio(lb, lum(alt)) >= 3) return alt;
  return ratio(lb, 1) >= ratio(lb, 0) ? '#ffffff' : '#000000';
}

export function team(name, { rank = true, record = false, seed = null, link = true, size = 18, abbrAlt = false, ranks = null } = {}) {
  if (!name) return '<span class="muted">TBD</span>';
  const t = teamInfo(name);
  const rk = (ranks || cache.ranks())[name];
  // Seed in parentheses, then the poll ranking, both right before the name.
  const r = (seed ? `<span class="rank seed" title="Seed">(${seed})</span>` : '') + (rank && rk ? `<span class="rank" title="Poll ranking">${rk}</span>` : '');
  let rec = '';
  if (record && S().teams[name]) { const x = cache.recs()[name]; rec = ` <span class="muted small">${x.w}-${x.l}</span>`; }
  // abbrAlt: also carry the abbreviation, shown instead when the card is narrow.
  const text = abbrAlt && t?.abbr ? `<span class="tn-full">${esc(name)}</span><span class="tn-abbr">${esc(t.abbr)}</span>` : esc(name);
  const label = t && link ? `<a class="team-link" href="${teamHref(name)}" title="${esc(name)}">${text}</a>` : text;
  return `<span class="team">${logoImg(t, size)}${r}${label}${rec}</span>`;
}

export function teamOptions(selected, { blank = true, list = teamNames(), blankLabel = '—' } = {}) {
  return (blank ? `<option value="">${esc(blankLabel)}</option>` : '') + list.map(t => `<option ${t === selected ? 'selected' : ''}>${esc(t)}</option>`).join('');
}

// ---------- conferences ----------

// A home-plate badge (national and conference titles): a header band, a big
// word in the middle and the year on a chip. Colors are CSS colors or vars.
// With a logo (a conference's), the logo fills the middle; if it fails to load,
// the word underneath shows instead. Player awards add a small line under the
// word (`sub`), a symbol in the point of the plate (`mark`, SVG drawn around
// 0,0 about 24 wide) and, for the biggest ones, an inner outline (`trim`).
export function plateBadge({ head, mid, year, headBg = 'var(--ws-head)', chipBg = 'var(--ws-chip)', chipInk, logo = '', size = 84, title = '', sub = '', mark = '', trim = '' }) {
  const m = String(mid || '').toUpperCase(), fs = sub ? (m.length <= 3 ? 34 : m.length <= 6 ? 25 : m.length <= 7 ? 22 : 18.5) : m.length <= 3 ? 40 : m.length <= 4 ? 35 : m.length <= 6 ? 29 : m.length <= 8 ? 24 : 19;
  const ink = chipInk || (chipBg.startsWith('#') ? readableOn(chipBg) : 'var(--hi-ink)');
  const headInk = headBg.startsWith('#') ? readableOn(headBg) : '#ffffff';
  return `<svg class="plate" width="${size}" height="${Math.round(size * 200 / 170)}" viewBox="0 0 170 200" role="img" aria-label="${esc(title || `${head} ${m} ${year}`)}"><title>${esc(title || `${head} · ${m} · ${year}`)}</title>`
    + `<path d="M16 14h138v104l-69 70-69-70Z" fill="#fff" stroke="#0b0d10" stroke-width="8" stroke-linejoin="round"/>`
    + (trim ? `<path d="M23 50v65l62 63 62-63V50" fill="none" stroke="${esc(trim)}" stroke-width="5" stroke-linejoin="round"/>` : '')
    + `<rect x="16" y="14" width="138" height="34" fill="${esc(headBg)}"/>`
    + `<text class="ph" x="85" y="38" text-anchor="middle" font-size="${head.length > 11 ? 12.5 : 15}" font-weight="700" fill="${esc(headInk)}" letter-spacing="1.5">${esc(head.toUpperCase())}</text>`
    + `<text x="85" y="${sub ? 70 + fs * 0.36 : 74 + fs * 0.42}" text-anchor="middle" font-size="${fs}" fill="#0b0d10">${esc(m)}</text>`
    + (sub ? `<text class="ph" x="85" y="97" text-anchor="middle" font-size="12.5" font-weight="700" fill="#4a5160" letter-spacing="1.2">${esc(sub.toUpperCase())}</text>` : '')
    + (mark ? `<g transform="translate(85 159)">${mark}</g>` : '')
    + (logo ? `<g class="plate-logo"><rect x="24" y="52" width="122" height="50" fill="#fff"/><image href="${esc(logo)}" x="34" y="53" width="102" height="48" preserveAspectRatio="xMidYMid meet" onerror="this.parentNode.remove()"/></g>` : '')
    + `<rect x="34" y="104" width="102" height="36" rx="18" fill="${esc(chipBg)}"/><text x="85" y="131" text-anchor="middle" font-size="25" fill="${esc(ink)}">${esc(year)}</text></svg>`;
}
export { wsShort } from './util.js?v=20261228135908';
export function confInfo(c) { return ctx.league.conferences[c] || { abbr: initials(c), color: '#555555' }; }
export function confColor(c) { return confInfo(c).color || '#555555'; }
export const confLogoUrl = c => confLogoFor(c, confInfo(c));
export function confLogo(c, size = 24) {
  const info = confInfo(c), url = confLogoUrl(c);
  const badge = `<span class="conf-badge" style="width:${size}px;height:${size}px;font-size:${Math.max(8, size * 0.34)}px;background:${esc(info.color)}">${esc(info.abbr || initials(c))}</span>`;
  if (!url) return badge;
  return `<span class="conf-logo" title="${esc(c)}" style="width:${size}px;height:${size}px"><img src="${esc(url)}" alt="" onerror="this.parentNode.classList.add('broken')">${badge}</span>`;
}

// Read an image file and shrink it to at most `max` pixels, as a data URL.
export function imageFileToDataUrl(file, max = 256) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error('Pick an image file (PNG, JPG, SVG, GIF or WebP).'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file is not a readable image.'));
      img.onload = () => {
        const w = img.naturalWidth || max, h = img.naturalHeight || max, k = Math.min(1, max / Math.max(w, h));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// ---------- game cards ----------

// Seed shown on a postseason game: the conference tournament seed, or the
// national seed for NCAA regional hosts only.
export function seedOf(g, t) {
  const s = S();
  if (g.type === 'conf') { const ev = Object.values(s.post?.confT || {}).find(e => e.id === g.event); const i = ev ? ev.seeds.indexOf(t) : -1; return i >= 0 ? i + 1 : null; }
  if (!['regional', 'super', 'mcws'].includes(g.type)) return null;
  return shownSeed(s, t);
}

export function resultText(g) {
  const w = winnerOf(g), l = w === g.home ? g.away : g.home;
  const extra = g.homeLine.length > 7 || g.awayLine.length > 7 ? ` (${Math.max(g.homeLine.length, g.awayLine.length)})` : g.runRule ? ` (${Math.max(g.homeLine.length, g.awayLine.length)}, run rule)` : '';
  return `${w} ${Math.max(g.homeR, g.awayR)}, ${l} ${Math.min(g.homeR, g.awayR)}${extra}`;
}

// A team's color for a solid block (the rank on poll rows and game cards):
// its main color, or the alternate when the main one is white.
export function teamBlock(name) {
  const bg = teamBg(name);
  return `background:${esc(bg)};color:${esc(readableOn(bg))}`;
}
export function teamBg(name) {
  const t = teamInfo(name) || {};
  return /^#[0-9a-f]{6}$/i.test(t.color || '') && t.color.toLowerCase() !== '#ffffff' ? t.color : (t.altColor || '#2c3e50');
}

// A team's record as of a game: through it once it's final, going into it
// before that. Conference games add the conference record: 30-5 (7-0).
// `both`: add it to every game once the team has played in its conference.
export function recordAt(t, g, both = false) {
  const s = S();
  cache._tg ||= {};
  const list = (cache._tg[t] ||= s.games.filter(x => isFinal(x) && (x.home === t || x.away === t)).sort((a, b) => a.week - b.week || a.order - b.order || a.id - b.id));
  const key = x => [x.week, x.order, x.id];
  const before = (a, b) => { const A = key(a), B = key(b); for (let k = 0; k < 3; k++) if (A[k] !== B[k]) return A[k] < B[k]; return false; };
  let w = 0, l = 0, cw = 0, cl = 0;
  for (const x of list) {
    if (x !== g && !before(x, g)) continue;
    const won = winnerOf(x) === t;
    won ? w++ : l++;
    if (x.type === 'regular' && x.confGame) won ? cw++ : cl++;
  }
  return `${w}-${l}${(g.type === 'regular' && g.confGame) || (both && cw + cl) ? ` (${cw}-${cl})` : ''}`;
}

// What a game is: the event, the label and where a series stands.
// `short`: the schedule card's version, with Doubleheader shortened to DH and
// no "Non-conference" (the missing conference tab already says so).
function gameTag(g, short = false) {
  const parts = [];
  if (g.tourney) parts.push(esc(g.label));
  else if (g.label) { const l = g.midweek ? g.label.replace(' · ', ' ') : g.label; parts.push(esc(short ? l.replace(/Doubleheader/g, 'DH').replace(g.type === 'mcws' ? /^[^·]+ · (?=.)/ : /$^/, '') : l)); }
  else if (g.midweek) parts.push('Midweek');
  else if (g.dh) parts.push(short ? 'DH' : 'Doubleheader');
  else if (g.type === 'regular' && !g.confGame && !short) parts.push('Non-conference');
  const ser = seriesStatus(g, 30);
  if (ser) parts.push(ser);
  return parts.join(' · ');
}
function gameConf(s, g) {
  if (g.type === 'regular' && g.confGame) return s.teams[g.home]?.conference || null;
  if (g.type === 'conf') return g.event.replace(/^ct-/, '');
  return null;
}
const venueText = (s, g) => { const v = gameVenue(s, g); return v.stadium || v.city ? [v.stadium, (v.city || '').split(',')[0]].filter(Boolean).join(', ') : ''; };
export function favorite(s, g) {
  if (!(g.home && g.away && s.teams[g.home] && s.teams[g.away])) return null;
  const wp = winProbability(s.teams[g.home], s.teams[g.away], g, { volatility: s.settings.volatility });
  const fav = wp >= 0.5 ? g.home : g.away;
  return { team: fav, pct: `${Math.round(Math.max(wp, 1 - wp) * 100)}%`, home: wp };
}

// Two teams' colors for one line. When their main ones look alike, the second
// team's other color steps in, or else the first's.
function pairColors(home, away) {
  const rgb = h => { const n = parseInt(String(h).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const apart = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) >= 95;
  const ok = c => /^#[0-9a-f]{6}$/i.test(c || '') && contrast(c, '#ffffff') >= 1.4, a = teamBg(away), h = teamBg(home), a2 = teamInfo(away)?.altColor, h2 = teamInfo(home)?.altColor;
  if (apart(a, h)) return [h, a];
  if (ok(a2) && apart(a2, h)) return [h, a2];
  if (ok(h2) && apart(a, h2)) return [h2, a];
  return [h, contrast(a, '#ffffff') > 6 ? '#8a94a6' : '#0b1020'];
}
// The line around the diamond on a game card: each team's share of it is its
// win chance, spreading from its own corner (a toss-up meets at the top and
// bottom), and all of it is the winner's once the game is final.
function oddsLine(g, fav, w) {
  const d = 'M92.500 50 50 92.500 7.500 50 50 7.500Z', line = (c, x = '') => `<path d="${d}" fill="none" stroke="${esc(c)}" stroke-width="5.500" stroke-linejoin="round"${x}/>`;
  if (!fav) return line(w ? teamBg(w) : '#586377');
  // The favorite keeps its main color.
  const [a, h] = fav.team === g.away ? pairColors(g.away, g.home) : pairColors(g.home, g.away).reverse(), p = (1 - fav.home) * 100;
  return line(h) + line(a, ` pathLength="100" stroke-dasharray="0 ${(50 - p / 2).toFixed(2)} ${p.toFixed(2)} 100"`);
}

// A game card, split in the two teams' colors with a diamond between them: the
// favorite's win chance before the game (its line is split by both teams' chances,
// the owner's idea), "Final" after. The loser's side fades.
// Underneath: the ballpark before the game, the winning and losing pitchers after.
// Conference games hang a tab with the conference's logo above the diamond.
// `matchup` is the card's colored part; the box score shows it bigger.
const ncaaTab = (s, g) => `<a class="gd-tab ncaa-tab" href="#/postseason/${s.year}/${g.type === 'super' ? 'supers' : 'regionals'}/${esc(g.event)}" title="NCAA ${g.type === 'super' ? 'Super Regional' : 'Regional'}"><img src="${esc(ncaaLogoFor(ctx.league))}" alt="NCAA" onerror="this.parentNode.remove()"></a>`;
const wsTab = s => { const l = wsLogo(s, { size: 34, on: 'sticker', label: false }); return l && `<a class="gd-tab ws-tab" href="#/postseason/${s.year}/mcws" title="${esc(s.settings.mcwsName)}">${l}</a>`; };
function matchup(s, g) {
  const fin = isFinal(g), w = fin ? winnerOf(g) : null;
  const conf = gameConf(s, g), fav = fin ? null : favorite(s, g);
  const ranks = fin ? cache.ranksAt(g.week) : cache.ranks();
  const side = (t, R) => {
    const info = teamInfo(t), seed = seedOf(g, t), poll = showsRank(g.type) ? ranks[t] : null, href = t ? teamHref(t) : '#';
    const lost = fin && w !== t;
    return `<div class="gd-side${lost ? ' lost' : ''}"${lost || !info ? '' : ` style="${teamBlock(t)}"`}>
      <div class="gd-row"><a class="ga-logo" href="${href}" title="${esc(t || '')}">${logoImg(info, 38)}</a><b class="gd-score">${fin ? R : ''}</b></div>
      <div class="gd-name">${poll ? `<span class="ga-rk" title="Poll ranking">${poll}</span> ` : ''}${seed ? `<span class="gd-seed" title="Seed">(${seed})</span> ` : ''}<a class="team-link" href="${href}">${esc(t || 'TBD')}</a></div>
      <div class="gd-rec" title="Record (conference record)">${t ? recordAt(t, g, true) : ''}</div></div>`;
  };
  const inn = fin ? Math.max(g.homeLine.length, g.awayLine.length) : 7;
  const pc = fav ? Math.round(fav.home * 100) : 0;
  return `<div class="gd-sides"${conf ? ` style="--cc:${esc(confColor(conf))}"` : ''}>${side(g.away, g.awayR)}${side(g.home, g.homeR)}
      ${conf ? `<a class="gd-tab" href="${confHref(conf)}" title="${esc(conf)}${g.type === 'conf' ? ' Tournament' : ' game'}">${confLogo(conf, 24)}</a>` : g.type === 'mcws' ? wsTab(s) : g.type === 'regional' || g.type === 'super' ? ncaaTab(s, g) : ''}
      <div class="gd-dia"${fav ? ` title="Win chance: ${esc(g.away)} ${100 - pc}%, ${esc(g.home)} ${pc}%"` : ''}><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 4 96 50 50 96 4 50Z" fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>${oddsLine(g, fav, w)}</svg><span><b>${fin ? 'Final' : fav ? fav.pct : 'vs'}</b>${inn !== 7 ? `<small>${inn} inn.</small>` : ''}${fav ? `<small>${esc(teamInfo(fav.team)?.abbr || '')}</small>` : ''}</span></div>
    </div>`;
}
export function gameCard(g) {
  const s = S(), fin = isFinal(g), where = venueText(s, g), tag = gameTag(g, true), decs = fin ? decisionLine(s, g) : '', time = fin ? '' : timeText(s, g);
  const action = fin ? '<span class="ga-link">Box score ›</span>'
    : s.teams[g.home] && s.teams[g.away] ? `<button class="btn sm" data-simgame="${g.id}" title="Simulate this game and save the result">🎲 Sim</button>` : '';
  return `<div class="game gd ${fin ? 'final' : 'upcoming'}${gameConf(s, g) ? ' conf-game' : ''}" data-game="${g.id}" tabindex="0">${matchup(s, g)}
    <div class="ga-foot"><span class="gd-info">${tag ? `<span class="ga-tag">${tag}</span>` : ''}${decs ? `<span class="gd-decs">${decs}</span>` : `<span class="ga-where">${time ? `<b class="ga-time">${esc(time)}</b>` : ''}${time && where ? ' · ' : ''}${esc(where)}</span>`}</span>${action}</div></div>`;
}

// The same day as a list (the owner's pick, 17C): one ballpark scoreboard, every game inning by
// inning. Innings with runs are diamonds in the team's color. Without room for that it's teams, runs,
// hits and errors, with the time and the series on a line above.
// Takes groups of games, a day each: `title` puts a bar with the day's name above them.
export function gameBoard(groups) {
  const s = S(), fin = groups.flatMap(d => d.games).filter(isFinal), n = Math.max(7, ...fin.map(g => Math.max(g.homeLine.length, g.awayLine.length)));
  const inn = Array.from({ length: n }, (_, i) => i);
  return `<div class="lb"><div class="lb-board${fin.length ? '' : ' lb-ahead'}" style="--n:${n};--iw:${n <= 9 ? 34 : n <= 12 ? 28 : 23}px">
    <div class="lb-head" aria-hidden="true"><span class="lb-when"></span><span></span>${inn.map(i => `<span class="lb-i">${i + 1}</span>`).join('')}<span class="lb-gap"></span><b>R</b><span>H</span><span>E</span></div>
    <ul>${groups.map(d => `${d.title ? `<li class="lb-day${d.done ? ' done' : ''}"><h3>${baseMark(d.done ? '#009cde' : 'none', d.done ? '#009cde' : 'var(--muted)')}${d.title}</h3><span>${d.note}</span></li>` : ''}${d.games.map(g => boardRow(s, g, n)).join('')}${d.text ? `<li class="lb-text">${d.text}</li>` : ''}`).join('')}</ul></div></div>`;
}
function boardRow(s, g, n) {
  const fin = isFinal(g), w = fin ? winnerOf(g) : null, conf = gameConf(s, g), fav = fin ? null : favorite(s, g), ready = s.teams[g.home] && s.teams[g.away];
  const ranks = fin ? cache.ranksAt(g.week) : cache.ranks(), played = fin ? Math.max(g.homeLine.length, g.awayLine.length) : 7;
  const time = fin ? '' : timeText(s, g), when = fin ? `Final${played !== 7 ? `/${played}` : ''}` : esc(time), tag = gameTag(g, true), where = esc(venueText(s, g));
  const cell = (arr, i, t) => { if (!fin) return i < 7 ? '<svg class="lb-o" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1 11 6 6 11 1 6Z"/></svg>' : ''; if (i >= arr.length) return ''; const v = arr[i];
    return v > 0 ? `<span class="lb-run">${baseMark(teamBg(t))}<b style="color:${esc(readableOn(teamBg(t)))}">${v}</b></span>` : v === null ? 'X' : v; };
  const line = (k, t, arr, R, H, E) => {
    const seed = seedOf(g, t), poll = showsRank(g.type) ? ranks[t] : null, href = t ? teamHref(t) : '#', c = `lb-${k}${fin && w !== t ? ' lb-lost' : ''}`;
    return `<span class="lb-team ${c}"><a class="ga-logo" href="${href}" title="${esc(t || '')}" tabindex="-1">${logoImg(teamInfo(t), 22)}</a><span class="lb-name">${poll ? `<span class="ga-rk" title="Poll ranking">${poll}</span>` : ''}${seed ? `<span class="lb-seed" title="Seed">(${seed})</span> ` : ''}<a class="team-link" href="${href}">${esc(t || 'TBD')}</a>${t ? ` <small title="Record (conference record)">${recordAt(t, g, true).replace(/ (\(.*\))$/, ' <span class="lb-cr">$1</span>')}</small>` : ''}</span></span>
      ${Array.from({ length: n }, (_, i) => `<span class="lb-i ${c}">${cell(arr, i, t)}</span>`).join('')}<span class="lb-gap ${c}"></span><b class="lb-r ${c}">${fin ? R : ''}</b><span class="lb-x ${c}">${fin ? H ?? '' : ''}</span><span class="lb-x ${c}">${fin ? E ?? '' : ''}</span>`;
  };
  const pc = fav ? Math.round(fav.home * 100) : 0, ev = g.type === 'regional' || g.type === 'super';
  const dia = fin ? '' : `<span class="lb-dia"${fav ? ` title="Win chance: ${esc(g.away)} ${100 - pc}%, ${esc(g.home)} ${pc}%"` : ''}><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 4 96 50 50 96 4 50Z" fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>${oddsLine(g, fav, null)}</svg><b>${fav ? fav.pct : 'vs'}</b></span>`;
  // The same logo a card hangs above its diamond: the conference's (its tournament too), the NCAA's or the World Series'.
  // It has its own column, and moves to the line above the teams when there's less room.
  const logo = (cls, size) => conf ? `<a class="${cls} lb-tile" href="${confHref(conf)}" title="${esc(conf)}${g.type === 'conf' ? ' Tournament' : ''}" tabindex="-1">${confLogo(conf, size)}</a>`
    : g.type === 'mcws' && hasWsLogo(s) ? `<a class="${cls} lb-ws" href="#/postseason/${s.year}/mcws" title="${esc(s.settings.mcwsName)}" tabindex="-1">${wsLogo(s, { size: size + 14, on: 'sticker', label: false })}</a>`
      : ev ? `<a class="${cls} lb-tile lb-ncaa" href="#/postseason/${s.year}/${g.type === 'super' ? 'supers' : 'regionals'}/${esc(g.event)}" title="NCAA ${g.type === 'super' ? 'Super Regional' : 'Regional'}" tabindex="-1"><img src="${esc(ncaaLogoFor(ctx.league))}" alt="NCAA" onerror="this.parentNode.remove()"></a>` : '';
  const abbr = conf ? esc(confInfo(conf).abbr || conf) : '';
  return `<li class="lb-row${fin ? '' : ' lb-up'}${conf ? ' lb-cg' : ''}"${conf ? ` style="--cc:${esc(confColor(conf))}"` : ''} data-game="${g.id}" tabindex="0">
    <span class="lb-when">${when}</span>
    ${logo('lb-mark', 28)}${dia}<span class="lb-info"><b class="lb-t2">${when}</b><span class="lb-tag">${tag}</span><span class="lb-sub">${fin ? decisionLine(s, g) : [abbr, where].filter(Boolean).join(' · ')}</span>${logo('lb-conf', 18)}</span>
    <span class="lb-act">${fin ? '<span class="ga-link">Box score ›</span>' : ready ? `<button class="btn sm" data-simgame="${g.id}" title="Simulate this game and save the result">🎲 Sim</button>` : ''}</span>
    ${line('a', g.away, g.awayLine, g.awayR, g.awayH, g.awayE)}${line('h', g.home, g.homeLine, g.homeR, g.homeH, g.homeE)}</li>`;
}

// The read-only box score for a played game; "Edit score" opens the editor.
function boxScore(g) {
  const s = S();
  const n = Math.max(g.homeLine.length, g.awayLine.length), w = winnerOf(g);
  const bg = { away: teamBg(g.away), home: teamBg(g.home) };
  const abbr = t => esc(teamInfo(t)?.abbr || t);
  // Innings with runs are diamonds in the team's color.
  const cell = (arr, i, k) => { const v = i < arr.length ? (arr[i] === null ? 'X' : arr[i]) : '';
    return v > 0 ? `<span class="bx-run">${baseMark(bg[k])}<b style="color:${esc(readableOn(bg[k]))}">${v}</b></span>` : v; };
  const row = (k, arr, R, H, E) => `<tr class="${w === g[k] ? 'win' : ''}"><th scope="row"><a class="ga-logo" href="${teamHref(g[k])}" title="${esc(g[k])}">${logoImg(teamInfo(g[k]), 24)}</a></th>${Array.from({ length: n }, (_, i) => `<td>${cell(arr, i, k)}</td>`).join('')}<td class="bx-r">${R}</td><td>${H ?? ''}</td><td>${E ?? ''}</td></tr>`;
  const v = gameVenue(s, g);
  const key = g.series || (g.type === 'mcws' && /^F\d/.test(g.node || '') ? `${g.event}-finals` : null);
  const set = key ? s.games.filter(x => (x.series || (x.type === 'mcws' && /^F\d/.test(x.node || '') ? `${x.event}-finals` : null)) === key).sort((a, b) => a.week - b.week || a.order - b.order || a.id - b.id) : [];
  const chip = x => {
    const cur = x === g ? ' cur' : '';
    if (!isFinal(x)) return `<span class="bx-sg${cur}">${baseMark('none', 'var(--muted)')}${esc(x.day)}, not played</span>`;
    const xw = winnerOf(x), xi = Math.max(x.homeLine.length, x.awayLine.length);
    return `<button class="bx-sg${cur}" data-sg="${x.id}">${baseMark(teamBg(xw))}${esc(x.day)}, ${abbr(xw)} ${Math.max(x.homeR, x.awayR)}-${Math.min(x.homeR, x.awayR)}${xi !== 7 ? ` (${xi})` : ''}</button>`;
  };
  const look = { away: { name: esc(g.away), bg: bg.away, block: teamBlock(g.away) }, home: { name: esc(g.home), bg: bg.home, block: teamBlock(g.home) } };
  return `<div class="bx">
    <div class="ga-top"><span class="ga-tag">${gameTag(g) || esc(gameConf(s, g) || '')}</span><button class="ga-x" data-x aria-label="Close">✕</button></div>
    ${matchup(s, g)}
    <div class="bx-board"><div class="table-wrap"><table class="bx-ls"><thead><tr><th></th>${Array.from({ length: n }, (_, i) => `<th scope="col">${i + 1}</th>`).join('')}<th scope="col" class="bx-r">R</th><th scope="col">H</th><th scope="col">E</th></tr></thead>
      <tbody>${row('away', g.awayLine, g.awayR, g.awayH, g.awayE)}${row('home', g.homeLine, g.homeR, g.homeH, g.homeE)}</tbody></table></div></div>
    ${boxOverview(s, g, look)}
    <div class="bx-sec bx-info">${set.length > 1 ? `<div class="bx-series"><b>Series</b>${set.map(chip).join('')}</div>` : ''}
      <span>${esc([v.stadium || v.host || 'Neutral site', v.city].filter(Boolean).join(', '))} · ${esc(DAY_NAMES[g.day] || g.day)}, ${gameDate(s, g)}, ${esc(timeText(s, g))} · ${esc(weekName(g.week, s))}</span></div>
    ${playerBox(s, g, look)}
    <div class="bx-foot"><button class="btn" id="bx-sim" title="Simulate this game again and save the new result">🎲 Simulate again</button><button class="btn" id="bx-clear">Clear result</button><span class="spacer"></span><button class="btn primary" id="bx-edit">Edit score</button></div></div>`;
}

// ---------- series tally ----------
// Weekend series (and the MCSWS Championship Series): where it stands after
// this game, or going into it if it hasn't been played.
function seriesKey(g) {
  if (g.series) return g.series;
  if (g.type === 'mcws' && /^F\d/.test(g.node || '')) return `${g.event}-finals`;
  return null;
}
export function seriesStatus(g, maxChars = 31) {
  const key = seriesKey(g);
  if (!key) return '';
  const s = S();
  cache._series ||= {};
  const all = (cache._series[key] ||= s.games.filter(x => seriesKey(x) === key).sort((a, b) => a.order - b.order || a.id - b.id));
  const bestOf = g.bestOf || (g.type === 'mcws' && /^F\d/.test(g.node || '') ? 3 : null);
  if (all.length < 2 && !bestOf) return '';
  const idx = all.indexOf(g);
  const fin = isFinal(g);
  const upto = all.slice(0, fin ? idx + 1 : idx).filter(isFinal);
  const wins = {};
  for (const x of upto) { const w = winnerOf(x); wins[w] = (wins[w] || 0) + 1; }
  const wa = wins[g.home] || 0, wb = wins[g.away] || 0;
  const leader = wa > wb ? g.home : g.away, hi = Math.max(wa, wb), lo = Math.min(wa, wb);
  // Full school name when the sentence fits the corner; the abbreviation when it doesn't.
  const fits = t => `${t} leads series 10-10`.length <= maxChars;
  const name = t => (fits(t) ? `<span class="tn-full">${esc(t)}</span><span class="tn-abbr">${esc(teamInfo(t)?.abbr || t)}</span>` : esc(teamInfo(t)?.abbr || t));
  // Weekend and midweek sets play every game; best-of-three series stop at two wins.
  const total = bestOf || all.length;
  const left = total - upto.length;
  const clinched = bestOf ? hi > bestOf / 2 : hi > lo + left;
  const over = bestOf ? clinched : left === 0;
  let text;
  if (!upto.length) text = bestOf ? 'Best of 3' : `Game 1 of ${total}`;
  else if (wa === wb) text = over ? `Series split ${wa}-${wb}` : `Series tied ${wa}-${wb}`;
  else if (clinched) text = `${name(leader)} wins series ${hi}-${lo}`;
  else text = `${name(leader)} leads series ${hi}-${lo}`;
  const prefix = !fin && upto.length ? `Game ${idx + 1} · ` : '';
  const plain = (prefix + text.replace(/<span class="tn-full">([^<]*)<\/span><span class="tn-abbr">[^<]*<\/span>/g, '$1')).replace(/<[^>]+>/g, '');
  return `<span class="series-text" title="${esc(plain)}">${prefix}${text}</span>`;
}

export function bindGameCards(root = app) {
  $$('[data-simgame]', root).forEach(b => (b.onclick = e => {
    e.stopPropagation();
    const g = S().games.find(x => x.id === Number(b.dataset.simgame));
    if (!g || isFinal(g)) return;
    applyResult(g, simResult(S(), g));
    toast(resultText(g));
    changed();
  }));
  $$('.game[data-game], .bgame[data-game], .lb-row[data-game]', root).forEach(el => {
    el.onclick = e => { if (!e.target.closest('a, button')) openGame(Number(el.dataset.game)); };
    el.onkeydown = e => { if (e.key === 'Enter') openGame(Number(el.dataset.game)); };
  });
}

// ---------- colors ----------
// A color: a box for its hex code, and a swatch that shows it and opens the
// browser's picker. `id` is the box, read with colorValue.
export const colorField = (id, label, value) => { const hex = hexCode(value) || '#000000';
  return `<div class="field hexf"><label for="${id}">${esc(label)}</label><span><input type="color" value="${hex}" aria-label="${esc(label)} picker" title="Open the color picker"><input type="text" id="${id}" value="${hex}" placeholder="#DC4405" spellcheck="false" autocomplete="off" autocapitalize="characters"></span></div>`; };
export function colorValue(id, label) {
  const el = document.getElementById(id), hex = hexCode(el.value);
  if (!hex) { el.focus(); throw new Error(`${label} needs a hex code, like #DC4405.`); }
  return hex;
}
export const setColor = (id, value) => { const el = document.getElementById(id); el.value = hexCode(value) || '#000000'; el.dispatchEvent(new Event('input', { bubbles: true })); };
// One listener for every color box: the two halves follow each other.
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('input', e => {
    const f = e.target.closest?.('.hexf'); if (!f) return;
    const [pick, text] = f.querySelectorAll('input');
    if (e.target === pick) text.value = pick.value.toUpperCase();
    const hex = hexCode(text.value); if (hex) { pick.value = hex; text.removeAttribute('aria-invalid'); }
  });
  document.addEventListener('change', e => {
    const f = e.target.closest?.('.hexf'); if (!f) return;
    const text = f.querySelectorAll('input')[1], hex = hexCode(text.value);
    if (hex) text.value = hex; else text.setAttribute('aria-invalid', 'true');
  });
}

// ---------- game editor ----------

// A played game opens as a box score; an unplayed one (or a new one) opens
// the editor.
// Opens a game from any season: that season is the one on screen until the
// box score closes.
export function openGameIn(year, id) {
  const L = ctx.league, was = L.viewYear;
  if (year === was) return openGame(id);
  L.viewYear = year; cache.reset(); openGame(id);
  modal.addEventListener('close', () => { L.viewYear = was; cache.reset(); persist(); ctx.render(); }, { once: true });
}
export function openGame(id, { isNew = false, edit = false } = {}) {
  const s = S(), g = s.games.find(x => x.id === id);
  if (!g) return;
  if (isNew || edit || !isFinal(g)) return editGame(id, { isNew });
  modal.innerHTML = boxScore(g);
  modal.className = 'bx-modal';
  $$('[data-x]', modal).forEach(b => (b.onclick = () => modal.close()));
  $$('a[href]', modal).forEach(a => a.addEventListener('click', () => modal.close()));
  modal.onclose = () => { modal.className = ''; ctx.render(); };
  $('#bx-edit', modal).onclick = () => editGame(id);
  $$('[data-sg]', modal).forEach(b => (b.onclick = () => openGame(Number(b.dataset.sg))));
  $('#bx-sim', modal).onclick = () => {
    if (!confirm('Simulate this game again? The new result replaces this one.')) return;
    applyResult(g, simResult(s, g)); toast(resultText(g)); changed();
    openGame(id);
  };
  $('#bx-clear', modal).onclick = () => { clearResult(g); modal.close(); changed(); toast('Result cleared.'); };
  if (!modal.open) modal.showModal();
  $('#bx-edit', modal).focus({ preventScroll: true });
  modal.scrollTop = 0;
}

// Score entry: how these two have done against each other this season, not
// counting the game being entered. Nothing until they've met.
function seasonSeries(s, g, away, home) {
  const met = s.games.filter(x => x.id !== g.id && isFinal(x) && ((x.home === home && x.away === away) || (x.home === away && x.away === home)))
    .sort((a, b) => a.week - b.week || (a.order ?? 0) - (b.order ?? 0) || a.id - b.id);
  if (!met.length) return '';
  const aw = met.filter(x => winnerOf(x) === away).length, hw = met.length - aw;
  const lead = aw === hw ? `Tied ${aw}-${hw}` : `${esc(aw > hw ? away : home)} leads ${Math.max(aw, hw)}-${Math.min(aw, hw)}`;
  const row = x => { const w = winnerOf(x), hi = Math.max(x.homeR, x.awayR), lo = Math.min(x.homeR, x.awayR), inn = Math.max(x.homeLine?.length || 0, x.awayLine?.length || 0);
    return `<li>${logoImg(teamInfo(w), 22)}<b>${esc(w)} ${hi}-${lo}</b>${inn > 7 ? `<span>${inn} innings</span>` : ''}<span class="ed-when">${esc(x.day)}, ${esc(weekName(x.week, s))}</span></li>`; };
  return `<div class="ed-met"><div class="ed-met-top"><span>${s.year} head to head</span><b>${lead}</b></div><ul>${met.map(row).join('')}</ul></div>`;
}
function editGame(id, { isNew = false } = {}) {
  const s = S(), g = s.games.find(x => x.id === id);
  if (!g) return;
  let source = g.source;
  let made = null; // the simulated game behind the numbers on screen
  const was = isFinal(g) ? JSON.stringify([g.home, g.away, g.homeLine, g.awayLine, g.awayH, g.awayE, g.homeH, g.homeE]) : null;
  // Hits and errors that came from a simulation or an estimate (not typed in)
  // are cleared when the runs change, so they get estimated again.
  let autoHE = g.source === 'sim' || !!g.heEstimated;
  let n = isFinal(g) ? Math.max(g.homeLine.length, g.awayLine.length) : 7;
  const regular = g.type === 'regular';
  let firstTime = inputTime(s, g);
  const cellVal = (arr, i) => (isFinal(g) && i < arr.length ? (arr[i] === null ? '' : arr[i]) : '');

  modal.className = 'ed-modal';
  modal.innerHTML = `
    <div class="ed-board">
      <div class="ed-head"><div><span class="ed-tag">${g.label || g.confGame || g.midweek ? (g.confGame && regular ? `${esc(s.teams[g.home]?.conference || 'Conference')} · ` : '') + gameTag(g) : regular ? 'Regular season' : ''}</span><h2 id="m-title"></h2></div>
        ${isFinal(g) ? '<button class="btn sm" id="m-back">‹ Box score</button>' : ''}<button class="ga-x" data-x aria-label="Close">✕</button></div>
      <div class="ed-body">
        <div class="table-wrap"><div class="lsgrid" id="m-grid"></div></div>
        <div class="row"><button class="btn sm" id="m-addinn">+ Inning</button><button class="btn sm" id="m-delinn">− Inning</button>
          <button class="btn sm" id="m-est" title="Play out a game that ends in this line score and use its hits and errors">Fill in hits and errors</button></div>
        <p class="ed-note" id="m-note"></p>
        <div id="m-preview"></div>
        ${regular ? `<details class="ed-info"${isNew || !g.home || !g.away ? ' open' : ''}><summary><span id="m-where"></span><b>Change</b></summary>
          <div class="row"><label class="field" style="flex:1;min-width:140px">Away <select id="m-away">${teamOptions(g.away)}</select></label>
            <label class="field" style="flex:1;min-width:140px">Home <select id="m-home">${teamOptions(g.home)}</select></label>
            <label class="field" style="width:64px">Week <input type="number" id="m-week" min="1" max="${regWeeksOf(s)}" value="${g.week}"></label>
            <label class="field" style="width:84px">Day <select id="m-day">${DAYS.map(d => `<option ${d === g.day ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
            <label class="field" style="width:120px">First pitch <input type="time" id="m-time" value="${inputTime(s, g)}"></label></div>
          <div class="row"><label class="check"><input type="checkbox" id="m-neutral" ${g.neutral ? 'checked' : ''}> Neutral site</label>
            <label class="check"><input type="checkbox" id="m-conf" ${g.confGame ? 'checked' : ''}> Conference game</label></div></details>` : '<div class="ed-info"><span id="m-where"></span></div>'}
      </div>
    </div>
    <div class="modal-foot">
      <button class="btn" id="m-sim">🎲 Simulate</button>
      ${isFinal(g) ? '<button class="btn" id="m-clear">Clear result</button>' : ''}
      ${regular ? '<button class="btn danger" id="m-del">Delete game</button>' : ''}
      <span class="spacer"></span>
      <button class="btn primary" id="m-save">Save final</button>
    </div>`;

  const cur = () => ({
    home: regular ? $('#m-home', modal).value : g.home,
    away: regular ? $('#m-away', modal).value : g.away,
    neutral: regular ? $('#m-neutral', modal).checked : g.neutral,
  });

  // Line score grid. Values are kept across redraws (adding innings).
  const values = { away: g.awayLine.map((_, i) => cellVal(g.awayLine, i)), home: g.homeLine.map((_, i) => cellVal(g.homeLine, i)), awayH: g.awayH ?? '', awayE: g.awayE ?? '', homeH: g.homeH ?? '', homeE: g.homeE ?? '' };
  const readGrid = () => {
    $$('input[data-inn]', modal).forEach(i => { values[i.dataset.side][Number(i.dataset.inn)] = i.value; });
    for (const k of ['awayH', 'awayE', 'homeH', 'homeE']) { const el = $(`#m-${k}`, modal); if (el) values[k] = el.value; }
  };
  const drawGrid = () => {
    const t = cur();
    const cols = `var(--ed-t) repeat(${n}, minmax(var(--ed-c), 1fr)) var(--ed-r) var(--ed-h) var(--ed-h)`;
    let h = `<div class="lsrow head" style="grid-template-columns:${cols}"><div></div>${Array.from({ length: n }, (_, i) => `<div>${i + 1}</div>`).join('')}<div>R</div><div>H</div><div>E</div></div>`;
    for (const side of ['away', 'home']) {
      h += `<div class="lsrow" style="grid-template-columns:${cols}"><div class="ga-logo" title="${esc(t[side] || side)}">${t[side] ? logoImg(teamInfo(t[side]), 36) : '?'}</div>
        ${Array.from({ length: n }, (_, i) => `<div class="ed-cell"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 4 96 50 50 96 4 50Z"/></svg><input type="text" inputmode="numeric" maxlength="2" autocomplete="off" data-side="${side}" data-inn="${i}" value="${esc(values[side][i] ?? '')}" aria-label="${esc(t[side] || side)}, inning ${i + 1}"></div>`).join('')}
        <div class="tot" id="m-${side}-R"></div>
        <input type="text" inputmode="numeric" maxlength="2" id="m-${side}H" value="${esc(values[side + 'H'])}" aria-label="${esc(t[side] || side)} hits">
        <input type="text" inputmode="numeric" maxlength="2" id="m-${side}E" value="${esc(values[side + 'E'])}" aria-label="${esc(t[side] || side)} errors"></div>`;
    }
    $('#m-grid', modal).innerHTML = h;
    $('#m-title', modal).textContent = t.away && t.home ? `${t.away} ${t.neutral ? 'vs.' : 'at'} ${t.home}` : 'New game';
    $$('#m-grid input', modal).forEach(i => (i.oninput = () => {
      source = 'manual';
      if (i.dataset.inn != null) {
        if (autoHE) { autoHE = false; for (const k of ['awayH', 'awayE', 'homeH', 'homeE']) { values[k] = ''; $(`#m-${k}`, modal).value = ''; } }
      } else autoHE = false;
      readGrid(); totals();
    }));
    // Every inning filled in and still tied: on to extra innings.
    $$('#m-grid input[data-inn]', modal).forEach(i => (i.onchange = () => {
      const all = [...lineOf('away'), ...lineOf('home')];
      if (all.some(v => v === '') || runs('away') !== runs('home')) return;
      n++; drawGrid(); $(`input[data-side="away"][data-inn="${n - 1}"]`, modal).focus();
    }));
    for (const k of ['awayH', 'awayE', 'homeH', 'homeE']) $(`#m-${k}`, modal).placeholder = 'auto';
    // Tab follows the game: top 1st, bottom 1st, top 2nd, … then hits and
    // errors. Shift+Tab goes back. Each box's number is selected so typing replaces it.
    const order = [];
    for (let i = 0; i < n; i++) order.push($(`input[data-side="away"][data-inn="${i}"]`, modal), $(`input[data-side="home"][data-inn="${i}"]`, modal));
    order.push($('#m-awayH', modal), $('#m-awayE', modal), $('#m-homeH', modal), $('#m-homeE', modal));
    order.forEach((el, idx) => {
      el.onfocus = () => el.select();
      el.onkeydown = e => {
        if (e.key !== 'Tab') return;
        const next = order[idx + (e.shiftKey ? -1 : 1)];
        if (!next) return; // leave the grid normally at either end
        e.preventDefault();
        next.focus();
      };
    });
    totals();
  };
  const lineOf = side => Array.from({ length: n }, (_, i) => String(values[side][i] ?? '').trim());
  const runs = side => sum(lineOf(side));
  // Totals, and which half inning comes next.
  const totals = () => {
    const a = lineOf('away'), h = lineOf('home'), R = { away: runs('away'), home: runs('home') };
    let next = null, skip = false;
    for (let i = 0; i < n && !next; i++) {
      if (a[i] === '') next = ['away', i];
      else if (h[i] === '') { if (i === n - 1 && R.home > R.away) skip = true; else next = ['home', i]; }
    }
    for (const side of ['away', 'home']) $(`#m-${side}-R`, modal).textContent = R[side];
    $$('#m-grid input[data-inn]', modal).forEach(el => {
      const i = Number(el.dataset.inn), v = (el.dataset.side === 'away' ? a : h)[i], on = next && next[0] === el.dataset.side && next[1] === i;
      el.parentNode.className = `ed-cell${on ? ' next' : v === '' ? '' : Number(v) > 0 ? ' run' : ' zero'}`;
      el.placeholder = skip && el.dataset.side === 'home' && i === n - 1 ? 'X' : '';
    });
    const ready = !next && R.home !== R.away;
    $('#m-note', modal).textContent = ready ? 'Ready to save. The full box score will end in exactly this line score. Hits and errors left on auto are filled in for you.'
      : next ? "Type the runs for each half inning. Leave the home team's last one blank if they didn't bat." : "Games can't end tied. Add an inning.";
    $('#m-save', modal).classList.toggle('waiting', !ready);
  };
  const refresh = () => {
    const t = cur(), prev = $('#m-preview', modal), v = gameVenue(s, { ...g, home: t.home, away: t.away, neutral: t.neutral });
    $('#m-where', modal).textContent = `${regular ? `${DAY_NAMES[$('#m-day', modal).value] || ''}, Week ${$('#m-week', modal).value}` : `${DAY_NAMES[g.day] || g.day}, ${gameDate(s, g)}, ${timeText(s, g)}`}${v.stadium || v.city ? ` at ${v.stadium || v.city}` : ''}`;
    if (t.home && t.away && s.teams[t.home] && s.teams[t.away] && t.home !== t.away) {
      const wp = winProbability(s.teams[t.home], s.teams[t.away], { ...g, home: t.home, away: t.away, neutral: t.neutral }, { volatility: s.settings.volatility });
      const ch = c => s.teams[c]?.color || '#999';
      const pc = Math.round(wp * 100);
      prev.innerHTML = `<div class="ed-odds"><span>${esc(t.away)} ${100 - pc}%</span><span>${esc(t.home)} ${pc}%</span></div>
        <div class="wpbar" title="Win chance before the game. OVR ${ovr(s.teams[t.away])} and ${ovr(s.teams[t.home])}"><div style="width:${100 - pc}%;background:${esc(ch(t.away))}"></div><div style="width:${pc}%;background:${esc(ch(t.home))}"></div></div>${seasonSeries(s, g, t.away, t.home)}`;
    } else prev.innerHTML = '';
  };
  drawGrid(); refresh();

  if (regular) {
    const onTeams = () => {
      const t = cur();
      if (t.home && t.away && s.teams[t.home] && s.teams[t.away]) $('#m-conf', modal).checked = sameConf(s.teams, t.home, t.away);
      drawGrid(); refresh();
    };
    // A new first pitch is kept right away, no score needed (a new game's once it has its teams).
    $('#m-time', modal).onchange = e => {
      if (!e.target.value || !g.home || !g.away || $('#m-day', modal).value !== g.day || cur().home !== g.home) return;
      setFirstPitch(s, g, e.target.value); firstTime = e.target.value; changed({ progress: false }); toast(`First pitch: ${timeText(s, g)}.`);
    };
    $('#m-home', modal).onchange = onTeams; $('#m-away', modal).onchange = onTeams;
    for (const k of ['neutral', 'week', 'day']) $(`#m-${k}`, modal).onchange = refresh;
  }
  $('#m-addinn', modal).onclick = () => { readGrid(); n++; drawGrid(); };
  $('#m-delinn', modal).onclick = () => { readGrid(); if (n > 1) { n--; values.home.length = Math.min(values.home.length, n); values.away.length = Math.min(values.away.length, n); } drawGrid(); };
  $$('[data-x]', modal).forEach(b => (b.onclick = () => modal.close()));
  if ($('#m-back', modal)) $('#m-back', modal).onclick = () => openGame(g.id);
  modal.onclose = () => {
    modal.className = '';
    if (isNew && !isFinal(g) && (!g.home || !g.away)) deleteGame(s, g.id);
    ctx.render();
  };

  $('#m-sim', modal).onclick = () => {
    const t = cur();
    if (!t.home || !t.away || t.home === t.away) return toast('Pick two different teams first.', true);
    const res = simResult(s, { ...g, ...t });
    n = Math.max(res.homeLine.length, res.awayLine.length);
    values.away = res.awayLine.map(v => (v === null ? '' : v));
    values.home = res.homeLine.map(v => (v === null ? '' : v));
    Object.assign(values, { awayH: res.away.H, awayE: res.away.E, homeH: res.home.H, homeE: res.home.E });
    made = { res, key: JSON.stringify([t.home, t.away, res.homeLine, res.awayLine, res.away.H, res.away.E, res.home.H, res.home.E]) };
    source = 'sim'; autoHE = true;
    drawGrid(); refresh();
  };
  if ($('#m-clear', modal)) $('#m-clear', modal).onclick = () => { clearResult(g); modal.close(); changed(); toast('Result cleared.'); };
  if ($('#m-del', modal)) $('#m-del', modal).onclick = () => {
    if (!confirm('Delete this game from the schedule?')) return;
    deleteGame(s, g.id); isNew = false; modal.close(); changed();
  };

  const num = v => /^\d+$/.test(String(v).trim());
  // Check the grid; returns the line scores, or shows what's wrong.
  const readLines = () => {
    readGrid();
    const t = cur();
    if (!t.home || !t.away) return toast('Pick both teams.', true);
    if (t.home === t.away) return toast("A team can't play itself.", true);
    const away = values.away.slice(0, n), home = values.home.slice(0, n);
    while (away.length < n) away.push(''); while (home.length < n) home.push('');
    if (away.some(v => !num(v))) return toast('Fill in every inning for the away team (0 is fine).', true);
    if (home.slice(0, n - 1).some(v => !num(v))) return toast('Fill in every home inning; only the last one can be blank.', true);
    if (home[n - 1] !== '' && !num(home[n - 1])) return toast('Runs must be whole numbers.', true);
    for (const k of ['awayH', 'awayE', 'homeH', 'homeE']) if (values[k] !== '' && !num(values[k])) return toast('Hits and errors must be whole numbers.', true);
    const awayLine = away.map(Number), homeLine = home.map((v, i) => (i === n - 1 && v === '' ? null : Number(v)));
    const hr = sum(homeLine), ar = sum(awayLine);
    if (hr === ar) return toast("Games can't end tied. Add an extra inning.", true);
    if (homeLine[n - 1] === null && hr <= ar) return toast('The home team only skips its last at-bat when it is already ahead.', true);
    return { t, homeLine, awayLine, hr, ar };
  };
  // The game behind the numbers: a full simulated game that ends in this line
  // score. Hits and errors left blank come from it; typed ones are matched.
  const build = (L, he) => lineResult(s, { ...g, ...L.t }, L.homeLine, L.awayLine, he);
  const typed = k => (values[k] === '' ? null : Number(values[k]));
  const keyOf = L => JSON.stringify([L.t.home, L.t.away, L.homeLine, L.awayLine, ...['awayH', 'awayE', 'homeH', 'homeE'].map(k => Number(values[k] || 0))]);
  const showHE = res => Object.assign(values, { awayH: res.away.H, awayE: res.away.E, homeH: res.home.H, homeE: res.home.E });
  $('#m-est', modal).onclick = () => {
    const L = readLines(); if (!L) return;
    const res = build(L, {});
    if (!res) return toast('That line score could not be played out.', true);
    showHE(res); made = { key: keyOf(L), res }; autoHE = true; drawGrid();
    toast('Hits and errors filled in. Change any of them before saving.');
  };

  $('#m-save', modal).onclick = () => {
    const L = readLines(); if (!L) return;
    const { t, homeLine, awayLine, hr, ar } = L;
    // The owner's rule: two games a day at the very most.
    if (regular) {
      const wk = Math.max(1, Math.min(regWeeksOf(s), Number($('#m-week', modal).value) || g.week)), dy = $('#m-day', modal).value;
      const full = [t.away, t.home].find(x => s.games.filter(o => o.id !== g.id && o.week === wk && o.day === dy && (o.home === x || o.away === x)).length >= MAX_PER_DAY);
      if (full) return toast(`${full} already has two games that ${DAY_NAMES[dy]}. Pick another day.`, true);
    }
    const blanks = ['awayH', 'awayE', 'homeH', 'homeE'].filter(k => values[k] === '').length;
    const want = { home: { H: typed('homeH'), E: typed('homeE') }, away: { H: typed('awayH'), E: typed('awayE') } };
    let box = null, note = '';
    if (!blanks && made?.key === keyOf(L)) box = made.res.box;
    else if (!blanks && g.box && was === keyOf(L)) box = g.box;
    else {
      const res = build(L, want);
      if (res) { box = res.box; if (!res.exact) note = ' Those hits and errors were not possible with that line score, so the closest ones were used.'; showHE(res); }
    }
    if (regular) {
      g.home = t.home; g.away = t.away; g.neutral = t.neutral; g.confGame = $('#m-conf', modal).checked;
      g.week = Math.max(1, Math.min(regWeeksOf(s), Number($('#m-week', modal).value) || g.week));
      // Keep the game's place in the day (a doubleheader's or tournament's
      // game order) unless it moved to another day.
      const day = $('#m-day', modal).value;
      if (day !== g.day) { g.day = day; g.order = DAY_ORDER[day]; }
      const at = $('#m-time', modal).value;
      if (at && at !== firstTime) setFirstPitch(s, g, at);
    }
    applyResult(g, {
      homeLine, awayLine, box,
      home: { R: hr, H: Number(values.homeH || 0), E: Number(values.homeE || 0) },
      away: { R: ar, H: Number(values.awayH || 0), E: Number(values.awayE || 0) },
      runRule: n < 7,
    }, source === 'sim' ? 'sim' : 'manual');
    if (blanks === 4 || (autoHE && source !== 'sim')) g.heEstimated = true; else delete g.heEstimated;
    isNew = false; modal.close(); changed(); toast(`Result saved${source === 'sim' ? '' : ' with a full box score to match'}.${note}`);
  };
  if (!modal.open) modal.showModal();
}

// Poll rankings show on regular-season and conference tournament games; NCAA
// games show only the regional hosts' national seeds.
const showsRank = type => type !== 'regional' && type !== 'super' && type !== 'mcws';

// ---------- scorecard ----------
// A player's ratings as squares on a scorecard: the better the rating, the
// farther around the bases (60s first, 70s second, 80s third, 90s score).
const PAPER = '#f3f8f3', PENCIL = '#1f2a44';
function rateSquare(label, v, look, title = '') {
  const b = v >= 90 ? 4 : v >= 80 ? 3 : v >= 70 ? 2 : v >= 60 ? 1 : 0, full = b === 4, at = ['60 104', '108 56', '60 8', '12 56', '60 104'];
  return `<div class="sc-rate"${title ? ` title="${esc(title)}"` : ''}><span class="l">${label}</span><svg viewBox="0 0 120 112" role="img" aria-label="${esc(label)} ${v}"><path d="M60 8 108 56 60 104 12 56Z" fill="${full ? esc(look.fill) : '#fff'}" stroke="#8fb59b" stroke-width="2.500"/>${b ? `<path d="M${at.slice(0, b + 1).join(' ')}${full ? 'Z' : ''}" fill="none" stroke="${esc(full ? look.trim : look.ink)}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>` : ''}<text x="60" y="70" text-anchor="middle" fill="${full ? look.on : PENCIL}">${v}</text></svg></div>`;
}
// The team's colors, kept readable on paper: `ink` draws the base paths.
function scoreLook(t) {
  const c = t?.color || '#0067a6', a = t?.altColor || '#ffffff', ink = [c, a].find(x => contrast(x, PAPER) >= 3) || PENCIL;
  return { fill: c, ink, trim: contrast(a, c) >= 1.6 && contrast(a, PAPER) >= 1.25 ? a : ink, on: readableOn(c, null) };
}
// Rows of squares for a player as he is today. Two-way players get a row each
// for pitching and hitting. `more` goes right after his overall: [[label, v]].
export function scoreRates(p, t, more = []) {
  const look = scoreLook(t), arm = isPitcher(p), two = isTwoWay(p), sq = (l, v, ti) => rateSquare(l, v, look, ti);
  const sides = bat => { const x = sideRatings(p, bat), of = bat ? 'pitchers' : 'hitters'; return sq('vs. lefties', x.L, `Overall against left-handed ${of}`) + sq('vs. righties', x.R, `Overall against right-handed ${of}`); };
  const first = sq('Overall', overall(p)) + more.map(([l, v]) => sq(l, v)).join(''), fld = p.fld === undefined ? '' : sq('Fielding', p.fld);
  const bats = () => sq('Contact', p.con) + sq('Power', p.pow) + sq('Eye', p.eye, 'Plate discipline') + sq('Speed', p.spd);
  const arms = () => sq('Stuff', p.stf, 'Strikeouts') + sq('Control', p.ctl, 'Walks') + sq('Movement', p.mov, 'Hits and home runs') + sq('Stamina', p.sta);
  const row = (h, x) => `${two ? `<h3 class="sc-h">${h}</h3>` : ''}<div class="sc-rates">${x}</div>`;
  return arm ? row('Pitching', first + arms() + (two ? '' : fld) + sides(false)) + (two ? row('Hitting', sq('Overall', Math.round(batOvr(p)), 'Contact, power, eye and speed together') + bats() + fld + sides(true)) : '') : row('', first + bats() + fld + sides(true));
}
export const SCORE_KEY = 'The better the rating, the farther around the bases: 60s reach first, 70s second, 80s third, and 90s score.';
// The blanks at the top of a scorecard, filled in by hand: [[label, html]].
export const scoreForm = l => `<dl class="sc-form">${l.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
