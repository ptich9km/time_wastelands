# client-player-trade.test.js — companion

jsdom suite pinning v1.24 the shared two-sided trade window.

- Opening the window is shared for both sides; every selection change is sent
  to the server.
- Live updates: the window re-renders when the other side changes items or
  money.
- Layout contract: my side at the bottom, the other side on top.
- Cancel from the window; server trade errors map to localized text.

Gotchas: mocked API plus WS-like update injection, i18n from disk; the side
order is a pinned UX decision.
