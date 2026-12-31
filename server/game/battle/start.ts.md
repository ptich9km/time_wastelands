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

v1.97.1: obstacle variety and scenes. `OBSTACLE_VARIANTS` maps each obstacle
type to several sprite paths; every placed obstacle picks one at random
(`obstacleImage`). Field clusters get ONE archetype per cluster (crate pile /
wall line / rock fall) instead of a random type per cell, so clusters read as
scenes. New sprites cut from `import/battle_props_4x4_raw.png` (Qwen atlas):
crate_closed/open/stack/barricade, ammo_box, supply_crate, oil_barrel,
barrel_pair, wall_concrete_seg, wall_brick(?), wall_fence_steel/scrap,
sandbag_stack2, concrete_rubble, tire_stack, concrete_barrier.

v1.97.4 cluster composition: `composeCluster(archetype, cells, lineDir?)`.
Wall/barricade clusters grow as a straight line along one of 3 hex axes
(`HEX_LINE_DIRS`); every cell gets `rotate = hexStepAngle(dir)` and scale
1.15-1.25 so segments butt into one continuous wall. Crate/rock piles keep
the blob growth with index-seeded scale/rotate/flip variation (same map ->
same silhouette). bush variants are mushroom-only (dense_conifer removed).
ObstacleSchema gained optional rotate/scale/flip.

v1.98: applyWeaponApDiscount(apCosts, discount) exports the mastery perk
discount (shoot<Cap>/reload<Cap>, floor 1); buildBattleState takes an
optional weaponApDiscount record and applies it to the state's apCosts copy
so client displays match engine charges.
