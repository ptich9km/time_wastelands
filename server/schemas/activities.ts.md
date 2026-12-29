# activities.ts

Zod schemas for data/activities.json (v0.6): scenario-master
activity templates. The world activity generator picks a template
by weight and materializes it in the DB; solo battles carry a mob
pack, server events are informational.

Exports:
- `ActivityTemplateSchema` — kind (`solo_battle` / `server_event`),
  scope, i18n keys, weight, duration, location types, danger band,
  mobIds (max 8), `allyMobIds` (only code-level patrols may fight
  for the player), `trapChance`/`trapExtraMobs` (v1.93 fake rescue),
  optional `shopImport` (restock + discount for a city shop).
- `ActivitiesFileSchema` — unique template ids, min 1 template.
- Types `ActivityTemplate`, `ActivitiesFile`.

Cross-checks: solo_battle requires scope=solo and non-empty
mobIds; server_event requires scope=server, no mobIds; shopImport
is only valid on server_event; minDanger <= maxDanger.
