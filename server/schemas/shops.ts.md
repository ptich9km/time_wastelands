# shops.ts

Zod schemas for data/shops.json (Stage 8): shop definitions.

Exports:
- `ShopStockEntrySchema` — itemId + baseQty (NPC shelves stock
  basic resources and supplies; ready gear reaches shops as
  persistent player/AI shop_lots, never the static stock).
- `ShopSchema` — id, i18n name, locationId, price `multiplier`,
  at least one stock entry, optional `starterWeaponId` (a faction
  base shows exactly one faction weapon) and
  `visibleWeaponLimit` (default 1).
- `ShopsFileSchema` — unique shop ids.
- Types `Shop`, `ShopsFile`, `ShopStockEntry`.

Loader checks: starterWeaponId exists, is a weapon and is present
in stock; faction-tagged weapons only appear in the owning
faction's shop (zarya_shop must hold none).
