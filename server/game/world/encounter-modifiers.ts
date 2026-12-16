// v0.95: travel encounter modifiers. Outlaws (killer state) and characters
// carrying a weight debuff attract raiders twice as often.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Character } from '../entities/character';
import { isCharacterOutlaw } from '../entities/outlaw';
import { getCharacterLoadStatus } from '../items/load-status';

export interface EncounterModifiers {
  /** 2 when the character is an outlaw or has the weight debuff, else 1. */
  raiderMultiplier: number;
  outlaw: boolean;
  overweight: boolean;
  apPenalty: number;
  loadRatio: number;
  reasons: Array<'outlaw' | 'overweight'>;
}

export const RAIDER_DOUBLE_MULTIPLIER = 2;
export const MAX_ENCOUNTER_CHANCE = 0.95;

export function getEncounterModifiers(
  db: Database.Database,
  gameData: GameData,
  character: Character,
  now: number = Date.now(),
): EncounterModifiers {
  const outlaw = isCharacterOutlaw(character, now);
  const load = getCharacterLoadStatus(db, gameData, character, now);
  const overweight = load.apPenalty > 0;
  const reasons: Array<'outlaw' | 'overweight'> = [];
  if (outlaw) reasons.push('outlaw');
  if (overweight) reasons.push('overweight');
  return {
    raiderMultiplier:
      outlaw || overweight ? RAIDER_DOUBLE_MULTIPLIER : 1,
    outlaw,
    overweight,
    apPenalty: load.apPenalty,
    loadRatio: load.loadRatio,
    reasons,
  };
}

/** Doubles a raider chance and caps it below certainty. */
export function multiplyRaiderChance(chance: number, multiplier: number): number {
  const safe = Math.max(0, chance);
  const mult = Math.max(1, multiplier);
  return Math.min(MAX_ENCOUNTER_CHANCE, safe * mult);
}
