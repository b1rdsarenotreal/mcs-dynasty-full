// Players the owner brings in from a file of his own: they join the recruiting
// class of their year. The file stays in his browser (league.guests) and his
// backups. Nothing from one ever belongs in this repo, which is public.
//
// File: { kind: 'mcs-recruits', players: [{ name, country (three letters), from
// (country's name), pos, alt, bats, throws, year (his class), grade, shape, hit,
// home }] }. `grade` compares him to the national class: 50 is a typical recruit
// and 10 points is one standard deviation, so it still fits if the dynasty's
// talent has moved. `shape` is points added to single ratings; `hit` is a
// two-way pitcher's grade as a hitter.

import { rng, normal, clamp, hashStr } from './util.js?v=20261226011510';
import { makePlayer, overall } from './roster.js?v=20261226011510';
import { usHome } from './hotbeds.js?v=20261226011510';
import { worldHome } from './names-world.js?v=20261226011510';
import { classLean, CLASS_SD, FRESHMAN_GAP } from './offseason.js?v=20261226011510';

const POS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'], BAT = ['con', 'pow', 'eye', 'spd'], ARM = ['stf', 'ctl', 'mov', 'sta'];
const cl = x => clamp(Math.round(x), 30, 99), text = (v, n) => String(v ?? '').replace(/[<>]/g, '').trim().slice(0, n);
export const isGuest = p => String(p.id).startsWith('g-');

export function readGuests(data) {
  if (data?.kind !== 'mcs-recruits' || !Array.isArray(data.players)) throw new Error('That file is not a list of recruits.');
  const seen = new Set(), out = [];
  for (const x of data.players) {
    const name = text(x.name, 60), year = Math.round(+x.year), country = text(x.country, 3).toUpperCase() || 'USA';
    if (!name || !POS.includes(x.pos) || !(year >= 2000 && year <= 2100)) continue;
    const id = `g-${hashStr(`${name}|${country}`).toString(36)}`;
    if (seen.has(id)) continue; // one person, once
    seen.add(id);
    const shape = {}; for (const [k, v] of Object.entries(x.shape || {})) if ([...BAT, ...ARM, 'fld'].includes(k) && Number.isFinite(+v)) shape[k] = clamp(Math.round(+v), -15, 15);
    out.push({ id, name, country, from: text(x.from, 40) || country, pos: x.pos, alt: (Array.isArray(x.alt) ? x.alt : []).filter(a => POS.includes(a) && a !== 'P' && a !== x.pos).slice(0, 3), bats: ['L', 'R', 'S'].includes(x.bats) ? x.bats : 'R', throws: x.throws === 'L' ? 'L' : 'R',
      year, grade: clamp(+x.grade || 50, 20, 80), shape, ...(+x.hit ? { hit: clamp(+x.hit, 20, 80) } : {}), ...(text(x.home, 60) ? { home: text(x.home, 60) } : {}) });
  }
  if (!out.length) throw new Error('No players could be read from that file.');
  return out;
}

// The players from the file whose class this is, as recruits.
export function guestClass(league, year, now) {
  const level = league.talentLevel, lean = classLean(level, now);
  return (league.guests || []).filter(g => g.year === year).map(g => {
    const r = rng(hashStr(`guest|${g.id}`)), z = (g.grade - 50) / 10, at = k => level[k] + lean[k] - FRESHMAN_GAP;
    const arm = g.pos === 'P', bat = arm ? (g.hit ? at('off') + ((g.hit - 50) / 10) * CLASS_SD : null) : at('off') + z * CLASS_SD;
    const p = makePlayer({ year, nextPid: 1, tag: 'g' }, r, { pos: g.pos, cls: 1, talent: bat, arm: at('pit') + 1 + z * CLASS_SD, glove: level.def + lean.def - 5.5 + z * 2.5 + normal(r) * 3, names: new Set(), nums: new Set() });
    Object.assign(p, { id: g.id, name: g.name, bats: g.bats, throws: g.throws, alt: arm && !g.hit ? p.alt : g.alt.length ? [...g.alt] : p.alt });
    // What his numbers say he's good at, instead of most of the luck.
    const base = arm ? at('pit') + 1 + z * CLASS_SD : bat;
    for (const k of arm ? ['stf', 'ctl', 'mov'] : ['con', 'pow', 'eye']) p[k] = cl(base + (p[k] - base) * 0.45 + (g.shape[k] || 0));
    for (const k of arm ? ['sta', 'fld'] : ['spd', 'fld']) p[k] = cl(p[k] + (g.shape[k] || 0));
    if (g.country !== 'USA') p.country = g.country;
    p.home = g.home || (g.country === 'USA' ? usHome(r) : g.country === 'CAN' ? worldHome(r, 'CAN', 'Canada') : g.from);
    // The owner's rule: every American and Canadian ends up on a roster.
    if (g.country === 'USA' || g.country === 'CAN') p.sure = 1;
    p.pot = cl(overall(p) + clamp(6.8 + normal(r) * 3.4, 0, 17));
    p.scout = Math.round((overall(p) * 0.6 + p.pot * 0.4 + normal(r) * 2.4) * 100) / 100;
    return p;
  });
}
