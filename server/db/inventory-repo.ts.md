# server/db/inventory-repo.ts

Purpose and role: Stage 4b — the `inventory` repository: item rows, stack
merging, equipment, requirement checks, condition/upgrade/plate setters. The
largest repo; everything item-shaped flows through it.

## Exports

- `EQUIP_SLOTS` (weapon/head/torso/jacket/legs/boots/backpack), `EquipSlot`,
  `InventoryRow`, `InventoryInstanceMeta`, `EquippedEntry`, `EquipCheck`,
  `EquipResult`.
- `getInventory(db)` — all rows of the active character.
- `getItemById(gameData, itemId)` — definitions live in gameData, not DB.
- `addItem(db, itemId, qty, equippedSlot?, quests?, unique?, quality?)` —
  merges into an existing unequipped stack of same item+quality; equipped
  rows never merge. `unique` splits qty>1 into one row per physical item.
  Passing `quests` fires the fetch-objective hook `onItemAdded`.
- `addItemInstance(db, itemId, qty, meta?, quests?)` — raw insert with
  explicit durability/upgrades/rounds/quality/bound_to (market transfers).
- `addItemWithMeta(db, item, qty, meta?, quests?)` — the smart entry: unique
  items or rows with instance fields always get dedicated rows; plain
  stackables merge; ammo merges loose rounds (`ammoRoundCount`/
  `splitAmmoRounds` with `item.charges` as pack size).
- `removeItem(db, inventoryId, qty)` — deletes at zero; `setItemRounds` —
  ammo bookkeeping (qty packs + remainder rounds; deletes when empty).
- `countItem` / `consumeItem` — stack totals and FIFO consumption across
  rows, unequipped only.
- `canEquip(character, item, effectiveStats?)` — checks level/stats
  (effective stats include gear/set/food bonuses) and profession; returns
  per-requirement missing info.
- `equipItem(db, character, inventoryId, gameData)` — computes effective
  stats from current equipment + armor sets + food BEFORE swapping (so a
  piece granting AGI can still be swapped out), then in one transaction
  unequips the slot occupant and equips the new row; both get
  `bound_to = COALESCE(bound_to, character.name)` — equipping soulbinds.
- `unequipItem`, `getEquipped(db)`.
- Condition/upgrades: `setItemCondition`, `setItemUpgrade` (one of four
  columns), `setItemArmorPlate` — v1.70 armor plates 0..2 REUSE the legacy
  `upgrade_accuracy/magazine/range` columns as encoded plate codes.

## Gotchas

- One inventory row = one gear instance (uniques/soulbound/quality is an
  instance property, invariant #12); merging only happens for equal-quality
  non-unique stackables.
- No transaction around `addItem` recursion — callers wrap multi-step flows.
- All queries scoped by `activeCharacterId(db)`.
