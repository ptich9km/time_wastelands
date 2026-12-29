# mcp-test-api.test.ts — companion

Server REST suite pinning the test-only helpers of `server/api/testing.ts`
(registered only under `MCP_TEST_API=1`, never on a public server).

- `GET /api/testing/status` reports the active character, DB and empty battle
  state.
- Teleport changes location, reveals the map, and rejects unknown locations
  and requests during an active battle.
- Cooldown clearing removes all test cooldowns; battle start accepts arbitrary
  mob lists and enforces a single active fight; unknown mobs are rejected.
- `POST /api/testing/activity` materializes a scenario template.

Fixtures: Fastify built inline, `:memory:` DB via `openDb()`, real game data
from `data/`, character created through the game entity layer. Gotcha: the
route module must stay isolated behind the plugin registration in
`server/index.ts` — the suite documents, not enforces, the env gate.
