// v0.45: persistent stock for simulated players. Agents own real items now;
// production, trade and loot must move rows between this table and the world,
// never conjure a unit at the counter.

import type Database from 'better-sqlite3';

export interface AgentItem {
  agentId: number;
  itemId: string;
  qty: number;
}

interface AgentItemRow {
  agent_id: number;
  item_id: string;
  qty: number;
}

function toItem(row: AgentItemRow): AgentItem {
  return { agentId: row.agent_id, itemId: row.item_id, qty: row.qty };
}

export function listAgentItems(db: Database.Database, agentId: number): AgentItem[] {
  const rows = db
    .prepare('SELECT agent_id, item_id, qty FROM agent_items WHERE agent_id = ? ORDER BY item_id')
    .all(agentId) as AgentItemRow[];
  return rows.map(toItem);
}

export function getAgentItemQty(
  db: Database.Database,
  agentId: number,
  itemId: string,
): number {
  const row = db
    .prepare('SELECT qty FROM agent_items WHERE agent_id = ? AND item_id = ?')
    .get(agentId, itemId) as { qty: number } | undefined;
  return row?.qty ?? 0;
}

export function countAgentItems(db: Database.Database, agentId: number): number {
  const row = db
    .prepare('SELECT COALESCE(SUM(qty), 0) AS total FROM agent_items WHERE agent_id = ?')
    .get(agentId) as { total: number };
  return row.total;
}

export function addAgentItem(
  db: Database.Database,
  agentId: number,
  itemId: string,
  qty = 1,
): void {
  if (qty <= 0) return;
  db.prepare(
    `INSERT INTO agent_items (agent_id, item_id, qty)
     VALUES (?, ?, ?)
     ON CONFLICT(agent_id, item_id) DO UPDATE SET qty = qty + excluded.qty`,
  ).run(agentId, itemId, qty);
}

/** Removes at most `qty`; returns the number actually removed. */
export function takeAgentItem(
  db: Database.Database,
  agentId: number,
  itemId: string,
  qty = 1,
): number {
  if (qty <= 0) return 0;
  const current = getAgentItemQty(db, agentId, itemId);
  const take = Math.min(current, qty);
  if (take <= 0) return 0;
  if (take >= current) {
    db.prepare('DELETE FROM agent_items WHERE agent_id = ? AND item_id = ?').run(
      agentId,
      itemId,
    );
  } else {
    db.prepare(
      'UPDATE agent_items SET qty = qty - ? WHERE agent_id = ? AND item_id = ?',
    ).run(take, agentId, itemId);
  }
  return take;
}
