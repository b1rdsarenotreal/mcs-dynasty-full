// Search everything from any page: teams, conferences, coaches and players. The
// magnifying glass in the top bar, or the / key, opens it.

import { ctx, $, $$, esc, teamHref, logoImg, confLogo, confHref } from './ui.js?v=20261228103436';
import { classOf, isTwoWay, overall } from './roster.js?v=20261228103436';
import { playerHref } from './boxscore.js?v=20261228103436';
import { isIndependent } from './standings.js?v=20261228103436';

const plain = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.'’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const SHOW = 6;
let dlg = null, list = [], all = {};

// Everything there is to find. `name` counts most; `more` is what else he can be
// found by (a player's school, a team's mascot); `rank` breaks ties.
function build() {
  const L = ctx.league, years = Object.keys(L.seasons).map(Number).sort((a, b) => b - a), out = [], add = x => out.push({ ...x, n: plain(x.name), m: plain(`${x.name} ${x.more}`) });
  const now = L.draft?.teams || L.seasons[L.currentYear].teams, seen = new Set(), at = {};
  for (const [src, y] of [[now, null], ...years.map(y => [L.seasons[y].teams, y])]) for (const t of Object.values(src)) {
    if (seen.has(t.school)) continue; seen.add(t.school);
    add({ kind: 'Teams', name: t.school, more: `${t.mascot} ${t.abbr} ${t.conference} ${t.city}`, sub: [t.mascot, t.conference, y === null ? '' : `last played in ${y}`].filter(Boolean).join(', '), href: teamHref(t.school), icon: logoImg(t, 26), rank: y === null ? 1 : 0 });
  }
  for (const t of Object.values(now)) if (t.coachId) at[t.coachId] = t;
  for (const [c, info] of Object.entries(L.conferences || {})) { const n = Object.values(now).filter(t => t.conference === c).length; if (!isIndependent(c) || n) add({ kind: 'Conferences', name: c, more: info.abbr || '', sub: `${n} team${n === 1 ? '' : 's'}`, href: confHref(c), icon: confLogo(c, 26), rank: n }); }
  for (const c of Object.values(L.coaches || {})) { const t = at[c.id]; add({ kind: 'Coaches', name: c.name, more: `${t?.school || ''} coach`, sub: t ? `Head coach, ${t.school}` : 'Available', href: `#/coach/${encodeURIComponent(c.id)}`, icon: t ? logoImg(t, 26) : '', rank: t ? 1 : 0 }); }
  for (const t of Object.values(now)) for (const [k, w] of [['p', 'Pitching coach'], ['h', 'Hitting coach']]) { const x = t.aides?.[k]; if (x) add({ kind: 'Coaches', name: x.name, more: `${t.school} assistant ${w}`, sub: `${w}, ${t.school}`, href: teamHref(t.school), icon: logoImg(t, 24), rank: 0 }); }
  const had = new Set();
  for (const y of years) { const s = L.seasons[y]; for (const [school, ros] of Object.entries(s.rosters || {})) for (const p of ros.players) {
    if (had.has(p.id)) continue; had.add(p.id);
    const cur = y === L.currentYear;
    add({ kind: 'Players', name: p.name, more: `${school} ${p.pos} ${s.teams[school]?.abbr || ''}`, sub: `${school}, ${classOf(p)} ${isTwoWay(p) ? 'P/DP' : p.pos}${cur ? '' : `, ${y}`}`, href: playerHref(p.id), icon: s.teams[school] ? logoImg(s.teams[school], 26) : '', rank: (cur ? 1000 : (y - 2000) * 2) + overall(p) });
  } }
  // This year's recruits, until they're on a roster.
  const se = L.seasons[L.currentYear];
  for (const p of se.recruits?.pool || []) { const c = se.recruits.cards[p.id], t = c?.c !== undefined ? se.recruits.schools[c.c] : null; add({ kind: 'Recruits', name: p.name, more: `${p.pos} ${p.home} ${t || ''} recruit`, sub: `No. ${p.nat}, ${p.pos}, ${p.home}${t ? `, committed to ${t}` : ''}`, href: `#/recruit/${encodeURIComponent(p.id)}`, icon: `<b class="sr-star">${p.stars}★</b>`, rank: 100 - p.nat / 10 }); }
  return out;
}
// Every word has to be found. A name that starts with what was typed comes
// first, then one with a word that does, then anything else.
function find(q) {
  const words = plain(q).split(' ').filter(Boolean); if (!words.length) return [];
  const whole = words.join(' '), hits = [];
  for (const x of all) {
    if (!words.every(w => x.m.startsWith(w) || x.m.includes(` ${w}`) || (w.length > 2 && x.m.includes(w)))) continue;
    const starts = w => x.n.startsWith(w) || x.n.includes(` ${w}`);
    hits.push([x.n === whole ? 0 : x.n.startsWith(whole) ? 1 : words.every(starts) ? 2 : words.some(starts) ? 3 : 4, x]);
  }
  return hits.sort((a, b) => a[0] - b[0] || b[1].rank - a[1].rank || a[1].name.localeCompare(b[1].name));
}

function draw(more = '') {
  const q = $('#sr-q', dlg).value, hits = find(q), box = $('#sr-list', dlg), kinds = ['Teams', 'Conferences', 'Coaches', 'Players', 'Recruits'];
  // The kind with the best match goes first.
  const best = k => Math.min(...hits.filter(h => h[1].kind === k).map(h => h[0]));
  const groups = kinds.map(k => [k, hits.filter(h => h[1].kind === k).map(h => h[1])]).filter(([, l]) => l.length).sort((a, b) => best(a[0]) - best(b[0]));
  list = [];
  box.innerHTML = !plain(q) ? '<p class="muted sr-hint">Type a name, a school, a mascot or an abbreviation. You can mix them, like a last name and a school.</p>'
    : !groups.length ? '<p class="muted sr-hint">Nothing found. Check the spelling, or try just a last name.</p>'
      : groups.map(([k, l]) => { const n = more === k ? 60 : SHOW;
        return `<h3>${k} <span>${l.length}</span></h3>${l.slice(0, n).map(x => { list.push(x); return `<a class="sr-row" role="option" id="sr-${list.length - 1}" href="${x.href}"><span class="sr-ic">${x.icon}</span><span><b>${esc(x.name)}</b><small>${esc(x.sub)}</small></span></a>`; }).join('')}${l.length > n && more !== k ? `<button type="button" class="btn sm ghost" data-more="${k}">Show more ${k.toLowerCase()}</button>` : ''}`; }).join('');
  $$('.sr-row', box).forEach(a => (a.onclick = () => dlg.close()));
  $$('[data-more]', box).forEach(b => (b.onclick = () => { draw(b.dataset.more); $('#sr-q', dlg).focus(); }));
  pick(list.length ? 0 : -1); if (!more) box.scrollTop = 0;
}
let on = -1;
function pick(i) {
  on = i; $$('.sr-row', dlg).forEach((a, j) => { a.classList.toggle('on', j === i); a.setAttribute('aria-selected', j === i); });
  const q = $('#sr-q', dlg), el = $(`#sr-${i}`, dlg);
  if (el) { q.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({ block: 'nearest' }); } else q.removeAttribute('aria-activedescendant');
}

export function openSearch() {
  if (!ctx.league || dlg?.open || document.querySelector('dialog[open]')) return;
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'search'; dlg.setAttribute('aria-label', 'Search');
    dlg.innerHTML = `<div class="sr-top"><input type="search" id="sr-q" role="combobox" aria-expanded="true" aria-controls="sr-list" aria-label="Search teams, conferences, coaches and players" placeholder="Search teams, conferences, coaches, players" autocomplete="off" spellcheck="false"><button type="button" class="btn ghost" aria-label="Close">✕</button></div><div id="sr-list" role="listbox" aria-label="Results"></div>`;
    document.body.append(dlg);
    $('button', dlg).onclick = () => dlg.close();
    dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
    $('#sr-q', dlg).oninput = () => draw();
    $('#sr-q', dlg).onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.length) pick((on + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length); }
      else if (e.key === 'Escape') { e.preventDefault(); dlg.close(); } // a search box would only clear itself
      else if (e.key === 'Enter' && list[on]) { e.preventDefault(); const h = list[on].href; dlg.close(); location.hash = h; }
    };
  }
  all = build(); $('#sr-q', dlg).value = ''; draw(); dlg.showModal(); $('#sr-q', dlg).focus();
}
export function bindSearch() {
  document.getElementById('search-btn').onclick = openSearch;
  document.addEventListener('keydown', e => { if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input, textarea, select, [contenteditable]')) { e.preventDefault(); openSearch(); } });
}
