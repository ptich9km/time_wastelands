# unique.ts

Shared item-instance classification.

## Exports
- `isUniqueItem(item)` — true for weapon/armor/backpack types: these carry per-instance condition, upgrades or quality and must never merge into one stack.

## Gotchas
- Naming trap: this is about per-instance stacking, not "unique/legendary" rarity.
