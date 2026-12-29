Pins online regeneration: HP/psi regen ticks driven by timestamps, not background jobs.

- Heals 4 x level per minute, floored at 1; psi restores 5% of the pool per minute out of battle.
- The online clock starts on migration without healing old saves; exactly one tick per elapsed minute, no catch-up for longer gaps.
- The Restoration perk chain applies as a replacement multiplier; no overhealing above hp_max; the clock advances even at full HP; 0 HP characters are not revived.
- GET /api/character exposes the regen figures.

Fixtures: port-0 Fastify (character routes), :memory: DB, fake timestamps via `vi`.
