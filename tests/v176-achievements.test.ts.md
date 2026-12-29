Pins the achievement system.

- Data: the catalog loads with unique ids and monotonic thresholds, covering six groups and three tiers.
- Metrics: combat counters read from player_stats including boss kills; per-character visited locations count; quests, missions, contracts and recipes count.
- Flow: an achievement unlocks once, pays the reward once and writes the feed event; locked entries show progress bars capped at the threshold; world achievements unlock from visits and level/money ladders.
- API: GET returns the catalog with progress for the session character; the route rejects without a character.

Fixtures: port-0 Fastify (achievement routes), :memory: DB, metricValue helper + feed, fs-loaded data/i18n.
