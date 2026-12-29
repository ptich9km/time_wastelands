# server/api/npc.ts

## Purpose
NPC REST API — dialogue lines / rumors and begging (Stage 8).

## Exports
- `npcRoutes(app: FastifyInstance)` — registers:
  - `GET /api/npc/:npcId?lang=` — dialogue (localized line + optional rumor)
    and enrichments: profession-master rank view (only when the character's
    profession matches), guild contact reputation, and for city robots a full
    city prosperity view (v0.90) so it lives in the dialog, not the action grid.
  - `POST /api/npc/:npcId/beggar` — the beggar mini-game via `beggar(db)`.

## Interactions
- `onTalk` fires quest "talk" objectives on every dialog read.

## Gotchas
- v0.26: `POST /api/npc/:npcId/train` was removed; workshop training lives at
  `POST /api/craft/train`. The profession rank view is computed only for the
  matching profession — a mismatched master shows none.
