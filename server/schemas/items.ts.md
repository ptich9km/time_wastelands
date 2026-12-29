# items.ts

Zod schemas for data/items.json. A discriminated union on `type`
covers weapon, armor, consumable, ammo, throwable, misc, recipe
(one-use scroll) and backpack items; all extend a shared `BaseItem`
(id, i18n keys, emoji icon, price, weight, rarity, requirements,
durability, tags, optional flat `statBonuses`).

Exports (schemas): `WeaponItemSchema` (categories
light/medium/heavy/sniper/melee/flare/energy; damage/range/spread,
pen, charges+ammoType pairing, burst, pellets, factionRep,
flareEffect fields; `sniper: true` iff category "sniper"),
`ArmorItemSchema` (per-zone `armor`, optional
`radiationProtection`, `energyArmor`, setId),
`ConsumableItemSchema` (heal/cure/psiRestore/buff/foodBuff; buff
requires durationRounds), `AmmoItemSchema` (damageBonus/penBonus),
`ThrowableItemSchema` (blast + effect + optional holo barrier),
`BackpackItemSchema` (cells/capacityKg/loadReduction),
`RecipeItemSchema`, `MiscItemSchema`, `ItemSchema`,
`ItemsFileSchema`.

Key conventions:
- `item.level` is the TIER (1-8: offer/caravan/boss pools);
  `requirements.level` is the character gate (1-22). Confusing
  them has broken armor absorption before.
- File-level check: a weapon's ammoType must have a matching ammo
  item; unique ids.
