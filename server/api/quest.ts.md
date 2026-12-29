# server/api/quest.ts

## Purpose
Quest REST API (v0.2-C1a): list, start, abandon and turn in.

## Exports
- `questRoutes(app: FastifyInstance)` — registers:
  - `GET /api/quests` — grouped `{ available, active, completed }`.
  - `POST /api/quests/start { questId, choiceId? }` — branching quests take the
    chosen option's recipes on accept; the response keeps both the flat
    `quests` list (old clients/tests) and the grouped fields.
  - `POST /api/quests/abandon`, `POST /api/quests/claim { questId }`.

## Serialization
- Each entry resolves giver location and `giverHere`, per-objective display
  targets (explore → location, talk → NPC location, kill → mob or faction
  patrol, fetch → item with icon), the *resolved* objectives for the chosen
  branch (v0.26), reward items with name keys and recipe name keys.

## Interactions
- Claim pays XP through the shared level/xp config plus perk and profession
  bonuses; faction-join objectives hook into `onJoinFaction` elsewhere.
