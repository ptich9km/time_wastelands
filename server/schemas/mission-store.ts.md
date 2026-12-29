# mission-store.ts

Zod schemas for data/mission-store.json (v0.55): the only sink for
operation tokens. The offer list is data-driven so prices can be
rebalanced without touching the API or client.

Exports:
- `MissionStoreOfferSchema` — id, itemId, qty (1-50), price in
  tokens (1-10000).
- `MissionStoreFileSchema` — unique offer ids, min 1 offer.
- Types `MissionStoreOffer`, `MissionStoreFile`.
