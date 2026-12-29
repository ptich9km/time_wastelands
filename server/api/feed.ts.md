# server/api/feed.ts

## Purpose
Read-only world chronicle (v0.6), polled by the client (~15 s). Combines live
world state with the append-only GM feed — and is also the lazy-tick hotspot.

## Exports
- `feedRoutes(app: FastifyInstance)` — registers `GET /api/feed`.

## Payload
- World events grouped by `eventId:windowEnd` over visible locations (max 10),
  active mine bosses, all caravans with location names, up to 10 active battles
  (host name, mode, player count), the last 40 feed events, the faction
  strategy snapshot and agent metrics.

## Side effects on read
- `ensureMineBossTick`, `ensureAgentTick`, `issueGuildBountyIfNeeded`,
  `evaluateAchievements` (v1.76: achievements ride the poll so unlocks reach
  the feed without opening the screen), `ensureStrategyTick`, and
  `ensureShopOffers` for every shop (lazy scenario-master generation).

## Gotchas
- This is the de-facto world heartbeat: moving any lazy tick off this route
  needs a replacement trigger or the world freezes between player actions.
