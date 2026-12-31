// Stage 7: mob spawn / encounter rolls for world travel.

import type { Location } from '../../schemas/world';
import { withNpcHp } from '../entities/npc-stats';
import type { Mob } from '../../schemas/mobs';
import type { SpawnConfig, SpawnGoldenConfig } from '../../schemas/battle_config';
import { spawnConfigGolden } from '../../schemas/battle_config';
import type { WorldState } from '../../db/world-repo';

export function randInt(min: number, max: number, rng: () => number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

// world_state rows written by SQLite datetime('now') have no timezone marker;
// treat them as UTC so the respawn comparison does not depend on the host TZ.
function parseDbTime(value: string): number {
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  return Date.parse(normalized);
}

function pickWeighted<T extends { weight: number }>(entries: T[], rng: () => number): T {
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  let roll = rng() * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll < 0) return entry;
  }
  return entries[entries.length - 1];
}

function groupKey(mob: Mob): string | null {
  if (mob.tags.includes('bandit')) return 'bandit';
  if (mob.tags.includes('spore')) return 'spore';
  if (mob.tags.includes('animal')) return 'animal';
  if (mob.tags.includes('human')) return 'human';
  return null;
}

function mixedGroupCandidates(params: {
  primary: Mob;
  location: Location;
  mobs: Mob[];
  minLevel: number;
}): Array<{ mobId: string; weight: number }> {
  const { primary, location, mobs, minLevel } = params;
  if (primary.level < minLevel) return [];
  const primaryGroup = groupKey(primary);
  if (!primaryGroup) return [];
  const [locMin, locMax] = location.levelRange;
  const seen = new Set<string>();
  const result: Array<{ mobId: string; weight: number }> = [];
  for (const entry of location.spawnTable) {
    if (entry.mobId === primary.id || seen.has(entry.mobId)) continue;
    const candidate = mobs.find((m) => m.id === entry.mobId);
    if (!candidate) continue;
    if (groupKey(candidate) !== primaryGroup) continue;
    if (Math.abs(candidate.level - primary.level) > 2) continue;
    if (candidate.spawnLevelRange[1] < locMin || candidate.spawnLevelRange[0] > locMax) {
      continue;
    }
    seen.add(entry.mobId);
    // Prefer a different combat role: a melee pack should be reinforced by a
    // shooter, not by another copy of the same brute. The weights stay
    // deterministic for tests because they only scale the existing entry.
    const roleBonus = candidate.attack.range !== primary.attack.range ? 2 : 1;
    const profileBonus = candidate.ai !== primary.ai ? 1.5 : 1;
    result.push({
      mobId: candidate.id,
      weight: entry.weight * roleBonus * profileBonus,
    });
  }
  return result;
}

export type EncounterRoll =
  | { encounter: false }
  | {
      encounter: true;
      mobIds: string[];
      isElite: boolean[];
      isGolden: boolean[];
      massFight?: boolean;
    };

// Stage 10a-fix: the first band whose maxLevel covers the location wins.
// The fallback keeps older/incomplete configs usable at runtime; the Zod
// schema requires at least one band for data loaded from battle.json.
export function packSizeForLevel(config: SpawnConfig, level: number): { min: number; max: number } {
  const bands = config.packSizeByLevel;
  const band = bands.find((b) => level <= b.maxLevel)
    ?? bands[bands.length - 1]
    ?? { min: config.packMin, max: config.packMax };
  return { min: band.min, max: band.max };
}

// The spec signature omits the mob list, but the level-range/tags/elite checks
// are impossible without it — mobs is passed in explicitly.
export function rollEncounter(params: {
  location: Location;
  worldState: WorldState | null;
  config: SpawnConfig;
  mobs: Mob[];
  rng: () => number;
  now?: number;
  // v0.2-B2a: flat subtraction from the encounter chance (player profession).
  encounterReduction?: number;
  // v0.6-LAN3: location event danger modifier.
  dangerMod?: number;
  // v0.6: "Here you are" perk adds to the golden-mob roll chance.
  goldenBonus?: number;
  // v0.6: "Give me more" / "Come Here" scale the pack size.
  packSizeMult?: number;
  // v0.95: probability that a bandit/monster encounter escalates into a
  // larger mixed mass fight.
  massFightChance?: number;
}): EncounterRoll {
  const { location, worldState, config, mobs, rng } = params;
  const now = params.now ?? Date.now();

  if (location.type === 'city') return { encounter: false };
  if (worldState?.respawnAt && now < parseDbTime(worldState.respawnAt)) {
    return { encounter: false };
  }
  const effectiveDanger = Math.min(
    100,
    Math.max(0, location.dangerLevel + (params.dangerMod ?? 0)),
  );
  const chance = Math.min(
    1,
    Math.max(
      0,
      (effectiveDanger / 100) * config.encounterChanceMultiplier -
        (params.encounterReduction ?? 0),
    ),
  );
  if (rng() >= chance) return { encounter: false };
  if (location.spawnTable.length === 0) return { encounter: false };

  const entry = pickWeighted(location.spawnTable, rng);
  const mob = mobs.find((m) => m.id === entry.mobId);
  if (!mob) return { encounter: false };

  const [locMin, locMax] = location.levelRange;
  const [mobMin, mobMax] = mob.spawnLevelRange;
  if (mobMax < locMin || mobMin > locMax) return { encounter: false };

  // Pack size follows the actual mob, not the location's upper level bound:
  // a level-1 rat on a level-3 road must not spawn as a 5–8 pack.
  const range = mob.tags.includes('pack') || mob.ai === 'pack'
    ? packSizeForLevel(config, mob.level)
    : { min: config.soloMin, max: config.soloMax };
  // v0.6: the pack-size perks and the server-config multiplier raise the roll.
  // maxPackSize is the spawn-hex limit (12 by default, at most 16).
  const multiplier =
    (config.packSizeMultiplier ?? 1) * (params.packSizeMult ?? 1);
  let count = Math.min(
    config.maxPackSize ?? 12,
    Math.max(1, Math.round(randInt(range.min, range.max, rng) * multiplier)),
  );
  let massFight = false;
  if ((params.massFightChance ?? 0) > 0 && rng() < (params.massFightChance ?? 0)) {
    massFight = true;
    count = Math.min(
      config.maxPackSize ?? 12,
      Math.max(count + 2, Math.round(count * 1.6)),
    );
  }
  const mobIds = Array<string>(count).fill(mob.id);

  // v0.5 battle depth: a mixed group replaces one or two members with a
  // compatible role from the same location table. Early locations stay pure
  // so level-1 roads cannot accidentally roll a shooter plus a brute.
  const mixedChance = massFight
    ? Math.max(config.mixedGroupChance, 0.65)
    : config.mixedGroupChance;
  if (
    count >= 2 &&
    mixedChance > 0 &&
    (massFight || config.mixedGroupChance > 0) &&
    mob.level >= config.mixedGroupMinLevel &&
    rng() < mixedChance
  ) {
    const candidates = mixedGroupCandidates({
      primary: mob,
      location,
      mobs,
      minLevel: config.mixedGroupMinLevel,
    });
    if (candidates.length > 0) {
      const secondary = pickWeighted(candidates, rng);
      const replaceCount = massFight || count >= 4 ? 2 : 1;
      for (let i = 0; i < replaceCount && i + 1 < count; i += 1) {
        mobIds[i + 1] = secondary.mobId;
      }
    }
  }

  // v0.4: golden is rolled first and wins over elite, so a mob is never both.
  // That keeps the render chain (_golden → _elite → base) and the loot rules
  // unambiguous.
  // v1.99.6: elite group zone — every member is elite and golden variants are
  // disabled (a golden roll would overwrite the elite flag).
  const eliteZone = location.eliteZone === true;
  const goldenCfg = spawnConfigGolden(config);
  const goldenChance = eliteZone ? 0 : Math.min(1, goldenCfg.chance + (params.goldenBonus ?? 0));
  const isGolden: boolean[] = [];
  const isElite: boolean[] = [];
  for (let i = 0; i < count; i += 1) {
    const memberMob = mobs.find((m) => m.id === mobIds[i]) ?? mob;
    if (goldenChance > 0 && rng() < goldenChance) {
      isGolden.push(true);
      isElite.push(false);
      continue;
    }
    isGolden.push(false);
    // v1.99.6: in an elite zone every member is elite; elsewhere the roll
    // requires the mob to have an elite block (schema default x2/x2/x2).
    isElite.push(
      eliteZone ||
      (memberMob.elite !== undefined && rng() < config.eliteChance),
    );
  }
  return {
    encounter: true,
    mobIds,
    isElite,
    isGolden,
    ...(massFight ? { massFight: true } : {}),
  };
}

export function applyElite(mob: Mob, isElite: boolean): Mob {
  if (!isElite) return mob;
  // v1.47: elite variants are always double HP and double damage. Configs on
  // data mobs may specify extra rewards (xpMult / rareChanceBonus); mobs without
  // an elite block (e.g. expedition `eliteFirst` picks) use the same x2 base.
  const hpMult = mob.elite?.hpMult ?? 2;
  const dmgMult = mob.elite?.dmgMult ?? 2;
  return withNpcHp(
    {
      ...mob,
      attack: {
        ...mob.attack,
        min: Math.floor(mob.attack.min * dmgMult),
        max: Math.floor(mob.attack.max * dmgMult),
      },
    },
    Math.floor(mob.hp * hpMult),
  );
}

// v1.47: golden mobs are a double-strength loot variant: HP and damage x2,
// stars of their payout (rare chance + bonusLoot + XP).
export function applyGolden(
  mob: Mob,
  isGolden: boolean,
  golden: SpawnGoldenConfig,
): Mob {
  if (!isGolden) return mob;
  return withNpcHp(
    {
      ...mob,
      attack: {
        ...mob.attack,
        min: Math.max(0, Math.floor(mob.attack.min * golden.dmgMult)),
        max: Math.max(0, Math.floor(mob.attack.max * golden.dmgMult)),
      },
    },
    Math.max(1, Math.round(mob.hp * golden.hpMult)),
  );
}
