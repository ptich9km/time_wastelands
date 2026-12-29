Pins the military rank ladder and psi awakening.

- Ranks derive from mission completions, grant their perk automatically, feed combat bonuses, and the rank state plus auto-taken perks appear in GET /api/perks.
- Psi awakening is closed before the level-6 quest and open after it; a psi perk with an AP penalty reduces actual AP; firearm and AP trade-offs apply; active abilities unlock after awakening.

Fixtures: port-0 Fastify (perk routes), :memory: DB, quest claim to trigger awakening, fs-loaded data/i18n.
