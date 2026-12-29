# ammo-settlement.ts

v0.5-fix post-battle ammo settlement. Inventory keeps whole packs in `qty` and
the rounds left in the opened pack in `rounds`; the old code removed a whole
pack after one shot. Called only from `sync.ts` — and crucially at the top of
sync, subtracting spent rounds from the **starting rows** before loot is added,
so same-caliber pickups from the fight are never overwritten.

- `AmmoSettlement { drained }` — drained means the pool could not cover shots.
- `settleAmmoAfterBattle(db, player, weapon, items)` — three paths:
  1. v0.21 per-item pools: when `ammoPoolsByItem` sums match `ammoPools` per
     caliber, AP rounds are deducted from their own packs, not the first pack of
     the right caliber.
  2. Caliber pools: `ammoStart` snapshot groups by `ammo.ammoType`; spent =
     initial − live pool; deducted row-by-row via `splitAmmoRounds` +
     `setItemRounds` (packs may split into qty + partial rounds).
  3. Legacy: without `ammoStart`, weapon-charge deltas are applied to unequipped
     ammo rows (`removeItem`); honest `ammoReserve`/`ammoTotal` fixtures use the
     remaining-rounds path.

Invariant: never deduct from rows acquired during the battle — only the
`ammoStart` snapshot rows are writable.
