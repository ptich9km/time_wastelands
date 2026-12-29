# upgrades.ts

Weapon upgrade rules (v1.70) in one pure module so API, effective-weapon math and UI agree on allowed attachments.

## Exports
- `UpgradeFamily` ('melee'|'launcher'|'laser'|'plasma'|'firearm'), `UpgradeStat`, `UpgradeVariant`, `UpgradeColumn`, `UpgradeSpec` (stat/column/title/part/unit/order).
- `weaponUpgradeFamily(weapon)` — tags/category mapping; any other energy weapon follows the laser pattern so new families cannot accidentally get muzzle/magazine slots.
- `upgradeSpecsFor(weapon)` — slots in display order: melee -> damage only (family-specific damage slot instead of accuracy); firearms -> magazine/scope/accuracy; lasers/plasma -> battery/scope + a choice slot; launchers -> scope only. Max 3 slots, each to level 3.
- `upgradeLevelOf(condition, column)` — current level.
- `specialVariantState(condition)` — decodes the energy choice: lens/accumulator (damage) stored in `upgrade_damage`, range lens/accelerator in `upgrade_accuracy`.

## Gotchas
- Torso armor's three plate slots also live in these legacy columns — see `armor-plates.ts`; the encoding must stay compatible with bank/trade serialization.
