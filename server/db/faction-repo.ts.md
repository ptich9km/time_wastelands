# server/db/faction-repo.ts

Purpose and role: v0.5 per-character faction standing (X4-style logarithmic
curve, cap ±40), faction contracts, territorial membership and guild
memberships.

## Exports

- `REPUTATION_MIN`/`REPUTATION_MAX` — aliases of `STANDING_MIN/MAX` from
  `game/entities/standing`; every value written/read is clamped.
- `getReputation(db, factionId): number`, `getReputationMap(db)` (all rows).
- `setReputation(db, factionId, value): number` — clamps, recomputes the raw
  `progress` from the display value (`progressFromDisplayStanding`), upserts
  both columns.
- `getReputationProgress(db, factionId): number` — stored progress when
  sane; falls back to deriving it from the display value (protects rows
  written before the progress column existed).
- `addReputation(db, factionId, delta): number` — the curve application:
  `applyStandingDelta` on `{ value, progress }`, then persists both. Negative
  deltas apply directly (no curve damping downward).
- `repairReputation(db, factionId, amount): number` — repair work lifts a
  negative standing towards zero and never above it (v0.6 Spec-15).
- `getGuildReputations(db, guildIds)` — view over the same table.
- `getContract`/`setContract` — repeatable faction contract progress/completed
  counters (`character_faction_contracts`).
- `getMembership`/`setMembership` — `characters.faction_id` (territorial
  membership is just a column on the character row).
- `getGuildMembershipIds`, `isGuildMember`, `addGuildMembership` —
  `character_guild_memberships` (INSERT OR IGNORE, linear reputation).

## Gotchas

- The `value` column holds the DISPLAY standing; `progress` holds raw
  points — the log curve lives entirely in `game/entities/standing`.
- All queries scoped by `activeCharacterId(db)`.
