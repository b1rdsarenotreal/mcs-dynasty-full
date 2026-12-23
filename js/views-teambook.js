// The Record book tab on team pages: award winners, then the top five seasons
// and careers in every category.

import { ctx, $$, esc } from './ui.js?v=20261222215719';
import { teamBook, SEASON_MIN, CAREER_MIN } from './teambook.js?v=20261222215719';
import { teamAwardsCard } from './views-awards.js?v=20261222215719';
import { playerHref } from './boxscore.js?v=20261222215719';
import { ipText } from './stats.js?v=20261222215719';
import { fmtPct } from './util.js?v=20261222215719';

const ui = { span: 'season' };
export const show = (v, f) => (f === 'avg' ? fmtPct(v) : f === 'two' ? v.toFixed(2) : f === 'one' ? v.toFixed(1) : f === 'ip' ? ipText(v) : v);

export function teamBookTab(name) {
  const b = teamBook(ctx.league, name), S = b[ui.span], career = ui.span === 'career', min = career ? CAREER_MIN : SEASON_MIN;
  const when = x => (x.from === x.to ? x.from : `${x.from}–${x.to}`);
  const card = ([[k, title, f], rows]) => `<div class="card rec-card"><h3>${title}</h3>${rows.length ? `<ol class="rec-list">${rows.map(x => `<li><span class="rec-who"><a class="pl-link" href="${playerHref(x.id)}">${esc(x.name)}</a><span class="small muted">${when(x)}${x.active ? (career ? ' · still playing' : ' · in progress') : ''}</span></span><span class="rec-num">${show(x.line[k], f)}</span></li>`).join('')}</ol>` : '<p class="small muted" style="margin:0">None yet.</p>'}</div>`;
  return `${teamAwardsCard(name)}
    <div class="book-bar"><h2>Top five</h2><div class="steps">${[['season', 'Single season'], ['career', 'Career']].map(([k, l]) => `<a href="#" data-span="${k}" class="${ui.span === k ? 'active' : ''}">${l}</a>`).join('')}</div><span class="muted small">${b.seasons} season${b.seasons === 1 ? '' : 's'} of stats</span></div>
    ${b.seasons ? `<h3>Batting</h3><div class="rec-grid">${S.bat.map(card).join('')}</div><h3 style="margin-top:22px">Pitching</h3><div class="rec-grid">${S.pit.map(card).join('')}</div>
    <p class="small muted">Averages need at least ${min.pa} plate appearances, and ERA and other pitching rates at least ${ipText(min.outs).replace('.0', '')} innings, in a ${career ? 'career' : 'season'}.${career ? ' Careers count only what a player did here, so a transfer\'s numbers at other schools are left out.' : ''}</p>` : '<div class="empty">The record book fills in once games are played.</div>'}`;
}
export function bindTeamBook(redraw) { $$('[data-span]').forEach(a => (a.onclick = e => { e.preventDefault(); ui.span = a.dataset.span; const y = window.scrollY; redraw(); window.scrollTo(0, y); })); }
