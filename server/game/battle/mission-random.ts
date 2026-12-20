// v1.37: generated enlistment-office missions keep their enemy roster and count
// hidden until a room starts. The stored rooms are valid placeholders for
// validation and the UI; each run derives a stable composition per room from
// its run id, so reconnecting keeps the same fight but repeating the mission
// rolls new NPCs and pack sizes.

import type { Mission } from '../../schemas/missions';
import type { Mob } from '../../schemas/mobs';

function hashString(value: string): number {
  let hash = 2166136261 >>> 0;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function missionRoomMobIds(params: {
  gameData: { mobs: { mobs: Mob[] } };
  mission: Mission;
  runId: number;
  roomIndex: number;
  maxMobs?: number;
}): string[] {
  const { gameData, mission, runId, roomIndex } = params;
  const room = mission.rooms[roomIndex];
  if (!room) return [];
  if (!mission.randomized) return [...room.mobIds];
  const level = Math.max(1, Math.min(22, mission.minLevel));
  // v1.49: high-level generated missions used to draw from a single exact
  // level and felt monotonous. Allow neighbouring levels (±1 clamped), with the
  // exact-level mobs weighted twice so the band still dominates.
  const expanded: Mob[] = [];
  for (const mob of gameData.mobs.mobs) {
    if (mob.level === level) expanded.push(mob, mob);
    else if (Math.abs(mob.level - level) === 1) expanded.push(mob);
  }
  const pool = expanded.length > 0 ? expanded : gameData.mobs.mobs.filter((mob) => mob.level === level);
  if (pool.length === 0) return [...room.mobIds];
  const uniquePool = [...new Set(pool)];
  const maxMobs = Math.max(1, params.maxMobs ?? 5);
  const singlePool = uniquePool.length === 1;
  const maxCount = Math.min(
    maxMobs,
    singlePool ? 3 : Math.min(5, 2 + Math.ceil(level / 6)),
  );
  const rng = mulberry32(
    hashString(`${mission.id}|${runId}|${roomIndex}|${level}`),
  );
  const count = 1 + Math.floor(rng() * maxCount);
  const picks: string[] = [];
  const target =
    mission.objective?.type === 'assassinate'
      ? mission.objective.targetMobId
      : undefined;
  if (
    target &&
    roomIndex === mission.rooms.length - 1 &&
    uniquePool.some((mob) => mob.id === target)
  ) {
    picks.push(target);
  }
  while (picks.length < count) {
    let index = Math.floor(rng() * pool.length);
    if (
      picks.length > 0 &&
      pool.length > 1 &&
      picks.length < 2 &&
      pool[index]!.id === picks[0]
    ) {
      index = (index + 1) % pool.length;
    }
    picks.push(pool[index]!.id);
  }
  return picks;
}
