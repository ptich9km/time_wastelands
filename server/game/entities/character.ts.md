# character.ts

Character creation rules and derived-stat recalculation. Starting stats are FIXED — the client never sends them.

## Exports
- `Character = CharacterRow`; `DerivedStats { end, hp_current, hp_max, ap_max }`.
- `START_STATS` (3/3/3/3/0/0), `START_MONEY = 50` (legacy; production starts empty), `NAME_RE` / `isValidName`.
- `CREATION_POINTS = 12`, `CREATION_MIN`, `CREATION_MAX = 8`, `STAT_MAX = 50` — free-point pool only; gear/perk bonuses may exceed 50.
- `PORTRAIT_IDS` (8 atlas sprites) + `isGender`, `isPortrait`, `defaultPortrait` — server rechecks id and gender on creation.
- `recalcDerivedStats(...)` — recomputes hp/ap from END plus perk/profession bonuses.
- Creation/update helpers writing through `character-repo` under `runWithCharacter`.

## Gotchas
- Standing rule: 6 free stat points per level, 12 at creation — do not change the rate.
- v0.4: the player distributes creation points; default allocation reproduces the old reference build exactly.
