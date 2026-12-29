# mission.ts

Enlistment-office missions (v0.6): application, room progression, completion and failure. No combat logic — the API starts a normal battle per room and battle sync advances/fails the run.

## Exports
- `missionXpReward(mission, characterLevel)` / `missionMoneyReward(...)` — band-based rewards; XP fades for overleveled repeats (`base / (1 + overshoot)`).
- `MissionRun`, `getMission`, `getActiveMissionRun`, `getLatestMissionRun`, `getMissionCompletions(db)`, `hasCompletedMission`.
- `MISSION_COOLDOWN_MS = 2 h`; `getMissionCooldownUntil`, `canAcceptMission` (AcceptCheck with reason).
- `acceptMission(db, ...)` — fee paid once, kit granted immediately (capacity-checked); a run is tied to the character, not the office; leaving only between battles.
- Completion/failure helpers: perk points paid ONCE per mission forever; money/items/reputation/mission tokens on every completion; level-up via `applyLevelUp`.

## Gotchas
- Skills do not grow in mission battles — `context.missionId` gates skill increments; missions pay perk points instead.
- Completion count also drives the military rank ladder (`military.ts`).
