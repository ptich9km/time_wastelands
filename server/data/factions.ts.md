# server/data/factions.ts

Purpose and role: v0.6 Spec-15 pure faction data — no DB imports, so the data
loader and the entity layer share the same definitions. Territorial factions
control cities/patrols; guilds are social organizations (rep + contracts,
no territory, patrols or enlistment missions).

## Exports

- Types: `FactionContract`, `FactionNpc`, `TerritorialFactionDef` (kind:
  'territorial' — allyId, default/starter weapon, repPerAttack, contract,
  npc, joinQuestId), `GuildFactionDef` (kind: 'guild' — contactNpcId),
  union `FactionDef`.
- `FACTIONS` — four territorial factions (soviet, usa, europe, china) in an
  ally ring (soviet↔china, usa↔europe) with mirrored kill contracts
  (3 kills, +20 rep, `repPerAttack: 15`).
- `GUILDS` — traders_guild, free_stalkers, assassins_guild, diy_guild;
  `ALL_FACTIONS`, `FACTION_IDS`, `GUILD_IDS`.
- `GUILD_JOIN_COST = 15` — flat fee in army tags for any circle.
- `PATROL_MOBS: Record<string, Mob>` and `PATROL_MOB_IDS` — code-level mob
  definitions built by the private `patrolMob()` helper (level 4, stats from
  `npcEndForLevel`/`npcHpBonus`, guaranteed army_tag loot).

## Gotchas

- Patrol mobs and `stalker_ally` never come from `data/mobs.json` or spawn
  tables — they need no sprite atlas; attacking free stalkers costs no rep.
- Special AI overrides: `stalker_ally` is `guard` (v1.93, holds position
  instead of kiting), `stalker_patrol` is `skirmisher` (v0.35, high level).
- `starterWeaponId` is the one gun visible on the faction base counter at
  rep 0; it may differ from `defaultWeaponId` (soviet: Nagant vs PM).
- Only `soviet` has distinct default/starter weapons; the rest share one.
