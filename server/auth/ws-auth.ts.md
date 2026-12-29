# server/auth/ws-auth.ts

Purpose and role: v0.4 identity resolution for WebSocket upgrades. The battle
and lobby sockets hook `server.on('upgrade')` and bypass Fastify routing, so
the HTTP auth hook and the AsyncLocalStorage wrapper never run for them; each
WS plugin resolves the session here and binds the character itself.

## Exports

- `interface UpgradeIdentity { characterId: number | null; accountId: number | null }`
- `resolveUpgrade(db, req): UpgradeIdentity | null` — null means "refuse the
  upgrade". Three branches:
  1. No db (unit-test lobby plugin on a bare Fastify instance) → anonymous
     identity `{ null, null }`.
  2. Zero accounts → legacy mode, localhost-only (via `isLoopbackAddress`);
     the oldest character row wins.
  3. Otherwise: parse the `tw_sid` cookie, `getSession`, pick the session's
     active character; if the session has none and the account owns exactly
     one character, that one is auto-selected.
- `rejectUpgrade(socket, status = 401, reason)` — writes a minimal HTTP/1.1
  response by hand and destroys the socket.

## Gotchas

- Fails closed: with accounts present, any request without a valid session is
  rejected — remote zero-account clients are never accepted.
- Character binding here is separate from `context.ts` AsyncLocalStorage; the
  WS plugin must run its own `runWithCharacter` scope.
