Pins patrol scaling with zone level and stalker encounters.

- Patrol HP/stats/damage scale with the zone level; patrols never downgrade and clamp above the level cap.
- Deep zones send free stalkers while low zones keep faction patrols; the stalker pseudo-NPC resolves for the attack route.
- A patrol fight starts at the zone level and is stored in the battle context.

Fixtures: port-0 Fastify (faction routes), :memory: DB, fs-loaded data/i18n.
