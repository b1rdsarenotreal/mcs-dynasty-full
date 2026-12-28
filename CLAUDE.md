# MCS Dynasty Full

A player-level version of MCS Dynasty. It started as a copy of
b1rdsarenotreal/mcs-dyansty (December 2026) and keeps its schedule, standings,
polls, postseason and UI.

**It is not synced with MCS Dynasty or SACAA Dynasty.** The owner wants MCS
Dynasty kept as it is. Don't port changes in either direction unless asked.

## How players fit in

- `js/roster.js`: players and lineups. `season.rosters[school] = { base,
  players }`. A player's rating today = his number + (team rating - base), so
  in-season form moves the team and its players together.
- `js/game.js`: the game engine. Each half inning returns a play log and new
  states without changing the old ones; the box score is only ever built from
  the log. `gameFromLine` replays half innings until they fit a line score.
  Its `BASE` rates are tuned so results match `js/sim.js` (the MCS engine,
  kept for `winProbability`, `ovr` and as the yardstick in tests).
- `js/lineups.js`: game day (tired arms, starter, lineup). `js/stats.js`:
  season stats from box scores. `js/boxscore.js`, `js/views-players.js`: pages.
- `js/awards.js`, `js/views-awards.js`: season awards, worked out from box
  scores and kept in `season.awards`. Nothing is given out before the last
  conference tournament ends (conference) or a champion is crowned (national);
  settled conference awards don't move during the NCAA tournament. WAR is
  35% of a player's case (`WAR_SHARE`; the owner: one reason among several, not
  the only one). Finished seasons keep their winners if `VERSION` or the formula
  changes, except ones picked before version `REPICK`: the owner asked for every
  older award to be picked again when WAR came in. Don't raise `REPICK` unless asked. A
  conference's all-freshman team is its best freshmen at any position
  (`freshTeam`).
  **The owner's rule: no pitcher with a losing record wins any award**, bar his
  conference's all-freshman team (`okArm`).
- `awards.ws` (`worldSeries` in `js/awards.js`): MCSWS Most Outstanding Player and
  all-tournament team. The owner: only postseason stats. NCAA tournament games,
  the MCSWS counting twice; `CHAMP_EDGE` makes about 85% of the winners champions.
  About half are pitchers.
  Finished seasons without it gain it (`had.ws === undefined`).
- `season.awardCalls` (`setAwardCall`): the commissioner's own national winners, laid over
  `season.awards` by `awardsOf`; `season.awards` itself always stays the numbers' picks.
  Losing-record pitchers aren't offered.
- `awards.coach` (`coachCases`, `coachAwards`): Coach of the Year. `fitExpected` and `expectedPct` are shared with
  `js/hotseat.js`. It has its own key, so adding it never re-picked players' awards. `awardCalls.coach` holds a coach id.
- Splits: `platoon` in `js/roster.js` (used by `paProbs`, pinch hitting and `gameSetup`'s lineups) averages out to
  zero for each kind of batter and pitcher over `MIX`; re-measure `MIX` if `hands` changes. `seasonSplits` reads
  them from `box.plays`, nothing extra is saved.
  The owner wants them as tabs on the stat tables (`splitTabs`), not listed in a card of their own.
  Hitters and pitchers each have a career-long split size worked out from the player id (`splitSize`; a few are reversed),
  so nothing is saved; changing its hash or spread changes every existing player. `sideRatings` gives the vs. L and vs. R
  ratings on rosters and player pages, and coaches use matchups to pick relievers in close games.
- Redshirts: `REDSHIRT` in `js/offseason.js` holds every limit. The owner asked for guardrails, so keep them for the
  commissioner too. `p.rs` is the season he sat; show classes with `classOf(p)`. About 30 a year; at 55 a year
  talent crept up.
- `season.evenForm`: in-season rating changes even out over the league (`replayRatings`). Without it pitching rose
  and hitting fell every year and scoring sank from 4.2 to under 3 runs. Older seasons don't have the flag.
- `js/search.js`: site search, its own dialog (`#search`), not `modal`.
- WAR: `addWar` in `js/stats.js` sets `war` on every bat and pit line and team
  total. The league's total is fixed at (0.5 - `REPLACEMENT`) wins per team game,
  so team WAR lines up with wins above a .294 team (correlation about 0.9).
- `js/teambook.js`, `js/views-teambook.js`: the Record book tab on team pages, and
  the Records and awards tab on conference pages (`confBookTab`, with `confHonors`
  in `js/views-awards.js`). A conference's records count only seasons in it.
- `js/views-records.js` + `leagueBook` in `js/teambook.js`: the Players side of
  the Records page (`#/records/players`): single game, season and career.
- `js/hotbeds.js`: how many recruits each state turns out, their towns, and the
  share and strength of each country. `js/names-world.js`: names and towns by
  country; an international player's name only comes from his own country.
- `js/library.js`: the team list for + Add team.
- `g.box` and `season.rosters` are saved separately from the league
  (`deep-<year>` keys, `js/store.js`). After changing a roster, bump
  `season.rosterRev` or it won't be saved. `applyResult` without `res.box`
  drops the old box, so always pass one.
- The browser database is `mcs-dynasty-full`. Never use MCS's `mcs-dynasty`:
  both sites share an origin.

## The offseason

**The owner's rule: team ratings between seasons come only from the players on
the roster.** No rating points on top. `planOffseason` in `js/offseason.js`
works everything out from `league.draft` (graduation, `developPlayer`, Signing
Day, the portal, late signees, then `rosterLevels`), and is deterministic, so it's rerun
after every change (`syncOffseason`). The draft only stores what can't be
worked out: `teams`, `pool` (the national class) and the commissioner's
`calls`. `js/views-offseason.js` has the page's player tabs.

**Five steps, the owner's design (December 2026):** teams and conferences,
coaching carousel, Signing Day, transfer portal, schedule. `draft.step` is the furthest reached,
`offUi.step` the one on screen; the engine always works out all of it, and the
page shows only what has happened by that step. The path (`offPath`) is the
on-deck circle, three bases and home plate. When teams come or go (`draft.scoutedFor`), `syncOffseason`
adds recruits for them (or scouts a new class if the season had no recruiting) and goes back to step 1. New schools
recruit their freshmen and are fitted to the ratings they were given. The
schedule preview (`draftSchedule`) has to stay the one `startNextSeason` builds;
`draft.scheduleSeed` is the shuffle.

Balance to keep, checked over 18 seasons: league average OVR 70-73, spread
(SD) 5.5-7.5, 90+ players 7-27, about 70 transfers for 45 teams, player change
-2 / +2 / +7 at the 5th, 50th and 95th percentiles. `nationalClass` leans the
class toward `league.talentLevel` to stop drift; `CARRY` and the half share of
potential set how long a season's results last (all of it lasting makes
talent run away; too little makes bad teams improve the most). Teams that
beat expectations should develop a bit better than teams that fell short.

**Transfers go where they play** (the owner's complaint: on his save 45 of 70 regulars who moved up lost their job). `jobEdge` in
`js/offseason.js` compares a player with the man whose job he'd take; at 0 he's a regular a bit over half the time, at +4 nearly always. A destination
below `least` is out, except for the few with `dream`. He still wants some to go wrong, so don't make it airtight. Over 9-year dynasties about 13% of regulars
who transfer lose their job (32% before), about 85% of bench players get one (63% before), about 70 transfers a year for 45 teams, balance unchanged.

**A new school's first players sat out a year** (`signedEarly`, the owner's rule): the program was being built, so that was their redshirt and they have a year of
eligibility more. `p.early` marks them, `p.pot` is fixed first so the extra year isn't extra growth. **No player on the made-up first roster is a senior** (the owner's words; a portal transfer can be), so few spots open in its first year.
Same for a team added during a season, not in a dynasty's first season; with redshirts off seniors still become juniors, untagged. `season.early` (`EARLY`) is the version of
this the season under way has had. `reopenFull` lets go of the last commitments at a school whose spots went away, never the commissioner's own.

## Recruiting during the season (December 2026)

The owner's idea: recruiting lives in the season, in its own tab, and should feel like the big recruiting sites. He picked
a mix of mockups 15A-15D. `js/recruiting.js` is the engine, `js/views-recruiting.js` the pages (`.rx-*`).
`season.recruits` is the race, **kept as it happens like the polls**: `advanceRace` works a week out once, when its last
game is final (`weeksDone`), and never again, so changing the formula never rewrites a season under way. `syncRecruits` in
`js/league.js` starts it and catches it up; call it after anything that finishes games. Cards point at schools by their
place in `recruits.schools` (`renameTeam` only edits that list).
- Each week the class goes in order, best first, each holding a spot at the school he'd pick, so early commitments
  never take a better recruit's spot. That keeps it the same question Signing Day asks (`liking`, shared through
  `signingFacts`; `planOffseason` without `race` is the old way, for offseasons that began before this).
- `draft.pool` is the season's class; new schools add to it (`moreRecruits`), nobody is replaced.
- Checked over 4 dynasties of 12 years: spread (SD) 7.4 (7.9 before), the top quarter of programs signs about 73% of the 4-5 stars
  (86% before), 6-8 champions. `PULL` is the program's weight; flips open things up too. Flips about 5% of commitments.
- Hidden gems and busts (the owner's idea, "diamonds in the rough"): `scoutMisses` in `js/offseason.js` sets `p.gem` (1 or -1), `p.pot`
  (the truth) and `p.see` (the scouts' idea) on about 1 in 80 recruits each way. **Never show `pot`, `gem` or `see`;** every page uses
  `ceiling` / `ceilingText`, a range that narrows with class. Coaches and class rankings go by `see`. Gems may grow faster in
  `developPlayer`. Checked: half the gems reach 85, 7% of busts do, league average and spread unchanged. A Diamond in the Rough
  badge and a yearly list of the best finds were offered; he chose only gems and ranges for now.
- After the class signs only the top 100 are kept (`archiveRace`).

The top bar's History menu (`MENU` in `js/app.js`) holds season history, records and coaches, at the owner's request.

## Hotbeds and starting ratings (December 2026)

From a list the owner supplied of where the real US national team program comes
from, plus the 2026 world rankings. **Never put the real people's names, or the
list itself, in this public repo;** only places and counts are used. Starting
ratings in `js/data.js` were moved by `tools/start_ratings.mjs` (already
applied, don't run it onto them again). Owner's rules: a small number of
international players (`INTL_SHARE`), weighted by world ranking, with Japan very
rare because its players have a strong path at home. Canada is the exception: the owner asked for more Canadians, so they're
about 3% of players (`send`, `edge`) and distance counts for them (`canadaPoint`).

Distance matters more in recruiting than it used to (`far / 850`); the program
pull (`appeal * 1.5`) was raised with it to hold the spread between teams. Over
10 dynasties, Great Lakes and Upper Midwest schools sign about 29% of 4-5 star
recruits (23% before).

## How coaches manage (December 2026 tuning)

`hookChance`, the pinch-hit and pinch-run odds in `half`, `takeField` and
`coachStyle` in `js/game.js` were fitted to 20 real box scores from the owner
(women's college games, so only used for how coaches use players; scoring and
strikeouts stay matched to MCS). Targets per team per game: 1.05 pinch
hitters, 1.35 pinch runners, 2.2 pitchers, 20-25% complete games, relieved
starters face a median of 17 batters, relievers 7, about 60% of changes
mid-inning, 0.35 sacrifice bunts, 0.75 wild pitches and passed balls, 3.7
pitches a batter. The men's retune below moved some of these on purpose. `tests/players.test.mjs` checks these. If you change them,
re-check scoring and win rates against `js/sim.js` too.

Box rows only ever gain columns at the end; read new ones with `|| 0`, since
older saved boxes don't have them.

## Men's softball retune (December 2026)

The owner gave box scores of 271 international men's games (2022-2026) and asked for the feel of men's softball, not a one-to-one match.
`BASE` in `js/game.js` goes about two thirds of the way from the old rates to evenly matched senior and U-23 games. Per team per game, old /
men's / now: runs 4.3 / 3.5 / 3.9, average .260 / .222 / .232, strikeouts 19% / 32% / 27%, walks 8% / 10.6% / 9.8%, doubles 1.4 / .8 / 1.1, shutouts
20% / 29% / 21%, pitchers 2.3 / 1.9 / 2.1, complete games 19% / 38% / 26%, pinch runners fewer, wild pitches .5 / 1.1 / .8, 3.8 pitches a batter. The caps
on plate appearances that don't end with a ball in play out (.74, and .72 in `js/sim.js`) went up with strikeouts: lower ones blunt mismatches. `js/sim.js` moved in step, and
`winProbability` still fits. Long-run balance didn't change.

Those higher caps also let strong lineups reach base over half the time against weak pitching (few strikeouts to use up the cap): the owner got 39-0, 36-0 and
a 25-run inning in 2020. `onBase` in `js/sim.js` (used by both engines) is a separate limit on reaching base: it counts half above .42 and stops at .48. On his
68-team 2020, games of 20+ runs per 1,000: 8 before the retune, 11 with it (20 in his actual season), 2 now, none of 30+; favorites win as often as before.

## The owner's own recruits (December 2026)

`js/guests.js`: a file loaded in Settings adds players to the recruiting class of their year (`league.guests`, ids `g-...`). **The file holds real people. Never
commit it, its names, birthdays or the source box scores; tests use invented names.** Everyone on it is 18 or older, and birthdays are left out. `grade` is relative to the
national class, so it survives talent drift. They come on top of the made-up class. Before week 1 is over the race starts again with them in it (`restartRace`);
later they join as it stands. `sure` (every American and Canadian, the owner's rule) means he takes a made-up signee's place on Signing Day if nobody had room.
Checked over 8 seasons with about 210 of them: league average and spread unchanged, up to 18% of players from abroad (6% without).

## Coaching (December 2026)

The owner's design: three ratings per head coach (Development, Recruiting, Team manager) and assistants who are only names until one gets a head coaching job; former
players in the assistant pool was his idea too. **He makes every coaching move himself. Never move a coach or assistant automatically.** `js/coaching.js` is the engine, `js/views-coaching.js` the shared page pieces.
- `coach.skills = { dev, rec, mgr }`, 50 average. `dev` goes through `coachDevelopment`, `rec` through `recruitPull`, `mgr` through `season.iq` (`managerIq`, -1 to 1) into `style.iq` in `js/game.js`. Prestige is now only reputation
  (shortlists, labels, starting ratings). The manager rating never touches a player's ratings; it changes choices, plus `ADJUST` from the second time through the order. Checked with equal teams: a 90 wins 2-3% more, about a win a season. Recruiting over a whole season
  is worth about 10 places in the class rankings of 45 teams for a 90 against a 50; changing it on Signing Day does little, since most have committed.
- Ratings only count in seasons with `season.rated` and offseasons with `draft.rated`, so a season under way when they came in wasn't changed.
- `growSkills` moves them once, in `startNextSeason`, by `coachGrades` (SDs from what a team like his usually does). Its pull toward 50 is weak on purpose: at .07 star coaches faded within a few years.
- `team.aides = { p, h }`, each `{ name, since }` plus `{ pid, alma, grad }` for a former player. `aideCandidate` / `hireAide` roll ratings on hire. `coach.under` is his old boss (the coaching tree).

## Bracket builder (December 2026)

From NWCAA Dynasty's bracket editor, at the owner's request. `js/custom-bracket.js`
is the engine (format, checks, templates; same format as the NWCAA and AAU
apps), `js/views-brackets.js` the page (`#/brackets`, linked from Conferences,
Standings → Commissioner and Postseason). The library is `league.brackets`;
brackets saved by the NWCAA and AAU apps in the same browser (`nwcaa-brackets`,
`aau-brackets`) can be copied in and are only ever read. A conference plays one
with `settings.confFormat[conf] = 'custom:<id>'`, from the season's own copy in
`settings.customBrackets`; the event is `kind: 'custom'`. `customPlan` in
`js/postseason.js` gives a conference's bracket and size (use it, not
`confTourney`, for the size). Saving an edit updates conferences whose
tournament hasn't started; a new season picks up the latest version.

## Polls

`js/polls.js` is the original MCS Dynasty poll plus limits on how far a week can move a team. For a while
(December 2026) it used dials fitted to the real NFCA poll, from NCAA Softball Dynasty; the owner had them taken out
because teams moved too little. Don't bring them back. Then the original moved teams too much: No. 1 LSU went 3-1,
losing only to No. 10, and fell to No. 9, while a 3-2 Robert Morris rose eight. `weekReach` and `within` keep each
ballot's moves in line with the week's results, and head to head (`applyHeadToHead`) only counts when the two teams are
close on the ballot too. Ranked teams move about 1.5 spots a week (2.0 early, 1.1 late). `refreshPolls` redoes the season
under way once when `POLL_RULES` goes up, never edited polls.

## Schedule page (December 2026)

The owner picked this design: the diamond is the linchpin of the look.
The week's days were bases of a big infield until he asked for less space: now `basePath` in `js/views-season.js` is a straight line under the week
counter, a base for every game day, however many, ending at home plate. **The page opens on the full week** (his idea), every day's games under its own
heading; a base shows only that day (`ui.day`, null is the full week). `weekDays` lists the days, with postseason days whose matchups aren't set yet. The
Recruiting page still has the infield (`.infield`, `.if-*`). `gameCard` in `js/ui.js` is the two-color card: conference games
hang a tab with the conference logo that must not cover the diamond; the diamond's line is split by each team's win
chance and turns all the winner's color (`oddsLine`, the owner's idea); the rank
sits by the name, and the record line is overall (conference). Last 5 in the
full standings is small diamonds, wins in a row joined, with the scores and
opponents in a panel on hover (`bindPopups`, shared with the poll). The poll's week picker on
the Rankings page is the same diamonds (`.wks-poll`).

**Cards or list** (his pick, 17C on the design canvas): `viewSwitch` beside the day's heading, `gameBoard` in `js/ui.js` and `.lb-*`. The list is a ballpark
scoreboard in the site's own light colors (he had the black changed to white), every game inning by inning, runs as diamonds in the team's color. One set of markup, laid out by container width: below 1200 px the time and
series go on a line above the teams, below 620 the innings go. The innings start right after the longest name and record on the page (one subgrid for the whole board, `--name`), and a week gets a bar per day. Every row shows the logo its card would (`logo` in `boardRow`: conference, NCAA or MCSWS). A conference game's row has a hint of the conference's color (`.lb-cg`, his idea; its tournament too). The choice is kept on the device (`VIEW_KEY`), not in the league; cards are the default. Anything new on
a game card has to go on a list row too.

## Neutral-site tournaments (December 2026)

The owner's idea, after the big early events in NCAA softball. `showcasesOf`
(defaults, or `settings.showcases` once edited), `showcaseWeek` and
`showcaseRounds` in `js/schedule.js`. Their games have `showcase`, `tourney`,
`neutral` and `venue` (stadium, city), no host. Event names are made up; don't use
real events' names as defaults. Invitations and who plays whom are random (the owner: neither goes by
ratings), with a lean toward inviting schools nearby. No conference
rivals or repeats in an event, and teams already met are avoided when it can. Every team
still plays one or two early tournaments and 42-49 games.

## The owner's schedule rules and first pitch times (December 2026)

- **The season is in the summer** (week 1 is early May): in his world the NCAA has a summer window, so no cold-weather scheduling (he turned warm-weather hosts down).
- **Nobody plays more than two games in a day, under any circumstances**: `MAX_PER_DAY` in the score editor, `campusGames`, `mergeLoneDays`, and `validate` in the bracket builder, which plays a bracket out 60 times to check.
- Two teams meet at most 5 times in a regular season (`MAX_MEETINGS`, `room` in `generateSchedule`). None went over in 120 schedules.
- Tournaments at a school (`CAMPUS`, `campusGames`): 3-5 teams, 4-6 games each and not the same number for everyone (they're only a way to get games in, not about a winner), two meetings, 4 games a day on the one field, no last game at night and first the next morning. Neutral-site tournaments have several fields and don't follow these.
- **No lone Thursday game while there are early tournaments** (he caught Pittsburgh with one in week 1): `tourneyWeek` leaves an even number of teams for the series, and an `idle` team joins an event or makes one of three. Later in the season a bye can still be one Thursday game. `clash` keeps two teams out of the same event if they'd go over five meetings.
- `js/times.js`: a game's first pitch is worked out from the ballpark's time zone, the day and what else is on that field, never saved, so old seasons have them too. `g.start` is only for a time he set. Shown in the device's time zone. Changing the odds or a hash key there moves every season's times.

## Starting a season over (December 2026)

`restartSeason` in `js/league.js` (Settings → Season), which the owner asked for two weeks into 2021 when the schedule rules changed. It clears what a season
adds as it goes and builds a new schedule; a test compares everything else with the first day. **Anything new that a season collects while it's played has to be
cleared there.** Not possible once the next offseason has begun.

## Non-conference weekends

The owner's rule: from the first week of conference play, a non-conference series is Fri + Sat doubleheader or Fri
doubleheader + Sat, at random (`'dh-early'` in `seriesDays`). `applyEarlyDh` moved the season already under way.

## Midweek games

The owner wants them free flowing: `MIDWEEK` in `js/schedule.js` lists the kinds and `midweekKinds` which are on
(`settings.midweekKinds`; the old `settings.midweek` still works). `need` counts games, not sets, so totals hold.

## Travel in the schedule (December 2026)

The owner caught Florida hosting Wisconsin, flying to Fullerton for one Thursday game and hosting Georgia the next
day. The limits in `js/schedule.js` (`THU_MILES`, `MID_MILES`, `WEEKEND_JITTER`, `BYE_MILES`, `FLIGHT`) come from real
Division I schedules (2022-2026, PEAR data, as saved in the public `ncaa-softball-dynasty` repo). A lone Thursday game has to
be within 300 miles of both the next stop and the idle team; no such opponent means the weekend off. Teams with one
play no midweek games that week. `near` is the cost of a midweek trip; teams behind on games may go farther (`late`,
`far`). Later he caught a team at home Tuesday, in Detroit Wednesday and home Friday: `NEXT_DAY` caps the distance between two
opponents in one midweek, `ONE_GAME` and `HOME_AFTER` (`cost.drive`) a trip for one game, and `TURN` makes a long midweek
trip before a home weekend cost more. A pair can meet twice midweek. Loosening one of these brings back wild trips; tightening one leaves West Coast teams short of games in the
45-team start (check both leagues).

## Standings page

The owner wants three conferences to a row (`.st-grid`): three from 1180 px, two from 760. Tables must fit without
scrolling sideways; L10 drops off in a narrow panel.

## Player scorecard (December 2026)

The owner's pick, his own idea: `.scorecard` on the player page and `scoreRates` in `js/ui.js` (also in the offseason's
player pop-up). Only for ratings and player information; he didn't want the at-bat by at-bat season grid from the
mockup, so the game log stays a table. `scoreLook` keeps team colors readable on the paper.

## Entering scores and the box score (December 2026)

The owner's picks: entry is a dark ballpark scoreboard with a diamond per
inning (`editGame`, `.ed-modal`), and the box score is the schedule card opened
up (`boxScore`, `.bx-modal`): card, line score, pitchers of record, best bats,
scoring plays, then both teams' full stats on one scrolling page, **no tabs**.
`matchup` in `js/ui.js` draws the colored part for both the card and the box
score. Entry also shows the season's head to head once two teams have met (`seasonSeries`; the owner: that year only).
Cards never say "Non-conference"; once final, the winning and losing pitchers
take the ballpark's place (`decisionLine`). Once a day is final, a base next to
its heading goes to the next day, or the next week.

## Lineups and rotations (December 2026)

`formOf` in `js/lineups.js` turns recent box scores into rating points per
player (results against what his ratings say, recent games counting most).
`pickLineup({ form })` and `pickStaff({ form })` use it, so a hot bench bat can
win a job and a cold regular can lose it: about one job per team at any time.
Form only decides who plays. It never changes how anyone plays, or a team's
ratings (`rosterLevels` must not get it). A lineup the commissioner set wins.
`WEEKEND` holds how often each weekend rotation happens: ABA about 62%, ABC 20%,
AAB 9%, ABB 5%, AAA 4% (the owner: three straight starts should be rare). The
postseason has no plan; aces pitch as much as their arms allow. The score entry
title stays put while typing, at the owner's request.

## Brackets on the Postseason page (December 2026)

The owner's picks: in every bracket the winner's row fills with his color and
the line to his next game carries it (`drawBracket`, `treeGame`, `treeLine` in
`js/views-season.js`; bracket-builder brackets use the same pieces in
`customBracketView`). **A bracket never scrolls sideways:** `fitted` /
`fitBrackets` lay it out for the width it has and again when that changes
(names, then abbreviations, then logo and score). Anything that puts a bracket
on a page has to call `fitBrackets` once it's in the document. Hosts always have
their logo by the name (`hostLine`). The Bracket tab (`renderBracket`) is the
whole NCAA tournament with the same color lines, measured from the page;
clicking an event opens its bracket in a pop-up (`podPopup`), and a game opened
from there goes back to it when closed (`ui.pod`).

**The owner's rule: in the NCAA tournament only the regional hosts show their seed.** Always use `shownSeed`. The selection
list, where seeds are set, and conference tournaments still show every seed.

## The World Series name and logo (December 2026)

It's the **Men's College Softball World Series, MCSWS** (the owner: baseball already has the MCWS). Internal keys keep the old letters
(`mcws`, `mcwsName`). `renameSeries` in `js/league.js` converts saved seasons; a name typed in Settings stays. `js/ws-logo.js` is his pick (16A on the
design canvas): the front of Firestone Stadium, from his photos, across a diamond. Outlines only, no company or NCAA marks. It says MCSWS, so `wsLogo` returns ''
if the name is changed. National titles on team pages use it too (`natBadge`), with the year. It replaces the conference tab on World Series game cards and mustn't cover the diamond.

## Bars in team schedules

The owner's idea: a conference tournament's bar (`bar` in `teamScheduleRows`) has the conference's color and logo; the World Series has its logo; regionals and
super regionals have the NCAA's (`ncaaLogoFor`: Wikimedia's copy, or his own link in Settings, `league.ncaaLogo`), linked to like every other logo. **Never commit the NCAA's logo
file or draw it:** the site is public. The same logo hangs above the diamond on regional and super regional game cards (`ncaaTab` in `js/ui.js`).

## Play-in games (December 2026)

The owner found 16 teams too few and 24 too many. `ncaa.playIns` (0 to one per regional) adds that many teams. The game
is a `PI` node inside the regional's own event (`withPlayIn`), Thursday at the host's field; its two teams are the last
two in `ev.seeds`, so use `seedInRegional`, not an index. `pods(field, cfg)` gives them to the top hosts.

## Selection page (December 2026)

The owner's pick: a mix of two mockups. One draggable list of teams (seeds, cut
line, bubble) with the comparison **fixed on the page**, not a pop-up, beside it
(`renderField`, `dragTeams` in `js/views-season.js`; `js/compare.js`). Below
1100 px there's no room, so it opens in a pop-up. `placeTeam` in
`js/postseason.js` is the only way to change the field: it's always full,
automatic bids can't leave, and losing records can't come in. There's no
separate confirm step; `post.fieldConfirmed` now means the commissioner has
changed the field, so a new index in Settings doesn't redo it.

## Next

Changing a conference award winner by hand, if asked (national ones can be). Injuries, Player of the Week, Hall of Fame and rivalries were suggested, not asked for yet.

## Before every commit

- `python3 tools/stamp.py`
- `sh tools/check.sh`
- `node tests/logic.test.mjs`, `node tests/players.test.mjs`, `node tests/brackets.test.mjs`, `node tests/offseason.test.mjs` and `node tests/recruiting.test.mjs`
- `python3 tests/ui_test.py`, `python3 tests/players_ui.py`, `python3 tests/brackets_ui.py` and `python3 tests/recruiting_ui.py`
