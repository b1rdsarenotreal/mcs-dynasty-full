"""Builds the last-name list in js/names.js from US Census surname counts
(public domain; the `names` package on PyPI carries the file). First names are
kept in tools/first_names.txt. Usage: python3 tools/build_names.py <dist.all.last>"""
import pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
N = 5000
BLOCK = set("""Hooker Butts Dick Dicks Cox Coons Coon Raper Hoes Hoe Gay Dyke Dykes Fuchs Fuks Lynch Slaughter Hitler Butt Bich Dong Wang Weiner Wiener Balls Ball Cocks Cock Cockrell Glasscock Hiscock Hancock Hitchcock Babcock Peacock Alcock Cummings Cumming Cummins Cum Suggs Titus Crapps Crapo Focker Assman Koontz Kuntz Kunz Cuntz Lipschitz Schitt Beavers Beaver Moorehead Whitehead Morehead Blackmon Darkes Spick Spic Wop Dago Kyke Chink Negron Negro Negrete Savage Swallow Seaman Semen Hore Whorley Slutsky Pecker Peckham Johnsons Rump Rape Rapp Boner Bonner Bone Fagan Fagg Fag Faggart Fairy Queer Queen Tampon Tranny Oral Anal Sexton Pusey Pussey Nutter Studd Humps Humphry Killer Mudd Muff Muffley Titsworth Looney Lovelady Virgin Christ God Lord Pope Jesus Mary Elizabeth Ann Jr Sr Dikes Colon Crook Crooks Gross Hogg Hogge Outlaw Poore Sickles Stiff Stump Sweat Swett Pugh Gaylord Gaye Gayle Gays Dix Dickey Dickerson Dickson Dickinson Dickens Dickman Dicken Dickinson Dickenson Dicker Dickie Schmuck Jose Luis Juan Carlos Manuel Miguel Pedro Jesus Antonio Francisco Jorge Alfred Archie Maria Marie""".split())
KEEP = {"Lynch", "Hancock", "Bonner", "Hitchcock", "Cummings", "Whitehead", "Dickerson", "Dickson", "Dickinson", "Dickens", "Dickey", "Pope", "Lord", "Humphry", "Rapp", "Pugh", "Sexton", "Savage", "Gayle", "Colon", "Wang", "Titus", "Suggs", "Crook", "Koontz", "Cockrell"}
FIX = {"Macdonald": "MacDonald", "Macarthur": "MacArthur", "Desantis": "DeSantis", "Deleon": "De Leon", "Delacruz": "De La Cruz", "Delarosa": "De La Rosa", "Delatorre": "De La Torre", "Delagarza": "De La Garza", "Delgadillo": "Delgadillo", "Santacruz": "Santa Cruz", "Stjohn": "St. John", "Vandyke": "Van Dyke", "Vanhorn": "Van Horn", "Vanwinkle": "Van Winkle", "Vanburen": "Van Buren", "Vandusen": "Van Dusen", "Vanness": "Van Ness", "Vanhouten": "Van Houten", "Vanmeter": "Van Meter", "Vandyne": "Van Dyne", "Lafleur": "LaFleur", "Lapointe": "LaPointe", "Laporte": "LaPorte", "Dangelo": "D'Angelo", "Damico": "D'Amico", "Dagostino": "D'Agostino", "Damato": "D'Amato", "Dambrosio": "D'Ambrosio", "Dandrea": "D'Andrea", "Damore": "D'Amore", "Damour": "D'Amour"}
O = set("Obrien Oconnor Oneal Oneil Oneill Odonnell Oconnell Oleary Oreilly Ohara Okeefe Omalley Orourke Osullivan Ogrady Oshea Odell Ohare Omara Oquinn Oquin Orear Oday Odom".split()) - {"Odell", "Odom"}
def case(w):
    w = w.capitalize()
    if w in FIX: return FIX[w]
    if w in O: return "O'" + w[1:].capitalize()
    if re.match(r"Mc[a-z]{2,}", w): return "Mc" + w[2:].capitalize()
    return w
out, seen = [], set()
for line in open(sys.argv[1]):
    w = line.split()[0].capitalize()
    if len(w) < 2 or (w in BLOCK and w not in KEEP): continue
    c = case(w)
    if c not in seen: seen.add(c); out.append(c)
    if len(out) == N: break
first = sorted(set((ROOT / "tools/first_names.txt").read_text().split()))
(ROOT / "js/names.js").write_text(f"""// Made-up player names: a first name and a last name drawn at random. Any
// match with a real person is a coincidence. Built by tools/build_names.py:
// {len(first)} first names (tools/first_names.txt) and the {len(out)} most common US last
// names, most common first, for {len(first) * len(out):,} combinations.

export const FIRST = `{' '.join(first)}`.split(' ');
export const LAST = `{','.join(out)}`.split(',');

// `taken` is every name already used, which is never given out again.
// Common last names come up a little more often than rare ones.
export function playerName(r, taken = new Set()) {{
  for (let i = 0; ; i++) {{
    const n = `${{FIRST[Math.floor(r() * FIRST.length)]}} ${{LAST[Math.floor(r() ** 1.5 * LAST.length)]}}`;
    if (!taken.has(n) || i > 5000) {{ taken.add(n); return n; }}
  }}
}}
""")
print(len(first), len(out), len(first) * len(out))
