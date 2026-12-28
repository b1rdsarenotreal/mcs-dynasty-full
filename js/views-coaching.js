// Coaching pages' shared pieces: a coach's three ratings, a team's staff, and
// the box where assistants are named and replaced.

import { ctx, S, modal, $, $$, esc, toast, changed, teamHref, contrast, readableOn } from './ui.js?v=20261228082530';
import { coachName, coachResumes, prestigeOf } from './league.js?v=20261228082530';
import { SKILLS, SKILL_KEYS, AIDES, skillNote, skillLabel, shownSkills, skillMove, aidePool } from './coaching.js?v=20261228082530';
import { playerHref } from './boxscore.js?v=20261228082530';

const coachHref = id => `#/coach/${encodeURIComponent(id)}`;
const PAPER = '#f3f8f3';
// One rating as a trip around the bases: 50, an average coach, is standing on second.
function square(label, v, t, title, move) {
  const c = t?.color || '#0067a6', a = t?.altColor || '#ffffff', ink = [c, a].find(x => contrast(x, PAPER) >= 3) || '#1f2a44', full = v >= 90;
  const at = [[60, 104], [108, 56], [60, 8], [12, 56], [60, 104]], legs = v / 25, n = Math.floor(legs), f = legs - n;
  const pts = at.slice(0, n + 1); if (f > 0.02 && n < 4) pts.push([at[n][0] + (at[n + 1][0] - at[n][0]) * f, at[n][1] + (at[n + 1][1] - at[n][1]) * f]);
  return `<div class="sc-rate" title="${esc(title)}"><span class="l">${label}</span><svg viewBox="0 0 120 112" role="img" aria-label="${esc(label)} ${v}, ${skillLabel(v).toLowerCase()}"><path d="M60 8 108 56 60 104 12 56Z" fill="${full ? esc(c) : '#fff'}" stroke="#8fb59b" stroke-width="2.5"/>${pts.length > 1 ? `<path d="M${pts.map(p => p.map(x => x.toFixed(1)).join(' ')).join('L')}" fill="none" stroke="${esc(ink)}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>` : ''}<text x="60" y="70" text-anchor="middle" fill="${full ? readableOn(c, null) : '#1f2a44'}">${v}</text></svg><span class="sk-word">${skillLabel(v)}${move ? ` <b class="${move > 0 ? 'good' : 'bad'}">${move > 0 ? '▲' : '▼'}${Math.abs(move)}</b>` : ''}</span></div>`;
}
// A coach's three ratings on paper. `year`: show how each moved going into it.
export function skillSquares(id, t = null, year = null) {
  const s = shownSkills(ctx.league, id);
  return s ? `<div class="scorecard sc-plain sk-card"><div class="sc-rates">${SKILL_KEYS.map(k => square(SKILLS[k], s[k], t, skillNote[k], year ? skillMove(ctx.league, id, k, year) : 0)).join('')}</div></div>` : '';
}
const SHORT = { dev: 'DEV', rec: 'REC', mgr: 'MGR' };
// The same three in a line, for tables.
export function skillLine(id) {
  const s = shownSkills(ctx.league, id);
  return s ? `<span class="sk-line">${SKILL_KEYS.map(k => `<span title="${SKILLS[k]} ${s[k]}: ${skillNote[k].toLowerCase()}. 50 is average.">${SHORT[k]} <b class="${s[k] >= 65 ? 'good' : s[k] < 35 ? 'bad' : ''}">${s[k]}</b></span>`).join('')}</span>` : '';
}
export const skillStats = id => { const s = shownSkills(ctx.league, id); return s ? SKILL_KEYS.map(k => `<span title="${SKILLS[k]}: ${skillNote[k].toLowerCase()}. 50 is average."><b class="${s[k] >= 65 ? 'good' : s[k] < 35 ? 'bad' : ''}">${s[k]}</b><span class="muted small">${SHORT[k]}</span></span>`).join('') : ''; };
export const skillWords = id => { const s = shownSkills(ctx.league, id); return s ? SKILL_KEYS.map(k => `${SKILLS[k]} ${s[k]}`).join(', ') : ''; };

const played = a => (a.pid ? `<a href="${playerHref(a.pid)}">Played at ${esc(a.alma)}</a>, class of ${a.grad}` : '');
export const aidesLine = t => (t.aides ? Object.keys(AIDES).filter(k => t.aides[k]).map(k => `${AIDES[k]} ${esc(t.aides[k].name)}`).join(' · ') : '');

// The Coaching staff card on a team's page.
export function staffCard(t, year, edit) {
  if (!t.aides && !t.coachId) return '';
  const row = k => { const a = t.aides?.[k]; return a ? `<div class="aide"><span class="small muted">${AIDES[k]}</span><b>${esc(a.name)}</b><span class="small muted">${[a.since < year ? `Since ${a.since}` : `New in ${a.since}`, played(a)].filter(Boolean).join(' · ')}</span></div>` : ''; };
  return `<div class="card staff-card" style="margin-top:16px"><div class="row" style="margin-bottom:10px"><h2 style="margin:0">Coaching staff</h2><span class="spacer"></span>${edit ? '<button class="btn sm" id="st-edit">Change assistants</button>' : ''}</div>
    <div class="staff-grid"><div>${t.coachId ? `<div class="aide"><span class="small muted">Head coach</span><b><a class="team-link" href="${coachHref(t.coachId)}">${esc(coachName(ctx.league, t.coachId))}</a></b></div>${skillSquares(t.coachId, t)}` : '<p class="muted">No head coach.</p>'}</div>
      <div>${Object.keys(AIDES).map(row).join('')}<p class="small muted" style="margin:10px 0 0">Assistants don't have ratings. If one gets a head coaching job, how his team did while he was there and the coach he worked for shape the ratings he starts with.</p></div></div></div>`;
}

// Name or replace a team's assistants. `teams` is the season's or the offseason's.
export function staffModal(teams, school, year) {
  const L = ctx.league, t = teams[school], done = msg => { changed({ progress: false }); toast(msg); };
  const pools = Object.fromEntries(Object.keys(AIDES).map(k => [k, aidePool(L, school, k, year)]));
  const part = k => { const a = t.aides[k];
    return `<section class="aide-edit"><h3>${AIDES[k]}</h3><div class="row"><label class="field" style="flex:1;min-width:180px">Name <input type="text" data-an="${k}" value="${esc(a.name)}" autocomplete="off"></label><button class="btn" data-as="${k}" style="align-self:flex-end">Save name</button></div>
      <p class="small muted" style="margin:6px 0 8px">${a.since < year ? `Here since ${a.since}` : 'New this year'}${a.pid ? ` · played at ${esc(a.alma)}` : ''}</p>
      <details><summary class="small">Hire someone else</summary><div class="cand-list" style="margin-top:8px">${pools[k].map((x, i) => `<div class="cand"><div class="cand-main"><b>${esc(x.name)}</b><div class="small muted">${x.pid ? `Former player, ${esc(x.alma)} ${x.grad}${x.alma === school ? ' · alumnus' : ''}` : 'From outside the dynasty'}</div></div><button class="btn sm" data-ah="${k}|${i}">Hire</button></div>`).join('')}</div></details></section>`; };
  modal.innerHTML = `<div class="modal-head"><h2>${esc(school)} assistants</h2><button class="btn ghost" data-x aria-label="Close">✕</button></div><div class="modal-body">${Object.keys(AIDES).map(part).join('')}</div>
    <div class="modal-foot"><span class="spacer"></span><button class="btn" data-x>Done</button></div>`;
  $$('[data-x]', modal).forEach(b => (b.onclick = () => modal.close()));
  modal.onclose = () => ctx.render();
  // A typed name is a new person as far as his playing days go.
  const save = k => { const v = $(`[data-an="${k}"]`, modal).value.trim(), a = t.aides[k]; if (!v) return toast('Type a name.', true); if (v === a.name) return; t.aides[k] = { name: v, since: a.since }; done(`${v} is ${school}'s ${AIDES[k].toLowerCase()}.`); staffModal(teams, school, year); };
  $$('[data-as]', modal).forEach(b => (b.onclick = () => save(b.dataset.as)));
  $$('[data-an]', modal).forEach(i => (i.onkeydown = e => { if (e.key === 'Enter') save(i.dataset.an); }));
  $$('[data-ah]', modal).forEach(b => (b.onclick = () => { const [k, i] = b.dataset.ah.split('|'), x = pools[k][i]; t.aides[k] = { ...x }; done(`${x.name} is ${school}'s new ${AIDES[k].toLowerCase()}.`); staffModal(teams, school, year); }));
  if (!modal.open) modal.showModal();
}

// Where a former player coaches now: '' or a line for his page.
export function coachingNow(pid) {
  const L = ctx.league, T = L.draft?.teams || L.seasons[L.currentYear].teams, c = Object.values(L.coaches || {}).find(x => x.pid === pid);
  if (c) { const t = Object.values(T).find(x => x.coachId === c.id); return `<a href="${coachHref(c.id)}" style="color:inherit">${t ? `Now ${esc(t.school)}'s head coach` : 'Now a coach'}</a>`; }
  for (const t of Object.values(T)) for (const k of Object.keys(AIDES)) if (t.aides?.[k]?.pid === pid) return `Now ${esc(t.school)}'s <a href="${teamHref(t.school)}" style="color:inherit">${AIDES[k].toLowerCase()}</a>`;
  return '';
}
// Who he worked for, where he played, and the assistants of his who became head coaches.
export function coachTree(id) {
  const L = ctx.league, c = L.coaches[id], link = x => `<a class="team-link" href="${coachHref(x)}">${esc(coachName(L, x))}</a>`, res = coachResumes(L);
  const kids = Object.values(L.coaches).filter(x => x.under === id);
  const lines = [c.pid && `<p>Played at <a href="${playerHref(c.pid)}">${esc(c.alma)}</a>, class of ${c.grad}.</p>`, c.from && `<p>Hired from: ${esc(c.from)}${c.under && L.coaches[c.under] ? `, under ${link(c.under)}` : ''}.</p>`,
    kids.length && `<p>Assistants of his who became head coaches: ${kids.map(k => `${link(k.id)}${res[k.id] ? ` (${res[k.id].w}-${res[k.id].l})` : ''}`).join(', ')}.</p>`].filter(Boolean);
  return lines.length ? `<div class="card" style="margin-bottom:16px"><h2>Coaching tree</h2>${lines.join('')}</div>` : '';
}
