// v0.5-fix: shared influence definitions and tick helpers. Battle effects are
// still stored on participants/areas; this module only centralises their
// defaults and duration semantics so poison/bleed/stun behave consistently.

import type { Effect } from './state';

export type InfluenceKind = 'poison' | 'bleed' | 'burn' | 'stun' | 'blind';

export const INFLUENCE_DEFAULTS: Record<InfluenceKind, Record<string, number>> = {
  poison: { damagePerRound: 2 },
  bleed: { damagePerRound: 2 },
  burn: { damagePerRound: 3 },
  stun: { stunRounds: 1 },
  blind: { hitPenalty: 20 },
};

export interface InfluenceTick {
  kind: 'poison' | 'bleed' | 'burn';
  damage: number;
}

function effectNumber(effects: Effect[], key: string): number {
  return effects.reduce((sum, effect) => {
    const value = effect.payload?.[key];
    return sum + (typeof value === 'number' ? value : 0);
  }, 0);
}

function active(effects: Effect[], kind: InfluenceKind): Effect[] {
  return effects.filter((effect) => effect.kind === kind && effect.ttlRounds > 0);
}

/** Damage ticks for every damaging influence. Burn area/effect never stacks. */
export function influenceTicks(effects: Effect[], areaBurn: number): InfluenceTick[] {
  const ticks: InfluenceTick[] = [];
  const poison = active(effects, 'poison')
    .reduce((sum, effect) => sum + (Number(effect.payload?.damagePerRound) || 0), 0);
  const bleed = active(effects, 'bleed')
    .reduce((sum, effect) => sum + (Number(effect.payload?.damagePerRound) || 0), 0);
  const burn = Math.max(
    active(effects, 'burn')
      .reduce((best, effect) => Math.max(best, Number(effect.payload?.damagePerRound) || 0), 0),
    areaBurn,
  );
  if (poison > 0) ticks.push({ kind: 'poison', damage: poison });
  if (bleed > 0) ticks.push({ kind: 'bleed', damage: bleed });
  if (burn > 0) ticks.push({ kind: 'burn', damage: burn });
  return ticks;
}

/** A stun payload (flare), a stun effect or panic all skip the turn. */
export function isStunned(effects: Effect[]): boolean {
  return active(effects, 'stun').length > 0 ||
    effects.some(
      (effect) =>
        effect.ttlRounds > 0 &&
        (effect.kind === 'panic' || Number(effect.payload?.stunRounds ?? 0) > 0),
    );
}

export function influenceLogKey(kind: InfluenceTick['kind']): string {
  switch (kind) {
    case 'poison': return 'battle.log.poison_tick';
    case 'bleed': return 'battle.log.bleed_tick';
    case 'burn': return 'battle.log.burn_tick';
  }
}

export function defaultInfluencePayload(kind: InfluenceKind, value?: number): Record<string, number> {
  const defaults = INFLUENCE_DEFAULTS[kind];
  if (kind === 'poison' || kind === 'bleed' || kind === 'burn') {
    return { damagePerRound: value ?? defaults.damagePerRound };
  }
  return { ...defaults };
}

export { effectNumber };
