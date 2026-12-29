Pins the skills migration and the armor/medicine skill mechanics.

- Migration: weapon_skills data moves into skills, the old CHECK-constrained table is rebuilt, and re-running `openDb` is idempotent.
- Skills entity: 8 skills at creation, increment curve (first point free, then progress), level-cap stop, skillBonus fractions, weapon category mapping.
- Armor skill adds flat armor into armorAbsorb and the enemy turn; sync grants armor uses only on taking damage.
- Medicine: apiteck heals scale with the skill, using one trains it, full-HP use wastes nothing; hospital ignores it.

Fixtures: port-0 Fastify for API parts, :memory: DB, fs-loaded config. Exercises real DB migrations on in-memory copies.
