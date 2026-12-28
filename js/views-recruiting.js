// The Recruiting tab, all season long (js/recruiting.js does the work): a front
// page with the race around the bases, the big board, class rankings,
// commitments, visits, each team's class, and a page for every recruit.
// The look is the owner's pick: 15A to 15D on the design board.

import { ctx, app, S, $, $$, esc, toast, changed, logoImg, teamInfo, teamHref, teamBlock, teamBg, readableOn } from './ui.js?v=20261228135908';
import { overall, playerIndex } from './roster.js?v=20261228135908';
import { playerHref } from './boxscore.js?v=20261228135908';
import { records } from './standings.js?v=20261228135908';
import { regWeeksOf } from './postseason.js?v=20261228135908';
import { weekName, offseasonPlan } from './league.js?v=20261228135908';
import { cityPoint } from './geo.js?v=20261228135908';
import { ceilingText } from './offseason.js?v=20261228135908';
import { SIGNING_DAY, HISTORY, WANTS, wants, wantLevel, tripHome, classesSoFar, movers, roomFor, sendRecruit } from './recruiting.js?v=20261228135908';

const ui = { base: '', show: 50, status: '', pos: '', state: '', team: '', weeks: 3 };
const TABS = { '': 'Home', top: 'Top recruits', classes: 'Class rankings', commits: 'Commitments', visits: 'Visits', team: 'By team' };
export const recruitHref = id => `#/recruit/${encodeURIComponent(id)}`;
const POS = { P: 'Pitcher', C: 'Catcher', '1B': 'First base', '2B': 'Second base', '3B': 'Third base', SS: 'Shortstop', LF: 'Left field', CF: 'Center field', RF: 'Right field' };
const MAN = { P: 'pitcher', C: 'catcher', '1B': 'first baseman', '2B': 'second baseman', '3B': 'third baseman', SS: 'shortstop', LF: 'left fielder', CF: 'center fielder', RF: 'right fielder' };
const stars = n => `<span class="rx-stars" role="img" aria-label="${n} stars">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const word = n => NUM[n] || String(n);
const dia = (fill, on) => `<svg class="rx-dia" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.500 18.500 10 10 18.500 1.500 10Z" fill="${on ? esc(fill) : 'none'}"${on ? ` stroke="${esc(fill)}"` : ''}/></svg>`;
const logo = (s, n) => `<span class="rx-logo" title="${esc(s)}">${logoImg(teamInfo(s), n)}</span>`;
const link = (p, cls = '') => `<a class="rx-name ${cls}" href="${recruitHref(p.id)}">${esc(p.name)}</a>`;
const teamPage = s => `#/recruiting/team/${encodeURIComponent(s)}`;
const stateOf = p => (p.home || '').split(', ').pop();

// ---------- where things stand ----------

// One look at the class: each recruit's card, and where he has signed once the
// offseason gets to Signing Day.
function board() {
  const s = S(), R = s.recruits, L = ctx.league, d = s.year === L.currentYear ? L.draft : null, signed = {}, how = {};
  const step = d?.step || 0, signing = !!d && step >= 3;
  if (signing) { const plan = offseasonPlan(L); for (const [t, l] of Object.entries(plan.signees)) for (const x of l) if (!x.late || step >= 4) { signed[x.id] = t; how[x.id] = x; } }
  const pool = d?.pool || R?.pool || [], byId = new Map(pool.map(p => [p.id, p]));
  const card = id => R?.cards?.[id] || { l: [], d: SIGNING_DAY };
  const to = id => (signing ? signed[id] : card(id).c !== undefined ? R.schools[card(id).c] : null) || null;
  const stage = id => (to(id) ? 'home' : { 8: 'deck', 5: 'first', 3: 'second', 2: 'third' }[card(id).n || 8]);
  const when = w => (w === 0 ? 'Preseason' : weekName(w, s).replace('Conf. Tournaments', 'Conference tournaments'));
  return { s, R, d, step, signing, pool, byId, card, to, stage, how, when, list: id => card(id).l.map(([i, x]) => [R.schools[i], x]).filter(([t]) => s.teams[t]), w: R?.w ?? 0 };
}
const nowText = B => (B.signing ? 'Signing Day' : B.s.phase === 'complete' ? 'Waiting for Signing Day' : B.w === 0 ? 'Preseason' : B.w <= regWeeksOf(B.s) ? `Week ${B.w} of ${regWeeksOf(B.s)}` : B.when(B.w));

const tabBar = on => `<nav class="steps rx-tabs" aria-label="Recruiting pages">${Object.entries(TABS).map(([k, l]) => `<a href="#/recruiting${k ? `/${k}` : ''}" class="${k === on ? 'active' : ''}"${k === on ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
const head = (B, on, title = 'Recruiting') => `<div class="rx-head"><h1>${title}</h1><span class="muted">Class of ${B.R.year}, ${nowText(B)}</span></div>${tabBar(on)}`;
const h2 = (t, sub = '') => `<div class="rx-h2"><h2>${t}</h2>${sub ? `<span>${sub}</span>` : ''}</div>`;

// His odds as a colored bar, or the school he picked.
function odds(B, p, k = 3) {
  const to = B.to(p.id), c = B.card(p.id);
  if (to) { const x = B.how[p.id]; return `<a class="rx-pick" style="${teamBlock(to)}" href="${teamPage(to)}">${logo(to, 24)}<b>${esc(to)}</b><small>${B.signing ? (x?.flip ? 'Flipped' : x?.since !== undefined ? 'Signed' : 'Signing Day') : B.when(c.cw).replace(/^Week /, 'Wk ')}</small></a>`; }
  const l = B.list(p.id).slice(0, k);
  if (!l.length) return '<span class="muted">Still looking</span>';
  return `<div class="rx-odds"><div class="rx-bar" role="img" aria-label="${esc(l.map(([t, v]) => `${t} ${v}%`).join(', '))}">${l.map(([t, v]) => `<span style="width:${v}%;background:${esc(teamBg(t))}"></span>`).join('')}</div><div class="rx-legs">${l.map(([t, v]) => `<span>${logo(t, 18)}${v}%</span>`).join('')}</div></div>`;
}
const dots = x => { const n = x.list.length, all = Math.max(x.spots.length, n); return `<span class="rx-dots" role="img" aria-label="${n} of ${all} spots filled">${Array.from({ length: all }, (_, i) => dia(teamBg(x.school), i < n)).join('')}</span>`; };
const mix = l => { const n = k => l.filter(p => p.stars === k).length; return [5, 4, 3, 2].map(k => [k, n(k)]).filter(([, v]) => v).map(([k, v]) => pl(v, `${word(k)}-star`)).join(', ') || 'Nobody yet'; };

// Class rankings: commitments so far, or the signed classes.
function classes(B) {
  if (!B.signing) return classesSoFar(B.s);
  const plan = offseasonPlan(ctx.league), base = Object.fromEntries(classesSoFar(B.s).map(x => [x.school, x]));
  return Object.entries(plan.classes).map(([school, c]) => ({ school, rank: c.rank, list: (plan.signees[school] || []).filter(x => x.p.stars > 1 && (!x.late || B.step >= 4)).map(x => x.p), spots: base[school]?.spots || [] })).sort((a, b) => a.rank - b.rank);
}
const classRow = x => `<a class="rx-cls" href="${teamPage(x.school)}"><span class="rx-n">${x.rank}</span>${logo(x.school, 30)}<span class="rx-grow"><b>${esc(x.school)}</b><small>${mix(x.list)}</small></span>${dots(x)}</a>`;

// ---------- what happened ----------

const NEWS = {
  commit: (p, t) => `${link(p)} commits to <b>${esc(t)}</b>`, flip: (p, t, f) => `${link(p)} flips from ${esc(f)} to <b>${esc(t)}</b>`, open: (p, t, f, x) => (x.full ? `${link(p)} is looking again: <b>${esc(t)}</b> has no spot left for him` : `${link(p)} backs out of his commitment to <b>${esc(t)}</b>`),
  call: (p, t) => `${link(p)} goes to <b>${esc(t)}</b> on your call`, lead: (p, t, f) => `<b>${esc(t)}</b> passes ${esc(f)} for ${link(p)}`, visit: (p, t) => `${link(p)} visited <b>${esc(t)}</b>`,
  cut: (p, t, f, x) => `${link(p)} is down to ${word(x.n)} schools, with <b>${esc(t)}</b> in front`,
};
const newsRow = (B, x, tag = '') => { const p = B.byId.get(x.id), t = B.R.schools[x.s]; return p ? `<div class="rx-news">${logo(t, 34)}<div class="rx-grow"><div>${NEWS[x.k](p, t, B.R.schools[x.from], x)}</div><small>${stars(p.stars)} No. ${p.nat} · ${p.pos} · ${esc(p.home)}</small></div>${tag}</div>` : ''; };
const picks = B => B.R.news.filter(x => ['commit', 'flip', 'call'].includes(x.k) && B.byId.has(x.id));
const byRank = B => (a, b) => B.byId.get(a.id).nat - B.byId.get(b.id).nat;

// ---------- home ----------

const SPOT = { deck: ['Open', 'Eight or more schools'], first: ['Top five', 'First base'], second: ['Top three', 'Second base'], third: ['Final two', 'Third base'], home: ['Committed', 'Home'] };
function race(B) {
  const name = k => (k === 'home' && B.signing ? 'Signed' : SPOT[k][0]), top = B.pool.slice(0, 60), at = { deck: [], first: [], second: [], third: [], home: [] }; for (const p of top) at[B.stage(p.id)].push(p);
  if (!ui.base || !at[ui.base]?.length) ui.base = B.signing ? 'home' : ['third', 'second', 'first', 'deck', 'home'].find(k => at[k].length);
  const SHAPE = { deck: '<circle cx="34" cy="34" r="27"/>', home: '<path d="M8 8H60V34L34 62 8 34Z"/>' }, RING = { deck: '<circle cx="34" cy="34" r="35"/>', home: '<path d="M-2 -2H70V38L34 75 -2 38Z"/>' };
  const base = '<path d="M34 4 64 34 34 64 4 34Z"/>', ring = '<path d="M34 -9 77 34 34 77 -9 34Z"/>';
  const stop = k => { const n = at[k].length; if (k === 'deck' && !n) return ''; const lab = `<span class="if-lab"><b>${name(k)}</b><small>${k === 'deck' ? 'On deck' : SPOT[k][1]}</small></span>`, svg = `<svg viewBox="0 0 68 68" aria-hidden="true"><g class="if-ring">${RING[k] || ring}</g><g class="if-shape">${SHAPE[k] || base}</g><text x="34" y="${k === 'home' ? 39 : 42}" text-anchor="middle">${n}</text></svg>`;
    return n ? `<button type="button" class="if-stop if-${k}${k === 'home' ? ' done' : ''}${ui.base === k ? ' on' : ''}" data-base="${k}" aria-pressed="${ui.base === k}">${svg}${lab}</button>` : `<span class="if-stop if-${k} if-none">${svg}${lab}</span>`; };
  const latest = p => B.card(p.id).cw ?? -1, show = ui.base === 'home' ? [...at.home].sort((a, b) => (B.signing ? 0 : latest(b) - latest(a)) || a.nat - b.nat) : at[ui.base], k = { deck: 5, first: 5, second: 3, third: 2 }[ui.base];
  const chip = p => { const to = B.to(p.id); if (to) return `<a class="rx-chip" style="${teamBlock(to)}" href="${recruitHref(p.id)}">${logo(to, 30)}<span class="rx-grow"><b>${esc(p.name)}</b><small>No. ${p.nat} ${p.pos} to ${esc(to)}</small></span></a>`;
    const l = B.list(p.id); return `<a class="rx-chip" href="${recruitHref(p.id)}"><span class="rx-grow"><span class="rx-line"><b>${esc(p.name)}</b>${stars(p.stars)}</span><small>No. ${p.nat} · ${p.pos} · ${esc(p.home)}</small><span class="rx-line">${l.length ? `<span class="rx-legs">${l.slice(0, k).map(([t]) => logo(t, 22)).join('')}</span><b class="rx-lead">${esc(teamInfo(l[0][0]).abbr || l[0][0])} ${l[0][1]}%</b>` : '<small>Still looking</small>'}</span></span></a>`; };
  const more = show.length - 8;
  return `<section class="sch-hero rx-hero"><div class="sch-lead"><div class="rx-kick">Recruiting, ${nowText(B)}</div><h1>Class of ${B.R.year}</h1><p>Every recruit rounds the bases as he narrows his list. When he touches home, he's ${B.signing ? 'signed' : 'committed'}.</p>
      <dl class="rx-stats">${[[B.pool.length, 'recruits'], [B.pool.filter(p => p.stars === 5).length, 'five-stars'], [B.pool.filter(p => p.stars === 4).length, 'four-stars'], [B.pool.filter(p => B.to(p.id)).length, B.signing ? 'signed' : 'committed']].map(([n, l]) => `<div><dt>${l}</dt><dd>${n}</dd></div>`).join('')}</dl></div>
    <div class="infield rx-field" role="group" aria-label="Where the top 60 recruits stand"><svg class="if-dirt" viewBox="0 0 340 370" aria-hidden="true"><path class="if-grass" d="M170 34 316 180 170 326 24 180Z"/></svg><div class="if-left"><b>Top 60</b><span>recruits</span></div>${['deck', 'first', 'second', 'third', 'home'].map(stop).join('')}</div>
    <div class="rx-stage"><div class="rx-stage-h"><h2>${name(ui.base)}</h2><span>${pl(show.length, 'recruit')}${ui.base === 'home' ? '' : ' of the top 60'}</span></div><div class="rx-chips">${show.slice(0, 8).map(chip).join('')}</div>${more > 0 ? `<a class="rx-more" href="#/recruiting/top">${more} more on the full board</a>` : ''}</div></section>`;
}
function bigNews(B) {
  let list = picks(B); const w = Math.max(-1, ...list.map(x => x.w));
  const day = B.signing ? Object.entries(B.how).filter(([, x]) => x.since === undefined && x.p.stars > 1 && !x.late).map(([id, x]) => ({ id, k: x.flip ? 'flip' : 'commit', t: B.to(id), day: true })) : [];
  list = day.length ? day : list.filter(x => x.w === w).map(x => ({ ...x, t: B.R.schools[x.s] }));
  list = list.filter(x => B.byId.has(x.id)).sort(byRank(B));
  if (!list.length) {
    const p = B.pool[0]; if (!p) return '';
    const l = B.list(p.id);
    return `<div class="rx-top"><a class="rx-big" style="background:var(--tile-2);color:var(--tile-2-ink)" href="${recruitHref(p.id)}"><div><div class="rx-when">The No. 1 recruit</div><h2>${esc(p.name)} leads the class of ${B.R.year}</h2><div class="rx-facts">${stars(p.stars)}<span>${POS[p.pos]}</span><span>${esc(p.home)}</span></div><p>${l.length > 1 ? `${esc(l[0][0])} has the early edge, with ${esc(l[1][0])} next. ` : ''}Commitments start coming in once the season gets going.</p></div></a></div>`;
  }
  const x = list[0], p = B.byId.get(x.id), t = x.t, cl = classes(B).find(c => c.school === t), rec = records(B.s)[t], same = B.pool.filter(q => q.pos === p.pos), n = same.indexOf(p), others = (cl?.list || []).filter(q => q.id !== p.id).sort((a, b) => a.nat - b.nat), left = Math.max(0, (cl?.spots.length || 0) - (cl?.list.length || 0));
  const text = [`${rec && rec.w + rec.l ? `The ${rec.w}-${rec.l} ` : 'The '}${esc(teamInfo(t).mascot || t)} get ${n === 0 ? `the best ${MAN[p.pos]} in the class` : `the No. ${n + 1} ${MAN[p.pos]} in the class`}.`, others.length ? `He joins ${others.slice(0, 2).map(q => esc(q.name)).join(others.length > 2 ? ', ' : ' and ')}${others.length > 2 ? ` and ${word(others.length - 2)} more` : ''}.` : "He's their first commitment.", cl ? `${esc(t)} has the No. ${cl.rank} class${left ? ` with ${word(left)} ${left === 1 ? 'spot' : 'spots'} left` : ', and it\'s full'}.` : ''].join(' ');
  const title = x.k === 'flip' ? `${esc(p.name)} flips to ${esc(t)}` : x.k === 'call' ? `${esc(p.name)} goes to ${esc(t)}` : `${esc(p.name)} picks ${esc(t)}`;
  return `<div class="rx-top"><a class="rx-big" style="${teamBlock(t)}" href="${recruitHref(p.id)}"><div><div class="rx-when">${x.day ? 'Signing Day' : `Committed, ${B.when(x.w)}`}</div><h2>${title}</h2><div class="rx-facts">${stars(p.stars)}<span>No. ${p.nat} recruit</span><span>${POS[p.pos]}</span><span>${esc(p.home)}</span></div><p>${text}</p></div><span class="rx-plate"><svg viewBox="0 0 190 190" aria-hidden="true"><path d="M95 4 186 95 95 186 4 95Z" fill="#fff"/><path d="M95 20 170 95 95 170 20 95Z" fill="none" stroke="${esc(teamBg(t))}" stroke-width="4"/></svg>${logoImg(teamInfo(t), 74)}</span></a>
    ${list.length > 1 ? `<div class="rx-side">${list.slice(1, 4).map(y => { const q = B.byId.get(y.id); return `<a href="${recruitHref(q.id)}">${logo(y.t, 46)}<span class="rx-grow"><b>${esc(q.name)} ${y.k === 'flip' ? 'flips' : ''} to ${esc(y.t)}</b><small>${stars(q.stars)} No. ${q.nat} · ${q.pos} · ${esc(q.home)}</small></span></a>`; }).join('')}</div>` : ''}</div>`;
}
const strip = x => `<a class="rx-tile" style="${teamBlock(x.school)}" href="${teamPage(x.school)}"><span class="rx-line"><span class="rx-rk">${x.rank}</span>${logo(x.school, 34)}</span><b>${esc(x.school)}</b><small>${x.list.length} of ${Math.max(x.spots.length, x.list.length)} spots filled</small></a>`;
function closeRaces(B) {
  const l = B.pool.slice(0, 60).filter(p => !B.to(p.id) && B.list(p.id).length > 1 && (B.w === 0 || (B.card(p.id).n || 8) < 8)).map(p => ({ p, l: B.list(p.id) })).sort((a, b) => (a.l[0][1] - a.l[1][1]) - (b.l[0][1] - b.l[1][1]) || a.p.nat - b.p.nat).slice(0, 3).sort((a, b) => a.p.nat - b.p.nat);
  const why = ({ p, l }) => { const c = B.card(p.id), gap = l[0][1] - l[1][1], v = c.v && B.R.schools[c.v[0]]; const a = gap === 0 ? 'Dead even.' : `${gap === 1 ? 'One point' : gap < 10 ? `${word(gap)[0].toUpperCase()}${word(gap).slice(1)} points` : `${gap} points`} apart.`; return `${a} ${v && B.s.phase !== 'complete' ? `He visits ${esc(v)} next weekend.` : c.d === SIGNING_DAY && B.w > 4 ? "He's in no hurry." : (c.n || 8) === 8 ? 'His list is wide open.' : `He's down to ${word(l.length)} schools.`}`; };
  return l.length ? `<section>${h2('Closest races', 'Undecided top 60 recruits')}<div class="rx-races">${l.map(x => `<article><span class="rx-line">${link(x.p, 'big')}${stars(x.p.stars)}</span><small>No. ${x.p.nat} · ${x.p.pos} · ${esc(x.p.home)}</small>${x.l.slice(0, 3).map(([t, v]) => `<div class="rx-run">${logo(t, 26)}<span class="rx-grow"><b>${esc(t)}</b><i><u style="width:${v}%;background:${esc(teamBg(t))}"></u></i></span><strong>${v}%</strong></div>`).join('')}<p>${why(x)}</p></article>`).join('')}</div></section>` : '';
}
const visitsNext = B => B.pool.filter(p => B.card(p.id).v && !B.to(p.id) && B.s.phase !== 'complete').map(p => { const [i, w] = B.card(p.id).v, t = B.R.schools[i], g = B.s.games.find(x => x.week === w && x.home === t && ['Fri', 'Sat', 'Sun'].includes(x.day)); return { p, t, w, g }; });
const visitRow = x => `<div class="rx-news">${logo(x.t, 34)}<div class="rx-grow"><div>${link(x.p)} at <b>${esc(x.t)}</b></div><small>${x.g ? `${esc(x.g.away)} is in town` : 'Home weekend'}</small></div>${stars(x.p.stars)}</div>`;
function heat(B) {
  if (B.w < 2 || B.signing) return '';
  const m = movers(B.s), up = m.filter(x => x.net > 0).slice(0, 3), down = m.filter(x => x.net < 0).slice(-3).reverse(), recs = records(B.s); if (!up.length && !down.length) return '';
  const row = (x, u) => `<div class="rx-news">${logo(x.school, 34)}<div class="rx-grow"><a class="rx-name" href="${teamPage(x.school)}">${esc(x.school)}</a><small>${recs[x.school] ? `${recs[x.school].w}-${recs[x.school].l} this season` : ''}</small></div><span class="rx-move ${u ? 'good' : 'bad'}"><svg viewBox="0 0 14 10" aria-hidden="true"><path d="${u ? 'M7 0 14 10H0Z' : 'M0 0H14L7 10Z'}"/></svg>${u ? 'Up' : 'Down'} with ${Math.max(x.up, x.down)}</span></div>`;
  return `<section class="card">${h2('Heating up and cooling off', `Top ${HISTORY} recruits, this week`)}${up.map(x => row(x, true)).join('')}${down.map(x => row(x, false)).join('')}</section>`;
}
function home(B) {
  const v = visitsNext(B).slice(0, 5), hot = heat(B), any = classes(B).filter(x => x.list.length);
  const last = B.R.news.filter(x => x.w === B.w && ['lead', 'cut', 'open'].includes(x.k) && B.byId.has(x.id) && (x.k === 'open' || !B.to(x.id))).sort(byRank(B)).slice(0, 6);
  return `${race(B)}${tabBar('')}${bigNews(B)}
    ${any.length ? `<section>${h2('Class rankings', B.signing ? 'Signed' : 'So far')}<div class="rx-strip">${any.slice(0, 6).map(strip).join('')}</div></section>` : ''}
    ${B.signing ? '' : closeRaces(B)}
    <div class="rx-cols">${v.length ? `<section class="card">${h2('Visits next weekend')}${v.map(visitRow).join('')}<a class="rx-more" href="#/recruiting/visits">All visits</a></section>` : ''}${hot}${last.length && !B.signing ? `<section class="card">${h2('Also this week')}${last.map(x => newsRow(B, x)).join('')}</section>` : ''}</div>`;
}

// ---------- the big board ----------

function topPage(B) {
  const list = B.pool.filter(p => (!ui.status || (ui.status === 'open' ? !B.to(p.id) : !!B.to(p.id))) && (!ui.pos || (ui.pos === 'IF' ? ['1B', '2B', '3B', 'SS'] : ui.pos === 'OF' ? ['LF', 'CF', 'RF'] : [ui.pos]).includes(p.pos)) && (!ui.state || stateOf(p) === ui.state));
  const states = {}; for (const p of B.pool) states[stateOf(p)] = (states[stateOf(p)] || 0) + 1;
  const chip = (k, v, l) => `<button type="button" class="fchip ${ui[k] === v ? 'active' : ''}" data-f="${k}" data-v="${v}" aria-pressed="${ui[k] === v}">${l}</button>`, done = B.signing ? 'Signed' : 'Committed';
  const row = p => `<div class="rx-row"><span class="rx-n">${p.nat}</span><div class="rx-who"><span>${link(p)} ${stars(p.stars)}</span><small><b>${p.pos}</b> · ${esc(p.home)}</small></div><span class="rx-num">${overall(p)}</span><span class="rx-num rx-ceil">${ceilingText(p)}</span>${odds(B, p)}</div>`;
  return `${head(B, 'top')}<div class="rx-main"><section><div class="rx-filters">${chip('status', '', 'Everyone')}${chip('status', 'open', 'Undecided')}${chip('status', 'done', done)}
      <select data-sel="pos" aria-label="Position">${[['', 'Every position'], ['P', 'Pitchers'], ['C', 'Catchers'], ['IF', 'Infield'], ['OF', 'Outfield'], ...['1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'].map(k => [k, POS[k]])].map(([k, l]) => `<option value="${k}" ${ui.pos === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select data-sel="state" aria-label="Home state or country"><option value="">Everywhere</option>${Object.keys(states).sort((a, b) => a.localeCompare(b)).map(k => `<option value="${esc(k)}" ${ui.state === k ? 'selected' : ''}>${esc(k)} (${states[k]})</option>`).join('')}</select></div>
    ${list.length ? `<div class="rx-table"><div class="rx-row rx-th"><span></span><span>Recruit</span><span>Now</span><span title="The scouts' guess at where he'll be as a senior">Ceiling</span><span>${B.signing ? 'Signed with' : 'Committed to'}, or his odds</span></div>${list.slice(0, ui.show).map(row).join('')}</div>${list.length > ui.show ? `<button class="btn" id="rx-more">Show more (${list.length - ui.show} left)</button>` : ''}` : '<p class="muted">Nobody fits those filters.</p>'}
    <p class="small muted">Stars, ranks and ceilings are the scouts' best guess. Every class has a few they get badly wrong, both ways.</p></section>
    <aside><section class="card">${h2('Class rankings', B.signing ? 'Signed' : 'So far')}${classes(B).slice(0, 10).map(classRow).join('')}<p class="small muted">Each diamond is a spot to fill. Solid means ${B.signing ? 'signed' : 'committed'}.</p></section></aside></div>`;
}

// ---------- the other pages ----------

function classPage(B) {
  const l = classes(B), half = Math.ceil(l.length / 2);
  return `${head(B, 'classes')}<p class="muted rx-note">Each diamond is a spot a team has to fill, mostly from graduating seniors. Solid means ${B.signing ? 'signed' : 'committed'}. A star counts far more than an extra body.</p><div class="rx-cols">${[l.slice(0, half), l.slice(half)].map(x => `<section class="card">${x.map(classRow).join('')}</section>`).join('')}</div>`;
}
function commitPage(B) {
  const by = {}; for (const x of B.R.news) if (['commit', 'flip', 'open', 'call'].includes(x.k) && B.byId.has(x.id)) (by[x.w] ||= []).push(x);
  const weeks = Object.keys(by).map(Number).sort((a, b) => b - a), day = B.signing ? Object.entries(B.how).filter(([id, x]) => x.since === undefined && x.p.stars > 1 && !x.late && B.byId.has(id)).map(([id, x]) => ({ id, x })).sort(byRank(B)) : [];
  const dayRow = ({ id, x }) => { const p = B.byId.get(id), t = B.to(id); return `<div class="rx-news">${logo(t, 34)}<div class="rx-grow"><div>${x.flip ? `${link(p)} flips from ${esc(x.flip)} to <b>${esc(t)}</b>` : `${link(p)} signs with <b>${esc(t)}</b>`}</div><small>${stars(p.stars)} No. ${p.nat} · ${p.pos} · ${esc(p.home)}</small></div></div>`; };
  return `${head(B, 'commits')}${day.length ? `<section class="card rx-week">${h2('Signing Day', `${day.length} undecided until the end`)}<div class="rx-two">${day.slice(0, 40).map(dayRow).join('')}</div></section>` : ''}
    ${weeks.length ? weeks.slice(0, ui.weeks).map(w => `<section class="card rx-week">${h2(B.when(w), pl(by[w].filter(x => x.k === 'commit').length, 'commitment'))}<div class="rx-two">${by[w].sort(byRank(B)).map(x => newsRow(B, x)).join('')}</div></section>`).join('') : day.length ? '' : '<div class="empty">Nobody has committed yet. The first ones usually come in Week 2.</div>'}
    ${weeks.length > ui.weeks ? '<button class="btn" id="rx-weeks">Earlier weeks</button>' : ''}`;
}
function visitPage(B) {
  const next = visitsNext(B), past = B.R.news.filter(x => x.k === 'visit' && x.w === Math.max(0, ...B.R.news.filter(y => y.k === 'visit').map(y => y.w)) && B.byId.has(x.id)).sort(byRank(B));
  return `${head(B, 'visits')}<p class="muted rx-note">Recruits start visiting once they're down to five schools, always on a home weekend. A visit nearly always helps, more so when the home team wins the series.</p>
    ${next.length ? `<section class="card rx-week">${h2('Next weekend', B.when(next[0].w))}<div class="rx-two">${next.map(visitRow).join('')}</div></section>` : ''}${past.length ? `<section class="card rx-week">${h2('Last visits', B.when(past[0].w))}<div class="rx-two">${past.map(x => newsRow(B, x)).join('')}</div></section>` : ''}${next.length || past.length ? '' : '<div class="empty">No visits yet. They start a few weeks into the season.</div>'}`;
}
function teamPageView(B, name) {
  const names = Object.keys(B.s.teams).sort((a, b) => a.localeCompare(b)), all = classes(B), t = names.includes(name) ? name : names.includes(ui.team) ? ui.team : all[0].school; ui.team = t;
  const x = all.find(c => c.school === t) || { list: [], spots: [], rank: '–' }, have = [...x.list], open = []; for (const pos of x.spots) { const i = have.findIndex(p => p.pos === pos); if (i >= 0) have.splice(i, 1); else open.push(pos); }
  const mine = [...x.list].sort((a, b) => a.nat - b.nat), chase = B.signing ? [] : B.pool.filter(p => !B.to(p.id)).map(p => { const l = B.list(p.id), i = l.findIndex(y => y[0] === t); return i < 0 || i > 2 ? null : { p, i, v: l[i][1] }; }).filter(Boolean), leads = chase.filter(c => c.i === 0), hunt = chase.filter(c => c.i > 0 && c.v >= 10);
  const row = c => `<div class="rx-news"><span class="rx-n">${c.p.nat}</span><div class="rx-grow"><div>${link(c.p)}</div><small>${stars(c.p.stars)} ${c.p.pos} · ${esc(c.p.home)}</small></div><strong class="rx-pct">${c.v}%</strong></div>`;
  return `${head(B, 'team')}<label class="field rx-pickteam">Team <select id="rx-team">${names.map(n => `<option ${n === t ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <section class="rx-big rx-teamhead" style="${teamBlock(t)}"><div><div class="rx-when">Class of ${B.R.year}</div><h2>${esc(t)}</h2><div class="rx-facts"><span>No. ${x.rank} class</span><span>${x.list.length} of ${Math.max(x.spots.length, x.list.length)} spots filled</span>${open.length && !B.signing ? `<span>Still needs ${open.join(', ')}</span>` : ''}</div></div><a class="rx-golink" href="${teamHref(t)}">Team page</a></section>
    <div class="rx-cols"><section class="card">${h2(B.signing ? 'Signed' : 'Committed', String(mine.length))}${mine.map(p => `<div class="rx-news"><span class="rx-n">${p.nat}</span><div class="rx-grow"><div>${link(p)}</div><small>${stars(p.stars)} ${p.pos} · ${esc(p.home)}</small></div><span class="rx-pct">${overall(p)}<small> now, ${ceilingText(p)}</small></span></div>`).join('') || '<p class="muted">Nobody yet.</p>'}</section>
    ${B.signing ? '' : `<section class="card">${h2('In the lead', String(leads.length))}${leads.slice(0, 12).map(row).join('') || '<p class="muted">Nobody right now.</p>'}</section><section class="card">${h2('In the hunt', String(hunt.length))}${hunt.slice(0, 12).map(row).join('') || '<p class="muted">Nobody right now.</p>'}</section>`}</div>`;
}

// ---------- seasons that are over ----------

function pastPage(s) {
  const L = ctx.league, next = L.seasons[s.year + 1], R = s.recruits, y = s.year + 1; let top = R?.top;
  if (!top && next?.recruiting?.signees) { const ix = playerIndex(next); top = Object.entries(next.recruiting.signees).flatMap(([t, l]) => l.map(id => ({ id, t, p: ix.get(id)?.p }))).filter(x => x.p?.nat && x.p.stars > 1).map(({ id, t, p }) => ({ id, name: p.name, pos: p.pos, home: p.home, nat: p.nat, stars: p.stars, to: t })).sort((a, b) => a.nat - b.nat).slice(0, 100); }
  if (!top?.length) {
    app.innerHTML = `<div class="rx-head"><h1>Recruiting</h1></div><div class="empty">${L.draft && s.year === L.currentYear ? `The class of ${y} was already being signed when recruiting moved into the season. You'll find it on <a href="#/offseason">Signing Day</a> in the offseason. The class of ${y + 1} gets a full season of recruiting, starting when you start ${y}.` : `No recruiting was kept for ${s.year}.`}</div>`; return;
  }
  const cls = Object.entries(next?.recruiting?.classes || {}).sort((a, b) => a[1].rank - b[1].rank), ix = next ? playerIndex(next) : new Map();
  const row = p => `<div class="rx-row"><span class="rx-n">${p.nat}</span><div class="rx-who"><span>${ix.has(p.id) ? `<a class="rx-name" href="${playerHref(p.id)}">${esc(p.name)}</a>` : `<b>${esc(p.name)}</b>`} ${stars(p.stars)}</span><small><b>${p.pos}</b> · ${esc(p.home || '')}</small></div><span class="rx-num">${p.ovr ?? ''}</span><span class="rx-num rx-ceil">${p.pot ?? ''}</span>${p.to ? `<span class="rx-pick" style="${teamBlock(p.to)}">${logo(p.to, 24)}<b>${esc(p.to)}</b><small>${p.from ? 'Flipped' : p.w ? weekName(p.w, s).replace('Conf. Tournaments', 'Conf.').replace(/^Week /, 'Wk ') : 'Signed'}</small></span>` : '<span class="muted">Did not sign</span>'}</div>`;
  app.innerHTML = `<div class="rx-head"><h1>Recruiting</h1><span class="muted">Class of ${y}, signed</span></div><div class="rx-main"><section>${h2('Top recruits', 'As the scouts had them')}<div class="rx-table"><div class="rx-row rx-th"><span></span><span>Recruit</span><span>Then</span><span>Ceiling</span><span>Signed with</span></div>${top.map(row).join('')}</div></section>
    <aside><section class="card">${h2('Class rankings', 'Final')}${cls.slice(0, 25).map(([t, c]) => `<a class="rx-cls" href="${teamHref(t)}"><span class="rx-n">${c.rank}</span>${logo(t, 30)}<span class="rx-grow"><b>${esc(t)}</b><small>${pl(c.size, 'signee')}${c.top ? `, ${pl(c.top, 'four- or five-star')}` : ''}</small></span></a>`).join('')}</section></aside></div>`;
}

// ---------- one recruit ----------

function chart(B, p) {
  const c = B.card(p.id), h = c.h || []; if (h.length < 3) return '';
  const now = (B.to(p.id) ? h[h.length - 2] : h[h.length - 1]) || [], ids = [...new Set([...(h[h.length - 1] || []).map(x => x[0]), ...now.map(x => x[0])])].filter(i => B.s.teams[B.R.schools[i]]).slice(0, 5); if (!ids.length) return '';
  const at = (i, w) => h[w]?.find(x => x[0] === i)?.[1] ?? null, X = w => 54 + (w * 596) / (h.length - 1), Y = v => 262 - v * 2.36, end = h.length - 1;
  let last = -99; const ends = ids.map(i => [i, at(i, end)]).filter(([, v]) => v !== null).sort((a, b) => b[1] - a[1]).map(([i, v]) => { const y = Math.max(Y(v) + 5, last + 18); last = y; return `<text class="k" x="664" y="${y}">${esc(teamInfo(B.R.schools[i]).abbr || B.R.schools[i])} ${v}%</text>`; }).join('');
  const line = (i, k) => { const col = esc(teamBg(B.R.schools[i])); let d = '', up = true; for (let w = 0; w <= end; w++) { const v = at(i, w); if (v === null) { up = true; continue; } d += `${up ? 'M' : 'L'}${X(w).toFixed(1)} ${Y(v).toFixed(1)}`; up = false; } return `<path d="${d}" fill="none" stroke="${col}" stroke-width="${k ? 3.5 : 6}" class="ln"/>${h.map((_, w) => (at(i, w) === null ? '' : `<path class="pt" d="M${X(w)} ${Y(at(i, w)) - 6}l6 6-6 6-6-6Z" fill="${col}"/>`)).join('')}`; };
  const step = Math.ceil(h.length / 8), wk = w => (w === 0 ? 'Pre' : w <= regWeeksOf(B.s) ? `Wk ${w}` : 'Post');
  return `<section class="card">${h2('Where he is leaning', 'Week by week')}<svg class="rx-chart" viewBox="0 0 760 292" role="img" aria-label="His odds by week">${[0, 25, 50, 75, 100].map(v => `<path class="g" d="M54 ${Y(v)}H650"/><text x="44" y="${Y(v) + 5}" text-anchor="end">${v}%</text>`).join('')}${ids.map((i, k) => [i, k]).reverse().map(([i, k]) => line(i, k)).join('')}${ends}${ids.filter(i => at(i, end) === null).slice(0, 2).map(i => { let w = end; while (w > 0 && at(i, w) === null) w--; return `<text class="k" x="${X(w)}" y="${Y(at(i, w)) + 24}" text-anchor="middle">${esc(teamInfo(B.R.schools[i]).abbr || B.R.schools[i])}</text>`; }).join('')}${h.map((_, w) => (w % step === 0 || w === end ? (w === end && end % step && end % step < step / 2 + 1 ? '' : `<text x="${X(w)}" y="286" text-anchor="middle">${wk(w)}</text>`) : '')).join('')}</svg></section>`;
}
export function renderRecruit(id) {
  const L = ctx.league, years = Object.keys(L.seasons).map(Number).sort((a, b) => b - a), cur = L.seasons[L.currentYear];
  // Signed and on a roster: he has a player page now.
  if (years.some(y => playerIndex(L.seasons[y]).has(id))) { location.replace(playerHref(id)); return; }
  if (L.viewYear !== L.currentYear) L.viewYear = L.currentYear;
  const B = board(), p = B.byId.get(id);
  if (!B.R?.pool || !p) { app.innerHTML = '<div class="empty">That recruit isn\'t in this year\'s class. <a href="#/recruiting">Recruiting</a></div>'; return; }
  const c = B.card(id), to = B.to(id), l = B.list(id), w = wants(id), recs = records(cur), same = B.pool.filter(q => q.pos === p.pos), near = B.pool.filter(q => stateOf(q) === stateOf(p)), lead = to || l[0]?.[0];
  const stat = (n, t) => `<div><dt>${t}</dt><dd>${n}</dd></div>`, rate = (t, v) => `<div class="rx-rate"><svg viewBox="0 0 80 80" role="img" aria-label="${t} ${v}"><path d="M40 4 76 40 40 76 4 40Z"/><text x="40" y="${String(v).length > 3 ? 46 : 49}" text-anchor="middle"${String(v).length > 3 ? ' class="sm"' : ''}>${v}</text></svg><span>${t}</span></div>`;
  const spots = s => { const x = classesSoFar(cur).find(y => y.school === s); return x ? Math.max(0, x.spots.filter(k => k === p.pos).length - x.list.filter(q => q.pos === p.pos).length) : 0; };
  const row = ([t, v]) => { const i = B.R.schools.indexOf(t), far = tripHome(p.home, cityPoint(cur.teams[t].city)), been = B.R.news.find(x => x.id === id && x.k === 'visit' && x.s === i), r = recs[t], k = spots(t); const place = p.country && p.country !== 'CAN' ? 'From overseas' : far < 15 ? 'In his hometown' : `${Math.round(far / 10) * 10 >= 1000 ? (Math.round(far / 10) * 10).toLocaleString('en-US') : Math.max(10, Math.round(far / 10) * 10)} miles from home`;
    return `<div class="rx-sch">${logo(t, 40)}<span class="rx-grow"><a class="rx-name" href="${teamPage(t)}">${esc(t)}</a><small>${r && r.w + r.l ? `${r.w}-${r.l} this season` : 'Season not started'}</small></span><span><span>${place}</span><small>${k ? `${pl(k, `spot`)} open at ${p.pos === 'P' ? 'pitcher' : POS[p.pos].toLowerCase()}` : 'No spot open now'}</small></span><span>${been ? `Visited ${B.when(been.w)}` : c.v?.[0] === i && B.s.phase !== 'complete' ? `Visits ${B.when(c.v[1])}` : 'No visit yet'}</span><strong>${v}%</strong></div>`; };
  const SAY = { commit: x => `Commits to ${x.t}`, flip: x => `Flips from ${B.R.schools[x.from]} to ${x.t}`, open: x => (x.full ? `No spot left at ${x.t}` : `Backs out at ${x.t}`), call: x => `Sent to ${x.t} by you`, lead: x => `${x.t} takes the lead`, visit: x => `Visited ${x.t}`, cut: x => `Down to ${word(x.n)} schools` };
  const story = [...(B.signing && to ? [{ w: 99, t: to, txt: B.how[id]?.flip ? `Flips from ${B.how[id].flip} and signs with ${to}` : `Signs with ${to}`, when: 'Signing Day' }] : []), ...B.R.news.filter(x => x.id === id).map(x => ({ ...x, t: B.R.schools[x.s] })).reverse().map(x => ({ t: x.k === 'cut' ? null : x.t, txt: SAY[x.k](x), when: B.when(x.w) })), { t: null, txt: `Ranked No. ${p.nat} in the class`, when: 'Preseason' }];
  const canCall = cur.phase !== 'complete', rooms = canCall ? roomFor(cur, p).sort((a, b) => a.localeCompare(b)) : [];
  app.innerHTML = `<section class="rx-prof" style="border-bottom-color:${lead ? esc(teamBg(lead)) : 'var(--optic)'}"><div><div class="rx-kick">Class of ${B.R.year} recruit</div><h1>${esc(p.name)}</h1><div class="rx-facts">${stars(p.stars)}<span>${POS[p.pos]}${p.alt?.length ? `, also ${p.alt.join(', ')}` : ''}</span><span>Bats ${p.bats}, throws ${p.throws}</span><span>${esc(p.home)}</span></div><dl class="rx-stats">${stat(p.nat, 'in the class')}${stat(same.indexOf(p) + 1, `at ${POS[p.pos].toLowerCase()}`)}${stat(near.indexOf(p) + 1, `from ${esc(stateOf(p))}`)}</dl></div><div class="rx-rates">${rate('Now', overall(p))}${rate('Ceiling', ceilingText(p))}</div></section>
    ${to ? `<a class="rx-big rx-done" style="${teamBlock(to)}" href="${teamPage(to)}"><div><div class="rx-when">${B.signing ? 'Signed' : c.f ? 'Your call' : `Committed, ${B.when(c.cw)}`}</div><h2>${esc(to)}</h2></div>${logo(to, 64)}</a>` : ''}
    <div class="rx-main"><div class="rx-stack">${chart(B, p)}${!to && l.length ? `<section>${h2(!c.n ? 'Early favorites' : c.n === 2 ? 'His final two' : `His top ${word(l.length)}`)}${l.map(row).join('')}</section>` : ''}${!to && !l.length ? '<div class="empty">No school has a spot for him right now. He\'ll look again when one opens up.</div>' : ''}</div>
    <aside class="rx-stack"><section class="card">${h2('His recruitment')}${story.map(x => `<div class="rx-step">${dia(x.t ? teamBg(x.t) : 'currentColor', true)}<div><b>${esc(x.txt)}</b><small>${esc(x.when)}</small></div></div>`).join('')}</section>
      <section class="card">${h2('What matters to him')}${Object.entries(WANTS).map(([k, t]) => [t, wantLevel(w[k])]).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<div class="rx-want"><span>${t}</span><span role="img" aria-label="${n} of 5">${Array.from({ length: 5 }, (_, i) => dia('currentColor', i < n)).join('')}</span></div>`).join('')}</section>
      <section class="card">${h2('Commissioner')}${canCall ? `<label class="field">Send him to a school<select id="rx-send"><option value="">His choice</option>${[...new Set([...(c.f && to ? [to] : []), ...rooms])].map(t => `<option ${c.f && to === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label><p class="small muted">Only schools with a spot open at ${POS[p.pos].toLowerCase()} are listed.</p>` : '<p class="muted">You can still send him anywhere on <a href="#/offseason">Signing Day</a> in the offseason.</p>'}</section></aside></div>`;
  if ($('#rx-send')) $('#rx-send').onchange = e => { const t = e.target.value; sendRecruit(cur, id, t); changed({ progress: false }); toast(t ? `${p.name} is going to ${t}.` : `${p.name} decides for himself again.`); };
}

// ---------- drawing ----------

export function renderRecruiting(arg = '') {
  const s = S(), [tab, ...rest] = arg.split('/'), name = rest.join('/');
  if (!s.recruits?.pool) return pastPage(s);
  const B = board(), on = TABS[tab] ? tab : '';
  app.innerHTML = `<div class="rx">${on === 'top' ? topPage(B) : on === 'classes' ? classPage(B) : on === 'commits' ? commitPage(B) : on === 'visits' ? visitPage(B) : on === 'team' ? teamPageView(B, name) : home(B)}</div>`;
  const again = () => renderRecruiting(arg);
  $$('[data-base]').forEach(b => (b.onclick = () => { ui.base = b.dataset.base; again(); $(`[data-base="${ui.base}"]`)?.focus({ preventScroll: true }); }));
  $$('[data-f]').forEach(b => (b.onclick = () => { ui[b.dataset.f] = b.dataset.v; ui.show = 50; again(); $(`[data-f="${b.dataset.f}"][data-v="${b.dataset.v}"]`)?.focus({ preventScroll: true }); }));
  $$('[data-sel]').forEach(x => (x.onchange = () => { ui[x.dataset.sel] = x.value; ui.show = 50; again(); }));
  if ($('#rx-more')) $('#rx-more').onclick = () => { ui.show += 50; again(); };
  if ($('#rx-weeks')) $('#rx-weeks').onclick = () => { ui.weeks += 4; again(); };
  if ($('#rx-team')) $('#rx-team').onchange = e => { location.hash = teamPage(e.target.value); };
}
