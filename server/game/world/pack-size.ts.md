# pack-size.ts

Random opponent pack size for solo events and POIs (v1.89): weighted roll of 1-16 instead of the old fixed 1-3.

## Exports
- `EVENT_PACK_MIN/MAX` (1/16), `EVENT_PACK_COMMON_BAND = 3`, `EVENT_PACK_COMMON_CHANCE = 0.6`.
- `rollEventPackSize(rng)` — 60% lands in the common 1-3 band; otherwise the rare band 4-16 with descending weights (4 most likely, 16 rarest; total weight 91).

## Gotchas
- Used by activities and POIs; travel packs use the spawn config instead.
