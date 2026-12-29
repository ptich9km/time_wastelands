Pins repair and upgrade REST endpoints.

- Repairing a worn weapon permanently lowers max durability; soulbound weapons repair while equipped.
- Upgrade payload exposes prices, levels and effects with the inventory; repair material prices are per instance with the amount on hand.
- Upgrading accuracy/magazine on a firearm works; missing upgrade materials are reported explicitly; repairs are refused outside a city.

Fixtures: port-0 Fastify (character+inventory routes), :memory: DB, fs-loaded data/i18n.
