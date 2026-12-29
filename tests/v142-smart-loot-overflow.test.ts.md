Pins loot overflow handling for missions.

- Boots drop from every defeated scout and again on later runs (no once-per-mob dedupe).
- The mission reward reserves backpack room when battle loot would fill the backpack.

Fixtures: :memory: DB, buildBattleState + syncAfterBattle, inventory helpers, fs-loaded data/i18n; no HTTP server.
