# server/db/shop-offer-repo.ts

Purpose and role: v0.6 economy — event-only high-tier shop offers
(`shop_offers`) and the caravans (`caravans`) that carry unsold offers away
(and can be robbed). Timestamps are JS ISO strings end to end.

## Exports

- `interface ShopOfferRow` — shopId, itemId, status
  `active | sold | caravan`, createdAt, expiresAt.
- `interface CaravanRow` — offerId, shopId, itemId, locationId, mobIds
  (parsed from JSON), status `active | robbed | escaped`, robbedBy.
- Offers: `getActiveOffers(db, now?, shopId?)`, `getActiveOfferForItem`,
  `getExpiredOffers` (actives whose time has passed — the tick transitions
  them), `insertOffer`, `markOffer(id, 'sold' | 'caravan')` (guarded by
  current status 'active').
- Caravans: `insertCaravan(params)`, `getCaravan(id)`,
  `listActiveCaravans(db, locationId, now?)`,
  `listAllActiveCaravans`, `getExpiredCaravans`,
  `markCaravan(id, 'robbed' | 'escaped', robbedBy?)` — guarded by
  `status = 'active'`, so a caravan resolves once.

## Gotchas

- Offer → caravan transitions happen in the world tick, not here; the repo
  only marks states.
- Corrupt `mob_ids_json` degrades to an empty escort.
- No trimming: these tables are small and event-driven; the offer lifecycle
  is active → sold/caravan, not deletion.
