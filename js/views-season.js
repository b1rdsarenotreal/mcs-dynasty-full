// Season pages: home, schedule, standings, rankings and postseason.

import { ctx, S, app, modal, $, $$, esc, toast, changed, persist, cache, team, teamOptions, teamNames, confLogo, confLogoUrl, confHref, confColor, confInfo, gameCard, gameBoard, bindGameCards, teamBlock, teamBg, seriesStatus, favorite, openGame, resultText, DAY_NAMES, readableOn, teamInfo, logoImg, teamHref, plateBadge, wsShort } from './ui.js?v=20261228081344';
import { isFinal, winnerOf, records, rpi, rating, indexName, usesNpi, NPI_DIALS, confStandings, conferences, regSeasonChamp, regSeasonChamps, TIEBREAKERS, quadrants, quadCuts, isIndependent, INDEPENDENT } from './standings.js?v=20261228081344';
import { latestPoll, generatePoll, pollRankMap, pollSizeOf, VOTER_PANEL, voterStyle, votersOf, addRandomVoter, removeVoter } from './polls.js?v=20261228081344';
import { ovr } from './sim.js?v=20261228081344';
import { simGames, addGame, weekName } from './league.js?v=20261228081344';
import { CONF_FORMATS, confFormatName, confKind, isCustomFormat, customPlan, customBracketOf } from './postseason.js?v=20261228081344';
import { poolStandings, DAYS as CB_DAYS, condState as cbCondState } from './custom-bracket.js?v=20261228081344';
import { wsLogo, hasWsLogo } from './ws-logo.js?v=20261228081344';
import { COMMITTEE_TIERS, COMMITTEE_SHORT, committeeSheet, compareTeams, mcwsVenue, postWeeks, regWeeksOf, ncaaConfig, hasSupers, fieldSize, playInCount, playInTeams, wsTeams, formatSummary, shownSeed, postseasonBonus, defaultConfTourneySize, confTourneySeeds, reseedConfTourney, proposeField, lockField, gameVenue, pods, nodeTeams, nodeNeeded, allEvents, runnerUp, committeeOrder, autoBids, refLabel, setConfFormat, ensureLayout, confHost, setConfHost, mcwsHistory, selectionBoard, placeTeam, fillField, bracketology, BRACKETOLOGY_FROM_WEEK } from './postseason.js?v=20261228081344';
import { resumes, comparePanel, committeeSays, sideBySide } from './compare.js?v=20261228081344';
import { fmtPct, hashStr } from './util.js?v=20261228081344';
import { DAY_ORDER, CONF_WEEKENDS, applyConfWeekend } from './schedule.js?v=20261228081344';
import { byFirstPitch, gameDate, zoneText } from './times.js?v=20261228081344';
import { baseMark } from './boxscore.js?v=20261228081344';
import { wsAwardsSection } from './views-awards.js?v=20261228081344';

// " at Easton Stadium, Los Angeles, Calif." for a host school with a home field.
const atField = (s, school) => { const t = s.teams[school]; const f = [t?.stadium, t?.city].filter(Boolean).join(', '); return f ? ` at ${esc(f)}` : ''; };

const ui = { week: null, day: null, schedFilter: 'all', pollWeek: null, rankTab: 'poll', postTab: null, editPoll: null, voter: null, pod: null, cmp: { held: [], hover: null }, fieldUndo: [] };
export function resetSeasonUi() { ui.week = null; ui.day = null; ui.pollWeek = null; ui.postTab = null; ui.editPoll = null; ui.cmp = { held: [], hover: null }; ui.fieldUndo = []; }

const PHASE_TEXT = { regular: 'Regular season', conf: 'Conference tournaments', selection: 'Selection', regionals: 'NCAA Regionals', supers: 'Super Regionals', mcws: "Men's College Softball World Series", complete: 'Season complete' };

function nextGame(s) {
  return s.games.filter(g => !isFinal(g)).sort((a, b) => a.week - b.week || a.order - b.order || a.id - b.id)[0] || null;
}

function simAndReport(filter, what, opts = {}) {
  const s = S();
  const n = simGames(s, filter, opts);
  changed();
  toast(n ? `${n} game${n === 1 ? '' : 's'} simulated${what ? ' ' + what : ''}.` : 'Nothing left to simulate there.');
}

// ---------- Home ----------

export function renderHome() {
  const s = S(), recs = cache.recs(), poll = latestPoll(s);
  const total = s.games.length, done = s.games.filter(isFinal).length;
  const nx = nextGame(s);
  const best = Object.keys(s.teams).sort((a, b) => (recs[b].w - recs[b].l) - (recs[a].w - recs[a].l) || recs[b].w - recs[a].w)[0];
  const champ = s.post?.champion;
  const ct = champ ? teamInfo(champ) : null;
  const recent = s.games.filter(isFinal).sort((a, b) => b.week - a.week || b.order - a.order || b.id - a.id).slice(0, 8);
  const leaders = Object.keys(ctx.league.conferences).filter(c => !isIndependent(c) && Object.values(s.teams).some(t => t.conference === c)).map(c => {
    const st = confStandings(s, c, recs);
    return { c, top: st[0] };
  });
  app.innerHTML = `
    <div class="section-head"><h1>${s.year} Season</h1><span class="muted">${PHASE_TEXT[s.phase]}${nx ? ` · next: ${weekName(nx.week, s)}, ${DAY_NAMES[nx.day] || nx.day}` : ''}</span></div>
    ${champ ? `<div class="banner" style="background:linear-gradient(120deg, ${esc(ct.color)}, #15171c)">${wsLogo(s, { size: 104, year: true, on: 'sticker', label: false }) || '<span class="trophy">🏆</span>'}<div><div class="small" style="opacity:.8">${s.year} National Champion</div><div class="big">${esc(champ)}</div><div class="small" style="opacity:.8">Beat ${esc(s.post.runnerUp)} in the ${esc(s.settings.mcwsName)} Championship Series · ${recs[champ].w}-${recs[champ].l}</div></div></div><div style="height:16px"></div>` : ''}
    <div class="kpis">
      <div class="kpi"><div class="v">${done}<span class="muted" style="font-size:16px"> / ${total}</span></div><div class="l">Games final</div></div>
      <div class="kpi"><div class="v">${poll?.ranks[0] ? team(poll.ranks[0].team, { rank: false, size: 22 }) : '—'}</div><div class="l">No. 1 ${poll ? (poll.week === 'final' ? '(final poll)' : poll.week === 0 ? '(preseason)' : `(week ${poll.week} poll)`) : ''}</div></div>
      <div class="kpi"><div class="v">${best ? team(best, { rank: false, size: 22 }) : '—'}</div><div class="l">Best record ${best ? `(${recs[best].w}-${recs[best].l})` : ''}</div></div>
      <div class="kpi"><div class="v">${PHASE_TEXT[s.phase]}</div><div class="l">Phase</div></div>
    </div>
    ${nx ? `<div class="card"><div class="row"><div><h2 style="margin:0">Up next: ${weekName(nx.week, s)} · ${DAY_NAMES[nx.day] || nx.day}, ${gameDate(s, nx)}</h2>
      <div class="muted small">${(n => `${n} game${n === 1 ? '' : 's'}`)(s.games.filter(g => g.week === nx.week && g.day === nx.day && !isFinal(g)).length)} that day</div></div><span class="spacer"></span>
      <a class="btn" href="#/schedule">Open schedule</a>
      <button class="btn" id="h-day">🎲 Sim next day</button>
      <button class="btn primary" id="h-week">🎲 Sim ${weekName(nx.week, s)}</button></div></div>`
      : s.phase === 'complete' && ctx.league.viewYear === ctx.league.currentYear ? `<div class="card"><div class="row"><div><h2 style="margin:0">On to the ${s.year + 1} offseason</h2><div class="muted small">Add teams and conferences, realign, and update coaches before the new schedule is built.</div></div><span class="spacer"></span><a class="btn primary" href="#/offseason">Open the offseason</a></div></div>`
      : s.phase === 'selection' ? `<div class="card"><div class="row"><h2 style="margin:0">The NCAA field is ready to announce</h2><span class="spacer"></span><a class="btn primary" href="#/postseason">Review the field</a></div></div>` : ''}
    <div class="grid" style="margin-top:16px">
      <div class="card"><h2>${poll ? (poll.week === 'final' ? 'Final poll' : poll.week === 0 ? 'Preseason poll' : `Week ${poll.week} poll`) : 'Poll'}</h2>
        <table><tbody>${(poll?.ranks || []).slice(0, 10).map((x, i) => `<tr><td class="num" style="width:28px">${i + 1}</td><td>${team(x.team, { rank: false })}</td><td class="num muted">${esc(x.record)}</td></tr>`).join('')}</tbody></table>
        <p class="small"><a href="#/rankings">Full Top 15 and ${indexName(s)} →</a></p></div>
      <div class="card"><h2>Conference leaders</h2>
        <table><tbody>${leaders.map(({ c, top }) => `<tr><td style="width:30px"><a href="${confHref(c)}">${confLogo(c, 22)}</a></td><td>${top ? team(top.team) : '—'}</td><td class="num muted">${top ? `${top.cw}-${top.cl}` : ''}</td></tr>`).join('')}</tbody></table>
        <p class="small"><a href="#/standings">Standings →</a></p></div>
      <div class="card"><h2>Latest results</h2>
        ${recent.length ? `<div class="mini-scores">${recent.map(g => miniScore(g, s)).join('')}</div>` : '<p class="muted">No games played yet.</p>'}</div>
    </div>`;
  $$('[data-open]').forEach(r => (r.onclick = () => openGame(Number(r.dataset.open))));
  if ($('#h-day')) $('#h-day').onclick = () => simAndReport(g => g.week === nx.week && g.day === nx.day, `on ${DAY_NAMES[nx.day] || nx.day}`);
  if ($('#h-week')) $('#h-week').onclick = () => simAndReport(g => g.week === nx.week, `in ${weekName(nx.week, s)}`);
}

// Standings for the week's early-season tournaments, in a panel that starts
// closed. Order: wins, then fewest losses, head-to-head between two tied
// teams, run differential, runs allowed. The leader is marked as champion once
// every game of the event is final.
function tourneyStandings(s, weekGames) {
  const ids = [...new Set(weekGames.filter(g => g.tourney).map(g => g.tourney))];
  if (!ids.length) return '';
  // Poll ranks as they stood when the tournament was played (as on the game boxes).
  const weekRanks = cache.ranksAt(weekGames.find(g => g.tourney).week);
  const tables = ids.map(id => {
    const gs = weekGames.filter(g => g.tourney === id);
    const host = gs.find(g => !g.neutral)?.home || gs[0].site || gs[0].home, big = gs[0].showcase, v = big && gameVenue(s, gs[0]);
    const rows = {};
    for (const t of new Set(gs.flatMap(g => [g.home, g.away]))) rows[t] = { t, w: 0, l: 0, rs: 0, ra: 0 };
    for (const g of gs.filter(isFinal)) {
      const w = winnerOf(g), l = w === g.home ? g.away : g.home;
      rows[w].w++; rows[l].l++;
      rows[g.home].rs += g.homeR; rows[g.home].ra += g.awayR; rows[g.away].rs += g.awayR; rows[g.away].ra += g.homeR;
    }
    const h2h = (a, b) => { const l = gs.filter(x => isFinal(x) && [x.home, x.away].includes(a) && [x.home, x.away].includes(b)); return l.length - 2 * l.filter(x => winnerOf(x) === a).length; };
    const pct = x => x.w / (x.w + x.l || 1);
    const list = Object.values(rows).sort((a, b) => pct(b) - pct(a) || b.w - a.w || a.l - b.l).sort((a, b) => {
      if (a.w !== b.w || a.l !== b.l) return 0;
      const tied = Object.values(rows).filter(x => x.w === a.w && x.l === a.l).length;
      return (tied === 2 ? h2h(a.t, b.t) : 0) || (b.rs - b.ra) - (a.rs - a.ra) || a.ra - b.ra || a.t.localeCompare(b.t);
    });
    const each = Object.keys(rows).map(t => gs.filter(g => g.home === t || g.away === t).length), perTeam = Math.min(...each) === Math.max(...each) ? `${each[0]}` : `${Math.min(...each)} to ${Math.max(...each)}`;
    const done = gs.every(isFinal), played = gs.filter(isFinal).length;
    return `<div class="tst"><div class="row tst-head"><b>${esc(gs[0].label)}</b><span class="spacer"></span><span class="muted small">${done ? `Best record: ${esc(list[0].t)}` : `${played} of ${gs.length} games played`}</span></div>
      <div class="muted small" style="margin-bottom:4px">${big ? `Neutral site: ${esc([v.stadium, v.city].filter(Boolean).join(', '))} · ${Object.keys(rows).length} teams, ${Math.round(gs.length * 2 / Object.keys(rows).length)} games each` : `Hosted by ${esc(host)}${atField(S(), host)} · ${Object.keys(rows).length} teams, ${perTeam} games each`}</div>
      <table class="tst-table"><thead><tr><th></th><th>Team</th><th class="num">W-L</th><th class="num">RS</th><th class="num">RA</th><th class="num">Diff</th></tr></thead>
      <tbody>${list.map((x, i) => `<tr class="${done && i === 0 ? 'tst-champ' : ''}"><td class="num muted">${i + 1}</td><td>${team(x.t, { size: 16, ranks: weekRanks })}</td><td class="num"><b>${x.w}-${x.l}</b></td><td class="num">${x.rs}</td><td class="num">${x.ra}</td><td class="num ${x.rs - x.ra > 0 ? 'good' : x.rs - x.ra < 0 ? 'bad' : ''}">${x.rs - x.ra > 0 ? '+' : ''}${x.rs - x.ra}</td></tr>`).join('')}</tbody></table></div>`;
  });
  return `<details class="card tstand"${ui.tstandOpen ? ' open' : ''}><summary><b>Tournament standings</b> <span class="muted small">${ids.length} event${ids.length === 1 ? '' : 's'} this week</span></summary>
    <div class="tst-grid">${tables.join('')}</div>
    <p class="small muted" style="margin:10px 0 0">Ordered by winning percentage. Ties: head-to-head when two teams are tied, then run differential, then fewest runs allowed. Tournament games count in the standings, RPI and polls like any non-conference game.</p></details>`;
}

// One finished game as a compact scoreboard row: logos, abbreviations,
// runs, with the winner in bold.
function miniScore(g, s) {
  const w = winnerOf(g);
  const side = (t, r) => { const info = teamInfo(t); return `<span class="ms-team ${w === t ? 'is-win' : ''}">${logoImg(info, 20)}<span class="ms-abbr" title="${esc(t)}">${esc(info?.abbr || t)}</span><b class="ms-r">${r}</b></span>`; };
  const inn = Math.max(g.homeLine.length, g.awayLine.length);
  return `<button type="button" class="mini-score" data-open="${g.id}" title="${esc(resultText(g))}">${side(g.away, g.awayR)}${side(g.home, g.homeR)}<span class="ms-when">${esc(weekName(g.week, s).replace('Week ', 'Wk '))} ${esc(g.day)}${inn !== 7 ? ` · F/${inn}` : ''}</span></button>`;
}

// ---------- Schedule ----------

function weeksOf(s) { return [...new Set(s.games.map(g => g.week))].sort((a, b) => a - b); }

const dayIndex = (d, type) => DAY_ORDER[d] + (['regional', 'super', 'mcws'].includes(type) && ['Mon', 'Tue', 'Wed'].includes(d) ? 7 : 0);

// A week's game days in order: { day, games, wait, maybe }. In the postseason
// that includes days whose matchups aren't set yet (`wait` games, or `maybe`
// games that are only played if necessary).
function weekDays(s, week, games) {
  const type = games.find(g => g.type !== 'regular')?.type;
  const days = {};
  const at = d => (days[d] ||= { day: d, games: [], wait: 0, maybe: 0 });
  for (const g of games) at(g.day).games.push(g);
  if (type) {
    const ids = new Set(games.map(g => g.event));
    for (const ev of allEvents(s)) if (ids.has(ev.id) && !ev.champion) for (const n of ev.nodes) {
      if (n.gameId || n.winner || !(n.day in DAY_ORDER)) continue;
      if (!n.cond) at(n.day).wait++;
      else if (ev.kind !== 'custom' || cbCondState(ev, n) !== 'no') at(n.day).maybe++;
    }
  }
  return Object.values(days).sort((a, b) => dayIndex(a.day, type) - dayIndex(b.day, type));
}

// The week as an infield. The last four days are the bases, ending at home
// plate. A fifth day is the on-deck circle, a sixth the pitching rubber and a
// seventh the other on-deck circle; those only appear in weeks that need them.
function infield(days, picked, { count, left, leftNote }) {
  const X = days.length, skip = Math.max(0, 4 - X), extra = Math.max(0, X - 4);
  const SPOTS = ['first', 'second', 'third', 'home'], CORNER = [[316, 180], [170, 34], [24, 180], [170, 326]];
  const spots = [...[[], ['deck'], ['deck', 'mound'], ['deck', 'deck2', 'mound']][Math.min(3, extra)], ...SPOTS.slice(skip)];
  const shown = days.slice(-spots.length);
  const isDone = d => d.games.length > 0 && !d.wait && d.games.every(isFinal);
  const SHAPE = { deck: '<circle cx="34" cy="34" r="27"/>', mound: '<rect x="2" y="25" width="64" height="18" rx="4"/>', home: '<path d="M8 8H60V34L34 62 8 34Z"/>', base: '<path d="M34 4 64 34 34 64 4 34Z"/>' };
  const RING = { deck: '<circle cx="34" cy="34" r="35"/>', mound: '<rect x="-6" y="17" width="80" height="34" rx="9"/>', home: '<path d="M-2 -2H70V38L34 75 -2 38Z"/>', base: '<path d="M34 -9 77 34 34 77 -9 34Z"/>' };
  const kind = k => (k.startsWith('deck') ? 'deck' : k === 'mound' || k === 'home' ? k : 'base');
  const stops = shown.map((d, i) => {
    const k = spots[i], done = isDone(d), n = count(d), sure = d.games.length + d.wait;
    const note = done ? `${n} final` : !sure ? 'if needed' : `${n} game${n === 1 ? '' : 's'}`;
    return `<button type="button" class="if-stop if-${k}${done ? ' done' : ''}${d.day === picked ? ' on' : ''}" data-day="${d.day}" aria-pressed="${d.day === picked}">
      <svg viewBox="0 0 68 68" aria-hidden="true"><g class="if-ring">${RING[kind(k)]}</g><g class="if-shape">${SHAPE[kind(k)]}</g>${done ? `<path class="if-tick" d="${k === 'mound' ? 'M28 34l4 4 8-8' : 'M24 34l7 7 13-14'}"/>` : ''}</svg>
      <span class="if-lab"><b><span class="if-full">${esc(DAY_NAMES[d.day] || d.day)}</span><span class="if-abbr">${esc(d.day)}</span></b><small>${note}</small></span></button>`;
  });
  const unused = SPOTS.slice(0, skip).map(k => `<span class="if-stop if-${k} if-none" aria-hidden="true"><svg viewBox="0 0 68 68"><g class="if-shape">${SHAPE.base}</g></svg><span class="if-lab"><small>No games</small></span></span>`);
  // The basepath fills in as days are finished.
  const path = [[170, 326], ...CORNER.slice(0, skip)];
  const bases = shown.slice(-(4 - skip));
  let run = 0; while (run < bases.length && isDone(bases[run])) run++;
  const pts = run ? [...path, ...CORNER.slice(skip, skip + run)] : [];
  const mound = spots.includes('mound');
  return `<div class="infield${mound ? ' has-mound' : ''}" role="group" aria-label="Game days">
    <svg class="if-dirt" viewBox="0 0 340 370" aria-hidden="true"><path class="if-grass" d="M170 34 316 180 170 326 24 180Z"/>${mound ? '<circle class="if-hill" cx="170" cy="198" r="44"/>' : ''}${pts.length ? `<polyline points="${pts.map(p => p.join(',')).join(' ')}"/>` : ''}</svg>
    <div class="if-left"><b>${left}</b><span>${leftNote}</span></div>${unused.join('')}${stops.join('')}</div>`;
}

// Cards or the list: this device's choice, kept for next time.
const VIEW_KEY = 'mcs-dynasty-full-schedule-view';
let schedView = 'cards';
try { if (localStorage.getItem(VIEW_KEY) === 'list') schedView = 'list'; } catch { /* no storage */ }
const VIEW_ICON = { cards: '<path d="M9 1 17 9 9 17 1 9Z"/>', list: '<path d="M2 4H16M2 9H16M2 14H16"/>' };
const viewSwitch = () => `<div class="vsw" role="group" aria-label="How to show the games">${[['cards', 'Cards'], ['list', 'List']].map(([v, l]) => `<button type="button" data-view="${v}" aria-pressed="${schedView === v}"><svg viewBox="0 0 18 18" aria-hidden="true">${VIEW_ICON[v]}</svg>${l}</button>`).join('')}</div>`;

export function renderSchedule() {
  const s = S();
  const weeks = weeksOf(s);
  if (ui.week === null || !weeks.includes(ui.week)) { ui.week = nextGame(s)?.week ?? weeks[weeks.length - 1] ?? 1; ui.day = null; }
  // Within a day, by first pitch, earliest first.
  const pitch = byFirstPitch(s);
  // Games at the same time mix conferences like a real scoreboard. The sort key comes
  // from the series (or the game), so a weekend series keeps its spot
  // Friday through Sunday and the order stays the same between visits.
  const mixKey = g => hashStr(`${s.year}|${g.series || 'g' + g.id}`);
  // Postseason days mix the same way: each event's games keep their order
  // (Game 1 before Game 2), but the events are shuffled together, so the
  // day's first games from every tournament come first in a mixed order,
  // then the next ones, and so on.
  const week = s.games.filter(g => g.week === ui.week);
  const post = week.filter(g => g.type !== 'regular');
  const dayKey = g => dayIndex(g.day, g.type);
  const slot = {};
  const byEventDay = {};
  for (const g of post) (byEventDay[`${g.event || g.type}|${g.day}`] ||= []).push(g);
  for (const list of Object.values(byEventDay)) list.sort((a, b) => a.order - b.order || a.id - b.id).forEach((g, i) => { slot[g.id] = i; });
  const postKey = g => hashStr(`${s.year}|${g.event || g.type}|${g.day}|${slot[g.id]}`);
  const games = week.sort((a, b) => {
    if (a.type === 'regular' && b.type === 'regular') return dayKey(a) - dayKey(b) || pitch(a, b) || mixKey(a) - mixKey(b) || a.order - b.order || a.id - b.id;
    if (a.type !== 'regular' && b.type !== 'regular') return dayKey(a) - dayKey(b) || pitch(a, b) || slot[a.id] - slot[b.id] || postKey(a) - postKey(b) || a.id - b.id;
    return a.order - b.order || a.id - b.id;
  });
  const unplayed = games.filter(g => !isFinal(g));
  const days = weekDays(s, ui.week, games);
  const firstOpenDay = unplayed[0]?.day;
  // The day on screen: the one picked, or the next one to play.
  if (!days.some(d => d.day === ui.day)) ui.day = firstOpenDay ?? days[days.length - 1]?.day ?? null;
  const today = days.find(d => d.day === ui.day) || { games: [], wait: 0, maybe: 0 };
  // Filter (All games unless the commissioner picks another; the sim buttons
  // still cover the whole week). A game counts as ranked if either team was
  // ranked in the poll in effect when it was played (the latest poll if not).
  const confs = conferences(s);
  if (Object.values(s.teams).some(t => isIndependent(t.conference))) confs.push(INDEPENDENT);
  if (ui.schedFilter !== 'all' && !['ranked', 'top'].includes(ui.schedFilter) && !confs.includes(ui.schedFilter.replace(/^conf:/, ''))) ui.schedFilter = 'all';
  const rankedIn = g => { const r = isFinal(g) ? cache.ranksAt(g.week) : cache.ranks(); return [g.home, g.away].filter(t => r[t]).length; };
  const sf = ui.schedFilter, filtering = sf !== 'all';
  const keep = sf === 'ranked' ? g => rankedIn(g) >= 1 : sf === 'top' ? g => rankedIn(g) === 2
    : sf.startsWith('conf:') ? (c => g => s.teams[g.home]?.conference === c || s.teams[g.away]?.conference === c)(sf.slice(5)) : () => true;
  const shown = games.filter(g => g.day === ui.day && keep(g));
  const filterName = sf === 'ranked' ? 'ranked-team' : sf === 'top' ? 'ranked vs. ranked' : sf.startsWith('conf:') ? sf.slice(5) : '';
  const fchip = (v, label, extra = '') => `<button type="button" class="fchip ${sf === v ? 'active' : ''}" data-sf="${esc(v)}" aria-pressed="${sf === v}"${extra}>${label}</button>`;
  const filterBar = `<div class="sched-filter" role="group" aria-label="Filter games">
      ${fchip('all', 'All games')}${fchip('ranked', 'Ranked teams', ' title="Games with at least one ranked team"')}${fchip('top', 'Ranked vs. ranked', ' title="Both teams ranked"')}
      <span class="fsep" aria-hidden="true"></span>
      ${confs.map(c => fchip(`conf:${c}`, `${confLogo(c, 16)}<span>${esc(confInfo(c).abbr || c)}</span>`, ` title="Games with a ${esc(c)} team"`)).join('')}
    </div>`;
  const isDone = w => s.games.filter(g => g.week === w).every(isFinal);
  const finals = s.games.filter(isFinal).length;
  const regLeft = s.games.filter(g => g.type === 'regular' && !isFinal(g)).length;
  const R = regWeeksOf(s), dayName = DAY_NAMES[ui.day] || esc(ui.day || '');
  const post0 = week.some(g => g.type !== 'regular');
  const openDays = days.filter(d => d.wait || d.games.some(g => !isFinal(g))).length;
  const wkBtn = w => { const name = w > R ? weekName(w, s) : `Week ${w}`;
    return `<button type="button" class="wk ${w === ui.week ? 'active' : ''} ${isDone(w) ? 'done' : ''}" data-week="${w}" aria-pressed="${w === ui.week}" aria-label="${esc(name)}${isDone(w) ? ', finished' : ''}" title="${esc(name)}"><span class="wk-d"><i></i><b>${w > R ? '' : w}</b></span>${w > R ? `<span>${esc(name)}</span>` : ''}</button>`; };
  const regW = weeks.filter(w => w <= R), postW = weeks.filter(w => w > R);
  // Once the day is final, a base to press for the next one (or next week).
  const later = days[days.indexOf(today) + 1], nextWeek = weeks.find(w => w > ui.week);
  const dayDone = today.games.length > 0 && !today.wait && today.games.every(isFinal);
  const go = !dayDone ? null : later ? { day: later.day, label: DAY_NAMES[later.day] || later.day } : nextWeek ? { week: nextWeek, label: weekName(nextWeek, s) } : s.phase === 'selection' ? { href: '#/postseason', label: 'Selection' } : null;
  const nextBase = go ? `<button type="button" class="nx" data-next><span>Next<b>${esc(go.label)}</b></span><svg viewBox="0 0 100 100" aria-hidden="true"><path class="nx-b" d="M50 5 95 50 50 95 5 50Z"/><path class="nx-a" d="M34 50H65M53 37 66 50 53 63"/></svg></button>` : '';
  const waiting = today.wait || today.maybe;
  const empty = filtering && today.games.length ? `No ${esc(filterName)} games on ${dayName}. <button class="btn sm" id="sf-clear">Show all games</button>`
    : waiting ? `${dayName}'s matchups are set once the games before it are final.${today.wait ? '' : ' It is only played if necessary.'}` : 'No games this week.';
  app.innerHTML = `
    <section class="sch-hero">
      <div class="sch-lead">
        <div class="sch-kick">${s.year} schedule<span>${finals} of ${s.games.length} games final</span></div>
        <h1>${esc(weekName(ui.week, s))}</h1>
        <div class="wks" role="group" aria-label="Week">${regW.map(wkBtn).join('')}</div>
        ${postW.length ? `<div class="wks wks-post" role="group" aria-label="Postseason">${postW.map(wkBtn).join('')}</div>` : ''}
        <div class="sch-acts">
          ${firstOpenDay ? `<button class="btn primary" id="w-day">🎲 Sim ${DAY_NAMES[firstOpenDay] || firstOpenDay}</button>` : ''}
          ${unplayed.length ? `<button class="btn" id="w-sim">🎲 Sim week${post0 ? '' : ` (${unplayed.length})`}</button>` : ''}
          ${regLeft && ui.week <= R ? `<button class="btn" id="w-rest">Sim rest of regular season (${regLeft})</button>` : ''}
          ${ui.week <= R ? '<button class="btn" id="w-add">+ Add game</button>' : ''}
        </div>
      </div>
      ${days.length ? infield(days, ui.day, { count: d => (filtering ? d.games.filter(keep).length : d.games.length + d.wait),
        ...(post0 ? { left: openDays, leftNote: openDays === 1 ? 'day to play' : 'days to play' } : { left: unplayed.length, leftNote: unplayed.length === 1 ? 'game to play' : 'games to play' }) }) : ''}
    </section>
    ${filterBar}
    ${tourneyStandings(s, games)}
    ${ui.day ? `<div class="day-row"><h2 class="day-head">${dayName}${today.games[0] ? `, ${gameDate(s, today.games[0])}` : ''} <span class="muted small">${filtering ? `${shown.length} of ${today.games.length} games` : `${today.games.length + today.wait} game${today.games.length + today.wait === 1 ? '' : 's'}`}${today.games[0] ? ` · times in your time zone (${esc(zoneText(s, today.games[0]))})` : ''}</span></h2><div class="day-side">${nextBase}${viewSwitch()}</div></div>` : ''}
    ${shown.length ? (schedView === 'list' ? gameBoard(shown) : `<div class="games">${shown.map(gameCard).join('')}</div>`) : `<div class="empty">${empty}</div>`}
    ${nextBase && shown.length > 3 ? `<div class="nx-end">${nextBase}</div>` : ''}
    <p class="small muted" style="margin-top:16px">Pick a day on the diamond. Click a game to enter its line score by inning or simulate it. Percentages are pre-game win chances from the teams' OFF, PIT and DEF ratings and the day's starting pitchers (Friday aces, Saturday and Sunday starters, midweek arms). Rotation order and starters can be changed in the game editor. Records show the conference record in parentheses.</p>`;
  $$('[data-week]').forEach(b => (b.onclick = () => { ui.week = Number(b.dataset.week); ui.day = null; renderSchedule(); }));
  $$('[data-day]').forEach(b => (b.onclick = () => { ui.day = b.dataset.day; renderSchedule(); $(`[data-day="${ui.day}"]`)?.focus({ preventScroll: true }); }));
  $$('[data-next]').forEach(b => (b.onclick = () => {
    if (go.href) { location.hash = go.href; return; }
    if (go.week) { ui.week = go.week; ui.day = null; } else ui.day = go.day;
    renderSchedule(); window.scrollTo(0, 0);
  }));
  $$('[data-view]').forEach(b => (b.onclick = () => {
    schedView = b.dataset.view; try { localStorage.setItem(VIEW_KEY, schedView); } catch { /* no storage */ }
    renderSchedule(); $(`[data-view="${schedView}"]`)?.focus({ preventScroll: true });
  }));
  $$('[data-sf]').forEach(b => (b.onclick = () => { ui.schedFilter = b.dataset.sf; renderSchedule(); }));
  const tsd = $('details.tstand'); if (tsd) tsd.ontoggle = () => { ui.tstandOpen = tsd.open; };
  if ($('#sf-clear')) $('#sf-clear').onclick = () => { ui.schedFilter = 'all'; renderSchedule(); };
  bindGameCards();
  if ($('#w-day')) $('#w-day').onclick = () => { ui.day = firstOpenDay; simAndReport(g => g.week === ui.week && g.day === firstOpenDay, `on ${DAY_NAMES[firstOpenDay] || firstOpenDay}`); };
  if ($('#w-sim')) $('#w-sim').onclick = () => { ui.day = null; simAndReport(g => g.week === ui.week, `in ${weekName(ui.week, s)}`); };
  if ($('#w-rest')) $('#w-rest').onclick = () => {
    if (!confirm(`Simulate all ${regLeft} remaining regular-season games? Every result stays editable.`)) return;
    simAndReport(g => g.type === 'regular', 'in the regular season');
  };
  if ($('#w-add')) $('#w-add').onclick = () => {
    const g = addGame(s, { week: ui.week, day: 'Tue' });
    ui.day = 'Tue';
    openGame(g.id, { isNew: true });
  };
}

// ---------- Standings ----------

const strk = v => v ? `<span class="${v[0] === 'W' ? 'good' : 'bad'}">${esc(v)}</span>` : '';
// Standings: every conference at once (a panel each), or one conference with
// the full table and the race (#/standings/<conference>).
export function renderStandings(arg = '') {
  const s = S(), recs = cache.recs(), r = rating(s);
  const regRecs = records(s, g => g.type === 'regular');
  const confs = Object.keys(ctx.league.conferences).filter(c => !isIndependent(c) && Object.values(s.teams).some(t => t.conference === c));
  const solo = confs.includes(arg) ? arg : null;
  // Independents: no conference record, so they're listed by overall record.
  const indep = Object.values(s.teams).filter(t => isIndependent(t.conference)).map(t => t.school)
    .sort((a, b) => (recs[b].w / Math.max(1, recs[b].w + recs[b].l)) - (recs[a].w / Math.max(1, recs[a].w + recs[a].l)) || (r[a]?.rank ?? 999) - (r[b]?.rank ?? 999));
  const indepCard = indep.length && !solo ? `<div class="card st-panel"><div class="st-band" style="--cc:#3a414c;color:#fff"><a href="${confHref(INDEPENDENT)}">${confLogo(INDEPENDENT, 34)}</a><h2><a href="${confHref(INDEPENDENT)}">Independents</a></h2></div>
      <div class="table-wrap"><table><thead><tr><th></th><th>Team</th><th class="num">Overall</th><th class="num">${indexName(s)}</th><th class="num">Home</th><th class="num">Away</th><th class="num">Strk</th></tr></thead>
        <tbody>${indep.map((t, i) => `<tr><td class="num muted">${i + 1}</td><td>${team(t)}</td><td class="num"><b>${recs[t].w}-${recs[t].l}</b></td><td class="num">${r[t]?.rank ?? '—'}</td><td class="num">${recs[t].hw}-${recs[t].hl}</td><td class="num">${recs[t].aw}-${recs[t].al}</td><td class="num">${strk(recs[t].streak)}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  // Regular-season conference games still to play, per team.
  const left = {};
  for (const g of s.games) if (g.type === 'regular' && g.confGame && !isFinal(g)) for (const t of [g.home, g.away]) left[t] = (left[t] || 0) + 1;
  const lastN = (t, n) => (recs[t].results || []).slice(-n);
  const l10 = t => { const x = lastN(t, 10); return `${x.filter(v => v === 'W').length}-${x.filter(v => v === 'L').length}`; };
// Last five as diamonds: filled for a win, empty for a loss, newest on the
  // right, with wins in a row joined. Hovering shows the scores and opponents.
  const byTeam = {};
  for (const g of s.games.filter(isFinal).sort((a, b) => a.week - b.week || a.order - b.order || a.id - b.id)) for (const t of [g.home, g.away]) (byTeam[t] ||= []).push(g);
  const last5 = t => (byTeam[t] || []).slice(-5);
  // `step`: space per game; `d`: half a diamond's width.
  const diamonds = (t, step, d) => { const l = last5(t).map(g => winnerOf(g) === t), x = i => step * (i + .5), h = d * 2 + 4, y = h / 2, info = teamInfo(t);
    const light = c => !/^#[0-9a-f]{6}$/i.test(c || '') || readableOn(c) !== '#ffffff';
    const color = !light(info?.color) ? info.color : !light(info?.altColor) ? info.altColor : null;
    return `<svg class="st-form" width="${step * 5}" height="${h}" viewBox="0 0 ${step * 5} ${h}" aria-hidden="true"${color ? ` style="--tc:${esc(color)}"` : ''}>${l.map((w, i) => (w && l[i - 1] ? `<path class="run" d="M${x(i - 1)} ${y}H${x(i)}"/>` : '')).join('')}${l.map((w, i) => `<path class="${w ? 'w' : 'l'}" d="M${x(i)} ${y - d}l${d} ${d}-${d} ${d}-${d}-${d}z"/>`).join('')}</svg>`; };
  const l5Game = (t, g) => { const home = g.home === t, opp = home ? g.away : g.home;
    return { won: winnerOf(g) === t, opp, score: home ? `${g.homeR}-${g.awayR}` : `${g.awayR}-${g.homeR}`, at: (g.site || (g.neutral ? null : g.home)) === opp ? 'at' : 'vs.' }; };
  const form = t => { const l = last5(t).map(g => l5Game(t, g));
    return l.length ? `<button type="button" class="st-l5" data-l5="${esc(t)}" aria-label="Last five, oldest first: ${esc(l.map(x => `${x.won ? 'won' : 'lost'} ${x.score} ${x.at} ${x.opp}`).join(', '))}">${diamonds(t, 21, 7)}</button>` : ''; };
  const l5Popup = t => `<div class="wkp-head">${logoImg(teamInfo(t), 18)}<b>${esc(t)}</b><span class="muted">Last 5, newest on the right</span></div>
    <div class="l5-pop">${diamonds(t, 62, 9)}<div class="l5-row">${last5(t).map(g => { const x = l5Game(t, g);
      return `<div><b>${x.score}</b><span class="pt-logo wkp-logo">${logoImg(teamInfo(x.opp), 18)}</span><span class="muted">${x.at} ${esc(teamInfo(x.opp)?.abbr || x.opp)}</span></div>`; }).join('')}</div></div>`;
  const gbTxt = x => x.gb ? x.gb.toFixed(1).replace('.0', '') : '—';
  const info = c => {
    const st = confStandings(s, c, regRecs, r), n = st.length;
    const { size } = customPlan(s, c);
    // Fail-safe check: scheduled conference games should be equal (manual edits can change that).
    const sched = Object.fromEntries(st.map(x => [x.team, 0]));
    for (const g of s.games) if (g.type === 'regular' && g.confGame && g.home in sched && g.away in sched) { sched[g.home]++; sched[g.away]++; }
    const uneven = new Set(Object.values(sched)).size > 1;
    return { st, n, size, tchamp: s.post?.confT?.[c]?.champion, uneven, sched };
  };
  const canSize = s.phase === 'regular';
  const commish = (c, { st, n, size }) => `<details class="small st-commish"><summary class="muted">Commissioner</summary><div class="row" style="margin-top:8px">
        <label class="field">Regular-season champion <select data-champ="${esc(c)}"><option value="">Automatic (${esc(regSeasonChamps({ ...s, overrides: {} }, c, regRecs, r).join(' & ') || '—')})</option>${teamOptions(s.overrides.regChamps?.[c], { blank: false, list: st.map(x => x.team) })}</select></label>
        <label class="field">Weekend series <select data-weekend="${esc(c)}">${CONF_WEEKENDS.map(([k, l]) => `<option value="${k}" ${(s.settings.confWeekend?.[c] || 'fss') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field">Tournament format <select data-format="${esc(c)}" ${canSize ? '' : 'disabled'}>${formatOptions(s, c, s.settings.confFormat?.[c] || 'single', size, true)}</select></label>
        <label class="field">Tournament teams <select data-size="${esc(c)}" ${canSize && !customPlan(s, c).custom ? '' : 'disabled'} title="${customPlan(s, c).custom ? 'Set by the bracket' : ''}">${[0, ...Array.from({ length: Math.max(0, Math.min(n, 16) - 1) }, (_, i) => i + 2)].map(k => `<option value="${k}" ${k === size ? 'selected' : ''}>${k ? `Top ${k}` : 'No tournament'}</option>`).join('')}</select></label>
      </div><p class="muted">Want something else? <a href="#/brackets">Build a bracket</a> with byes, pools, series or re-seeding.</p>${canSize ? '' : `<p class="muted">Tournament size and format are locked once the tournaments are set. You can still switch a tournament's format on the Postseason page until its first game.</p>`}</details>`;
  const unevenNote = ({ uneven, sched }) => uneven ? `<div class="hint warn small" style="margin-bottom:8px">Conference schedules are uneven: ${Object.entries(sched).sort((a, b) => b[1] - a[1]).map(([t, k]) => `${esc(t)} ${k}`).join(', ')} conference games. This usually means a game was added or removed by hand.</div>` : '';
  const band = (c, I, big) => { const cc = confColor(c), lead = I.st[0];
    return `<div class="st-band" style="--cc:${esc(cc)};color:${esc(readableOn(cc))}"><a href="${confHref(c)}">${confLogo(c, big ? 44 : 34)}</a><h2>${big ? esc(c) : `<a href="#/standings/${encodeURIComponent(c)}">${esc(c)}</a>`}</h2>
      <span class="st-lead">${I.tchamp ? `Tournament champion: ${esc(I.tchamp)}` : lead ? `${esc(lead.team)} leads at ${lead.cw}-${lead.cl}` : ''}</span></div>`; };
  const cutRow = (I, cols) => I.size < I.n ? `<tr class="st-cutlab"><td colspan="${cols}">Top ${I.size} make the conference tournament</td></tr>` : '';
  const panel = c => { const I = info(c);
    return `<div class="card st-panel">${band(c, I)}${unevenNote(I)}
      <div class="table-wrap"><table>
        <thead><tr><th></th><th>Team</th><th class="num">Conf</th><th class="num">GB</th><th class="num">Overall</th><th class="num st-l10">L10</th><th class="num">Strk</th></tr></thead>
        <tbody>${I.st.map((x, i) => `<tr class="${i === I.size - 1 && I.size < I.n ? 'cutline' : ''}"><td class="num muted">${i + 1}</td><td>${team(x.team)}</td>
          <td class="num"><b>${x.cw}-${x.cl}</b></td><td class="num muted">${gbTxt(x)}</td><td class="num"><b>${recs[x.team].w}-${recs[x.team].l}</b></td><td class="num st-l10">${l10(x.team)}</td><td class="num">${strk(x.streak)}</td></tr>${i === I.size - 1 ? cutRow(I, 7) : ''}`).join('')}</tbody></table></div>
      <div class="row st-foot"><a class="btn sm" href="#/standings/${encodeURIComponent(c)}">Full standings</a><span class="spacer"></span>${commish(c, I)}</div></div>`; };
  const soloView = c => { const I = info(c), maxGb = Math.max(1, ...I.st.map(x => x.gb || 0)), lead = I.st[0];
    return `<div class="st-solo"><div class="card st-panel st-main">${band(c, I, true)}${unevenNote(I)}
      <div class="table-wrap"><table class="st-full">
        <thead><tr><th></th><th>Team</th><th class="num">Conf</th><th>Pct</th><th class="num">GB</th><th class="num" title="Conference games left">Left</th><th class="num">Overall</th><th class="num">Home</th><th class="num">Away</th><th class="num">Neutral</th><th class="st-l5-cell">Last 5</th><th class="num">L10</th><th class="num">Strk</th><th class="num">${indexName(s)}</th></tr></thead>
        <tbody>${I.st.map((x, i) => { const R = recs[x.team], p = (x.cw + x.cl) ? x.cw / (x.cw + x.cl) : 0;
          return `<tr class="${i === I.size - 1 && I.size < I.n ? 'cutline' : ''}"><td class="num muted">${i + 1}</td><td>${team(x.team)}</td><td class="num"><b>${x.cw}-${x.cl}</b></td>
            <td><span class="st-pct"><i style="width:${(p * 100).toFixed(0)}%"></i></span> <span class="muted small">${fmtPct(p)}</span></td><td class="num">${gbTxt(x)}</td><td class="num muted">${left[x.team] || 0}</td>
            <td class="num"><b>${R.w}-${R.l}</b></td><td class="num">${R.hw}-${R.hl}</td><td class="num">${R.aw}-${R.al}</td><td class="num">${R.nw || 0}-${R.nl || 0}</td>
            <td class="st-l5-cell">${form(x.team)}</td><td class="num">${l10(x.team)}</td><td class="num">${strk(R.streak)}</td><td class="num">${r[x.team]?.rank ?? '—'}</td></tr>${i === I.size - 1 ? cutRow(I, 14) : ''}`; }).join('')}</tbody></table></div>
      <div class="row st-foot"><span class="small muted">${I.size < I.n ? `The line marks the top ${I.size}, who make the conference tournament.` : I.size ? `All ${I.n} teams make the conference tournament.` : 'No conference tournament this season.'}</span><span class="spacer"></span>${commish(c, I)}</div></div>
      <aside class="st-side">
        <div class="card"><h3>The race</h3><div class="st-race">${I.st.slice(0, 10).map((x, i) => { const tc = teamInfo(x.team)?.color || '#555555';
          return `<div class="st-rr"><span class="muted">${i + 1}</span><a class="st-track" href="#/team/${encodeURIComponent(x.team)}" title="${esc(x.team)}"><i style="width:${Math.max(22, 100 - Math.max(0, x.gb || 0) / maxGb * 78).toFixed(0)}%;background:${esc(tc)}"></i><span style="color:${esc(readableOn(tc))}">${esc(x.team)}</span></a><span class="small muted">${x.gb > 0 ? `${gbTxt(x)} GB` : 'Lead'}</span></div>`; }).join('')}</div>
          ${lead ? `<p class="small muted" style="margin:10px 0 0">${esc(lead.team)} has ${left[lead.team] || 0} conference game${left[lead.team] === 1 ? '' : 's'} left.</p>` : ''}</div>
        <div class="card"><h3>Every conference leader</h3><div class="st-leaders">${confs.map(k => { const top = confStandings(s, k, regRecs, r)[0];
          return `<a class="${k === c ? 'on' : ''}" href="#/standings/${encodeURIComponent(k)}">${confLogo(k, 26)}<span>${top ? esc(top.team) : '—'}</span><b>${top ? `${top.cw}-${top.cl}` : ''}</b></a>`; }).join('')}</div></div>
      </aside></div>`; };
  const pills = `<div class="st-pills" role="group" aria-label="Conference"><a class="${solo ? '' : 'on'}" href="#/standings">All conferences</a>${confs.map(c => `<a class="${c === solo ? 'on' : ''}" href="#/standings/${encodeURIComponent(c)}">${confLogo(c, 24)}<span>${esc(confInfo(c).abbr && c.length > 14 ? confInfo(c).abbr : c)}</span></a>`).join('')}</div>`;
  app.innerHTML = `
    <div class="section-head"><h1>${s.year} Standings</h1><span class="muted">${solo ? esc(solo) : 'Ordered by conference winning percentage. The line marks the conference tournament cut.'}</span></div>
    ${pills}
    ${solo ? soloView(solo) : `<details class="card small" style="margin-bottom:16px"><summary><b>Tiebreakers</b></summary><ol style="margin:8px 0 0 18px">${TIEBREAKERS.map(t => `<li>${esc(t)}</li>`).join('')}</ol>
      <p class="muted" style="margin:6px 0 0">The same order seeds the conference tournaments.</p></details>
    <div class="grid wide st-grid">${confs.map(panel).join('')}${indepCard}</div>`}`;
  bindPopups(app, 'l5', l5Popup);
  $$('[data-champ]').forEach(sel => (sel.onchange = () => {
    s.overrides.regChamps ||= {};
    if (sel.value) s.overrides.regChamps[sel.dataset.champ] = sel.value; else delete s.overrides.regChamps[sel.dataset.champ];
    changed({ progress: false });
  }));
  $$('[data-weekend]').forEach(sel => (sel.onchange = () => {
    const c = sel.dataset.weekend;
    s.settings.confWeekend ||= {}; s.settings.confWeekend[c] = sel.value;
    const n = applyConfWeekend(s, c);
    changed({ progress: false });
    toast(`${c} conference series: ${CONF_WEEKENDS.find(([k]) => k === sel.value)[1].toLowerCase()}.${n ? ` ${n} unplayed series updated.` : ''}`);
  }));
  $$('[data-format]').forEach(sel => (sel.onchange = () => { adoptBracket(s, sel.value); s.settings.confFormat ||= {}; s.settings.confFormat[sel.dataset.format] = sel.value; changed({ progress: false }); }));
  $$('[data-size]').forEach(sel => (sel.onchange = () => { s.settings.confTourney ||= {}; s.settings.confTourney[sel.dataset.size] = Number(sel.value); changed({ progress: false }); }));
}

// ---------- Rankings ----------

function pollWeeks(s) {
  const ks = Object.keys(s.polls || {}).filter(k => k !== 'final').map(Number).sort((a, b) => a - b);
  if (s.polls?.final) ks.push('final');
  return ks;
}

export function renderRankings() {
  const s = S();
  const tabs = { poll: `Top ${pollSizeOf(s)} poll`, rpi: indexName(s), sos: 'Strength of schedule', power: 'Power (OVR)', bracket: 'Bracketology' };
  app.innerHTML = `
    <div class="section-head"><h1>${s.year} Rankings</h1></div>
    <div class="steps">${Object.entries(tabs).map(([k, l]) => `<a href="#/rankings" data-tab="${k}" class="${ui.rankTab === k ? 'active' : ''}">${l}</a>`).join('')}</div>
    <div id="rk"></div>`;
  $$('[data-tab]').forEach(a => (a.onclick = e => { e.preventDefault(); ui.rankTab = a.dataset.tab; ui.editPoll = null; renderRankings(); }));
  ({ poll: renderPollTab, rpi: renderRpiTab, sos: renderSosTab, power: renderPowerTab, bracket: renderBracketology })[ui.rankTab]($('#rk'));
}

// Hover (or focus, or tap) a team's record for the week to see the games:
// a small card with each opponent, its rank at the time, and the score.
function weekPopupHtml(s, t, games, key) {
  const title = key === 'final' ? 'NCAA tournament' : key === postWeeks(s).conf ? 'Conference tournament' : `Week ${key}`;
  return `<div class="wkp-head">${logoImg(teamInfo(t), 18)}<b>${esc(t)}</b><span class="muted">${title}</span></div>
    ${games.map(g => {
      const home = g.home === t, opp = home ? g.away : g.home, won = winnerOf(g) === t;
      const at = (g.site || (g.neutral ? null : g.home)) === opp ? 'at' : 'vs.';
      const r = cache.ranksAt(g.week)[opp], inn = Math.max(g.homeLine.length, g.awayLine.length);
      return `<div class="wkp-row"><span class="wkp-day">${esc(g.day)}</span><span class="wkp-vs">${at}</span><span class="pt-logo wkp-logo">${logoImg(teamInfo(opp), 18)}</span>
        <span class="wkp-opp">${r ? `<span class="muted">#${r}</span> ` : ''}${esc(opp)}</span>
        <span class="wkp-res"><b class="${won ? 'w' : 'l'}">${won ? 'W' : 'L'}</b> ${home ? g.homeR : g.awayR}-${home ? g.awayR : g.homeR}${inn !== 7 ? ` <span class="muted">(${inn})</span>` : ''}</span></div>`;
    }).join('')}`;
}

const bindWeekPopups = (root, s, weekGames, key) => bindPopups(root, 'wk', t => { const gs = weekGames(t); return gs.length ? weekPopupHtml(s, t, gs, key) : ''; });

// Small panels that show while a [data-<attr>] element is hovered, focused or tapped.
function bindPopups(root, attr, html) {
  document.querySelector('.wk-pop')?.remove();
  const pop = document.createElement('div');
  pop.className = 'wk-pop'; pop.setAttribute('role', 'tooltip'); pop.hidden = true;
  document.body.appendChild(pop);
  let pinned = false; // tapped or clicked: stays open until the next tap elsewhere, or a scroll
  const hide = () => { pop.hidden = true; pinned = false; };
  const show = el => {
    const body = html(el.dataset[attr]);
    if (!body) return;
    pop.innerHTML = body;
    pop.hidden = false;
    // Below the record, or above it when there's no room; kept on screen.
    const r = el.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const below = r.bottom + 8 + h < window.innerHeight || r.top < h + 16;
    pop.style.left = `${left + window.scrollX}px`;
    pop.style.top = `${(below ? r.bottom + 8 : r.top - h - 8) + window.scrollY}px`;
    pop.classList.toggle('above', !below);
  };
  $$(`[data-${attr}]`, root).forEach(el => {
    el.onmouseenter = () => { pinned = false; show(el); };
    el.onmouseleave = () => { if (!pinned) hide(); };
    el.onfocus = () => show(el);
    el.onblur = hide;
    el.onclick = e => { e.stopPropagation(); show(el); pinned = true; };
    el.onkeydown = e => { if (e.key === 'Escape') { hide(); el.blur(); } };
  });
  window.addEventListener('hashchange', () => pop.remove(), { once: true });
  window.addEventListener('scroll', hideWeekPopup, { passive: true });
  document.addEventListener('click', hideWeekPopup);
}
const hideWeekPopup = () => { const p = document.querySelector('.wk-pop'); if (p) p.hidden = true; };

// A rank number on the team's color (the alt color when the main one is white).
function rankBlock(name) {
  const t = teamInfo(name) || {};
  const bg = /^#[0-9a-f]{6}$/i.test(t.color || '') && t.color.toLowerCase() !== '#ffffff' ? t.color : (t.altColor || '#2c3e50');
  return `background:${esc(bg)};color:${esc(readableOn(bg))}`;
}

function renderPollTab(root) {
  const s = S();
  const weeks = pollWeeks(s);
  if (!weeks.length) { root.innerHTML = '<div class="empty">No polls yet.</div>'; return; }
  if (ui.pollWeek === null || !weeks.some(w => String(w) === String(ui.pollWeek))) ui.pollWeek = weeks[weeks.length - 1];
  const key = ui.pollWeek;
  const poll = s.polls[key];
  const prevKey = key === 'final' ? weeks.filter(w => w !== 'final').slice(-1)[0] : weeks.filter(w => w !== 'final' && w < key).slice(-1)[0];
  const prev = prevKey !== undefined ? pollRankMap(s.polls[prevKey]) : {};
  const label = w => (w === 'final' ? 'Final' : w === 0 ? 'Preseason' : w === postWeeks(s).conf ? 'Post-tourney' : `Wk ${w}`);
  // The same diamonds as the Schedule page; the ones without a number are named.
  const pwBtn = w => { const on = String(w) === String(key), num = w !== 'final' && w > 0 && w !== postWeeks(s).conf, name = num ? `Week ${w}` : label(w);
    return `<button type="button" class="wk ${on ? 'active' : ''}" data-pw="${w}" aria-pressed="${on}" aria-label="${name} poll" title="${name} poll"><span class="wk-d"><i></i><b>${num ? w : ''}</b></span>${num ? '' : `<span>${name}</span>`}</button>`; };
  const editing = ui.editPoll && ui.editPoll.key === key;
  const rows = editing ? ui.editPoll.ranks : poll.ranks;
  // Teams ranked in the previous poll but not in this one, with that week's results.
  const inNow = new Set(rows.map(r => r.team));
  const inWeek = key === 'final' ? g => g.type !== 'regular' && g.type !== 'conf' : g => g.week === key;
  const weekGames = t => (key === 0 ? [] : s.games.filter(g => inWeek(g) && isFinal(g) && (g.home === t || g.away === t)).sort((a, b) => a.week - b.week || a.order - b.order || a.id - b.id));
  const weekRec = t => {
    if (key === 0) return '';
    const gs = weekGames(t);
    if (!gs.length) return '';
    const w = gs.filter(g => (g.homeR > g.awayR ? g.home : g.away) === t).length;
    return `${w}-${gs.length - w}`;
  };
  const dropped = prevKey === undefined ? [] : Object.entries(prev).filter(([t]) => !inNow.has(t)).sort((a, b) => a[1] - b[1]).map(([t, was]) => ({ team: t, was, week: weekRec(t) }));
  const mv = (t, i) => {
    const p = prev[t];
    if (prevKey === undefined) return '';
    if (!p) return '<span class="move up">NEW</span>';
    const d = p - (i + 1);
    return d > 0 ? `<span class="move up">▲${d}</span>` : d < 0 ? `<span class="move down">▼${-d}</span>` : '<span class="muted">—</span>';
  };
  // The poll as a board (when not editing): a row per team, then movers,
  // teams that dropped out and others receiving votes beside it.
  const ballots = Object.values(poll.ballots || {});
  const range = t => { const at = ballots.map(b => b.indexOf(t)).filter(k => k >= 0).map(k => k + 1); return at.length ? (Math.min(...at) === Math.max(...at) ? `${Math.min(...at)}` : `${Math.min(...at)}–${Math.max(...at)}`) : ''; };
  const maxPts = Math.max(1, ...rows.map(x => x.pts || 0));
  const wkCell = t => { if (key === 0) return ''; const wr = weekRec(t); if (!wr) return '<span class="muted">—</span>'; const [w, l] = wr.split('-').map(Number); return `<span class="wk-rec wk-hover ${w > l ? 'up' : w < l ? 'down' : ''}" data-wk="${esc(t)}" tabindex="0" aria-label="${esc(`${t} went ${wr}. Show the games`)}">${wr}</span>`; };
  const moved = prevKey === undefined ? [] : rows.map((x, i) => ({ t: x.team, r: i + 1, d: prev[x.team] ? prev[x.team] - (i + 1) : null })).filter(x => x.d);
  const ups = moved.filter(x => x.d > 0).sort((a, b) => b.d - a.d || a.r - b.r).slice(0, 4), downs = moved.filter(x => x.d < 0).sort((a, b) => a.d - b.d || a.r - b.r).slice(0, 4);
  const sideTeam = (t, r, extra) => `<div class="pb-li">${team(t, { rank: false, size: 22 })}${extra}</div>`;
  const pollTitle = key === 'final' ? 'Final poll' : key === 0 ? 'Preseason poll' : key === postWeeks(s).conf ? 'Poll after conference tournaments' : `Week ${key} poll`;
  const boardHtml = () => `<div class="pb-layout"><section class="pb-main">
      <div class="row pb-top"><h2 style="margin:0">${pollTitle}</h2>${poll.edited ? '<span class="badge manual">Commissioner edited</span>' : ''}<span class="spacer"></span><button class="btn" id="p-edit">Edit poll</button><button class="btn" id="p-regen">Regenerate</button></div>
      <div class="pb-head"><span>Rank</span><span>Team</span><span>Record</span><span>${key === 0 ? '' : key === 'final' ? 'NCAA' : 'This week'}</span><span>Points</span><span class="num">Move</span></div>
      ${rows.map((x, i) => `<div class="pb-row"><span class="pb-rank" style="${rankBlock(x.team)}">${i + 1}</span>
        <span class="pb-team"><span class="pt-logo">${logoImg(teamInfo(x.team), 30)}</span><span class="pb-who"><span><a class="team-link" href="${teamHref(x.team)}">${esc(x.team)}</a>${x.fp ? ` <span class="muted small">(${x.fp})</span>` : ''}</span><span class="small muted pb-sub">${teamInfo(x.team)?.conference ? confLogo(teamInfo(x.team).conference, 22) : ''}<span>${[range(x.team) ? `on ballots ${range(x.team)}` : '', prevKey !== undefined ? `prev ${prev[x.team] ?? 'NR'}` : ''].filter(Boolean).join(' · ')}</span></span></span></span>
        <span class="pb-rec">${esc(x.record || '')}</span><span class="pb-wk">${wkCell(x.team)}</span>
        <span class="pb-pts"><span class="small muted">${x.pts ?? ''} pts</span><span class="pb-bar"><i style="width:${((x.pts || 0) / maxPts * 100).toFixed(1)}%"></i></span></span>
        <span class="pb-mv">${mv(x.team, i)}</span></div>`).join('')}
      <p class="small muted">${poll.ballots ? `${poll.voters} voters` : `${poll.voters || 40} simulated voters`}. First-place votes in parentheses. ${poll.ranks.length !== pollSizeOf(s) ? `This poll ranks ${poll.ranks.length} teams; polls released from now on rank ${pollSizeOf(s)}. ` : ''}Polls come out when a week's games are all final.</p>
    </section>
    <aside class="pb-side">
      ${prevKey !== undefined ? `<div class="card"><h3>Biggest movers</h3>${ups.length || downs.length ? [...ups, ...downs].map(m => sideTeam(m.t, m.r, `<span class="move ${m.d > 0 ? 'up' : 'down'}">${m.d > 0 ? '▲' : '▼'}${Math.abs(m.d)}</span>`)).join('') : '<p class="small muted" style="margin:0">Nobody moved.</p>'}</div>` : ''}
      ${prevKey !== undefined ? `<div class="card dropped"><h3>Dropped out</h3>${dropped.length ? dropped.map(d => sideTeam(d.team, 0, `<span class="small muted">was #${d.was}${d.week ? `, ${d.week}` : ''}</span>`)).join('') : '<p class="small muted" style="margin:0">No teams dropped out.</p>'}</div>` : ''}
      ${poll.others?.length ? `<div class="card"><h3>Others receiving votes</h3>${poll.others.map(o => sideTeam(o.team, 0, `<b>${o.pts}</b>`)).join('')}</div>` : ''}
    </aside></div>`;
  root.innerHTML = `
    <div class="wks wks-poll" role="group" aria-label="Poll week">${weeks.map(pwBtn).join('')}</div>
    ${editing ? `<div class="card">
      <div class="row" style="margin-bottom:10px"><h2 style="margin:0">${key === 'final' ? 'Final poll' : key === 0 ? 'Preseason poll' : key === postWeeks(s).conf ? 'Poll after conference tournaments' : `Week ${key} poll`}</h2>
        ${poll.edited ? '<span class="badge manual">Commissioner edited</span>' : ''}<span class="spacer"></span>
        ${editing ? '<button class="btn" id="p-cancel">Cancel</button><button class="btn primary" id="p-save">Save poll</button>' : '<button class="btn" id="p-edit">Edit poll</button><button class="btn" id="p-regen">Regenerate</button>'}</div>
      <div class="table-wrap"><table class="poll-table">
        <thead><tr><th class="num">#</th><th>Team</th><th class="num">Record</th>${key === 0 ? '' : `<th class="num" title="${key === 'final' ? 'NCAA tournament record' : "Record in this poll's week"}">${key === 'final' ? 'NCAA' : 'This week'}</th>`}${editing ? '<th></th>' : '<th class="num">Points</th><th class="num">Prev</th><th></th>'}</tr></thead>
        <tbody>${rows.map((x, i) => `<tr><td class="pt-rank" style="${rankBlock(x.team)}">${i + 1}</td><td><span class="pt-team"><span class="pt-logo">${logoImg(teamInfo(x.team), 24)}</span><a class="team-link" href="${teamHref(x.team)}">${esc(x.team)}</a>${!editing && x.fp ? ` <span class="muted small">(${x.fp})</span>` : ''}</span></td><td class="num muted">${esc(x.record || '')}</td>${key === 0 ? '' : (() => { const wr = weekRec(x.team); if (!wr) return '<td class="num muted">—</td>'; const [w, l] = wr.split('-').map(Number); return `<td class="num"><span class="wk-rec wk-hover ${w > l ? 'up' : w < l ? 'down' : ''}" data-wk="${esc(x.team)}" tabindex="0" aria-label="${esc(`${x.team} went ${wr}. Show the games`)}">${wr}</span></td>`; })()}
          ${editing ? `<td class="num" style="white-space:nowrap"><button class="btn sm" data-up="${i}" ${i ? '' : 'disabled'}>▲</button> <button class="btn sm" data-down="${i}" ${i < rows.length - 1 ? '' : 'disabled'}>▼</button> <button class="btn sm danger" data-rm="${i}">✕</button></td>`
          : `<td class="num">${x.pts ?? ''}</td><td class="num muted">${prevKey !== undefined ? prev[x.team] ?? 'NR' : ''}</td><td class="num">${mv(x.team, i)}</td>`}</tr>`).join('')}</tbody></table></div>
      ${editing ? `<div class="row" style="margin-top:10px"><select id="p-add">${teamOptions('', { blankLabel: 'Add a team…', list: teamNames().filter(t => !rows.some(r => r.team === t)) })}</select><span class="muted small">Added teams go to the bottom; move them up with ▲. The poll keeps ${poll.size || poll.ranks.length} teams.</span></div>`
      : `${dropped.length ? `<div class="dropped"><b>Dropped out:</b> ${dropped.map(d => `<span class="drop-item">${team(d.team, { rank: false, size: 16 })} <span class="muted small">was #${d.was}${d.week ? `, ${d.week} ${key === 'final' ? 'in the NCAA tournament' : 'this week'}` : ''}</span></span>`).join('')}</div>` : prevKey !== undefined ? '<p class="small muted" style="margin-top:10px">No teams dropped out this week.</p>' : ''}
        ${poll.others?.length ? `<p class="small muted" style="margin-top:10px"><b>Others receiving votes:</b> ${poll.others.map(o => `${esc(o.team)} ${o.pts}`).join(', ')}</p>` : ''}`}
      <p class="small muted">${poll.ballots ? `${poll.voters} voters` : `${poll.voters || 40} simulated voters`}. First-place votes in parentheses. ${poll.ranks.length !== pollSizeOf(s) ? `This poll ranks ${poll.ranks.length} teams; polls released from now on rank ${pollSizeOf(s)}. ` : ''}Polls come out when a week's games are all final.</p>
    </div>` : boardHtml()}
    ${voterPanel(s, poll)}`;
  bindWeekPopups(root, s, weekGames, key);
  $$('[data-voter]', root).forEach(b => (b.onclick = e => { if (e.target.closest('[data-unvoter]')) return; ui.voter = ui.voter === b.dataset.voter ? null : b.dataset.voter; renderRankings(); }));
  if ($('#v-add', root)) $('#v-add', root).onclick = () => {
    const cur = ctx.league.seasons[ctx.league.currentYear];
    const v = addRandomVoter(cur);
    changed({ progress: false });
    toast(`${v.name} (${v.outlet}) joins the panel and votes from the next poll. ${voterStyle(cur, v)}`);
  };
  $$('[data-unvoter]', root).forEach(b => (b.onclick = () => {
    const cur = ctx.league.seasons[ctx.league.currentYear], v = votersOf(cur).find(x => x.id === b.dataset.unvoter);
    if (!v || !confirm(`Remove ${v.name} from the voter panel? Polls already out keep their ballot.`)) return;
    removeVoter(cur, v.id); if (ui.voter === v.id) ui.voter = null; changed({ progress: false });
  }));
  $$('[data-pw]', root).forEach(b => (b.onclick = () => { ui.pollWeek = b.dataset.pw === 'final' ? 'final' : Number(b.dataset.pw); ui.editPoll = null; renderRankings(); }));
  const recs = cache.recs();
  if ($('#p-edit', root)) $('#p-edit', root).onclick = () => { ui.editPoll = { key, ranks: poll.ranks.map(x => ({ ...x })) }; renderRankings(); };
  if ($('#p-cancel', root)) $('#p-cancel', root).onclick = () => { ui.editPoll = null; renderRankings(); };
  if ($('#p-regen', root)) $('#p-regen', root).onclick = () => {
    if (!confirm('Regenerate this poll from scratch? Your edits to it will be replaced.')) return;
    s.polls[key] = key === 'final' ? generatePoll(s, 'final', { final: true, postBonus: postseasonBonus(s) }) : generatePoll(s, key);
    changed({ progress: false }); toast('Poll regenerated.');
  };
  if ($('#p-save', root)) $('#p-save', root).onclick = () => {
    const ranks = ui.editPoll.ranks.slice(0, poll.size || poll.ranks.length);
    const kept = new Set(ranks.map(r => r.team));
    s.polls[key] = { ...poll, edited: true, ranks: ranks.map(r => ({ ...r, pts: r.pts ?? 0, fp: r.fp ?? 0 })), others: [...poll.others || [], ...poll.ranks.filter(r => !kept.has(r.team))].filter(o => !kept.has(o.team)) };
    ui.editPoll = null; changed({ progress: false }); toast('Poll saved.');
  };
  const list = ui.editPoll?.ranks;
  $$('[data-up]', root).forEach(b => (b.onclick = () => { const i = +b.dataset.up; [list[i - 1], list[i]] = [list[i], list[i - 1]]; renderRankings(); }));
  $$('[data-down]', root).forEach(b => (b.onclick = () => { const i = +b.dataset.down; [list[i + 1], list[i]] = [list[i], list[i + 1]]; renderRankings(); }));
  $$('[data-rm]', root).forEach(b => (b.onclick = () => { list.splice(+b.dataset.rm, 1); renderRankings(); }));
  if ($('#p-add', root)) $('#p-add', root).onchange = e => {
    const t = e.target.value; if (!t) return;
    const r = recs[t];
    list.push({ team: t, record: `${r.w}-${r.l}`, pts: 0, fp: 0 });
    const cap = poll.size || poll.ranks.length;
    if (list.length > cap) list.splice(cap - 1, 1);
    renderRankings();
  };
}

// The voter panel: who votes, how they lean, their #1 this week, and any
// voter's full ballot next to the poll.
function voterPanel(s, poll) {
  if (!poll.ballots) return `<div class="card" style="margin-top:16px"><h2>The voters</h2><p class="muted">Individual ballots weren't saved for this poll. Regenerate it to see them.</p></div>`;
  const rank = pollRankMap(poll);
  const panel = votersOf(s);
  const canEdit = s.year === ctx.league.currentYear;
  const pick = ui.voter && poll.ballots[ui.voter] ? panel.find(v => v.id === ui.voter) : null;
  const ballot = pick ? poll.ballots[pick.id] : null;
  const diff = (t, i) => {
    const r = rank[t];
    if (!r) return '<span class="move up">Not in poll</span>';
    const d = r - (i + 1);
    return d === 0 ? '<span class="muted">same</span>' : d > 0 ? `<span class="move up">poll #${r}</span>` : `<span class="move down">poll #${r}</span>`;
  };
  return `<div class="card" style="margin-top:16px">
    <div class="row" style="margin-bottom:6px"><h2 style="margin:0">The voters</h2><span class="muted small">${panel.length} voters, each with their own way of ranking. Click a voter to see their ballot.</span><span class="spacer"></span>${canEdit ? '<button class="btn sm" id="v-add" title="Add a voter with a random name, outlet and personality">+ Add voter</button>' : ''}</div>
    <div class="voter-layout">
      <div class="table-wrap"><table class="voters">
        <thead><tr><th>Voter</th><th>Tendency</th><th>#1 vote</th></tr></thead>
        <tbody>${panel.map(v => `<tr class="clickable ${pick?.id === v.id ? 'sel' : ''}" data-voter="${v.id}"><td><b>${esc(v.name)}</b>${v.added ? ' <span class="badge">Added</span>' : ''}<div class="small muted">${esc(v.outlet)}</div></td><td class="small">${esc(voterStyle(s, v))}</td><td>${poll.ballots[v.id]?.[0] ? team(poll.ballots[v.id][0], { rank: false, size: 16, link: false }) : v.added ? '<span class="small muted">Joined after this poll</span>' : ''}${v.added && canEdit ? ` <button class="btn sm ghost" data-unvoter="${v.id}" title="Remove ${esc(v.name)} from the panel" aria-label="Remove voter">✕</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      ${pick ? `<div class="ballot"><h3>${esc(pick.name)}'s ballot</h3><div class="small muted" style="margin-bottom:6px">${esc(pick.outlet)} · ${esc(voterStyle(s, pick))}</div>
        <table><tbody>${ballot.map((t, i) => `<tr><td class="num"><b>${i + 1}</b></td><td>${team(t, { rank: false, size: 16 })}</td><td class="num small">${diff(t, i)}</td></tr>`).join('')}</tbody></table>
        <p class="small muted">${poll.edited ? 'The published poll was edited by the commissioner after the votes came in.' : 'Green: this voter ranks the team higher than the poll. Red: lower.'}</p></div>` : ''}
    </div></div>`;
}

// Bracketology: the projected NCAA field and regionals as of today. It
// starts once Week 4 is in the books and stops once the real field is out.
function renderBracketology(root) {
  const s = S(), p = s.post || {};
  const W = BRACKETOLOGY_FROM_WEEK;
  const reg = s.games.filter(g => g.type === 'regular');
  const doneThrough = (() => { let w = 0; for (let k = 1; k <= regWeeksOf(s); k++) { const gs = reg.filter(g => g.week === k); if (gs.length && gs.every(isFinal)) w = k; else break; } return w; })();
  if (p.field && s.phase !== 'selection') { root.innerHTML = `<div class="empty">The ${s.year} NCAA field has been announced. <a href="#/postseason">See the real bracket</a>.</div>`; return; }
  if (doneThrough < W) {
    root.innerHTML = `<div class="empty">Bracketology comes out once Week ${W} is finished${doneThrough ? ` (games are final through Week ${doneThrough})` : ''}. It projects the NCAA field and regionals as if the season ended that day, and updates as games are played.</div>`;
    return;
  }
  const B = bracketology(s), r = rating(s), recs = cache.recs(), pr = cache.ranks();
  const seedOf = Object.fromEntries(B.field.map(f => [f.team, f.seed]));
  const autoSet = new Set(Object.values(B.autos).filter(Boolean));
  const asOf = s.phase === 'regular' ? `after Week ${doneThrough}` : 'today';
  const row = (t, k, pi) => `<div class="bo-row${pi ? ' pi' : ''}"><span class="bo-seed">${pi ? pi : k + 1}</span><span class="bo-team">${team(t, { rank: false, size: 16 })}</span><span>${autoSet.has(t) ? '<span class="badge real" title="Projected automatic bid">AQ</span>' : ''}</span>
    <span class="bo-conf" title="${esc(s.teams[t].conference)}">${confLogo(s.teams[t].conference, 16)}</span><span class="bo-num">${recs[t].w}-${recs[t].l}</span><span class="bo-num muted" title="${IX()} rank">${r[t]?.rank ? `${IX()} ${r[t].rank}` : ''}</span></div>`;
  const regionals = B.regionals.map((teams, i) => `<div class="card bo-reg"><div class="bo-head"><h3>${esc(teams[0])} Regional</h3><span class="muted small">Host: national seed ${seedOf[teams[0]]}</span></div>${teams.map((t, j) => `${i < B.playIns && j === teams.length - 2 ? '<div class="pi-line">Play-in game</div>' : ''}${row(t, j, i < B.playIns && j >= teams.length - 2 ? teams.length - 1 : 0)}`).join('')}</div>`).join('');
  const list = (title, teams, note) => `<div class="bo-list"><h3>${title}</h3>${teams.length ? `<ol>${teams.map(t => `<li>${team(t, { rank: false, size: 16 })} <span class="muted small">${recs[t].w}-${recs[t].l} · ${IX()} ${r[t]?.rank ?? '–'}</span></li>`).join('')}</ol>` : '<p class="muted small">—</p>'}${note ? `<p class="small muted">${note}</p>` : ''}</div>`;
  const autoList = Object.entries(B.autos).filter(([, t]) => t).sort((a, b) => a[0].localeCompare(b[0]));
  root.innerHTML = `<div class="hint">Projected ${asOf}: ${B.field.length} teams in ${B.cfg.regionals} regionals. Automatic bids go to each conference's current leader${s.phase === 'conf' ? ' (or tournament champion)' : ''}; at-large spots and seeds come from the committee's team-by-team comparisons (see below), and teams below .500 can't take an at-large spot. It changes as games are played.${B.fill.length ? ` <b>Too few at-large candidates are .500 or better to fill the field, so the best of the rest take the last ${B.fill.length} spot${B.fill.length > 1 ? 's' : ''}: ${B.fill.map(esc).join(', ')}.</b>` : ''}</div>
    <div class="bo-layout">
      <div class="bo-grid">${regionals}</div>
      <aside class="card bo-side">
        <div class="bo-list"><h3>Projected automatic bids</h3><ul class="bo-aq">${autoList.map(([c, t]) => `<li>${confLogo(c, 16)} <span class="muted small">${esc(c)}</span> ${team(t, { rank: false, size: 16 })}</li>`).join('')}</ul></div>
        ${list('Last four in', B.lastIn)}
        ${list('First four out', B.firstOut)}
        ${list('Next four out', B.nextOut)}
      </aside>
    </div>
    <div style="margin-top:16px">${committeeBox()}</div>`;
}

function renderRpiTab(root) {
  if (usesNpi(S())) return renderNpiTab(root);
  const s = S(), r = rating(s), recs = cache.recs(), pr = cache.ranks(), Q = quadrants(s, r);
  const qc = (t, i) => { const x = Q[t].rec[i]; return `<td class="num${x.w + x.l ? '' : ' muted'}">${x.w}-${x.l}</td>`; };
  const teams = Object.keys(s.teams).filter(t => r[t].games).sort((a, b) => r[a].rank - r[b].rank);
  root.innerHTML = `<div class="card"><div class="table-wrap"><table>
    <thead><tr><th class="num">RPI</th><th>Team</th><th>Conf</th><th class="num">Record</th><th class="num">WP</th><th class="num">OWP</th><th class="num">OOWP</th><th class="num">Rating</th><th class="num">SOS</th><th class="num">Poll</th>${QHEAD}</tr></thead>
    <tbody>${teams.map(t => `<tr><td class="num"><b>${r[t].rank}</b></td><td>${team(t, { rank: false })}</td><td>${confLogo(s.teams[t].conference, 18)}</td><td class="num">${recs[t].w}-${recs[t].l}</td>
      <td class="num">${fmtPct(r[t].wp)}</td><td class="num">${fmtPct(r[t].owp)}</td><td class="num">${fmtPct(r[t].oowp)}</td><td class="num"><b>${r[t].rpi.toFixed(4).replace(/^0/, '')}</b></td><td class="num muted">${r[t].sosRank ?? ''}</td><td class="num muted">${pr[t] ?? ''}</td>${[0, 1, 2, 3].map(i => qc(t, i)).join('')}</tr>`).join('') || '<tr><td colspan="14" class="muted">The RPI starts once games are played.</td></tr>'}</tbody></table></div>
    <p class="small muted">RPI = 25% winning percentage + 50% opponents' winning percentage (not counting games against this team) + 25% opponents' opponents' winning percentage. RPI is the selection committee's first criterion, alongside Q1 wins and Q4 losses. ${quadText(Object.keys(s.teams).length)}</p></div>`;
}

// The Power Index tab (seasons with settings.index 'npi').
function renderNpiTab(root) {
  const s = S(), r = rating(s), recs = cache.recs(), pr = cache.ranks(), Q = quadrants(s, r), D = { ...NPI_DIALS, ...(s.settings?.npi || {}) };
  const qc = (t, i) => { const x = Q[t].rec[i]; return `<td class="num${x.w + x.l ? '' : ' muted'}">${x.w}-${x.l}</td>`; };
  const teams = Object.keys(s.teams).filter(t => r[t].games).sort((a, b) => r[a].rank - r[b].rank);
  const adj = t => { const a = r[t].adj; return a.t ? `${a.w}-${a.l}-${a.t}` : `${a.w}-${a.l}`; };
  const where = D.away === D.home ? 'Where a game is played doesn\'t change its weight.' : `Away wins and home losses weigh ${D.away}, home wins and away losses ${D.home}.`;
  root.innerHTML = `<div class="card"><div class="table-wrap"><table>
    <thead><tr><th class="num">NPI</th><th>Team</th><th>Conf</th><th class="num">Record</th><th class="num" title="The record the NPI counts, after dropping wins that would lower it">NPI record</th><th class="num" title="Winning percentage of the NPI record">Win %</th><th class="num" title="Average NPI of the opponents in the NPI record">SOS</th><th class="num" title="Quality-win bonus points">QWB</th><th class="num">Rating</th><th class="num">SOS rk</th><th class="num">Poll</th>${QHEAD}</tr></thead>
    <tbody>${teams.map(t => `<tr><td class="num"><b>${r[t].rank}</b></td><td>${team(t, { rank: false })}</td><td>${confLogo(s.teams[t].conference, 18)}</td><td class="num">${recs[t].w}-${recs[t].l}</td>
      <td class="num${r[t].dropped ? '' : ' muted'}">${adj(t)}</td><td class="num">${fmtPct(r[t].wp)}</td><td class="num">${r[t].sos.toFixed(2)}</td><td class="num">${r[t].qwb.toFixed(2)}</td><td class="num"><b>${r[t].npi.toFixed(3)}</b></td><td class="num muted">${r[t].sosRank ?? ''}</td><td class="num muted">${pr[t] ?? ''}</td>${[0, 1, 2, 3].map(i => qc(t, i)).join('')}</tr>`).join('') || '<tr><td colspan="15" class="muted">The NPI starts once games are played.</td></tr>'}</tbody></table></div>
    <p class="small muted">The Power Index (NPI), the NCAA's newer selection index, with its softball dials: each game is worth ${D.win} for a win plus ${D.sos}% of the opponent's NPI, plus a quality-win bonus of (opponent's NPI − ${D.qwbBase}) × ${D.qwbMult} for a win over a team above ${(+D.qwbBase).toFixed(2)}; a loss is worth ${D.sos}% of the opponent's NPI. ${where} A team's NPI is the average of its games, and it keeps at least ${D.minWins} wins, dropping any others that would lower its NPI (the NPI record). Every team starts at 50 and the NPIs are worked out again until they settle; the quality-win bonuses are then added, figured from the opponents' NPIs without bonuses. ${s.settings?.committee === 'index' ? 'The committee picks the at-large teams and seeds the field in NPI order.' : 'The NPI is the selection committee\'s first criterion, alongside Q1 wins and Q4 losses.'} ${quadText(Object.keys(s.teams).length)}</p></div>`;
}

function renderSosTab(root) {
  if (usesNpi(S())) {
    const s = S(), r = rating(s), recs = cache.recs(), pr = cache.ranks(), D = { ...NPI_DIALS, ...(s.settings?.npi || {}) };
    const teams = Object.keys(s.teams).filter(t => r[t].games).sort((a, b) => r[a].sosRank - r[b].sosRank);
    root.innerHTML = `<div class="card"><div class="table-wrap"><table>
    <thead><tr><th class="num">SOS</th><th>Team</th><th>Conf</th><th class="num">Record</th><th class="num" title="Average NPI of the opponents in the NPI record">Opp. NPI</th><th class="num">NPI</th><th class="num">Poll</th></tr></thead>
    <tbody>${teams.map(t => `<tr><td class="num"><b>${r[t].sosRank}</b></td><td>${team(t, { rank: false })}</td><td>${confLogo(s.teams[t].conference, 18)}</td><td class="num">${recs[t].w}-${recs[t].l}</td>
      <td class="num"><b>${r[t].sos.toFixed(3)}</b></td><td class="num muted">${r[t].rank ?? ''}</td><td class="num muted">${pr[t] ?? ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Strength of schedule starts once games are played.</td></tr>'}</tbody></table></div>
    <p class="small muted">Strength of schedule is the NPI's: the average NPI of a team's opponents, counting the games in its NPI record. It makes up ${D.sos}% of the NPI.</p></div>`;
    return;
  }
  const s = S(), r = rating(s), recs = cache.recs(), pr = cache.ranks();
  const teams = Object.keys(s.teams).filter(t => r[t].games).sort((a, b) => r[a].sosRank - r[b].sosRank);
  root.innerHTML = `<div class="card"><div class="table-wrap"><table>
    <thead><tr><th class="num">SOS</th><th>Team</th><th>Conf</th><th class="num">Record</th><th class="num">Opponents' record</th><th class="num">Opp. win %</th><th class="num">Opp. opp. win %</th><th class="num">Rating</th><th class="num">RPI</th><th class="num">Poll</th></tr></thead>
    <tbody>${teams.map(t => `<tr><td class="num"><b>${r[t].sosRank}</b></td><td>${team(t, { rank: false })}</td><td>${confLogo(s.teams[t].conference, 18)}</td><td class="num">${recs[t].w}-${recs[t].l}</td>
      <td class="num">${r[t].oppW}-${r[t].oppL}</td><td class="num">${fmtPct(r[t].owp)}</td><td class="num">${fmtPct(r[t].oowp)}</td><td class="num"><b>${r[t].sos.toFixed(4).replace(/^0/, '')}</b></td><td class="num muted">${r[t].rank ?? ''}</td><td class="num muted">${pr[t] ?? ''}</td></tr>`).join('') || '<tr><td colspan="10" class="muted">Strength of schedule starts once games are played.</td></tr>'}</tbody></table></div>
    <p class="small muted">Strength of schedule = ⅔ opponents' winning percentage (not counting games against this team) + ⅓ opponents' opponents' winning percentage. Opponents' record counts every game a team's opponents played, once per meeting. Strength of schedule is in the selection committee's second tier, with head-to-head, Q2 wins and overall record.</p></div>`;
}

function renderPowerTab(root) {
  const s = S(), recs = cache.recs(), pr = cache.ranks();
  const teams = Object.keys(s.teams).sort((a, b) => ovr(s.teams[b]) - ovr(s.teams[a]) || s.teams[b].pit - s.teams[a].pit);
  root.innerHTML = `<div class="card"><div class="table-wrap"><table>
    <thead><tr><th class="num">#</th><th>Team</th><th>Conf</th><th class="num">OFF</th><th class="num">PIT</th><th class="num">DEF</th><th class="num">OVR</th><th class="num">Record</th><th class="num">Poll</th></tr></thead>
    <tbody>${teams.map((t, i) => { const x = s.teams[t]; return `<tr><td class="num">${i + 1}</td><td>${team(t, { rank: false })}</td><td>${confLogo(x.conference, 18)}</td><td class="num">${x.off}</td><td class="num">${x.pit}</td><td class="num">${x.def}</td><td class="num"><b>${ovr(x)}</b></td><td class="num">${recs[t].w}-${recs[t].l}</td><td class="num muted">${pr[t] ?? ''}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="small muted">OVR = 40% OFF + 40% PIT + 20% DEF. Change ratings on the Teams page or a team's profile.</p></div>`;
}

// ---------- Postseason ----------

// ---------- brackets ----------

// A bracket is laid out for the width it has, so it never scrolls sideways:
// wide boxes show team names, narrower ones abbreviations, and a phone just the
// logo and score. `later` holds how to draw each one until it is on the page;
// fitBrackets draws them there and again whenever their width changes.
const later = new Map();
let laterNo = 0;
const fitted = draw => { later.set(++laterNo, draw); return `<div class="bk-fit" data-bk="${laterNo}"></div>`; };
function drawFit(el) {
  el.wide = el.clientWidth;
  if (!el.wide) return;
  const d = el.draw(el.wide);
  el.innerHTML = d.html ?? d;
  d.after?.(el);
  bindGameCards(el);
}
const fitWatch = new ResizeObserver(list => { for (const { target: el } of list) if (!el.isConnected) fitWatch.unobserve(el); else if (Math.abs(el.clientWidth - (el.wide || 0)) > 1) drawFit(el); });
function fitBrackets(root) {
  $$('[data-bk]', root).forEach(el => {
    const draw = later.get(Number(el.dataset.bk));
    if (draw) { el.draw = draw; drawFit(el); fitWatch.observe(el); }
  });
  later.clear();
}
// Box and gap widths for `n` columns in `w` pixels.
function columnFit(w, n) {
  let gap = w < 500 ? 11 : w < 820 ? 22 : 44, cw = Math.floor((w - (n - 1) * gap) / n);
  if (cw > 330) { cw = 330; gap = n > 1 ? Math.min(120, (w - n * cw) / (n - 1)) : 0; }
  return { cw, colw: cw + gap, tier: cw >= 168 ? '' : cw >= 92 ? ` t-abbr${cw < 130 ? ' t-tight' : ''}` : ' t-mini' };
}

// One team's row in a bracket: the winner's fills with the team's color.
function treeRow(t, { seed = null, score = '', win = false, note = '' } = {}) {
  if (!t || typeof t === 'object') return `<div class="tg-r tbd"><span class="tg-nm">${t ? `<span class="tn-f">${esc(t.text)}</span><span class="tn-a">${esc(t.short)}</span>` : 'TBD'}</span></div>`;
  return `<div class="tg-r${win ? ' win' : ''}"${win ? ` style="${teamBlock(t)}"` : ''} title="${esc(t)}"><span class="tg-logo">${logoImg(teamInfo(t), 21)}</span><span class="tg-nm">${seed ? `<small>${seed}</small> ` : ''}<span class="tn-f">${esc(t)}</span><span class="tn-a">${esc(abbrOf(t))}</span></span><b>${score}</b>${note ? `<i>${note}</i>` : ''}</div>`;
}
// One game in a bracket. `state`: 'yes', 'maybe' (only if necessary) or 'no'.
function treeGame(ev, node, seedFn, state = 'yes') {
  const s = S(), g = node.gameId ? gameById(s, node.gameId) : null, code = esc(node.code || node.label);
  if (g) {
    const fin = isFinal(g), w = fin ? winnerOf(g) : null, inn = Math.max(g.homeLine.length, g.awayLine.length), fav = fin ? null : favorite(s, g);
    const row = (t, R) => treeRow(t, { seed: seedFn(t), score: fin ? R : '', win: t === w });
    const right = fin ? (inn !== 7 ? `<span class="tg-inn">${inn} inn.</span>` : '') : `${fav ? `<span class="tg-fav">${esc(abbrOf(fav.team))} ${fav.pct}</span>` : ''}${s.teams[g.home] && s.teams[g.away] ? `<button class="btn sm tg-sim" data-simgame="${g.id}" title="Simulate this game and save the result" aria-label="Simulate this game">🎲</button>` : ''}`;
    return `<div class="bgame tg${fin ? ' final' : ''}" data-game="${g.id}" tabindex="0" title="${esc(fin ? resultText(g) : 'Enter or simulate this game')}"><div class="tg-top"><span>${code}</span><span>${right}</span></div><div class="tg-box">${row(g.away, g.awayR)}${row(g.home, g.homeR)}</div></div>`;
  }
  const [a, b] = nodeTeams(ev, node);
  if (a === 'BYE' || b === 'BYE') { const t = a === 'BYE' ? b : a; return `<div class="bgame tg placeholder bye"><div class="tg-top"><span>${code}</span></div><div class="tg-box">${treeRow(t, { seed: seedFn(t), note: 'Bye' })}</div></div>`; }
  const slot = (t, ref) => { const x = !t && refLabel(ev, ref); return t || (x ? { text: x, short: x.replace(/^Winner of /, 'W ').replace(/^Loser of /, 'L ') } : null); };
  const row = (t, ref) => { const x = slot(t, ref); return treeRow(x, { seed: typeof x === 'string' ? seedFn(x) : null }); };
  return `<div class="bgame tg placeholder"><div class="tg-top"><span>${code}</span><span class="tg-fav">${state === 'maybe' ? 'If needed' : ''}</span></div><div class="tg-box">${row(a, node.a)}${row(b, node.b)}</div></div>`;
}
// A line from a game to the next one, in the winner's color once it's decided.
const treeLine = (d, t) => (t && t !== 'BYE' ? `<path class="under" d="${d}"/><path class="lit" d="${d}" style="stroke:${esc(teamBg(t))}"/>` : `<path d="${d}"/>`);

// Double elimination draws the winners bracket on top, the elimination bracket
// underneath and the championship to the right. A game sits halfway between the
// two that feed it. Click a game for its box score.
const eventBracket = (ev, seedFn, opts = {}) => fitted(w => drawBracket(ev, seedFn, w, opts));
function drawBracket(ev, seedFn, wide, { stack = false } = {}) {
  ensureLayout(ev);
  const byKey = Object.fromEntries(ev.nodes.map(n => [n.key, n]));
  const secOf = n => n.sec || 'W';
  const kids = n => [n.a, n.b].filter(r => r && r.w && byKey[r.w] && secOf(byKey[r.w]) === secOf(n)).map(r => byKey[r.w]);
  const pos = {};
  // Elimination-bracket "games" against a bye never happen; leave them out.
  const hidden = new Set(ev.nodes.filter(n => secOf(n) === 'L' && nodeTeams(ev, n).includes('BYE')).map(n => n.key));
  const sections = ['W', 'L'].filter(sec => ev.nodes.some(n => secOf(n) === sec));
  const double = sections.includes('L');
  // An "if necessary" game that wasn't needed is left out.
  const decidedBy = { g7: 'G6', f3: 'F2', s3: 'S2', ifnec: 'CH' };
  const unneeded = n => !!n.cond && !n.gameId && !!byKey[decidedBy[n.cond]]?.winner && !nodeNeeded(ev, n);
  const finals = ev.nodes.filter(n => secOf(n) === 'F' && !unneeded(n));
  const cols = sections.length ? Math.max(...ev.nodes.filter(n => secOf(n) !== 'F' && !hidden.has(n.key)).map(n => n.col)) + 1 + (finals.length ? 1 : 0) : stack ? 1 : finals.length;
  const { cw: CW, colw: COLW, tier } = columnFit(wide, cols);
  const H = tier === ' t-mini' ? 78 : 86, SLOT = H + 12, HEAD = 28, SEC_GAP = 32;
  const dayText = d => (tier ? d : DAY_NAMES[d] || d);
  let top = 0, maxCol = 0;
  const heads = [];
  for (const sec of sections) {
    const nodes = ev.nodes.filter(n => secOf(n) === sec);
    const fed = new Set(nodes.flatMap(n => kids(n).map(k => k.key)));
    const roots = nodes.filter(n => !fed.has(n.key));
    let slot = 0;
    const secTop = top + (double ? SEC_GAP : 0) + HEAD;
    const place = n => {
      if (pos[n.key]) return pos[n.key].y;
      const ks = kids(n);
      const y = ks.length ? ks.map(place).reduce((a, b) => a + b, 0) / ks.length : secTop + (slot++) * SLOT;
      pos[n.key] = { x: n.col * COLW, y };
      maxCol = Math.max(maxCol, n.col);
      return y;
    };
    roots.forEach(place);
    const cols = [...new Set(nodes.map(n => n.col))].sort((a, b) => a - b);
    for (const c of cols) {
      const first = nodes.find(n => n.col === c && !hidden.has(n.key));
      if (!first) continue;
      const byDay = ev.kind === 'regional' || ev.kind === 'mcws' || ev.kind === 'de';
      heads.push({ x: c * COLW, y: secTop - HEAD, text: byDay || tier ? dayText(first.day) : first.label.replace(/ \(.*\)$/, ''), day: byDay || tier ? null : first.day });
    }
    if (double) heads.push({ x: 0, y: top, text: sec === 'W' ? 'Winners bracket' : 'Elimination bracket', section: true });
    top = secTop + slot * SLOT;
  }
  // Championship column.
  if (finals.length && !sections.length && stack) {
    // A best-of-three series stacked top to bottom (the MCSWS Championship Series).
    finals.forEach((n, i) => {
      const step = H + HEAD + 10;
      pos[n.key] = { x: 0, y: HEAD + i * step };
      heads.push({ x: 0, y: i * step, text: `Game ${i + 1}`, day: n.day });
    });
  } else if (finals.length && !sections.length) {
    // A lone best-of-three series: the games side by side, left to right.
    finals.forEach((n, i) => {
      pos[n.key] = { x: i * COLW, y: HEAD };
      heads.push({ x: i * COLW, y: 0, text: `Game ${i + 1}`, day: n.day });
    });
    top = HEAD + SLOT;
  } else if (finals.length) {
    const x = sections.length ? (maxCol + 1) * COLW : 0;
    const feeders = [finals[0].a, finals[0].b].map(r => r && pos[r.w || r.l]).filter(Boolean);
    const mid = feeders.length ? feeders.reduce((a, p) => a + p.y, 0) / feeders.length : HEAD;
    const start = Math.max(HEAD, mid - ((finals.length - 1) * SLOT) / 2);
    finals.forEach((n, i) => { pos[n.key] = { x, y: start + i * SLOT }; });
    const finalsTitle = ev.kind === 'mcws' ? (tier ? 'Finals' : 'Championship Series') : ev.kind === 'series' ? 'Best of three' : ev.bracket ? 'Bracket final' : ev.kind === 'regional' || ev.kind === 'de' ? (ev.id.startsWith('reg') && !tier ? 'Regional final' : 'Final') : tier ? 'Final' : 'Championship';
    heads.push({ x, y: start - HEAD, text: finalsTitle, day: ev.kind === 'series' || tier ? null : finals[0].day });
    top = Math.max(top, start + finals.length * SLOT);
  }
  const width = Math.max(...Object.values(pos).map(p => p.x)) + CW;
  const height = Math.max(...Object.values(pos).map(p => p.y)) + H + 4;

  // Lines from each feeding game into the game it feeds. Boxes sit under a
  // small label, so a line meets the middle of the box, not of the node.
  const lines = [], meet = 16 + (H - 16) / 2;
  const link = (n, to) => {
    const from = pos[n.key], x1 = from.x + CW, y1 = from.y + meet, x2 = to.x, y2 = to.y + meet, mx = x1 + (Math.min(x2 - x1, 60) / 2) + Math.max(0, x2 - x1 - 60);
    lines.push([treeLine(`M${x1} ${y1}H${mx.toFixed(1)}V${y2}H${x2}`, n.winner), !!n.winner]);
  };
  for (const n of ev.nodes) if (secOf(n) !== 'F') for (const k of kids(n)) if (!hidden.has(k.key)) link(k, pos[n.key]);
  if (finals.length) for (const r of [finals[0].a, finals[0].b]) if (r && pos[r.w]) link(byKey[r.w], pos[finals[0].key]);
  lines.sort((a, b) => a[1] - b[1]);
  return `<div class="bk${tier}" style="width:${width}px;height:${height}px">
    <svg class="bk-lines" width="${width}" height="${height}" aria-hidden="true">${lines.map(l => l[0]).join('')}</svg>
    ${heads.map(h => `<div class="bk-head ${h.section ? 'bk-sec' : ''}" style="left:${h.x}px;top:${h.y}px;${h.section ? '' : `width:${CW}px`}">${esc(h.text)}${h.day ? ` <span class="muted">· ${esc(DAY_NAMES[h.day] || h.day)}</span>` : ''}</div>`).join('')}
    ${ev.nodes.map(n => pos[n.key] && !hidden.has(n.key) ? `<div class="bk-node" style="left:${pos[n.key].x}px;top:${pos[n.key].y}px;width:${CW}px;height:${H}px">${treeGame(ev, n, seedFn, n.cond ? 'maybe' : 'yes')}</div>` : '').join('')}
  </div>`;
}

// The top of an event's card: its name, the host with his logo, the champion.
const hostLine = (s, host) => `<span class="ev-host">Hosted by ${logoImg(teamInfo(host), 20)} <b>${esc(host)}</b>${atField(s, host)}</span>`;
const champPill = (t, label = 'Champion') => (t ? `<a class="ev-champ" href="${teamHref(t)}" style="${teamBlock(t)}"><span class="tg-logo">${logoImg(teamInfo(t), 30)}</span><span>${label}<b>${esc(t)}</b></span></a>` : '');
const evHead = ({ title, sub = '', champ = null, label, logo = '', extra = '' }) => `<div class="ev-head">${logo}<div class="ev-t"><h2>${title}</h2>${sub}</div>${extra}${champPill(champ, label)}</div>`;

// Anchor for an event's card (conference names can have spaces).
const evAnchor = id => `ev-${String(id).replace(/[^A-Za-z0-9_-]+/g, '-')}`;

// A link like #/postseason/2031/regionals/reg-3 opens that season's tab and
// scrolls to that bracket. The address then goes back to #/postseason so the
// season picker and tabs keep working.
export function renderPostseason(arg = '') {
  let focus = null;
  if (arg) {
    const [y, tab, ev] = arg.split('/');
    if (ctx.league.seasons[+y] && +y !== ctx.league.viewYear) { ctx.league.viewYear = +y; resetSeasonUi(); }
    if (tab) ui.postTab = tab;
    focus = ev || null;
    history.replaceState(null, '', '#/postseason');
  }
  renderPostseasonPage();
  // After the router's own scroll-to-top for a new page.
  if (focus) setTimeout(() => {
    const el = document.getElementById(evAnchor(focus));
    if (!el) return;
    el.scrollIntoView({ block: 'start' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1800);
  }, 0);
}

function renderPostseasonPage() {
  const s = S(), p = s.post || {};
  const cfg = ncaaConfig(s);
  const defaultTab = s.phase === 'selection' ? 'field' : 'overview';
  const tabs = { overview: 'Overview', conf: 'Conference tournaments', field: 'Selection', regionals: 'Regionals', ...(hasSupers(cfg) ? { supers: 'Super Regionals' } : {}), bracket: 'Bracket', participants: 'Participants', mcws: s.settings.mcwsName.replace("Men's College Softball World Series", 'MCSWS') };
  if (!ui.postTab || !tabs[ui.postTab]) ui.postTab = defaultTab;
  const left = s.games.filter(g => g.type !== 'regular' && !isFinal(g)).length + (s.phase === 'regular' ? 1 : 0);
  app.innerHTML = `
    <div class="section-head"><h1>${s.year} Postseason</h1><span class="muted">${PHASE_TEXT[s.phase]}</span><span class="spacer"></span>
      ${s.phase !== 'complete' && s.phase !== 'regular' ? '<button class="btn" id="ps-all">🎲 Sim rest of postseason</button>' : ''}</div>
    ${p.champion && !['overview', 'bracket'].includes(ui.postTab) ? `<div class="banner" style="background:linear-gradient(120deg, ${esc(teamInfo(p.champion).color)}, #15171c)">${wsLogo(s, { size: 104, year: true, on: 'sticker', label: false }) || '<span class="trophy">🏆</span>'}<div><div class="small" style="opacity:.8">${s.year} National Champion</div><div class="big">${esc(p.champion)}</div><div class="small" style="opacity:.8">Runner-up: ${esc(p.runnerUp)}</div></div></div><div style="height:16px"></div>` : ''}
    <div class="steps">${Object.entries(tabs).map(([k, l]) => `<a href="#/postseason" data-pt="${k}" class="${ui.postTab === k ? 'active' : ''}">${esc(l)}</a>`).join('')}</div>
    <div id="ps"></div>`;
  $$('[data-pt]').forEach(a => (a.onclick = e => { e.preventDefault(); ui.postTab = a.dataset.pt; renderPostseasonPage(); }));
  if ($('#ps-all')) $('#ps-all').onclick = () => {
    if (!confirm('Simulate the rest of the postseason? The NCAA field is announced as proposed if you haven\'t announced it yet.')) return;
    simAndReport(g => g.type !== 'regular', 'in the postseason', { autoLock: true });
  };
  const root = $('#ps');
  ({ overview: renderOverview, bracket: renderBracket, conf: renderConfTourneys, field: renderField, regionals: renderRegionals, supers: renderSupers, participants: renderParticipants, mcws: renderMcws })[ui.postTab](root);
  fitBrackets(root);
}

// ---------- Overview and Bracket ----------

const gameById = (s, id) => s.games.find(g => g.id === id);
const playedGames = (s, ev, pick = () => true) => (ev?.nodes || []).filter(n => n.gameId && pick(n)).map(n => gameById(s, n.gameId)).filter(g => g && isFinal(g));
const abbrOf = t => teamInfo(t)?.abbr || t;
// "MILW 4, SCSU 3": the winner first.
const scoreLine = g => { const w = winnerOf(g), l = w === g.home ? g.away : g.home, wr = w === g.home ? g.homeR : g.awayR, lr = w === g.home ? g.awayR : g.homeR; return { w, l, wr, lr }; };
const finalsEvent = (s, cfg) => (cfg.wsSize === 8 ? s.post?.mcwsFinals : s.post?.mcws) || null;
const finalsGames = (s, cfg) => { const ev = finalsEvent(s, cfg); return playedGames(s, ev, n => cfg.wsSize === 8 || n.sec === 'F'); };

function postStages(s, cfg) {
  const p = s.post || {}, ph = s.phase;
  const confs = Object.values(p.confT || {}), crowned = confs.filter(e => e.champion).length;
  const order = ['regular', 'conf', 'selection', 'regionals', 'supers', 'mcws', 'complete'];
  const at = order.indexOf(ph);
  const state = key => { const i = order.indexOf(key); return at > i ? 'done' : at === i ? 'now' : 'next'; };
  const regs = p.regionals || [], regDone = regs.filter(e => e.champion).length;
  const sups = p.supers || [], supDone = sups.filter(e => e.champion).length;
  const bw = (p.mcwsBrackets || []).filter(e => e.champion).map(e => e.champion);
  const out = [
    { key: 'conf', tab: 'conf', title: 'Conference tournaments', state: state('conf'), sub: confs.length ? `${crowned} of ${confs.length} champions crowned` : 'After the regular season' },
    { key: 'selection', tab: 'field', title: 'Selection', state: state('selection'), sub: p.regionals ? `${fieldSize(cfg)}-team field announced` : p.field ? `${fieldSize(cfg)}-team field proposed` : `${fieldSize(cfg)}-team field` },
    { key: 'regionals', tab: 'bracket', title: 'Regionals', state: state('regionals'), sub: regs.length ? `${regDone} of ${regs.length} decided` : `${cfg.regionals} sites` },
  ];
  if (hasSupers(cfg)) out.push({ key: 'supers', tab: 'supers', title: 'Super Regionals', state: state('supers'), sub: sups.length ? `${supDone} of ${sups.length} decided` : `${cfg.regionals / 2} series` });
  out.push({ key: 'mcws', tab: 'mcws', title: s.settings.mcwsName, state: state('mcws'),
    sub: p.champion ? `${p.champion} vs ${p.runnerUp} in the finals` : bw.length ? `Bracket winners: ${bw.join(', ')}` : p.mcws || p.mcwsBrackets ? 'Under way' : `${cfg.wsSize} teams` });
  out.push({ key: 'champ', tab: 'mcws', title: 'Champion', state: p.champion ? 'champ' : 'next', sub: p.champion || 'To be decided' });
  return out;
}

function renderOverview(root) {
  const s = S(), p = s.post || {}, cfg = ncaaConfig(s), y = s.year;
  const stages = postStages(s, cfg);
  const track = `<div class="ps-track" style="--n:${stages.length}">${stages.map(st => `<a href="#/postseason" data-pt="${st.tab}" class="ps-stage ${st.state}"><b>${esc(st.title)}</b><span>${esc(st.sub)}</span></a>`).join('')}</div>`;
  const recs = records(s);

  let champ = '';
  if (p.champion) {
    const c = p.champion, ti = teamInfo(c), r = recs[c] || { w: 0, l: 0 }, v = mcwsVenue(s);
    const games = finalsGames(s, cfg);
    const won = games.filter(g => winnerOf(g) === c).length, lost = games.length - won;
    const nat = shownSeed(s, c);
    const where = [v.stadium, v.city ? v.city.split(',')[0] : ''].filter(Boolean).join(', ');
    champ = `<div class="ps-champ" style="--cc:${esc(ti.color || '#0b0d10')}">
      ${wsLogo(s, { size: 150, year: true, on: 'sticker' }) || plateBadge({ head: 'Champions', mid: wsShort(s.settings.mcwsName), year: y, size: 96, title: `${y} ${s.settings.mcwsName} champions` })}
      <div class="ps-champ-main"><div class="ps-kicker">${esc(s.settings.mcwsName)} champion${where ? ` · ${esc(where)}` : ''}</div>
        <h2><a href="${teamHref(c)}">${esc(c)}</a></h2>
        <div class="ps-champ-sub">${r.w}–${r.l}${nat ? ` · No. ${nat} national seed` : ''}${p.runnerUp ? ` · beat ${esc(p.runnerUp)} ${won}–${lost} in the finals` : ''}</div></div>
      ${games.length ? `<div class="ps-series">${games.map((g, i) => { const x = scoreLine(g); return `<div class="ps-sg" data-game="${g.id}" tabindex="0"><span>Game ${i + 1}</span><span>${esc(x.w)} <b>${x.wr}</b>, ${esc(x.l)} <b>${x.lr}</b></span></div>`; }).join('')}</div>` : ''}
    </div>`;
  }

  const tile = ({ href, color, ink, head, body, sub, team: t }) => `<a class="ps-tile" href="${href}"><div class="ps-th" style="background:${esc(color)};color:${esc(ink || readableOn(color))}">${head}</div>
    <div class="ps-tb">${t ? `<span class="ps-tm">${logoImg(teamInfo(t), 22)}<b>${esc(t)}</b></span>` : `<b class="muted">${body || 'To be decided'}</b>`}${sub ? `<span class="ps-ts">${sub}</span>` : ''}</div></a>`;

  const confs = Object.values(p.confT || {}).sort((a, b) => a.conf.localeCompare(b.conf));
  const confTiles = confs.map(ev => {
    const ci = confInfo(ev.conf), top = ev.seeds?.[0];
    const games = playedGames(s, ev), last = games[games.length - 1];
    let sub = '';
    if (ev.champion && last) { const x = scoreLine(last); sub = `Beat ${esc(x.l)} ${x.wr}–${x.lr} in the final`; }
    if (ev.champion && top) sub += top === ev.champion ? `${sub ? ' · ' : ''}won as the No. 1 seed` : `${sub ? ' · ' : ''}No. 1 seed ${esc(top)} fell short`;
    if (!ev.champion) sub = top ? `No. 1 seed: ${esc(top)}` : '';
    return tile({ href: `#/postseason/${y}/conf/${ev.id}`, color: ci.color || '#555555', head: `${confLogo(ev.conf, 20)}<span>${esc(ci.abbr || ev.conf)} · ${esc(ev.conf)}</span>`, team: ev.champion, body: 'In progress', sub });
  }).join('');

  const regTiles = (p.regionals || []).map(ev => {
    const w = ev.champion;
    const sub = w ? (w === ev.host ? 'Host held serve' : `Knocked out host ${esc(ev.host)}`) : `Hosted by ${esc(ev.host)}`;
    return tile({ href: `#/postseason/${y}/regionals/${ev.id}`, color: 'var(--board)', ink: '#ffffff', head: `<span>${esc(ev.name)}</span>`, team: w, body: 'In progress', sub });
  }).join('');
  const supTiles = (p.supers || []).map(ev => tile({ href: `#/postseason/${y}/supers/${ev.id}`, color: 'var(--board)', ink: '#ffffff', head: `<span>${esc(ev.name)}</span>`, team: ev.champion, body: 'In progress', sub: ev.seeds.map(esc).join(' vs ') })).join('');
  const wsEvs = p.mcwsBrackets || (p.mcws ? [p.mcws] : []);
  const wsTiles = wsEvs.map(ev => tile({ href: `#/postseason/${y}/mcws`, color: 'var(--hi)', ink: 'var(--hi-ink)', head: `${wsLogo(s, { size: 30, on: 'sticker', label: false })}<span>${esc(wsShort(s.settings.mcwsName))}${ev.name ? ` · ${esc(ev.name)}` : ''}</span>`, team: ev.champion, body: 'In progress', sub: ev.seeds.map(esc).join(' · ') })).join('');

  const sec = (title, note, tiles) => tiles ? `<div class="ps-sec"><h2>${title}</h2><span class="muted">${note}</span></div><div class="ps-tiles">${tiles}</div>` : '';
  root.innerHTML = `${track}${champ}${wsAwardsSection(s)}
    ${sec('Conference champions', 'Automatic bids', confTiles)}
    ${sec('Regional winners', p.regionals ? `${p.regionals.length} sites` : '', regTiles)}
    ${sec('Super regional winners', '', supTiles)}
    ${sec(esc(s.settings.mcwsName), cfg.wsSize === 8 ? 'Bracket winners meet in the finals' : '', wsTiles)}
    ${!confs.length ? `<div class="empty">The postseason starts when the regular season ends: conference tournaments first, then the ${fieldSize(cfg)}-team NCAA field.</div>` : ''}`;
  $$('[data-pt]', root).forEach(a => (a.onclick = e => { e.preventDefault(); ui.postTab = a.dataset.pt; renderPostseasonPage(); }));
  $$('.ps-sg[data-game]', root).forEach(el => { el.onclick = () => openGame(Number(el.dataset.game)); el.onkeydown = e => { if (e.key === 'Enter') openGame(Number(el.dataset.game)); }; });
}

// A team's games in an event as small diamonds, wins in a row joined.
function runMarks(s, ev, t) {
  const l = playedGames(s, ev).filter(g => g.home === t || g.away === t).map(g => winnerOf(g) === t), x = i => 7 + i * 13;
  return `<svg class="nb-run" width="${Math.max(1, l.length) * 13 + 1}" height="14" role="img" aria-label="${l.filter(Boolean).length}-${l.filter(w => !w).length}">${l.map((w, i) => (w && l[i - 1] ? `<path class="j" d="M${x(i - 1)} 7H${x(i)}"/>` : '')).join('')}${l.map((w, i) => `<path class="${w ? 'w' : 'l'}" d="M${x(i)} 2.200l4.800 4.800-4.800 4.800-4.800-4.800z"/>`).join('')}</svg>`;
}

// The whole NCAA tournament on one page: regionals (and super regionals) on the
// outside, the MCSWS in the middle and the title series underneath. Each
// winner's color runs along a line to its next stop. Click any of them and its
// bracket opens in a pop-up.
function renderBracket(root) {
  const s = S(), p = s.post || {}, cfg = ncaaConfig(s);
  if (!p.regionals) { root.innerHTML = `<div class="empty">The bracket fills in once the NCAA field is announced.</div>`; return; }
  const sd = t => shownSeed(s, t), supers = hasSupers(cfg), n = cfg.wsSize, short = esc(wsShort(s.settings.mcwsName));
  // Slot k of the MCSWS (path k) and the events that feed it.
  const regAt = k => p.regionals.find(e => (e.path ?? p.regionals.indexOf(e)) === k);
  const supAt = k => (p.supers || []).find(e => (e.path ?? p.supers.indexOf(e)) === k);
  const feeders = k => supers ? [regAt(k), regAt(p.regionals.length - 1 - k)].filter(Boolean) : [regAt(k)].filter(Boolean);
  const slotTeam = k => (supers ? supAt(k)?.champion : regAt(k)?.champion) || null;
  const slotName = k => supers ? (supAt(k)?.name || `Super Regional ${k + 1}`) : (regAt(k)?.name || `Regional ${k + 1}`);
  const sides = n === 8 ? [[0, 3, 4, 7], [1, 2, 5, 6]] : [[0, 3], [1, 2]];
  const row = (t, ev) => { const win = ev?.champion === t; return `<div class="nb-r${win ? ' win' : ''}${ev?.champion && !win ? ' out' : ''}" data-t="${esc(t)}"${win ? ` style="${teamBlock(t)}"` : ''}><span class="tg-logo">${logoImg(teamInfo(t), 22)}</span>${sd(t) ? `<span class="nb-seed" title="National seed">${sd(t)}</span>` : ''}<span class="nb-tm" title="${esc(t)}"><span class="tn-f">${esc(t)}</span><span class="tn-a">${esc(abbrOf(t))}</span></span>${ev ? runMarks(s, ev, t) : ''}</div>`; };
  const wait = name => `<div class="nb-r wait"><span class="nb-tm">Winner of ${esc(name)}</span></div>`;
  const pod = (ev, title, sub = '', cls = '') => `<button type="button" class="nb-pod ${cls}" data-pod="${esc(ev.id)}" title="Open this bracket"><span class="nb-ph"><b>${title}</b>${sub}</span>${ev.seeds.map((t, i) => `${i === ev.seeds.length - 2 && playInTeams(ev).length ? '<span class="pi-line">Play-in game</span>' : ''}${row(t, ev)}`).join('')}</button>`;
  const hostTag = ev => `<span class="nb-host">host ${logoImg(teamInfo(ev.host), 16)} <span class="tn-f">${esc(ev.host)}</span><span class="tn-a">${esc(abbrOf(ev.host))}</span></span>`;
  const reg = ev => pod(ev, esc(ev.name.replace(/ Regional$/, '')), hostTag(ev));
  const sup = k => (supAt(k) ? pod(supAt(k), esc(supAt(k).name), '', 'nb-sup') : `<div class="nb-pod nb-sup"><span class="nb-ph"><b>Super Regional ${k + 1}</b></span>${feeders(k).map(ev => (ev.champion ? row(ev.champion) : wait(ev.name))).join('')}</div>`);
  const side = ks => ks.map(k => `<div class="nb-slot"><div class="nb-regs">${feeders(k).map(reg).join('')}</div>${supers ? sup(k) : ''}</div>`).join('');
  const ws = (ev, title, ks) => (ev ? pod({ ...ev, seeds: [...ev.seeds].sort((x, y) => ks.findIndex(k => slotTeam(k) === x) - ks.findIndex(k => slotTeam(k) === y)) }, title, '', 'nb-ws')
    : `<div class="nb-pod nb-ws"><span class="nb-ph"><b>${title}</b></span>${ks.map(k => (slotTeam(k) ? row(slotTeam(k)) : wait(slotName(k)))).join('')}</div>`);
  const v = mcwsVenue(s), mid = n === 8 ? [0, 1].map(i => ws(p.mcwsBrackets?.[i], `${hasWsLogo(s) ? '' : `${short} `}Bracket ${'AB'[i]}`, sides[i])).join('') : ws(p.mcws, short, [...sides[0], ...sides[1]]);

  // The title series as one big card.
  const fin = finalsEvent(s, cfg), games = finalsGames(s, cfg), champ = p.champion, open = finalsPair(s, cfg, fin);
  const pair = champ ? [p.runnerUp, champ] : open, wins = t => games.filter(g => winnerOf(g) === t).length, lead = champ || (pair && wins(pair[0]) !== wins(pair[1]) ? pair.reduce((x, y) => (wins(x) > wins(y) ? x : y)) : null);
  const tside = t => `<div class="gd-side${champ && t !== champ ? ' lost' : ''}"${champ && t !== champ ? '' : ` style="${teamBlock(t)}"`}><div class="gd-row"><a class="ga-logo" href="${teamHref(t)}">${logoImg(teamInfo(t), 38)}</a><b class="gd-score">${wins(t)}</b></div><div class="gd-name">${sd(t) ? `<span class="ga-rk">${sd(t)}</span> ` : ''}<a class="team-link" href="${teamHref(t)}">${esc(t)}</a></div></div>`;
  const title = pair ? `<h2>Championship series</h2><div class="nb-title bx"><div class="gd-sides">${pair.map(tside).join('')}<div class="gd-dia"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 4 96 50 50 96 4 50Z" fill="#fff" stroke="${esc(lead ? teamBg(lead) : '#586377')}" stroke-width="5" stroke-linejoin="round"/></svg><span><b>${champ ? 'Champs' : 'Finals'}</b><small>${champ ? `${short} ${s.year}` : 'Best of 3'}</small></span></div></div></div>
      ${games.length ? `<div class="bx-series nb-games">${games.map((g, i) => { const x = scoreLine(g); return `<button type="button" class="bx-sg" data-fin="${g.id}">${baseMark(teamBg(x.w))}Game ${i + 1}: ${esc(abbrOf(x.w))} ${x.wr}-${x.lr}</button>`; }).join('')}</div>` : ''}`
    : `<h2>Championship series</h2><div class="empty">The last two teams standing in the ${short} play a best-of-three series.</div>`;
  root.innerHTML = `<div class="nb ${n === 8 ? 'nb-8' : 'nb-4'}${supers ? ' nb-with-sup' : ''}"><svg class="bk-lines nb-lines" aria-hidden="true"></svg><div class="nb-side">${side(sides[0])}</div><div class="nb-center">${wsLogo(s, { size: 132, year: true, cls: 'nb-logo' })}${mid}<p class="small muted">${esc([v.stadium, v.city].filter(Boolean).join(', '))}</p></div><div class="nb-side nb-right">${side(sides[1])}</div></div>${title}`;

  // Lines from each winner's row to his row in the next event.
  const board = $('.nb', root), next = {};
  for (const k of sides.flat()) for (const ev of feeders(k)) next[ev.id] = supers ? supAt(k)?.id : 'ws';
  for (const e of p.supers || []) next[e.id] = 'ws';
  const lines = () => {
    const o = board.getBoundingClientRect(), out = [], used = {}, box = e => { const q = e.getBoundingClientRect(); return { l: q.left - o.left, r: q.right - o.left, y: (q.top + q.bottom) / 2 - o.top }; };
    for (const ev of [...p.regionals, ...(p.supers || [])]) if (ev.champion) {
      const from = $$(`[data-pod="${ev.id}"] [data-t]`, board).find(x => x.dataset.t === ev.champion);
      const to = $$(next[ev.id] === 'ws' ? '.nb-ws [data-t]' : supers && !p.supers ? '.nb-sup [data-t]' : `[data-pod="${next[ev.id]}"] [data-t]`, board).find(x => x.dataset.t === ev.champion);
      if (!from || !to) continue;
      const f = box(from), t = box(to), right = t.l > f.r, x1 = right ? f.r : f.l, x2 = right ? t.l : t.r, w = Math.abs(x2 - x1);
      if (!right && !(t.r < f.l)) continue; // stacked on a phone: no lines
      const key = `${next[ev.id]}${right}${Math.round(x1)}`, j = (used[key] = (used[key] ?? -1) + 1), m = x1 + (right ? 1 : -1) * w * [0.38, 0.62, 0.5, 0.26][j % 4];
      out.push(treeLine(`M${x1} ${f.y}H${m}V${t.y}H${x2}`, ev.champion));
    }
    const svg = $('.nb-lines', board); svg.setAttribute('width', board.offsetWidth); svg.setAttribute('height', board.offsetHeight); svg.innerHTML = out.join('');
  };
  lines();
  new ResizeObserver((_, me) => (board.isConnected ? lines() : me.disconnect())).observe(board);

  $$('[data-pod]', root).forEach(b => (b.onclick = () => podPopup(b.dataset.pod)));
  $$('[data-fin]', root).forEach(b => (b.onclick = () => openGame(Number(b.dataset.fin))));
  // Back to the pop-up after a game opened from it is closed, or after a sim in it.
  if (ui.pod && (!modal.open || modal.className === 'bk-modal')) podPopup(ui.pod);
}
// The two finalists once they are known.
const finalsPair = (s, cfg, ev) => { if (!ev) return null; if (cfg.wsSize === 8) return ev.seeds?.length === 2 ? ev.seeds : null; const f = ev.nodes.find(n => n.key === 'F1'), t = f && nodeTeams(ev, f); return t && t[0] && t[1] ? t : null; };

// One regional, super regional or MCSWS bracket in a pop-up.
function podPopup(id) {
  const s = S(), p = s.post || {}, ev = [...(p.regionals || []), ...(p.supers || []), ...(p.mcwsBrackets || []), ...(p.mcws ? [p.mcws] : [])].find(e => e.id === id);
  if (!ev) { ui.pod = null; return; }
  const v = mcwsVenue(s), tab = id.startsWith('reg') ? 'regionals' : id.startsWith('sup') ? 'supers' : 'mcws', short = esc(wsShort(s.settings.mcwsName));
  ui.pod = id;
  modal.className = 'bk-modal';
  modal.innerHTML = `<div class="bkm-head">${evHead({ title: tab === 'mcws' ? `${short}${ev.name ? ` ${esc(ev.name)}` : ''}` : esc(ev.name), champ: ev.champion, label: tab === 'mcws' ? (ev.id === 'mcws' ? 'Champion' : 'Bracket winner') : tab === 'supers' || !hasSupers(ncaaConfig(s)) ? `To the ${short}` : 'Advances', logo: tab === 'mcws' ? wsLogo(s, { size: 64, label: false }) : '', sub: ev.host ? hostLine(s, ev.host) : `<span class="ev-host">${esc([v.stadium, v.city].filter(Boolean).join(', '))}</span>` })}<button class="ga-x" data-x aria-label="Close">✕</button></div>
    <div class="bkm-body">${eventBracket(ev, t => shownSeed(s, t))}</div>
    <div class="modal-foot"><a class="btn" href="#/postseason/${s.year}/${tab}/${esc(id)}">Full page</a><span class="spacer"></span><button class="btn primary" data-x>Close</button></div>`;
  modal.onclose = () => { if (modal.open) return; modal.className = ''; ui.pod = null; };
  $$('[data-x]', modal).forEach(b => (b.onclick = () => modal.close()));
  $$('a[href]', modal).forEach(a => a.addEventListener('click', () => { ui.pod = null; modal.close(); }));
  if (!modal.open) modal.showModal();
  fitBrackets(modal);
}
window.addEventListener('hashchange', () => { ui.pod = null; });

// Conference tournament formats: the built-in ones, then the bracket
// builder's that fit the conference. A season keeps its own copy of a bracket it uses.
function formatOptions(s, conf, current, size, note = false) {
  const n = Object.values(s.teams).filter(t => t.conference === conf).length;
  const lib = (ctx.league.brackets || []).filter(b => b.teams <= n);
  const own = Object.values(s.settings.customBrackets || {}).filter(b => b.teams <= n && !lib.some(x => x.id === b.id));
  const opt = (v, l) => `<option value="${esc(v)}" ${v === current ? 'selected' : ''}>${esc(l)}</option>`;
  const custom = [...lib, ...own].map(b => opt(`custom:${b.id}`, `${b.name} (${b.teams} teams)`)).join('');
  return CONF_FORMATS.filter(([k]) => note || k !== 'playin' || size >= 5).map(([k, l]) => opt(k, `${l}${k === 'playin' && size < 5 ? ' (top 5 or more; double elimination for now)' : ''}`)).join('') + (custom ? `<optgroup label="Your brackets">${custom}</optgroup>` : '');
}
function adoptBracket(s, value) {
  if (!isCustomFormat(value)) return null;
  const id = value.slice(7), b = (ctx.league.brackets || []).find(x => x.id === id) || s.settings.customBrackets?.[id];
  if (!b) return null;
  (s.settings.customBrackets ||= {})[id] = JSON.parse(JSON.stringify(b));
  return b;
}
// A custom bracket, day by day: the pools' standings, then each day's games.
function customBracketView(ev) {
  const s = S(), seedFn = t => ev.seeds.indexOf(t) + 1 || null;
  const pools = (ev.pools || []).map(p => {
    const st = poolStandings(ev, p.key);
    return `<div class="cb-pool"><div class="cb-head">${esc(p.name)}</div><table class="cb-table"><tbody>${(st?.teams || []).map((r, i) => `<tr><td class="num muted">${i + 1}</td><td>${team(r.team, { size: 18 })}</td><td class="num"><b>${r.w}-${r.l}</b></td><td class="num muted">${r.f}–${r.a}</td></tr>`).join('')}</tbody></table></div>`;
  }).join('');
  const days = CB_DAYS.filter(d => ev.nodes.some(n => n.day === d)), byKey = Object.fromEntries(ev.nodes.map(n => [n.key, n]));
  const draw = w => {
    const { cw, colw, tier } = columnFit(w, days.length);
    const state = n => (n.cond ? { no: 'no', yes: 'yes' }[cbCondState(ev, n)] || 'maybe' : 'yes');
    const col = d => ev.nodes.filter(n => n.day === d && state(n) !== 'no').sort((x, y) => x.t - y.t).map(n => `<div class="cb-node" data-node="${esc(n.key)}">${treeGame(ev, n, seedFn, state(n))}</div>`).join('');
    const html = `<div class="bk cb-days${tier}" style="grid-template-columns:repeat(${days.length},${cw}px);column-gap:${colw - cw}px"><svg class="bk-lines" aria-hidden="true"></svg>${days.map(d => `<div class="cb-day"><div class="bk-head">${tier ? d : DAY_NAMES[d]}</div>${col(d)}</div>`).join('')}</div>`;
    // Lines from each game to the one its winner plays the next day.
    const after = el => {
      const box = $('.cb-days', el), o = box.getBoundingClientRect(), at = {}, svg = $('.bk-lines', el), out = [];
      $$('[data-node]', el).forEach(x => { const q = $('.tg-box', x).getBoundingClientRect(); at[x.dataset.node] = { l: q.left - o.left, r: q.right - o.left, y: (q.top + q.bottom) / 2 - o.top }; });
      for (const n of ev.nodes) for (const ref of [n.a, n.b]) {
        const f = ref?.w && at[ref.w], t = at[n.key];
        if (f && t && days.indexOf(n.day) - days.indexOf(byKey[ref.w].day) === 1) { const m = (f.r + t.l) / 2; out.push(treeLine(`M${f.r} ${f.y}H${m}V${t.y}H${t.l}`, byKey[ref.w].winner)); }
      }
      svg.setAttribute('width', box.offsetWidth); svg.setAttribute('height', box.offsetHeight); svg.innerHTML = out.join('');
    };
    return { html, after };
  };
  return `${pools ? `<div class="cb-pools">${pools}</div>` : ''}${fitted(draw)}`;
}

function renderConfTourneys(root) {
  const s = S(), p = s.post || {};
  if (s.phase === 'regular') {
    const left = s.games.filter(g => g.type === 'regular' && !isFinal(g)).length;
    const confs = conferences(s);
    root.innerHTML = `<div class="hint">Conference tournaments are seeded and start automatically when the regular season ends (${left} game${left === 1 ? '' : 's'} left). Tournament sizes can be changed on the Standings page until then. Projected seeds:</div>
      <div class="grid" style="margin-top:14px">${confs.map(c => {
        const { size, custom } = customPlan(s, c);
        const seeds = confTourneySeeds(s, c).slice(0, size);
        return `<div class="card"><div class="row"><a href="${confHref(c)}">${confLogo(c, 26)}</a><h3 style="margin:0">${esc(c)} Tournament</h3><span class="spacer"></span><span class="muted small">${custom ? `Top ${size}, ${esc(custom.name)}` : size ? `Top ${size}, ${confFormatName(confKind(s.settings.confFormat?.[c], size)).toLowerCase()}` : 'No tournament: regular-season champion gets the bid'}</span></div>
          ${size ? hostPicker(s, c) : ''}
          <ol class="seedlist">${seeds.map(t => `<li>${team(t)}</li>`).join('')}</ol></div>`;
      }).join('')}</div>`;
    bindHostPickers(root);
    return;
  }
  const evs = Object.values(p.confT || {});
  const anyOpen = s.games.some(g => g.type === 'conf' && !isFinal(g));
  root.innerHTML = `${anyOpen ? '<div class="row" style="margin-bottom:12px"><a class="btn" href="#/brackets">Bracket builder</a><span class="spacer"></span><button class="btn primary" id="ct-sim">🎲 Sim conference tournaments</button></div>' : ''}
    ${evs.map(ev => {
      const started = ev.nodes.some(n => n.gameId && s.games.find(g => g.id === n.gameId && isFinal(g)));
      return `<div class="card" id="${evAnchor(ev.id)}">${evHead({ title: `${esc(ev.conf)} Tournament`, logo: `<a href="${confHref(ev.conf)}">${confLogo(ev.conf, 40)}</a>`, champ: ev.champion, sub: hostPicker(s, ev.conf, ev), extra: started ? `<span class="muted small">${esc(ev.kind === 'custom' ? ev.bracketName : confFormatName(ev.kind))}</span>` : `${ev.size >= 3 || ev.kind === 'custom' ? `<select class="sm-select" data-cformat="${esc(ev.conf)}" aria-label="${esc(ev.conf)} tournament format">${formatOptions(s, ev.conf, ev.kind === 'custom' ? `custom:${ev.bracketId}` : ev.kind, ev.size)}</select>` : ''}<button class="btn sm" data-reseed="${esc(ev.conf)}">Edit seeds</button>` })}
        ${ev.kind === 'custom' ? customBracketView(ev) : eventBracket(ev, t => ev.seeds.indexOf(t) + 1 || null)}</div>`;
    }).join('')}
    ${!evs.length ? '<div class="empty">No conference tournaments this season.</div>' : ''}`;
  if ($('#ct-sim', root)) $('#ct-sim', root).onclick = () => simAndReport(g => g.type === 'conf', 'in the conference tournaments');
  $$('[data-reseed]', root).forEach(b => (b.onclick = () => editSeeds(b.dataset.reseed)));
  bindHostPickers(root);
  $$('[data-cformat]', root).forEach(sel => (sel.onchange = () => {
    const b = adoptBracket(s, sel.value);
    try { setConfFormat(s, sel.dataset.cformat, sel.value); } catch (e) { return toast(e.message, true); }
    changed(); toast(`${sel.dataset.cformat} Tournament: ${b ? b.name : confFormatName(sel.value).toLowerCase()}.`);
  }));
}

// Tournament host: any school in the conference. It can be changed until
// the tournament is over; games already played stay where they were.
function hostPicker(s, conf, ev = null) {
  const host = ev?.host || confHost(s, conf);
  const teams = Object.values(s.teams).filter(t => t.conference === conf).map(t => t.school).sort();
  const locked = !!ev?.champion;
  const inField = !ev || ev.seeds.includes(host);
  return `<div class="host-row">${hostLine(s, host)}<span>${inField ? '' : ` <span class="muted">(didn't qualify; every game is still played there)</span>`}</span>
    ${locked ? '' : `<label class="muted" style="display:inline-flex;align-items:center;gap:6px">Change <select class="sm-select" data-host="${esc(conf)}" aria-label="${esc(conf)} tournament host">${teamOptions(host, { blank: false, list: teams })}</select></label>`}</div>`;
}
function bindHostPickers(root) {
  const s = S();
  $$('[data-host]', root).forEach(sel => (sel.onchange = () => {
    setConfHost(s, sel.dataset.host, sel.value);
    changed(); toast(`The ${sel.dataset.host} Tournament is now at ${sel.value}.`);
  }));
}

function editSeeds(conf) {
  const s = S(), ev = s.post.confT[conf];
  const teams = Object.values(s.teams).filter(t => t.conference === conf).map(t => t.school).sort();
  modal.innerHTML = `<div class="modal-head"><h2>${esc(conf)} Tournament seeds</h2><button class="btn ghost" data-x>✕</button></div>
    <div class="modal-body stack">${ev.seeds.map((t, i) => `<label class="field">Seed ${i + 1} <select data-seed="${i}">${teamOptions(t, { blank: false, list: teams })}</select></label>`).join('')}</div>
    <div class="modal-foot"><span class="spacer"></span><button class="btn" data-x>Cancel</button><button class="btn primary" id="sd-save">Save seeds</button></div>`;
  $$('[data-x]', modal).forEach(b => (b.onclick = () => modal.close()));
  modal.onclose = () => ctx.render();
  $('#sd-save', modal).onclick = () => {
    const seeds = $$('[data-seed]', modal).map(x => x.value);
    if (new Set(seeds).size !== seeds.length) return toast('Each team can only have one seed.', true);
    try { reseedConfTourney(s, conf, seeds); } catch (e) { return toast(e.message, true); }
    modal.close(); changed(); toast('Seeds saved.');
  };
  modal.showModal();
}

const IX = () => indexName(S());
const COMMITTEE_TEXT_TIERS = () => `team-by-team comparisons: Tier 1 ${IX()}, Q1 wins, Q4 losses; then Tier 2; then Tier 3`;
const COMMITTEE_TEXT_INDEX = () => `the ${IX()}: at-large teams in ${IX()} order, then seeds in ${IX()} order`;
const straightIndex = () => S().settings?.committee === 'index';
const COMMITTEE_TEXT = () => (straightIndex() ? COMMITTEE_TEXT_INDEX() : COMMITTEE_TEXT_TIERS());
// The committee's criteria, for a collapsible note on the Selection and Bracketology tabs.
const committeeBox = (open = false) => straightIndex() ? `<details class="card small committee-box"${open ? ' open' : ''}><summary><b>How the committee picks and seeds teams</b></summary>
  <p class="muted" style="margin:8px 0 0">The committee goes straight down the ${IX()}, as in the real NPI sports: automatic bids first, then at-large teams in ${IX()} order until the field is full, and the seeds in ${IX()} order. Quadrant records, strength of schedule and head-to-head are on the sheet for reference. (Settings → Season can bring back the tiers.)</p></details>` : `<details class="card small committee-box"${open ? ' open' : ''}><summary><b>How the committee compares teams</b></summary>
  <p class="muted" style="margin:8px 0 6px">Teams are compared two at a time. In each tier, every criterion goes to the better team; whoever wins more of the tier's criteria is ranked higher. A tier only matters if the one before it is even.</p>
  <ol class="tier-list">${COMMITTEE_TIERS.map((t, i) => `<li><b>${t.name}${i === 2 ? ' (splitting hairs)' : ''}:</b> ${t.items.map(([k, l]) => (k === 'rpi' ? IX() : l)).join(', ')}</li>`).join('')}</ol>
  <p class="muted" style="margin:6px 0 0">Ranking works one matchup at a time: teams start in ${IX()} order, and each team moves up past every team it beats in a comparison until it meets one that beats it. If A beats B, then C is compared with B; if C wins, C is compared with A. The same comparisons pick the at-large teams (across the league) and set the seeds (within the field). Win percentages only count when both teams have games in that quadrant; fewer losses is better.</p></details>`;
const QHEAD = ['Q1', 'Q2', 'Q3', 'Q4'].map((q, i) => `<th class="num q${i + 1}" title="Record in ${q} games (see the note below the table)">${q}</th>`).join('');
const quadText = n => { const C = quadCuts(n), r = (loc, k) => `${k ? C[loc][k - 1] + 1 : 1}-${C[loc][k]}`;
  return `Quadrants follow the NCAA team sheet: a game's quadrant depends on the opponent's ${IX()} rank and where it was played. Q1 is home vs. ${IX()} ${r('home', 0)}, neutral ${r('neutral', 0)}, away ${r('away', 0)}; Q2 home ${r('home', 1)}, neutral ${r('neutral', 1)}, away ${r('away', 1)}; Q3 home ${r('home', 2)}, neutral ${r('neutral', 2)}, away ${r('away', 2)}; Q4 is everything else. For the committee, Q1 and Q2 wins count most and Q3 and Q4 losses hurt most.`; };

// Dragging teams around the Selection list. With a mouse, press anywhere on a
// row; with a finger, its handle (⠿). `onDrop(team, slot)`: slot is the row the
// team lands in front of, counting the cut line as a row. The page scrolls when
// the pointer nears the top or bottom of the window.
function dragTeams(tbody, label, onDrop) {
  tbody.addEventListener('pointerdown', e => {
    const row = e.target.closest('tr[data-t]'), handle = e.target.closest('[data-drag]');
    if (!row || e.button > 0 || (!handle && (e.pointerType !== 'mouse' || e.target.closest('button, a')))) return;
    e.preventDefault(); if (handle) handle.focus();
    const rows = [...tbody.querySelectorAll('tr')], from = rows.indexOf(row), x0 = e.clientX, y0 = e.clientY;
    let slot = from, x = x0, y = y0, raf = 0, ghost = null;
    const place = () => {
      slot = rows.length;
      for (let i = 0; i < rows.length; i++) { const b = rows[i].getBoundingClientRect(); if (y < b.top + b.height / 2) { slot = i; break; } }
      const still = slot === from || slot === from + 1;
      rows.forEach((rw, i) => { rw.classList.toggle('drop-before', !still && i === slot); rw.classList.toggle('drop-after', !still && slot === rows.length && i === slot - 1); });
      ghost.style.transform = `translate(${x + 14}px, ${y - 18}px)`; ghost.textContent = still ? row.dataset.t : label(row.dataset.t, slot);
    };
    const start = () => {
      ghost = document.createElement('div'); ghost.className = 'drag-ghost'; document.body.append(ghost);
      row.classList.add('dragging'); document.body.classList.add('is-dragging');
      const scroll = () => { const edge = 70, h = window.innerHeight, dy = y < edge + 50 ? -(edge + 50 - y) / 4 : y > h - edge ? (y - (h - edge)) / 3 : 0; if (dy) { window.scrollBy(0, dy); place(); } raf = requestAnimationFrame(scroll); };
      raf = requestAnimationFrame(scroll);
    };
    const move = ev => { x = ev.clientX; y = ev.clientY; if (!ghost && Math.hypot(x - x0, y - y0) > 5) start(); if (ghost) place(); };
    const up = ev => {
      cancelAnimationFrame(raf); for (const k of ['pointermove', 'pointerup', 'pointercancel']) window.removeEventListener(k, k === 'pointermove' ? move : up);
      if (!ghost) return;
      ghost.remove(); document.body.classList.remove('is-dragging'); rows.forEach(rw => rw.classList.remove('dragging', 'drop-before', 'drop-after'));
      // The click that ends a drag isn't a click on the row.
      const eat = c => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 60); 
      if (ev.type === 'pointerup' && slot !== from && slot !== from + 1) onDrop(row.dataset.t, slot);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
}

function renderField(root) {
  const s = S(), p = s.post || {};
  if (!p.field) {
    const cfg = ncaaConfig(s);
    root.innerHTML = `<div class="empty">The ${fieldSize(cfg)}-team NCAA field is chosen once every conference tournament is finished. It has ${Object.keys(ctx.league.conferences).length ? 'one automatic bid per conference (the tournament champion, or the regular-season champion where there is no tournament)' : 'automatic bids'}, and the rest are at-large picks. ${straightIndex() ? `The committee goes straight down the ${IX()}` : `The committee compares teams two at a time (Tier 1: ${IX()}, Q1 wins, Q4 losses; Tier 2: strength of schedule, head-to-head, Q2 wins, overall W-L; Tier 3: automatic bid, regular-season title, Q3 losses, Q1 and Q2 win percentages) `} as a starting point; you pick the at-large teams and set the seeds.<br><br>${formatSummary(cfg)} <a href="#/settings">Change the format in Settings.</a></div>`;
    return;
  }
  const editable = s.phase === 'selection';
  if (editable && fillField(s)) persist();
  const cfg = ncaaConfig(s), B = selectionBoard(s), field = [...p.field].sort((a, b) => a.seed - b.seed), seeds = field.map(f => f.team), inField = new Set(seeds);
  const r = rating(s), recs = cache.recs(), Q = quadrants(s, r), R = resumes(s, inField), autoSet = new Set(field.filter(f => f.bid === 'auto').map(f => f.team));
  const bubble = B.board.filter(t => !inField.has(t)), lastIn = new Set(p.lastIn || []), firstOut = new Set(p.firstOut || []);
  const via = t => { const c = s.teams[t].conference; return s.overrides?.autoBids?.[c] ? 'picked by the commissioner' : s.post?.confT?.[c]?.champion === t ? `won the ${c} tournament` : `won the ${c} regular season`; };
  // A seed the committee would have the other way around gets a red mark.
  const flip = i => { if (i >= seeds.length - 1) return ''; const c = committeeSays(R, seeds[i], seeds[i + 1]); return c.better === seeds[i] ? '' : ` <span class="edge-flip" title="The committee would put ${esc(c.better)} ahead (${esc(c.why)})">▼</span>`; };
  const N0 = playInCount(cfg, seeds.length);
  const row = (t, i) => {
    const seed = i < seeds.length, x = Q[t].rec, tags = seed
      ? `${i < cfg.regionals ? ' <span class="badge gold">Host</span>' : ''}${autoSet.has(t) ? ` <span class="badge auto" title="Automatic bid: ${esc(via(t))}">AQ</span>` : lastIn.has(t) ? ' <span class="badge">Last 4 in</span>' : ''}${i >= seeds.length - 2 * N0 ? ' <span class="badge" title="Plays one game at a host\'s field for the last spot in that regional">Play-in</span>' : ''}${flip(i)}`
      : `${firstOut.has(t) ? ' <span class="badge">First 4 out</span>' : ''}`;
    return `<tr data-t="${esc(t)}" class="${seed ? 'seed-row' : 'bub-row'}${seed && i < cfg.regionals ? ' host' : ''}${i === cfg.regionals - 1 ? ' host-cut' : ''}">
      ${editable ? `<td class="drag-cell"><span class="drag-handle" tabindex="0" role="button" data-drag="${i}" aria-label="Move ${esc(t)} (${seed ? `seed ${i + 1}` : 'on the bubble'}). Drag, or use the up and down arrow keys" title="Drag to move">⠿</span></td>` : ''}
      <td class="num seed-n">${seed ? i + 1 : ''}</td><td class="sel-name"><button type="button" data-cmp="${esc(t)}" title="Click to hold ${esc(t)} in the comparison">${logoImg(s.teams[t], 20)}<span>${esc(t)}</span></button>${tags}${B.fill.includes(t) ? ' <span class="badge manual" title="Not enough teams at .500 or better to fill the field">Below .500</span>' : ''}</td>
      <td class="num">${recs[t].w}-${recs[t].l}</td><td class="num key">${r[t]?.rank ?? ''}</td>${[0, 1, 2, 3].map(k => `<td class="num q${k + 1}${x[k].w + x[k].l ? '' : ' muted'}">${x[k].w}-${x[k].l}</td>`).join('')}<td class="num sel-sos">${r[t]?.sosRank ?? ''}</td>
      ${editable ? `<td class="sel-act">${seed && autoSet.has(t) ? '' : `<button type="button" class="btn sm ghost" data-move="${esc(t)}" aria-label="${seed ? 'Take' : 'Put'} ${esc(t)} ${seed ? 'out' : 'in'}" title="${seed ? 'Take out' : 'Put in'}">${seed ? '✕' : '+'}</button>`}</td>` : ''}</tr>`;
  };
  const cols = editable ? 11 : 9, cut = B.order.indexOf(B.board[B.board.length - 1]), skipped = B.ineligible.filter(t => B.order.indexOf(t) < cut);
  root.innerHTML = `
    <div class="sel-top"><div><h2>${editable ? 'Pick the field and set the seeds' : `The ${s.year} field`}</h2><p>${editable ? `Drag a team to any seed. Drag it below the line to take it out, or bring one up from the bubble. The field stays at ${field.length}. ` : ''}${sideBySide() ? 'Point at a team to compare it, and click to hold it.' : 'Tap a team to compare it.'}</p></div>
      ${editable ? `<div class="off-acts"><button class="btn" id="f-undo" ${ui.fieldUndo.length ? '' : 'disabled'}>Undo</button><button class="btn" id="f-redo">Start over</button><button class="btn primary" id="f-lock">Announce the field</button></div>` : ''}</div>
    <div class="sel-two"><div class="card sel-list"><div class="table-wrap"><table class="sel-table seed-table"><thead><tr>${editable ? '<th aria-label="Move"></th>' : ''}<th class="num">Seed</th><th>Team</th><th class="num">Rec</th><th class="num key" title="${IX()} rank">${IX()}</th>${QHEAD}<th class="num sel-sos" title="Strength-of-schedule rank">SOS</th>${editable ? '<th aria-label="In or out"></th>' : ''}</tr></thead>
      <tbody class="seed-list">${seeds.map(row).join('')}<tr class="sel-cut"><td colspan="${cols}"><span>${editable ? 'The bubble' : 'Left out'}</span></td></tr>${bubble.map((t, i) => row(t, seeds.length + i)).join('')}</tbody></table></div>
      ${skipped.length ? `<p class="small muted" style="margin:8px 0 0"><b>Not eligible (losing record):</b> ${skipped.map(t => `${esc(t)} ${recs[t].w}-${recs[t].l}`).join(', ')}</p>` : ''}</div>
      <aside class="cp-panel" aria-label="Compare teams"></aside></div>
    ${regionalPreview(s, field, pods(field, cfg), r, playInCount(cfg, field.length))}
    <div style="margin-top:16px">${committeeBox()}</div><p class="small muted">${quadText(Object.keys(s.teams).length)} ${editable ? formatSummary(cfg) : ''}</p>`;

  // ---- the comparison ----
  const list = [...seeds, ...bubble], rows = new Map($$('tr[data-t]', root).map(x => [x.dataset.t, x]));
  // Until he points at something: the last at-large team in against the first one out.
  const lastTeam = [...seeds].reverse().find(t => !autoSet.has(t));
  const state = ui.cmp; state.mate = bubble[0];
  state.onshow = (teams, held) => { for (const [t, x] of rows) { x.classList.toggle('cp-on', teams.includes(t)); x.classList.toggle('cp-held', held.includes(t)); } };
  const cmp = comparePanel({ el: $('.cp-panel', root), state, R, order: () => (state.hover || state.held.length || !lastTeam || !bubble.length ? list : [lastTeam, ...list.filter(t => t !== lastTeam)]), status: t => (inField.has(t) ? `No. ${seeds.indexOf(t) + 1} seed${autoSet.has(t) ? ', automatic bid' : ''}` : editable ? 'On the bubble' : 'Left out') });
  cmp.draw();
  for (const [t, x] of rows) {
    x.onpointerenter = e => { if (e.pointerType === 'mouse' && !document.body.classList.contains('is-dragging')) cmp.hover(t); };
    x.onclick = e => { if (!e.target.closest('[data-move], [data-drag]')) cmp.click(t); };
  }
  if (!editable) return;

  // ---- moving teams ----
  const put = (t, at) => {
    const was = JSON.stringify([p.field, p.fieldConfirmed]);
    let d; try { d = placeTeam(s, t, at); } catch (e) { return toast(e.message, true); }
    ui.fieldUndo.push(was); if (ui.fieldUndo.length > 40) ui.fieldUndo.shift();
    if (d.in || d.out) toast(at === null ? `${d.out} is out. ${d.in} takes the spot.` : `${d.in} is in${d.out ? `, and ${d.out} drops out` : ''}.`);
    changed({ progress: false });
  };
  const N = seeds.length; // the cut line's row
  dragTeams($('.seed-list', root), (t, slot) => {
    const i = seeds.indexOf(t);
    return slot > N ? (i < 0 ? t : autoSet.has(t) ? `${t}: automatic bid` : `${t}: out`) : `${t}: No. ${Math.min(N, i >= 0 && i < slot ? slot : slot + 1)} seed`;
  }, (t, slot) => {
    const i = seeds.indexOf(t);
    if (slot > N) { if (i >= 0) put(t, null); return; }
    put(t, i >= 0 && i < slot ? slot - 1 : Math.min(slot, N - (i >= 0 ? 1 : 0)));
  });
  $$('[data-move]', root).forEach(b => (b.onclick = () => put(b.dataset.move, inField.has(b.dataset.move) ? null : 'swap')));
  $$('[data-drag]', root).forEach(h => (h.onkeydown = e => {
    const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0, t = h.closest('tr').dataset.t, i = seeds.indexOf(t); if (!d) return;
    e.preventDefault(); if ((i === 0 && d < 0) || (i < 0 && d > 0)) return;
    ui.seedFocus = t; put(t, i < 0 ? N - 1 : i === N - 1 && d > 0 ? null : i + d);
  }));
  if (ui.seedFocus) { rows.get(ui.seedFocus)?.querySelector('[data-drag]')?.focus(); ui.seedFocus = null; }
  $('#f-undo', root).onclick = () => { const was = ui.fieldUndo.pop(); if (!was) return; [p.field, p.fieldConfirmed] = JSON.parse(was); changed({ progress: false }); };
  $('#f-redo', root).onclick = () => { if (confirm('Throw out your changes and go back to the committee\'s field and seeds?')) { proposeField(s); ui.fieldUndo = []; changed({ progress: false }); } };
  $('#f-lock', root).onclick = () => { if (!confirm(`Announce this ${field.length}-team field? The teams and seeds can't be changed after that.`)) return; lockField(s); ui.fieldUndo = []; ui.cmp = { held: [], hover: null }; ui.postTab = 'regionals'; changed(); toast('Field announced. Regionals are set.'); };
}

// Under the Selection list: each regional as it stands, with every
// team's conference, so the commissioner can keep regionals even. Teams from
// the same conference in one regional are flagged, and each regional's
// average OVR is compared with the field's.
function regionalPreview(s, field, podList, r, N = 0) {
  const seedOf = t => field.find(f => f.team === t)?.seed;
  const avg = list => list.reduce((a, t) => a + ovr(s.teams[t]), 0) / (list.length || 1);
  const all = avg(field.map(f => f.team));
  const strengths = podList.map(avg);
  const spread = Math.max(...strengths) - Math.min(...strengths);
  const boxes = podList.map((teams, i) => {
    const confs = {};
    for (const t of teams) (confs[s.teams[t].conference] ||= []).push(t);
    const dupes = Object.entries(confs).filter(([, l]) => l.length > 1);
    const d = strengths[i] - all;
    return `<div class="reg-prev${dupes.length ? ' clash' : ''}">
      <div class="reg-prev-head"><span class="reg-prev-title">${esc(teams[0])} Regional</span><span class="reg-prev-ovr" title="Average OVR of the regional's teams, compared with the whole field">OVR ${strengths[i].toFixed(1)} <span class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}</span></span></div>
      ${teams.map((t, k) => { const c = s.teams[t].conference, dup = confs[c].length > 1, pi = i < N && k >= teams.length - 2; return `${pi && k === teams.length - 2 ? '<div class="pi-line">Play-in game</div>' : ''}<div class="reg-prev-row${dup ? ' dup' : ''}">
        <span class="reg-prev-seed">${k ? '' : seedOf(t)}</span><span class="reg-prev-team">${team(t, { rank: false, size: 16 })}</span>
        <span class="reg-prev-conf" title="${esc(c)}">${confLogo(c, 18)}${confLogoUrl(c) ? `<span>${esc(confInfo(c).abbr || c)}</span>` : ''}</span>
        <span class="reg-prev-num" title="${IX()} rank">${r[t]?.rank ?? '–'}</span></div>`; }).join('')}
      ${dupes.length ? `<div class="reg-prev-warn">⚠ Same conference: ${dupes.map(([c, l]) => `${esc(c)} (${l.length})`).join(', ')}</div>` : ''}
    </div>`;
  }).join('');
  const clashes = podList.filter(teams => new Set(teams.map(t => s.teams[t].conference)).size < teams.length).length;
  return `<section class="card reg-preview"><h2 style="margin:0 0 4px">Regional preview</h2>
    <div class="small muted" style="margin-bottom:10px">The host's national seed, then each team's ${IX()} rank. ${clashes ? `<b class="warn-text">${clashes} regional${clashes > 1 ? 's have' : ' has'} conference rivals together.</b>` : 'No conference rivals share a regional.'} Strongest to weakest regional: ${spread.toFixed(1)} OVR.</div>
    <div class="reg-prev-list">${boxes}</div></section>`;
}

function renderRegionals(root) {
  const s = S(), p = s.post || {};
  if (!p.regionals) { root.innerHTML = '<div class="empty">Regionals begin once the NCAA field is announced.</div>'; return; }
  const open = s.games.some(g => g.type === 'regional' && !isFinal(g));
  const seed = t => shownSeed(s, t);
  root.innerHTML = `${open ? '<div class="row" style="margin-bottom:12px"><span class="spacer"></span><button class="btn primary" id="rg-sim">🎲 Sim regionals</button></div>' : ''}
    ${p.regionals.map(ev => `<div class="card" id="${evAnchor(ev.id)}">${evHead({ title: esc(ev.name), champ: ev.champion, sub: hostLine(s, ev.host) })}
      ${eventBracket(ev, seed)}</div>`).join('')}`;
  if ($('#rg-sim', root)) $('#rg-sim', root).onclick = () => simAndReport(g => g.type === 'regional', 'in the regionals');
}

function renderSupers(root) {
  const s = S(), p = s.post || {};
  if (!p.supers) { root.innerHTML = '<div class="empty">Super regionals start once every regional is finished. Each one is a best-of-three series between two regional champions, hosted by the higher national seed.</div>'; return; }
  const open = s.games.some(g => g.type === 'super' && !isFinal(g));
  const seed = t => shownSeed(s, t);
  root.innerHTML = `${open ? '<div class="row" style="margin-bottom:12px"><span class="spacer"></span><button class="btn primary" id="sr-sim">🎲 Sim super regionals</button></div>' : ''}
    <div class="stack-cards">${p.supers.map(ev => `<div class="card" id="${evAnchor(ev.id)}">${evHead({ title: esc(ev.name), champ: ev.champion, label: `To the ${esc(wsShort(s.settings.mcwsName))}`, sub: hostLine(s, ev.host) })}
      ${eventBracket(ev, seed)}</div>`).join('')}</div>`;
  if ($('#sr-sim', root)) $('#sr-sim', root).onclick = () => simAndReport(g => g.type === 'super', 'in the super regionals');
}

// The MCSWS field, like the "Participants" table on a tournament's encyclopedia
// page: each qualifier's record entering the MCSWS, coach, the regional (or
// super regional) it won, and its MCSWS history in this dynasty before this season.
const ordinal = n => `${n}${(n % 100 >= 11 && n % 100 <= 13) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
function renderParticipants(root) {
  const s = S(), p = s.post || {}, cfg = ncaaConfig(s);
  const supers = hasSupers(cfg);
  const stage = (supers ? p.supers : p.regionals) || [];
  const stageName = supers ? 'Super Regional' : 'Regional';
  if (!stage.length) {
    root.innerHTML = `<div class="empty">The ${esc(s.settings.mcwsName)} field fills in as ${supers ? 'super regionals' : 'regionals'} finish. Each ${stageName.toLowerCase()} champion advances.</div>`;
    return;
  }
  const entering = records(s, g => g.type !== 'mcws');
  const order = [...stage].map((ev, i) => [ev.path ?? i, ev]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const coachCell = t => {
    const id = s.teams[t]?.coachId, c = id && ctx.league.coaches?.[id];
    return c ? `<a class="team-link" href="#/coach/${encodeURIComponent(id)}">${esc(c.name)}</a>` : '<span class="muted">—</span>';
  };
  const rows = order.map(ev => {
    const t = ev.champion;
    const where = esc(ev.name || `${ev.host} ${stageName}`);
    if (!t) return `<tr class="muted"><td colspan="4"><i>Winner of the ${where}</i></td><td>${where}</td><td colspan="3"></td></tr>`;
    const r = entering[t], c = s.teams[t].conference, h = mcwsHistory(ctx.league, t, s.year);
    const history = h.apps
      ? `<td class="c">${h.apps}<div class="small muted">(last: ${h.last})</div></td>
         <td class="c">${h.best ? `${h.best.tied ? 'T-' : ''}${ordinal(h.best.place)}<div class="small muted">(${h.bestYears.join(', ')})</div>` : '—'}</td>
         <td class="c">${h.w}–${h.l}</td>`
      : '<td colspan="3" class="c"><i>First appearance</i></td>';
    return `<tr><td>${team(t, { rank: false, seed: shownSeed(s, t) })}</td>
      <td><span class="row" style="gap:6px;flex-wrap:nowrap">${confLogo(c, 18)}<span>${esc(c)}</span></span></td>
      <td class="c">${r.w}–${r.l}<div class="small muted">(${r.cw}–${r.cl})</div></td>
      <td>${coachCell(t)}</td><td>${where}</td>${history}</tr>`;
  }).join('');
  const done = order.filter(ev => ev.champion).length;
  root.innerHTML = `<div class="card"><div class="row" style="margin-bottom:10px"><h2 style="margin:0">${esc(s.settings.mcwsName)} participants</h2><span class="spacer"></span><span class="muted small">${done} of ${order.length} spots filled</span></div>
    <div class="table-wrap"><table class="participants"><thead><tr><th>School</th><th>Conference</th><th class="c">Record<div class="small">(Conf)</div></th><th>Head coach</th><th>${stageName}</th><th class="c">Previous MCSWS<div class="small">appearances</div></th><th class="c">MCSWS best<div class="small">finish</div></th><th class="c">MCSWS W–L<div class="small">record</div></th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <p class="small muted" style="margin-top:10px">Records are before the ${esc(s.settings.mcwsName)}, with the conference record in parentheses. MCSWS history counts seasons in this dynasty before ${s.year}.</p></div>`;
}

function renderMcws(root) {
  const s = S(), p = s.post || {}, cfg = ncaaConfig(s);
  const name = esc(s.settings.mcwsName);
  const v = mcwsVenue(s);
  const venueBar = `<div class="venue-bar">${wsLogo(s, { size: 116, year: true, on: 'dark' })}<div class="venue-t"><span class="venue-kicker">Home of the ${name}</span><span class="venue-name">${esc(v.stadium)}</span>${v.city ? `<span class="venue-city">${esc(v.city)}</span>` : ''}</div></div>`;
  if (!p.mcws && !p.mcwsBrackets) {
    root.innerHTML = `${venueBar}<div class="empty">${cfg.wsSize === 8
      ? `Eight teams reach the ${name}. They split into Bracket A and Bracket B, each a four-team double elimination with an "if necessary" bracket final. The two bracket winners play a best-of-three Championship Series.`
      : `Four teams reach the ${name}: double elimination down to two teams, then a best-of-three Championship Series.`}</div>`;
    return;
  }
  const open = s.games.some(g => g.type === 'mcws' && !isFinal(g));
  const seed = t => shownSeed(s, t);
  const named = t => `${esc(t)}${seed(t) ? ` (${seed(t)})` : ''}`;
  const card = (ev, title, sub, opts) => `<div class="card">${evHead({ title, champ: ev.champion, label: ev.id === 'ws-F' || ev.id === 'mcws' ? 'Champion' : 'Bracket winner', sub: `<span class="ev-host">${sub}</span>` })}${eventBracket(ev, seed, opts)}</div>`;
  const list = ev => ev.seeds.map(named).join(' · ');
  // 8-team format: Bracket A and B on the left, the Championship Series
  // centered beside them on the right, its games stacked.
  const finals = p.mcwsFinals
    ? card(p.mcwsFinals, 'Championship Series', `${list(p.mcwsFinals)} · best of three`, { stack: true })
    : '<div class="card"><h2>Championship Series</h2><p class="muted">The Bracket A and Bracket B winners meet in a best-of-three series.</p></div>';
  root.innerHTML = `<div class="row venue-row">${venueBar}<span class="spacer"></span>${open ? '<button class="btn primary" id="mc-sim">🎲 Sim the MCSWS</button>' : ''}</div>
    ${wsAwardsSection(s)}${p.mcws ? card(p.mcws, name, list(p.mcws)) : ''}
    ${p.mcwsBrackets ? `<div class="ws-layout"><div class="ws-brackets">${p.mcwsBrackets.map(ev => card(ev, `${name} · ${esc(ev.name)}`, `${list(ev)} · double elimination`)).join('')}</div>
      <div class="ws-finals">${finals}</div></div>` : ''}`;
  if ($('#mc-sim', root)) $('#mc-sim', root).onclick = () => simAndReport(g => g.type === 'mcws', 'in the MCSWS');
}
