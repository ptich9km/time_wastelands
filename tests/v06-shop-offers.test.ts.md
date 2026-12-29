Pins the v1.51 resource-shop contract.

- NPC shelves never generate gear offers and stay resource-only; resource quantities scale with city prosperity.
- Crafted gear reaches shops only as player/AI lots, which persist until bought; the shop API exposes resources and lot-only gear.
- Buying non-resource NPC stock is rejected even when an old state row still claims stock.

Fixtures: port-0 Fastify (shop routes), :memory: DB, lots + reputation + city state helpers, fs-loaded data/i18n. Core standing-decision suite (shops are resource markets).
