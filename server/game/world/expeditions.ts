// v0.63: procedural expeditions. Offers are deterministic per character,
// location and 6-hour window: a refresh redisplays the same three runs instead
// of rerolling until a good one appears. The module is pure — the API creates
// the run row and starts the battles.

import type { Character } from '../entities/character';
import type { GameData } from '../../schemas/loader';
import type { Location } from '../../schemas/world';
import type {
  ExpeditionEffect,
  ExpeditionModifier,
  ExpeditionsFile,
} from '../../schemas/expeditions';

/** Offers refresh four times per game day. */
export const EXPEDITION_WINDOW_MS = 6 * 60 * 60 * 1000;
export const EXPEDITION_MIN_DANGER = 10;

export interface ExpeditionOffer {
  id: string;
  locationId: string;
  modifierIds: string[];
  rooms: number;
  rewardMoney: number;
  danger: number;
}

export interface ExpeditionModifierView {
  id: string;
  nameKey: string;
  descriptionKey: string;
}

export interface ExpeditionOfferView extends ExpeditionOffer {
  locationNameKey: string;
  modifiers: ExpeditionModifierView[];
}

function hashString(value: string): number {
  let hash = 2166136261;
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

export function expeditionWindow(now = Date.now()): number {
  return Math.floor(now / EXPEDITION_WINDOW_MS);
}

export function combineEffects(
  modifiers: readonly ExpeditionModifier[],
): ExpeditionEffect & { moneyMultTotal: number } {
  const combined = {
    extraMobs: 0,
    levelBonus: 0,
    eliteFirst: false,
    goldenFirst: false,
    moneyMult: 1,
    moneyMultTotal: 1,
  };
  for (const modifier of modifiers) {
    combined.extraMobs += modifier.effects.extraMobs;
    combined.levelBonus = Math.max(combined.levelBonus, modifier.effects.levelBonus);
    combined.eliteFirst ||= modifier.effects.eliteFirst;
    combined.goldenFirst ||= modifier.effects.goldenFirst;
    combined.moneyMultTotal *= modifier.effects.moneyMult;
  }
  return combined;
}

export function expeditionRewardMoney(params: {
  character: Character;
  location: Location;
  modifiers: readonly ExpeditionModifier[];
  config: ExpeditionsFile;
}): number {
  const { character, location, modifiers, config } = params;
  const base =
    config.rewards.baseMoney +
    character.level * config.rewards.moneyPerLevel +
    location.dangerLevel * config.rewards.moneyPerDanger;
  return Math.max(1, Math.round(base * combineEffects(modifiers).moneyMultTotal));
}

function modifiersOf(
  config: ExpeditionsFile,
  ids: readonly string[],
): ExpeditionModifier[] {
  return ids
    .map((id) => config.modifiers.find((modifier) => modifier.id === id))
    .filter((modifier): modifier is ExpeditionModifier => Boolean(modifier));
}

export function rollExpeditionOffers(params: {
  character: Character;
  location: Location;
  config: ExpeditionsFile;
  now?: number;
}): ExpeditionOffer[] {
  const { character, location, config } = params;
  const window = expeditionWindow(params.now ?? Date.now());
  const rng = mulberry32(
    hashString(`${character.id}:${location.id}:${window}`),
  );
  const pool = [...config.modifiers];
  // Seeded shuffle so the same window yields the same pairs.
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [pool[index], pool[swap]] = [pool[swap]!, pool[index]!];
  }
  const offers: ExpeditionOffer[] = [];
  for (let index = 0; index < config.offerCount; index += 1) {
    const first = pool[(index * 2) % pool.length]!;
    let second = pool[(index * 2 + 1) % pool.length]!;
    if (second.id === first.id) {
      second = pool[(index * 2 + 2) % pool.length]!;
    }
    const modifiers = second.id === first.id ? [first] : [first, second];
    offers.push({
      id: `${window}:${index}`,
      locationId: location.id,
      modifierIds: modifiers.map((modifier) => modifier.id),
      rooms: config.rooms,
      rewardMoney: expeditionRewardMoney({
        character,
        location,
        modifiers,
        config,
      }),
      danger: location.dangerLevel,
    });
  }
  return offers;
}

export function serializeExpeditionOffer(
  offer: ExpeditionOffer,
  location: Location,
  config: ExpeditionsFile,
): ExpeditionOfferView {
  return {
    ...offer,
    locationNameKey: location.nameKey,
    modifiers: modifiersOf(config, offer.modifierIds).map((modifier) => ({
      id: modifier.id,
      nameKey: modifier.nameKey,
      descriptionKey: modifier.descriptionKey,
    })),
  };
}

export function expeditionModifierViews(
  modifierIds: readonly string[],
  config: ExpeditionsFile,
): ExpeditionModifierView[] {
  return modifiersOf(config, modifierIds).map((modifier) => ({
    id: modifier.id,
    nameKey: modifier.nameKey,
    descriptionKey: modifier.descriptionKey,
  }));
}

export function findExpeditionOffer(
  offers: readonly ExpeditionOffer[],
  offerId: string,
): ExpeditionOffer | null {
  return offers.find((offer) => offer.id === offerId) ?? null;
}

export function expeditionModifiers(
  modifierIds: readonly string[],
  config: ExpeditionsFile,
): ExpeditionModifier[] {
  return modifiersOf(config, modifierIds);
}

export interface ExpeditionRoomSetup {
  mobIds: string[];
  isElite: boolean[];
  isGolden: boolean[];
}

/**
 * Picks the mobs for one room. The band is capped by the character level plus
 * the modifier bonus, so an expedition never pulls the hardest table entry on a
 * fresh character; a level-appropriate subset is used instead.
 */
export function pickExpeditionMobs(params: {
  gameData: GameData;
  location: Location;
  character: Character;
  modifiers: readonly ExpeditionModifier[];
  room: number;
  rng: () => number;
}): ExpeditionRoomSetup {
  const { gameData, location, character, modifiers, room, rng } = params;
  const effects = combineEffects(modifiers);
  const count = Math.min(6, 2 + room + effects.extraMobs);
  const maxLevel = character.level + 1 + effects.levelBonus;
  const entries = location.spawnTable
    .map((entry) => ({
      entry,
      level:
        gameData.mobs.mobs.find((mob) => mob.id === entry.mobId)?.level ?? 1,
    }))
    .filter((row) => row.level <= maxLevel);
  const usable =
    entries.length > 0
      ? entries
      : location.spawnTable.length > 0
        ? [
            location.spawnTable
              .map((entry) => ({
                entry,
                level:
                  gameData.mobs.mobs.find((mob) => mob.id === entry.mobId)
                    ?.level ?? 1,
              }))
              .sort((a, b) => a.level - b.level)[0]!,
          ]
        : [];
  const mobIds: string[] = [];
  for (let index = 0; index < count && usable.length > 0; index += 1) {
    const total = usable.reduce((sum, row) => sum + row.entry.weight, 0);
    let roll = rng() * total;
    let picked = usable[usable.length - 1]!;
    for (const row of usable) {
      roll -= row.entry.weight;
      if (roll < 0) {
        picked = row;
        break;
      }
    }
    mobIds.push(picked.entry.mobId);
  }
  const isElite = mobIds.map((_, index) => effects.eliteFirst && index === 0);
  const isGolden = mobIds.map((_, index) => effects.goldenFirst && index === 0);
  return { mobIds, isElite, isGolden };
}

/** 0-based room the next battle should use. */
export function runRoom(cleared: number): number {
  return Math.max(0, cleared);
}
