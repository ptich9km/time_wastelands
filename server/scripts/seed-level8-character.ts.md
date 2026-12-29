# seed-level8-character.ts

A legal level-8 tester (`tester8`/`tester8`) for the v1.72
roles/siege/launcher update: real stat budget (12 creation + 6 per
level, fully spent), reference stat line, faction-neutral standing
(0 with everyone, so ambush rules stay testable), gear equippable
at level 8. Unlike seed-test-character.ts this is NOT a god build.
Triggered by `SEED_LEVEL8_CHARACTER=1` or run directly via tsx.

Exports:
- `LEVEL8_LOGIN`/`LEVEL8_PASSWORD`/`LEVEL8_NAME` — tester8 / tester8.
- `seedLevel8Character(db, data)` — idempotent; refreshes, never
  deletes. Sets derived HP/AP from the END formulas (HP 50+5*end,
  AP 15+2*end) — keep them in sync or the battle sheet lies.
  Skills at 40, perk points 2, money 5000.

Inventory: prefers the complete `smith` set (level 7, five
pieces) so set bonuses are visible, falls back to best equippable
piece per slot; kit includes ak47, rpg_inter launcher, F1 grenade
(4-hex) and molotov (3-hex) with matching ammo, medkits.

CLI: writes to `GAME_DB` (default ./game.db).
