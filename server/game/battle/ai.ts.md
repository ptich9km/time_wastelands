# ai.ts

Stage 5e: mob AI — pure decisions, no side effects, RNG injected. The engine
applies the decisions inside `runEnemyTurn`; this module never mutates state or
touches the DB.

- `MobDecision` — move | shoot | melee | ability (with target/zone) | reload |
  explosive throw/rocket | endTurn.
- `NPC_AIM_WEIGHTS` / `chooseNpcAimZone(rng)` — v1.57 smart aim zones
  (torso 65 / legs 15 / arms 10 / head 10); part of the standing decision that
  NPCs use the player stat system.
- `mobMoveAp(def, mob?)` / `mobAttackAp(def)` — AP costs from mob data/config
  (numbers passed in, consistent with the engine's no-local-AP-table rule).
- `findBestMoveHex(params)` — scores reachable hexes for approach/retreat/flank;
  ranged mobs retreat when the player closes in.
- `decideMobAction(state, mob, ...)` — per-archetype behavior: aggressive,
  coward, role abilities; respects stealth (`aware`), pending telegraphs,
  cooldowns, and — v1.72 — `blastHitsAllies`: NPC explosives hurt everyone
  including their own team, so the AI refuses a landing area that would catch a
  living teammate.

v1.96.1: `firstStepToward` is a BFS path step, not a greedy nearest-neighbor
step. The greedy version idled or oscillated in front of concave obstacles
(all forward neighbors blocked or non-improving → sideways-then-back ping-pong,
pinned by `tests/v1961-mob-pathing.test.ts`). It now BFS-walks the whole free
graph and returns the first hex of the shortest path; used by both normal
approach and `findPackFlankStep`. Deterministic via sorted expansion.

Decisions are then executed by `runEnemyTurn` (engine.ts) with the same
config/items/mobs arguments.

v1.96.2: `isRanged` also excludes mobs with `attack.melee` — a reach-2 biter
closes in and bites instead of kiting at distance 2.

v1.99.4: the mob's explosive decision uses `hasExplosiveLob` — rockets still
need `hasProjectilePath`, thrown grenades always lob (bounds only). The
second-blast candidate filter uses `hasThrowPath`.
