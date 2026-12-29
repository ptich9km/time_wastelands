# perk.ts

Perk system core (v0.2-B1a): taken perks, availability and aggregated bonuses. Pure aggregation; only `takePerk` writes the DB.

## Exports
- `PerkCharacter` — minimal shape incl. computed `militaryRank`/`psiUnlocked` and optional `effectiveStats` (so stat requirements respect gear bonuses).
- `PerkUnavailableReason`, `AvailablePerk`, `TakePerkError/Result`.
- `PerkBonuses` — large flat/multiplier aggregation (HP/AP/hit/dodge/armor, prices, xp, weapon-family maps, poison, psi, mine/loot mults...).
- `getCharacterPerks(db)`, `getAvailablePerks(db, perks, character)` — availability with reason.
- `takePerk(db, perkId, perks, character)` — gate + write; recalcs derived stats.
- `getPerkBonuses(perkIds, perks)`, `getCharacterPerkBonuses(db, perks)` — bonus aggregation; `PERK_BUY_MULT_FLOOR = 0.5`, `PERK_SELL_MULT_CEIL = 1.5`.

## Gotchas
- Rank-granted perks are `autoGranted` — inserted by `military.ts`, never refundable via respec.
- Stat checks use effective totals, not the raw row.
