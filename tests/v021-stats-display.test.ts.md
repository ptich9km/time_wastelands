Pins effective per-instance stats in display and battle payloads.

- A three-piece regen set cannot push regeneration above the persisted hp_max.
- An upgraded Type 54 shows the upgraded range while keeping the base value; the equipped weapon perk range adds on top; upgraded range and condition survive in the bank payload.
- The arms armor piece carries its instance stats into the battle participant; the client highlight reflects upgraded/perk-extended range.

Fixtures: port-0 Fastify (inventory+character+bank routes), :memory: DB, fs-loaded data/i18n.
