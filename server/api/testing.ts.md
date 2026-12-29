# server/api/testing.ts

## Purpose
MCP-only control API for deterministic browser testing. Registered only when
`MCP_TEST_API=1`; deliberately bypasses gameplay restrictions (Arena-only
start, adjacency) — never enable on a public server.

## Exports
- `testingApiAllowed(host, env?)` — refuses non-loopback binds unless
  `MCP_TEST_API_ALLOW_REMOTE=1` (checked again in server/index.ts).
- `testingRoutes(app)` — registers:
  - `GET /api/testing/status` — character, active battle summary, dungeon run,
    arena/rest cooldowns and entity counts.
  - `POST /api/testing/teleport` — skips travel/encounters but keeps
    fog-of-war coherent (visited + neighbors opened).
  - `POST /api/testing/cooldowns/clear` — clears arena, rest and beggar timers.
  - `POST /api/testing/activity` — materializes an activity template directly,
    bypassing the lazy generator's cooldown/eligibility.
  - `POST /api/testing/battle` — arbitrary mob pack via `startBattle` with
    `requireWeapon: false`; the one-active-battle rule still applies.
