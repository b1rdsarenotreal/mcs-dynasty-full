// The Offseason page's player tabs: the transfer portal, recruiting,
// development, and each team's roster for next season. The page itself (with
// coaches and conferences) is renderOffseason in js/views-league.js.

import { ctx, modal, $, $$, esc, toast, changed, logoImg, teamInfo } from './ui.js?v=20261222203638';
import { CLASS, overall, isPitcher, isTwoWay, current, playerIndex } from './roster.js?v=20261222203638';
import { starsLabel } from './offseason.js?v=20261222203638';
import { playerHref } from './boxscore.js?v=20261222203638';

export const offUi = { tab: 'teams', team: '', recruits: 40, portal: 60 };
const sg = x => `${x > 0 ? '+' : ''}${x}`;
const posOf = p => (isTwoWay(p) ? 'P/DP' : p.pos);
const plus = x => { const n = Math.round(x * 10) / 10; return `<b class="${n > 0 ? 'good' : n < 0 ? 'bad' : 'muted'}">${n > 0 ? '+' : ''}${n.toFixed(1)}</b>`; };
export const deltaTag = x => (x ? `<span class="delta ${x > 0 ? 'good' : 'bad'}">${sg(x)}</span>` : '<span class="delta"></span>');

const LABEL = { con: 'Contact', pow: 'Power', eye: 'Plate discipline', spd: 'Speed', fld: 'Fielding', stf: 'Stuff', ctl: 'Control', mov: 'Movement', sta: 'Stamina' };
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
  const { p, school } = f, ch = plan.changes[id], seen = playerIndex(ctx.league.seasons[ctx.league.currentYear]).has(id);
  const keys = Object.keys(LABEL).filter(k => p[k] !== undefined);
  modal.innerHTML = `<div class="modal-head"><h2>${esc(p.name)}</h2><button class="btn ghost" data-x>✕</button></div><div class="modal-body stack">
    <div>${p.stars ? `<span class="stars">${starsLabel(p.stars)}</span> ` : ''}${posOf(p)}${p.alt?.length ? ` <span class="muted">(also ${p.alt.join(', ')})</span>` : ''} · ${CLASS[p.cls]} · Bats ${p.bats}, throws ${p.throws}${p.home ? ` · ${esc(p.home)}` : ''}</div>
    <div>${school ? teamTag(school) : '<span class="muted">Unsigned</span>'}${ch ? ` <span class="muted">Overall ${ch.from} last season, ${ch.to} now</span>` : p.nat ? ` <span class="muted">No. ${p.nat} recruit in the country</span>` : ''}</div>
    <div class="kpis kpis-sm" style="margin:0"><div class="kpi"><div class="v">${overall(p)}</div><div class="l">Overall</div></div>${p.pot != null ? `<div class="kpi"><div class="v">${p.pot}</div><div class="l">Potential</div></div>` : ''}${keys.map(k => `<div class="kpi"><div class="v">${p[k]}</div><div class="l">${LABEL[k]}</div></div>`).join('')}</div>
    ${seen ? `<a href="${playerHref(id)}" data-go>Stats and game log</a>` : ''}</div>`;
  $$('[data-x], [data-go]', modal).forEach(b => b.addEventListener('click', () => modal.close()));
  modal.onclose = null; modal.showModal();
}

// ---------- tabs ----------

export function portalTab(plan) {
  const L = ctx.league, d = L.draft, f = offUi.team;
  const list = plan.entries.filter(e => !f || e.from === f || e.to === f), moved = plan.entries.filter(e => e.to).length, withdrew = plan.entries.filter(e => e.withdrew).length;
  const row = e => { const p = e.p, call = d.calls.portal[e.id];
    return `<tr><td><button class="linkish" ${pbtn(e.id)}>${esc(p.name)}</button> <span class="muted small">${CLASS[p.cls]} · ${posOf(p)}</span></td><td class="num"><b>${overall(p)}</b></td><td>${teamTag(e.from)}<div class="small muted">${REASON[e.reason] || esc(e.reason)}</div></td>
      <td>${e.to ? `<b>${teamTag(e.to)}</b>` : e.override ? '<span class="muted">Stays (your call)</span>' : e.withdrew ? '<span class="muted">Withdrew, stays</span>' : '<span class="muted">Leaves the league</span>'}${e.override && e.to ? ' <span class="badge manual">Your call</span>' : ''}</td>
      <td><select data-portal="${esc(e.id)}" aria-label="Where ${esc(p.name)} goes"><option value="__auto" ${call === undefined ? 'selected' : ''}>His choice</option>${T()[e.from] ? `<option value="" ${call === '' ? 'selected' : ''}>Stays at ${esc(e.from)}</option>` : ''}${schoolOptions(call, e.from)}</select></td></tr>`; };
  return `<div class="card recruit"><div class="row" style="margin-bottom:6px"><h2 style="margin:0">Transfer portal</h2><span class="muted small">${plan.entries.length} entered · ${moved} found a new school · ${withdrew} withdrew</span></div>
    <p class="small muted" style="margin:0 0 12px">These are real players from last season's rosters. They leave to play more, after a coaching change or a losing season, or to move up from a small program. Each picks a school by its standing, his chance to play there, the coach and the distance, and the best players choose first. He keeps his stats and ratings wherever he goes.</p>
    ${filterBar('')}
    ${list.length ? `<div class="table-wrap"><table class="rec-table"><thead><tr><th>Player</th><th class="num">OVR</th><th>Leaving</th><th>Going to</th><th>Override</th></tr></thead><tbody>${list.slice(0, offUi.portal).map(row).join('')}</tbody></table></div>${list.length > offUi.portal ? `<button class="btn" id="ot-moreportal" style="margin-top:10px">Show all ${list.length}</button>` : ''}` : '<p class="muted">Nobody to show here.</p>'}
    <h3 style="margin:18px 0 6px">Move any player</h3>
    <div class="row"><label class="field">From <select id="mv-from"><option value="">Choose a team</option>${schoolOptions(offUi.moveFrom || f)}</select></label><label class="field" style="min-width:220px">Player <select id="mv-player"></select></label><label class="field">To <select id="mv-to">${schoolOptions('')}</select></label><button class="btn primary" id="mv-go" style="align-self:flex-end">Move him</button></div></div>`;
}

export function recruitTab(plan) {
  const d = ctx.league.draft, f = offUi.team, where = {};
  for (const [s, l] of Object.entries(plan.signees)) for (const x of l) where[x.id] = { s, forced: x.forced };
  const world = d.pool.filter(p => p.country).length, list = d.pool.filter(p => (!f || where[p.id]?.s === f) && (!offUi.world || p.country));
  const row = p => { const w = where[p.id], call = d.calls.sign[p.id];
    return `<tr><td class="num muted">${p.nat}</td><td class="stars">${starsLabel(p.stars)}</td><td><button class="linkish" ${pbtn(p.id)}>${esc(p.name)}</button> <span class="muted small">${posOf(p)}</span><div class="small muted">${esc(p.home)}</div></td><td class="num"><b>${overall(p)}</b></td><td class="num">${p.pot}</td>
      <td>${w ? teamTag(w.s) : '<span class="muted">Unsigned</span>'}${w?.forced ? ' <span class="badge manual">Your call</span>' : ''}</td><td><select data-sign="${esc(p.id)}" aria-label="Where ${esc(p.name)} signs"><option value="">His choice</option>${schoolOptions(call)}</select></td></tr>`; };
  const cls = Object.entries(plan.classes).sort((a, b) => a[1].rank - b[1].rank);
  const clsRow = ([s, c]) => { const best = (plan.signees[s] || []).filter(x => x.p.stars > 1).sort((a, b) => (a.p.nat ?? 9999) - (b.p.nat ?? 9999)).slice(0, 2).map(x => esc(x.p.name)).join(', ');
    return `<tr><td class="num">${c.rank}</td><td><button class="linkish" data-cls="${esc(s)}">${teamTag(s)}</button><div class="small muted">${best}</div></td><td class="stars">${starsLabel(c.stars)}</td><td class="num">${c.size}</td></tr>`; };
  return `<div class="recruit-cols"><div class="card recruit"><div class="row" style="margin-bottom:6px"><h2 style="margin:0">${d.year} recruits</h2><span class="muted small">${d.pool.length} in the national class · ${world} international · ${plan.unsigned} unsigned</span></div>
      <p class="small muted" style="margin:0 0 12px">Every recruit picks a school that has a spot at his position, weighing the program, the coach, his chance to play and how far it is from home. Stars are the scouts' opinion, so some three-stars turn out better than five-stars. Potential is about where he should be as a senior.</p>
      ${filterBar(`<label class="check" style="align-self:flex-end"><input type="checkbox" id="ot-world" ${offUi.world ? 'checked' : ''}> International players only</label>` + (Object.keys(d.calls.sign).length ? '<button class="btn ghost" id="ot-undosign" style="align-self:flex-end">Undo your calls</button>' : ''))}
      <div class="table-wrap"><table class="rec-table"><thead><tr><th class="num">#</th><th>Stars</th><th>Recruit</th><th class="num">OVR</th><th class="num">Potential</th><th>Signed with</th><th>Override</th></tr></thead><tbody>${list.slice(0, offUi.recruits).map(row).join('')}</tbody></table></div>
      ${f && (plan.signees[f] || []).some(x => x.p.stars === 1) ? `<p class="small muted">Walk-ons: ${plan.signees[f].filter(x => x.p.stars === 1).map(x => `${esc(x.p.name)} (${x.p.pos})`).join(', ')}</p>` : ''}
      ${list.length > offUi.recruits ? `<button class="btn" id="ot-more" style="margin-top:10px">Show more (${list.length - offUi.recruits} left)</button>` : ''}</div>
    <div class="card recruit"><h2>Class rankings</h2><div class="table-wrap"><table class="rec-table"><thead><tr><th class="num">#</th><th>School</th><th>Class</th><th class="num">Size</th></tr></thead><tbody>${cls.map(clsRow).join('')}</tbody></table></div></div></div>`;
}

export function developTab(plan) {
  const f = offUi.team, all = [];
  for (const [s, ros] of Object.entries(plan.rosters)) for (const p of ros.players) { const c = plan.changes[p.id]; if (c) all.push({ p, s, ...c, d: c.to - c.from }); }
  const list = all.filter(x => !f || x.s === f), n = f ? 40 : 25;
  const up = [...list].sort((a, b) => b.d - a.d || b.to - a.to).filter(x => x.d > 0).slice(0, n), down = [...list].sort((a, b) => a.d - b.d || b.from - a.from).filter(x => x.d < 0).slice(0, n);
  const row = x => `<tr><td><button class="linkish" ${pbtn(x.p.id)}>${esc(x.p.name)}</button> <span class="muted small">${CLASS[x.p.cls]} · ${posOf(x.p)}</span></td><td>${teamTag(x.s)}</td><td class="num muted">${x.from}</td><td class="num"><b>${x.to}</b></td><td class="num">${plus(x.d).replace('.0<', '<')}</td></tr>`;
  const tbl = (title, l) => `<section><h3>${title}</h3>${l.length ? `<div class="table-wrap"><table class="rec-table"><thead><tr><th>Player</th><th>Team</th><th class="num">Was</th><th class="num">Now</th><th class="num"></th></tr></thead><tbody>${l.map(row).join('')}</tbody></table></div>` : '<p class="muted small">Nobody.</p>'}</section>`;
  const avg = list.length ? list.reduce((a, x) => a + x.d, 0) / list.length : 0;
  return `<div class="card recruit"><div class="row" style="margin-bottom:6px"><h2 style="margin:0">Player development</h2><span class="muted small">${list.length} returning players · average ${plus(avg)}</span></div>
    <p class="small muted" style="margin:0 0 12px">Everyone who comes back changes a little. Most head toward their potential, freshmen fastest. How the team did, how he played for his rating, the coach and some luck push him past it or short of it. Now and then a player breaks out or slips.</p>
    ${filterBar('')}<div class="recruit-grid">${tbl('Most improved', up)}${tbl('Took a step back', down)}</div></div>`;
}

// Where a team's change came from, for the Teams table.
export function changeCell(t, plan) {
  const n = plan.note[t.school];
  if (!n || n.isNew) return '<span class="muted small">New to the dynasty</span>';
  const p = n.parts;
  return `<div class="chg" title="How much each part moved the team's overall rating">${[['Seniors gone', p.seniors], ['Development', p.development], ['Portal', p.portal], ['Freshmen', p.freshmen]].map(([l, v]) => `<span>${l} ${plus(v)}</span>`).join('')}</div>`;
}

export function rosterModal(plan, school) {
  const n = plan.note[school], L = ctx.league, last = L.seasons[L.currentYear], ros = plan.rosters[school].players;
  const signed = new Set((plan.signees[school] || []).map(x => x.id));
  const row = p => { const c = plan.changes[p.id], d = c ? c.to - c.from : null;
    return `<tr><td>${esc(p.name)}</td><td>${CLASS[p.cls]}</td><td>${posOf(p)}</td><td class="num"><b>${overall(p)}</b></td><td class="num">${d ? plus(d).replace('.0<', '<') : ''}</td><td class="small">${p.from ? `Transfer from ${esc(p.from)}` : signed.has(p.id) ? (p.stars > 1 ? `<span class="stars">${starsLabel(p.stars)}</span> recruit` : 'Walk-on') : ''}</td></tr>`; };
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

export function bindOffTabs(plan, redraw) {
  const d = ctx.league.draft;
  if ($('#ot-team')) $('#ot-team').onchange = e => { offUi.team = e.target.value; redraw(); };
  $$('[data-pcard]').forEach(b => (b.onclick = () => playerCard(plan, b.dataset.pcard)));
  $$('[data-cls]').forEach(b => (b.onclick = () => { offUi.team = b.dataset.cls; redraw(); window.scrollTo(0, 0); }));
  if ($('#ot-world')) $('#ot-world').onchange = e => { offUi.world = e.target.checked; redraw(); };
  if ($('#ot-more')) $('#ot-more').onclick = () => { offUi.recruits += 60; redraw(); };
  if ($('#ot-moreportal')) $('#ot-moreportal').onclick = () => { offUi.portal = 9999; redraw(); };
  if ($('#ot-undosign')) $('#ot-undosign').onclick = () => { d.calls.sign = {}; changed({ progress: false }); };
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
  const real = (r?.portal || []).filter(e => ix.has(e.id)), inn = real.filter(e => e.to === name), out = real.filter(e => e.from === name);
  if (!signed.length && !inn.length && !out.length) return '';
  const nm = id => { const p = ix.get(id).p; return `<a class="pl-link" href="${playerHref(id)}">${esc(p.name)}</a> <span class="muted small">${posOf(p)}</span>`; };
  const c = r.classes?.[name];
  return `<div class="card team-pipeline" style="margin-top:16px"><h2>Offseason moves</h2>
    ${signed.length ? `<h3>Signing class ${c ? `<span class="stars">${starsLabel(c.stars)}</span> <span class="muted small">No. ${c.rank}</span>` : ''}</h3><ul class="plain-list">${signed.map(p => `<li><span class="stars">${p.stars > 1 ? starsLabel(p.stars) : ''}</span> ${nm(p.id)} <span class="muted small">${esc(p.home || '')}${p.stars === 1 ? ' · walk-on' : ''}</span></li>`).join('')}</ul>` : ''}
    ${inn.length ? `<h3>Transfers in</h3><ul class="plain-list">${inn.map(e => `<li>${nm(e.id)} <span class="muted small">from ${esc(e.from)}</span></li>`).join('')}</ul>` : ''}
    ${out.length ? `<h3>Transfers out</h3><ul class="plain-list">${out.map(e => `<li>${nm(e.id)} <span class="muted small">to ${esc(e.to)}</span></li>`).join('')}</ul>` : ''}</div>`;
}
