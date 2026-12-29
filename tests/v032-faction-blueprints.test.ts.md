Pins faction blueprint offers and their purchase gates.

- Data: every faction weapon and armor piece is covered by an offer paired with a scroll, recipe and matching output; token price and reputation gate rise with tier.
- Purchase: offers are locked away from the faction base, require front tokens and membership in that faction, and enforce the reputation gate; a buyable offer reports the token balance.

Fixtures: port-0 Fastify (faction routes), :memory: DB, reputation/membership/token helpers. Pins the "faction gear via blueprints only" invariant.
