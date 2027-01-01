# location-actor.ts

Generated location actors ("stub players", v0.5): seeded once per character with a deterministic PRNG, living in every location, attackable; a random one may ambush the player on arrival.

## Exports
- Config constants: `ACTOR_COUNT_MIN/MAX` (1-10 per location, 1-3 faction members), respawn delay 10-30 min, `ACTOR_NAME_KEYS` (20 i18n names), `NPC_WEAPON_DROP_CHANCE` (0.1 — shared with agents.ts, mirrors the player death loss rule).
- `ActorCountConfig`, `ActorArchetype` ('neutral' | 'faction' | 'corsair'), `LocationActor`, `ActorEquipment`.
- `ensureLocationActors(db, world, config, rng)` — seeds/regenerates the cast (`reseed` wipes and rebuilds); dead actors respawn after the delay with a fresh identity (lazy, timestamp-based).
- `getLocationActors`, `getActor`, `getAllActorRows`.
- `progressLocationActors(db, items, now, random?)` — lazy minute tick: living actors of the active character gain simulated XP, level up to `ACTOR_LEVEL_CAP` (22), refresh HP and re-roll level-appropriate gear; returns the number leveled. Called from `ensureLocationActors()`.
- `actorToMob(actor, items)` / `getActorMobs(db, items)` — converts an actor into a `Mob` for battle (HP via npc-stats, munitions derived). v1.99.8 death drops mirror the player rule: carried armor never enters `loot.guaranteed`, the weapon carries `chance: NPC_WEAPON_DROP_CHANCE`, ammo/medkits/army_tag ("backpack") stay guaranteed.
- `materializeLocationControl(db, ...)` — ties the actor cast to location control state.

## Gotchas
- Rows are per owning character (`character_id` from AsyncLocalStorage context) — each player sees their own cast.
- Progression is gated by meta key `location_actors_tick_at:<characterId>` (first call only initializes the clock); dead actors and respawned rows reset `xp`. `location_actors.xp` has an explicit ALTER migration for old saves.
