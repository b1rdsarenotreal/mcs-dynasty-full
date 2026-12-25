// Where players come from: how many recruits each US state turns out, and the
// small number who come from other countries.
//
// State weights lean on the hometowns of the real US men's national team
// program (2026), which are heavy in the Great Lakes and Upper Midwest (the
// home of men's fastpitch), California and Pennsylvania, mixed with how big a
// softball state each one is. Countries and their weights come from the 2026
// men's world rankings.

// Share of US recruits, out of about 100.
export const STATE_WEIGHT = {
  'Calif.': 12, 'Mich.': 11, 'Minn.': 9.5, 'Wis.': 8, 'Pa.': 7, 'Mo.': 6, 'Fla.': 6, 'Ariz.': 4.5, 'Ill.': 4, Texas: 3.5, 'S.D.': 2.6, 'Okla.': 2.4, 'Wash.': 2.4,
  Ohio: 2.2, Iowa: 2, 'Mass.': 2, 'Ind.': 1.8, 'N.D.': 1.5, 'Neb.': 1.4, 'N.Y.': 1.4, 'Nev.': 1.4, 'Va.': 1.2, 'N.J.': 1.2, 'Md.': 1.2, 'Ala.': 1, 'Ga.': 1, 'N.C.': 1, 'Colo.': 0.8, 'Kan.': 0.8, 'La.': 0.8,
  'Ore.': 0.7, 'Tenn.': 0.7, 'S.C.': 0.6, Utah: 0.6, 'Ky.': 0.5, Hawaii: 0.5, 'Conn.': 0.4, Idaho: 0.4, 'Ark.': 0.4, 'Miss.': 0.4, 'N.M.': 0.4, 'Mont.': 0.3, 'W.Va.': 0.2,
};

const HOMES = {
  'Calif.': 'Anaheim|Bakersfield|Castro Valley|Chino Hills|Chula Vista|Corona|Fresno|Fullerton|Huntington Beach|Lakewood|Long Beach|Modesto|Norco|Oceanside|Orange|Pleasanton|Riverside|Sacramento|San Diego|San Jose|Santa Clarita|Temecula|Torrance|Visalia|Whittier|Yorba Linda',
  'Mich.': 'Ann Arbor|Bay City|Detroit|Eaton Rapids|Flint|Grand Rapids|Holland|Jackson|Kalamazoo|Lansing|Livonia|Midland|Mount Pleasant|Muskegon|Port Huron|Portland|Saginaw|Traverse City|Union City|Vassar',
  'Minn.': 'Amboy|Bemidji|Brainerd|Duluth|Lakeville|Mankato|Minneapolis|Moorhead|New Ulm|Rochester|Rosemount|St. Cloud|St. Paul|Willmar|Winona',
  'Wis.': 'Appleton|Eau Claire|Fond du Lac|Green Bay|Hudson|Janesville|Kenosha|La Crosse|Madison|Milwaukee|Oregon|Oshkosh|Wausau|Whitewater',
  'Pa.': 'Allentown|Denver|Erie|Harrisburg|Jonestown|Lancaster|Lebanon|Philadelphia|Pittsburgh|Reading|Reinholds|Scranton|York',
  'Mo.': 'Cape Girardeau|Columbia|Jefferson City|Joplin|Kansas City|Springfield|St. Louis|Union', 'S.D.': 'Aberdeen|Brookings|Mitchell|Rapid City|Sioux Falls|Tea|Yankton', 'N.D.': 'Bismarck|Fargo|Grand Forks|Minot',
  'Ill.': 'Aurora|Bloomington|Champaign|Chicago|Decatur|Joliet|Naperville|Peoria|Quincy|Rockford', Ohio: 'Akron|Ashland|Cincinnati|Cleveland|Columbus|Dayton|Lima|Toledo|Youngstown', 'Ind.': 'Bloomington|Elkhart|Evansville|Fishers|Fort Wayne|Indianapolis|South Bend',
  Iowa: 'Ames|Cedar Rapids|Davenport|Des Moines|Dubuque|Iowa City', 'Neb.': 'Grand Island|Hastings|Kearney|Lincoln|Omaha', 'Kan.': 'Lawrence|Overland Park|Topeka|Wichita',
  'Fla.': 'Bradenton|Clearwater|Fort Myers|Gainesville|Jacksonville|Lakeland|Miami|Naples|Ocala|Orlando|Pensacola|Tallahassee|Tampa|Wesley Chapel', 'Ariz.': 'Chandler|Gilbert|Glendale|Mesa|Peoria|Phoenix|Prescott|Scottsdale|Tucson|Yuma',
  Texas: 'Allen|Amarillo|Austin|Beaumont|Corpus Christi|Dallas|El Paso|Fort Worth|Frisco|Georgetown|Houston|Katy|Lubbock|McKinney|Midland|Pearland|Round Rock|San Antonio|Tomball|Waco', 'Okla.': 'Broken Arrow|Edmond|Glenpool|Lawton|Moore|Norman|Oklahoma City|Stillwater|Tulsa',
  'Wash.': 'Bellingham|Bremerton|Seattle|Spokane|Tacoma|Yakima', 'Ore.': 'Bend|Eugene|Portland|Salem', 'Nev.': 'Henderson|Las Vegas|Reno|Sparks', 'Mass.': 'Boston|North Andover|Springfield|Worcester', 'N.Y.': 'Albany|Buffalo|Rochester|Syracuse|Utica',
  'N.J.': 'Edison|Toms River|Trenton', 'Md.': 'Baltimore|Frederick|Hagerstown', 'Va.': 'Harrisonburg|Norfolk|Richmond|Roanoke|Virginia Beach', 'Ala.': 'Auburn|Birmingham|Huntsville|Mobile|Rainsville', 'Ga.': 'Alpharetta|Athens|Atlanta|Buford|Columbus|Macon|Savannah',
  'N.C.': 'Asheville|Charlotte|Fayetteville|Greensboro|Raleigh|Wilmington', 'S.C.': 'Charleston|Columbia|Conway|Greenville', 'Tenn.': 'Chattanooga|Clarksville|Knoxville|Memphis|Nashville', 'Colo.': 'Boulder|Colorado Springs|Denver|Greeley', 'La.': 'Baton Rouge|Houma|Lafayette|Lake Charles|New Orleans|Shreveport',
  Utah: 'Logan|Ogden|Provo|Salt Lake City|St. George', 'Ky.': 'Bowling Green|Lexington|Louisville|Owensboro', Hawaii: 'Hilo|Honolulu', 'Conn.': 'Hartford|New Haven', Idaho: 'Boise|Idaho Falls', 'Ark.': 'Fayetteville|Jonesboro|Little Rock', 'Miss.': 'Gulfport|Jackson|Oxford', 'N.M.': 'Albuquerque|Las Cruces', 'Mont.': 'Billings|Missoula', 'W.Va.': 'Charleston|Morgantown',
};
const STATES = Object.entries(STATE_WEIGHT), TOTAL = STATES.reduce((n, [, w]) => n + w, 0);
const pickW = (r, list, total) => { let x = r() * total; for (const [k, w] of list) if ((x -= w) < 0) return k; return list[0][0]; };
export function usHome(r) { const st = pickW(r, STATES, TOTAL), l = HOMES[st].split('|'); return `${l[Math.floor(r() * l.length)]}, ${st}`; }

// A hometown in one state, or null if there's no list for it.
export function homeIn(r, state) { const l = HOMES[state]?.split('|'); return l ? `${l[Math.floor(r() * l.length)]}, ${state}` : null; }

// ---------- international players ----------

// About one recruit in fifteen, and nearly half of those are Canadian (about one
// player in 33): it's next door. Of the rest, the world's best softball countries
// send the most and the best; Japan hardly any, because its players have a
// strong path at home.
export const INTL_SHARE = 0.065;
// `points` are world ranking points (2026). `send` is how likely players are to
// come to a US college compared with the ranking.
export const COUNTRIES = {
  VEN: { name: 'Venezuela', points: 2797, send: 1 }, CAN: { name: 'Canada', points: 2347, send: 5.9, edge: 2 }, ARG: { name: 'Argentina', points: 2146, send: 1 }, MEX: { name: 'Mexico', points: 1955, send: 1 },
  NZL: { name: 'New Zealand', points: 1884, send: 1 }, AUS: { name: 'Australia', points: 1828, send: 1 }, CZE: { name: 'Czechia', points: 1466, send: 1 }, DOM: { name: 'Dominican Republic', points: 1027, send: 1 },
  SGP: { name: 'Singapore', points: 980, send: 1 }, COL: { name: 'Colombia', points: 796, send: 1 }, GUA: { name: 'Guatemala', points: 660, send: 1 }, DEN: { name: 'Denmark', points: 486, send: 1 }, JPN: { name: 'Japan', points: 3128, send: 0.06 },
};
const CLIST = Object.entries(COUNTRIES).map(([k, c]) => [k, c.points * c.send]), CTOTAL = CLIST.reduce((n, [, w]) => n + w, 0);
export const pickCountry = r => pickW(r, CLIST, CTOTAL);
// Rating points a player from a country has over a typical recruit: a coach
// only brings someone that far for a reason, and stronger countries send
// better players (about +1.5 from Denmark to +4 from Venezuela). Canada is close
// enough that coaches bring in good players there, not only the best (`edge`).
export const countryEdge = k => COUNTRIES[k].edge ?? 1 + (COUNTRIES[k].points / 2800) * 3;
// Where the Canadian hometowns are, since they're close enough for distance to
// matter in recruiting.
const CANADA = {
  'Guelph, Ont.': [43.55, -80.25], 'Kitchener, Ont.': [43.45, -80.49], 'London, Ont.': [42.98, -81.25], 'Owen Sound, Ont.': [44.57, -80.94], 'Ottawa, Ont.': [45.42, -75.70],
  'Toronto, Ont.': [43.65, -79.38], 'Hamilton, Ont.': [43.26, -79.87], 'Windsor, Ont.': [42.31, -83.04], 'Napanee, Ont.': [44.25, -76.95], 'Thunder Bay, Ont.': [48.38, -89.25],
  'Saskatoon, Sask.': [52.13, -106.67], 'Regina, Sask.': [50.45, -104.62], 'Prince Albert, Sask.': [53.20, -105.75], 'Calgary, Alta.': [51.05, -114.07], 'Edmonton, Alta.': [53.55, -113.49], 'Red Deer, Alta.': [52.27, -113.81], 'Winnipeg, Man.': [49.90, -97.14],
  'Halifax, N.S.': [44.65, -63.58], 'Sydney, N.S.': [46.14, -60.19], 'Moncton, N.B.': [46.09, -64.78], 'Charlottetown, P.E.I.': [46.24, -63.13], "St. John's, N.L.": [47.56, -52.71], 'Quebec City, Que.': [46.81, -71.21], 'Victoria, B.C.': [48.43, -123.37], 'Surrey, B.C.': [49.19, -122.85], 'Vancouver, B.C.': [49.28, -123.12],
};
export const canadaPoint = home => CANADA[String(home).replace(/, Canada$/, '')] || null;
