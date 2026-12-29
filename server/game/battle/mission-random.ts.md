# mission-random.ts

v1.37 generated enlistment-office missions keep their enemy roster hidden until
a room starts; stored room `mobIds` are validation/UI placeholders only.

- `missionRoomMobIds({gameData, mission, runId, roomIndex, maxMobs?})` — for
  non-randomized missions returns the authored room ids. For randomized ones it
  derives a stable composition: `mulberry32(hashString("id|runId|roomIndex|level"))`
  seeds the roll, so reconnecting mid-run reproduces the same fight while
  repeating the mission rolls new NPCs.
  - Pool: mobs at `mission.minLevel` (clamped 1..22) weighted ×2 plus ±1-level
    neighbors (v1.49 anti-monotony).
  - Count: 1..maxCount (maxMobs or min(5, 2 + ceil(level/6)); single-mob pool
    caps at 3). Assassinate objectives force the target into the last room.
- Internal `hashString` (FNV-1a) and `mulberry32` are local — deterministic, no
  shared RNG state.

`waves.ts` calls this for every room; the same ids must be reproducible from
state alone (never store the rolled roster).
