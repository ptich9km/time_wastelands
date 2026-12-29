# achievements.ts

Zod schemas for data/achievements.json: a declarative achievement
catalog. Progress metrics come from already-persisted counters, so
achievements unlock lazily on threshold crossings.

Exports:
- `ACHIEVEMENT_GROUPS` / `AchievementGroup` — combat, wealth,
  character, world, quests, craft.
- `ACHIEVEMENT_METRICS` / `AchievementMetric` — kills, money,
  level, quests_completed, etc.
- `AchievementSchema` — strict object: group, tier (1 bronze /
  2 silver / 3 gold; drives reward and ring art), metric,
  threshold, rewardMoney, i18n keys.
- `AchievementsFileSchema` — rejects duplicate ids and enforces
  that within one metric thresholds strictly grow with tier, so
  the ladder reads 10 -> 100 -> 500.

Types: `Achievement`, `AchievementsFile`.
