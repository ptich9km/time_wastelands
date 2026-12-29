# server/api/parental-control.ts

## Purpose
Parental control: status, PIN-protected settings, math/logic challenges that
gate the game, and reward passes.

## Exports
- `parentalControlRoutes(app: FastifyInstance)` — registers:
  - `GET /api/parental-control/status` — enabled flag, difficulty, `pinSet`,
    pending challenge and unspent pass (asked on boot so nothing is lost on reload).
  - `POST /verify-pin` — settings-screen gate; failure limiter returns 429 when locked.
  - `POST /settings` — any effective change while control is on requires the
    PIN; enabling without a PIN forces setting one (otherwise the child could
    disable the gate). Also rotates the PIN.
  - `POST /challenge` — returns the pending challenge unchanged if one exists
    (a reload must not let a child reroll for an easy task), otherwise issues one.
  - `POST /answer` — verifies and grants a reward pass plus experience (v1.85).
  - `POST /consume` — consumes a pass (also accepted via `x-parental-pass` header).

## Gotchas
- Legacy zero-account mode uses the account sentinel 0 and has no PIN.
- The legacy `/api/character/parental-control*` routes were removed: they
  duplicated paths and bypassed the account-level PIN.
