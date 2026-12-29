# vendor.ts

Vendor value, deliberately separate from shop price (v0.6). Weapons/armor are
expensive to buy but are not a second currency: 16% of the listed price is the
vendor base, the normal 50% sell rate applies on top (effective 8%). Loot,
consumables, ammo and resources keep the full-price base.

## Exports
- `WEAPON_ARMOR_VENDOR_MULTIPLIER = 0.16`.
- `vendorTypeMultiplier(item)` — 0.16 for weapon/armor/backpack, else 1.
- `vendorBaseValue(item)` — `floor(price * typeMult)`.
- `vendorSellValue(item)` — vendor base at the normal 50% rate (used by the audit test).

## Gotchas
- Keep this table data-free: recipe balance tests use it to reject any recipe whose vendor output exceeds its input value (`tests/v06-craft-arbitrage.test.ts`).
