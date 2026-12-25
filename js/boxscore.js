// The full box score: batting and pitching for both teams, the notes under
// them, and the play-by-play. Shown in the game window (see js/ui.js).

import { BAT, PIT } from './game.js?v=20261224232433';
import { playerIndex } from './roster.js?v=20261224232433';
import { ipText } from './stats.js?v=20261224232433';
import { esc } from './util.js?v=20261224232433';

export const playerHref = id => `#/player/${encodeURIComponent(id)}`;
const POS_TEXT = { P: 'pitcher', C: 'catcher', '1B': 'first base', '2B': 'second base', '3B': 'third base', SS: 'shortstop', LF: 'left field', CF: 'center field', RF: 'right field', DP: 'designated player' };

export function shortName(name) { const [f, ...l] = name.split(' '); return `${f[0]}. ${l.join(' ')}`; }

// A pitcher's record and saves through this game, as printed next to his name.
function recordThrough(season, g, id) {
  let w = 0, l = 0, s = 0;
  for (const x of season.games) {
    if (!x.box || (x !== g && (x.week - g.week || x.order - g.order || x.id - g.id) > 0)) continue;
    const i = x.box.ids.indexOf(id); if (i < 0) continue;
    if (x.box.w === i) w++; else if (x.box.l === i) l++; else if (x.box.s === i) s++;
  }
  return { w, l, s };
}
const OUTS = { k: 1, go: 1, fo: 1, po: 1, lo: 1, fc: 1, sh: 1, sf: 1, dp: 2, cs: 1 };
const PA = new Set(['k', 'go', 'fo', 'po', 'lo', 'fc', 'sh', 'sf', 'dp', 'bb', 'ibb', 'hbp', 'sgl', 'dbl', 'tri', 'hr', 'err']);
// "Smith faced 2 batters in the 3rd": pitchers lifted before getting an out
// in an inning they started or came into.
function facedNotes(B, nm) {
  const out = [];
  B.plays.forEach((half, h) => {
    let n = 0, outs = 0, p = -1;
    for (const e of half) {
      if (e[0] === 'pc') { if (n && !outs) out.push(`${esc(nm(p))} faced ${n} batter${n > 1 ? 's' : ''} in the ${INN(Math.floor(h / 2) + 1)}.`); n = 0; outs = 0; continue; }
      if (PA.has(e[0])) { n++; p = e[2]; }
      outs += OUTS[e[0]] || 0;
    }
  });
  return out;
}

// A small base: a diamond in a team's color.
export const baseMark = (fill, edge = fill) => `<svg class="base-mark" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 5 95 50 50 95 5 50Z" fill="${esc(fill)}" stroke="${esc(edge)}" stroke-width="6" stroke-linejoin="round"/></svg>`;

// The winning and losing pitchers in one short line, for a schedule card.
export function decisionLine(season, g) {
  const B = g.box, ix = playerIndex(season);
  if (!B) return '';
  const one = (i, t) => { const p = i >= 0 ? ix.get(B.ids[i])?.p : null; if (!p) return '';
    const r = recordThrough(season, g, B.ids[i]);
    return `<span title="${t === 'W' ? 'Winning' : 'Losing'} pitcher: ${esc(p.name)}"><b class="dec ${t.toLowerCase()}">${t}</b> <a class="pl-link" href="${playerHref(p.id)}">${esc(shortName(p.name))}</a> <i>${r.w}-${r.l}</i></span>`; };
  return one(B.w, 'W') + one(B.l, 'L');
}

// The top of the box score: pitchers of record, each team's best bats and how
// every run scored. `look[side]` = { name, bg, block } (name already escaped).
export function boxOverview(season, g, look) {
  const B = g.box, ix = playerIndex(season);
  if (!B) return '';
  const full = i => ix.get(B.ids[i])?.p?.name || 'Unknown player', nm = i => shortName(full(i));
  const link = i => `<a class="pl-link" href="${playerHref(B.ids[i])}" title="${esc(full(i))}">${esc(nm(i))}</a>`;
  const mark = (k, t) => `<span class="bx-run">${baseMark(look[k].bg)}<b style="${look[k].block.replace(/^background:[^;]*;/, '')}">${t}</b></span>`;
  const dec = (i, t) => {
    if (i == null || i < 0) return '';
    const k = B.home.pit.some(p => p[0] === i) ? 'home' : 'away', p = B[k].pit.find(x => x[0] === i), r = recordThrough(season, g, B.ids[i]);
    if (!p) return '';
    return `<div class="bx-dec">${mark(k, t)}<div><b>${link(i)}</b> <span class="muted">${t === 'S' ? `${r.s} save${r.s === 1 ? '' : 's'}` : `${r.w}-${r.l}`}</span><div class="muted">${ipText(p[PIT.OUTS])} IP, ${p[PIT.K]} K, ${p[PIT.ER]} ER</div></div></div>`;
  };
  const bats = k => {
    const list = B[k].bat.map(b => ({ b, v: b[BAT.H] + 2 * b[BAT.HR] + b[BAT.T] + b[BAT.RBI] + b[BAT.R] * .5 + b[BAT.BB] * .3 })).filter(x => x.b[BAT.H] || x.b[BAT.RBI] || x.b[BAT.BB]).sort((a, b) => b.v - a.v).slice(0, 3);
    const line = b => [`${b[BAT.H]}-${b[BAT.AB]}`, ...[['HR', BAT.HR], ['3B', BAT.T], ['2B', BAT.D], ['RBI', BAT.RBI], ['BB', BAT.BB]].filter(([, c]) => b[c]).map(([t, c]) => (b[c] > 1 || t === 'RBI' ? `${b[c]} ${t}` : t))].join(', ');
    return `<div class="bx-bats"><h3 style="border-color:${esc(look[k].bg)}">${look[k].name}</h3>${list.map(({ b }) => `<div><b>${link(b[0])}</b><span>${line(b)}</span></div>`).join('') || '<div class="muted">No hits</div>'}</div>`;
  };
  const sc = { away: 0, home: 0 }, plays = [];
  B.plays.forEach((half, i) => { const k = i % 2 ? 'home' : 'away';
    for (const e of half) { const n = Array.isArray(e[4]) ? e[4].length : 0; if (!n) continue; sc[k] += n;
      plays.push(`<li>${mark(k, `+${n}`)}<span><small class="muted">${i % 2 ? 'Bottom' : 'Top'} ${INN(Math.floor(i / 2) + 1)}</small>${playText(e, full, nm)}</span><b class="bx-sc">${sc.away}-${sc.home}</b></li>`); } });
  return `<div class="bx-sec bx-over"><div class="bx-decs">${dec(B.w, 'W')}${dec(B.l, 'L')}${dec(B.s, 'S')}</div>
    <div class="bx-tops">${bats('away')}${bats('home')}</div>
    <h3>Scoring</h3><ol class="bx-scoring">${plays.join('')}</ol></div>`;
}

export function playerBox(season, g, look) {
  const B = g.box, ix = playerIndex(season);
  if (!B) return '<div class="bx-sec"><p class="small muted" style="margin:0">No player box score for this game yet. Settings → Simulation can create the missing ones.</p></div>';
  const P = i => ix.get(B.ids[i])?.p, full = i => P(i)?.name || 'Unknown player', nm = i => shortName(full(i));
  const link = i => `<a class="pl-link" href="${playerHref(B.ids[i])}" title="${esc(full(i))}">${esc(nm(i))}</a>`;
  const list = (S, col, label) => { const x = S.bat.filter(b => b[col]); return x.length ? `<span><b>${label}:</b> ${x.map(b => esc(nm(b[0])) + (b[col] > 1 ? ` ${b[col]}` : '')).join(', ')}</span>` : ''; };
  const batting = k => {
    const S = B[k], tot = c => S.bat.reduce((n, b) => n + b[c], 0), cols = [BAT.AB, BAT.R, BAT.H, BAT.RBI, BAT.BB, BAT.K];
    return `<table class="pbox"><thead><tr><th>Batting</th><th>AB</th><th>R</th><th>H</th><th>RBI</th><th>BB</th><th>K</th></tr></thead><tbody>
      ${S.bat.map(b => `<tr${b[BAT.IN] ? ' class="sub"' : ''}><td>${link(b[0])} <span class="pos">${esc(b[BAT.POS])}</span></td>${cols.map(c => `<td${c === BAT.H && b[c] ? ' class="hot"' : ''}>${b[c]}</td>`).join('')}</tr>`).join('')}
      <tr class="tot"><td>Totals</td>${cols.map(c => `<td>${tot(c)}</td>`).join('')}</tr></tbody></table>
      <div class="pnotes">${list(S, BAT.D, '2B')}${list(S, BAT.T, '3B')}${list(S, BAT.HR, 'HR')}${list(S, BAT.SH, 'SH')}${list(S, BAT.SF, 'SF')}${list(S, BAT.SB, 'SB')}${list(S, BAT.CS, 'CS')}${list(S, BAT.HBP, 'HBP')}${S.err.length ? `<span><b>E:</b> ${S.err.map(([i, n]) => esc(nm(i)) + (n > 1 ? ` ${n}` : '')).join(', ')}</span>` : ''}${S.pb?.length ? `<span><b>PB:</b> ${S.pb.map(([i, n]) => esc(nm(i)) + (n > 1 ? ` ${n}` : '')).join(', ')}</span>` : ''}${S.dp ? `<span><b>DP:</b> ${S.dp}</span>` : ''}<span><b>LOB:</b> ${S.lob}</span></div>`;
  };
  const rec = {}, recOf = i => (rec[i] ||= recordThrough(season, g, B.ids[i]));
  const dec = i => (B.w === i ? `<span class="dec w">W, ${recOf(i).w}-${recOf(i).l}</span>` : B.l === i ? `<span class="dec l">L, ${recOf(i).w}-${recOf(i).l}</span>` : B.s === i ? `<span class="dec s">SV, ${recOf(i).s}</span>` : '');
  const plist = (S, col, label) => { const x = S.pit.filter(p => p[col]); return x.length ? `<span><b>${label}:</b> ${x.map(p => esc(nm(p[0])) + (p[col] > 1 ? ` ${p[col]}` : '')).join(', ')}</span>` : ''; };
  const pitching = k => { const S = B[k], np = S.pit.some(p => p[PIT.NP]), cols = [PIT.H, PIT.R, PIT.ER, PIT.BB, PIT.K, PIT.BF, ...(np ? [PIT.NP] : [])], tot = c => S.pit.reduce((n, p) => n + p[c], 0);
    const notes = plist(S, PIT.WP, 'WP') + plist(S, PIT.HBP, 'HBP') + plist(S, PIT.IBB, 'IBB');
    return `<table class="pbox"><thead><tr><th>Pitching</th><th>IP</th><th>H</th><th>R</th><th>ER</th><th>BB</th><th>K</th><th title="Batters faced">BF</th>${np ? '<th title="Pitches">NP</th>' : ''}</tr></thead><tbody>
    ${S.pit.map(p => `<tr><td>${link(p[0])} ${dec(p[0])}</td><td>${ipText(p[PIT.OUTS])}</td>${cols.map(c => `<td>${p[c]}</td>`).join('')}</tr>`).join('')}
    ${S.pit.length > 1 ? `<tr class="tot"><td>Totals</td><td>${ipText(tot(PIT.OUTS))}</td>${cols.map(c => `<td>${tot(c)}</td>`).join('')}</tr>` : ''}</tbody></table>${notes ? `<div class="pnotes">${notes}</div>` : ''}`; };
  const faced = facedNotes(B, nm);
  return `<div class="bx-sec bx-players">${['away', 'home'].map(k => `<div class="pteam"><div class="pteam-h" style="${look[k].block}">${look[k].name}</div>${batting(k)}${pitching(k)}</div>`).join('')}${faced.length ? `<p class="bx-faced small muted">${faced.join(' ')}</p>` : ''}</div>
    <details class="bx-sec bx-pbp"><summary>Play-by-play</summary>${playByPlay(B, full, nm, look)}</details>`;
}

const INN = n => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
function playText(e, full, nm) {
  const [k, a, , pos, scored, eby] = e, who = `<b>${esc(full(a))}</b>`, at = POS_TEXT[pos] || '';
  switch (k) {
    case 'tb': return `${who} starts the inning on second base.`;
    case 'pc': return `Pitching change: ${who} ${e[2] === 1 ? 'returns' : 'comes in'} to pitch.`;
    case 'ph': return `${who} pinch-hits for ${esc(full(e[2]))}.`;
    case 'pr': return `${who} pinch-runs for ${esc(full(e[2]))}.`;
    case 're': return `${who} re-enters the game.`;
    case 'ds': return `${who} enters the game (${esc(POS_TEXT[e[2]] || e[2])}).`;
    case 'pos': return `${who} moves to ${esc(POS_TEXT[e[2]] || e[2])}.`;
    case 'stay': return `${who} stays in the game at ${esc(POS_TEXT[e[2]] || e[2])}.`;
    case 'sb': return `${who} steals second.`;
    case 'cs': return `${who} is caught stealing.`;
  }
  const ran = l => (l.length ? ` <span class="ran">${l.map(i => esc(nm(i))).join(', ')} score${l.length === 1 ? 's' : ''}.</span>` : '');
  if (k === 'wp') return `Wild pitch by ${esc(nm(a))}; runners move up.${ran(scored)}`;
  if (k === 'pb') return `Passed ball by ${esc(nm(a))}; runners move up.${ran(scored)}`;
  if (k === 'fc') return `${who} reaches on a fielder's choice to ${at}${eby >= 0 ? `; ${esc(nm(eby))} is out` : ''}.${ran(scored || [])}`;
  const outfield = ['LF', 'CF', 'RF'].includes(pos);
  const text = {
    k: 'strikes out', bb: 'walks', ibb: 'is intentionally walked', sh: `bunts the runner over, out to ${at}`, hbp: 'is hit by a pitch', hr: `homers to ${at}`, tri: `triples to ${at}`, dbl: `doubles to ${at}`,
    sgl: outfield ? `singles to ${at}` : `beats out an infield single to ${at}`, err: `reaches on an error by ${eby >= 0 ? esc(nm(eby)) : 'the defense'} (${at})`,
    go: `grounds out to ${at}`, fo: `flies out to ${at}`, po: `pops out to ${at}`, lo: `lines out to ${at}`, dp: 'grounds into a double play', sf: `hits a sacrifice fly to ${at}`,
  }[k];
  const on = (scored || []).filter(i => i !== a);
  return `${who} ${text}.${ran(on)}`;
}
const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function playByPlay(B, full, nm, look) {
  const sc = { away: 0, home: 0 };
  return B.plays.map((half, i) => {
    const side = i % 2 ? 'home' : 'away';
    const s0 = sc[side], cnt = f => half.filter(f).length, h = cnt(e => ['sgl', 'dbl', 'tri', 'hr'].includes(e[0])), er = cnt(e => e[0] === 'err'), end = half.find(e => e[0] === 'end');
    const items = half.filter(e => e[0] !== 'end').map(e => { const n = Array.isArray(e[4]) ? e[4].length : 0; sc[side] += n; return `<li${n ? ' class="run"' : ''}>${playText(e, full, nm)}${n ? ` <span class="score">${sc.away}–${sc.home}</span>` : ''}</li>`; }).join('');
    return `<div class="pbp-half"><h4>${baseMark(look[side].bg)}${i % 2 ? 'Bottom' : 'Top'} ${INN(Math.floor(i / 2) + 1)} <span class="muted">${look[side].name}</span></h4><ol>${items}</ol><div class="pbp-sum">${pl(sc[side] - s0, 'run')}, ${pl(h, 'hit')}, ${pl(er, 'error')}${end ? `, ${end[1]} left on base` : ''}</div></div>`;
  }).join('');
}
