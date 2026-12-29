# agent-metrics.ts

Lightweight pressure instrumentation for the AI simulation (v1.19): events in a small rolling table, pruned to 24 h.

## Exports
- `AGENT_METRIC_RETENTION_MS = 24 h`, `AGENT_METRIC_HOUR_MS`; `AgentMetricKey` (ambush, pack_ambush, player_death, agent_killed, bounty_issued, bounty_killed, economic_pressure).
- `recordMetricEvent(db, key, now)` — insert one event.
- `pruneMetricEvents(db, now)` — delete older than retention; called on the world tick.
- `AgentMetrics` (window shapes: last hour / 6 h / 24 h counts), `getAgentMetrics(db, gameData, ...)` — aggregates counts plus current host heat for balancing decisions.

## Gotchas
- Read-only diagnostics: nothing in gameplay depends on the counts; they tune pressure only.
