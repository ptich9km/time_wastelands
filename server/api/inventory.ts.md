# server/api/inventory.ts

## Purpose
Inventory and equipment REST API (Stage 4b): state view, equip/unequip, drop, dismantle, repair, weapon upgrades, torso armor plates, consumable use.

## Exports
- `inventoryRoutes(app)` — `GET /api/inventory` plus `POST /equip`, `/unequip`, `/drop`, `/discard-bound`, `/dismantle`, `/repair`, `/upgrade`, `/armor-plates`, `/use`. Re-exports `EQUIP_SLOTS` for tests.

## Behavior
- GET: rows with effective display items (upgrades, quality, critical wear), per-instance costs with `have` counters (v1.86/1.87: prices the server will actually charge), equipped map, set bonuses, capacity (weight, cells, AP penalty — the backpack reduction applies only to it).
- equip: backpack swap checks cell overflow; unequip checks weight stays carriable.
- drop: vanishes (no world pickup), refuses equipped rows and the last backpack; soulbound gear may still be dropped (v1.78). discard-bound: bound gear retired without refund.
- dismantle: batch (cap 500), fixed yield, source removed first in a transaction so freed cells count.
- repair (city-only): money + graded resources, permanent `repairedMaxDurability` loss — never soften.
- upgrade: family-specific slots, one "special" variant (lens/accelerator/accumulator) excludes the other. armor-plates: three torso slots in legacy upgrade columns; clearing is free.
- use: heal scaled by level (6%/level) + medicine skill + medic `healMult`, psi restore, food buff replaces the previous one, a medkit trains medicine.

## Gotchas
- Persisted `hp_max` is the ceiling; set/gear HP is battle-only. Repair, upgrade and plates re-check the city server-side despite UI hiding.

v1.98: the use-item heal multiplies by the perk split (foodHealMult for
foodBuff consumables, medicineHealMult otherwise); the load screen's carry
capacity includes the strong_back perk multiplier.
