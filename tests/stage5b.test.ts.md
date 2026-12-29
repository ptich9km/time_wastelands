Pins the pure battle formulas from `battle.json` config: hit chance, damage, crit and armor absorption.

- hitChance: point-blank, PER/AGI ratio, zone modifiers, distance/spread falloff, sniper plateau, run penalties, 5% clamp floor, PER 0 never zeroes the chance.
- rollDamage/rollCrit/applyCrit with injected RNG boundaries.
- armorAbsorb: spec-formula values, diminishing returns above 50%, 80% clamp; damageAfterArmor subtraction.

Fixtures: no DB or server; config fs-loaded; deterministic `rng` injection. This suite is the reference for every balance change to the chance/armor math.
