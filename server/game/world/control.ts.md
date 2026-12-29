# control.ts

Bubble control bridge (v0.47): the strategic layer owns the controller; local screens, shops and actors read through this single helper, falling back to the static world.json owner until the strategic table is seeded.

## Exports
- `effectiveControllerId(db, location)` — `location_strategy.controllerId` or `location.controllingFaction`.
- `effectiveLocationControl(db, location)` — controller + garrison + unrest with strategy-or-zero defaults.

## Gotchas
- All control-sensitive paths (shop prices, caravans, hostile city checks, sieges) must call these — never read `location.controllingFaction` directly.
