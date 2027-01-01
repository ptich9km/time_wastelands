# common.ts

Shared Zod primitives reused by every data schema. Nothing here is
domain-specific; all other schema files import from it.

Exports:
- `HexColor` — `#rrggbb` string regex.
- `I18nKey` — dotted lowercase key like `section.sub.1`.
- `IdSchema` — ids are `[a-z0-9_]+` only.
- `RaritySchema` — `common | uncommon | rare | epic`.
- `ZoneSchema` — hit zones `head/torso/arms/legs`.
- `StatsSchema` — six base stats, ints 1..50 (STAT_MAX).
- `RequirementsSchema` — optional level/stat gates plus
  `profession` (profession-locked gear; the loader checks the id
  against data/professions.json, `canEquip` enforces it at runtime).
  Defaults to `{}`.
- `ZoneArmorSchema`, `RangeSchema` (with `max >= min` refine),
- `LootEntrySchema` — weighted drop entry with optional qty tuple and optional `chance` (0-1 roll; undefined = always granted; used for NPC weapon drops at 0.1).

Gotcha: `RequirementsSchema.level` is the character gate (1-22);
item `level` is the equipment tier (1-8) — different fields, often confused.
