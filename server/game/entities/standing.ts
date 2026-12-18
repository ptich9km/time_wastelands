// X4-inspired faction standing progression.
//
// X4 Foundations uses a logarithmic relation scale from -30 to +30. The first
// points near zero are almost linear and quick, while the upper band is a long
// grind: +10 (Friend) and +20 (Ally) are milestones and +30 can take tens of
// hours of play. Our positive scale is capped at 40 because above that no
// recipe/blueprint remains locked; it maps onto the X4 +0..+30 range:
//   x4Rep = display * 0.75  (our 40 == X4 +30, 20 == X4 +15, 10 == X4 +7.5)
// Raw reputation rewards (quests, missions, contracts, patrol contracts) are
// added to a persistent `progress` score. Up to 10 points the display is
// linear; after that the display follows an X4-style logarithmic relation
// curve. Negative standings remain linear down to -100 so crimes and repairs
// stay easy to reason about.
//
// Guilds/circles keep their own linear reputation + soft-cap rules in
// server/game/economy/contracts.ts.

import { FACTION_IDS } from '../../data/factions';

export const STANDING_MIN = -100;
export const STANDING_MAX = 40;
export const STANDING_X4_SCALE = 0.75;
/** Raw points below this stay 1:1 with the visible -100..100 number. */
export const STANDING_SOFT_CAP = 10;
/** X4 relation value that corresponds to our visible 25 (X4 7.5). */
export const RELATION_AT_SOFT_CAP =
  10 ** ((STANDING_SOFT_CAP * STANDING_X4_SCALE) / 10) / 1000;
/**
 * Raw points per unit of X4 relation above the soft cap. Tuned so visible 100
 * needs ~6240 raw points (~50-100 hours of normal play), matching X4's max
 * standing grind. Visible 10/20/35/50/70 need 10/20/60/188/777 raw points.
 */
export const STANDING_RELATION_POINTS = 6250;
export const MAX_STANDING_PROGRESS =
  STANDING_SOFT_CAP + (1 - RELATION_AT_SOFT_CAP) * STANDING_RELATION_POINTS;

const TERRITORIAL = new Set<string>(FACTION_IDS);

export function isTerritorialFaction(factionId: string): boolean {
  return TERRITORIAL.has(factionId);
}

export function clampStanding(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(STANDING_MAX, Math.max(STANDING_MIN, Math.round(value)));
}

function x4DisplayFromProgress(progress: number): number {
  if (progress <= 0) return clampStanding(progress);
  if (progress <= STANDING_SOFT_CAP) return clampStanding(progress);
  const relation =
    RELATION_AT_SOFT_CAP + (progress - STANDING_SOFT_CAP) / STANDING_RELATION_POINTS;
  if (relation >= 1) return STANDING_MAX;
  const x4Standing = 10 * Math.log10(relation * 1000);
  return clampStanding(x4Standing / STANDING_X4_SCALE);
}

function x4ProgressFromDisplay(display: number): number {
  if (display <= STANDING_SOFT_CAP) return display;
  const relation = 10 ** ((display * STANDING_X4_SCALE) / 10) / 1000;
  if (relation >= 1) return MAX_STANDING_PROGRESS;
  return (
    STANDING_SOFT_CAP +
    (relation - RELATION_AT_SOFT_CAP) * STANDING_RELATION_POINTS
  );
}

/** Visible standing for stored raw progress. */
export function displayStandingFromProgress(
  progress: number,
  factionId: string,
): number {
  if (!Number.isFinite(progress)) return 0;
  if (!isTerritorialFaction(factionId)) return clampStanding(progress);
  return x4DisplayFromProgress(progress);
}

/** Raw progress that corresponds to an exact visible standing. */
export function progressFromDisplayStanding(
  display: number,
  factionId: string,
): number {
  const clamped = Math.min(STANDING_MAX, Math.max(STANDING_MIN, display));
  if (!isTerritorialFaction(factionId)) return clamped;
  return x4ProgressFromDisplay(clamped);
}

export interface StandingState {
  value: number;
  progress: number;
}

/**
 * Applies one raw reputation change. Positive territorial gains are added to
 * the hidden progress score and compressed by the X4 curve; negative changes
 * hit the visible standing directly (high standings are fragile, as in X4).
 * Guild/circle reputations stay linear.
 */
export function applyStandingDelta(
  factionId: string,
  current: StandingState,
  delta: number,
): StandingState {
  if (!Number.isFinite(delta) || delta === 0) return current;
  const value = clampStanding(current.value);
  if (!isTerritorialFaction(factionId)) {
    const next = clampStanding(value + delta);
    return { value: next, progress: next };
  }
  if (delta < 0) {
    const next = clampStanding(value + delta);
    return { value: next, progress: progressFromDisplayStanding(next, factionId) };
  }
  const baseProgress = Number.isFinite(current.progress)
    ? current.progress
    : progressFromDisplayStanding(value, factionId);
  const nextProgress = baseProgress + delta;
  return {
    value: displayStandingFromProgress(nextProgress, factionId),
    progress: Math.min(MAX_STANDING_PROGRESS + 100000, nextProgress),
  };
}
