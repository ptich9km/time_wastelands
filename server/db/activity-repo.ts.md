# server/db/activity-repo.ts

Purpose and role: v0.6 persistence for scenario-master world activities
(`world_activities`): the generator writes them, the right-rail panel reads
them, and a solo battle is claimed atomically.

## Exports

- Types: `WorldActivity` (camelCase view of the row, `mobIds` parsed from
  `mob_ids_json`, `packSize` floored at 1), statuses `active|claimed|expired`,
  kinds `solo_battle|server_event`, scopes `solo|server`.
- `createActivity(db, input): WorldActivity` — insert + bounded table:
  deletes rows with `id <= MAX(id) - 200`.
- `getActivity(db, id)`, `listActiveActivities(db, now)` (unexpired, newest
  first), `getActiveActivityByTemplate(db, templateId, locationId, now)`.
- `claimActivity(db, id, characterId, now): WorldActivity | null` — atomic
  single-statement UPDATE guarded by `status = 'active' AND expires_at > ?`;
  null when someone else claimed first.
- `releaseActivity(db, id, characterId)` — only the claimer may release back
  to `active`.
- `expireActivities(db, now): number` — bulk-expires overdue actives.

## Gotchas

- Timestamps are ISO strings supplied by callers (lazy tick, no background
  job); comparisons are string-based, so all writers must use ISO.
- Corrupt `mob_ids_json` silently degrades to `[]` (parse guard).
