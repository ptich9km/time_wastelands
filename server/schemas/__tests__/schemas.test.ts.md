# schemas.test.ts.md

Vitest suite for the Zod data schemas (`server/schemas/`) and the boot-time
`crossValidate` pass over `data/`. Builds minimal valid weapon/armor/mob
fixtures in-file and mutates loaded game data to force each failure.

## Covered behavior

- `ItemSchema` / `ItemsFileSchema`: a minimal weapon passes; missing
  required fields / wrong types fail.
- `MobSchema`: minimal mob with stats, attack, loot and `spawnLevelRange`
  passes.
- `crossValidate`: accepts the real `data/` tree; rejects unknown `mobId`
  in a spawn table, weapons referencing an `ammoType` with no ammo item,
  loot referencing a missing item, and missing i18n keys.

## Gotchas

- Loads the real `data/` directory — the suite breaks if repo data becomes
  invalid; it is effectively a live validation canary.
- Fixture fields mirror schema v2.0 requirements (nameKey/descriptionKey,
  `level` as tier, empty `requirements`/`tags` allowed).
