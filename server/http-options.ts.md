# server/http-options.ts

## Purpose
Fastify factory options derived from `data/config/server.conf` (v0.52). Kept in
its own module so a test can pin the `trustProxy` mapping.

## Exports
- `fastifyOptions(config: ServerConfig): FastifyServerOptions` — logger level,
  `trustProxy` from config, and `forceCloseConnections: true`.

## Gotchas
- Dropping `trustProxy` silently puts every player into one login rate-limit
  bucket behind a reverse proxy; nothing else would fail.
- `forceCloseConnections` lets `tw> stop` finish instead of hanging on open
  keep-alive browser connections; upgraded WebSocket sockets are terminated by
  each WS plugin's `preClose` hook before the HTTP server closes.
