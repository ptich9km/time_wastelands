# npcs.ts

Zod schemas for data/npcs.json (Stage 8): named city NPCs.

Exports:
- `NpcSchema` — id, i18n name, locationId, `role` (UI icon hint:
  blacksmith/medic/miner...), optional portrait, at least one
  dialogue key, rumor keys, and v0.6 Spec-15 markers
  `professionId` (profession master) and `guildId` (guild
  contact).
- `NpcsFileSchema` — unique npc ids, min 1 NPC.
- Types `Npc`, `NpcsFile`.

Since v0.26 NPCs carry no `training` list: recipe learning moved
to the workshop catalog (data/training.json). Loader checks: one
master per profession, guild contacts point at their guild.
