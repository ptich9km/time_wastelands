# server/db/presence-repo.ts

Purpose and role: v0.6 lightweight location presence derived from recently
active sessions — no dedicated table. On a LAN server, a session that talked
to the server in the last few minutes is a reasonable "online here" signal.

## Exports

- `PRESENCE_TTL_MINUTES = 10`.
- `listPresentCharacters(db, locationId, excludeCharacterId, ttlMinutes?):
  PresentCharacter[]` — joins `sessions` → `characters`, keeps sessions with
  a bound character in the same location seen within the TTL window, takes
  `MAX(last_seen_at)` per character, excludes the requester, orders by name
  (NOCASE).

## Gotchas

- Timestamps are SQLite `datetime('now')` values compared with a SQLite
  relative modifier (`'-' || n || ' minutes'`) — timezone-consistent inside
  SQLite, do not mix with JS ISO strings here.
- Presence disappears only when `getSession` stops refreshing
  `last_seen_at` (session activity), not on logout.
