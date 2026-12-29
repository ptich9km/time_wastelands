# sectors.ts

Zod schemas for data/sectors.json (v0.51): named map sectors
grouping existing locations without adding new ones.

Exports:
- `SectorKindSchema` — `central` (the free city: cannot be
  captured, no hostile battles), `neutral` (has a teleport hub),
  `faction`, `frontier`.
- `SectorSchema` — id, i18n name, kind, optional factionId
  (faction kind only), optional hubLocationId (neutral only),
  `safeZone` (blocks hostile battles/captures), `capturable`.
  Central sectors must be safe zones and non-capturable.
- `SectorsFileSchema` — sectors plus an `assignments` record
  giving every location exactly one sector; assignment targets
  must exist.
- Types `Sector`, `SectorsFile`.

Deeper layout rules (faction base inside its sector, hub not a
city, free cities only in central) are enforced in
loader.crossValidate.
