# server/api/auth.ts

## Purpose
Authentication (v0.4): register/login/logout, session cookie `tw_sid`, and the
request guard that resolves the active character for every game route.

## Exports
- `authHook(req, reply)` — onRequest hook. Public paths: `/health`,
  `/api/auth/*`, `/api/i18n/*`; everything under `/api/` and `/ws/` is
  protected. Zero-account legacy mode is localhost-only (403 for LAN clients)
  and adopts the first existing character. With accounts, the session resolves
  `req.account`, `req.sessionToken`, `req.characterId`; a single character is
  auto-selected and the implicit choice is persisted (LAN presence keys on
  `sessions.character_id`).
- `installCharacterContext(app)` — `onRoute` wrapper binding `req.characterId`
  into AsyncLocalStorage (`runWithCharacter`) so repos never take ids, plus the
  `onRequest` hook. Declare module augmentation adds the three request fields.
- `authRoutes(app)` — register (rate-limited; first account must bootstrap
  locally; optional closed registration), login (scrypt verify, failure
  limiter, banned accounts 403), logout, `GET /api/auth/me`.

## Gotchas
- Cookie `Secure` is opt-in via `[server] secureCookies` — plain-HTTP LAN play
  would lose the session otherwise; test servers default to false.
- Character selection lives in characters.ts, not here.
