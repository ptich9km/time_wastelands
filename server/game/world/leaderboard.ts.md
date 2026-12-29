# leaderboard.ts

Server-wide leaderboard (v0.96): experience and economy computed from live rows; kill rate from persisted player_stats counters.

## Exports
- `LeaderboardSort` ('experience'|'kills'|'economy'), `LEADERBOARD_LIMIT = 100`, `LeaderboardEntry` (identity, points, experience/kills/economy sub-objects, `isBot` flag).
- `getLeaderboard(db, gameData, sort?, limit?)` — builds entries for characters and, when the server lacks characters, AI world agents fill the board (`ensureAgents`); total experience is summed from the level table; wealth = money + inventory + bank value at item prices.

## Gotchas
- Computed on read, no caching or background aggregation.
