# activities.ts

Scenario-master activity generator (v0.6). Intentionally lazy: GET /api/activities materializes one solo activity at the player's location plus one server-wide activity when needed.

## Exports
- `createActivityFromTemplate(db, template, location, now, rng)` — creates the row (weighted pack size via `rollEventPackSize`) and writes a feed event.
- `EnsureActivitiesParams`, `ensureWorldActivities(db, ...)` — expiry pass (`expireActivities`), then top-up respecting eligibility (location type, danger band), scope rules and the 60 s solo cooldown stored in `meta` (`activity_solo_at:<id>`).

## Gotchas
- Solo cooldown and generation are keyed by character id in the `meta` table; timestamps, not timers.
- `shopImport` template activities are consumed by `shop.ts` as import events.
