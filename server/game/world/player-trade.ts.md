# player-trade.ts

Two-sided player trade window (v1.24): both players edit their side live over REST, the server pushes trade:update after every change, and items/money swap atomically once both confirm. Sessions live in memory for 5 minutes.

## Exports
- `TRADE_SESSION_TTL_MS = 5 min`; `TradeItemRequest`, `TradeLine`, `TradeError` (incl. bound, last_backpack, in_battle, already_trading), `TradeSide`, `PlayerTradeSession`.
- Session management: `createTradeSession`, `getTradeSession`, `deleteTradeSession`, `clearTradeSessions`, `findTradeSessionByCharacter`, `findTradeSide` — in-memory `Map`.
- `validateTradeLines` / `validateTradeSession` — ownership, capacity on BOTH sides (`runWithCharacter` for the counterpart), bound items, last-backpack rule, money sanity.
- `executeTradeSession(db, sessionId, characterId)` — atomic swap with `TradeAbort` on any failure; transfers preserve condition, upgrades, quality and ammo rounds.

## Gotchas
- Memory-only sessions: a restart drops open trades — acceptable; everything else is transactional DB writes.
