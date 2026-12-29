# nearby-roles.ts

Nearby-list role badges (v0.95): what an actor/agent is good for before clicking — raiders/corsairs fight, traders sell ammo/medicine, miners trade resources.

## Exports
- `NearbyRole` = 'raider' | 'corsair' | 'trader' | 'miner'; `NEARBY_ADVANCED_LEVEL = 10`.
- `actorNearbyRole(actor)` — corsair archetype, trader/scavenger professions.
- `agentNearbyRole(agent)` — killer -> raider, miner, producer/trader -> trader.
- `actorTradeMode` / `actorCanTrade` — 'trader' | 'miner' or null.
- `agentTradeMode(agent)` — role, or 'generic' for level 10+ agents (generic traders outside a role).

## Gotchas
- Pure classification; trade mechanics live in `nearby-trade.ts` (actors) and `agents.ts` (agents).
