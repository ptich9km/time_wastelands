# server/api/bank.ts

## Purpose
City bank storage API (v0.6-LAN3): deposit and withdraw inventory rows.

## Exports
- `bankRoutes(app: FastifyInstance)` — registers:
  - `GET /api/bank` — serialized bank rows + character.
  - `POST /api/bank/deposit { inventoryId, qty? }`.
  - `POST /api/bank/withdraw { bankId, qty? }` — capacity fit is checked before
    the withdrawal is attempted.

## Serialization
- Each row carries quality, condition (durability + upgrade columns), ammo
  rounds, `boundTo`, the effective display item and the raw base item — bank
  storage preserves instance state per the uniques/instances invariant.

## Gotchas
- Eligibility (`isCity`): cities always bank; a non-city location can host one
  via the `bank: true` flag. Non-stackables are flagged from the item type
  (weapons/armor/backpacks are single rows); ammo deposits keep `charges`.
