# server/db — companion docs

- index.ts.md — openDb(): WAL setup, schema, all ALTER/rebuild migrations for old saves.
- context.ts.md — AsyncLocalStorage request-scoped character id and fallbacks.
- activity-repo.ts.md — world activities: create/list/claim/expire, bounded table.
- agent-item-repo.ts.md — simulated players' item stock: add/take quantities.
- agent-repo.ts.md — world_agents rows: archetypes, roles, insert/save.
- bank-repo.ts.md — city bank deposits/withdrawals preserving instance metadata and ammo rounds.
- battle-repo.ts.md — BattleState serialization, append-only log, rewards/sync status.
- character-repo.ts.md — character rows, listing, insert/update, explicit child-table delete.
- chat-repo.ts.md — chat messages, rolling 2000-row window.
- contract-repo.ts.md — contract board rows: start/progress/complete lifecycle.
- craft-repo.ts.md — known recipes and craft jobs with claimed guard.
- expedition-repo.ts.md — expedition runs: create/advance/fail lifecycle.
- faction-repo.ts.md — faction standing (X4 curve), contracts, memberships.
- feed-repo.ts.md — world chronicle events, rolling 500-row window.
- interlude-repo.ts.md — interlude cards: offer/resolve/cooldowns.
- inventory-repo.ts.md — inventory rows, stack merging, equip checks, upgrades/plates.
- mine-boss-repo.ts.md — persistent mine bosses: spawn into eligible room, clear on kill.
- player-stats-repo.ts.md — leaderboard counters and visited locations.
- portrait-repo.ts.md — custom portraits as DB blobs.
- presence-repo.ts.md — location presence from recent session activity.
- profession-rank-repo.ts.md — profession points with caller-supplied cap.
- shop-lot-repo.ts.md — player/agent lots and standing buy orders, cheapest-first fill.
- shop-offer-repo.ts.md — event shop offers and caravan transport/robbery.
- shop-repo.ts.md — NPC stock, inflation, trend, restock, pricing helpers.
- siege-repo.ts.md — city siege run progress rows.
- strategy-repo.ts.md — strategic layer aggregates: faction/location/relation states.
- world-repo.ts.md — world_state rows: visits, respawns, map visibility.

(schema.sql intentionally has no companion.)
