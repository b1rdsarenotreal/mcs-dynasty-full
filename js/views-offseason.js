// The Offseason page's path of five steps, and what's in the ones about
// players and the schedule: Signing Day, the transfer portal, development,
// each team's roster and next season's schedule. The page itself (with
// coaches and conferences) is renderOffseason in js/views-league.js.

import { ctx, modal, $, $$, esc, toast, changed, logoImg, teamInfo, scoreRates, SCORE_KEY } from './ui.js?v=20261228135908';
import { classOf, overall, isPitcher, isTwoWay, current, playerIndex } from './roster.js?v=20261228135908';
import { seasonStats } from './stats.js?v=20261228135908';
import { starsLabel, REDSHIRT, ceiling, ceilingText, roleText } from './offseason.js?v=20261228135908';
import { OFF_STEPS, draftSchedule } from './league.js?v=20261228135908';
import { playerHref } from './boxscore.js?v=20261228135908';

// `step` is the one being looked at; draft.step is the furthest one reached.
export const offUi = { year: 0, step: 1, tab: '', sched: '', team: '', recruits: 40, portal: 60 };
const sg = x => `${x > 0 ? '+' : ''}${x}`;
const posOf = p => (isTwoWay(p) ? 'P/DP' : p.pos);
const plus = x => { const n = Math.round(x * 10) / 10; return `<b class="${n > 0 ? 'good' : n < 0 ? 'bad' : 'muted'}">${n > 0 ? '+' : ''}${n.toFixed(1)}</b>`; };
export const deltaTag = x => (x ? `<span class="delta ${x > 0 ? 'good' : 'bad'}">${sg(x)}</span>` : '<span class="delta"></span>');

const REASON = { 'fresh start': 'Wants a fresh start', 'more playing time': 'Wants to play more', 'coaching change': 'Coaching change', 'no head coach': 'No head coach', 'losing season': 'Losing season', 'moving up': 'Moving up to a bigger program', 'program left': 'His program left the dynasty', commissioner: 'Moved by you' };

// ---------- shared pieces ----------

const T = () => ctx.league.draft.teams;
const teamTag = s => { const t = T()[s] || teamInfo(s); return `<span class="team">${logoImg(t || { school: s }, 18)}${esc(s)}</span>`; };
const schoolOptions = (sel, skip = null) => Object.keys(T()).filter(s => s !== skip).sort().map(s => `<option ${s === sel ? 'selected' : ''}>${esc(s)}</option>`).join('');
const pbtn = id => `data-pcard="${esc(id)}"`;
const filterBar = (extra = '') => `<div class="row" style="margin:0 0 12px"><label class="field">Team <select id="ot-team"><option value="">All teams</option>${schoolOptions(offUi.team)}</select></label>${extra}</div>`;

function findPlayer(plan, id) {
  for (const [school, ros] of Object.entries(plan.rosters)) { const p = ros.players.find(x => x.id === id); if (p) return { p, school }; }
  const r = ctx.league.draft.pool.find(x => x.id === id);
  return r ? { p: r, school: null } : null;
}
function playerCard(plan, id) {
  const f = findPlayer(plan, id); if (!f) return;
  const { p } = f, late = (plan.signees[f.school] || []).some(x => x.id === id && x.late), school = late && ctx.league.draft.step < 4 ? null : f.school, ch = plan.changes[id], seen = playerIndex(ctx.league.seasons[ctx.league.currentYear]).has(id);
  modal.innerHTML = `<div class="modal-head"><h2>${esc(p.name)}</h2><button class="btn ghost" data-x>✕</button></div><div class="modal-body stack">
    <div>${p.stars ? `<span class="stars">${starsLabel(p.stars)}</span> ` : ''}${posOf(p)}${p.alt?.length ? ` <span class="muted">(also ${p.alt.join(', ')})</span>` : ''} · ${classOf(p)} · Bats ${p.bats}, throws ${p.throws}${p.home ? ` · ${esc(p.home)}` : ''}${ceiling(p) ? ` · Ceiling ${ceilingText(p)}` : ''}</div>
    <div>${school ? teamTag(school) : '<span class="muted">Unsigned</span>'}${ch ? ` <span class="muted">Overall ${ch.from} last season, ${ch.to} now</span>` : p.nat ? ` <span class="muted">No. ${p.nat} recruit in the country</span>` : ''}</div>
    <div class="scorecard sc-plain" title="${SCORE_KEY}">${scoreRates(p, school ? ctx.league.draft?.teams?.[school] || teamInfo(school) : null)}</div>
    ${seen ? `<a href="${playerHref(id)}" data-go>Stats and game log</a>` : ''}</div>`;
  $$('[data-x], [data-go]', modal).forEach(b => b.addEventListener('click', () => modal.close()));
  modal.onclose = null; modal.showModal();
}

// ---------- tabs ----------

export function portalTab(plan) {
  const L = ctx.league, d = L.draft, f = offUi.team;
  const list = plan.entries.filter(e => !f || e.from === f || e.to === f), moved = plan.entries.filter(e => e.to).length, withdrew = plan.entries.filter(e => e.withdrew).length;
  const after = Object.entries(plan.signees).flatMap(([s, l]) => l.filter(x => x.late && (!f || s === f)).map(x => ({ ...x, s }))), late = after.filter(x => x.p.stars > 1), walk = after.length - late.length;
  const row = e => { const p = e.p, call = d.calls.portal[e.id];
    return `<tr><td><button class="linkish" ${pbtn(e.id)}>${esc(p.name)}</button> <span class="muted small">${classOf(p)} · ${posOf(p)}</span></td><td class="num"><b>${overall(p)}</b></td><td>${teamTag(e.from)}<div class="small muted">${REASON[e.reason] || esc(e.reason)}${e.reason === 'program left' ? '' : e.plays ? ' · was a regular' : ' · wasn\'t a regular'}</div></td>
      <td>${e.to ? `<b>${teamTag(e.to)}</b>` : e.override ? '<span class="muted">Stays (your call)</span>' : e.withdrew ? '<span class="muted">Withdrew, stays</span>' : '<span class="muted">Leaves the league</span>'}${e.override && e.to ? ' <span class="badge manual">Your call</span>' : ''}${e.role === undefined ? '' : `<div class="small muted">${roleText(e.role)}</div>`}</td>
      <td><select data-portal="${esc(e.id)}" aria-label="Where ${esc(p.name)} goes"><option value="__auto" ${call === undefined ? 'selected' : ''}>His choice</option>${T()[e.from] ? `<option value="" ${call === '' ? 'selected' : ''}>Stays at ${esc(e.from)}</option>` : ''}${schoolOptions(call, e.from)}</select></td></tr>`; };
  return `<div class="card recruit"><div class="row" style="margin-bottom:6px"><h2 style="margin:0">Transfer portal</h2><span class="muted small">${plan.entries.length} entered · ${moved} found a new school · ${withdrew} withdrew</span></div>
    <p class="small muted" style="margin:0 0 12px">These are real players from last season's rosters. They leave to play more, after a coaching change or a losing season, or to move up from a small program. Each picks a school by its standing, his chance to play there, the coach and the distance, and the best players choose first. Nearly all of them only go where they should play; now and then one would rather sit at a big program. This year's recruits have signed, so spots are tighter, and a player who finds nothing better goes back. He keeps his stats and ratings wherever he goes.</p>
    ${filterBar('')}
    ${list.length ? `<div class="table-wrap"><table class="rec-table"><thead><tr><th>Player</th><th class="num">OVR</th><th>Leaving</th><th>Going to</th><th>Override</th></tr></thead><tbody>${list.slice(0, offUi.portal).map(row).join('')}</tbody></table></div>${list.length > offUi.portal ? `<button class="btn" id="ot-moreportal" style="margin-top:10px">Show all ${list.length}</button>` : ''}` : '<p class="muted">Nobody to show here.</p>'}
    ${after.length ? `<h3 style="margin:18px 0 6px">Late signees</h3><p class="small muted" style="margin:0 0 8px">Once the portal closed, ${late.length} recruit${late.length === 1 ? '' : 's'} still looking${walk ? ` and ${walk} walk-on${walk === 1 ? '' : 's'}` : ''} took the spots left open.</p><div class="late-list">${after.map(x => `<span>${logoImg(T()[x.s], 18)}<button class="linkish" ${pbtn(x.id)}>${esc(x.p.name)}</button> <span class="muted small">${posOf(x.p)} · ${x.p.stars > 1 ? starsLabel(x.p.stars) : 'walk-on'}</span></span>`).join('')}</div>` : ''}
    <h3 style="margin:18px 0 6px">Move any player</h3>
    <div class="row"><label class="field">From <select id="mv-from"><option value="">Choose a team</option>${schoolOptions(offUi.moveFrom || f)}</select></label><label class="field" style="min-width:220px">Player <select id="mv-player"></select></label><label class="field">To <select id="mv-to">${schoolOptions('')}</select></label><button class="btn primary" id="mv-go" style="align-self:flex-end">Move him</button></div></div>`;
}

// Who sits out a year of eligibility, with the commissioner's say.
function redshirtCard(plan) {
  const L = ctx.league, d = L.draft, f = offUi.team, last = L.seasons[L.currentYear], ix = playerIndex(last), all = Object.entries(plan.redshirts || {}), calls = d.calls.redshirt || {};
  if (last.settings?.redshirts === false) return '<div class="card recruit"><h2 style="margin:0 0 4px">Redshirts</h2><p class="small muted" style="margin:0">Redshirts are off. Turn them on in <a href="#/settings">Settings</a>.</p></div>';
  const st = seasonStats(last), n = all.reduce((k, [, x]) => k + x.picked.length, 0);
  const rows = all.filter(([s]) => !f || s === f).flatMap(([s, x]) => x.pool.filter(id => f || x.picked.includes(id) || calls[id] !== undefined).map(id => ({ s, id, on: x.picked.includes(id), p: ix.get(id).p }))).sort((a, b) => b.on - a.on || a.s.localeCompare(b.s) || (ceiling(b.p)?.[1] || 0) - (ceiling(a.p)?.[1] || 0));
  const row = x => { const b = st.bat[x.id], a = st.pit[x.id], g = Math.max(b?.g || 0, a?.g || 0), c = calls[x.id];
    return `<tr><td><b>${esc(x.p.name)}</b> <span class="muted small">${classOf(x.p)} · ${posOf(x.p)}</span></td><td>${teamTag(x.s)}</td><td class="num">${overall(current(x.p, last.rosters[x.s], last.teams[x.s]))}</td><td class="num nowrap">${ceilingText(x.p)}</td><td class="num">${g}</td><td>${x.on ? '<b>Redshirts</b>' : '<span class="muted">Moves up a class</span>'}${c !== undefined ? ' <span class="badge manual">Your call</span>' : ''}</td>
      <td><select data-rs="${esc(x.id)}" data-school="${esc(x.s)}" aria-label="Redshirt ${esc(x.p.name)}?"><option value="">Coach's choice</option><option value="1" ${c === true ? 'selected' : ''}>Redshirt him</option><option value="0" ${c === false ? 'selected' : ''}>Don't redshirt</option></select></td></tr>`; };
  return `<details class="card recruit rs-card" ${offUi.rs ? 'open' : ''}><summary><b>Redshirts</b> <span class="muted small">${n} player${n === 1 ? '' : 's'} kept a year of eligibility</span></summary>
    <p class="small muted" style="margin:8px 0 12px">A freshman or sophomore who hardly played can come back in the same class. The limits: once in a career, ${REDSHIRT.team} a year from one school, and no more than ${REDSHIRT.games} games and ${REDSHIRT.pa} plate appearances for a hitter, or ${REDSHIRT.armGames} games and ${REDSHIRT.bf} batters for a pitcher. He develops about half as fast that year, and he can't go in the portal this offseason.${f ? '' : ' Pick a team below to see everyone who could.'}</p>
    ${rows.length ? `<div class="table-wrap"><table class="rec-table"><thead><tr><th>Player</th><th>Team</th><th class="num">OVR</th><th class="num" title="Best guess at where he'll be as a senior">Ceiling</th><th class="num" title="Games he got into">Games</th><th>Decision</th><th>Override</th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>` : `<p class="muted">Nobody${f ? ` at ${esc(f)}` : ''} could redshirt.</p>`}</details>`;
}

export function recruitTab(plan) {
  const d = ctx.league.draft, L0 = ctx.league.seasons[ctx.league.currentYear], f = offUi.team, where = {};
  for (const [s, l] of Object.entries(plan.signees)) for (const x of l) where[x.id] = { s, forced: x.forced, late: x.late, since: x.since, flip: x.flip };
  // Late signees aren't known until the portal has opened.
  const open = d.step >= 4; if (!open) for (const id in where) if (where[id].late) delete where[id];
  const unsigned = plan.unsigned + (open ? 0 : plan.late);
  const world = d.pool.filter(p => p.country).length, list = d.pool.filter(p => (!f || where[p.id]?.s === f) && (!offUi.world || p.country));
  const race = !!L0.recruits?.pool;
  const row = p => { const w = where[p.id], call = d.calls.sign[p.id];
    return `<tr><td class="num muted">${p.nat}</td><td class="stars">${starsLabel(p.stars)}</td><td><button class="linkish" ${pbtn(p.id)}>${esc(p.name)}</button> <span class="muted small">${posOf(p)}</span><div class="small muted">${esc(p.home)}</div></td><td class="num"><b>${overall(p)}</b></td><td class="num nowrap">${ceilingText(p)}</td>
      <td>${w ? teamTag(w.s) : `<span class="muted">${open ? 'Unsigned' : 'Still looking'}</span>`}${w?.late ? ' <span class="muted small">Late</span>' : ''}${w?.flip ? ` <span class="muted small">Flipped from ${esc(w.flip)}</span>` : w && race && w.since === undefined && !w.late && !w.forced ? ' <span class="muted small">Signing Day</span>' : ''}${w?.forced ? ' <span class="badge manual">Your call</span>' : ''}</td><td><select data-sign="${esc(p.id)}" aria-label="Where ${esc(p.name)} signs"><option value="">His choice</option>${schoolOptions(call)}</select></td></tr>`; };
  const cls = Object.entries(plan.classes).sort((a, b) => a[1].rank - b[1].rank);
  const clsRow = ([s, c]) => { const best = (plan.signees[s] || []).filter(x => x.p.stars > 1).sort((a, b) => (a.p.nat ?? 9999) - (b.p.nat ?? 9999)).slice(0, 2).map(x => esc(x.p.name)).join(', ');
    return `<tr><td class="num">${c.rank}</td><td><button class="linkish" data-cls="${esc(s)}">${teamTag(s)}</button><div class="small muted">${best}</div></td><td class="stars">${starsLabel(c.stars)}</td><td class="num">${c.size}</td></tr>`; };
  return `${redshirtCard(plan)}<div class="recruit-cols"><div class="card recruit"><div class="row" style="margin-bottom:6px"><h2 style="margin:0">${d.year} recruits</h2><span class="muted small">${d.pool.length} in the national class · ${world} international · ${unsigned} ${open ? 'unsigned' : 'still looking'}</span></div>
      <p class="small muted" style="margin:0 0 12px">${race ? 'Commitments from <a href="#/recruiting">the season</a> sign first, though a few flip, mostly after a coaching change. Everyone else picks today. ' : ''}Every recruit picks a school that has a spot at his position, weighing the program, the coach, his chance to play and how far it is from home. Stars are the scouts' opinion, so some three-stars turn out better than five-stars. The ceiling is their guess at where he'll be as a senior, and every class has a few they get badly wrong. Anyone still looking gets another chance after the transfer portal.</p>
      ${filterBar(`<label class="check" style="align-self:flex-end"><input type="checkbox" id="ot-world" ${offUi.world ? 'checked' : ''}> International players only</label>` + (Object.keys(d.calls.sign).length ? '<button class="btn ghost" id="ot-undosign" style="align-self:flex-end">Undo your calls</button>' : ''))}
      <div class="table-wrap"><table class="rec-table"><thead><tr><th class="num">#</th><th>Stars</th><th>Recruit</th><th class="num">OVR</th><th class="num" title="Best guess at where he'll be as a senior">Ceiling</th><th>Signed with</th><th>Override</th></tr></thead><tbody>${list.slice(0, offUi.recruits).map(row).join('')}</tbody></table></div>
      ${open && f && (plan.signees[f] || []).some(x => x.p.stars === 1) ? `<p class="small muted">Walk-ons: ${plan.signees[f].filter(x => x.p.stars === 1).map(x => `${esc(x.p.name)} (${x.p.pos})`).join(', ')}</p>` : ''}
      ${list.length > offUi.recruits ? `<button class="btn" id="ot-more" style="margin-top:10px">Show more (${list.length - offUi.recruits} left)</button>` : ''}</div>
    <div class="card recruit"><h2>Class rankings</h2><div class="table-wrap"><table class="rec-table"><thead><tr><th class="num">#</th><th>School</th><th>Class</th><th class="num">Size</th></tr></thead><tbody>${cls.map(clsRow).join('')}</tbody></table></div></div></div>`;
}

export function developTab(plan) {
  const f = offUi.team, all = [];
  for (const [s, ros] of Object.entries(plan.rosters)) for (const p of ros.players) { const c = plan.changes[p.id]; if (c) all.push({ p, s, ...c, d: c.to - c.from }); }
  const list = all.filter(x => !f || x.s === f), n = f ? 40 : 25;
  const up = [...list].sort((a, b) => b.d - a.d || b.to - a.to).filter(x => x.d > 0).slice(0, n), down = [...list].sort((a, b) => a.d - b.d || b.from - a.from).filter(x => x.d < 0).slice(0, n);
  const row = x => `<tr><td><button class="linkish" ${pbtn(x.p.id)}>${esc(x.p.name)}</button> <span class="muted small">${classOf(x.p)} · ${posOf(x.p)}</span></td><td>${teamTag(x.s)}</td><td class="num muted">${x.from}</td><td class="num"><b>${x.to}</b></td><td class="num">${plus(x.d).replace('.0<', '<')}</td></tr>`;
  const tbl = (title, l) => `<section><h3>${title}</h3>${l.length ? `<div class="table-wrap"><table class="rec-table"><thead><tr><th>Player</th><th>Team</th><th class="num">Was</th><th class="num">Now</th><th class="num"></th></tr></thead><tbody>${l.map(row).join('')}</tbody></table></div>` : '<p class="muted small">Nobody.</p>'}</section>`;
  const avg = list.length ? list.reduce((a, x) => a + x.d, 0) / list.length : 0;
  return `<div class="card recruit"><div class="row" style="margin-bottom:6px"><h2 style="margin:0">Player development</h2><span class="muted small">${list.length} returning players · average ${plus(avg)}</span></div>
    <p class="small muted" style="margin:0 0 12px">Everyone who comes back changes a little. Most head toward their ceiling, freshmen fastest. How the team did, how he played for his rating, the coach and some luck push him past it or short of it. Now and then a player breaks out or slips.</p>
    ${filterBar('')}<div class="recruit-grid">${tbl('Most improved', up)}${tbl('Took a step back', down)}</div></div>`;
}

// Where a team's change came from, for the Teams table.
export function changeCell(t, plan) {
  const n = plan.note[t.school];
  if (!n || n.isNew) return '<span class="muted small">New to the dynasty</span>';
  const p = n.parts;
  return `<div class="chg" title="How much each part moved the team's overall rating">${[['Seniors gone', p.seniors], ['Development', p.development], ['Freshmen', p.freshmen], ['Portal', p.portal]].map(([l, v]) => `<span>${l} ${plus(v)}</span>`).join('')}</div>`;
}

export function rosterModal(plan, school) {
  const n = plan.note[school], L = ctx.league, last = L.seasons[L.currentYear], ros = plan.rosters[school].players;
  const signed = new Set((plan.signees[school] || []).map(x => x.id));
  const row = p => { const c = plan.changes[p.id], d = c ? c.to - c.from : null;
    return `<tr><td>${esc(p.name)}</td><td>${classOf(p)}</td><td>${posOf(p)}</td><td class="num"><b>${overall(p)}</b></td><td class="num">${d ? plus(d).replace('.0<', '<') : ''}</td><td class="small">${p.rs === L.draft.year - 1 ? 'Redshirted' : p.from ? `Transfer from ${esc(p.from)}` : signed.has(p.id) ? (p.stars > 1 ? `<span class="stars">${starsLabel(p.stars)}</span> recruit` : 'Walk-on') : ''}</td></tr>`; };
  const tbl = l => `<div class="table-wrap"><table class="rec-table"><thead><tr><th>Player</th><th>Cl</th><th>Pos</th><th class="num">OVR</th><th class="num">Change</th><th></th></tr></thead><tbody>${l.sort((a, b) => overall(b) - overall(a)).map(row).join('')}</tbody></table></div>`;
  const prevRos = last.rosters?.[school], ix = new Map((prevRos?.players || []).map(p => [p.id, p]));
  const grads = (n.grads || []).map(id => ix.get(id)).filter(Boolean).map(p => `${esc(p.name)} (${posOf(p)}, ${overall(current(p, prevRos, last.teams[school]))})`);
  const out = plan.entries.filter(e => e.from === school && e.to).map(e => `${esc(e.p.name)} to ${esc(e.to)}`);
  modal.innerHTML = `<div class="modal-head"><h2>${esc(school)} · ${L.draft.year} roster</h2><button class="btn ghost" data-x>✕</button></div><div class="modal-body stack roster-modal">
    ${grads.length ? `<div class="small"><b>Graduated:</b> ${grads.join(', ')}</div>` : ''}${out.length ? `<div class="small"><b>Transferred out:</b> ${out.join(', ')}</div>` : ''}
    <div><h3>Hitters</h3>${tbl(ros.filter(p => !isPitcher(p)))}</div><div><h3>Pitchers</h3>${tbl(ros.filter(isPitcher))}</div></div>`;
  modal.classList.add('tall-modal');
  $('[data-x]', modal).onclick = () => modal.close();
  modal.onclose = () => modal.classList.remove('tall-modal');
  modal.showModal();
}

// ---------- the path ----------

// Around the bases as on the Schedule page: the on-deck circle, first to third
// and home plate. A step opens once you've been through
// the ones before it, and you can always go back.
export function offPath(d) {
  const deck = '<circle cx="34" cy="34" r="27"/>', base = '<path d="M34 4 64 34 34 64 4 34Z"/>', home = '<path d="M8 8H60V34L34 62 8 34Z"/>';
  return `<ol class="off-path">${OFF_STEPS.map((l, i) => { const n = i + 1, open = n <= d.step, done = n < d.step, on = n === offUi.step;
    return `<li class="${done ? 'done' : ''}${on ? ' on' : ''}${n === d.step ? ' at' : ''}"><button type="button" data-ostep="${n}" ${open ? '' : 'disabled'} ${on ? 'aria-current="step"' : ''}><svg viewBox="-6 -6 80 84" aria-hidden="true"><g class="op-shape">${n === 1 ? deck : n === OFF_STEPS.length ? home : base}</g>${done ? '<path class="op-tick" d="M24 34l7 7 13-14"/>' : `<text x="34" y="42" text-anchor="middle">${n}</text>`}</svg><b>${l}</b></button></li>`; }).join('')}</ol>`;
}

// ---------- the schedule ----------

let schedMemo = { key: '', games: [] };
// Next season's games as things stand, worked out again only if something changed.
function schedule() {
  const L = ctx.league, d = L.draft, key = JSON.stringify([d.year, d.scheduleSeed, L.seasons[L.currentYear].settings, Object.values(d.teams).map(t => [t.school, t.conference, t.city, t.off, t.pit, t.def])]);
  if (schedMemo.key !== key) schedMemo = { key, games: draftSchedule(L) };
  return schedMemo.games;
}
export function scheduleTab() {
  const L = ctx.league, d = L.draft, games = schedule(), names = Object.keys(d.teams).sort(), n = {};
  for (const g of games) for (const t of [g.home, g.away]) n[t] = (n[t] || 0) + 1;
  const counts = names.map(t => n[t] || 0), lo = Math.min(...counts), hi = Math.max(...counts), weeks = Math.max(...games.map(g => g.week));
  if (!d.teams[offUi.sched]) offUi.sched = d.teams[L.seasons[L.currentYear].post?.champion] ? L.seasons[L.currentYear].post.champion : names[0];
  const me = offUi.sched, mine = games.filter(g => g.home === me || g.away === me), conf = mine.filter(g => g.confGame).length;
  const tag = (s, at) => `<span class="sp-opp"><span class="muted">${at}</span>${logoImg(d.teams[s], 20)}<span>${esc(s)}</span></span>`;
  const cell = list => {
    // One line for a series or a midweek game, one for a whole early-season tournament.
    const by = new Map();
    for (const g of list) { const opp = g.home === me ? g.away : g.home, k = g.tourney || `${opp}|${g.series || g.midweek || g.day}`; if (!by.has(k)) by.set(k, { g, opp, n: 0, opps: new Set() }); const x = by.get(k); x.n++; x.opps.add(opp); }
    return [...by.values()].map(({ g, opp, n, opps }) => `<div class="sp-line${g.confGame ? ' conf' : ''}">${g.tourney ? `<span class="sp-opp"><b>${esc(g.label || 'Tournament')}</b></span><span class="sp-many">${[...opps].map(o => tag(o, '')).join('')}</span>` : tag(opp, g.home === me || g.neutral ? 'vs.' : 'at')}<span class="muted small">${g.tourney ? `${n} games` : `${n > 1 ? `${n} games` : esc(g.day)}${g.confGame ? ' · conference' : ''}`}</span></div>`).join('');
  };
  return `<div class="card"><div class="row" style="margin-bottom:6px"><h2 style="margin:0">${d.year} schedule</h2><span class="muted small">${games.length} games · ${weeks} weeks · ${lo === hi ? lo : `${lo} to ${hi}`} games a team</span><span class="spacer"></span><button class="btn" id="sp-shuffle">Shuffle the schedule</button></div>
    <p class="small muted" style="margin:0 0 12px">This is what gets built from the conferences you set. Shuffle it as often as you like. The number of weeks, midweek games and early-season tournaments are in <a href="#/settings">Settings</a>.</p>
    <label class="field" style="max-width:260px;margin-bottom:12px">Team <select id="sp-team">${schoolOptions(me)}</select></label>
    <p class="small" style="margin:0 0 8px"><b>${esc(me)}</b>: ${mine.length} games, ${conf} in the ${esc(d.teams[me].conference)}, ${mine.filter(g => g.home === me && !g.neutral).length} at home</p>
    <div class="sp-list">${Array.from({ length: weeks }, (_, i) => i + 1).map(w => { const l = mine.filter(g => g.week === w).sort((a, b) => a.order - b.order); return `<div class="sp-week"><b>Week ${w}</b><div>${l.length ? cell(l) : '<span class="muted small">Off</span>'}</div></div>`; }).join('')}</div></div>`;
}

export function bindOffTabs(plan, redraw) {
  const d = ctx.league.draft;
  if ($('#sp-team')) $('#sp-team').onchange = e => { offUi.sched = e.target.value; redraw(); };
  if ($('#sp-shuffle')) $('#sp-shuffle').onclick = () => { d.scheduleSeed = 1 + Math.floor(Math.random() * 2 ** 31); changed({ progress: false }); toast('New schedule drawn.'); };
  if ($('#ot-team')) $('#ot-team').onchange = e => { offUi.team = e.target.value; redraw(); };
  $$('[data-pcard]').forEach(b => (b.onclick = () => playerCard(plan, b.dataset.pcard)));
  $$('[data-cls]').forEach(b => (b.onclick = () => { offUi.team = b.dataset.cls; redraw(); window.scrollTo(0, 0); }));
  if ($('#ot-world')) $('#ot-world').onchange = e => { offUi.world = e.target.checked; redraw(); };
  if ($('#ot-more')) $('#ot-more').onclick = () => { offUi.recruits += 60; redraw(); };
  if ($('#ot-moreportal')) $('#ot-moreportal').onclick = () => { offUi.portal = 9999; redraw(); };
  if ($('#ot-undosign')) $('#ot-undosign').onclick = () => { d.calls.sign = {}; changed({ progress: false }); };
  if ($('.rs-card')) $('.rs-card').ontoggle = e => { offUi.rs = e.target.open; };
  $$('[data-rs]').forEach(sel => (sel.onchange = () => {
    const calls = (d.calls.redshirt ||= {}), id = sel.dataset.rs, x = plan.redshirts[sel.dataset.school];
    if (sel.value === '1' && x.pool.filter(k => k !== id && calls[k] === true).length >= REDSHIRT.team) { toast(`${sel.dataset.school} already has ${REDSHIRT.team} redshirts, the most a school can have in a year.`, true); return redraw(); }
    if (sel.value) calls[id] = sel.value === '1'; else delete calls[id];
    changed({ progress: false });
  }));
  $$('[data-portal]').forEach(sel => (sel.onchange = () => { if (sel.value === '__auto') delete d.calls.portal[sel.dataset.portal]; else d.calls.portal[sel.dataset.portal] = sel.value; changed({ progress: false }); }));
  $$('[data-sign]').forEach(sel => (sel.onchange = () => { if (sel.value) d.calls.sign[sel.dataset.sign] = sel.value; else delete d.calls.sign[sel.dataset.sign]; changed({ progress: false }); }));
  if ($('#mv-from')) {
    // Players who came back to (or stayed at) the school; recruits are moved on the Recruiting tab.
    const fill = () => { const s = $('#mv-from').value, l = (plan.rosters[s]?.players || []).filter(p => plan.changes[p.id] && !p.from).sort((a, b) => overall(b) - overall(a)); $('#mv-player').innerHTML = l.map(p => `<option value="${esc(p.id)}">${esc(p.name)} (${posOf(p)}, ${overall(p)})</option>`).join('') || '<option value="">No one to move</option>'; };
    $('#mv-from').onchange = () => { offUi.moveFrom = $('#mv-from').value; fill(); }; fill();
    $('#mv-go').onclick = () => {
      const id = $('#mv-player').value, to = $('#mv-to').value, from = $('#mv-from').value;
      if (!id) return toast('Pick a player first.', true);
      if (to === from) return toast('Pick a different school.', true);
      d.calls.portal[id] = to; const p = findPlayer(plan, id).p;
      changed({ progress: false }); toast(`${p.name} moves from ${from} to ${to}.`);
    };
  }
}

// The offseason's comings and goings on a team's season page.
export function movesCard(s, name) {
  const r = s.recruiting, ix = playerIndex(s);
  const signed = (r?.signees?.[name] || []).map(id => ix.get(id)?.p).filter(Boolean).sort((a, b) => (a.nat ?? 9999) - (b.nat ?? 9999));
  const wait = (s.rosters?.[name]?.players || []).filter(p => p.rs === s.year - 1), sat = wait.filter(p => !p.early), early = wait.filter(p => p.early);
  const real = (r?.portal || []).filter(e => ix.has(e.id)), inn = real.filter(e => e.to === name), out = real.filter(e => e.from === name);
  if (!signed.length && !inn.length && !out.length && !sat.length && !early.length) return '';
  const nm = id => { const p = ix.get(id).p; return `<a class="pl-link" href="${playerHref(id)}">${esc(p.name)}</a> <span class="muted small">${posOf(p)}</span>`; };
  const c = r?.classes?.[name];
  return `<div class="card team-pipeline" style="margin-top:16px"><h2>Offseason moves</h2>
    ${signed.length ? `<h3>Signing class ${c ? `<span class="stars">${starsLabel(c.stars)}</span> <span class="muted small">No. ${c.rank}</span>` : ''}</h3><ul class="plain-list">${signed.map(p => `<li><span class="stars">${p.stars > 1 ? starsLabel(p.stars) : ''}</span> ${nm(p.id)} <span class="muted small">${esc(p.home || '')}${p.stars === 1 ? ' · walk-on' : ''}</span></li>`).join('')}</ul>` : ''}
    ${sat.length ? `<h3>Redshirted last season</h3><ul class="plain-list">${sat.map(p => `<li>${nm(p.id)} <span class="muted small">back as a ${{ 1: 'freshman', 2: 'sophomore' }[p.cls]}</span></li>`).join('')}</ul>` : ''}
    ${early.length ? `<h3>Signed before the first season</h3><p class="small muted" style="margin:0">${early.length} players joined while the program was being built. They sat out ${s.year - 1} as their redshirt year, so they have an extra year of eligibility (the ones marked R- on the roster).</p>` : ''}
    ${inn.length ? `<h3>Transfers in</h3><ul class="plain-list">${inn.map(e => `<li>${nm(e.id)} <span class="muted small">from ${esc(e.from)}</span></li>`).join('')}</ul>` : ''}
    ${out.length ? `<h3>Transfers out</h3><ul class="plain-list">${out.map(e => `<li>${nm(e.id)} <span class="muted small">to ${esc(e.to)}</span></li>`).join('')}</ul>` : ''}</div>`;
}
