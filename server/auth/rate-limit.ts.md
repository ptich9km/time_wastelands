# server/auth/rate-limit.ts

Purpose and role: all in-memory throttling for the single-process server —
login throttling (v0.51), registration throttling (v0.92) and per-session/IP
action limits for economy/battle/chat endpoints (v1.03/v1.90). State is
intentionally not persisted.

## Exports

Login (5 failures per `ip|login` pair blocks for 15 min; success clears):
- `LOGIN_WINDOW_MS`, `LOGIN_MAX_FAILURES`
- `isLoginBlocked(ip, login, now?)`, `recordLoginFailure(ip, login, now?)`,
  `clearLoginFailures(ip, login)`.

Registration (20 attempts per IP per 15 min, failures AND successes count):
- `REGISTER_WINDOW_MS`, `REGISTER_MAX_ATTEMPTS`
- `isRegisterBlocked(ip, now?)`, `recordRegisterAttempt(ip, now?)`.

Action limits (`ACTION_RATE_LIMITS`, per scope): battle 30/10s, shop 40/10s,
craft 30/10s, inventory 40/10s, trade 30/10s, chat 10/60s.
- `actionScopeForPath(method, path): ActionScope | null` — POST only;
  `/api/testing/` exempt; prefix maps for battle/shop/craft/inventory, regex
  for `/api/(agents|actors)/:id/trade`, exact `/api/chat`.
- `consumeActionRateLimit(scope, identity, now?): boolean` — fixed-window
  counter per `scope|identity`; true = allowed.
- `resetLoginRateLimits()`, `resetActionRateLimits()` — test hooks (isolated
  test servers share one process).

## Gotchas

- All three maps self-prune at 1000/5000/1000 entries to bound memory on a
  long-running server; pruning iterates and deletes only expired entries.
- Keys are normalized: login is trimmed + lowercased, scoped by IP.
