// Starting league: the 2016 teams, conferences and head coaches. Colors are
// each school's real colors; OFF / PIT / DEF are starting ratings (40–99).

export const START_YEAR = 2016;

export const CONFERENCES = {
  'Big 12':   { abbr: 'B12', color: '#B3261E' },
  'Big Ten':  { abbr: 'B1G', color: '#0088CE' },
  'Big West': { abbr: 'BW',  color: '#0E7C86' },
  'Horizon':  { abbr: 'HL',  color: '#E87722' },
  'MAC':      { abbr: 'MAC', color: '#00843D' },
  'Sun Belt': { abbr: 'SBC', color: '#C99700' },
};

// [school, conference, abbr, mascot, color, altColor, OFF, PIT, DEF]
// The ratings are MCS Dynasty's 2016 ones moved by up to 6 points for how much
// real US national team talent comes from near each school (already applied;
// see tools/start_ratings.mjs).
const T = [
  ['Missouri', 'Big 12', 'MIZ', 'Tigers', '#000000', '#F1B82D', 76, 77, 75],
  ['Northern Colorado', 'Big 12', 'UNCO', 'Bears', '#013C65', '#F6B000', 57, 58, 56],
  ['Oklahoma', 'Big 12', 'OU', 'Sooners', '#841617', '#FDF9D8', 85, 81, 81],
  ['Texas', 'Big 12', 'TEX', 'Longhorns', '#BF5700', '#FFFFFF', 79, 83, 78],
  ['Texas A&M', 'Big 12', 'TAMU', 'Aggies', '#500000', '#FFFFFF', 77, 77, 76],
  ['Texas Tech', 'Big 12', 'TTU', 'Red Raiders', '#CC0000', '#000000', 73, 71, 71],
  ['Indiana', 'Big Ten', 'IND', 'Hoosiers', '#990000', '#EEEDEB', 71, 72, 71],
  ['Iowa', 'Big Ten', 'IOWA', 'Hawkeyes', '#000000', '#FFCD00', 72, 70, 70],
  ['Michigan', 'Big Ten', 'MICH', 'Wolverines', '#00274C', '#FFCB05', 84, 86, 81],
  ['Michigan State', 'Big Ten', 'MSU', 'Spartans', '#18453B', '#FFFFFF', 70, 71, 70],
  ['Minnesota', 'Big Ten', 'MINN', 'Golden Gophers', '#7A0019', '#FFCC33', 79, 82, 77],
  ['Nebraska', 'Big Ten', 'NEB', 'Cornhuskers', '#E41C38', '#FDF2D9', 77, 75, 75],
  ['Ohio State', 'Big Ten', 'OSU', 'Buckeyes', '#BB0000', '#666666', 74, 73, 75],
  ['Wisconsin', 'Big Ten', 'WIS', 'Badgers', '#C5050C', '#FFFFFF', 71, 72, 69],
  ['Arizona', 'Big West', 'ARIZ', 'Wildcats', '#0C234B', '#AB0520', 82, 78, 79],
  ['Arizona State', 'Big West', 'ASU', 'Sun Devils', '#8C1D40', '#FFC627', 76, 75, 75],
  ['Cal State Fullerton', 'Big West', 'CSUF', 'Titans', '#00274C', '#FF7900', 78, 80, 80],
  ['Long Beach State', 'Big West', 'LBSU', 'Beach', '#000000', '#F0B323', 75, 75, 74],
  ['Stanford', 'Big West', 'STAN', 'Cardinal', '#8C1515', '#FFFFFF', 77, 77, 78],
  ['UC Santa Barbara', 'Big West', 'UCSB', 'Gauchos', '#003660', '#FEBC11', 69, 70, 69],
  ['UCLA', 'Big West', 'UCLA', 'Bruins', '#2D68C4', '#F2A900', 90, 87, 88],
  ['Bemidji State', 'Horizon', 'BSU', 'Beavers', '#005A43', '#FFFFFF', 53, 54, 53],
  ['Detroit Mercy', 'Horizon', 'UDM', 'Titans', '#A6192E', '#002D72', 61, 62, 60],
  ['Green Bay', 'Horizon', 'GB', 'Phoenix', '#006A4E', '#FFFFFF', 66, 67, 64],
  ['Milwaukee', 'Horizon', 'MILW', 'Panthers', '#000000', '#FFBD00', 65, 66, 65],
  ['Minnesota State', 'Horizon', 'MNSU', 'Mavericks', '#4E2683', '#FFC72C', 63, 66, 61],
  ['Oakland', 'Horizon', 'OAK', 'Golden Grizzlies', '#000000', '#B59A57', 67, 68, 65],
  ['Robert Morris', 'Horizon', 'RMU', 'Colonials', '#14234B', '#A6192E', 62, 62, 61],
  ['St. Cloud State', 'Horizon', 'SCSU', 'Huskies', '#B7121F', '#000000', 60, 62, 60],
  ['St. Thomas', 'Horizon', 'STMN', 'Tommies', '#510C76', '#97999B', 65, 66, 64],
  ['UW–Whitewater', 'Horizon', 'UWW', 'Warhawks', '#44156A', '#FFFFFF', 59, 59, 58],
  ['Central Michigan', 'MAC', 'CMU', 'Chippewas', '#6A0032', '#FFC82E', 69, 71, 67],
  ['Kent State', 'MAC', 'KENT', 'Golden Flashes', '#002664', '#EAAB00', 67, 68, 66],
  ['North Dakota State', 'MAC', 'NDSU', 'Bison', '#0A5640', '#FFC72A', 64, 66, 63],
  ['Northern Illinois', 'MAC', 'NIU', 'Huskies', '#C8102E', '#000000', 66, 65, 64],
  ['UMKC', 'MAC', 'UMKC', 'Roos', '#004B87', '#FFC72C', 57, 57, 57],
  ['Western Michigan', 'MAC', 'WMU', 'Broncos', '#6C4023', '#B5A167', 65, 66, 64],
  ['Central Florida', 'Sun Belt', 'UCF', 'Knights', '#000000', '#BA9B37', 71, 75, 71],
  ['Coastal Carolina', 'Sun Belt', 'CCU', 'Chanticleers', '#006F71', '#A27752', 68, 67, 68],
  ['Florida', 'Sun Belt', 'FLA', 'Gators', '#0021A5', '#FA4616', 83, 88, 83],
  ['Houston', 'Sun Belt', 'HOU', 'Cougars', '#C8102E', '#FFFFFF', 66, 67, 67],
  ['James Madison', 'Sun Belt', 'JMU', 'Dukes', '#450084', '#CBB677', 73, 75, 71],
  ['LSU', 'Sun Belt', 'LSU', 'Tigers', '#461D7C', '#FDD023', 79, 80, 78],
  ['Saint Louis', 'Sun Belt', 'SLU', 'Billikens', '#003DA5', '#FFFFFF', 64, 64, 64],
  ['Texas State', 'Sun Belt', 'TXST', 'Bobcats', '#501214', '#8D734A', 65, 66, 65],
];

// Home fields: [stadium, city]. Most are the school's softball stadium; a
// school without a softball team gets its baseball park. Teams added later
// pick these up by name, and every field can be edited on the team page.
export const SITES = {
  'Arizona': ['Rita Hillenbrand Memorial Stadium', 'Tucson, Ariz.'],
  'Arizona State': ['Alberta B. Farrington Softball Stadium', 'Tempe, Ariz.'],
  'Auburn': ['Jane B. Moore Field', 'Auburn, Ala.'],
  'Bemidji State': ['Chet Anderson Stadium', 'Bemidji, Minn.'],
  'Boston College': ['Harrington Athletics Village', 'Boston, Mass.'],
  'Bowling Green': ['Meserve Field', 'Bowling Green, Ohio'],
  'Cal State Fullerton': ['Anderson Family Field', 'Fullerton, Calif.'],
  'Central Florida': ['UCF Softball Complex', 'Orlando, Fla.'],
  'Central Michigan': ['Margo Jonker Stadium', 'Mount Pleasant, Mich.'],
  'Clemson': ['McWhorter Stadium', 'Clemson, S.C.'],
  'Coastal Carolina': ['St. John Stadium', 'Conway, S.C.'],
  'Detroit Mercy': ['Buysse Ballpark', 'Detroit, Mich.'],
  'Florida': ['Katie Seashole Pressly Stadium', 'Gainesville, Fla.'],
  'Florida State': ['JoAnne Graf Field', 'Tallahassee, Fla.'],
  'Fresno State': ['Margie Wright Diamond', 'Fresno, Calif.'],
  'Green Bay': ['King Park', 'Green Bay, Wis.'],
  'Hawaii': ['Rainbow Wahine Softball Stadium', 'Honolulu, Hawaii'],
  'Houston': ['Cougar Softball Stadium', 'Houston, Texas'],
  'Illinois': ['Eichelberger Field', 'Champaign, Ill.'],
  'Indiana': ['Andy Mohr Field', 'Bloomington, Ind.'],
  'Indiana State': ['Price Field', 'Terre Haute, Ind.'],
  'Iowa': ['Bob Pearl Field', 'Iowa City, Iowa'],
  'James Madison': ['Veterans Memorial Park', 'Harrisonburg, Va.'],
  'Kent State': ['Devine Diamond', 'Kent, Ohio'],
  'LSU': ['Tiger Park', 'Baton Rouge, La.'],
  'Long Beach State': ['LBSU Softball Complex', 'Long Beach, Calif.'],
  'Louisiana': ['Lamson Park', 'Lafayette, La.'],
  'Louisville': ['Ulmer Stadium', 'Louisville, Ky.'],
  'Michigan': ['Alumni Field', 'Ann Arbor, Mich.'],
  'Michigan State': ['Secchia Stadium', 'East Lansing, Mich.'],
  'Milwaukee': ['Henry Aaron Field', 'Milwaukee, Wis.'],
  'Minnesota': ['Jane Sage Cowles Stadium', 'Minneapolis, Minn.'],
  'Minnesota State': ['MSU Softball Diamond', 'Mankato, Minn.'],
  'Mississippi State': ['Nusz Park', 'Starkville, Miss.'],
  'Missouri': ['Mizzou Softball Stadium', 'Columbia, Mo.'],
  'Montana': ['Grizzly Softball Field', 'Missoula, Mont.'],
  'NC State': ['Dail Softball Stadium', 'Raleigh, N.C.'],
  'Nebraska': ['Bowlin Stadium', 'Lincoln, Neb.'],
  'New Haven': ['New Haven Softball Field', 'West Haven, Conn.'],
  'North Dakota State': ['Tharaldson Park', 'Fargo, N.D.'],
  'Northern Colorado': ['Jackson Field', 'Greeley, Colo.'],
  'Northern Illinois': ['Mary M. Bell Field', 'DeKalb, Ill.'],
  'Oakland': ['Oakland Softball Field', 'Rochester, Mich.'],
  'Ohio State': ['Buckeye Field', 'Columbus, Ohio'],
  'Oklahoma': ['Marita Hynes Field', 'Norman, Okla.'],
  'Oklahoma State': ['Cowgirl Stadium', 'Stillwater, Okla.'],
  'Ole Miss': ['Ole Miss Softball Complex', 'Oxford, Miss.'],
  'Oregon State': ['Kelly Field', 'Corvallis, Ore.'],
  'Penn State': ['Beard Field', 'University Park, Pa.'],
  'Robert Morris': ['NAC Softball Field', 'Moon Township, Pa.'],
  'Saint Louis': ['Billiken Sports Center', 'St. Louis, Mo.'],
  'South Alabama': ['Jaguar Field', 'Mobile, Ala.'],
  'South Dakota State': ['Jerald T. Moriarty Field', 'Brookings, S.D.'],
  'Southern Illinois': ['Charlotte West Stadium', 'Carbondale, Ill.'],
  'St. Cloud State': ['Selke Field', 'St. Cloud, Minn.'],
  'St. Thomas': ['South Field', 'St. Paul, Minn.'],
  'Stanford': ['Smith Family Stadium', 'Stanford, Calif.'],
  'Tennessee': ['Sherri Parker Lee Stadium', 'Knoxville, Tenn.'],
  'Texas': ['McCombs Field', 'Austin, Texas'],
  'Texas A&M': ['Davis Diamond', 'College Station, Texas'],
  'Texas State': ['Bobcat Softball Stadium', 'San Marcos, Texas'],
  'Texas Tech': ['Rocky Johnson Field', 'Lubbock, Texas'],
  'UC Davis': ['La Rue Field', 'Davis, Calif.'],
  'UC Santa Barbara': ['Caesar Uyesaka Stadium', 'Santa Barbara, Calif.'],
  'UCLA': ['Easton Stadium', 'Los Angeles, Calif.'],
  'UMass': ['Sortino Field', 'Amherst, Mass.'],
  'UMKC': ['MLB Urban Youth Academy', 'Kansas City, Mo.'],
  'UW–Whitewater': ['van Steenderen Softball Complex', 'Whitewater, Wis.'],
  'Utah': ['Dumke Family Softball Stadium', 'Salt Lake City, Utah'],
  'Utah State': ['LaRee and LeGrand Johnson Field', 'Logan, Utah'],
  'Vanderbilt': ['Hawkins Field', 'Nashville, Tenn.'],
  'Washington': ['Husky Softball Stadium', 'Seattle, Wash.'],
  'Western Michigan': ['Ebert Field', 'Kalamazoo, Mich.'],
  'Wisconsin': ['Goodman Diamond', 'Madison, Wis.'],
};

// Names the logo list may know a school by.
export const LOGO_ALIASES = { 'Central Florida': 'UCF' };

// Head coaches for the first season (editable in the app).
export const COACHES = {
  'Missouri': 'Ehren Earleywine',
  'Northern Colorado': 'Travis Owen',
  'Oklahoma': 'JT Gasso',
  'Texas': 'Craig Snider',
  'Texas A&M': 'Gerry Glasco',
  'Texas Tech': 'Ruben Felix',
  'Indiana': 'Mike Perniciaro',
  'Iowa': 'Tim Keirnan',
  'Michigan': 'Bonnie Tholl',
  'Michigan State': 'Scot Thomas',
  'Minnesota': 'Derek Mayson',
  'Nebraska': 'Darren Mueller',
  'Ohio State': 'Troy Whitt',
  'Wisconsin': 'Randy Schneider',
  'Arizona': 'Caitlin Lowe',
  'Arizona State': 'Robert Wagner',
  'Cal State Fullerton': 'Jorge Araujo',
  'Long Beach State': 'Landy Rodriguez',
  'Stanford': 'Matthew Ratliff',
  'UC Santa Barbara': 'Michael Johnson',
  'UCLA': 'Kirk Walker',
  'Bemidji State': 'Rick Supinski',
  'Detroit Mercy': 'Marcus Tan',
  'Green Bay': 'Roman Foore',
  'Milwaukee': 'Nate Devine',
  'Minnesota State': 'Tim Keirnan',
  'Oakland': 'Jay Miller',
  'Robert Morris': 'Craig Coleman',
  'St. Cloud State': 'Greg Hicks',
  'St. Thomas': 'Jim Tschida',
  'UW–Whitewater': 'Bryson DuCharme',
  'Central Michigan': 'Nickey McCurry',
  'Kent State': 'Kyle Gross',
  'North Dakota State': 'Darren Muelle',
  'Northern Illinois': 'Mike Steuerwald',
  'UMKC': 'Kristopher Walushka',
  'Western Michigan': 'Andrew Kirkpatrick',
  'Central Florida': 'Tommy Santiago',
  'Coastal Carolina': 'Ronald Hackeatt',
  'Florida': 'Cody Dent',
  'Houston': 'JD Artega',
  'James Madison': 'Brandon Cohen',
  'LSU': 'Howard Dobson',
  'Saint Louis': 'Avon Meacham',
  'Texas State': 'Douglas Allin',
};

export function makeTeam({ school, conference, abbr, mascot = '', coach = '', coachId = null, color = '#555555', altColor = '#dddddd', off = 65, pit = 65, def = 65, stadium, city }) {
  const known = SITES[school] || [];
  return {
    school, conference, abbr: abbr || school.replace(/[^A-Za-z ]/g, '').split(/\s+/).map(w => w[0]).join('').slice(0, 4).toUpperCase(),
    mascot, coach, coachId, color, altColor, off, pit, def, base: { off, pit, def }, logoOverride: null,
    stadium: stadium || known[0] || '', city: city || known[1] || '',
  };
}

// Gives a team its home field from SITES if it has none yet (older saves).
export function fillSite(t) {
  if (t.stadium !== undefined && t.city !== undefined) return;
  const known = SITES[t.school] || [];
  t.stadium ??= known[0] || '';
  t.city ??= known[1] || '';
}

export function seedTeams() {
  const teams = {};
  for (const [school, conference, abbr, mascot, color, altColor, off, pit, def] of T) {
    teams[school] = makeTeam({ school, conference, abbr, mascot, coach: COACHES[school] || '', color, altColor, off, pit, def });
  }
  return teams;
}
