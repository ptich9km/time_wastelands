# sim-agents.ts

v1.04perf world-agent performance harness. Seeds 100-500
simulated players into a temp WAL DB, runs real `ensureAgentTick`
passes and measures both tick cost and the HTTP read paths
(/api/world, /api/location/:id, /api/feed) via Fastify `inject`.

Env: `AGENT_BENCH_COUNTS` (default "125,250"), `AGENT_BENCH_TICKS`
(default 30), `AGENT_BENCH_DIR` (default .tools; temp DBs are
deleted afterwards).

Method:
- Insert agents in one transaction with a weighted archetype mix
  (producer/miner/killer), all level bands 1-22, seeded roles and
  factions, plus producer/miner stock items.
- Time each one-minute tick (avg/median/p95/max) plus the
  steady-state "not due" check cost.
- Benchmark the read routes and dump DB shape counters
  (feed rows, shop lots/buy orders, agent items, dead/wounded,
  file size).
