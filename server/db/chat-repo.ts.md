# server/db/chat-repo.ts

Purpose and role: v1.90 persistence for the player chat (`chat_messages`).
Only human messages are stored; the table is a rolling window, not an audit
log.

## Exports

- Types: `ChatChannel = 'local' | 'faction'`, `ChatRow`, `NewChatMessage`.
- `CHAT_KEEP_ROWS = 2000` — max rows across all channels.
- `addChatMessage(db, message): ChatRow` — inserts (ISO `created_at`),
  then trims: `DELETE WHERE id <= MAX(id) - 2000`.
- `listChatMessages(db, channel, scope, limit = 50): ChatRow[]` — filters by
  `location_id` (local) or `faction_id` (faction); limit clamped 1..200;
  fetched DESC then reversed so the caller gets chronological order.

## Gotchas

- A `guild_id` column exists in the table but the repo always writes NULL —
  guild chat is not implemented here.
- Channel scoping uses a concatenated column name from a fixed two-value
  whitelist (no injection risk).
