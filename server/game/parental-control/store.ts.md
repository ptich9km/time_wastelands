# store.ts

Parental-control persistence and challenge lifecycle.

## Exports (PIN)
- `isValidPinFormat` — 4-8 digits (v1.74). `hasAccountPin`, `setAccountPin` (scrypt + random salt on the account row), `verifyAccountPin` — timing-safe compare, resets the attempt counter on success.
- `pinLockedFor` / `recordPinFailure` / `resetPinAttempts` — in-memory limiter (8 failures / 10 min window per account); a restart clears it, acceptable for a family server.

## Exports (settings & challenges)
- `getSettings(db, accountId, characterId)` / `setSettings(...)` — per-account (legacy: per-character) enabled flag + difficulty key.
- `recentSignatures(db, accountId, limit)` — recent task signatures fed back into the generator to avoid repeats.
- `PC_RESUME_WINDOW_MS = 1 h`; `findPendingChallenge`, `findUnusedPass`, `issueChallenge(db, ...)` — creates a challenge row and stores the answer server-side; `verifyChallenge(db, ...)` — checks the answer and issues a one-shot pass token; `isPassValid(db, accountId, characterId, token)` — unused, unexpired pass check (consumed by the guard).

## Gotchas
- Answers never leave the server; passes are single-use with a resume window.
