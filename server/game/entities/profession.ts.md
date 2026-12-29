# profession.ts

Profession core (v0.2-B2a): lookup, aggregated bonuses, first choice and paid changes. Pure aggregation; write helpers touch the DB.

## Exports
- `ProfessionBonuses` — flat values default 0, multipliers default 1 (travel speed, encounter reduction, hit/crit/armor/AP, prices, HP, heal/damage/loot/carry, psi).
- `getProfession(professionId | null, professions)` — null-safe lookup.
- `getProfessionBonuses(id, professions)` / `getCharacterProfessionBonuses(db, professions)` — aggregation for shop/battle math.
- `getProfessionChangeCost(level, respec)` — `baseCost + costPerLevel * level`: a real money sink.
- `chooseProfession(db, ...)` — first choice (gates: level, psi conflict, already chosen).
- `changeProfession(db, ...)` — paid switch; recalcs derived stats via `recalcDerivedStats`.

## Gotchas
- Profession interacts with psi: psionik gets 21 psi/level (see `psi.ts`) and psi-source professions conflict with the psi quest gate.
