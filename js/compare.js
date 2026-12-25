// Team résumés side by side: head to head, common opponents, the numbers the
// committee weighs, key wins and losses. Used on the Selection tab.

import { ctx, S, modal, $, $$, esc, teamInfo, teamHref, logoImg, readableOn, openGame } from './ui.js?v=20261224232433';
import { isFinal, winnerOf, rating, quadrants, records, indexName } from './standings.js?v=20261224232433';
import { COMMITTEE_TIERS, committeeSheet, compareTeams } from './postseason.js?v=20261224232433';

export const MAX_TEAMS = 4;
// Below this width there's no room beside the list, so it opens in a pop-up.
export const sideBySide = () => window.innerWidth > 1100;

// Everything the cards need for one season, worked out once per page.
// `field` is the tournament field (a Set of schools).
export function resumes(s, field) {
  const r = rating(s), Q = quadrants(s, r), recs = records(s), sheet = committeeSheet(s), games = {};
  for (const g of s.games) if (isFinal(g)) for (const t of [g.home, g.away]) {
    const home = t === g.home, opp = home ? g.away : g.home;
    (games[t] ||= []).push({ id: g.id, opp, us: home ? g.homeR : g.awayR, them: home ? g.awayR : g.homeR, won: winnerOf(g) === t, at: g.neutral ? 'vs. ' : home ? '' : 'at ', week: g.week, order: g.order });
  }
  for (const l of Object.values(games)) l.sort((a, b) => a.week - b.week || a.order - b.order || a.id - b.id);
  const wl = l => ({ w: l.filter(x => x.won).length, l: l.filter(x => !x.won).length });
  // One line per opponent, with how many times it happened.
  const three = l => { const m = new Map(); for (const x of l) if (m.has(x.opp)) m.get(x.opp).n++; else m.set(x.opp, { ...x, n: 1 }); return [...m.values()].slice(0, 3); };
  const rank = t => r[t]?.rank ?? 999, memo = {};
  const of = t => (memo[t] ||= (() => {
    const l = games[t] || [];
    return { rec: recs[t], rank: rank(t), sos: r[t]?.sosRank ?? 999, q: Q[t].rec, field: wl(l.filter(x => field.has(x.opp))), last: wl(l.slice(-10)),
      wins: three(l.filter(x => x.won).sort((a, b) => rank(a.opp) - rank(b.opp))), losses: three(l.filter(x => !x.won).sort((a, b) => rank(b.opp) - rank(a.opp))) };
  })());
  const versus = (a, b) => {
    const h = (games[a] || []).filter(x => x.opp === b), mine = new Set((games[a] || []).map(x => x.opp)), both = new Set((games[b] || []).map(x => x.opp).filter(o => mine.has(o)));
    return { games: h, ...wl(h), common: both.size, crec: wl((games[a] || []).filter(x => both.has(x.opp))) };
  };
  return { of, versus, sheet, rank };
}

// The committee's pick between two teams, in words.
export function committeeSays(R, a, b) {
  const c = compareTeams(R.sheet, a, b), IX = indexName(S());
  const why = c.won.map(k => (k === 'rpi' ? IX : COMMITTEE_TIERS.flatMap(x => x.items).find(([kk]) => kk === k)?.[1] || k)).join(', ');
  return { better: c.better, worse: c.worse, why: c.tier ? `Tier ${c.tier}: ${why}` : IX };
}

const dia = x => `<button type="button" class="cp-dia${x.won ? ' won' : ''}" data-cg="${x.id}" title="${x.won ? 'Won' : 'Lost'} ${x.us}-${x.them}, week ${x.week}" aria-label="${x.won ? 'Won' : 'Lost'} ${x.us}-${x.them}, open the box score"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.500 18.500 10 10 18.500 1.500 10Z"/></svg></button>`;
const line = (x, R) => `<button type="button" class="cp-game" data-cg="${x.id}"><span class="muted">#${R.rank(x.opp)}</span><span>${x.at}${esc(x.opp)}${x.n > 1 ? ` (${x.n})` : ''}</span><b>${x.us}-${x.them}</b></button>`;
const r2 = x => `${x.w}-${x.l}`, pct = x => (x.w + x.l ? x.w / (x.w + x.l) : -1);

// The cards for up to four teams. `status(team)` is the line under the name;
// `held` are the ones that can be closed.
export function compareCards(R, teams, { status = () => '', held = [] } = {}) {
  const s = S(), IX = indexName(s);
  const STATS = [[IX, x => x.rank, x => -x.rank], ['SOS', x => `#${x.sos}`, x => -x.sos], ...[0, 1, 2, 3].map(i => [`Q${i + 1}`, x => r2(x.q[i]), x => (i < 2 ? x.q[i].w : -x.q[i].l)]), ['vs. field', x => r2(x.field), x => pct(x.field)], ['Last 10', x => r2(x.last), x => x.last.w]];
  const best = STATS.map(([, , v]) => { const l = teams.map(t => v(R.of(t))), m = Math.max(...l); return teams.length > 1 && l.some(x => x !== m) ? m : null; });
  const card = t => {
    const x = R.of(t), tm = s.teams[t] || teamInfo(t), others = teams.filter(o => o !== t);
    return `<article class="cp-card"><header style="background:${esc(tm.color)};color:${esc(readableOn(tm.color))}"><span class="cp-logo">${logoImg(tm, 30)}</span><div><a href="${teamHref(t)}">${esc(t)}</a><small>${r2(x.rec)} (${x.rec.cw}-${x.rec.cl}) ${esc(tm.conference)}</small><small>${esc(status(t))}</small></div>${held.includes(t) ? `<button type="button" class="cp-x" data-cdrop="${esc(t)}" aria-label="Remove ${esc(t)}">✕</button>` : ''}</header>
      ${others.length ? `<div class="cp-h2h"><h4>Head to head</h4>${others.map(o => { const v = R.versus(t, o); return `<div><span>${esc(others.length > 1 ? teamInfo(o).abbr : o)}</span> <b>${v.games.length ? r2(v) : 'No games'}</b> <span class="cp-dias">${v.games.map(dia).join('')}</span><small>${v.common ? `${r2(v.crec)} in games with ${v.common} common opponent${v.common === 1 ? '' : 's'}` : 'No common opponents'}</small></div>`; }).join('')}</div>` : ''}
      <div class="cp-stats">${STATS.map(([l, show, v], i) => `<div class="${best[i] !== null && v(x) === best[i] ? 'best' : ''}"><b>${show(x)}</b><small>${l}</small></div>`).join('')}</div>
      <div class="cp-lists"><div><h4>Key wins</h4>${x.wins.map(w => line(w, R)).join('') || '<span class="muted small">None</span>'}</div><div><h4>Key losses</h4>${x.losses.map(w => line(w, R)).join('') || '<span class="muted small">None</span>'}</div></div></article>`;
  };
  const pairs = teams.flatMap((a, i) => teams.slice(i + 1).map(b => committeeSays(R, a, b)));
  return `<div class="cp-cards n${teams.length}">${teams.map(card).join('')}</div>${pairs.length ? `<div class="cp-says"><h4>The committee</h4>${pairs.map(p => `<div><b>${esc(p.better)}</b> over ${esc(p.worse)} <span>(${esc(p.why)})</span></div>`).join('')}</div>` : ''}`;
}

// A comparison that stays on the page and follows a list of teams. Pointing at
// a team shows him next to his neighbor; clicking holds him there (up to
// four), and with one team held, pointing at another compares the two.
// `state` = { held: [], hover } is kept by the page.
export function comparePanel({ el, state, R, order, status }) {
  const shown = () => {
    const l = order(), held = state.held.filter(t => l.includes(t)); state.held = held;
    if (held.length > 1) return held;
    const lead = held[0] || (l.includes(state.hover) ? state.hover : l[0]);
    if (held[0] && state.hover && state.hover !== held[0] && l.includes(state.hover)) return [held[0], state.hover];
    const i = l.indexOf(lead), mate = !held.length && !state.hover && l.includes(state.mate) && state.mate !== lead ? state.mate : l[i + 1] ?? l[i - 1];
    return mate ? [lead, mate] : [lead];
  };
  const box = () => (sideBySide() ? el : $('.cp-pop', modal));
  const draw = () => {
    const at = box(), teams = shown(), l = order(); if (!at) return teams;
    const i = l.indexOf(teams[0]), next = teams.length < MAX_TEAMS ? l.filter(t => !teams.includes(t)).sort((a, b) => Math.abs(l.indexOf(a) - i) - Math.abs(l.indexOf(b) - i))[0] : null;
    const y = at.scrollTop;
    at.innerHTML = `<div class="cp-bar"><h2>Compare</h2><span class="spacer"></span>${next ? `<button type="button" class="btn sm primary" data-cadd="${esc(next)}">+ Add ${esc(next)}</button><label class="cp-any"><span class="sr-only">Add another team</span><select data-cany><option value="">Add any team</option>${[...l].filter(t => !teams.includes(t)).sort().map(t => `<option>${esc(t)}</option>`).join('')}</select></label>` : ''}${state.held.length ? '<button type="button" class="btn sm" data-cclear>Clear</button>' : ''}</div>${compareCards(R, teams, { status, held: teams.length > 1 ? teams : [] })}`;
    at.scrollTop = y;
    const hold = list => { state.held = list; state.hover = null; draw(); };
    $$('[data-cadd]', at).forEach(b => (b.onclick = () => hold([...teams, b.dataset.cadd])));
    $$('[data-cany]', at).forEach(x => (x.onchange = () => x.value && hold([...teams, x.value])));
    $$('[data-cdrop]', at).forEach(b => (b.onclick = () => hold(teams.filter(t => t !== b.dataset.cdrop))));
    $$('[data-cclear]', at).forEach(b => (b.onclick = () => hold([])));
    $$('[data-cg]', at).forEach(b => (b.onclick = () => openGame(Number(b.dataset.cg))));
    state.onshow?.(teams, state.held);
    return teams;
  };
  const popup = () => {
    modal.innerHTML = `<div class="modal-head"><h2>Side by side</h2><button class="btn ghost" data-x aria-label="Close">✕</button></div><div class="modal-body cp-pop"></div>`;
    modal.classList.add('cp-modal'); $('[data-x]', modal).onclick = () => modal.close();
    modal.onclose = () => { modal.classList.remove('cp-modal'); state.held = []; state.onshow?.([], []); };
    draw(); if (!modal.open) modal.showModal();
  };
  return {
    draw,
    hover(t) { if (state.held.length > 1 || state.hover === t || !sideBySide()) return; state.hover = t; draw(); },
    click(t) {
      if (!sideBySide()) { state.held = [t]; state.hover = null; return popup(); }
      state.held = state.held.includes(t) ? state.held.filter(x => x !== t) : state.held.length < MAX_TEAMS ? [...state.held, t] : [...state.held.slice(0, MAX_TEAMS - 1), t];
      state.hover = null; draw();
    },
  };
}
