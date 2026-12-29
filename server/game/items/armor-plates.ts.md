# armor-plates.ts

Torso-armor plates (v1.70): three slots, each a coverage zone + material — asbestos (physical), titanium (laser/plasma energy), lead (infection/poison + radiation).

## Exports
- Constants: `PLATE_MATERIALS`, `PLATE_ZONES`, `ARMOR_PLATE_SLOTS = 3`, per-plate values (physical/energy armor 8, radiation 10, poison resist 1).
- `ArmorPlate`, `ArmorPlateBonus` (per-zone physical/energy/radiation + poison).
- `encodeArmorPlate(material, zone)` / `decodeArmorPlateCode(code)` — code = `1 + materialIndex*4 + zoneIndex`, 0 = empty.
- `armorPlateCodesFromCondition(condition)` — reads plates out of the legacy upgrade columns.
- Bonus aggregation used by `display.ts` and `radiation.ts`.

## Gotchas
- Plates are stored in the existing weapon-upgrade integer columns (accuracy/magazine/range) of armor rows — no new table shape; they survive bank/trade/lot serialization.
