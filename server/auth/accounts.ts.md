# server/auth/accounts.ts

Purpose and role: account registration/login, session lifecycle and cookie
helpers. Introduced in v0.4; passwords are scrypt-hashed with a per-account
salt, session tokens are 32-byte random hex strings.

## Exports

- Constants: `LOGIN_RE` (3–20 chars of `[A-Za-z0-9_.-]`), `PASSWORD_MIN = 6`,
  `PASSWORD_MAX = 72`, `SESSION_COOKIE = 'tw_sid'`, `SESSION_TTL_MS` (30 days).
- `interface Account`, `AccountRow`, `AdminAccountRow`, `SessionInfo`
  (`{ account, characterId }`), `RegisterError`/`RegisterResult`.
- `countAccounts(db): number`.
- `registerAccount(db, login, password): RegisterResult` — validates, checks
  uniqueness, inserts scrypt hash + random salt; the very first account adopts
  orphan characters (`account_id IS NULL`) inside one transaction so a
  pre-v0.4 save is not lost.
- `getAccountById(db, id): Account | null` — never exposes the hash.
- `verifyCredentials(db, login, password): Account | 'banned' | null` —
  constant-time hex comparison (`timingSafeEqual`), stamps `last_login_at`,
  returns the sentinel `'banned'` for banned accounts.
- `listAccountsAdmin(db)` — console-only listing with character/session counts.
- `setAccountPassword(db, login, password)` — new salt + hash, deletes all
  sessions of the account. `setAccountBanned(db, login, banned)` — ban/unban,
  banning closes sessions. `clearAccountSessions(db, login): number | null`.
- `createSession(db, accountId): string` — new token, prunes sessions older
  than `SESSION_TTL_MS`. `getSession(db, token)` — refreshes `last_seen_at`,
  returns null for banned accounts. `deleteSession`, `setSessionCharacter`.
- `parseCookies(header)` — manual Cookie header parsing (no @fastify/cookie).
- `sessionCookie(token, secure)` / `clearedSessionCookie(secure)` — Set-Cookie
  strings: HttpOnly, SameSite=Lax, Max-Age = 30 days.

## Interactions and gotchas

- All session timestamps are SQLite `datetime('now')` (UTC, no `T`/`Z`);
  `createSession` prunes with an ISO cutoff, which compares correctly.
- HTTP handlers resolve the session here; WebSocket upgrades use
  `ws-auth.resolveUpgrade` instead because they bypass Fastify routing.
- Admin mutations (password/ban/kick) are reachable only from the stdin
  console (`admin/console.ts`), never via HTTP routes.
