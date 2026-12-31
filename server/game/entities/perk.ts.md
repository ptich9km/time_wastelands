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

v1.98: build diversification pass. New effect types: carry_capacity_mult,
medicine_heal_mult (non-food consumable heals), food_heal_mult (one-time food
heal), weapon_ap_discount (per-category AP discount on shoot/reload, routed
through addWeaponEffect like the other weapon_* effects; map keyed by
category). The death-keep perks (thrifty_person_1/2, stay_with_me) and their
deathKeepRatio bonus were removed: the death code never read the value.
New perks: strong_back_1-3, healer_1-3, well_fed_1-3, mastery_<cat>_1/2 for
light/medium/heavy/sniper/melee.

v1.99.5: Demolitionist (demolitionist_1/2, combat chain, tiers 3/4) — effect
`explosive_damage_mult`, ranks stack multiplicatively (×1.15 each). The engine
multiplies thrown-explosive blast base damage (grenades, molotovs) and, for
launcher-tagged weapons, the rocket direct hit plus its inherited blast
profile. Plain firearm shots are untouched.
