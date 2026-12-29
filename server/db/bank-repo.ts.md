# server/db/bank-repo.ts

Purpose and role: v0.6-LAN3 city bank storage. Item instances move between
`inventory` and `bank_items` as whole rows so condition, upgrades and loose
ammo rounds survive storage.

## Exports

- `interface BankRow` (camelCase mirror of the bank_items row, quality
  normalized via `normalizeQuality`).
- `getBank(db): BankRow[]` — all rows of the active character.
- `depositInventoryItem(db, inventoryId, qty?, roundsPerPack = 0, stackable = false):
  DepositResult` — `not_found` / `equipped` (equipped rows cannot be stored) /
  `invalid_qty`; qty omitted = whole row.
- `withdrawBankItem(db, bankId, qty?, roundsPerPack = 0, stackable = false):
  WithdrawResult` — mirror direction.

## Algorithms

- Both directions run in one transaction: when the whole row moves, it is
  deleted after insertion; partial moves split `qty`/`rounds` between source
  and destination (`splitAmmoRounds` keeps the remainder as a partial pack).
- `stackable` merging (v0.21): withdrawal grows an existing unequipped
  inventory stack of the same item+quality instead of creating a second row;
  ammo merges total loose rounds (`ammoRoundCount`), not just pack counts.
  Same for deposit into the bank.
- Non-stackable items always create dedicated rows preserving durability,
  upgrades, quality, `bound_to`.

## Gotchas

- Everything is scoped by `activeCharacterId(db)`; ids from another character
  resolve as `not_found`.
- Ammo split needs `roundsPerPack` from the item definition — callers (shop/
  bank API) pass it in; the repo does not read game data.
