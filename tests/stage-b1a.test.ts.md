Pins the perk system end to end: data schema, availability rules, bonuses and their effects.

- data/perks.json loads, rank chains are contiguous, previousPerk references exist, are lower-tier and acyclic.
- Availability: tier gating by level/previous perks, reasons `no_points`/`taken`.
- takePerk accounting and error codes; getPerkBonuses aggregates flat/multiplicative effects (rank chains take the highest rank, damage mults multiply).
- Application: battle HP from persisted stats, hit/crit flat bonuses shift the formulas exactly, silver_tongue raises sell prices; perk REST routes.

Fixtures: port-0 Fastify, :memory: DB, fs-loaded perks/i18n.
