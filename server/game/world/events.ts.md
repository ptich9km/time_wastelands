# events.ts

Deterministic location events (v0.6-LAN3): one event window rotates every `windowMinutes`; the pick is seeded by location id + window (FNV hash + mulberry32), so every client and the server agree without a background job.

## Exports
- `ActiveWorldEvent { event, windowStart, windowEnd }`.
- `getWorldEvent(data, location, now)` — filters candidates by location type and danger band (falls back to the whole pool), weighted pick from the seeded rng.

## Gotchas
- Pure function of (data, location, now): same window -> same event everywhere. Shop price multipliers from the event feed `getShopBuyContext`; tests pin base prices by passing `worldEvents: undefined`.
