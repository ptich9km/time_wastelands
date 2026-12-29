# dungeon-result.js

Dungeon end screen: completed (with rewards) or failed. Reached from the dungeon route when `GET /api/dungeon/current` reports a finished run, or after a confirmed exit. Never offers a "next room" button — the run is over.

- `renderDungeonResult(container, params)` — async; params `{ status: 'completed'|'failed', rewards?, dungeonId?, onLocation, onCharacter }`. Emblem 🏆/🏃, title, dungeon name, rewards panel, back-to-location (+ optional character) buttons.

Reward rendering: `rewards.items` are `{ itemId, qty }` only; item definitions are resolved by fetching `getInventory()` and building an id→item map (only item ids are stored on the run). Unknown ids degrade to the raw id with a bullet icon.

Gotchas:
- The dungeon name is resolved through the server catalog (`loadDungeons` + `dungeonNameKey`) by `dungeonId`, so a failed run opened after a page reload still shows the correct name; unresolved ids fall back to showing the raw `dungeonId`.
- `renderRewards` is fire-and-forget (`renderRewards(rewardsBlock, rewards)` without await); the block is replaced when the inventory fetch lands.
- On failure the rewards panel is hidden, not populated.
