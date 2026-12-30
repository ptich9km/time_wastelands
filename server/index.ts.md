# server/index.ts

## Purpose
Server entry point: config → Fastify app → hooks → data/DB → all REST and WS
plugins → static client → listen → admin console.

## Boot sequence
1. `loadServerConfig(data)`; `PORT`/`HOST` env vars override the INI values.
2. `installCharacterContext`, `installActionRateLimit`,
   `installParentalControlGuard` before any route.
3. `loadGameData` (Zod; a failure exits the process) and `loadI18n`.
4. `openDb(GAME_DB | game.db)` (WAL) plus idempotent item migrations
   (legacy melee upgrades → damage, duplicate stacks, unique stack split),
   `cleanupWorldState`, `backfillStarterKit`, optional
   `SEED_TEST_CHARACTERS=1` seeds (test + preview characters).
5. `/health` and `/api/i18n/:lang`, then ~37 route plugins, the three WS
   plugins (lobby, battle, player), and — only with `MCP_TEST_API=1` on a
   loopback host — `/api/testing/*`.
6. `@fastify/static` serves `client/`, then `listen`, then `startAdminConsole`.

## Gotchas
- Fastify decorations `app.db` / `app.gameData` / `app.serverConfig` are the
  module-wide contract (declared via module augmentation).
- LAN bind without any account logs a warning: the API stays localhost-only
  until the first account exists.

v1.97.4a: fastifyStatic serves with `Cache-Control: no-cache` (setHeaders).
Firefox does not revalidate max-age=0 static resources from its memory cache
on normal navigations, so client edits reached the browser only via
Ctrl+Shift+R. no-cache forces an ETag revalidation every load (304 when
unchanged, no transfer cost).

v1.97.4a: fastifyStatic serves with `Cache-Control: no-cache` (setHeaders).
Firefox does not revalidate max-age=0 static resources from its memory cache
on normal navigations, so client edits reached the browser only via
Ctrl+Shift+R. no-cache forces an ETag revalidation every load (304 when
unchanged, no transfer cost).
