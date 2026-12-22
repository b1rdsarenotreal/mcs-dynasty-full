// The Awards page, and the award lists on player, team and conference pages.

import { ctx, S, app, $, esc, teamInfo, logoImg } from './ui.js?v=20261222152919';
import { awardsOf, playerAwards, schoolAwards, confFinal, natFinal, confGames } from './awards.js?v=20261222152919';
import { seasonStats, ipText } from './stats.js?v=20261222152919';
import { playerIndex, CLASS } from './roster.js?v=20261222152919';
import { playerHref } from './boxscore.js?v=20261222152919';
import { fmtPct } from './util.js?v=20261222152919';

export const awardsHref = (c = '') => `#/awards${c ? `/${encodeURIComponent(c)}` : ''}`;
const batLine = b => `${fmtPct(b.avg)}, ${b.hr} HR, ${b.rbi} RBI, ${fmtPct(b.ops)} OPS`;
const pitLine = p => `${p.w}-${p.l}, ${p.era.toFixed(2)} ERA, ${p.k} K, ${ipText(p.outs)} IP`;
// Show him by what he was picked for: pitchers' slots by pitching, everyone
// else by hitting, and a freshman by whichever he did more of.
const lineOf = (st, id, kind) => { const b = st.bat[id], p = st.pit[id], arm = kind === 'P' || (kind === 'any' && p && (!b || p.bf > b.pa)); return arm && p ? pitLine(p) : b ? batLine(b) + (kind !== 'any' && p && p.outs > 60 ? `; ${pitLine(p)}` : '') : ''; };

function winnerCard(s, st, w, title, kind) {
  const e = w && playerIndex(s).get(w.id);
  if (!e) return `<div class="aw-card empty-card"><div class="aw-title">${esc(title)}</div><p class="muted">Nobody has played enough yet.</p></div>`;
  const t = s.teams[e.school] || teamInfo(e.school);
  return `<a class="aw-card" href="${playerHref(w.id)}" style="--tc:${esc(t.color)};--ta:${esc(t.altColor || t.color)}"><div class="aw-title">${esc(title)}</div><div class="aw-row"><span class="aw-logo">${logoImg(t, 48)}</span><div><div class="aw-name">${esc(e.p.name)}</div><div class="aw-sub">${esc(e.school)} · ${CLASS[e.p.cls]} ${e.p.pos}</div></div></div><div class="aw-line">${lineOf(st, w.id, kind)}</div></a>`;
}
function teamList(s, st, title, list) {
  const ix = playerIndex(s);
  return `<div class="card aw-team"><h3>${title}</h3>${list.length ? `<ul class="plain-list">${list.map(x => { const e = ix.get(x.id); if (!e) return ''; const t = s.teams[e.school] || teamInfo(e.school); return `<li><span class="aw-pos">${esc(x.pos)}</span>${logoImg(t, 20)}<span class="aw-who"><a class="pl-link" href="${playerHref(x.id)}">${esc(e.p.name)}</a> <span class="small muted">${esc(t.abbr || e.school)} · ${CLASS[e.p.cls]}</span><span class="small muted aw-stat">${lineOf(st, x.id, x.pos)}</span></span></li>`; }).join('')}</ul>` : '<p class="muted small">Nobody has played enough yet.</p>'}</div>`;
}

export function renderAwards(arg = '', tabs = '') {
  const L = ctx.league, s = S(), a = awardsOf(s), names = [...new Set(Object.values(L.seasons).flatMap(se => Object.keys(awardsOf(se)?.conf || {})))].sort(), conf = names.includes(arg) ? arg : '', g = a && (conf ? a.conf[conf] : a.nat), done = conf ? confFinal(s) : natFinal(s);
  const st = conf ? seasonStats(s, confGames) : seasonStats(s);
  const who = conf || 'National', lead = done ? '' : ' frontrunner';
  // Everyone who has won, newest first.
  const past = Object.keys(L.seasons).map(Number).sort((x, y) => y - x).map(y => {
    const se = L.seasons[y]; if (!(conf ? confFinal(se) : natFinal(se))) return '';
    const r = awardsOf(se), h = r && (conf ? r.conf[conf] : r.nat); if (!h) return '';
    const ix = playerIndex(se), c = w => { const e = w && ix.get(w.id); return `<td>${e ? `<a class="pl-link" href="${playerHref(w.id)}">${esc(e.p.name)}</a> <span class="small muted">${esc(e.school)}</span>` : '<span class="muted">—</span>'}</td>`; };
    return `<tr><td><b>${y}</b></td>${c(h.player)}${c(h.pitcher)}${c(h.freshman)}</tr>`;
  }).join('');
  app.innerHTML = `<div class="section-head"><h1>${s.year} Awards</h1>${g ? `<span class="badge ${done ? 'gold' : 'manual'}">${done ? 'Final' : 'Not final'}</span>` : ''}</div>${tabs}
    <div class="row" style="margin-bottom:14px"><label class="field">Awards for <select id="aw-scope"><option value="">The whole country</option>${names.map(c => `<option ${c === conf ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
    ${!g ? '<div class="empty">${conf && a ? `The ${esc(conf)} has no awards in ${s.year}.` : `The ${s.year} awards fill in once games are played.`}</div>' : `
    ${done ? '' : `<div class="hint" style="margin-bottom:14px"><b>No awards have been given yet.</b> These are the frontrunners so far. ${conf ? 'Conference awards are decided when the conference tournaments end.' : 'National awards are decided at the end of the season, when a champion is crowned.'}</div>`}
    <div class="aw-grid">${winnerCard(s, st, g.player, `${who} Player of the Year${lead}`, 'bat')}${winnerCard(s, st, g.pitcher, `${who} Pitcher of the Year${lead}`, 'P')}${winnerCard(s, st, g.freshman, `${who} Freshman of the Year${lead}`, 'any')}</div>
    <h2 style="margin:22px 0 10px">${conf ? `All-${esc(conf)}` : 'All-Americans'}${done ? '' : ', as of now'}</h2>
    <div class="aw-teams">${g.teams.map((t, i) => teamList(s, st, `${['First', 'Second', 'Third'][i]} team`, t)).join('')}${g.freshmen ? teamList(s, st, 'Freshman All-Americans', g.freshmen) : ''}</div>
    <p class="small muted">Picked from the numbers: how much a player hit or pitched above average, adjusted for the pitchers or hitters he faced, with a little credit for playing time and for winning. ${conf ? 'Conference awards count the regular season and conference tournament.' : 'National awards count every game, the postseason included.'}</p>`}
    ${past ? `<div class="card" style="margin-top:16px"><h2>${esc(who)} winners</h2><div class="table-wrap"><table class="stat-table"><thead><tr><th>Season</th><th>Player of the Year</th><th>Pitcher of the Year</th><th>Freshman of the Year</th></tr></thead><tbody>${past}</tbody></table></div></div>` : ''}`;
  $('#aw-scope').onchange = e => { location.hash = awardsHref(e.target.value); };
}

// ---------- on other pages ----------

export function playerAwardsCard(id, years) {
  const L = ctx.league, rows = [...years].reverse().map(y => [y, playerAwards(L.seasons[y], id)]).filter(([, l]) => l.length);
  return rows.length ? `<div class="card" style="margin-top:16px"><h2>Awards</h2>${rows.map(([y, l]) => `<div class="aw-year"><b>${y}</b><div class="row" style="gap:6px">${l.map(x => `<span class="badge ${x.big ? 'gold' : ''}">${esc(x.text)}</span>`).join('')}</div></div>`).join('')}</div>` : '';
}
export function teamAwardsCard(name) {
  const L = ctx.league, rows = Object.keys(L.seasons).map(Number).sort((a, b) => b - a).map(y => [y, L.seasons[y].teams[name] ? schoolAwards(L.seasons[y], name) : []]).filter(([, l]) => l.length);
  return `<div class="card"><h2>Award winners</h2>${rows.length ? rows.map(([y, l]) => `<div class="aw-year"><b>${y}</b><ul class="plain-list">${l.map(({ p, list }) => `<li><a class="pl-link" href="${playerHref(p.id)}">${esc(p.name)}</a> <span class="small muted">${CLASS[p.cls]} ${p.pos}</span> ${list.map(x => `<span class="badge ${x.big ? 'gold' : ''}">${esc(x.text)}</span>`).join(' ')}</li>`).join('')}</ul></div>`).join('') : '<p class="muted">No award winners yet. Awards are given at the end of the conference tournaments and at the end of the season.</p>'}</div>`;
}
export function confAwardsCard(c) {
  const s = S(), g = awardsOf(s)?.conf[c]; if (!g) return '';
  const ix = playerIndex(s), cell = (l, w) => { const e = w && ix.get(w.id); return `<div><span class="bx-lbl muted">${l}</span><div>${e ? `<a class="pl-link" href="${playerHref(w.id)}">${esc(e.p.name)}</a> <span class="small muted">${esc(e.school)}</span>` : '<span class="muted">—</span>'}</div></div>`; };
  return `<div class="card" style="margin-top:16px"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">${s.year} awards</h2>${confFinal(s) ? '' : '<span class="muted small">Frontrunners, not final</span>'}<span class="spacer"></span><a class="btn sm" href="${awardsHref(c)}">All-${esc(c)} teams and past winners</a></div><div class="aw-mini">${cell('Player of the Year', g.player)}${cell('Pitcher of the Year', g.pitcher)}${cell('Freshman of the Year', g.freshman)}</div></div>`;
}
