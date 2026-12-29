# server/api/contracts.ts

## Purpose
Repeatable contract board and caravan delivery API (v0.6-LAN3; Spec-15 adds
profession/guild contracts and generated repair jobs).

## Exports
- `contractRoutes(app: FastifyInstance)` — registers:
  - `GET /api/contracts` — board + active contract id.
  - `POST /api/contracts/accept|claim|abandon { contractId }`.

## Data flow
- Contracts are resolved per character (`getAllContracts` merges data contracts
  with generated ones), views come from `getContractBoard` with profession
  ranks and the world graph, and each entry is serialized with resolved
  name keys, progress, status, cooldown and reward items.

## Interactions
- `claimContract` receives level/xp configs plus perk and profession bonuses —
  reward math happens in `game/economy/contracts`, not here; a city-affecting
  claim returns the updated city view.

## Gotchas
- Claim applies multipliers (perks/profession); accept checks rank, reputation
  and location requirements and can be blocked with a `reason`.
