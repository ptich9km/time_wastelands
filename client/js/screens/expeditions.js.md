# expeditions.js

Expedition board: shows the three generated offers plus an active run. The server owns offers, run state and fights; this screen only displays and launches the next battle.

- `renderExpeditions(root, options)` — options: `onBack`, `onBattle(battleId)`. Loads `getExpeditions()`: `{ offers, run, eligible, minDanger, cooldownUntil? }`.
- `disposeExpeditionsScreen()` — stops the cooldown countdown timer; called by the router and at the start of each render.

Behavior:
- Active run renders a progress card (`cleared/rooms`, modifier chips, reward); "Next room" → `nextExpeditionRoom(getLang())` → 201 with battle hands off; "Exit" → `exitExpedition()` then reload. A finished run renders read-only alongside fresh offers.
- Offers show rooms/danger, modifiers, reward, Start → `startExpedition(id, getLang())`.
- 30-minute expedition cooldown (server-enforced): `cooldownUntil` starts a live mm:ss countdown that disables all start buttons; a 429 `cooldown` rejection restarts the countdown from `availableAt`/`cooldownUntil`.

Errors map through `KNOWN_ERRORS` (`no_weapon`, `too_safe`, `run_active`, …) to `ui.expeditions.error.<code>`, else `ui.error.data`. `eligible: false` or empty offers → `not_here` hint with `minDanger`.

Gotchas:
- `disposed` flag: every async continuation re-checks it before touching the DOM (screen can be replaced mid-request).
- Start buttons are collected in `startButtons` so the countdown can disable/re-enable them in bulk.
