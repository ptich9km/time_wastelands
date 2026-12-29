# server/api/faction.ts

## Purpose
Faction membership, guilds, blueprints and road patrol attacks (v0.5+).

## Exports
- `factionRoutes(app: FastifyInstance)` — registers:
  - `GET /api/faction` — membership (one territorial faction, many linear
    guilds), guild join cost, faction states, `REPUTATION_MAX`, front tokens,
    heat and serialized blueprints with per-offer lock reasons.
  - `POST /api/faction/join` — guilds join for money (multi-membership);
    territorial factions require standing at the base and the join quest
    turned in.
  - `POST /api/faction/leave` — clears territorial membership.
  - `POST /api/faction/blueprints/buy { itemId }` — at base + member +
    reputation + tokens, capacity fit, then `spendFrontTokens` and add the scroll.
  - `POST /api/faction/attack { npcId }` — road patrol fight; the patrol pack
    size scales with heat (`heatPackSize`), patrol level matches the location
    band; reputation settles after victory via `context.factionVictimId`.

## Gotchas
- Safe zones and active mission runs refuse the attack; reputation is never
  settled at battle start.
