# waves.ts

v0.54 mission waves: one mission room chain runs as a single battle. When the
current wave's enemies die, the battlefield extends right and the next room's
mobs spawn in the new columns; the engine defers victory until the last wave
(`context.missionWave < missionWaveTotal`).

- `MISSION_WAVE_WIDTH = 8` — columns added per wave.
- `SpawnWaveResult { state, log, wave, total }`.
- `spawnNextMissionWave({db, gameData, state, lang})` — null when not a mission,
  no pending wave, or mission data is gone. Otherwise:
  - roster from `missionRoomMobIds` (stable per runId), scaled by
    `scaleMobForMission` when `context.missionScaleDelta > 0`;
  - map widened by 8, mobs placed near the seam around the vertical center
    (rowOffsets zig-zag), sequential `mob_N` ids continuing existing numbering;
  - stealth operations reset perception per wave (`markMobUnaware`) so the next
    room's guards do not inherit the alarm;
  - turn handed to a living player-controlled actor, `player_turn` phase;
  - `context.missionWave`/`missionRoom` advanced and persisted via
    `setMissionRunRoom` (the only DB write here — run bookkeeping, not engine
    state);
  - localized system log entry with wave/total/room meta.

Mutates the passed `BattleState`; called by `service.ts` between player turns.
