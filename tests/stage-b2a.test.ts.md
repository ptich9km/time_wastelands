Pins the profession system: data, bonuses, choose/change and their application everywhere.

- data/professions.json: exactly 7 professions, i18n parity, invalid effect types rejected by Zod.
- chooseProfession is once-only with structured errors; medic +10 HP survives recalculation.
- changeProfession swaps bonuses (removes old, adds new), gates late paths (engineer/psionik) at level 6, rejects current/unknown ids without charging, costs tags.
- Application: stalker hit bonus, mercenary damage mult, psi ranged trade-off, trader prices, travel speed, encounter reduction; profession REST API.

Fixtures: port-0 Fastify, :memory: DB, fs-loaded data.
