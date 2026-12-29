Pins the shared player-to-player trade window.

- Live updates push to both players and the items swap after both confirm.
- Transferred ammo merges into one stack preserving loose rounds; legacy duplicate stack rows fold during the boot migration.
- Confirmation resets on any selection change and on decline; bad openings are rejected.

Fixtures: port-0 Fastify (trade routes + player WS), real `ws` clients, :memory: DB with ammo-round helpers and the stack migration, fs-loaded data.
