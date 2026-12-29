# start.ts

Stage 5a: builds the initial `BattleState` for every battle kind (arena, field,
dungeon/mine, mission). Reads DB state (inventory, perks, stats) at construction
time — after this the state must be self-contained so the engine stays pure.

Constants: `ARENA_MAP_SIZE` 16×8 (TimeZero 2.5:1 battle window), `FIELD_MAP_SIZE`
32×16 for field encounters/dungeons/missions; player spawns at q=4.

- `buildMobParticipant(mob, id, hex)` — participant from a (possibly
  mine/mission-scaled) mob template: NPC stats via `npc-stats.ts` (NPCs use the
  player stat system), equipment/condition, quality, plates, radiation
  protection, munitions from `deriveMobMunitions`, stealth radii applied later.
- `buildPlayerParticipant(character, options)` — from the character row: AP/HP
  caps, psi, zone HP, equipped gear with instance condition/upgrades, ammo
  start snapshot (`ammoStart` — the rows post-battle ammo settlement will
  deduct from), perk/profession bonuses are NOT baked in (engine args).
- `buildBattleState(params)` — assembles map (obstacles, size by kind), spawns
  mobs (elite/golden variants via `spawn.ts`), crates (`rollMineCrate`),
  forage patches, turn order, apCosts copied from battle.json, mission context
  (waves/scale/stealth flags), initial log.

Gotcha: `ammoStart` must reflect pre-battle inventory exactly; changing loadout
mid-battle should not regenerate it.
