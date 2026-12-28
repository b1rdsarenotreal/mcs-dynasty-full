// Player pages: the league's stat leaders, each player's page, and the
// Roster tab on team pages.

import { ctx, S, app, $, $$, esc, toast, changed, persist, cache, team, teamInfo, teamHref, confInfo, openGame, readableOn, logoImg, scoreRates, scoreForm, SCORE_KEY } from './ui.js?v=20261228130305';
import { ceiling, ceilingText } from './offseason.js?v=20261228130305';
import { CLASS, classOf, FIELD, isPitcher, isTwoWay, current, overall, playerIndex, previousSchools, usualLineup, pickLineup, savedLineup, canPlay, BAT_KEYS, ARM_KEYS, batOvr, rosterLevels, refreshTeam, sideRatings } from './roster.js?v=20261228130305';
import { seasonStats, seasonSplits, newBat, rates, qualifiedBat, qualifiedPit, ipText, gameLine, totalLine } from './stats.js?v=20261228130305';
import { movesCard } from './views-offseason.js?v=20261228130305';
import { playerAwardsCard, heroAwards } from './views-awards.js?v=20261228130305';
import { BAT, PIT } from './game.js?v=20261228130305';
import { playerHref, baseMark } from './boxscore.js?v=20261228130305';
import { isFinal, winnerOf } from './standings.js?v=20261228130305';
import { styleOf, formOf } from './lineups.js?v=20261228130305';
import { coachingNow } from './views-coaching.js?v=20261228130305';
import { weekName, coachName } from './league.js?v=20261228130305';
import { clamp, fmtPct } from './util.js?v=20261228130305';

const ui = { tab: 'leaders', conf: '', cls: '', all: false, bat: { k: 'avg', dir: -1 }, pit: { k: 'era', dir: 1 }, teamBat: { k: 'avg', dir: -1 }, teamPit: { k: 'era', dir: 1 }, show: 50, split: '', pl: { bat: '', pit: '' }, tm: { bat: '', pit: '' }, sBat: { k: 'ops', dir: -1 }, sPit: { k: 'ops', dir: 1 }, rBat: { k: 'pa', dir: -1 }, rPit: { k: 'outs', dir: -1 }, rosHit: { k: 'ovr', dir: -1 }, rosArm: { k: 'ovr', dir: -1 } };
const stats = () => (cache._stats ||= seasonStats(S()));
const RLABEL = { con: 'CON', pow: 'POW', eye: 'EYE', spd: 'SPD', fld: 'FLD', stf: 'STF', ctl: 'CTL', mov: 'MOV', sta: 'STA' };
const RTITLE = { con: 'Contact', pow: 'Power', eye: 'Plate discipline', spd: 'Speed', fld: 'Fielding', stf: 'Stuff (strikeouts)', ctl: 'Control (walks)', mov: 'Movement (hits and home runs)', sta: 'Stamina' };

const f3 = x => fmtPct(x), f2 = x => (Number.isFinite(x) ? x.toFixed(2) : '∞'), f1 = x => (x || 0).toFixed(1).replace(/^-0\.0$/, '0.0'), n0 = x => x;
const WAR = ['war', 'WAR', f1, 'Wins above replacement: how many more games the team won with him than it would with a bench-level player'];
// [key, label, format, title]
const BATC = [['g', 'G', n0, 'Games'], ['pa', 'PA', n0, 'Plate appearances'], ['ab', 'AB', n0, 'At-bats'], ['avg', 'AVG', f3, 'Batting average'], ['r', 'R', n0, 'Runs'], ['h', 'H', n0, 'Hits'], ['d', '2B', n0, 'Doubles'], ['t', '3B', n0, 'Triples'], ['hr', 'HR', n0, 'Home runs'], ['rbi', 'RBI', n0, 'Runs batted in'], ['bb', 'BB', n0, 'Walks'], ['k', 'K', n0, 'Strikeouts'], ['sb', 'SB', n0, 'Stolen bases'], ['sh', 'SH', n0, 'Sacrifice bunts'], ['obp', 'OBP', f3, 'On-base percentage'], ['slg', 'SLG', f3, 'Slugging percentage'], ['ops', 'OPS', f3, 'On-base plus slugging'], WAR, ['e', 'E', n0, 'Errors']];
const PITC = [['w', 'W', n0, 'Wins'], ['l', 'L', n0, 'Losses'], ['sv', 'SV', n0, 'Saves'], ['era', 'ERA', f2, 'Earned runs per seven innings'], ['g', 'G', n0, 'Games'], ['gs', 'GS', n0, 'Starts'], ['cg', 'CG', n0, 'Complete games'], ['sho', 'SHO', n0, 'Shutouts'], ['outs', 'IP', ipText, 'Innings'], ['h', 'H', n0, 'Hits allowed'], ['er', 'ER', n0, 'Earned runs'], ['bb', 'BB', n0, 'Walks'], ['k', 'K', n0, 'Strikeouts'], ['hr', 'HR', n0, 'Home runs allowed'], ['whip', 'WHIP', f2, 'Walks and hits per inning'], ['k7', 'K/7', f2, 'Strikeouts per seven innings'], ['baa', 'BAA', f3, 'Opponents batting average'], WAR];
// Left/right splits: the same columns for both, since a pitcher's are what the
// batters he faced did against him.
const SPLC = ['pa', 'ab', 'avg', 'h', 'd', 't', 'hr', 'rbi', 'bb', 'k', 'obp', 'slg', 'ops'].map(k => BATC.find(c => c[0] === k)), HAND = { L: 'left', R: 'right' };
const LOWSP = new Set(SPLC.map(c => c[0]).filter(k => !['k', 'pa', 'ab'].includes(k)));
const splits = () => (cache._splits ||= seasonSplits(S()));
// Playing time to lead a split: right-handed pitching is about four plate
// appearances in five, and batters are a little more even.
const splitMin = (bat, hand) => (bat ? (hand === 'L' ? 0.4 : 1.5) : hand === 'L' ? 0.9 : 1.2);
// The tabs that switch a table between everything and one side of the splits.
const splitTabs = (kind, on, where) => `<div class="seg split-tabs" role="group" aria-label="${kind === 'bat' ? 'Batting' : 'Pitching'} splits">${[['', 'Overall'], ['R', 'vs. right'], ['L', 'vs. left']].map(([h, l]) => `<button type="button" class="btn sm ${on === h ? 'primary' : ''}" aria-pressed="${on === h}" data-${where}="${kind}" data-h="${h}"${h ? ` title="Against ${HAND[h]}-handed ${kind === 'bat' ? 'pitchers' : 'batters'}"` : ''}>${l}</button>`).join('')}</div>`;
const bindSplitTabs = (where, set, redraw) => $$(`[data-${where}]`).forEach(b => (b.onclick = () => {
  const y = window.scrollY, kind = b.dataset[where], h = b.dataset.h;
  set(kind, h); redraw(); window.scrollTo(0, y); $(`[data-${where}="${kind}"][data-h="${h}"]`)?.focus({ preventScroll: true });
}));
const LOW = new Set(['era', 'whip', 'baa', 'bb7']);

const head = (st, cols) => cols.map(([k, l, , t]) => `<th class="num sortable ${st.k === k ? 'sorted' : ''}" data-sk="${k}" title="${esc(t)}" tabindex="0">${l}${st.k === k ? (st.dir < 0 ? ' ▾' : ' ▴') : ''}</th>`).join('');
const cells = (st, cols, x) => cols.map(([k, , f]) => `<td class="num${st.k === k ? ' on' : ''}">${f(x[k])}</td>`).join('');
const sorted = (list, st) => [...list].sort((a, b) => (a[st.k] - b[st.k]) * st.dir || (b.pa || b.outs || 0) - (a.pa || a.outs || 0));
function bindHead(root, st, redraw, low = LOW) {
  if (!root) return;
  $$('[data-sk]', root).forEach(th => { const go = () => { const k = th.dataset.sk; if (st.k === k) st.dir *= -1; else { st.k = k; st.dir = low.has(k) ? 1 : -1; } redraw(); }; th.onclick = go; th.onkeydown = e => { if (e.key === 'Enter') go(); }; });
}
const posLabel = p => (isTwoWay(p) ? 'P/DP' : p.pos);
const pname = (p, cls = '') => `<a class="pl-link ${cls}" href="${playerHref(p.id)}">${esc(p.name)}</a>`;

// A coach's style in a few words (see coachStyle in js/game.js).
export function styleText(st) {
  const w = (v, lo, hi) => (v >= 1.3 ? hi : v <= 0.75 ? lo : null);
  const out = [w(st.hook, 'sticks with his pitchers', 'quick to change pitchers'), w(st.ph, 'rarely pinch-hits', 'pinch-hits often'), w(st.pr, 'rarely pinch-runs', 'pinch-runs often'), w(st.bunt, 'seldom bunts', 'likes to bunt'), w(st.def, null, 'swaps in defenders late')].filter(Boolean);
  return out.length ? out.join(', ') : 'by the book';
}

// ---------- Stats page ----------

// The tabs across Stats and Awards. Leaving Awards opens Stats on that tab.
export const statTabs = on => `<div class="steps">${Object.entries({ leaders: 'Leaders', batting: 'Batting', pitching: 'Pitching', teambat: 'Team batting', teampit: 'Team pitching' }).map(([k, l]) => `<a href="#/stats" data-stab="${k}" class="${on === k ? 'active' : ''}">${l}</a>`).join('')}<a href="#/awards" class="${on === 'awards' ? 'active' : ''}">Awards</a></div>`;
document.addEventListener('click', e => { const t = e.target.closest?.('[data-stab]'); if (t) { ui.tab = t.dataset.stab; ui.show = 50; } }, true);

export function renderStats() {
  const s = S(), st = stats(), ix = playerIndex(s);
  const confs = [...new Set(Object.values(s.teams).map(t => t.conference))].sort();
  const inConf = school => !ui.conf || s.teams[school]?.conference === ui.conf;
  const okCls = id => !ui.cls || ix.get(id)?.p.cls === +ui.cls;
  const bats = Object.values(st.bat).filter(b => b.pa && ix.has(b.id) && inConf(b.school) && okCls(b.id)), arms = Object.values(st.pit).filter(p => p.bf && ix.has(p.id) && inConf(p.school) && okCls(p.id));
  const B0 = ui.tab === 'batting' || ui.tab === 'teambat';
  const top = `<div class="section-head"><h1>${s.year} Stats</h1><span class="muted">${st.games} games with box scores</span></div>
    ${statTabs(ui.tab)}
    <div class="row" style="margin-bottom:14px"><label class="field">Conference <select id="st-conf"><option value="">All</option>${confs.map(c => `<option ${ui.conf === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      ${ui.tab.startsWith('team') ? '' : `<label class="field">Class <select id="st-cls"><option value="">All</option>${[1, 2, 3, 4].map(c => `<option value="${c}" ${+ui.cls === c ? 'selected' : ''}>${CLASS[c]}</option>`).join('')}</select></label>`}
      ${ui.tab === 'leaders' ? '' : `<div style="align-self:flex-end;padding-bottom:4px">${splitTabs(B0 ? 'bat' : 'pit', ui.split, 'stsplit')}</div>`}
      ${ui.tab === 'batting' || ui.tab === 'pitching' ? `<label class="check" style="align-self:flex-end"><input type="checkbox" id="st-all" ${ui.all ? 'checked' : ''}> Include players without enough playing time</label>` : ''}</div>`;
  const who = id => { const { p, school } = ix.get(id); return `<td>${pname(p)} <span class="muted small">${classOf(p)} · ${posLabel(p)}</span></td><td>${team(school, { rank: false, size: 16, abbrAlt: true })}</td>`; };
  let body;
  if (!st.games) body = '<div class="empty">Player stats fill in as games are played.</div>';
  else if (ui.tab === 'leaders') {
    const qb = bats.filter(b => qualifiedBat(st, b)), qp = arms.filter(p => qualifiedPit(st, p));
    const board = (title, list, k, f, dir = -1) => { const l = sorted(list.filter(x => dir > 0 || x[k] > 0), { k, dir }).slice(0, 5); return `<div class="card rec-card"><h3>${title}</h3>${l.length ? `<ol class="rec-list">${l.map(x => { const { p, school } = ix.get(x.id); return `<li class="has-logo"><span class="rec-logos"><a href="${teamHref(school)}" title="${esc(school)}">${logoImg(teamInfo(school) || { school }, 26)}</a></span><span class="rec-who">${pname(p)}<span class="small muted"> ${esc(teamInfo(school)?.abbr || school)} · ${classOf(p)} ${posLabel(p)}</span></span><b>${f(x[k])}</b></li>`; }).join('')}</ol>` : '<p class="small muted">No one qualifies yet.</p>'}</div>`; };
    // Two-way players get credit for both sides.
    const both = {}; for (const x of [...bats, ...arms]) (both[x.id] ||= { id: x.id, war: 0 }).war += x.war;
    body = `<h2>Wins above replacement</h2><div class="rec-grid">${board('WAR, all players', Object.values(both), 'war', f1)}${board('WAR, hitting', bats, 'war', f1)}${board('WAR, pitching', arms, 'war', f1)}</div>
      <h2 style="margin-top:22px">Batting</h2><div class="rec-grid">${board('Batting average', qb, 'avg', f3)}${board('Home runs', bats, 'hr', n0)}${board('Runs batted in', bats, 'rbi', n0)}${board('Hits', bats, 'h', n0)}${board('Runs', bats, 'r', n0)}${board('Stolen bases', bats, 'sb', n0)}${board('On-base percentage', qb, 'obp', f3)}${board('Slugging', qb, 'slg', f3)}</div>
      <h2 style="margin-top:22px">Pitching</h2><div class="rec-grid">${board('ERA', qp, 'era', f2, 1)}${board('Wins', arms, 'w', n0)}${board('Strikeouts', arms, 'k', n0)}${board('Shutouts', arms, 'sho', n0)}${board('Saves', arms, 'sv', n0)}${board('Innings', arms, 'outs', ipText)}${board('WHIP', qp, 'whip', f2, 1)}${board('Opponents average', qp, 'baa', f3, 1)}</div>
      <p class="small muted">Averages need two plate appearances per team game; ERA, WHIP and opponents average need two thirds of an inning per team game. ERA is per seven innings. WAR (wins above replacement) is how many more games a team wins with a player than with a bench-level one, from his hitting or pitching, his position and glove, who he played and how much he played.</p>`;
  } else if (ui.split) {
    // One side of the splits, for players or teams.
    const o = B0 ? ui.sBat : ui.sPit, byTeam = ui.tab.startsWith('team'), src = splits()[B0 ? 'bat' : 'pit'];
    let rows = Object.entries(src).filter(([id, x]) => x[ui.split] && ix.has(id)).map(([id, x]) => ({ ...x[ui.split], id, school: ix.get(id).school })).filter(x => inConf(x.school) && (byTeam || okCls(x.id)));
    if (byTeam) { const g = {}; for (const x of rows) (g[x.school] ||= []).push(x); rows = Object.entries(g).map(([school, l]) => ({ ...totalLine('bat', l), school })); }
    else if (!ui.all) rows = rows.filter(x => x.pa >= splitMin(B0, ui.split) * (st.teams[x.school]?.g || 0));
    const l = sorted(rows, o);
    body = `<div class="card"><div class="table-wrap"><table class="stat-table" id="st-table"><thead><tr><th class="num">#</th>${byTeam ? '<th>Team</th>' : '<th>Player</th><th>Team</th>'}${head(o, SPLC)}</tr></thead><tbody>${l.slice(0, byTeam ? 999 : ui.show).map((x, i) => `<tr><td class="num muted">${i + 1}</td>${byTeam ? `<td>${team(x.school, { rank: false, size: 18 })}</td>` : who(x.id)}${cells(o, SPLC, x)}</tr>`).join('')}${byTeam && l.length ? `<tr class="tot"><td></td><td>Total</td>${cells({}, SPLC, totalLine('bat', l))}</tr>` : ''}</tbody></table></div>
      ${l.length ? '' : '<p class="muted">No one qualifies yet.</p>'}${!byTeam && l.length > ui.show ? `<button class="btn" id="st-more">Show more (${l.length - ui.show} left)</button>` : ''}
      <p class="small muted">${B0 ? 'What hitters did' : `What ${HAND[ui.split]}-handed batters did`} against ${B0 ? `${HAND[ui.split]}-handed pitchers` : 'each pitcher'}. ${B0 ? '' : 'Lower is better for the pitcher, strikeouts aside. '}Switch hitters bat from the side opposite the pitcher.</p></div>`;
  } else if (ui.tab === 'batting' || ui.tab === 'pitching') {
    const B = ui.tab === 'batting', cs = B ? BATC : PITC, o = B ? ui.bat : ui.pit, list = sorted((B ? bats : arms).filter(x => ui.all || (B ? qualifiedBat(st, x) : qualifiedPit(st, x))), o);
    body = `<div class="card"><div class="table-wrap"><table class="stat-table" id="st-table"><thead><tr><th class="num">#</th><th>Player</th><th>Team</th>${head(o, cs)}</tr></thead><tbody>${list.slice(0, ui.show).map((x, i) => `<tr><td class="num muted">${i + 1}</td>${who(x.id)}${cells(o, cs, x)}</tr>`).join('')}</tbody></table></div>
      ${list.length ? '' : '<p class="muted">No one qualifies yet.</p>'}${list.length > ui.show ? `<button class="btn" id="st-more">Show more (${list.length - ui.show} left)</button>` : ''}</div>`;
  } else {
    const B = ui.tab === 'teambat', cs = (B ? BATC : PITC).filter(([k]) => !['g', 'gs'].includes(k)), o = B ? ui.teamBat : ui.teamPit;
    const list = sorted(Object.entries(st.teams).filter(([t]) => s.teams[t] && inConf(t)).map(([school, T]) => ({ ...(B ? T.bat : T.pit), school })), o);
    body = `<div class="card"><div class="table-wrap"><table class="stat-table" id="st-table"><thead><tr><th class="num">#</th><th>Team</th>${head(o, cs)}</tr></thead><tbody>${list.map((x, i) => `<tr><td class="num muted">${i + 1}</td><td>${team(x.school, { rank: false, size: 18 })}</td>${cells(o, cs, x)}</tr>`).join('')}${list.length ? `<tr class="tot"><td></td><td>Total</td>${cells({}, cs, totalLine(B ? 'bat' : 'pit', list))}</tr>` : ''}</tbody></table></div></div>`;
  }
  app.innerHTML = top + body;
  $$('[data-stab]').forEach(a => (a.onclick = e => { e.preventDefault(); ui.tab = a.dataset.stab; ui.show = 50; renderStats(); }));
  $('#st-conf').onchange = e => { ui.conf = e.target.value; renderStats(); };
  if ($('#st-cls')) $('#st-cls').onchange = e => { ui.cls = e.target.value; renderStats(); };
  bindSplitTabs('stsplit', (kind, h) => { ui.split = h; ui.show = 50; }, renderStats);
  if ($('#st-all')) $('#st-all').onchange = e => { ui.all = e.target.checked; renderStats(); };
  if ($('#st-more')) $('#st-more').onclick = () => { ui.show += 100; renderStats(); };
  if (ui.split && ui.tab !== 'leaders') return bindHead($('#st-table'), B0 ? ui.sBat : ui.sPit, renderStats, B0 ? new Set() : LOWSP);
  bindHead($('#st-table'), { batting: ui.bat, pitching: ui.pit, teambat: ui.teamBat, teampit: ui.teamPit }[ui.tab], renderStats);
}

// ---------- Roster tab ----------

// Who has hit his way into the lineup, and who has lost his spot.
function jobs(ros, lu) {
  const first = pickLineup(ros), has = (l, id) => l.some(x => x.id === id), p = id => ros.players.find(x => x.id === id);
  const up = lu.filter(x => !has(first, x.id)), down = first.filter(x => !has(lu, x.id));
  const row = (k, text, list) => (list.length ? `<div class="lu-job ${k}">${baseMark(k === 'up' ? 'var(--good)' : 'none', k === 'up' ? 'var(--good)' : 'var(--bad)')}<span><b>${text}</b> ${list.map(x => pname(p(x.id))).join(', ')}</span></div>` : '');
  return row('up', 'Hit his way in:', up) + row('down', 'On the bench for now:', down);
}
const vsCells = p => { const x = sideRatings(p); return rcell(x.L) + rcell(x.R); };
const rcell = v => `<td class="num"><span class="rt ${v >= 85 ? 'a' : v >= 75 ? 'b' : v >= 60 ? '' : 'd'}">${v ?? ''}</span></td>`;
// Sorting on the Roster tab. Names go by last name, hometowns by state, positions
// around the diamond. Anyone without a value stays at the bottom either way, and
// ties go to the better player.
const ROS_TEXT = new Set(['num', 'name', 'pos', 'hand', 'home', 'prev']), ROS_POS = [...FIELD, 'DP', 'P'];
function rosterValue(p, k) {
  if (k === 'name') { const w = p.name.replace(/,? (Jr\.?|Sr\.?|I{2,3}|IV)$/, '').split(' '); return `${w.slice(1).join(' ') || w[0]} ${w[0]}`; }
  if (k === 'cls') return p.cls + (p.rs ? 0.5 : 0);
  if (k === 'pos') return isPitcher(p) ? (isTwoWay(p) ? 1 : 0) : ROS_POS.indexOf(p.pos);
  if (k === 'hand') return `${p.bats}/${p.throws}`;
  if (k === 'home') { const x = (p.home || '').split(', '); return p.home ? `${x.slice(1).join(', ')} ${x[0]}` : null; }
  if (k === 'prev') return previousSchools(ctx.league, S().year, p.id)[0] || null;
  if (k === 'ovr') return overall(p);
  if (k === 'vsL' || k === 'vsR') return sideRatings(p)[k[2]];
  if (k === 'bat') return isTwoWay(p) ? Math.round(batOvr(p)) : null;
  return p[k] ?? null;
}
function sortRoster(list, st) {
  const v = new Map(list.map(p => [p, rosterValue(p, st.k)]));
  return [...list].sort((a, b) => {
    const x = v.get(a), y = v.get(b);
    if (x === null || y === null) return (x === null) - (y === null) || overall(b) - overall(a);
    return (typeof x === 'string' ? x.localeCompare(y) : x - y) * st.dir || overall(b) - overall(a) || a.num - b.num;
  });
}
const rosterHead = (st, cols) => cols.filter(Boolean).map(([k, l, num, t]) => `<th class="${num ? 'num ' : ''}sortable${st.k === k ? ' sorted' : ''}" data-rk="${k}" tabindex="0" aria-sort="${st.k === k ? (st.dir < 0 ? 'descending' : 'ascending') : 'none'}"${t ? ` title="${esc(t)}"` : ''}>${l}</th>`).join('');
// Rows move in place, so a lineup being changed next to them isn't lost.
function bindRosterSort(name) {
  const s = S(), ros = s.rosters[name], now = new Map(ros.players.map(p => [p.id, current(p, ros, s.teams[name])]));
  for (const table of $$('.ros-table')) {
    const st = ui[table.dataset.ros], body = $('tbody', table), rows = new Map($$('tr', body).map(r => [r.dataset.pid, r]));
    $$('[data-rk]', table).forEach(th => {
      th.onclick = () => {
        const k = th.dataset.rk;
        if (st.k === k) st.dir *= -1; else { st.k = k; st.dir = ROS_TEXT.has(k) ? 1 : -1; }
        body.append(...sortRoster([...rows.keys()].map(id => now.get(id)), st).map(p => rows.get(p.id)));
        $$('[data-rk]', table).forEach(x => { const on = x === th; x.classList.toggle('sorted', on); x.setAttribute('aria-sort', on ? (st.dir < 0 ? 'descending' : 'ascending') : 'none'); });
      };
      th.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); th.onclick(); } };
    });
  }
}
export function rosterTab(name) {
  const s = S(), ros = s.rosters?.[name], t = s.teams[name];
  if (!ros || !t) return '<div class="empty">No roster was kept for this season.</div>';
  const now = ros.players.map(p => current(p, ros, t));
  const hit = sortRoster(now.filter(p => !isPitcher(p)), ui.rosHit), arm = sortRoster(now.filter(isPitcher), ui.rosArm);
  const form = formOf(s, name).bat, lu = usualLineup(s, name, form), set = !!savedLineup(s, name), bats = now.filter(p => p.con !== undefined);
  const homes = now.some(p => p.home);
  const hand = p => `${p.bats}/${p.throws}`;
  const prev = p => { const l = previousSchools(ctx.league, s.year, p.id); return `<td class="ros-prev">${l.map(x => `<a href="${teamHref(x)}">${logoImg(teamInfo(x), 16)}<span>${esc(x)}</span></a>`).join('') || '<span class="muted">–</span>'}</td>`; };
  const ratings = `<div class="card"><h2>Hitters</h2><div class="table-wrap"><table class="stat-table ros-table" data-ros="rosHit"><thead><tr>${rosterHead(ui.rosHit, [['num', 'No.', 1], ['name', 'Player', 0, 'Sorts by last name'], ['cls', 'Cl'], ['pos', 'Pos'], ['hand', 'B/T', 0, 'Bats / throws'], homes && ['home', 'Hometown', 0, 'Sorts by state, then town'], ['prev', 'Prev. school', 0, 'Schools he transferred from'], ['ovr', 'OVR', 1], ['vsL', 'vs. L', 1, 'Overall against left-handed pitchers'], ['vsR', 'vs. R', 1, 'Overall against right-handed pitchers'], ...['con', 'pow', 'eye', 'spd', 'fld'].map(k => [k, RLABEL[k], 1, RTITLE[k]])])}</tr></thead><tbody>
      ${hit.map(p => `<tr data-pid="${esc(p.id)}"><td class="num muted">${p.num}</td><td>${pname(p)}</td><td>${classOf(p)}</td><td>${p.pos}${p.alt?.length ? `<span class="muted small"> ${p.alt.join(' ')}</span>` : ''}</td><td class="muted">${hand(p)}</td>${homes ? `<td class="small muted">${esc(p.home || '')}</td>` : ''}${prev(p)}${rcell(overall(p))}${vsCells(p)}${['con', 'pow', 'eye', 'spd', 'fld'].map(k => rcell(p[k])).join('')}</tr>`).join('')}</tbody></table></div></div>
    <div class="card" style="margin-top:16px"><h2>Pitchers</h2><div class="table-wrap"><table class="stat-table ros-table" data-ros="rosArm"><thead><tr>${rosterHead(ui.rosArm, [['num', 'No.', 1], ['name', 'Player', 0, 'Sorts by last name'], ['cls', 'Cl'], ['pos', 'Pos'], ['hand', 'B/T', 0, 'Bats / throws'], homes && ['home', 'Hometown', 0, 'Sorts by state, then town'], ['prev', 'Prev. school', 0, 'Schools he transferred from'], ['ovr', 'OVR', 1], ['vsL', 'vs. L', 1, 'Overall against left-handed hitters'], ['vsR', 'vs. R', 1, 'Overall against right-handed hitters'], ...['stf', 'ctl', 'mov', 'sta'].map(k => [k, RLABEL[k], 1, RTITLE[k]]), ['bat', 'Bat', 1, 'Two-way players only']])}</tr></thead><tbody>
      ${arm.map(p => `<tr data-pid="${esc(p.id)}"><td class="num muted">${p.num}</td><td>${pname(p)}</td><td>${classOf(p)}</td><td>${posLabel(p)}</td><td class="muted">${hand(p)}</td>${homes ? `<td class="small muted">${esc(p.home || '')}</td>` : ''}${prev(p)}${rcell(overall(p))}${vsCells(p)}${['stf', 'ctl', 'mov', 'sta'].map(k => rcell(p[k])).join('')}${isTwoWay(p) ? rcell(Math.round(batOvr(p))) : '<td class="num muted">–</td>'}</tr>`).join('')}</tbody></table></div></div>`;
  const lineup = `<div class="card"><h2>Lineup</h2><p class="small muted" style="margin-top:0">${set ? 'You set this lineup, so it starts every game.' : 'The coach picks the lineup, and this is the one he would use now. A player who is hitting well can win a job, and one who is struggling can lose it. Regulars also get a day off now and then, more often midweek.'}${t.coachId ? ` <b>${esc(coachName(ctx.league, t.coachId))}</b>: ${styleText(styleOf(s, name))}.` : ''}</p>${set ? '' : jobs(ros, lu)}
    <div class="lu" id="lu">${lu.map((x, i) => `<div class="lu-row"><span class="lu-n">${i + 1}</span><select data-lp="${i}" aria-label="Batter ${i + 1}">${[...bats].sort((a, b) => batOvr(b) - batOvr(a)).map(p => `<option value="${p.id}" ${p.id === x.id ? 'selected' : ''}>${esc(p.name)} (${posLabel(p)}, ${Math.round(batOvr(p))})</option>`).join('')}</select><select data-lpos="${i}" aria-label="Position ${i + 1}">${[...FIELD, 'DP'].map(q => `<option ${q === x.pos ? 'selected' : ''}>${q}</option>`).join('')}</select></div>`).join('')}</div>
    <div class="row" style="margin-top:10px"><button class="btn primary" id="lu-save">Save lineup</button>${set ? '<button class="btn" id="lu-auto">Let the coach pick</button>' : ''}</div></div>`;
  return `<div class="roster-grid" style="margin-top:0"><div>${ratings}${movesCard(s, name)}</div>${lineup}</div>
    <p class="small muted">Players move with their team: when OFF, PIT or DEF goes up or down during the season, so do the ratings here.</p>`;
}
// ---------- Team stats tab ----------
export function teamStatsTab(name) {
  const s = S(), ros = s.rosters?.[name], t = s.teams[name];
  if (!ros || !t) return '<div class="empty">No player stats were kept for this season.</div>';
  const st = stats(), by = new Map(ros.players.map(p => [p.id, p]));
  const T = st.teams[name], line = (map, cols, o, ok, id) => { const l = sorted(Object.values(map).filter(x => x.school === name && ok(x) && by.has(x.id)), o); return l.length ? `<div class="table-wrap"><table class="stat-table" id="${id}"><thead><tr><th>Player</th>${head(o, cols)}</tr></thead><tbody>${l.map(x => `<tr><td>${pname(by.get(x.id))} <span class="muted small">${posLabel(by.get(x.id))}</span></td>${cells(o, cols, x)}</tr>`).join('')}<tr class="tot"><td>Total</td>${cells({}, cols, cols === BATC ? T.bat : T.pit)}</tr></tbody></table></div>` : '<p class="muted">Fills in as games are played.</p>'; };
  // One side of the splits, for his own players.
  const side = (kind, h, o, id) => { const l = sorted(ros.players.map(p => splits()[kind][p.id]?.[h]).filter(Boolean), o); return l.length ? `<div class="table-wrap"><table class="stat-table" id="${id}"><thead><tr><th>Player</th>${head(o, SPLC)}</tr></thead><tbody>${l.map(x => `<tr><td>${pname(by.get(x.id))} <span class="muted small">${posLabel(by.get(x.id))}</span></td>${cells(o, SPLC, x)}</tr>`).join('')}<tr class="tot"><td>Total</td>${cells({}, SPLC, totalLine('bat', l))}</tr></tbody></table></div>` : '<p class="muted">Fills in as games are played.</p>'; };
  const B = ui.tm.bat, P = ui.tm.pit;
  return `<div class="card"><div class="split-head"><h2>${s.year} batting</h2>${splitTabs('bat', B, 'tmsplit')}</div>${B ? side('bat', B, ui.sBat, 'ros-bat') : line(st.bat, BATC, ui.rBat, x => x.pa > 0, 'ros-bat')}</div>
    <div class="card" style="margin-top:16px"><div class="split-head"><h2>${s.year} pitching</h2>${splitTabs('pit', P, 'tmsplit')}</div>${P ? side('pit', P, ui.sPit, 'ros-pit') : line(st.pit, PITC, ui.rPit, x => x.bf > 0, 'ros-pit')}</div>`;
}
export function bindRosterTab(name, redraw) {
  const s = S();
  bindSplitTabs('tmsplit', (kind, h) => { ui.tm[kind] = h; }, redraw);
  bindHead($('#ros-bat'), ui.tm.bat ? ui.sBat : ui.rBat, redraw, ui.tm.bat ? new Set() : LOW); bindHead($('#ros-pit'), ui.tm.pit ? ui.sPit : ui.rPit, redraw, ui.tm.pit ? LOWSP : LOW);
  if (!$('#lu')) return;
  bindRosterSort(name);
  // Picking someone already in the lineup swaps the two.
  const swap = sel => { const all = $$(sel); all.forEach(el => { el.dataset.was = el.value; el.onchange = () => { const o = all.find(x => x !== el && x.value === el.value); if (o) { o.value = el.dataset.was; o.dataset.was = o.value; } el.dataset.was = el.value; }; }); };
  swap('[data-lp]'); swap('[data-lpos]');
  $('#lu-save').onclick = () => {
    const pos = $$('[data-lpos]').map(x => x.value), lu = $$('[data-lp]').map((x, i) => ({ id: x.value, pos: pos[i] })), ix = playerIndex(s);
    (s.lineups ||= {})[name] = lu;
    const odd = lu.filter(x => x.pos !== 'DP' && !canPlay(ix.get(x.id).p, x.pos)).map(x => `${ix.get(x.id).p.name} at ${x.pos}`);
    changed({ progress: false }); toast(odd.length ? `Lineup saved. Out of position: ${odd.join(', ')}.` : 'Lineup saved.');
  };
  if ($('#lu-auto')) $('#lu-auto').onclick = () => { delete s.lineups[name]; changed({ progress: false }); toast('The coach picks the lineup again.'); };
}

// ---------- Player page ----------
const HAND_WORD = { L: 'Left', R: 'Right', S: 'Switch' };
const POS_WORD = { P: 'Pitcher', C: 'Catcher', '1B': 'First base', '2B': 'Second base', '3B': 'Third base', SS: 'Shortstop', LF: 'Left field', CF: 'Center field', RF: 'Right field', DP: 'Designated player' };
const posWords = p => (isTwoWay(p) ? 'Pitcher and DP' : POS_WORD[p.pos] || p.pos);
const classWords = p => classOf(p).replace(/\b(FR|SO|JR|SR)\b/, c => ({ FR: 'Freshman', SO: 'Sophomore', JR: 'Junior', SR: 'Senior' })[c]).replace(/^(RS?-|RS )/i, 'Redshirt ');

export function renderPlayer(id) {
  const L = ctx.league, years = Object.keys(L.seasons).map(Number).sort((a, b) => a - b);
  const has = years.filter(y => playerIndex(L.seasons[y]).has(id));
  if (!has.length) { app.innerHTML = '<div class="empty">That player isn\'t in this dynasty. <a href="#/stats">Player stats</a></div>'; return; }
  const y = has.includes(L.viewYear) ? L.viewYear : has[has.length - 1], s = L.seasons[y], { p: raw, school, ros } = playerIndex(s).get(id), t = s.teams[school] || teamInfo(school), p = current(raw, ros, s.teams[school]);
  const per = has.map(yr => { const se = L.seasons[yr], st = se === S() ? stats() : seasonStats(se), e = playerIndex(se).get(id); return { yr, school: e.school, cls: classOf(e.p), bat: st.bat[id], pit: st.pit[id] }; });
  const wars = per.filter(x => x.bat?.pa || x.pit?.bf).map(x => ({ yr: x.yr, n: (x.bat?.war || 0) + (x.pit?.war || 0) }));
  const keys = [...(p.con !== undefined ? [...BAT_KEYS, 'spd'] : []), 'fld', ...(p.stf !== undefined ? [...ARM_KEYS, 'sta'] : [])];
  // One table each for hitting and pitching. Its tabs show every season against
  // right- or left-handers instead; those are read from the plays when asked for.
  const table = (kind, all) => { const h = ui.pl[kind], cols = h ? SPLC : all, l = per.filter(x => (kind === 'bat' ? x.bat?.pa : x.pit?.bf)).map(x => (h ? { ...x, [kind]: seasonSplits(L.seasons[x.yr], id)[kind][id]?.[h] || rates(Object.assign(newBat(), { id })) } : x)); return l.length ? `<div class="card" style="margin-top:16px"><div class="split-head"><h2>${kind === 'bat' ? 'Batting' : 'Pitching'}</h2>${splitTabs(kind, h, 'plsplit')}</div><div class="table-wrap"><table class="stat-table"><thead><tr><th>Season</th><th>Team</th><th>Cl</th>${cols.map(([, l2, , ti]) => `<th class="num" title="${esc(ti)}">${l2}</th>`).join('')}</tr></thead><tbody>${l.map(x => `<tr><td>${x.yr}</td><td>${team(x.school, { rank: false, size: 16 })}</td><td>${x.cls}</td>${cells({}, cols, x[kind])}</tr>`).join('')}<tr class="tot"><td>Total</td><td>${l.length} season${l.length === 1 ? '' : 's'}</td><td></td>${cells({}, cols, totalLine(h ? 'bat' : kind, l.map(x => x[kind])))}</tr></tbody></table></div>${h ? `<p class="small muted" style="margin-bottom:0">${kind === 'bat' ? `Against ${HAND[h]}-handed pitchers.${p.bats === 'S' ? ` He switch-hits, so he bats ${h === 'L' ? 'right' : 'left'} against them.` : ''}` : `What ${HAND[h]}-handed batters did against him. Switch hitters count on the side they batted from.`}</p>` : ''}</div>` : ''; };
  const log = s.games.filter(g => isFinal(g) && g.box && (g.home === school || g.away === school)).map(g => [g, gameLine(g, id)]).filter(([, x]) => x).sort(([a], [b]) => b.week - a.week || b.order - a.order || b.id - a.id);
  const batText = b => (b ? `${b[BAT.H]}-${b[BAT.AB]}${[['HR', BAT.HR], ['3B', BAT.T], ['2B', BAT.D], ['RBI', BAT.RBI], ['R', BAT.R], ['BB', BAT.BB], ['K', BAT.K], ['SB', BAT.SB]].filter(([, i]) => b[i]).map(([l, i]) => `, ${b[i] > 1 ? `${b[i]} ` : ''}${l}`).join('')}` : '');
  const pitText = (x, dec) => (x ? `${dec ? `<b>${dec}</b> · ` : ''}${ipText(x[PIT.OUTS])} IP, ${x[PIT.H]} H, ${x[PIT.ER]} ER, ${x[PIT.BB]} BB, ${x[PIT.K]} K` : '');
  const war = wars.find(x => x.yr === y), old = previousSchools(L, y, id);
  app.innerHTML = `<section class="scorecard" style="--tc:${esc(t.color)};--ta:${esc(t.altColor)}"><div class="team-hero" style="color:${esc(readableOn(t.color, null))}"><div class="team-hero-logo">${logoImg(t, 64)}</div>
      <div style="flex:1;min-width:200px"><div class="team-hero-name"><span class="team-hero-rank">#${p.num}</span> ${esc(p.name)}</div>
      <div class="team-hero-sub"><a href="${teamHref(school)}" style="color:inherit">${esc(school)}</a> · ${y}</div>${(c => (c ? `<div class="team-hero-sub">${c}</div>` : ''))(coachingNow(id))}${heroAwards(id, has)}</div>
      <a class="btn" href="${teamHref(school)}" id="pl-team">Team roster</a></div>
    ${scoreForm([['Position', `${posWords(p)}${p.alt?.length ? `, also ${p.alt.join(', ')}` : ''}`], ['Class', classWords(p)], ['Bats', HAND_WORD[p.bats] || p.bats], ['Throws', HAND_WORD[p.throws] || p.throws], p.home && ['Hometown', esc(p.home)],
      p.stars && ['Recruit', p.stars > 1 ? `${p.stars}-star${p.nat ? `, No. ${p.nat} in his class` : ''}` : 'Walk-on'], old.length && ['Transfer from', old.map(esc).join(', ')], p.rs && ['Redshirted', p.early ? `${p.rs}, before the school's first season` : p.rs], y === L.currentYear && ceiling(p) && ['Ceiling', `<span title="Best guess at where he'll be as a senior. It narrows every year he plays.">${ceilingText(p)}</span>`], war && [`${y} WAR`, f1(war.n)], wars.length > 1 && ['Career WAR', f1(wars.reduce((n, x) => n + x.n, 0))]])}
    ${scoreRates(p, t)}<p class="sc-key">${SCORE_KEY}</p></section>
    ${playerAwardsCard(id, has)}
    ${table('bat', BATC)}${table('pit', PITC)}
    ${has.length > 1 ? `<div class="card" style="margin-top:16px"><h2>Development</h2><div class="table-wrap"><table class="stat-table"><thead><tr><th>Season</th><th>Team</th><th>Cl</th><th class="num">OVR</th>${keys.map(k => `<th class="num" title="${RTITLE[k]}">${RLABEL[k]}</th>`).join('')}</tr></thead><tbody>${has.map((yr, i) => { const e = playerIndex(L.seasons[yr]).get(id), q = current(e.p, e.ros, L.seasons[yr].teams[e.school]); const pr = i ? (x => overall(current(x.p, x.ros, L.seasons[has[i - 1]].teams[x.school])))(playerIndex(L.seasons[has[i - 1]]).get(id)) : null, dl = pr === null ? 0 : overall(q) - pr; return `<tr><td>${yr}</td><td>${team(e.school, { rank: false, size: 16 })}</td><td>${classOf(e.p)}</td><td class="num"><b>${overall(q)}</b>${dl ? ` <span class="${dl > 0 ? 'good' : 'bad'} small">${dl > 0 ? '+' : ''}${dl}</span>` : ''}</td>${keys.map(k => `<td class="num">${q[k] ?? ''}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div></div>` : ''}
    ${per.some(x => x.bat?.pa || x.pit?.bf) ? '' : '<div class="card"><p class="muted" style="margin:0">Hasn\'t played in a game yet.</p></div>'}
    ${log.length ? `<div class="card" style="margin-top:16px"><h2>${y} game log</h2><div class="table-wrap"><table class="stat-table glog"><thead><tr><th>Game</th><th>Opponent</th><th>Result</th>${log.some(([, x]) => x.bat) ? '<th>Batting</th>' : ''}${log.some(([, x]) => x.pit) ? '<th>Pitching</th>' : ''}</tr></thead><tbody>${log.map(([g, x]) => { const opp = g.home === school ? g.away : g.home, my = g.home === school ? g.homeR : g.awayR, th = g.home === school ? g.awayR : g.homeR, w = winnerOf(g) === school; return `<tr data-g="${g.id}" tabindex="0"><td class="muted small">${esc(weekName(g.week, s))} ${esc(g.day)}</td><td><span class="muted small">${g.neutral ? 'vs' : g.home === school ? 'vs' : 'at'}</span> ${esc(opp)}</td><td><b class="${w ? 'good' : 'bad'}">${w ? 'W' : 'L'}</b> ${my}–${th}</td>${log.some(([, z]) => z.bat) ? `<td>${batText(x.bat)}</td>` : ''}${log.some(([, z]) => z.pit) ? `<td>${pitText(x.pit, x.dec)}</td>` : ''}</tr>`; }).join('')}</tbody></table></div></div>` : ''}
    ${s.teams[school] ? `<div class="card" style="margin-top:16px"><h2>Commissioner edits</h2><div class="row"><label class="field" style="flex:1;min-width:180px">Name <input type="text" id="pl-name" value="${esc(p.name)}"></label><label class="field" style="width:80px">No. <input type="number" id="pl-num" min="0" max="99" value="${p.num}"></label>
      ${keys.map(k => `<label class="field" style="width:76px" title="${RTITLE[k]}">${RLABEL[k]} <input type="number" min="30" max="99" data-pk="${k}" value="${p[k]}"></label>`).join('')}</div>
      <div class="row" style="margin-top:10px"><button class="btn primary" id="pl-save">Save changes</button><span class="small muted">Ratings apply to games simulated from now on. The team's OFF, PIT and DEF follow its players, so a big change moves them too.</span></div></div>` : ''}`;
  bindSplitTabs('plsplit', (kind, h) => { ui.pl[kind] = h; }, () => renderPlayer(id));
  $('#pl-team').onclick = () => { ctx.openRoster = true; };
  $$('.glog [data-g]').forEach(r => { r.onclick = () => openGame(Number(r.dataset.g)); r.onkeydown = e => { if (e.key === 'Enter') openGame(Number(r.dataset.g)); }; });
  if (y !== L.viewYear) $$('.glog [data-g]').forEach(r => { r.onclick = r.onkeydown = null; });
  if ($('#pl-save')) $('#pl-save').onclick = () => {
    const before = rosterLevels(ros);
    raw.name = $('#pl-name').value.trim() || raw.name; raw.num = clamp(Math.round(Number($('#pl-num').value) || 0), 0, 99);
    for (const el of $$('[data-pk]')) { const k = el.dataset.pk, v = clamp(Math.round(Number(el.value) || p[k]), 30, 99); raw[k] += v - p[k]; }
    refreshTeam(s, school, before);
    changed(); toast('Saved.');
  };
}
