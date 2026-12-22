// Persistence: the league lives in this browser's IndexedDB (falls back to
// localStorage). Export/import JSON for backups or moving devices.
//
// Box scores and rosters are most of the data, so each season's are saved
// under their own key ("deep-2016") and only written again when they change.
// This database is separate from MCS Dynasty's: both apps are served from the
// same site, and neither can touch the other's save.

const DB = 'mcs-dynasty-full', STORE = 'kv', KEY = 'league';
const deepKey = y => `deep-${y}`;
let saved = new Map(); // year -> signature of what's stored

function idb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('no indexedDB'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(req?.result); };
    t.onerror = t.onabort = () => { db.close(); reject(t.error); };
  });
}

// Changes whenever a box score is added, replaced or removed, or a roster changes.
function signature(se) {
  let n = 0, sum = 0;
  for (const g of se.games) if (g.box) { n++; sum = (sum + g.box.v * (g.id % 997 + 1)) % 9007199254740881; }
  return `${n}|${sum}|${se.rosterRev || 0}|${Object.keys(se.rosters || {}).length}`;
}
const deepOf = se => JSON.stringify({ rosters: se.rosters || null, box: Object.fromEntries(se.games.filter(g => g.box).map(g => [g.id, g.box])) });
export function attachDeep(se, text) {
  if (!text) return;
  const d = JSON.parse(text);
  if (d.rosters) se.rosters = d.rosters;
  for (const g of se.games) if (d.box[g.id]) g.box = d.box[g.id];
}
// The league without what's stored separately.
export const slim = league => JSON.stringify(league, function (k, v) { return k === 'box' || k === 'rosters' ? undefined : v; });

export async function loadLeague() {
  try {
    const league = (await tx('readonly', s => s.get(KEY))) || null;
    if (!league) return null;
    for (const [y, se] of Object.entries(league.seasons || {})) { attachDeep(se, await tx('readonly', s => s.get(deepKey(y)))); saved.set(y, signature(se)); }
    return league;
  } catch { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
}

export async function saveLeague(league) {
  league.savedAt = new Date().toISOString();
  try {
    // Everything in one transaction, so a save is never half written.
    const deep = Object.entries(league.seasons).map(([y, se]) => [y, signature(se), se]).filter(([y, sig]) => saved.get(y) !== sig).map(([y, sig, se]) => [y, sig, deepOf(se)]);
    const main = JSON.parse(slim(league));
    await tx('readwrite', s => { for (const [y, , text] of deep) s.put(text, deepKey(y)); return s.put(main, KEY); });
    for (const [y, sig] of deep) saved.set(y, sig);
  } catch (e) { console.error(e); localStorage.setItem(KEY, slim(league)); }
}

export async function clearLeague() {
  saved = new Map();
  try { await tx('readwrite', s => s.clear()); } catch { /* ignore */ }
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

// Backups hold everything, box scores included.
export function exportLeague(league) {
  const blob = new Blob([JSON.stringify(league)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(league.name || 'dynasty').replace(/\W+/g, '-')}-${league.currentYear}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
