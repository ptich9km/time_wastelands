# blockades.ts

Zod schemas for data/blockades.json (v0.11): fixed mob groups
guarding a location until cleared. Not random road encounters —
one roster per location, shared by every character. Danger is a
literal band (`low/medium/high`), matching the TZ "Danger: X-Y" UI
instead of inventing a level gate.

Exports:
- `BlockadeSchema` — id, locationId, i18n keys, dangerBand,
  1..8 mobIds.
- `BlockadesFileSchema` — unique ids and at most one blockade per
  location.
- `createBlockadesFileSchema(refs)` — reference-aware variant used
  by the loader; validates locationId and every mobId against the
  world/mob id sets.
- `BlockadeRefs` interface; types `Blockade`, `BlockadesFile`,
  `BlockadeDangerBand`.
