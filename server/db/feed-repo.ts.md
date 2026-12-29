# server/db/feed-repo.ts

Purpose and role: v0.6 append-only world chronicle (`world_feed`). Read-only
for players; server systems append GM events and mine-boss milestones.

## Exports

- `interface WorldFeedEvent { id, kind, payload, createdAt }`.
- `addFeedEvent(db, kind, payload = {})` — insert JSON payload, then trim:
  `DELETE WHERE id <= MAX(id) - 500` (a window into recent activity, not an
  audit log).
- `listFeedEvents(db, limit = 40): WorldFeedEvent[]` — newest first, limit
  clamped 1..200; corrupt payloads degrade to `{}`.

## Gotchas

- `kind` is an untyped string — consumers (client feed panel) switch on it;
  no validation here.
- The trim runs on every insert; insertion cost is bounded and the table
  never grows past ~500 rows.
