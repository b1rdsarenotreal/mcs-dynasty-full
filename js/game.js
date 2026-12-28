// The player-level game simulator. Every plate appearance is this batter
// against this pitcher, with real runners on base, and is written to a play
// log; the box score is only ever added up from that log, so it always agrees
// with the line score.
//
//   playGame(setup)              simulates a game
//   gameFromLine(setup, target)  builds a game that ends in a given line
//                                score (and hits and errors, when given)
//
// The team-level tuning in js/sim.js still sets how often each thing happens;
// a player's ratings move his plate appearances up or down from there.

import { rng, normal, clamp, hashStr } from './util.js?v=20261228020928';
import { ON_SOFT, onBase } from './sim.js?v=20261228020928';
import { FIELD, batOvr, armOvr, isPitcher, canPlay, pickLineup, current, platoon } from './roster.js?v=20261228020928';

// League-average plate appearance (70-rated batter, pitcher and fielders).
// Set about two thirds of the way from the old numbers (MCS Dynasty's) to 271
// international men's games: lots of strikeouts, more walks, fewer doubles and
// low scores, but enough offense for a college league.
const BASE = { k: 0.262, bb: 0.09, hbp: 0.017, hr: 0.0205, tri: 0.0063, dbl: 0.034, sgl: 0.132, err: 0.027 };
const TALENT = 20;
const CODES = ['k', 'bb', 'hbp', 'hr', 'tri', 'dbl', 'sgl', 'err'];
const HIT = { hr: 1, tri: 1, dbl: 1, sgl: 1 };
export const REGULATION = 7;

// ---------- setup ----------

// One side of a game: its players as they are today, lineup and staff.
//   lineup   [{ id, pos }] nine hitters (eight fielders and a DP)
//   staff    pitcher ids, starter first, then relievers in order of preference
//   tired    { pitcherId: rating points lost to recent work }
export function makeSide(team, ros, { lineup, staff, tired = {}, style = STYLE }) {
  const P = new Map(ros.players.map(p => [p.id, current(p, ros, team)]));
  const bat0 = team.off, arm0 = team.pit;
  for (const p of P.values()) { p.bat = p.con === undefined ? 0 : batOvr(p); p.arm = armOvr(p) - (tired[p.id] || 0); }
  const inLineup = new Set(lineup.map(s => s.id));
  const bench = ros.players.filter(p => !isPitcher(p) && !inLineup.has(p.id)).map(p => p.id);
  // The median bat in the lineup: pinch hitters are for the weaker half.
  const mid = lineup.map(s => P.get(s.id).bat).sort((a, b) => a - b)[4];
  return { team, style, mid, P, lineup, staff, tired, bench, bat0, arm0, cache: new Map() };
}

// How a coach runs a game, 1 = typical: how quickly he goes to the bullpen,
// and how much he pinch-hits, pinch-runs, bunts and swaps defenders. In real
// box scores this differs a lot from coach to coach.
// `iq` is his Team manager rating from -1 to 1 (0 = average): how well he makes
// those choices. It never touches a player's ratings.
export const STYLE = { hook: 1, ph: 1, pr: 1, bunt: 1, def: 1, iq: 0 };
export function coachStyle(key) {
  const r = rng(hashStr(`style|${key}`)), f = (sd, lo, hi) => clamp(Math.exp(normal(r) * sd), lo, hi);
  return { hook: f(0.35, 0.5, 2), ph: f(0.5, 0.3, 2.4), pr: f(0.6, 0.15, 2.4), bunt: f(0.5, 0.3, 2.6), def: f(0.5, 0.3, 2.6), iq: 0 };
}

// The starting pitcher and bullpen order for a game: the best arm once
// recent work is counted. `tired` is points lost to recent work; `save`
// rests the ace (midweek); `form` is how each has pitched lately.
export function pickStaff(ros, tired = {}, { r = Math.random, saveAce = false, big = false, form = {}, iq = 0 } = {}) {
  const arms = ros.players.filter(isPitcher), ace = [...arms].sort((a, b) => armOvr(b) - armOvr(a));
  const day = new Map(arms.map(p => [p, armOvr(p) + (form[p.id] || 0) - (tired[p.id] || 0) * (big ? 0.6 : 1) + normal(r) * (big ? 0.5 : 1.5) * (1 - 0.8 * iq) - (saveAce ? Math.max(0, 7 - ace.indexOf(p) * 3) : 0)]));
  return arms.sort((a, b) => day.get(b) - day.get(a)).map(p => p.id);
}

// ---------- plate appearances ----------

function paProbs(bs, b, fs, p, home, vol, tiredBf) {
  const key = `${b.id}|${p.id}|${tiredBf}`;
  const hit = bs.cache.get(key);
  if (hit) return hit;
  const off = bs.team.off, pit = fs.team.pit, def = fs.team.def;
  const t = (off - pit) / TALENT / vol, d = (def - 70) / TALENT / vol;
  // How far this batter and pitcher are from their team ratings, in tens.
  const v = 1 / Math.sqrt(vol), side = platoon(b, p);
  const con = ((b.con ?? off) - off + side) / 10 * v, pow = ((b.pow ?? off) - off + side) / 10 * v, eye = ((b.eye ?? off) - off + side) / 10 * v, spd = ((b.spd ?? 65) - 68) / 10;
  const wear = (fs.tired[p.id] || 0) * 0.5 + tiredBf;
  const stf = (p.stf - pit - wear) / 10 * v, ctl = (p.ctl - pit - wear) / 10 * v, mov = (p.mov - pit - wear) / 10 * v;
  const hitDef = Math.exp(-0.07 * d) * (home ? 1.02 : 1);
  const q = {
    k: BASE.k * Math.exp(-0.32 * t - 0.22 * con - 0.05 * eye + 0.2 * stf),
    bb: BASE.bb * Math.exp(0.22 * t + 0.3 * eye - 0.27 * ctl),
    hbp: BASE.hbp * Math.exp(-0.15 * ctl),
    hr: BASE.hr * Math.exp(0.5 * t + 0.5 * pow + 0.1 * con - 0.22 * mov - 0.08 * stf) * (home ? 1.03 : 1),
    tri: BASE.tri * Math.exp(0.3 * t + 0.5 * spd - 0.1 * mov) * hitDef,
    dbl: BASE.dbl * Math.exp(0.36 * t + 0.18 * con + 0.16 * pow - 0.16 * mov - 0.05 * stf) * hitDef,
    sgl: BASE.sgl * Math.exp(0.26 * t + 0.17 * con + 0.04 * spd - 0.12 * mov - 0.06 * stf) * hitDef,
    err: BASE.err * Math.exp(-0.5 * d + 0.05 * spd),
  };
  // Reaching base has its own limit. Without one a strong lineup facing weak
  // pitching (few strikeouts) reached so often that innings never ended.
  let on = 0; for (const k of CODES) if (k !== 'k') on += q[k];
  if (on > ON_SOFT) { const to = onBase(on); for (const k of CODES) if (k !== 'k') q[k] *= to / on; }
  let sum = 0; for (const k of CODES) sum += q[k];
  if (sum > 0.74) { for (const k of CODES) q[k] *= 0.74 / sum; sum = 0.74; }
  q.sum = sum;
  bs.cache.set(key, q);
  return q;
}

// Where a ball goes, by result. Pulled a little by left- and right-handers.
const pick = (r, list) => { let x = r(); for (const [k, w] of list) if ((x -= w) < 0) return k; return list[list.length - 1][0]; };
const WHERE = {
  hr: [['LF', 0.4], ['CF', 0.28], ['RF', 0.32]], tri: [['LF', 0.12], ['CF', 0.38], ['RF', 0.5]], dbl: [['LF', 0.4], ['CF', 0.26], ['RF', 0.34]],
  sgl: [['LF', 0.32], ['CF', 0.33], ['RF', 0.22], ['SS', 0.05], ['3B', 0.04], ['2B', 0.03], ['P', 0.01]],
  err: [['SS', 0.27], ['3B', 0.21], ['2B', 0.16], ['1B', 0.09], ['P', 0.09], ['C', 0.05], ['LF', 0.05], ['CF', 0.04], ['RF', 0.04]],
  go: [['SS', 0.25], ['2B', 0.22], ['3B', 0.19], ['1B', 0.15], ['P', 0.15], ['C', 0.04]], fo: [['CF', 0.39], ['LF', 0.32], ['RF', 0.29]],
  po: [['SS', 0.2], ['2B', 0.2], ['1B', 0.18], ['3B', 0.17], ['C', 0.16], ['P', 0.09]], lo: [['SS', 0.2], ['2B', 0.18], ['3B', 0.16], ['1B', 0.12], ['CF', 0.14], ['LF', 0.11], ['RF', 0.09]],
};
const MIRROR = { LF: 'RF', RF: 'LF', '3B': '1B', '1B': '3B', SS: '2B', '2B': 'SS' };
function where(r, code, b) {
  const w = pick(r, WHERE[code]);
  return b.bats === 'L' && w !== 'P' && MIRROR[w] && code !== 'err' && r() < 0.35 ? MIRROR[w] : w;
}
function errorBy(r, fs, st) {
  // Weighted by position, then by how good each glove is.
  let tot = 0; const list = WHERE.err.map(([pos, w]) => { const p = fs.P.get(pos === 'P' ? st.pit : st.at[pos]); const x = w * Math.exp(-((p?.fld ?? 65) - fs.team.def) / 14); tot += x; return [pos, x]; });
  let x = r() * tot; for (const [pos, w] of list) if ((x -= w) < 0) return pos;
  return 'SS';
}

// ---------- one half inning ----------

// Each side's state while the game goes on. Copied for every try, so a half
// inning can be replayed until it fits.
const newState = side => ({
  i: 0, slots: side.lineup.map(s => ({ starter: s.id, id: s.id, pos: s.pos, back: false, out: false })), bench: [...side.bench],
  pit: side.staff[0], used: [side.staff[0]], bf: 0, pr: 0, hist: {}, moved: null, at: Object.fromEntries(side.lineup.filter(s => s.pos !== 'DP').map(s => [s.pos, s.id])),
});
const copyState = s => ({ ...s, slots: s.slots.map(x => ({ ...x })), bench: [...s.bench], used: [...s.used], at: { ...s.at } });
const fieldOf = st => { for (const s of st.slots) if (s.pos !== 'DP' && s.pos !== 'P') st.at[s.pos] = s.id; };

// Can this pitcher take the circle now? A two-way player already in the
// lineup can when he's the DP, or when the DP can take over his position.
const dpSlot = st => st.slots.findIndex(s => s.pos === 'DP');
function canPitch(side, st, id) {
  const j = st.slots.findIndex(s => s.id === id);
  if (j < 0) return true;
  if (st.slots[j].pos === 'DP') return true;
  const k = dpSlot(st);
  return k >= 0 && st.slots[k].id !== st.pit && canPlay(side.P.get(st.slots[k].id), st.slots[j].pos);
}
// Hand the ball to `id`, moving players around when he was in the lineup.
function newPitcher(st, id, log) {
  const move = (i, pos) => { st.slots[i].pos = pos; log.push(['pos', i, st.slots[i].id, pos]); };
  st.hist = { ...st.hist, [st.pit]: [st.bf, st.pr] };
  // The old pitcher goes back to his position, and the DP to being the DP.
  if (st.moved) { move(st.moved.k, 'DP'); move(st.moved.j, st.moved.pos); st.moved = null; }
  const j = st.slots.findIndex(s => s.id === id);
  if (j >= 0 && st.slots[j].pos !== 'DP') { const k = dpSlot(st), pos = st.slots[j].pos; st.moved = { j, k, pos }; move(k, pos); move(j, 'P'); }
  else if (j >= 0) log.push(['pos', j, id, 'P']);
  st.pit = id; if (!st.used.includes(id)) st.used.push(id);
  [st.bf, st.pr] = st.hist[id] || [0, 0];
  fieldOf(st); log.push(['pc', id]);
}

// The chance of a change before this batter. From real box scores: starters
// average about two times through the order, runs shorten the leash, the
// third time through is a natural stopping point, and a clear ace gets longer.
// Points a pitcher loses as he faces more batters.
const wearOf = bf => (bf > 18 ? Math.ceil((bf - 18) / 3) * 0.9 : 0);
// Hitters see the same pitcher again and adjust, and he adjusts back: a sharp
// manager gets more of it. Zero between two managers of the same rating.
const ADJUST = 1.5;
const adjust = (bs, fs, bf) => (bf >= 9 ? ((bs.style.iq || 0) - (fs.style.iq || 0)) * ADJUST * (bf >= 18 ? 1.5 : 1) : 0);
function hookChance(G, fs, st, r, { fresh, runners, lead, inn, free }) {
  const p = fs.P.get(st.pit), starter = st.used.length === 1, best = free.length ? fs.P.get(free[0]) : null;
  if (!best) return 0;
  const inG = st.bf, R = st.pr;
  let h = R >= 6 ? 0.5 : R === 5 ? 0.3 : R === 4 ? 0.17 : R === 3 ? 0.085 : R === 2 ? 0.035 : 0;
  if (!starter) h = Math.max(h, R >= 3 ? 0.27 : R === 2 ? 0.09 : 0.004) + (inG >= 11 ? 0.02 : 0);
  if (inG < 5) h *= 0.4;
  h += inG >= 27 ? 0.09 : inG >= 18 ? 0.055 : inG >= 14 ? 0.015 : 0;
  h += Math.max(0, inG - 27 - (p.sta - 72) * 0.45) * 0.08;
  // Better than anyone waiting? Leave him in. Not much better? Quick hook.
  // A sharp manager sees sooner that a starter is wearing down.
  const iq = fs.style.iq || 0;
  h *= Math.exp(-clamp(p.arm - iq * wearOf(inG) * 1.5 - best.arm, -8, 16) / 9 * (1 + iq * 0.7)) * 0.85;
  h *= (runners ? 1 : 0.7) * (fresh ? 2.6 : 1);
  // The game is in hand: get someone else some work.
  if (fresh && Math.abs(lead) >= 6 && inn >= 4) h += 0.22;
  // A slim lead in the last inning: the closer.
  if (fresh && inn >= REGULATION && lead > 0 && lead <= 3) h += 0.09;
  return clamp(h * fs.style.hook, 0, 0.75);
}

// Play one half inning from the two states. Returns the play log and the new
// states without touching the old ones.
//   lead0   batting team's lead before the inning
//   stop    batting-team lead that ends the game on the spot (walk-off: 1,
//           run rule: 8), or null
//   need    { R, H, E } to hit exactly (H and E optional), with `guide` 0-2:
//           how hard to steer toward it
function half(G, bs, fs, b0, f0, inn, isHome, lead0, stop, need = null, guide = 0) {
  const r = G.r, b = copyState(b0), f = copyState(f0), log = [];
  let outs = 0, virt = 0, R = 0, H = 0, E = 0, over = false, held = 0; // held: runners on when a hit won the game
  const on = [null, null, null];
  if (G.tiebreaker && inn > REGULATION) {
    const s = b.slots[(b.i + 8) % 9];
    on[1] = { id: s.id, slot: (b.i + 8) % 9, rp: f.pit, u: true };
    log.push(['tb', s.id]);
  }
  const late = inn >= REGULATION - 1;
  const lead = () => lead0 + R;
  const score = (x, sc, earned) => { if (over) { held++; return; } R++; f.pr++; sc.push([x.id, x.rp, earned && !x.u && outs + virt < 3 ? 1 : 0]); if (stop !== null && lead() >= stop) over = true; };
  let guard = 0;
  while (outs < 3 && !over) {
    if (need && (R > need.R || (need.H != null && H > need.H) || (need.E != null && E > need.E))) return null;
    if (++guard > 90) return null;
    const slot = b.slots[b.i];
    // Pitching change.
    if (f.bf > 0 && f.used.length < 5) {
      const runners = !!(on[0] || on[1] || on[2]), fLead = -lead();
      // The starter can come back once if he wasn't hit hard.
      const back = f.used.length > 1 && f.pit !== f.used[0] && !f.back && (f.hist[f.used[0]]?.[1] ?? 9) <= 2 && (f.hist[f.used[0]]?.[0] ?? 99) < 22;
      const free = fs.staff.filter(id => (!f.used.includes(id) || (back && id === f.used[0])) && canPitch(fs, f, id));
      if (r() < hookChance(G, fs, f, r, { fresh: outs === 0 && !runners && !log.some(e => e[0] === 'pa'), runners, lead: fLead, inn, free })) {
        // Up or down big, a coach saves his better arms.
        const c = Math.abs(lead()) >= 6 ? (free.length > 3 ? free.slice(2, 6) : free) : free.slice(0, 3);
        // In a close game he looks at who's up next, lefties and righties.
        if (Math.abs(lead()) < 6) {
          const next = [0, 1, 2].map(k => bs.P.get(b.slots[(b.i + k) % 9].id)), fit = new Map(c.map((x, k) => [x, -k * 1.5 - next.reduce((t, q) => t + platoon(q, fs.P.get(x)), 0) / 3 * (1 + (fs.style.iq || 0))]));
          c.sort((x, y) => fit.get(y) - fit.get(x));
        }
        // A two-way player already in the game is a favorite choice.
        const two = free.slice(0, 5).find(x => f.slots.some(y => y.id === x));
        const id = two && r() < 0.6 ? two : c[Math.floor(r() ** (1.8 + 1.4 * (fs.style.iq || 0)) * c.length)];
        if (id) { if (id === f.used[0]) f.back = true; newPitcher(f, id, log); }
      }
    }
    // Pinch hitter: the weaker bats, more often late and when behind.
    if (slot.id !== b.pit && !slot.sub && b.bench.length && inn >= 2) {
      const cur = bs.P.get(slot.id), usable = !slot.back || inn >= REGULATION;
      if (usable && cur.bat < bs.mid) {
        const p = (inn <= 3 ? 0.03 : inn === 4 ? 0.05 : inn === 5 ? 0.14 : inn === 6 ? 0.17 : 0.19) * (lead() < 0 ? 1.35 : lead() === 0 ? 0.95 : 0.6) * bs.style.ph;
        if (r() < p) {
          // He looks for a bat from the other side of the plate.
          const arm = fs.P.get(f.pit), worth = q => q.bat + platoon(q, arm);
          const c = [...b.bench].sort((x, y) => worth(bs.P.get(y)) - worth(bs.P.get(x))).slice(0, 3), iq = bs.style.iq || 0, id = c[Math.floor(r() * r() ** (1 + iq) * c.length)];
          if (worth(bs.P.get(id)) > worth(cur) - 9 + 8 * iq) { b.bench.splice(b.bench.indexOf(id), 1); slot.id = id; slot.sub = 'ph'; log.push(['ph', b.i, id]); }
        }
      }
    }
    // Wild pitch or passed ball: everyone moves up.
    if ((on[0] || on[1] || on[2]) && r() < 0.075) {
      const wild = r() < clamp(0.68 - (fs.P.get(f.pit).ctl - fs.team.pit) * 0.008, 0.4, 0.9), sc = [];
      if (on[2]) { score(on[2], sc, wild); on[2] = null; }
      on[2] = on[1]; on[1] = on[0]; on[0] = null;
      log.push([wild ? 'wp' : 'pb', wild ? f.pit : f.at.C, sc]);
      if (over) break;
    }
    // Stolen base.
    if (on[0] && !on[1] && !(guide && outs === 2)) {
      const x = bs.P.get(on[0].id), spd = x.spd ?? 60;
      if (Math.abs(lead()) < 7 && r() < clamp(0.08 * Math.exp((spd - 68) / 9), 0.006, 0.4)) {
        if (r() < clamp(0.8 + (spd - 74) * 0.008, 0.5, 0.94)) { log.push(['sb', on[0].id]); on[1] = on[0]; on[0] = null; }
        else { log.push(['cs', on[0].id, f.pit]); on[0] = null; outs++; if (outs >= 3) break; }
      }
    }
    const bat = bs.P.get(slot.id), pit = fs.P.get(f.pit);
    let q = paProbs(bs, bat, fs, pit, isHome && !G.neutral, G.vol, wearOf(f.bf) + adjust(bs, fs, f.bf)), qs = q.sum;
    if (need && guide) {
      const left = need.R - R, hL = need.H == null ? null : need.H - H, eL = need.E == null ? null : need.E - E;
      const want = left > 0 || hL > 0 || eL > 0, s2 = guide === 2;
      const m = left > 1 ? 1.5 : left > 0 ? 1.15 : 0.6;
      const hm = hL === null ? m : hL <= 0 ? 0 : s2 ? 2.2 : 1.4, em = eL === null ? 1 : eL <= 0 ? 0 : s2 ? 8 : 3;
      q = { k: q.k, bb: q.bb * (left > 0 ? (hL === 0 ? 3 : 1.3) : 0.5), hbp: q.hbp, hr: q.hr * (left > 0 ? hm : 0), tri: q.tri * hm, dbl: q.dbl * hm, sgl: q.sgl * hm, err: q.err * em };
      qs = 0; for (const k of CODES) qs += q[k];
      if (s2 && want && outs === 2) { qs -= q.k; q.k = 0; q.noOut = true; }
    }
    let x = r() * (q.noOut ? qs || 1 : Math.max(1, qs * 1.02)), code = 'out';
    for (const k of CODES) if ((x -= q[k]) < 0) { code = k; break; }
    // Sacrifice bunt: nobody out, a man to move over, a close game, and
    // usually the bottom of the order or the No. 2 hitter.
    if (!guide && outs === 0 && !on[2] && (on[0] || on[1]) && Math.abs(lead()) <= 3 && r() < (bat.bat < bs.mid ? 0.32 : b.i === 1 ? 0.22 : 0.05) * bs.style.bunt) {
      const y = r(); code = y < 0.72 ? 'sh' : y < 0.8 ? 'sgl' : y < 0.88 ? 'k' : 'bfc';
    }
    // Intentional walk: a base open, the go-ahead or insurance run in scoring
    // position late, and their best bat up.
    if (!guide && inn >= 5 && !on[0] && (on[1] || on[2]) && outs > 0 && Math.abs(lead()) <= 1 && bat.bat > bs.mid + 3 && r() < 0.25) code = 'ibb';
    if (code === 'out' && q.noOut) return null;
    f.bf++;
    const me = { id: bat.id, slot: b.i, rp: f.pit, u: code === 'err' }, sc = [], before = outs;
    const run = i => bs.P.get(on[i].id).spd ?? 60, fast = (i, p0) => r() < clamp(p0 + (run(i) - 66) * 0.01, 0.05, 0.97);
    let rbi = 0, pos = null, kind = code, gone = null; // gone: runner out on a fielder's choice
    switch (code) {
      case 'k': outs++; break;
      case 'sh':
        outs++; pos = pick(r, [['P', 0.4], ['3B', 0.3], ['1B', 0.2], ['C', 0.1]]);
        on[2] = on[1]; on[1] = on[0]; on[0] = null; break;
      case 'bfc': // bunted, but the lead runner is cut down
        outs++; pos = pick(r, [['P', 0.5], ['3B', 0.3], ['1B', 0.2]]);
        { const o = on[1] || on[0]; gone = o.id; me.rp = o.rp; me.u = o.u; if (on[1]) on[1] = on[0]; on[0] = me; }
        kind = 'fc'; break;
      case 'bb': case 'ibb': case 'hbp':
        if (on[0] && on[1] && on[2]) { score(on[2], sc, true); on[2] = null; rbi = sc.length; }
        if (on[0] && on[1]) { on[2] = on[1]; on[1] = null; }
        if (on[0]) on[1] = on[0];
        on[0] = me; break;
      case 'hr': {
        H++; pos = where(r, 'hr', bat);
        // Everyone scores on a home run, walk-off or not.
        const all = [on[2], on[1], on[0], me].filter(Boolean);
        for (const o of all) { R++; f.pr++; sc.push([o.id, o.rp, !o.u && outs + virt < 3 ? 1 : 0]); }
        on[0] = on[1] = on[2] = null; rbi = sc.length;
        if (stop !== null && lead() >= stop) over = true;
        break;
      }
      case 'tri': H++; pos = where(r, 'tri', bat); for (const i of [2, 1, 0]) if (on[i]) { score(on[i], sc, true); on[i] = null; } on[2] = me; rbi = sc.length; break;
      case 'dbl': {
        H++; pos = where(r, 'dbl', bat);
        for (const i of [2, 1]) if (on[i]) { score(on[i], sc, true); on[i] = null; }
        if (on[0]) { if (fast(0, 0.45)) score(on[0], sc, true); else on[2] = on[0]; on[0] = null; }
        on[1] = me; rbi = sc.length; break;
      }
      case 'sgl': {
        H++; pos = where(r, 'sgl', bat);
        const a = on[0], c = on[1]; let third = null, second = null;
        if (on[2]) score(on[2], sc, true);
        if (c) { if (fast(1, 0.6)) score(c, sc, true); else third = c; }
        if (a) { if (!third && r() < clamp(0.28 + ((bs.P.get(a.id).spd ?? 60) - 66) * 0.01, 0.05, 0.7)) third = a; else second = a; }
        on[0] = me; on[1] = second; on[2] = third; rbi = sc.length;
        // Two runs don't score on an infield hit.
        while (sc.length > 1 && !['LF', 'CF', 'RF'].includes(pos)) pos = where(r, 'sgl', bat);
        break;
      }
      case 'err': {
        E++; pos = errorBy(r, fs, f); virt++;
        const a = on[0], c = on[1]; let third = null;
        if (on[2]) score(on[2], sc, false);
        if (c) { if (fast(1, 0.4)) score(c, sc, false); else third = c; }
        on[0] = me; on[1] = a; on[2] = third; break;
      }
      default: {
        outs++;
        kind = pick(r, [['go', 0.52], ['fo', 0.29], ['po', 0.11], ['lo', 0.08]]);
        if (outs < 3 && on[0] && r() < 0.13) { kind = 'dp'; outs++; on[0] = null; }
        if (outs < 3) {
          if (on[2] && fast(2, 0.42)) {
            score(on[2], sc, true); on[2] = null;
            // A run in from third on a ball in play: a sacrifice fly, or a ground ball.
            if (kind !== 'dp') { kind = r() < 0.55 ? 'sf' : 'go'; rbi = 1; }
          }
          // Half the time a ground ball with a man on first gets him, not the batter.
          if (kind === 'go' && on[0] && r() < 0.5) { kind = 'fc'; gone = on[0].id; me.rp = on[0].rp; me.u = on[0].u; on[0] = me; }
          if (on[1] && !on[2] && r() < 0.35) { on[2] = on[1]; on[1] = null; if (kind === 'po' || kind === 'lo') kind = 'go'; }
        }
        pos = where(r, kind === 'dp' || kind === 'fc' ? 'go' : kind === 'sf' ? 'fo' : kind, bat);
      }
    }
    log.push(['pa', b.i, bat.id, f.pit, kind, pos, rbi, sc, outs - before, kind === 'err' ? (pos === 'P' ? f.pit : f.at[pos]) : gone, pitches(r, kind)]);
    b.i = (b.i + 1) % 9;
    // Pinch runner: catchers and first basemen first, any inning, more late.
    if (!over && outs < 3 && on.includes(me) && slot.id !== b.pit && !slot.sub && b.bench.length && (!slot.back || inn >= REGULATION)) {
      const spd = bat.spd ?? 60, who = slot.pos === 'C' ? 1.7 : slot.pos === '1B' || slot.pos === 'DP' ? 1.35 : 0.7;
      const p = (inn <= 3 ? 0.08 : inn === 4 ? 0.29 : inn === 5 ? 0.35 : inn === 6 ? 0.5 : 0.65) * 0.7 * who * clamp((74 - spd) / 12, 0, 1.6) * (Math.abs(lead()) >= 7 ? 0.5 : 1) * bs.style.pr;
      if (r() < p) {
        const c = [...b.bench].sort((x, y) => bs.P.get(y).spd - bs.P.get(x).spd).slice(0, 3), id = c[Math.floor(r() * r() * c.length)];
        if (bs.P.get(id).spd > spd + 5) { b.bench.splice(b.bench.indexOf(id), 1); slot.id = id; slot.sub = 'pr'; me.id = id; log.push(['pr', me.slot, id]); }
      }
    }
  }
  if (need && (R !== need.R || (need.H != null && H !== need.H) || (need.E != null && E !== need.E))) return null;
  log.push(['end', on.filter(Boolean).length + held]);
  return { log, b, f, R, H, E, over };
}

// Pitches in a plate appearance; real games average about 3.7.
function pitches(r, kind) {
  const x = r();
  if (kind === 'ibb') return 0;
  if (kind === 'k') return x < 0.24 ? 3 : x < 0.52 ? 4 : x < 0.76 ? 5 : x < 0.91 ? 6 : 7;
  if (kind === 'bb') return x < 0.2 ? 4 : x < 0.52 ? 5 : x < 0.84 ? 6 : 7;
  if (kind === 'sh') return x < 0.55 ? 1 : x < 0.85 ? 2 : 3;
  return x < 0.19 ? 1 : x < 0.38 ? 2 : x < 0.58 ? 3 : x < 0.76 ? 4 : x < 0.89 ? 5 : x < 0.97 ? 6 : 8;
}

// Before a team takes the field: starters come back in for the men who hit or
// ran for them (once), a pinch hitter or runner now and then stays in the
// game, a coach with a late lead puts in a better glove, and in a blowout a
// few of the bench get to play.
function takeField(G, side, st, diff, inn) {
  const s = copyState(st), log = [], r = G.r;
  s.slots.forEach((x, i) => {
    if (!x.sub) return;
    delete x.sub;
    const fits = x.pos === 'DP' || canPlay(side.P.get(x.id), x.pos);
    if (!x.back && !(fits && r() < 0.17)) { x.id = x.starter; x.back = true; log.push(['re', i, x.id, x.pos]); return; }
    if (!fits) {
      const j = s.bench.findIndex(id => canPlay(side.P.get(id), x.pos));
      if (j >= 0) { x.id = s.bench.splice(j, 1)[0]; log.push(['ds', i, x.id, x.pos]); return; }
    }
    if (x.pos !== 'DP') log.push(['stay', i, x.id, x.pos]);
  });
  const blowout = Math.abs(diff) >= 6 && inn >= 4, protect = diff > 0 && diff <= 5 && inn >= 5;
  if (blowout || protect) s.slots.forEach((x, i) => {
    if (x.id !== x.starter || x.pos === 'P' || x.pos === 'DP' || x.id === s.pit) return;
    if (r() > (blowout ? 0.055 : 0.035) * side.style.def) return;
    const glove = side.P.get(x.id).fld;
    const j = s.bench.findIndex(id => { const p = side.P.get(id); return canPlay(p, x.pos) && (blowout || p.fld > glove); });
    if (j >= 0) { x.id = s.bench.splice(j, 1)[0]; log.push(['ds', i, x.id, x.pos]); }
  });
  fieldOf(s);
  return { st: s, log };
}

// ---------- games ----------

function begin(setup) {
  const { home, away, neutral = false, seed, volatility = 1, runRule = true, tiebreaker = true } = setup;
  const G = { r: rng(seed), vol: volatility, neutral, runRule, tiebreaker, sides: { home, away } };
  home.cache.clear(); away.cache.clear();
  return { G, st: { home: newState(home), away: newState(away) }, halves: [], R: { home: 0, away: 0 }, H: { home: 0, away: 0 }, E: { home: 0, away: 0 }, line: { home: [], away: [] } };
}
const other = k => (k === 'home' ? 'away' : 'home');
// The lead at which a home half inning ends the game at once.
function stopLead(M, side, inn) {
  if (side !== 'home') return null;
  if (inn >= REGULATION) return 1;
  return M.G.runRule && inn >= 5 ? 8 : null;
}
function commit(M, side, inn, pre, res) {
  const fld = other(side);
  M.st[side] = res.b; M.st[fld] = res.f;
  M.R[side] += res.R; M.H[side] += res.H; M.E[fld] += res.E; M.line[side].push(res.R);
  M.halves.push({ side, inn, log: [...pre, ...res.log] });
}
function field(M, side, inn) {
  const fld = other(side), t = takeField(M.G, M.G.sides[fld], M.st[fld], M.R[fld] - M.R[side], inn);
  return t;
}

export function playGame(setup) {
  const M = begin(setup), { G } = M;
  let ended = false, byRule = false;
  for (let inn = 1; inn <= 30 && !ended; inn++) {
    for (const side of ['away', 'home']) {
      const fld = other(side), lead = M.R[side] - M.R[fld];
      if (side === 'home') {
        if (inn >= REGULATION && lead > 0) { M.line.home.push(null); ended = true; break; }
        if (G.runRule && inn >= 5 && lead >= 8) { M.line.home.push(null); ended = byRule = true; break; }
      }
      const t = field(M, side, inn);
      let res = null; while (!res) res = half(G, G.sides[side], G.sides[fld], M.st[side], t.st, inn, side === 'home', lead, stopLead(M, side, inn));
      commit(M, side, inn, t.log, res);
      if (res.over) { ended = true; byRule = inn < REGULATION; break; }
    }
    if (ended) break;
    const d = Math.abs(M.R.home - M.R.away);
    if (G.runRule && inn >= 5 && inn < REGULATION && d >= 8) { byRule = true; break; }
    if (inn >= REGULATION && d) break;
  }
  return finish(M, byRule);
}

function finish(M, runRule) {
  const box = buildBox(M);
  return {
    homeLine: M.line.home, awayLine: M.line.away, innings: M.line.away.length, runRule,
    home: { R: M.R.home, H: M.H.home, E: M.E.home }, away: { R: M.R.away, H: M.H.away, E: M.E.away }, box,
  };
}

// ---------- a game from a line score ----------

// Play a half inning until it fits `need`, steering harder if it won't.
const TRIES = [500, 2500, 6000];
function fitHalf(M, side, inn, f0, lead, stop, need) {
  const { G } = M, fld = other(side);
  for (let g = 0; g < 3; g++) for (let i = 0; i < TRIES[g]; i++) {
    const res = half(G, G.sides[side], G.sides[fld], M.st[side], f0, inn, side === 'home', lead, stop, need, g);
    if (res) return res;
  }
  return null;
}

// How often each (hits, errors) comes with R runs, from plain half innings.
function heTable(M, side, runsWanted) {
  const { G } = M, fld = other(side), T = new Map(runsWanted.map(R => [R, new Map()]));
  for (let i = 0; i < 6000; i++) {
    const x = half(G, G.sides[side], G.sides[fld], M.st[side], M.st[fld], 1, side === 'home', 0, null);
    const m = x && T.get(x.R); if (m) { const k = x.H * 100 + x.E; m.set(k, (m.get(k) || 0) + 1); }
  }
  // Every reachable combination stays possible, with big innings filled in.
  for (const [R, m] of T) for (let h = 0; h <= R + 3; h++) for (let e = 0; e <= 4; e++) {
    const k = h * 100 + e, mid = R * 0.85 + 0.6;
    m.set(k, (m.get(k) || 0) + 0.02 * Math.exp(-((h - mid) ** 2) / 4 - e * 1.6) + 1e-9);
  }
  return T;
}
// Split a team's hits and the other team's errors across its innings.
function allocate(M, side, line, H, E) {
  const inns = line.map((v, i) => [v, i]).filter(([v]) => v !== null), T = heTable(M, side, [...new Set(inns.map(([v]) => v))]);
  const r = M.G.r, W = H + 1, V = E + 1;
  // back[i][h][e]: ways for innings i.. to use exactly h hits and e errors.
  const back = Array(inns.length + 1); back[inns.length] = new Float64Array(W * V); back[inns.length][0] = 1;
  for (let i = inns.length - 1; i >= 0; i--) {
    const a = (back[i] = new Float64Array(W * V)); let mx = 0;
    for (const [k, w] of T.get(inns[i][0])) { const dh = Math.floor(k / 100), de = k % 100; for (let h = dh; h < W; h++) for (let e = de; e < V; e++) { const v = (a[h * V + e] += w * back[i + 1][(h - dh) * V + e - de]); if (v > mx) mx = v; } }
    if (mx) for (let j = 0; j < a.length; j++) a[j] /= mx;
  }
  let h = H, e = E; const out = line.map(() => null);
  if (!(back[0][h * V + e] > 0)) return null;
  for (let i = 0; i < inns.length; i++) {
    const c = [...T.get(inns[i][0])].map(([k, w]) => { const dh = Math.floor(k / 100), de = k % 100; return [dh, de, dh <= h && de <= e ? w * back[i + 1][(h - dh) * V + e - de] : 0]; });
    let x = r() * c.reduce((n, y) => n + y[2], 0), got = c.filter(y => y[2] > 0).pop();
    for (const y of c) if (y[2] > 0 && (x -= y[2]) < 0) { got = y; break; }
    out[inns[i][1]] = { H: got[0], E: got[1] }; h -= got[0]; e -= got[1];
  }
  return out;
}

// target: { homeLine, awayLine, home: { H, E }, away: { H, E } }. The runs in
// every inning always come out exactly right. Hits and errors do too when
// they're given and possible; `exact` says whether they did.
export function gameFromLine(setup, target) {
  const { homeLine, awayLine } = target, th = target.home || {}, ta = target.away || {};
  const total = { home: homeLine.reduce((a, b) => a + (b || 0), 0), away: awayLine.reduce((a, b) => a + (b || 0), 0) };
  let best = null, bestMiss = Infinity;
  for (let attempt = 0; attempt < 6 && bestMiss > 0; attempt++) {
    const M = begin({ ...setup, seed: (setup.seed ?? Math.floor(Math.random() * 2 ** 31)) + attempt * 7919 }), { G } = M;
    const plan = {
      away: ta.H != null || th.E != null ? allocate(M, 'away', awayLine, ta.H ?? likelyH(total.away), th.E ?? likelyE(G)) : null,
      home: th.H != null || ta.E != null ? allocate(M, 'home', homeLine, th.H ?? likelyH(total.home), ta.E ?? likelyE(G)) : null,
    };
    let ok = true;
    const n = Math.max(homeLine.length, awayLine.length);
    for (let i = 0; i < n && ok; i++) for (const side of ['away', 'home']) {
      const line = side === 'home' ? homeLine : awayLine;
      if (line[i] === null || line[i] === undefined) { if (side === 'home') M.line.home.push(null); continue; }
      const inn = i + 1, lead = M.R[side] - M.R[other(side)], t = field(M, side, inn);
      // The home team's winning rally ends the game where it's won.
      const last = side === 'home' && i === homeLine.length - 1 && line[i] > 0 && lead < (stopLead(M, side, inn) ?? -99) && lead + line[i] >= (stopLead(M, side, inn) ?? 99);
      const stop = last ? stopLead(M, side, inn) : null, need = { R: line[i], ...(plan[side]?.[i] || {}) };
      const res = fitHalf(M, side, inn, t.st, lead, stop, need)
        || (plan[side] && fitHalf(M, side, inn, t.st, lead, stop, { R: line[i] }))
        || (stop !== null && fitHalf(M, side, inn, t.st, lead, null, { R: line[i] }));
      if (!res) { ok = false; break; }
      commit(M, side, inn, t.log, res);
    }
    if (!ok) continue;
    const miss = (th.H != null ? Math.abs(M.H.home - th.H) : 0) + (ta.H != null ? Math.abs(M.H.away - ta.H) : 0) + (th.E != null ? Math.abs(M.E.home - th.E) : 0) + (ta.E != null ? Math.abs(M.E.away - ta.E) : 0);
    if (miss < bestMiss) { bestMiss = miss; best = M; }
  }
  if (!best) return null;
  const res = finish(best, homeLine.length < REGULATION);
  res.exact = bestMiss === 0;
  return res;
}
// A believable total when only one of hits and errors was typed in.
const likelyH = R => Math.max(1, Math.round(R * 0.85 + 3.5));
const likelyE = G => { const x = G.r(); return x < 0.42 ? 0 : x < 0.78 ? 1 : x < 0.94 ? 2 : 3; };

// ---------- the box score ----------

// Compact, because every game keeps one:
//   ids    the players in the game; everything else points into this list
//   away / home:
//     bat  [player, slot 0-8, positions, AB, R, H, RBI, BB, K, 2B, 3B, HR, SB, CS, HBP, SF, GDP, how he came in, SH]
//     pit  [player, batters, outs, H, R, ER, BB, K, HR, HBP, pitches, WP, IBB]
//     err  [[player, errors]], pb [[catcher, passed balls]], dp, lob
//   Boxes saved before December 22, 2026 don't have the last columns or pb.
//   w, l, s  winning, losing and saving pitchers
//   plays  one list per half inning (see playText in js/boxscore.js)
export const BAT = { ID: 0, SLOT: 1, POS: 2, AB: 3, R: 4, H: 5, RBI: 6, BB: 7, K: 8, D: 9, T: 10, HR: 11, SB: 12, CS: 13, HBP: 14, SF: 15, GDP: 16, IN: 17, SH: 18 };
export const PIT = { ID: 0, BF: 1, OUTS: 2, H: 3, R: 4, ER: 5, BB: 6, K: 7, HR: 8, HBP: 9, NP: 10, WP: 11, IBB: 12 };
let boxNo = 0;
function buildBox(M) {
  const ids = [], at = new Map(), ix = id => { if (!at.has(id)) { at.set(id, ids.length); ids.push(id); } return at.get(id); };
  const side = k => {
    const s = M.G.sides[k], st = { bat: [], pit: [], err: [], pb: [], dp: 0, lob: 0 };
    s.lineup.forEach((x, i) => st.bat.push([ix(x.id), i, x.id === s.staff[0] ? 'P/DP' : x.pos, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '', 0]));
    st.pit.push([ix(s.staff[0]), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    return st;
  };
  const B = { v: Date.now() % 1e9 * 1000 + (boxNo++ % 1000), ids, away: side('away'), home: side('home'), plays: [] };
  const batRow = (S, id) => S.bat.find(x => x[0] === ix(id)), pitRow = (S, id) => S.pit.find(x => x[0] === ix(id));
  const addPos = (S, id, pos) => { const row = batRow(S, id), l = row[BAT.POS].split('/'); if (l[l.length - 1] !== pos && !(pos === 'P' && row[BAT.POS].startsWith('P/DP'))) row[BAT.POS] += `/${pos}`; };
  const enter = (S, slot, id, pos, how) => {
    if (batRow(S, id)) return addPos(S, id, pos);
    const i = S.bat.map(x => x[BAT.SLOT]).lastIndexOf(slot);
    S.bat.splice(i + 1, 0, [ix(id), slot, pos, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, how, 0]);
  };
  // Pitchers of record: whoever was pitching for each side when the lead
  // changed hands for good.
  const sc = { away: 0, home: 0 }, now = { away: M.G.sides.away.staff[0], home: M.G.sides.home.staff[0] };
  let win = null, loss = null, leader = null; const entered = { away: [], home: [] };
  const runs = (side, bat, fld, scored) => {
    const fk = other(side);
    for (const [rid, rp, er] of scored) {
      batRow(bat, rid)[BAT.R]++; const q = pitRow(fld, rp); q[PIT.R]++; q[PIT.ER] += er; sc[side]++;
      if (sc[side] === sc[fk]) { leader = null; win = loss = null; }
      else if (sc[side] === sc[fk] + 1 && leader !== side) { leader = side; win = now[side]; loss = rp; }
    }
  };
  for (const h of M.halves) {
    const bat = B[h.side], fk = other(h.side), fld = B[fk], plays = [];
    for (const e of h.log) {
      switch (e[0]) {
        case 'tb': plays.push(['tb', ix(e[1])]); break;
        case 'end': bat.lob += e[1]; plays.push(['end', e[1]]); break;
        case 'pc': now[fk] = e[1]; entered[fk].push([e[1], sc[fk] - sc[h.side]]);
          plays.push(['pc', ix(e[1]), pitRow(fld, e[1]) ? 1 : 0]);
          if (!pitRow(fld, e[1])) fld.pit.push([ix(e[1]), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
          break;
        case 'pos': addPos(fld, e[2], e[3]); if (e[3] !== 'P') plays.push(['pos', ix(e[2]), e[3]]); break;
        case 'stay': addPos(fld, e[2], e[3]); plays.push(['stay', ix(e[2]), e[3]]); break;
        case 'wp': case 'pb': {
          const i = ix(e[1]);
          if (e[0] === 'wp') pitRow(fld, e[1])[PIT.WP]++; else { const y = fld.pb.find(z => z[0] === i); if (y) y[1]++; else fld.pb.push([i, 1]); }
          runs(h.side, bat, fld, e[2]);
          plays.push([e[0], i, -1, null, e[2].map(s => ix(s[0]))]); break;
        }
        case 'ph': case 'pr': enter(bat, e[1], e[2], e[0].toUpperCase(), e[0]); plays.push([e[0], ix(e[2]), ix(M.G.sides[h.side].lineup[e[1]].id)]); break;
        case 're': plays.push(['re', ix(e[2])]); break;
        case 'ds': enter(fld, e[1], e[2], e[3], 'ds'); plays.push(['ds', ix(e[2]), e[3]]); break;
        case 'sb': batRow(bat, e[1])[BAT.SB]++; plays.push(['sb', ix(e[1])]); break;
        case 'cs': batRow(bat, e[1])[BAT.CS]++; pitRow(fld, e[2])[PIT.OUTS]++; plays.push(['cs', ix(e[1])]); break;
        case 'pa': {
          const [, , bid, pid, kind, pos, rbi, scored, outs, eby, np] = e, x = batRow(bat, bid), p = pitRow(fld, pid);
          p[PIT.BF]++; p[PIT.OUTS] += outs; p[PIT.NP] += np; x[BAT.RBI] += rbi;
          if (kind === 'bb' || kind === 'ibb') { x[BAT.BB]++; p[PIT.BB]++; if (kind === 'ibb') p[PIT.IBB]++; } else if (kind === 'hbp') { x[BAT.HBP]++; p[PIT.HBP]++; } else if (kind === 'sf') x[BAT.SF]++; else if (kind === 'sh') x[BAT.SH]++; else x[BAT.AB]++;
          if (HIT[kind]) { x[BAT.H]++; p[PIT.H]++; }
          if (kind === 'k') { x[BAT.K]++; p[PIT.K]++; }
          if (kind === 'dbl') x[BAT.D]++; if (kind === 'tri') x[BAT.T]++; if (kind === 'hr') { x[BAT.HR]++; p[PIT.HR]++; }
          if (kind === 'dp') { x[BAT.GDP]++; fld.dp++; }
          if (eby && kind === 'err') { const i = ix(eby), y = fld.err.find(z => z[0] === i); if (y) y[1]++; else fld.err.push([i, 1]); }
          runs(h.side, bat, fld, scored);
          plays.push([kind, x[0], p[0], pos, scored.map(s => ix(s[0])), eby ? ix(eby) : -1]);
        }
      }
    }
    B.plays.push(plays);
  }
  // A starter needs four innings to win (three in a shortened game).
  const W = leader, S = B[W], inns = M.line.away.length;
  let w = ix(win);
  if (S.pit.length > 1 && w === S.pit[0][0] && S.pit[0][PIT.OUTS] < (inns >= 6 ? 12 : 9)) {
    w = [...S.pit.slice(1)].sort((a, b) => (b[PIT.OUTS] - b[PIT.R] * 2) - (a[PIT.OUTS] - a[PIT.R] * 2))[0][0];
  }
  B.w = w; B.l = ix(loss); B.s = -1;
  const lastP = pitRow(S, now[W]);
  if (S.pit.length > 1 && lastP[0] !== w && lastP[PIT.OUTS] > 0) {
    const led = entered[W][entered[W].length - 1][1];
    if ((led > 0 && led <= 3) || lastP[PIT.OUTS] >= 9) B.s = lastP[0];
  }
  return B;
}
export { FIELD, pickLineup };
