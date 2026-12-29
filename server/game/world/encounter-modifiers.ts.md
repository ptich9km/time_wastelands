# encounter-modifiers.ts

Travel encounter modifiers (v0.95): outlaws and characters with the weight debuff attract raiders twice as often.

## Exports
- `RAIDER_DOUBLE_MULTIPLIER = 2`, `MAX_ENCOUNTER_CHANCE = 0.95`.
- `EncounterModifiers { raiderMultiplier, outlaw, overweight, apPenalty, loadRatio, reasons }`.
- `getEncounterModifiers(db, gameData, character, now)` — outlaw check (`entities/outlaw`) + `getCharacterLoadStatus` (AP penalty active).
- `multiplyRaiderChance(chance, multiplier)` — doubles and caps below certainty.

## Gotchas
- Uses the shared load calculation so the inventory screen and travel agree; `now` matters for outlaw expiry and food buffs.
