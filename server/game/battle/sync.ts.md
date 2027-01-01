# sync.ts

Stage 6a: persists the consequences of a finished battle — HP, XP, level,
ammo, loot, death penalty, and the world hooks (garrison, siege, expedition,
territory capture, contracts, caravans, faction, blockades). The battle session
stores a sync timestamp and its rewards so a repeated call cannot award twice.

- `syncAfterBattle(params)` — entry point: **runs the full outcome pipeline for
  every player participant inside the host's `runWithCharacter(hostCharacterId)`
  context**; an ally's last hit must not write the host's loot. Per-viewer
  rewards are stored in `battle_sessions.rewards_json`
  (`{ hostCharacterId, byCharacterId }`).
- `collectLoot(...)` — loot rolls for a victory: resources (`resources.ts`),
  food (`food-loot.ts`), recipes (`rollRecipeDrops`); capacity checks
  (`canFitEntries`) before adding. Guaranteed entries with a `chance` field
  (0-1) roll against `rng()`; undefined still means always granted
  (v1.99.8, NPC weapon drops).
- `rollRecipeDrops(...)` — one-use recipe scroll drops by source; faction/lab/
  office blueprints stay out of this pool.
- `participantActed(state, id)` — did the participant do anything this battle.
- `PLAYER_WEAPON_LOSS_CHANCE = 0.1` — death costs the whole unequipped backpack
  plus this chance for the equipped weapon and −10% money; respawn at start.
- Ammo settlement: `settleAmmoAfterBattle` runs at the top of sync, subtracting
  spent rounds from the `ammoStart` rows **before** loot is added — same-caliber
  pickups are never overwritten.
- Skill growth is gated: `context.missionId` battles pay no skill XP (missions
  pay perk points instead).

The single authority for post-battle writes; the engine only reports outcomes.

v1.99.2: defeat respawn location — `deathRespawnLocation()` returns the settled
home city (`getHomeCityId`, Settle Here) falling back to `world.startLocationId`.
Regular battles respawn to home/start; a failed mission still prefers its
enlistment office first. Cities are safe zones, so the respawn point is safe.

v1.99.6: `collectLoot` takes an optional `eliteZoneDrop` entry (from
`spawn.eliteZoneDrop` in battle.json); it rolls per defeated elite only.
Callers pass `eliteZoneDropFor(world, battle locationId, config)` — undefined
outside elite zones, so radium cannot drop anywhere else.
