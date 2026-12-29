# server/auth/locality.ts

Purpose and role: v0.92 locality helpers for the fail-closed network mode.
Only requests from the server machine itself may use zero-account legacy mode
or bootstrap the first account; remote LAN clients may not.

## Exports

- `isLoopbackAddress(address): boolean` — accepts `::1`, `localhost`,
  IPv4-mapped IPv6 (`::ffff:` prefix, recursed) and any `127.x.x.x`.
- `isLoopbackHost(host): boolean` — same check for a Host header value.
- `isLocalRequest(req): boolean` — prefers `req.ip` (already respects
  trustProxy), falls back to `req.socket.remoteAddress` for raw WebSocket
  upgrade requests that never went through Fastify routing.

## Gotchas

- Anything empty, undefined or unparseable is NOT loopback (fail-closed).
- Used by `ws-auth.resolveUpgrade` (legacy sockets are localhost-only) and by
  the first-account bootstrap path in the API layer.
