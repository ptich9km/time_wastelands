// v0.54: mission waves. A mission room is fought as one battle: when every
// enemy of the current wave dies, the battlefield extends to the right and the
// next room's mobs spawn in the new columns. Victory is deferred by the engine
// until the last wave (context.missionWave < missionWaveTotal).

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { BattleLogEntry, BattleState } from './state';
import { buildMobParticipant } from './start';
import { scaleMobForMission } from './mission-scale';
import { missionRoomMobIds } from './mission-random';
import { markMobUnaware } from './stealth';
import { setMissionRunRoom } from '../entities/mission';
import { t, type Lang } from '../../i18n';

export const MISSION_WAVE_WIDTH = 8;

export type SpawnWaveResult = {
  state: BattleState;
  log: BattleLogEntry[];
  wave: number;
  total: number;
};

/**
 * Spawns the next mission wave and widens the map. Returns null when the
 * battle is not a mission, has no pending wave, or the mission data is gone.
 */
export function spawnNextMissionWave(params: {
  db: Database.Database;
  gameData: GameData;
  state: BattleState;
  lang: Lang;
}): SpawnWaveResult | null {
  const { db, gameData, state, lang } = params;
  const missionId = state.context.missionId;
  const runId = state.context.missionRunId;
  const wave = state.context.missionWave ?? 0;
  const total = state.context.missionWaveTotal ?? 1;
  if (!missionId || !runId || wave + 1 >= total) return null;

  const roomIndex = (state.context.missionRoom ?? 0) + 1;
  const mission = gameData.missions?.missions.find((entry) => entry.id === missionId);
  const room = mission?.rooms[roomIndex];
  if (!mission || !room) return null;

  const missionDelta = state.context.missionScaleDelta ?? 0;
  const sheet = missionRoomMobIds({
    gameData,
    mission,
    runId,
    roomIndex,
  })
    .map((mobId) => gameData.mobs.mobs.find((mob) => mob.id === mobId))
    .filter((mob): mob is NonNullable<typeof mob> => Boolean(mob));
  if (sheet.length === 0) return null;
  // v1.36: each later room wave follows the same character-level scaling.
  const mobs = missionDelta > 0
    ? sheet.map((mob) => scaleMobForMission(mob, missionDelta))
    : sheet;

  const oldWidth = state.map.width;
  const newWidth = oldWidth + MISSION_WAVE_WIDTH;
  const centerR = Math.floor(state.map.height / 2);
  const rowOffsets = [0, -1, 1, -2, 2, -3, 3, -4];
  const hexes = mobs.map((_, index) => ({
    q: Math.min(newWidth - 1, oldWidth + 1 + Math.floor(index / 4)),
    r: Math.max(0, Math.min(state.map.height - 1, centerR + (rowOffsets[index % rowOffsets.length] ?? 0))),
  }));

  const existingMobNumbers = state.participants
    .filter((participant) => participant.kind === 'mob')
    .map((participant) => Number(participant.id.replace('mob_', '')))
    .filter((value) => Number.isInteger(value));
  const nextMobNumber = Math.max(0, ...existingMobNumbers) + 1;

  state.map.width = newWidth;
  const spawned = mobs.map((mob, index) =>
    buildMobParticipant(mob, `mob_${nextMobNumber + index}`, hexes[index]!),
  );
  // v0.66: a stealth operation resets perception in every new wave, so the
  // guards of the next room do not inherit the alarm from the previous one.
  if (state.context.missionStealth) {
    spawned.forEach((participant, index) => {
      markMobUnaware(participant, mobs[index]!);
    });
  }
  state.participants.push(...spawned);
  state.turnOrder.push(...spawned.map((participant) => participant.id));

  // A wave always hands the turn back to a living player-controlled actor.
  const player = state.participants.find(
    (participant) =>
      participant.kind === 'player' &&
      participant.hp > 0 &&
      (participant.side ?? 'player') === 'player',
  );
  if (player) {
    state.currentActorId = player.id;
    state.phase = 'player_turn';
  }
  state.context.missionWave = wave + 1;
  state.context.missionRoom = roomIndex;
  setMissionRunRoom(db, runId, roomIndex);

  const now = new Date().toISOString();
  const log: BattleLogEntry[] = [
    {
      round: state.round,
      actor: 'system',
      type: 'system',
      text: t('battle.log.mission_wave', lang, {
        wave: wave + 2,
        total,
        room: t(room.nameKey, lang),
      }),
      meta: { wave: wave + 2, total, mapWidth: newWidth },
      createdAt: now,
    },
  ];
  state.log.push(...log);
  return { state, log, wave: wave + 1, total };
}
