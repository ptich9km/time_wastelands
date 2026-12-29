# server/auth/action-rate-limit.ts

Purpose and role: v1.03 Fastify `onRequest` hook wiring the action rate
limits from `rate-limit.ts` onto economy/battle/chat POST routes.

## Exports

- `installActionRateLimit(app: FastifyInstance): void` — registers one
  `onRequest` hook.

## How it works

- Identity: the raw `tw_sid` cookie value (`sid:<token>`) when present, else
  `ip:<req.ip>`. Parsing is a simple regex, not `parseCookies` — deliberately
  independent of the accounts module.
- For each request, `actionScopeForPath(method, path)` (non-POST and unmapped
  paths return null → no limiting) selects a scope; `consumeActionRateLimit`
  decides. On rejection: `429` with body `{ error: 'rate_limited' }` and
  `Retry-After: 10`.

## Gotchas

- Runs before auth, so an unknown session is throttled by IP, not per account.
- Scopes include `/api/testing/` exemption (never limited) and a chat scope
  (10 msg/min, v1.90); limits themselves live in `rate-limit.ts`.
