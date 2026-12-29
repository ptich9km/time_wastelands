# player-events.js

Per-character push channel: one `/ws/player` socket kept alive while a character is loaded, replacing 15-second polling outside battles. The socket carries no game state — answers still travel over REST where normal auth and character context run.

Exports:
- Subscriptions returning an unsubscribe function: `onInterlude`, `onLobbyInvite`, `onTradeUpdate`, `onTradeResult`, `onChat`.
- `startPlayerEvents()` / `stopPlayerEvents()` — lifecycle driven by main.js on character load/logout.
- `playerEventsState()` — connection introspection for debugging.

Reconnects use a 3 s delay. Payload typedefs (InterludeOffer, LobbyInvite, TradeSession/Result, ChatMessage) mirror the server's WS messages; main.js and the chat/trade/interlude screens consume the events.
