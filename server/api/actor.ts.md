# server/api/actor.ts

## Purpose
Player-initiated attack on a generated location actor (v0.5) plus nearby-actor
trading (v0.95).

## Exports
- `actorRoutes(app: FastifyInstance)` — registers:
  - `POST /api/actors/:id/attack` — builds the battle directly
    (`buildBattleState` + `createBattle`); same-faction helpers join via
    `rollActorHelpers`; faction support can reinforce the actor; non-neutral
    actors set `context.factionVictimId` (reputation settles after victory in
    service.ts); a corsair killed in a city sets `context.crimeCityId` (v0.89).
  - `GET /api/actors/:id/trade` — trader/miner mode offers; miners also list
    the player's sellable resource stacks.
  - `POST /api/actors/:id/trade/buy` — atomic: consume stock, pay, add item.
  - `POST /api/actors/:id/trade/sell` — miners buy resources via
    `sellResourceToMiner`.

## Guards
- Safe zone, active mission run and existing battle are refused; reputation is
  never settled at battle start.
