# MCS Dynasty Full

A player-level version of MCS Dynasty. It started as a copy of
b1rdsarenotreal/mcs-dyansty (December 2026) and keeps its schedule, standings,
polls, postseason, recruiting and UI.

**It is not synced with MCS Dynasty or SACAA Dynasty.** The owner wants MCS
Dynasty kept as it is. Don't port changes in either direction unless asked.

## How players fit in

- `js/roster.js`: players, lineups, and what happens to rosters between
  seasons. `season.rosters[school] = { base, players }`. A player's rating
  today = his number + (team rating - base), so team ratings stay in charge.
- `js/game.js`: the game engine. Each half inning returns a play log and new
  states without changing the old ones; the box score is only ever built from
  the log. `gameFromLine` replays half innings until they fit a line score.
  Its `BASE` rates are tuned so results match `js/sim.js` (the MCS engine,
  kept for `winProbability`, `ovr` and as the yardstick in tests).
- `js/lineups.js`: game day (tired arms, starter, lineup). `js/stats.js`:
  season stats from box scores. `js/boxscore.js`, `js/views-players.js`: pages.
- `js/library.js`: the team list for + Add team.
- `g.box` and `season.rosters` are saved separately from the league
  (`deep-<year>` keys, `js/store.js`). After changing a roster, bump
  `season.rosterRev` or it won't be saved. `applyResult` without `res.box`
  drops the old box, so always pass one.
- The browser database is `mcs-dynasty-full`. Never use MCS's `mcs-dynasty`:
  both sites share an origin.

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

Awards and player records. Batter splits (left/right) if asked.

## Before every commit

- `python3 tools/stamp.py`
- `sh tools/check.sh`
- `node tests/logic.test.mjs` and `node tests/players.test.mjs`
- `python3 tests/ui_test.py` and `python3 tests/players_ui.py`
