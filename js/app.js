// App shell: loading the dynasty, the top bar, and page routing.

import { loadLeague, saveLeague } from './store.js?v=20261226002821';
import { loadLogoTable } from './logos.js?v=20261226002821';
import { newLeague, afterChange, migrateLeague, syncRecruits } from './league.js?v=20261226002821';
import { ctx, app, cache, persist, esc } from './ui.js?v=20261226002821';
import { renderHome, renderSchedule, renderStandings, renderRankings, renderPostseason, resetSeasonUi } from './views-season.js?v=20261226002821';
import { renderRecruiting, renderRecruit } from './views-recruiting.js?v=20261226002821';
import { bindSearch } from './search.js?v=20261226002821';
import { renderRecords } from './views-records.js?v=20261226002821';
import { renderAwards } from './views-awards.js?v=20261226002821';
import { renderBrackets } from './views-brackets.js?v=20261226002821';
import { renderStats, renderPlayer, statTabs } from './views-players.js?v=20261226002821';
import { renderTeams, renderTeamPage, renderConferences, renderConferencePage, renderHistory, renderSettings, renderOffseason, renderCoaches, renderCoachPage } from './views-league.js?v=20261226002821';

const VIEWS = { home: 'Home', schedule: 'Schedule', standings: 'Standings', rankings: 'Rankings', recruiting: 'Recruiting', postseason: 'Postseason', offseason: 'Offseason', teams: 'Teams', stats: 'Stats', conferences: 'Conferences', history: 'History', coaches: 'Coaches', records: 'Records', settings: 'Settings' };
// One tab on the top bar with the rest in a menu under it.
const MENU = { history: ['Season history', 'Champions and past seasons'], records: ['Records', 'Teams, players and polls'], coaches: ['Coaches', 'Careers and available coaches'] };
const SUBVIEWS = { team: 'teams', conference: 'conferences', coach: 'coaches', player: 'stats', awards: 'stats', brackets: 'conferences', recruit: 'recruiting' };
const RENDER = {
  home: renderHome, schedule: renderSchedule, standings: () => renderStandings(routeArg()), rankings: renderRankings, postseason: () => renderPostseason(routeArg()),
  offseason: renderOffseason, teams: renderTeams, coaches: renderCoaches, conferences: renderConferences, history: renderHistory, records: () => renderRecords(routeArg()), settings: renderSettings,
  brackets: renderBrackets, awards: () => renderAwards(routeArg(), statTabs('awards')), stats: renderStats, player: () => renderPlayer(routeArg()),
  recruiting: () => renderRecruiting(routeArg()), recruit: () => renderRecruit(routeArg()),
  team: () => renderTeamPage(routeArg()), coach: () => renderCoachPage(routeArg()), conference: () => renderConferencePage(routeArg()),
};

function currentView() { const v = location.hash.replace(/^#\/?/, '').split('/')[0]; return VIEWS[v] || SUBVIEWS[v] ? v : 'home'; }
function routeArg() { return decodeURIComponent(location.hash.replace(/^#\/?/, '').split('/').slice(1).join('/')); }

// The History menu: opens on hover with a mouse, or with a click, a tap or the
// keyboard. It hangs outside the nav, which scrolls sideways on a phone.
const menuOn = v => MENU[v] ? v : SUBVIEWS[v] && MENU[SUBVIEWS[v]] ? SUBVIEWS[v] : null;
const menuButton = v => `<button type="button" id="nav-more" class="${menuOn(v) ? 'active' : ''}" aria-haspopup="true" aria-expanded="false" aria-controls="nav-menu">History<svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4"/></svg></button>`;
let menuPinned = false, menuTimer = 0;
function bindMenu(v) {
  const btn = document.getElementById('nav-more'), menu = document.getElementById('nav-menu');
  menu.innerHTML = Object.entries(MENU).map(([k, [label, note]]) => `<a href="#/${k}" class="${menuOn(v) === k ? 'active' : ''}"><b>${label}</b><small>${note}</small></a>`).join('');
  const close = () => { clearTimeout(menuTimer); menuPinned = false; menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  const open = () => { clearTimeout(menuTimer); const r = btn.getBoundingClientRect(); menu.hidden = false; menu.style.top = `${r.bottom + 4}px`; menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`; btn.setAttribute('aria-expanded', 'true'); };
  const later = e => { if (e.pointerType === 'mouse' && !menuPinned) { clearTimeout(menuTimer); menuTimer = setTimeout(close, 180); } };
  close();
  btn.onpointerenter = e => { if (e.pointerType === 'mouse') open(); }; btn.onpointerleave = later;
  menu.onpointerenter = () => clearTimeout(menuTimer); menu.onpointerleave = later;
  btn.onclick = () => { if (!menu.hidden && menuPinned) close(); else { open(); menuPinned = true; } };
  btn.onkeydown = e => { if (e.key === 'ArrowDown') { e.preventDefault(); open(); menuPinned = true; menu.querySelector('a').focus(); } else if (e.key === 'Escape') close(); };
  menu.onkeydown = e => { const l = [...menu.querySelectorAll('a')], i = l.indexOf(document.activeElement); if (e.key === 'Escape') { close(); btn.focus(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); } };
  menu.onclick = close; closeMenu = close;
}
let closeMenu = () => {};
document.addEventListener('pointerdown', e => { if (!e.target.closest?.('#nav-menu, #nav-more')) closeMenu(); });
document.addEventListener('focusin', e => { if (!e.target.closest?.('#nav-menu, #nav-more')) closeMenu(); });
window.addEventListener('scroll', () => closeMenu(), { passive: true, capture: true });

function renderChrome() {
  const L = ctx.league;
  document.getElementById('league-name').textContent = L.name;
  document.title = L.name;
  const v = currentView();
  const offOpen = L.seasons[L.currentYear].phase === 'complete';
  document.getElementById('nav').innerHTML = Object.entries(VIEWS).filter(([k]) => k !== 'offseason' || offOpen || v === 'offseason').filter(([k]) => !MENU[k] || k === 'history').map(([k, label]) => (k === 'history' ? menuButton(v) : `<a href="#/${k}" class="${k === v || SUBVIEWS[v] === k ? 'active' : ''}">${label}</a>`)).join('');
  bindMenu(v);
  const years = Object.keys(L.seasons).map(Number).sort((a, b) => b - a);
  const picker = document.getElementById('season-picker');
  picker.innerHTML = `<select aria-label="Season">${years.map(y => `<option value="${y}" ${y === L.viewYear ? 'selected' : ''}>${y}${y === L.currentYear ? '' : ' (past)'}</option>`).join('')}</select>`;
  picker.querySelector('select').onchange = e => { L.viewYear = Number(e.target.value); resetSeasonUi(); persist(); render(); };
}

export function render() {
  cache.reset();
  renderChrome();
  try { RENDER[currentView()](); }
  catch (e) { console.error(e); app.innerHTML = `<div class="empty">Something went wrong drawing this page: ${esc(e.message)}</div>`; }
}

// ---------- the Back button ----------
// Every page visited in the app is numbered in the browser's own history, so
// Back always goes to the last page here and never leaves the app. Going back
// returns to the same place on the page.
let here = 0, lastView = null;
const spots = {}; // page number -> scroll position
const backBtn = document.getElementById('back');
const markPage = () => { backBtn.disabled = here === 0; };
backBtn.onclick = () => { if (here > 0) history.back(); };
window.addEventListener('scroll', () => { spots[here] = window.scrollY; }, { passive: true });
window.addEventListener('hashchange', () => {
  const at = history.state?.page, returning = at !== undefined;
  if (returning) here = at; else { here++; history.replaceState({ page: here }, ''); }
  markPage();
  const v = currentView(), y = returning ? spots[here] || 0 : null;
  document.getElementById('modal').close?.(); document.getElementById('search')?.close();
  render();
  if (y !== null) window.scrollTo(0, y); else if (v !== lastView) window.scrollTo(0, 0);
  lastView = v;
});

async function boot() {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  if (history.state?.page === undefined) history.replaceState({ page: 0 }, '');
  here = history.state.page; lastView = currentView(); markPage();
  ctx.render = render; bindSearch();
  let league = await loadLeague();
  if (!league || !league.seasons) {
    league = newLeague();
    await saveLeague(league);
  }
  migrateLeague(league);
  if (!league.seasons[league.viewYear]) league.viewYear = league.currentYear;
  ctx.league = league;
  afterChange(league.seasons[league.currentYear]);
  syncRecruits(league);
  render();
  // Logos load in the background; redraw once they're in.
  loadLogoTable().then(() => render());
}

boot().catch(e => {
  console.error(e);
  app.innerHTML = `<div class="empty">The dynasty couldn't load: ${esc(e.message)}. Your saved league hasn't been changed. Try reloading the page.</div>`;
});
