# index.js.md

Parental-control settings screen. Lets the parent enable/disable the gate
and pick school difficulty (grades 1–5, two semesters each, value format
`grade_semester` like `3_2`).

## Exports

- `renderParentalControl(root, options)` — screen entry point; `options`:
  `character`, `pin` (verified by `pin-modal.js`), `onBack`,
  `onCharacterUpdated`.

## Behavior

- Settings live on the account — every character of the account shares
  them; every protected save re-verifies the PIN server-side.
- Enabling from scratch sets a new PIN; changing settings while the gate is
  on requires the current PIN (server-verified, attempt limiter applies).
- `parseDifficulty` normalizes unknown values to `1_1`.

## Interactions

- Reached only through the PIN gate on character select (`pin-modal.js`);
  the blocking mini-game overlay itself is `overlay.js`, opened by `api.js`
  when the server answers `403 parental_control_required`.
