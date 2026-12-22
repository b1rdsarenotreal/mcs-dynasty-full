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
  settled conference awards don't move during the NCAA tournament. Finished
  seasons keep their winners even if `VERSION` or the formula changes.
- `js/teambook.js`, `js/views-teambook.js`: the Record book tab on team pages.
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
works everything out from `league.draft` (graduation, `developPlayer`, the
portal, recruits, then `rosterLevels`), and is deterministic, so it's rerun
after every change (`syncOffseason`). The draft only stores what can't be
worked out: `teams`, `pool` (the national class) and the commissioner's
`calls`. `js/views-offseason.js` has the page's player tabs.

Balance to keep, checked over 18 seasons: league average OVR 70-73, spread
(SD) 5.5-7.5, 90+ players 7-27, about 80 transfers for 45 teams, player change
-2 / +2 / +7 at the 5th, 50th and 95th percentiles. `nationalClass` leans the
class toward `league.talentLevel` to stop drift; `CARRY` and the half share of
potential set how long a season's results last (all of it lasting makes
talent run away; too little makes bad teams improve the most). Teams that
beat expectations should develop a bit better than teams that fell short.

## How coaches manage (December 2026 tuning)

`hookChance`, the pinch-hit and pinch-run odds in `half`, `takeField` and
`coachStyle` in `js/game.js` were fitted to 20 real box scores from the owner
(women's college games, so only used for how coaches use players; scoring and
strikeouts stay matched to MCS). Targets per team per game: 1.05 pinch
hitters, 1.35 pinch runners, 2.2 pitchers, 20-25% complete games, relieved
starters face a median of 17 batters, relievers 7, about 60% of changes
mid-inning, 0.35 sacrifice bunts, 0.75 wild pitches and passed balls, 3.7
pitches a batter. `tests/players.test.mjs` checks these. If you change them,
re-check scoring and win rates against `js/sim.js` too.

Box rows only ever gain columns at the end; read new ones with `|| 0`, since
older saved boxes don't have them.

## Next

League-wide player records. Changing an award winner by hand, if asked. Batter splits (left/right) if asked.

## Before every commit

- `python3 tools/stamp.py`
- `sh tools/check.sh`
- `node tests/logic.test.mjs`, `node tests/players.test.mjs` and `node tests/offseason.test.mjs`
- `python3 tests/ui_test.py` and `python3 tests/players_ui.py`
