# world_events.ts

Zod schemas for data/world-events.json: rotating world events.
All locations rotate together on one shared `windowMinutes`
window (default 30).

Exports:
- `WorldEventSchema` — id, i18n keys, weight, tone
  (`calm/danger/loot/mystery`), location-type and danger-band
  filters, plus the mechanical effects read by the location/shop
  layers: `shopPriceMult` (0.5..2, 1 = no change) and `dangerMod`
  (-50..50).
- `WorldEventsFileSchema` — unique ids, min 1 event.
- Types `WorldEvent`, `WorldEventsFile`.

Gotcha: shop tests that pin base prices must load game data with
`worldEvents: undefined` — the rotating `shopPriceMult` shifts
prices.
