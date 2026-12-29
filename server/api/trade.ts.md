# server/api/trade.ts

## Purpose
Shared two-sided trade window (v1.24) over `/ws/player`: both participants edit
their side live over REST, every change is pushed as `trade:update`.

## Exports
- `tradeRoutes(app: FastifyInstance)` — registers:
  - `POST /api/trade/open { toCharacterId }` — both sides must be out of
    battle, online and not already trading; a TTL timer (unref'd) expires the
    session and notifies.
  - `POST /api/trade/:id/selection` — set your items + money; any change resets
    both `ready` flags.
  - `POST /api/trade/:id/confirm` — validates inventory/money again
    (`validateTradeSession`); when both are ready, `executeTradeSession` runs
    atomically and `trade:result` is pushed to both sides.
  - `POST /api/trade/:id/decline` — deletes the session and notifies.

## Gotchas
- Inventory views are read per side inside `runWithCharacter` so the
  AsyncLocalStorage context is right for each character.
- Sessions are in-memory (`game/world/player-trade`); the `preClose` hook clears
  the expiry timers.
