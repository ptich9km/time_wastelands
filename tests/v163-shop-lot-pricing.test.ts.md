Pins shop lot pricing display and AI markup.

- The actual cheapest lot price shows when the shop has no NPC stock.
- Mixed lot tiers total correctly and the charged amount comes back from buy.
- AI lot prices vary within the markup band; legacy bot lots reprice.

Fixtures: port-0 Fastify (shop routes), :memory: DB, lot repos + ensureShopOffers, fs-loaded data/i18n.
