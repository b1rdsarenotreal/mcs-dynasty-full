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

## Next

Tune substitutions and pitching changes to real box scores the owner supplies
(women's college games: use them for how coaches use players, not for scoring
or strikeout levels). Then sacrifice bunts, re-entry details, awards and
player records.

## Before every commit

- `python3 tools/stamp.py`
- `sh tools/check.sh`
- `node tests/logic.test.mjs` and `node tests/players.test.mjs`
- `python3 tests/ui_test.py` and `python3 tests/players_ui.py`
