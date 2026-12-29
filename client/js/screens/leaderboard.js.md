# leaderboard.js

Compact server-wide player leaderboard, sortable by experience, kill rate (K/D) and economy (wealth). Falls back to AI world agents when the server has no player characters.

- `renderLeaderboard(root, options)` — options: `onBack`, `initialState.sort`, `onStateChange({ sort })` for route-state persistence. Loads `getLeaderboard(sort)`; switching a tab re-fetches (server-side sorting, `busy` guard).

Rows: rank (top-3 get `rank-N` styling), avatar (`characterPortrait`, or robot sprite for bots), name line (bot badge, "you" marker when `characterId` matches `state.me`), meta line (level · bot role or `profession.<id>.name` · faction name), and the points column whose value depends on the active sort (`killRate` / wealth / totalXp). Full detail (PvP splits, battle W/L, money/items/bank) lives in the row tooltip. The player's own summary renders pinned above the list.

Gotchas:
- Bot entries carry `nameKey` + `archetype`; role keys are a fixed map (`killer`→raider, `miner`→miner, `producer`→trader).
- Client-side row shape is camelCase (`hasCustomPortrait`), unlike the character-select list — `characterPortrait` is fed an adapter object.
- If every entry is a bot, a `bots_only` note is shown above the list.
