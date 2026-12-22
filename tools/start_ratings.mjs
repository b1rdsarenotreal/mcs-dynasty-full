// How the 2016 starting ratings lean on where real talent comes from.
//
// The owner supplied the hometowns of the US men's national team program
// (players and coaches, 2026). Only the places are kept here, no names. Each
// school gets a "local talent" score, how many of those people grew up within
// reach, and its OFF, PIT and DEF move by up to a few points from the original
// guesses. The league average stays where it was.
// Already applied to `T` in js/data.js (December 2026). Kept as the record of
// how; don't apply it again.
import { SITES } from '../js/data.js';
import { cityPoint, miles } from '../js/geo.js';

// [lat, lng, weight, pitcher]; coaches count half. State-only entries sit at a
// central city of the state's softball country.
export const TALENT = [
  // California
  [34, -118, 1], [34, -118, 1], [34, -118, 1], [33.97, -118.03, 1], [33.77, -118.19, 1], [37.7, -122.09, 0.5], [35.37, -119.02, 0.5],
  // Michigan
  [42.51, -84.66, 1], [42.03, -85.14, 1], [42.87, -84.9, 1, 1], [43.37, -83.58, 1], [42.9, -84.8, 1],
  // Minnesota
  [44.95, -93.09, 1, 1], [44.95, -93.09, 1], [43.89, -94.16, 1], [44.98, -93.27, 1], [44.74, -93.13, 0.5],
  // Pennsylvania
  [40.23, -76.14, 1], [40.27, -76.12, 1], [40.4, -76.5, 1], [40.41, -76.48, 1, 1],
  // Wisconsin
  [44.97, -92.76, 1], [44.97, -92.76, 1], [42.93, -89.38, 1],
  // Florida
  [29.65, -82.32, 1, 1], [25.76, -80.19, 1, 1], [28.24, -82.33, 1],
  // Missouri
  [37.31, -89.52, 1], [38.44, -91.01, 1], [39.1, -94.58, 1],
  // Arizona
  [34.54, -112.47, 1], [32.69, -114.62, 1],
  // one each
  [42.7, -71.14, 1], [42.3, -71.8, 0.5], [39.53, -119.81, 1], [36.0, -96.0, 1], [43.45, -96.89, 1], [39.84, -88.95, 1], [47.57, -122.63, 1],
  [47.93, -97.03, 0.5], [39.2, -76.7, 0.5], [34.49, -85.84, 0.5], [40.2, -74.6, 0.5], [37.54, -77.44, 0.5],
  // Baja California and Ontario, across the border from US schools
  [31.87, -116.6, 1, 1], [43.55, -80.25, 0.5],
];
const reach = (p, l) => l.reduce((n, [a, b, w]) => n + w * Math.exp(-((miles(p, [a, b]) / 260) ** 1.3)), 0);

// { school: [dOFF, dPIT, dDEF] }
// Drops stop at 5: the list is short, so a state missing from it says less than
// a state that shows up five times.
export function adjustments(rows) {
  const at = Object.fromEntries(rows.map(r => [r[0], cityPoint(SITES[r[0]][1])]));
  const z = l => { const v = rows.map(r => Math.sqrt(reach(at[r[0]], l))), m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); return Object.fromEntries(rows.map((r, i) => [r[0], (v[i] - m) / sd])); };
  const all = z(TALENT), arms = z(TALENT.filter(x => x[3])), cap = x => Math.max(-5, Math.min(6, Math.round(x)));
  return Object.fromEntries(rows.map(([s]) => [s, [cap(all[s] * 4), cap(all[s] * 2.6 + arms[s] * 1.6), cap(all[s] * 3)]]));
}
