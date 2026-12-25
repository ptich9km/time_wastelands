// v1.66: NPC munitions for rocket launchers and thrown explosives.
// Human NPCs get grenades by level (and molotovs at higher levels); launcher
// owners get a few finite rockets. Only bosses may have infinite ammo.

import type { Item } from '../../schemas/items';
import type { MobMunitions } from '../../schemas/mobs';
import type { BattleConfig } from '../../schemas/battle_config';

export const MOB_GRENADE_MIN_LEVEL = 4;
export const MOB_MOLOTOV_MIN_LEVEL = 8;
export const MOB_LAUNCHER_MIN_LEVEL = 8;
export const MOB_EXPLOSIVE_MIN_ROUND = 2;
export const MOB_EXPLOSIVE_MIN_DISTANCE = 2;
export const MOB_GRENADE_COOLDOWN = 3;
export const MOB_ROCKET_COOLDOWN = 3;
export const MOB_EXPLOSIVE_RADIUS = 1;
export const MOB_EXPLOSIVE_MAX_ACTIVE_PER_SIDE = 1;
/**
 * v1.80: extra damage factor for NPC grenades, molotovs and rockets, on top of
 * the shared telegraph doubling.
 *
 * An NPC explosive costs the thrower two of its own turns (the wind-up turn
 * plus the resolving turn) and the marked area is fully visible, so a player who
 * just walks out pays nothing while the mob spent its whole turn budget on a
 * blank. Doubling the blast makes staying in the zone a real decision instead of
 * free damage.
 */
export const MOB_EXPLOSIVE_DAMAGE_MULT = 2;

/** Faction launcher ladder, ordered by character gate (requirements.level). */
export const FACTION_LAUNCHERS: Record<string, Array<{ id: string; level: number }>> = {
  soviet: [
    { id: 'rpg2', level: 6 },
    { id: 'rpg7', level: 8 },
    { id: 'rpg18', level: 10 },
    { id: 'rpg22', level: 12 },
    { id: 'rpg26', level: 14 },
    { id: 'rpg29', level: 16 },
    { id: 'rpg30', level: 19 },
    { id: 'rpg32', level: 22 },
  ],
  usa: [
    { id: 'm9a1', level: 6 },
    { id: 'm20', level: 8 },
    { id: 'm72', level: 10 },
    { id: 'm67', level: 12 },
    { id: 'm202', level: 14 },
    { id: 'smaw', level: 16 },
    { id: 'javelin', level: 19 },
    { id: 'm3maaws', level: 22 },
  ],
  europe: [
    { id: 'cgm1', level: 6 },
    { id: 'pf44', level: 8 },
    { id: 'armbrust', level: 10 },
    { id: 'lracf1', level: 12 },
    { id: 'apilas', level: 14 },
    { id: 'pf3', level: 16 },
    { id: 'eryx', level: 19 },
    { id: 'nlaw', level: 22 },
  ],
  china: [
    { id: 'type56_rpg', level: 6 },
    { id: 'type69_rpg', level: 8 },
    { id: 'type65_rr', level: 10 },
    { id: 'pf89', level: 12 },
    { id: 'pf98', level: 14 },
    { id: 'hj73', level: 16 },
    { id: 'hj8', level: 19 },
    { id: 'hj12', level: 22 },
  ],
};

export function isLauncherItem(item: Item | null | undefined): boolean {
  return Boolean(
    item &&
      item.type === 'weapon' &&
      item.tags?.some((tag) => tag === 'launcher' || tag === 'rocket'),
  );
}

export function isBossMobTags(tags: readonly string[] | undefined): boolean {
  return Boolean(tags?.includes('boss_candidate'));
}

/** Weapon id from the faction launcher ladder for a given character level. */
export function patrolLauncherIdForLevel(
  mobId: string,
  level: number,
): { id: string; level: number } | null {
  const factionId = /^(soviet|usa|europe|china)_patrol$/.exec(mobId)?.[1];
  if (!factionId || level < MOB_LAUNCHER_MIN_LEVEL) return null;
  const ladder = FACTION_LAUNCHERS[factionId] ?? [];
  const eligible = ladder.filter((entry) => entry.level <= level);
  return eligible[eligible.length - 1] ?? null;
}

/**
 * Builds the participant munitions for a mob. Explicit `munitions` override
 * level-based defaults, but only bosses can ever receive infinite ammo.
 */
export function deriveMobMunitions(params: {
  level: number;
  tags?: string[];
  weapon?: Item | null;
  launcher?: boolean;
  explicit?: MobMunitions | null;
}): MobMunitions | undefined {
  const tags = params.tags ?? [];
  const boss = isBossMobTags(tags);
  /** @type {Record<string, number>} */
  const throwables: Record<string, number> = {};
  let rockets = 0;

  if (params.explicit) {
    for (const [itemId, qty] of Object.entries(params.explicit.throwables ?? {})) {
      if (Number.isFinite(qty) && qty > 0) throwables[itemId] = Math.floor(qty);
    }
    rockets = Math.max(0, Math.floor(params.explicit.rockets ?? 0));
  } else {
    if (tags.includes('human') && params.level >= MOB_GRENADE_MIN_LEVEL) {
      throwables.grenade_f1 = params.level >= 14 ? 2 : 1;
      if (params.level >= MOB_MOLOTOV_MIN_LEVEL) {
        throwables.molotov = params.level >= 14 ? 2 : 1;
      }
    }
    const launcher = params.launcher ?? isLauncherItem(params.weapon);
    if (launcher) {
      rockets = params.level >= 18 ? 4 : params.level >= 12 ? 3 : 2;
    }
  }

  if (rockets <= 0 && Object.keys(throwables).length === 0) return undefined;
  return { throwables, rockets, infinite: boss };
}

/** Best allowed launcher for an actor/agent, respecting level and STR. */
export function pickLauncherForLevel(
  items: Item[],
  level: number,
  options: { factionId?: string | null; maxStr?: number; maxPrice?: number } = {},
): Item | null {
  const str = options.maxStr ?? 5 + Math.floor(level / 2);
  const candidates = items.filter((item) => {
    if (!isLauncherItem(item) || item.type !== 'weapon') return false;
    if ((item.requirements.level ?? 1) > level) return false;
    if ((item.requirements.str ?? 0) > str) return false;
    if (options.maxPrice !== undefined && item.price > options.maxPrice) return false;
    return true;
  });
  if (candidates.length === 0) return null;
  const factionCandidates =
    options.factionId && options.factionId !== 'neutral'
      ? candidates.filter((item) => item.tags.includes(`faction:${options.factionId}`))
      : [];
  // v1.72: a factionless owner never gets a faction-tagged launcher. The
  // international copies are the neutral supply line.
  const international = candidates.filter((item) => item.tags.includes('international'));
  const pool =
    factionCandidates.length > 0
      ? factionCandidates
      : international.length > 0
        ? international
        : candidates.filter((item) => !item.tags.some((tag) => tag.startsWith('faction:')));
  if (pool.length === 0) {
    return factionCandidates[0] ?? null;
  }
  return (
    [...pool].sort(
      (a, b) =>
        (b.requirements.level ?? 0) - (a.requirements.level ?? 0) ||
        b.price - a.price ||
        a.id.localeCompare(b.id),
    )[0] ?? null
  );
}


/** AP cost of one NPC explosive action (shot/throw), matching engine charges. */
export function mobExplosiveActionCost(
  source: 'rocket' | 'throwable',
  item: Item,
  config: BattleConfig,
  attackCost: number,
): number {
  if (source === 'rocket') {
    return Math.max(1, attackCost);
  }
  void config;
  const apCost =
    item.type === 'throwable' || item.type === 'weapon' ? item.apCost : undefined;
  return Math.max(1, apCost ?? attackCost);
}

/** Reload cost between two launcher shots (one rocket per magazine). */
export function mobRocketReloadCost(config: BattleConfig): number {
  return Math.max(1, config.apCosts.reloadHeavy ?? 7);
}
