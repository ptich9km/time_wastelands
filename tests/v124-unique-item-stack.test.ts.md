Pins unique (soulbound-family) equipment stacking.

- Each defeated mob leaves one unique row (two scouts drop two separate boots).
- addItem splits a qty > 1 unique request into single rows; capacity counts each copy even when rows aggregate for display.
- Existing aggregated unique rows in inventory and bank are repaired by migration.

Fixtures: :memory: DB, inventory helpers + canFitEntries + battle build/sync, fs-loaded data/i18n; no HTTP server.
