# player-trade.js

Shared two-sided trade window: both players see the same window — the other side's offer on top, their own below. Every selection change is saved to the server (`updateTradeSelection`) and pushed to both windows as `trade:update`.

- `openTradeCompose(target, myCharacterId)` — right-click entry point; `openTrade(id)` then `openTradeWindow`; returns `{ ok, message? }` with a mapped error.
- `openTradeWindow(session, myCharacterId)` — handles both the HTTP open response and every `trade:update` push; re-renders in place for the same session id, otherwise fetches the inventory to build the offerable list.
- `closeTradeWindow()` — local close only; the server sends `trade:result` separately.
- `tradeErrorText(code)` — maps `TRADE_ERROR_KEYS` to `ui.trade.error.<code>`.
- `showTradeToast(text, isError?)` — single reusable toast, auto-removed after 3.5 s.

Data flow: module state `activeTrade` ({ session, myId, entries, maxMoney, localError, loading }); sides are split by `characterId === myId`. Offerable inventory excludes equipped and bound items (`boundTo` or `bound` tag); `maxMoney` comes from the inventory response's character. Money validation is client-side first (integer, 0..maxMoney) before the API call.

Gotchas:
- `tradeLoadSeq` guards a stale inventory load racing an incoming session push — the newest session wins.
- Every async continuation re-checks `activeTrade.session.id` before touching the DOM; the whole window re-renders on any change (no fine-grained updates).
- While `mySide.ready`, all inputs are disabled and the confirm button becomes "waiting for the other side"; cancel sends `declineTrade`.
