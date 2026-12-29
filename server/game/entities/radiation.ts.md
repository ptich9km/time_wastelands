# radiation.ts

Out-of-battle radiation (v0.11): per-minute HP range shown as "Danger: min-max HP/min"; armor and perks give percentage protection.

## Exports
- `armorRadiationProtection(item, quality?)` — explicit field or a fallback formula for the 131 legacy armor rows (`1 + level*1.2`, clamped 1-20), scaled by quality.
- `getRadiationProtection(db, items, perks)` — equipped armor + torso plates (`armorPlateRadiationProtection`) + perk resist, clamped 0-100.
- `radiationDamage(range, protection, rng?)` — rolls in [min,max], applies percentage protection; result at least 1 when raw > 0.

## Gotchas
- Radiation may drop a character to 1 HP but must NEVER kill — deliberate deviation from the original client.
- Quality is an instance property; protection reads `row.quality`.
