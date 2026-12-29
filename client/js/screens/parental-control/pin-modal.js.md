# pin-modal.js.md

PIN gate in front of the parental-control settings screen. The parent
knows the PIN; a child clicking the settings entry gets a password prompt
and cannot reach the screen without it. Verification is server-side
(`POST /api/parental-control/verify-pin`), so the attempt limiter applies.

## Exports

- `openParentalPinGate()` — resolves with the PIN to reuse for subsequent
  saves, or `null` when denied (cancel / locked):
  - `''` — no PIN set on the account, settings are open;
  - `string` — server-verified PIN (the settings screen reuses it);
  - `null` — cancelled or locked by the attempt limiter.

## Gotchas

- If `/api/parental-control/status` cannot be read, the entry is treated as
  protected (`pinSet = true`) — a server hiccup must not open the settings
  to a child.
- The dialog loops until the server accepts, the user cancels, or the
  limiter locks the account.
