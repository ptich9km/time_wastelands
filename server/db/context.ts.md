# server/db/context.ts

Purpose and role: v0.4 request-scoped character id via AsyncLocalStorage.
Accounts own up to 6 characters; instead of threading the id through ~50
repo signatures, the auth hook wraps every `/api/*` handler in
`runWithCharacter(...)` and repos ask `activeCharacterId(db)`.

## Exports

- `runWithCharacter<T>(characterId: number | null, fn: () => T): T` — runs
  `fn` inside a store carrying the character id.
- `contextCharacterId(): number | null` — the raw store value, null outside
  a request.
- `activeCharacterId(db): number` — the id repos use:
  - inside a request: the selected character id, or **0** when no character
    is picked (queries then match nothing — deliberate no-leak behavior);
  - outside a request (tests, scripts, sim): the oldest character row —
    single-player semantics the whole suite relies on.

## Gotchas

- The fallback queries the DB only when there is no store; with an empty
  characters table it returns 0.
- WebSocket plugins do not inherit the HTTP hook; they must call
  `runWithCharacter` themselves around battle settlement
  (`syncAfterBattle` runs in the host's context).
- `installCharacterContext` (server/index.ts) is the caller that wires this
  into Fastify.
