# server/db/strategy-repo.ts

Purpose and role: v0.46 persistence for the strategic (OOS) world layer:
`faction_strategy`, `location_strategy`, `faction_relations` — aggregates
only; the tactical layer uses actors/agents/battles.

## Exports

- `interface FactionStrategy` — supplies, scrap, polymer, military, morale
  (0..100, clamped on write), updatedAt.
- `interface LocationStrategy` — controllerId, garrison, unrest,
  resourceKind.
- `type RelationState = 'war' | 'peace' | 'alliance' | 'truce'`;
  `interface FactionRelation` — relation (-100..100, clamped on write) +
  state.
- Faction: `listFactionStrategies`, `getFactionStrategy`,
  `saveFactionStrategy` (upsert, non-negative resource clamps).
- Location: `listLocationStrategies`, `getLocationStrategy`,
  `saveLocationStrategy`.
- Relations: `listRelations`, `getRelation(a, b)`, `saveRelation` — pairs are
  stored CANONICALLY sorted (`a < b`) both on lookup and write, so any order
  of arguments addresses the same row.

## Gotchas

- All writes are full-row upserts — read-modify-write must happen in the
  caller; concurrent ticks could lose updates (acceptable: single lazy tick).
- Timestamps are caller-supplied strings, not generated here.
