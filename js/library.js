// The team list: schools that can be added to the dynasty with everything
// filled in. It has the schools the MCS app knew beyond the 2016 teams, plus
// whatever the commissioner loads from an MCS Dynasty backup (kept with this
// dynasty in league.library).

import { SITES } from './data.js?v=20261224153240';

// [school, abbr, mascot, color, altColor]
const L = [
  ['Auburn', 'AUB', 'Tigers', '#0C2340', '#E87722'],
  ['Boston College', 'BC', 'Eagles', '#98002E', '#BC9B6A'],
  ['Bowling Green', 'BGSU', 'Falcons', '#4F2C1D', '#FE5000'],
  ['Clemson', 'CLEM', 'Tigers', '#F56600', '#522D80'],
  ['Florida State', 'FSU', 'Seminoles', '#782F40', '#CEB888'],
  ['Fresno State', 'FRES', 'Bulldogs', '#B1102B', '#13284C'],
  ['Hawaii', 'HAW', 'Rainbow Warriors', '#024731', '#FFFFFF'],
  ['Illinois', 'ILL', 'Fighting Illini', '#E84A27', '#13294B'],
  ['Indiana State', 'INST', 'Sycamores', '#00669A', '#FFFFFF'],
  ['Louisiana', 'ULL', "Ragin' Cajuns", '#CE181E', '#0A0A0A'],
  ['Louisville', 'LOU', 'Cardinals', '#AD0000', '#000000'],
  ['Mississippi State', 'MSST', 'Bulldogs', '#660000', '#FFFFFF'],
  ['Montana', 'MONT', 'Grizzlies', '#70003C', '#A7A9AC'],
  ['NC State', 'NCST', 'Wolfpack', '#CC0000', '#000000'],
  ['New Haven', 'UNHV', 'Chargers', '#041E42', '#FFC72C'],
  ['Oklahoma State', 'OKST', 'Cowboys', '#FF7300', '#000000'],
  ['Ole Miss', 'MISS', 'Rebels', '#CE1126', '#14213D'],
  ['Oregon State', 'ORST', 'Beavers', '#DC4405', '#000000'],
  ['Penn State', 'PSU', 'Nittany Lions', '#041E42', '#FFFFFF'],
  ['South Alabama', 'USA', 'Jaguars', '#00205B', '#BF0D3E'],
  ['South Dakota State', 'SDSU', 'Jackrabbits', '#0033A0', '#FFD100'],
  ['Southern Illinois', 'SIU', 'Salukis', '#720000', '#FFFFFF'],
  ['Tennessee', 'TENN', 'Volunteers', '#FF8200', '#58595B'],
  ['UC Davis', 'UCD', 'Aggies', '#022851', '#FFBF00'],
  ['UMass', 'UMASS', 'Minutemen', '#881C1C', '#000000'],
  ['Utah', 'UTAH', 'Utes', '#CC0000', '#000000'],
  ['Utah State', 'USU', 'Aggies', '#0F2439', '#A2AAAD'],
  ['Washington', 'UW', 'Huskies', '#4B2E83', '#B7A57A'],
  ['Vanderbilt', 'VAN', 'Commodores', '#000000', '#CFAE70'],
];

export const BUILT_IN = L.map(([school, abbr, mascot, color, altColor]) => ({ school, abbr, mascot, color, altColor, stadium: SITES[school]?.[0] || '', city: SITES[school]?.[1] || '', off: 65, pit: 65, def: 65, conference: '', coach: '' }));

// Teams on the list that aren't in `teams`, A to Z. A loaded MCS team
// replaces the built-in entry of the same name.
export function libraryTeams(league, teams = {}) {
  const all = new Map(BUILT_IN.map(t => [t.school, t]));
  for (const t of league.library?.teams || []) all.set(t.school, t);
  return [...all.values()].filter(t => !teams[t.school]).sort((a, b) => a.school.localeCompare(b.school));
}

// Reads the teams and conferences out of an MCS Dynasty backup: its latest
// season (or the offseason under way). Nothing else in the backup is used.
export function readLibrary(data) {
  const se = data?.seasons?.[data.currentYear];
  if (!se?.teams || !data.conferences) throw new Error('That file is not an MCS Dynasty backup.');
  const src = data.draft?.teams || se.teams;
  const teams = Object.values(src).map(t => ({
    school: String(t.school), abbr: t.abbr || '', mascot: t.mascot || '', color: t.color, altColor: t.altColor, logoOverride: t.logoOverride || null,
    stadium: t.stadium || '', city: t.city || '', off: t.off, pit: t.pit, def: t.def, conference: t.conference || '', coach: data.coaches?.[t.coachId]?.name || t.coach || '',
  }));
  const conferences = Object.fromEntries(Object.entries(data.conferences).filter(([, c]) => !c.retired).map(([n, c]) => [n, { ...c }]));
  return { year: data.draft?.year || data.currentYear, teams, conferences };
}
