// The full box score: batting and pitching for both teams, the notes under
// them, and the play-by-play. Shown in the game window (see js/ui.js).

import { BAT, PIT } from './game.js?v=20261222121820';
import { playerIndex } from './roster.js?v=20261222121820';
import { ipText } from './stats.js?v=20261222121820';
import { esc } from './util.js?v=20261222121820';

export const playerHref = id => `#/player/${encodeURIComponent(id)}`;
const POS_TEXT = { P: 'pitcher', C: 'catcher', '1B': 'first base', '2B': 'second base', '3B': 'third base', SS: 'shortstop', LF: 'left field', CF: 'center field', RF: 'right field', DP: 'designated player' };

export function shortName(name) { const [f, ...l] = name.split(' '); return `${f[0]}. ${l.join(' ')}`; }

export function playerBox(season, g, labels) {
  const B = g.box, ix = playerIndex(season);
  if (!B) return '<div class="bx-sec"><p class="small muted" style="margin:0">No player box score for this game yet. Settings → Simulation can create the missing ones.</p></div>';
  const P = i => ix.get(B.ids[i])?.p, full = i => P(i)?.name || 'Unknown player', nm = i => shortName(full(i));
  const link = i => `<a class="pl-link" href="${playerHref(B.ids[i])}" title="${esc(full(i))}">${esc(nm(i))}</a>`;
  const list = (S, col, label) => { const x = S.bat.filter(b => b[col]); return x.length ? `<span><b>${label}:</b> ${x.map(b => esc(nm(b[0])) + (b[col] > 1 ? ` ${b[col]}` : '')).join(', ')}</span>` : ''; };
  const batting = k => {
    const S = B[k], tot = c => S.bat.reduce((n, b) => n + b[c], 0), cols = [BAT.AB, BAT.R, BAT.H, BAT.RBI, BAT.BB, BAT.K];
    const how = { ph: 'PH', pr: 'PR', ds: '' };
    return `<table class="pbox"><thead><tr><th>Batting</th><th>AB</th><th>R</th><th>H</th><th>RBI</th><th>BB</th><th>K</th></tr></thead><tbody>
      ${S.bat.map(b => `<tr${b[BAT.IN] ? ' class="sub"' : ''}><td>${link(b[0])} <span class="pos">${esc(b[BAT.IN] ? how[b[BAT.IN]] || b[BAT.POS] : b[BAT.POS])}</span></td>${cols.map(c => `<td${c === BAT.H && b[c] ? ' class="hot"' : ''}>${b[c]}</td>`).join('')}</tr>`).join('')}
      <tr class="tot"><td>Totals</td>${cols.map(c => `<td>${tot(c)}</td>`).join('')}</tr></tbody></table>
      <div class="pnotes">${list(S, BAT.D, '2B')}${list(S, BAT.T, '3B')}${list(S, BAT.HR, 'HR')}${list(S, BAT.SB, 'SB')}${list(S, BAT.CS, 'CS')}${list(S, BAT.SF, 'SF')}${list(S, BAT.HBP, 'HBP')}${S.err.length ? `<span><b>E:</b> ${S.err.map(([i, n]) => esc(nm(i)) + (n > 1 ? ` ${n}` : '')).join(', ')}</span>` : ''}${S.dp ? `<span><b>DP:</b> ${S.dp}</span>` : ''}<span><b>LOB:</b> ${S.lob}</span></div>`;
  };
  const dec = i => (B.w === i ? '<span class="dec w">W</span>' : B.l === i ? '<span class="dec l">L</span>' : B.s === i ? '<span class="dec s">SV</span>' : '');
  const pitching = k => `<table class="pbox"><thead><tr><th>Pitching</th><th>IP</th><th>H</th><th>R</th><th>ER</th><th>BB</th><th>K</th><th title="Batters faced">BF</th></tr></thead><tbody>
    ${B[k].pit.map(p => `<tr><td>${link(p[0])} ${dec(p[0])}</td><td>${ipText(p[PIT.OUTS])}</td>${[PIT.H, PIT.R, PIT.ER, PIT.BB, PIT.K, PIT.BF].map(c => `<td>${p[c]}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return `<div class="bx-sec bx-players">${['away', 'home'].map(k => `<div class="pteam"><div class="pteam-h">${labels[k]}</div>${batting(k)}${pitching(k)}</div>`).join('')}</div>
    <details class="bx-sec bx-pbp"><summary>Play-by-play</summary>${playByPlay(B, full, nm, labels)}</details>`;
}

const INN = n => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
function playText(e, full, nm) {
  const [k, a, , pos, scored, eby] = e, who = `<b>${esc(full(a))}</b>`, at = POS_TEXT[pos] || '';
  switch (k) {
    case 'tb': return `${who} starts the inning on second base.`;
    case 'pc': return `Pitching change: ${who} comes in to pitch.`;
    case 'ph': return `${who} pinch-hits for ${esc(full(e[2]))}.`;
    case 'pr': return `${who} pinch-runs for ${esc(full(e[2]))}.`;
    case 're': return `${who} re-enters the game.`;
    case 'ds': return `${who} enters the game (${esc(POS_TEXT[e[2]] || e[2])}).`;
    case 'sb': return `${who} steals second.`;
    case 'cs': return `${who} is caught stealing.`;
  }
  const outfield = ['LF', 'CF', 'RF'].includes(pos);
  const text = {
    k: 'strikes out', bb: 'walks', hbp: 'is hit by a pitch', hr: `homers to ${at}`, tri: `triples to ${at}`, dbl: `doubles to ${at}`,
    sgl: outfield ? `singles to ${at}` : `beats out an infield single to ${at}`, err: `reaches on an error by ${eby >= 0 ? esc(nm(eby)) : 'the defense'} (${at})`,
    go: `grounds out to ${at}`, fo: `flies out to ${at}`, po: `pops out to ${at}`, lo: `lines out to ${at}`, dp: 'grounds into a double play', sf: `hits a sacrifice fly to ${at}`,
  }[k];
  const on = (scored || []).filter(i => i !== a);
  return `${who} ${text}.${on.length ? ` <span class="ran">${on.map(i => esc(nm(i))).join(', ')} score${on.length === 1 ? 's' : ''}.</span>` : ''}`;
}
function playByPlay(B, full, nm, labels) {
  const sc = { away: 0, home: 0 };
  return B.plays.map((half, i) => {
    const side = i % 2 ? 'home' : 'away';
    const items = half.map(e => { const n = Array.isArray(e[4]) ? e[4].length : 0; sc[side] += n; return `<li${n ? ' class="run"' : ''}>${playText(e, full, nm)}${n ? ` <span class="score">${sc.away}–${sc.home}</span>` : ''}</li>`; }).join('');
    return `<div class="pbp-half"><h4>${i % 2 ? 'Bottom' : 'Top'} ${INN(Math.floor(i / 2) + 1)} <span class="muted">· ${labels[side]}</span></h4><ol>${items}</ol></div>`;
  }).join('');
}
