# server/api/missions.ts

## Purpose
Enlistment-office missions (v0.6): list, apply, next room, abort — plus the
office blueprint board and the token store. The client never resolves a
mission: battle sync advances the run.

## Exports
- `missionRoutes(app: FastifyInstance)` — registers:
  - `GET /api/missions` — serialized missions (rooms count only, kit, objective,
    level-scaled rewards, completions, cooldown, military rank gate), tokens,
    money, office blueprints and store offers, active and latest runs.
  - `POST /api/missions/accept` — military rank / level / fee checks in
    `acceptMission`.
  - `POST /api/missions/next` — starts the current room's battle
    (`missionRoomMobIds` with randomization); the character must stand in the
    office location — room battles never move the character.
  - `POST /api/missions/exit` — abort between rooms only.
  - `POST /api/missions/store/buy`, `/blueprints/buy`.

## Gotchas
- v1.36: over-level characters still see lower-band missions via mob scaling
  (`scaledToLevel`); v1.45: authored item rewards restored in full.
