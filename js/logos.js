// Team logos. Primary source: the college football logo list at
// https://gist.github.com/saiemgilani/c6596f0e1c8b148daabc2b7f1e6f6add
// (ESPN logo URLs keyed by school and alternate names). It's fetched once and
// cached in this browser. ESPN's logos for the schools it misses (mostly ones
// without football) and for conferences are listed here. Anything else shows
// its initials until the commissioner adds a logo.

const GIST_RAW = 'https://gist.githubusercontent.com/saiemgilani/c6596f0e1c8b148daabc2b7f1e6f6add/raw/logos';
const CACHE_KEY = 'mcs-full-logo-table-v1';
const MAX_AGE = 30 * 24 * 3600 * 1000;

// ESPN's number for schools the list doesn't have, or has under another name.
// Each was checked by eye (December 2026).
const ESPN = 'https://a.espncdn.com/i/teamlogos/';
const ESPN_ID = {
  'Bemidji State': 132, 'Cal State Fullerton': 2239, 'Detroit Mercy': 2174, 'Florida State': 52, 'Fresno State': 278, 'Green Bay': 2739, Hawaii: 62, 'Long Beach State': 299, Milwaukee: 270,
  'New Haven': 2441, Oakland: 2473, 'Penn State': 213, 'Saint Louis': 139, 'South Dakota State': 2571, 'Southern Illinois': 79, 'St. Thomas': 2900, 'UC Santa Barbara': 2540, UMass: 113, UMKC: 140, 'UW–Whitewater': 2745,
};
// Conference names, lowercase without "conference" or "league", to ESPN's file.
const CONF_FILE = {
  'big 12': 'big_12', 'big ten': 'big_ten', 'big west': 'big_west', horizon: 'horizon', mac: 'mid_american', 'mid-american': 'mid_american', 'sun belt': 'sun_belt',
  sec: 'sec', southeastern: 'sec', acc: 'acc', 'atlantic coast': 'acc', 'pac-12': 'pac_12', american: 'american', 'mountain west': 'mountain_west', 'conference usa': 'conference_usa', 'c-usa': 'conference_usa',
  'big east': 'big_east', summit: 'summit', 'missouri valley': 'missouri_valley', 'big sky': 'big_sky', 'atlantic 10': 'atlantic_10', wac: 'wac', 'western athletic': 'wac',
};

let table = null; // lowercased name -> { light, dark, color, altColor }

const https = u => (u ? String(u).replace(/^http:\/\//i, 'https://') : null);
const norm = s => String(s || '').trim().toLowerCase();

export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); if (row.some(x => x !== '')) rows.push(row); }
  return rows;
}

export function buildTable(csvText) {
  const [header, ...rows] = parseCSV(csvText);
  const col = name => header.findIndex(h => h.trim().toLowerCase() === name);
  const iSchool = col('school'), iLogo = col('logo'), iDark = col('logos[1]'), iColor = col('color'), iAlt = col('alt_color');
  const altCols = ['alt_name1', 'alt_name2', 'alt_name3', 'abbreviation'].map(col).filter(i => i >= 0);
  const out = {};
  for (const r of rows) {
    const entry = { light: https(r[iLogo]), dark: https(r[iDark]) || https(r[iLogo]), color: r[iColor] || null, altColor: r[iAlt] || null };
    if (!entry.light) continue;
    const school = norm(r[iSchool]);
    if (school) out[school] = entry;
    for (const i of altCols) { const k = norm(r[i]); if (k && !(k in out)) out[k] = entry; }
  }
  return out;
}

export async function loadLogoTable({ force = false } = {}) {
  if (table && !force) return table;
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (cached && !force && Date.now() - cached.at < MAX_AGE) return (table = cached.table);
  } catch { /* ignore */ }
  try {
    const res = await fetch(GIST_RAW);
    if (!res.ok) throw new Error(String(res.status));
    table = buildTable(await res.text());
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), table })); } catch { /* quota */ }
  } catch {
    table = table || {};
  }
  return table;
}

// Returns a logo URL or null: the commissioner's own logo first, then the list.
export function logoFor(team, aliases = {}) {
  if (!team) return null;
  if (team.logoOverride) return https(team.logoOverride);
  if (Object.hasOwn(ESPN_ID, team.school)) return `${ESPN}ncaa/500/${ESPN_ID[team.school]}.png`;
  const hit = table?.[norm(team.school)] || table?.[norm(aliases[team.school])];
  return hit ? hit.light : null;
}

// A conference's own logo first, then ESPN's for its name, or null.
// The NCAA's wordmark for regionals and super regionals: the commissioner's own
// link (Settings) or Wikimedia's copy. Only ever linked to, like every other logo.
export const NCAA_LOGO = 'https://upload.wikimedia.org/wikipedia/commons/3/33/NCAA_wordmark_blue.svg';
export const ncaaLogoFor = league => (/^https?:/i.test(league.ncaaLogo || '') ? league.ncaaLogo : NCAA_LOGO);
export function confLogoFor(name, info) {
  if (info?.logo) return https(info.logo);
  const n = norm(name), f = CONF_FILE[n] || CONF_FILE[n.replace(/ (conference|league)$/, '')];
  return f ? `${ESPN}ncaa_conf/500/${f}.png` : null;
}
