# server/db/agent-item-repo.ts

Purpose and role: v0.45 persistent stock of simulated players (`agent_items`).
Agents own real items; production, trade and loot must move rows between this
table and the world — nothing may conjure a unit at the counter.

## Exports

- `interface AgentItem { agentId, itemId, qty }`.
- `listAgentItems(db, agentId)` — ordered by item id.
- `getAgentItemQty(db, agentId, itemId): number` — 0 when absent.
- `countAgentItems(db, agentId): number` — SUM(qty).
- `addAgentItem(db, agentId, itemId, qty = 1)` — upsert increment; ignores
  qty <= 0.
- `takeAgentItem(db, agentId, itemId, qty = 1): number` — removes at most
  `qty` (read-then-delete/update, not atomic decrement) and returns the number
  actually taken.

## Gotchas

- `takeAgentItem` is not concurrency-safe under parallel writers; fine for
  the lazy single-process simulation tick.
- Rows are keyed `(agent_id, item_id)` with an upsert; deletion happens when
  the quantity reaches zero.
