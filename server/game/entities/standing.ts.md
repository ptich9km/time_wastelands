# standing.ts

X4-inspired faction standing progression. Positive display is capped at 40 (nothing above stays locked); it maps to X4 Foundations' logarithmic +0..+30 scale via `x4Rep = display * 0.75`.

## Exports
- Constants: `STANDING_MIN = -100`, `STANDING_MAX = 40`, `STANDING_X4_SCALE = 0.75`, `STANDING_SOFT_CAP = 10` (raw points below stay 1:1 with the visible number), `STANDING_RELATION_POINTS = 1500` (log-shape scale; visible 40 = 1496 raw), `MAX_STANDING_PROGRESS`.
- `isTerritorialFaction(id)`, `clampStanding(value)`.
- `displayStandingFromProgress(progress)` / `progressFromDisplayStanding(display)` — linear to 10, then logarithmic; negative standings stay linear down to -100.
- `StandingState`, `applyStandingDelta(db, factionId, delta, now)` — persists raw progress and stores the display value; negative deltas apply directly.

## Gotchas
- Guilds/circles keep their OWN linear reputation with a soft cap in `economy/contracts.ts` — never mix the two systems.
- Shop pricing maps standing to a ±15% multiplier (0.15/40 per point) in `shop.ts`.
