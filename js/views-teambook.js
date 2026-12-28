// The Record book tab on team pages (award winners, then the top five seasons
// and careers in every category) and the Records tab on conference pages.

import { ctx, $$, esc, team, teamInfo, teamHref, logoImg } from './ui.js?v=20261228101246';
import { teamBook, SEASON_MIN, CAREER_MIN } from './teambook.js?v=20261228101246';
import { teamAwardsCard, confHonors } from './views-awards.js?v=20261228101246';
import { playerHref } from './boxscore.js?v=20261228101246';
import { ipText } from './stats.js?v=20261228101246';
import { fmtPct } from './util.js?v=20261228101246';

const ui = { span: 'season' };
export const show = (v, f) => (f === 'avg' ? fmtPct(v) : f === 'two' ? v.toFixed(2) : f === 'one' ? v.toFixed(1) : f === 'ip' ? ipText(v) : v);

export const teamBookTab = name => teamAwardsCard(name) + bookOf(name, name);

// A conference: who won its awards, its best teams, and its player records.
// `hist` and `members` come from the conference page.
export function confBookTab(c, hist, members) {
  const seasons = members.flatMap(m => m.list || []), pct = (w, l) => (w + l ? w / (w + l) : 0);
  const board = (title, rows) => `<div class="card rec-card"><h3>${title}</h3>${rows.length ? `<ol class="rec-list">${rows.join('')}</ol>` : '<p class="small muted" style="margin:0">None yet.</p>'}</div>`;
  const li = (t, sub, v) => `<li><span class="rec-who">${team(t, { rank: false, size: 20 })}<span class="small muted">${sub}</span></span><span class="rec-num">${v}</span></li>`;
  const best = (ok, w, l) => seasons.filter(x => ok(x) && x[w] + x[l]).sort((a, b) => pct(b[w], b[l]) - pct(a[w], a[l]) || b[w] - a[w] || a.y - b.y).slice(0, 5).map(x => li(x.team, x.y, `${x[w]}-${x[l]}`));
  const most = (k, what) => members.filter(m => m[k]).sort((a, b) => b[k] - a[k] || a.first - b.first || a.team.localeCompare(b.team)).slice(0, 5).map(m => li(m.team, `${m.seasons} season${m.seasons === 1 ? '' : 's'} here`, m[k]));
  return `${confHonors(c, hist.map(h => h.y))}
    <h2 style="margin:22px 0 12px">Team records</h2><div class="rec-grid">${board('Best season', best(x => x.done, 'w', 'l'))}${board('Best conference record', best(x => x.reg, 'cw', 'cl'))}${board('Regular-season titles', most('reg'))}${board('Tournament titles', most('tour'))}${board('NCAA bids', most('ncaa'))}${board('MCSWS trips', most('mcws'))}</div>
    ${bookOf((se, t) => se.teams[t]?.conference === c, c, true)}`;
}

function bookOf(who, name, group = false) {
  const b = teamBook(ctx.league, who), S = b[ui.span], career = ui.span === 'career', min = career ? CAREER_MIN : SEASON_MIN;
  const when = x => (x.from === x.to ? x.from : `${x.from}–${x.to}`);
  const card = ([[k, title, f], rows]) => `<div class="card rec-card"><h3>${title}</h3>${rows.length ? `<ol class="rec-list">${rows.map(x => `<li${group ? ' class="has-logo"' : ''}>${group ? `<span class="rec-logos">${x.teams.map(t => `<a href="${teamHref(t)}" title="${esc(t)}">${logoImg(teamInfo(t) || { school: t }, 22)}</a>`).join('')}</span>` : ''}<span class="rec-who"><a class="pl-link" href="${playerHref(x.id)}">${esc(x.name)}</a><span class="small muted">${when(x)}${x.active ? (career ? ' · still playing' : ' · in progress') : ''}</span></span><span class="rec-num">${show(x.line[k], f)}</span></li>`).join('')}</ol>` : '<p class="small muted" style="margin:0">None yet.</p>'}</div>`;
  return `<div class="book-bar"><h2>${group ? 'Player records' : 'Top five'}</h2><div class="steps">${[['season', 'Single season'], ['career', 'Career']].map(([k, l]) => `<a href="#" data-span="${k}" class="${ui.span === k ? 'active' : ''}">${l}</a>`).join('')}</div><span class="muted small">${b.seasons} season${b.seasons === 1 ? '' : 's'} of stats</span></div>
    ${b.seasons ? `<h3>Batting</h3><div class="rec-grid">${S.bat.map(card).join('')}</div><h3 style="margin-top:22px">Pitching</h3><div class="rec-grid">${S.pit.map(card).join('')}</div>
    <p class="small muted">Averages need at least ${min.pa} plate appearances, and ERA and other pitching rates at least ${ipText(min.outs).replace('.0', '')} innings, in a ${career ? 'career' : 'season'}.${career ? (group ? ` Careers count only a player's seasons in the ${esc(name)}.` : ' Careers count only what a player did here, so a transfer\'s numbers at other schools are left out.') : ''}</p>` : '<div class="empty">The record book fills in once games are played.</div>'}`;
}
export function bindTeamBook(redraw) { $$('[data-span]').forEach(a => (a.onclick = e => { e.preventDefault(); ui.span = a.dataset.span; const y = window.scrollY; redraw(); window.scrollTo(0, y); })); }
