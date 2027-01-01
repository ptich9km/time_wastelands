# workshop dismantle/salvage

Converts an item into a fixed material set worth 50% of its resource value (never zero). Uses `vendorSellValue` so no arbitrage loop exists (v06-craft-arbitrage test).

## Exports
- `SALVAGE_MATERIAL_IDS` (11 materials), `SalvageYield`.
- `profileFor(item)` (internal) — per-type material weights (melee vs energy vs firearm, textile vs plate armor, etc.).
- `dismantleYield(item)` — greedy fill of materials up to half the vendor value.
- `canDismantleItem(row, item, isLastBackpackRow)` — rejects equipped, bound (and `currency`-tagged), last backpack, recipes, resources/salvage materials themselves; partially spent ammo packs are dismantlable like full packs.
- Explicit misc profiles: `chemicals -> sulfur/polymer`, `old_coin -> scrap_metal`, `rat_pelt -> leather`.
- v1.99.8 junk loot profiles: `rag_bundle -> thread`, `bolt_pile -> scrap_metal`, `broken_gear -> scrap_metal`, `bone_fragment`/`rat_skull -> resin`, `filter_cartridge -> coal`.

## Gotchas
- Dismantle uses vendor value, never shop price — keep it that way or the dismantle-profit loop reopens.

v1.96.2: leather footwear (`slot === 'boots'` or armor tagged `leather`)
dismantles with its own profile — ~50% leather materials (leather + thread),
~50% armor materials (polymer + scrap) — instead of the metal-heavy profile
that returned mostly scrap metal.
