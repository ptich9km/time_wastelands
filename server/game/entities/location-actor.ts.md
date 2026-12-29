# location-actor.ts

Generated location actors ("stub players", v0.5): seeded once per character with a deterministic PRNG, living in every location, attackable; a random one may ambush the player on arrival.

## Exports
- Config constants: `ACTOR_COUNT_MIN/MAX` (1-10 per location, 1-3 faction members), respawn delay 10-30 min, `ACTOR_NAME_KEYS` (20 i18n names).
- `ActorCountConfig`, `ActorArchetype` ('neutral' | 'faction' | 'corsair'), `LocationActor`, `ActorEquipment`.
- `ensureLocationActors(db, world, config, rng)` — seeds/regenerates the cast (`reseed` wipes and rebuilds); dead actors respawn after the delay with a fresh identity (lazy, timestamp-based).
- `getLocationActors`, `getActor`, `getAllActorRows`.
- `actorToMob(actor, items)` / `getActorMobs(db, items)` — converts an actor into a `Mob` for battle (HP via npc-stats, munitions derived).
- `materializeLocationControl(db, ...)` — ties the actor cast to location control state.

## Gotchas
- Rows are per owning character (`character_id` from AsyncLocalStorage context) — each player sees their own cast.
