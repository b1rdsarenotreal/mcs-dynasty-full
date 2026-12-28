// The Awards page, and the award lists on player, team and conference pages.

import { ctx, S, app, modal, $, $$, esc, toast, changed, teamInfo, logoImg, plateBadge, confInfo, wsShort } from './ui.js?v=20261228130305';
import { awardsOf, playerAwards, schoolAwards, confFinal, natFinal, confGames, ncaaGames, awardChoices, numbersPick, setAwardCall, coachWon } from './awards.js?v=20261228130305';
import { seasonStats, ipText } from './stats.js?v=20261228130305';
import { playerIndex, classOf } from './roster.js?v=20261228130305';
import { coachName } from './league.js?v=20261228130305';
import { records } from './standings.js?v=20261228130305';
import { playerHref } from './boxscore.js?v=20261228130305';
import { fmtPct } from './util.js?v=20261228130305';

export const awardsHref = (c = '') => `#/awards${c ? `/${encodeURIComponent(c)}` : ''}`;

// ---------- award badges ----------
// The same home plate as the title badges. The band is gold for national
// awards of the year, navy for All-Americans and the conference's color for
// conference awards. The symbol in the point says what kind it is: crossed bats
// for a player, a softball for a pitcher, stripes for a freshman and a star
// (gold, silver, bronze) for a first, second or third team.
const GOLD = '#e0a526', NAVY = '#14315f';
const bat = a => `<path transform="rotate(${a})" d="M-1.3 13h2.6v-2.4H1L2.6-6.500C3.200-13-3.200-13-2.600-6.500L-1 10.600h-.3Z" fill="#8a5a2b" stroke="#0b0d10" stroke-width=".8" stroke-linejoin="round"/>`;
const star = c => `<path d="M0-12 3.500-4.200 12-3.300 5.700 2.300 7.400 10.500 0 6.300-7.400 10.500-5.700 2.300-12-3.300-3.500-4.200Z" fill="${c}" stroke="#0b0d10" stroke-width="1.200" stroke-linejoin="round"/>`;
const stripe = y => `<path d="M-10 ${y} 0 ${y - 7} 10 ${y}" fill="none" stroke="#0b0d10" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
const MARK = {
  player: bat(38) + bat(-38),
  pitcher: '<circle r="11" fill="#d9ef3f" stroke="#0b0d10" stroke-width="1.500"/><path d="M-6-8.500C-1.800-4-1.800 4-6 8.500M6-8.500C1.800-4 1.800 4 6 8.500" fill="none" stroke="#c8102e" stroke-width="1.600" stroke-linecap="round"/>',
  freshman: stripe(1) + stripe(9),
  // A lineup card on a clipboard.
  coach: '<rect x="-9.500" y="-10" width="19" height="23" rx="2.500" fill="#8a5a2b" stroke="#0b0d10" stroke-width="1.500"/><rect x="-7" y="-6.500" width="14" height="17" fill="#fff"/><rect x="-4.500" y="-12.500" width="9" height="5" rx="1.500" fill="#b9c0c9" stroke="#0b0d10" stroke-width="1.200"/><path d="M-4.500-2.500h9M-4.500 1.500h9M-4.500 5.500h6" stroke="#0b0d10" stroke-width="1.700" stroke-linecap="round"/>',
  // The infield: a diamond with its bases, home plate at the bottom.
  mop: '<path d="M0-13 13 0 0 13-13 0Z" fill="#f2b705" stroke="#0b0d10" stroke-width="1.800" stroke-linejoin="round"/><path d="M0-7 7 0 0 7-7 0Z" fill="#fff" stroke="#0b0d10" stroke-width="1.400" stroke-linejoin="round"/>',
};
const MEDAL = ['#f2b705', '#b9c0c9', '#c0793a'], NTH = ['1st', '2nd', '3rd'];
export function awardBadge(x, year, size = 84) {
  if (x.kind === 'mop' || x.kind === 'wsteam') { const top = x.kind === 'mop'; return plateBadge({ head: x.ws, mid: top ? 'MOP' : 'All', sub: top ? 'outstanding' : 'tournament', year, trim: top ? GOLD : '', mark: top ? MARK.mop : star(GOLD), size, title: `${year} ${x.text}` }); }
  const ci = x.conf && confInfo(x.conf), short = x.conf && (x.conf.length > 11 ? ci.abbr || x.conf : x.conf);
  const year1 = !['team', 'freshteam'].includes(x.kind), col = ci ? ci.color || '#555555' : year1 ? GOLD : NAVY;
  return plateBadge({
    head: year1 ? short || 'National' : `All-${short || 'American'}`, mid: x.kind === 'team' ? NTH[x.n] : x.kind === 'freshteam' ? 'Freshman' : x.kind, sub: year1 ? 'of the year' : 'team',
    year, headBg: col, chipBg: col, trim: !ci && year1 ? GOLD : '', mark: x.kind === 'team' ? star(MEDAL[x.n]) : x.kind === 'freshteam' ? MARK.freshman : MARK[x.kind], size, title: `${year} ${x.text}`,
  });
}
// Biggest first: national awards of the year, All-Americans, then conference.
const weight = x => (x.conf ? 10 : 0) + ({ player: 0, pitcher: 1, coach: 1.2, mop: 1.5, freshman: 2, team: 3 + x.n, wsteam: 5.5, freshteam: 6 })[x.kind];
const allAwards = (id, years) => years.flatMap(y => playerAwards(ctx.league.seasons[y], id).map(x => ({ ...x, y }))).sort((a, b) => weight(a) - weight(b) || b.y - a.y);
// A few small badges for the top of a player's page.
export const heroAwards = (id, years) => heroRow(allAwards(id, years));
function heroRow(l) {
  if (!l.length) return '';
  return `<div class="hero-trophies">${l.slice(0, 6).map(x => awardBadge(x, x.y, 40)).join('')}${l.length > 6 ? `<span class="ht-count">+${l.length - 6}</span>` : ''}</div>`;
}

const batLine = b => `${fmtPct(b.avg)}, ${b.hr} HR, ${b.rbi} RBI, ${fmtPct(b.ops)} OPS, ${b.war.toFixed(1)}\u00a0WAR`;
const pitLine = p => `${p.w}-${p.l}, ${p.era.toFixed(2)} ERA, ${p.k} K, ${ipText(p.outs)} IP, ${p.war.toFixed(1)}\u00a0WAR`;
// Show him by what he was picked for: pitchers' slots by pitching, everyone
// else by hitting, and a freshman by whichever he did more of.
// A tournament's stats (`st.short`) leave out WAR, and need less pitching to
// show both sides of a two-way player.
const lineOf = (st, id, kind) => {
  const b = st.bat[id], p = st.pit[id], arm = kind === 'P' || (kind === 'any' && p && (!b || p.bf > b.pa));
  const line = arm && p ? pitLine(p) : b ? batLine(b) + (kind !== 'any' && p && p.outs > (st.short ? 12 : 60) ? `; ${pitLine(p)}` : '') : '';
  return st.short ? line.replace(/, -?[\d.]+\u00a0WAR/g, '') : line;
};

// A coach's card: what he won, and what his roster was expected to do.
const coachHref = id => `#/coach/${encodeURIComponent(id)}`;
const coachLine = (s, w, conf) => { const r = records(s, conf ? confGames : undefined)[w.school]; return `${r ? `${r.w}-${r.l}, ${r.cw}-${r.cl} in the ${esc(s.teams[w.school].conference)}` : `${w.w}-${w.l}`}. This roster was expected to win about ${Math.round(w.exp * 100)}%; it won ${Math.round(w.w / (w.w + w.l) * 100)}%.`; };
function coachCard(s, w, title, conf, badge = '') {
  const t = w && s.teams[w.school];
  if (!t) return `<div class="aw-card empty-card"><div class="aw-title">${esc(title)}</div><p class="muted">Nobody has a winning record over enough games yet.</p></div>`;
  return `<a class="aw-card" href="${coachHref(w.id)}" style="--tc:${esc(t.color)};--ta:${esc(t.altColor || t.color)}"><div class="aw-title">${esc(title)}${w.call ? ' <span class="badge">Commissioner\'s pick</span>' : ''}</div><div class="aw-row"><span class="aw-logo">${logoImg(t, 48)}</span><div><div class="aw-name">${esc(coachName(ctx.league, w.id))}</div><div class="aw-sub">${esc(w.school)} · Head coach</div></div>${badge ? `<span class="aw-plate">${badge}</span>` : ''}</div><div class="aw-line">${coachLine(s, w, conf)}</div></a>`;
}
function winnerCard(s, st, w, title, kind, badge = '') {
  const e = w && playerIndex(s).get(w.id);
  if (!e) return `<div class="aw-card empty-card"><div class="aw-title">${esc(title)}</div><p class="muted">Nobody has played enough yet.</p></div>`;
  const t = s.teams[e.school] || teamInfo(e.school);
  return `<a class="aw-card" href="${playerHref(w.id)}" style="--tc:${esc(t.color)};--ta:${esc(t.altColor || t.color)}"><div class="aw-title">${esc(title)}${w.call ? ' <span class="badge">Commissioner\'s pick</span>' : ''}</div><div class="aw-row"><span class="aw-logo">${logoImg(t, 48)}</span><div><div class="aw-name">${esc(e.p.name)}</div><div class="aw-sub">${esc(e.school)} · ${classOf(e.p)} ${e.p.pos}</div></div>${badge ? `<span class="aw-plate">${badge}</span>` : ''}</div><div class="aw-line">${lineOf(st, w.id, kind)}</div></a>`;
}
const POS = ['P', 'C', '1B', '2B', '3B', 'SS', 'OF'], byPos = l => { const at = x => (POS.indexOf(x.pos) + 1 || 9); return [...l].sort((a, b) => at(a) - at(b)); };
function teamList(s, st, title, list) {
  const ix = playerIndex(s);
  return `<div class="card aw-team"><h3>${title}</h3>${list.length ? `<ul class="plain-list">${list.map(x => { const e = ix.get(x.id); if (!e) return ''; const t = s.teams[e.school] || teamInfo(e.school); return `<li><span class="aw-pos">${esc(x.pos)}</span>${logoImg(t, 20)}<span class="aw-who"><a class="pl-link" href="${playerHref(x.id)}">${esc(e.p.name)}</a> <span class="small muted">${esc(t.abbr || e.school)} · ${classOf(e.p)}</span><span class="small muted aw-stat">${lineOf(st, x.id, x.pos)}</span></span></li>`; }).join('')}</ul>` : '<p class="muted small">Nobody has played enough yet.</p>'}</div>`;
}

// The Most Outstanding Player and all-tournament team of the MCSWS, or '' before
// it starts. Stats are his NCAA tournament only.
function wsAwards(s, edit = false) {
  const a = awardsOf(s)?.ws; if (!a) return '';
  const st = { ...seasonStats(s, ncaaGames), short: true }, ws = wsShort(s.settings.mcwsName), done = natFinal(s);
  const mop = winnerCard(s, st, a.mop, `${esc(ws)} Most Outstanding Player${done ? '' : ' frontrunner'}`, a.mop.arm ? 'P' : 'bat', done ? awardBadge({ kind: 'mop', ws, text: `${ws} Most Outstanding Player` }, s.year, 80) : '');
  return `<div class="ws-aw">${edit && done ? changeable(mop, 'mop') : mop}${teamList(s, st, `${esc(ws)} All-Tournament team${done ? '' : ', as of now'}`, byPos(a.team))}</div>
    <p class="small muted">From the NCAA tournament only, for players on the teams that reached the ${esc(ws)}. Games at the ${esc(ws)} count twice. The stats shown are their tournament totals.</p>`;
}
// The same on the Postseason page, once there's a champion.
export const wsAwardsSection = s => { const h = natFinal(s) ? wsAwards(s) : ''; return h ? `<div class="ps-sec"><h2>${esc(wsShort(s.settings.mcwsName))} awards</h2></div><div class="ws-wrap">${h}</div>` : ''; };

// ---------- the commissioner's picks ----------
const changeable = (card, kind) => `<div class="aw-slot">${card}<button type="button" class="btn sm" data-awc="${kind}">Change winner</button></div>`;
const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function pickWinner(s, kind) {
  if (kind === 'coach') return pickCoach(s);
  const ws = wsShort(s.settings.mcwsName), name = kind === 'mop' ? `${ws} Most Outstanding Player` : `National ${kind[0].toUpperCase()}${kind.slice(1)} of the Year`;
  const st = kind === 'mop' ? { ...seasonStats(s, ncaaGames), short: true } : seasonStats(s), ix = playerIndex(s), all = awardChoices(s, kind), nums = numbersPick(s, kind), a = awardsOf(s), now = kind === 'mop' ? a.ws.mop : a.nat[kind];
  const row = x => { const e = ix.get(x.id), t = s.teams[e.school] || teamInfo(e.school), on = x.id === now?.id; return `<button type="button" class="awp-row${on ? ' on' : ''}" data-give="${esc(x.id)}" ${on ? 'aria-current="true"' : ''}>${logoImg(t, 30)}<span><b>${esc(e.p.name)}</b> <span class="small muted">${esc(e.school)} · ${classOf(e.p)} ${e.p.pos}</span>${x.id === nums?.id ? ' <span class="badge">Original pick</span>' : ''}${on ? ' <span class="badge gold">Winner</span>' : ''}<small>${lineOf(st, x.id, x.pos)}</small></span></button>`; };
  modal.innerHTML = `<div class="modal-head"><h2>${s.year} ${esc(name)}</h2><button class="btn ghost" data-x aria-label="Close">✕</button></div>
    <div class="modal-body"><div class="row"><label class="field awp-find">Find a player <input type="search" id="awp-q" placeholder="Name or school" autocomplete="off"></label>${now?.call ? '<button type="button" class="btn" id="awp-back">Go back to the original pick</button>' : ''}</div><div class="awp-list" id="awp-list"></div>
    <p class="small muted">Everyone who can win it is here, strongest case first. He has to have played enough${kind === 'mop' ? ` at the ${esc(ws)}` : ''}, and a pitcher can't have a losing record. The winner also goes on the ${kind === 'mop' ? 'All-Tournament team' : kind === 'freshman' ? 'Freshman All-American team' : 'first All-America team'}.</p></div>`;
  const give = id => { try { setAwardCall(s, kind, id); } catch (e) { return toast(e.message, true); } const e = ix.get(id || nums.id); modal.close(); changed({ progress: false }); toast(`${e.p.name} is the ${s.year} ${name}.`); };
  const draw = () => {
    const q = plain($('#awp-q', modal).value.trim()), hit = q ? all.filter(x => { const e = ix.get(x.id); return plain(`${e.p.name} ${e.school}`).includes(q); }) : all;
    // For Player of the Year pitchers are listed after the hitters.
    const split = kind === 'player' && !q, arms = split ? hit.filter(x => x.pos === 'P') : [], main = split ? hit.filter(x => x.pos !== 'P') : hit;
    $('#awp-list', modal).innerHTML = hit.length ? `${split ? '<h3>Hitters</h3>' : ''}${main.slice(0, q ? 60 : 20).map(row).join('')}${arms.length ? `<h3>Pitchers</h3>${arms.slice(0, 10).map(row).join('')}` : ''}` : '<p class="muted">Nobody by that name can win this award.</p>';
    $$('[data-give]', modal).forEach(b => (b.onclick = () => give(b.dataset.give)));
  };
  draw(); $('#awp-q', modal).oninput = draw; $('[data-x]', modal).onclick = () => modal.close();
  if ($('#awp-back', modal)) $('#awp-back', modal).onclick = () => give(null);
  modal.showModal();
}

function pickCoach(s) {
  const all = awardChoices(s, 'coach'), nums = numbersPick(s, 'coach'), now = awardsOf(s).coach.nat, nm = x => coachName(ctx.league, x.id);
  const row = x => { const on = x.id === now?.id; return `<button type="button" class="awp-row${on ? ' on' : ''}" data-give="${esc(x.id)}" ${on ? 'aria-current="true"' : ''}>${logoImg(s.teams[x.school], 30)}<span><b>${esc(nm(x))}</b> <span class="small muted">${esc(x.school)}</span>${x.id === nums?.id ? ' <span class="badge">Original pick</span>' : ''}${on ? ' <span class="badge gold">Winner</span>' : ''}<small>${coachLine(s, x)}</small></span></button>`; };
  modal.innerHTML = `<div class="modal-head"><h2>${s.year} National Coach of the Year</h2><button class="btn ghost" data-x aria-label="Close">✕</button></div>
    <div class="modal-body"><div class="row"><label class="field awp-find">Find a coach <input type="search" id="awp-q" placeholder="Name or school" autocomplete="off"></label>${now?.call ? '<button type="button" class="btn" id="awp-back">Go back to the original pick</button>' : ''}</div><div class="awp-list" id="awp-list"></div><p class="small muted">Every head coach with a winning record, strongest case first.</p></div>`;
  const give = id => { try { setAwardCall(s, 'coach', id); } catch (e) { return toast(e.message, true); } modal.close(); changed({ progress: false }); toast(`${nm({ id: id || nums.id })} is the ${s.year} National Coach of the Year.`); };
  const draw = () => { const q = plain($('#awp-q', modal).value.trim()), l = all.filter(x => plain(`${nm(x)} ${x.school}`).includes(q)); $('#awp-list', modal).innerHTML = l.map(row).join('') || '<p class="muted">Nobody by that name can win this award.</p>'; $$('[data-give]', modal).forEach(b => (b.onclick = () => give(b.dataset.give))); };
  draw(); $('#awp-q', modal).oninput = draw; $('[data-x]', modal).onclick = () => modal.close();
  if ($('#awp-back', modal)) $('#awp-back', modal).onclick = () => give(null);
  modal.showModal();
}

export function renderAwards(arg = '', tabs = '') {
  const L = ctx.league, s = S(), a = awardsOf(s), names = [...new Set(Object.values(L.seasons).flatMap(se => Object.keys(awardsOf(se)?.conf || {})))].sort(), conf = names.includes(arg) ? arg : '', g = a && (conf ? a.conf[conf] : a.nat), done = conf ? confFinal(s) : natFinal(s);
  const st = conf ? seasonStats(s, confGames) : seasonStats(s);
  const who = conf || 'National', lead = done ? '' : ' frontrunner';
  // Badges only once an award has really been given.
  const plate = kind => (done ? awardBadge({ kind, conf: conf || null, text: `${who} ${kind[0].toUpperCase()}${kind.slice(1)} of the Year` }, s.year, 80) : '');
  // Everyone who has won, newest first.
  const past = Object.keys(L.seasons).map(Number).sort((x, y) => y - x).map(y => {
    const se = L.seasons[y]; if (!(conf ? confFinal(se) : natFinal(se))) return '';
    const r = awardsOf(se), h = r && (conf ? r.conf[conf] : r.nat); if (!h) return '';
    const ix = playerIndex(se), c = w => { const e = w && ix.get(w.id); return `<td>${e ? `<a class="pl-link" href="${playerHref(w.id)}">${esc(e.p.name)}</a> <span class="small muted">${esc(e.school)}</span>` : '<span class="muted">—</span>'}</td>`; };
    return `<tr><td><b>${y}</b></td>${c(h.player)}${c(h.pitcher)}${c(h.freshman)}<td>${(w => (w ? `<a class="pl-link" href="${coachHref(w.id)}">${esc(coachName(L, w.id))}</a> <span class="small muted">${esc(w.school)}</span>` : '<span class="muted">—</span>'))(conf ? r.coach?.conf[conf] : r.coach?.nat)}</td>${conf ? '' : c(r.ws?.mop)}</tr>`;
  }).join('');
  app.innerHTML = `<div class="section-head"><h1>${s.year} Awards</h1>${g ? `<span class="badge ${done ? 'gold' : 'manual'}">${done ? 'Final' : 'Not final'}</span>` : ''}</div>${tabs}
    <div class="row" style="margin-bottom:14px"><label class="field">Awards for <select id="aw-scope"><option value="">The whole country</option>${names.map(c => `<option ${c === conf ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
    ${!g ? `<div class="empty">${conf && a ? `The ${esc(conf)} has no awards in ${s.year}.` : `The ${s.year} awards fill in once games are played.`}</div>` : `
    ${done ? '' : `<div class="hint" style="margin-bottom:14px"><b>No awards have been given yet.</b> These are the frontrunners so far. ${conf ? 'Conference awards are decided when the conference tournaments end.' : 'National awards are decided at the end of the season, when a champion is crowned.'}</div>`}
    <div class="aw-grid">${[['player', g.player?.arm ? 'P' : 'bat'], ['pitcher', 'P'], ['freshman', 'any']].map(([k, how]) => { const c = winnerCard(s, st, g[k], `${who} ${k[0].toUpperCase()}${k.slice(1)} of the Year${lead}`, how, plate(k)); return done && !conf ? changeable(c, k) : c; }).join('')}${(c => (done && !conf ? changeable(c, 'coach') : c))(coachCard(s, conf ? a.coach?.conf[conf] : a.coach?.nat, `${who} Coach of the Year${lead}`, !!conf, plate('coach')))}</div>
    <h2 style="margin:22px 0 10px">${conf ? `All-${esc(conf)}` : 'All-Americans'}${done ? '' : ', as of now'}</h2>
    <div class="aw-teams">${g.teams.map((t, i) => teamList(s, st, `${['First', 'Second', 'Third'][i]} team`, t)).join('')}${g.freshmen ? teamList(s, st, conf ? 'All-Freshman team' : 'Freshman All-Americans', byPos(g.freshmen)) : ''}</div>
    <p class="small muted">Picked from the numbers: how much a player hit or pitched above average, adjusted for the pitchers or hitters he faced, with a little credit for playing time and for winning. WAR (wins above replacement) counts for about a third. A pitcher with a losing record can't win an award or make ${conf ? 'the first or second team, only the All-Freshman team' : 'an All-America team'}. Coach of the Year goes by winning, and most of all by winning more than the roster was expected to, with a little for titles. ${conf ? 'Conference awards count the regular season and conference tournament.' : 'National awards count every game, the postseason included.'}</p>
    ${!conf && a.ws ? `<h2 style="margin:22px 0 10px">${esc(s.settings.mcwsName)}</h2>${wsAwards(s, true)}` : ''}`}
    ${past ? `<div class="card" style="margin-top:16px"><h2>${esc(who)} winners</h2><div class="table-wrap"><table class="stat-table"><thead><tr><th>Season</th><th>Player of the Year</th><th>Pitcher of the Year</th><th>Freshman of the Year</th><th>Coach of the Year</th>${conf ? '' : `<th>${esc(wsShort(s.settings.mcwsName))} Most Outstanding Player</th>`}</tr></thead><tbody>${past}</tbody></table></div></div>` : ''}`;
  $('#aw-scope').onchange = e => { location.hash = awardsHref(e.target.value); };
  $$('[data-awc]', app).forEach(b => (b.onclick = () => pickWinner(s, b.dataset.awc)));
}

// ---------- on other pages ----------

export function playerAwardsCard(id, years) {
  const l = allAwards(id, years);
  return l.length ? `<div class="card" style="margin-top:16px"><h2>Awards</h2><div class="trophies">${l.map(x => awardBadge(x, x.y, 92)).join('')}</div></div>` : '';
}
const coachAll = (id, years) => years.flatMap(y => coachWon(ctx.league.seasons[y], id).map(x => ({ ...x, y }))).sort((a, b) => weight(a) - weight(b) || b.y - a.y);
export const coachHero = (id, years) => heroRow(coachAll(id, years));
export function coachAwardsCard(id, years) {
  const l = coachAll(id, years);
  return l.length ? `<div class="card" style="margin-bottom:16px"><h2>Awards</h2><div class="trophies">${l.map(x => awardBadge(x, x.y, 92)).join('')}</div></div>` : '';
}
export function teamAwardsCard(name) {
  const L = ctx.league, led = se => { const id = se.teams[name]?.coachId, l = id ? coachWon(se, id).filter(x => x.school === name) : []; return l.length ? [{ coach: id, p: { name: coachName(L, id) }, list: l }] : []; };
  const rows = Object.keys(L.seasons).map(Number).sort((a, b) => b - a).map(y => [y, L.seasons[y].teams[name] ? [...schoolAwards(L.seasons[y], name), ...led(L.seasons[y])] : []]).filter(([, l]) => l.length);
  const at = (p, coach) => (coach ? coachHref(coach) : playerHref(p.id));
  const best = rows.flatMap(([y, l]) => l.flatMap(({ p, coach, list }) => list.filter(x => ['player', 'pitcher', 'freshman', 'mop', 'coach'].includes(x.kind)).map(x => ({ ...x, y, p, coach })))).sort((a, b) => weight(a) - weight(b) || b.y - a.y);
  const wall = best.length ? `<div class="trophies aw-wall">${best.map(x => `<a href="${at(x.p, x.coach)}">${awardBadge(x, x.y, 84)}<span>${esc(x.p.name)}</span></a>`).join('')}</div>` : '';
  return `<div class="card"><h2>Award winners</h2>${wall}${rows.length ? rows.map(([y, l]) => `<div class="aw-year"><b>${y}</b><ul class="plain-list">${l.map(({ p, coach, list }) => `<li><a class="pl-link" href="${at(p, coach)}">${esc(p.name)}</a> <span class="small muted">${coach ? 'Head coach' : `${classOf(p)} ${p.pos}`}</span> ${list.map(x => `<span class="badge ${x.big ? 'gold' : ''}">${esc(x.text)}</span>`).join(' ')}</li>`).join('')}</ul></div>`).join('') : '<p class="muted">No award winners yet. Awards are given at the end of the conference tournaments and at the end of the season.</p>'}</div>`;
}
// Everyone from a conference who has won something: its own awards and teams
// season by season, national awards, and which schools they came from.
const coachCell = (se, c, w, size) => `<div class="aw-cell">${w && size ? awardBadge({ kind: 'coach', conf: c, text: `${c} Coach of the Year` }, se.year, size) : ''}<div><span class="bx-lbl muted">Coach of the Year</span><div>${w ? `<a class="pl-link" href="${coachHref(w.id)}">${esc(coachName(ctx.league, w.id))}</a><div class="small muted ch-school">${logoImg(se.teams[w.school] || teamInfo(w.school), 16)}${esc(w.school)}</div>` : '<span class="muted">—</span>'}</div></div></div>`;
export function confHonors(c, years) {
  const L = ctx.league, who = {}, nat = [], KINDS = [['player', 'Player of the Year'], ['pitcher', 'Pitcher of the Year'], ['freshman', 'Freshman of the Year']];
  const link = (e, id) => `<a class="pl-link" href="${playerHref(id)}">${esc(e.p.name)}</a>`;
  const rows = [...years].sort((a, b) => b - a).map(y => {
    const se = L.seasons[y]; if (!confFinal(se)) return '';
    const g = awardsOf(se)?.conf[c], ix = playerIndex(se); if (!g) return '';
    const count = (id, k) => { const s = ix.get(id)?.school; if (s) { const w = (who[s] ||= { big: 0, first: 0, all: 0 }); w[k]++; } };
    KINDS.forEach(([k]) => g[k] && count(g[k].id, 'big')); g.teams.forEach((t, i) => t.forEach(x => { count(x.id, 'all'); if (!i) count(x.id, 'first'); }));
    // National honors for players who were in the conference that season.
    if (natFinal(se)) for (const [t, info] of Object.entries(se.teams)) if (info.conference === c) for (const { p, list } of schoolAwards(se, t)) { const l = list.filter(x => !x.conf); if (l.length) nat.push({ y, p, t, l }); }
    const cell = (k, l) => { const w = g[k], e = w && ix.get(w.id); return `<div class="aw-cell">${e ? awardBadge({ kind: k, conf: c, text: `${c} ${l}` }, y, 64) : ''}<div><span class="bx-lbl muted">${l}</span><div>${e ? `${link(e, w.id)}<div class="small muted ch-school">${logoImg(se.teams[e.school] || teamInfo(e.school), 16)}${esc(e.school)}</div>` : '<span class="muted">—</span>'}</div></div></div>`; };
    const list = (title, l) => `<div><h4>${title}</h4><ul class="plain-list">${l.map(x => { const e = ix.get(x.id); return e ? `<li><span class="aw-pos">${esc(x.pos)}</span>${logoImg(se.teams[e.school] || teamInfo(e.school), 16)}<span>${link(e, x.id)}</span></li>` : ''; }).join('')}</ul></div>`;
    return `<section class="ch-year"><h3>${y}</h3><div class="aw-mini">${KINDS.map(([k, l]) => cell(k, l)).join('')}${coachCell(se, c, awardsOf(se).coach?.conf[c], 64)}</div>
      <details><summary class="small">All-${esc(c)} teams</summary><div class="ch-teams">${g.teams.map((t, i) => list(`${['First', 'Second', 'Third'][i]} team`, t)).join('')}${g.freshmen ? list('All-Freshman team', byPos(g.freshmen)) : ''}</div></details></section>`;
  }).join('');
  if (!rows) return `<div class="card"><h2>Award winners</h2><p class="muted">No awards yet. They're given when the conference tournaments end.</p></div>`;
  const small = l => l.map(x => `<span class="badge ${x.big ? 'gold' : ''}">${esc(x.text)}</span>`).join(' '), byYear = [...new Set(nat.map(x => x.y))];
  const order = l => l.sort((a, b) => Math.min(...a.l.map(weight)) - Math.min(...b.l.map(weight)));
  const schools = Object.entries(who).sort((a, b) => b[1].big - a[1].big || b[1].first - a[1].first || b[1].all - a[1].all || a[0].localeCompare(b[0]));
  return `<div class="card"><h2>Award winners</h2>${rows}</div>
    <div class="ch-cols"><div class="card"><h2>National honors</h2>${byYear.length ? byYear.map((y, i) => (i === 2 ? `<details><summary class="small">Earlier seasons (${byYear.length - 2})</summary>` : '') + `<div class="aw-year"><b>${y}</b><ul class="plain-list">${order(nat.filter(x => x.y === y)).map(({ p, t, l }) => `<li><a class="pl-link" href="${playerHref(p.id)}">${esc(p.name)}</a> <span class="small muted">${esc(t)} · ${classOf(p)} ${p.pos}</span> ${small(l)}</li>`).join('')}</ul></div>`).join('') + (byYear.length > 2 ? '</details>' : '') : '<p class="muted">None yet. National awards are given when a champion is crowned.</p>'}</div>
    <div class="card"><h2>Honors by school</h2><div class="table-wrap"><table class="stat-table"><thead><tr><th>School</th><th class="num" title="Player, Pitcher and Freshman of the Year">Of the year</th><th class="num">First team</th><th class="num" title="First and second team">All-conf.</th></tr></thead><tbody>${schools.map(([t, w]) => `<tr><td><span class="team">${logoImg(teamInfo(t) || { school: t }, 18)}${esc(t)}</span></td><td class="num"><b>${w.big || ''}</b></td><td class="num">${w.first || ''}</td><td class="num">${w.all}</td></tr>`).join('')}</tbody></table></div></div></div>`;
}
export function confAwardsCard(c) {
  const s = S(), g = awardsOf(s)?.conf[c]; if (!g) return '';
  const ix = playerIndex(s), done = confFinal(s), cell = (l, w, kind) => { const e = w && ix.get(w.id); return `<div class="aw-cell">${e && done ? awardBadge({ kind, conf: c, text: `${c} ${l}` }, s.year, 56) : ''}<div><span class="bx-lbl muted">${l}</span><div>${e ? `<a class="pl-link" href="${playerHref(w.id)}">${esc(e.p.name)}</a> <span class="small muted">${esc(e.school)}</span>` : '<span class="muted">—</span>'}</div></div></div>`; };
  return `<div class="card" style="margin-top:16px"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">${s.year} awards</h2>${confFinal(s) ? '' : '<span class="muted small">Frontrunners, not final</span>'}<span class="spacer"></span><a class="btn sm" href="${awardsHref(c)}">All-${esc(c)} teams and past winners</a></div><div class="aw-mini">${cell('Player of the Year', g.player, 'player')}${cell('Pitcher of the Year', g.pitcher, 'pitcher')}${cell('Freshman of the Year', g.freshman, 'freshman')}${coachCell(s, c, awardsOf(s).coach?.conf[c], done ? 56 : 0)}</div></div>`;
}
