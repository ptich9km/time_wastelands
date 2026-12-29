# regeneration.ts

Out-of-battle HP/psi regeneration (v0.10). Online-only: the client polls GET /api/character once a minute and this module grants at most one tick per 60 s; a closed tab stops polling, so offline time never accumulates.

## Exports
- `REGEN_INTERVAL_MS = 60_000`, `REGEN_ONLINE_GAP_MS = 2 * interval` — a longer gap means the tab was closed: no tick is paid.
- `REGEN_BASE_PER_LEVEL = 4`; `regenPerMinute(level, mult)` — deliberately doubled from the TZ original (2x level -> 4x level); Restoration perks raise the multiplier.
- `psiRegenPerMinute(psiMax)` — 5% of the pool, min 1.
- `OnlineRegenResult`, `OnlinePulseOptions` (radiation range/protection, psiMaxFlat, rng).
- `applyOnlineRegen(db, character, opts)` — one tick: heal, psi restore, radiation damage (floor 1 HP, never kills); the timestamp advances even when full/dead/in battle.

## Gotchas
- Radiation numbers come from the location's `RadiationRange`; protection from `radiation.ts`.
