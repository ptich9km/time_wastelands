# achievements.ts

Lazy achievement evaluation (v1.76): progress computed from already-persisted counters; crossing a threshold unlocks once and pays the money reward in the same transaction. Called from GET /api/achievements and the chronicle poll.

## Exports
- `metricValue(db, metric, character)` — current value of one metric: player_stats counters (kills, battles_won, boss/pvp kills), character money/level, location visits, quest/mission/contract completions, known recipes.
- `AchievementView`, `AchievementsResult`.
- `evaluateAchievements(db, gameData, characterId?)` — reads thresholds, unlocks and feeds events; character id falls back to the AsyncLocalStorage context.

## Gotchas
- Fully lazy (on-read), no background job; idempotent — an already unlocked achievement never pays twice.
