# ammo.ts

Ammo inventory accounting (v0.5-fix). Rows keep packs in `qty` and the rounds of the last, partially spent pack in `rounds`; `rounds === 0` means a full last pack, so fresh purchases need no bookkeeping.

## Exports
- `AmmoStackLike { qty, rounds? }`, `AmmoStackSplit { qty, rounds }`.
- `ammoRoundCount(row, roundsPerPack)` — total loose rounds in one row.
- `bestAmmoBonuses(rows, items, ammoType)` — picks AP/energy bonuses (`damageBonus`/`penBonus`) from the best loose stack of the caliber; the magazine must use these numbers for every shot or special ammo is a placebo.
- `splitAmmoRounds(total, roundsPerPack)` — converts round count back to a stack; always keeps at least one pack and stores a full last pack as `rounds: 0`.

## Gotchas
- These helpers are the ONLY place converting between the two representations — used by battle settlement, shop partial-pack sales and stack migration.
