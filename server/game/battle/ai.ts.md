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

Decisions are then executed by `runEnemyTurn` (engine.ts) with the same
config/items/mobs arguments.
