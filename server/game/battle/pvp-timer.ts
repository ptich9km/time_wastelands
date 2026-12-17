// v0.96: PvP round timer. Only battles with player-controlled participants on
// both sides get a 60-second deadline per round. Solo and co-op are untimed.

import type { BattleState } from './state';

export const PVP_ROUND_SECONDS = 60;
export const PVP_ROUND_MS = PVP_ROUND_SECONDS * 1000;

/** True when living (or still listed) players stand on both sides of the fight. */
export function isPvpBattle(state: BattleState): boolean {
  const players = state.participants.filter((participant) => participant.kind === 'player');
  const hasPlayerSide = players.some(
    (participant) => (participant.side ?? 'player') === 'player',
  );
  const hasEnemySide = players.some((participant) => participant.side === 'enemy');
  return hasPlayerSide && hasEnemySide;
}

export function pvpRoundDeadline(now: number = Date.now()): string {
  return new Date(now + PVP_ROUND_MS).toISOString();
}

/**
 * Keeps the deadline stable inside one round and resets it when the round
 * advances. Non-PvP and finished battles never carry a deadline.
 */
export function stampPvpDeadline(
  previous: Pick<BattleState, 'round' | 'roundDeadlineAt'> | null | undefined,
  next: BattleState,
  now: number = Date.now(),
): BattleState {
  if (!isPvpBattle(next) || next.status !== 'active') {
    if (next.roundDeadlineAt === undefined) return next;
    const { roundDeadlineAt: _dropped, ...rest } = next;
    return rest as BattleState;
  }
  if (previous && previous.round === next.round && previous.roundDeadlineAt) {
    if (next.roundDeadlineAt === previous.roundDeadlineAt) return next;
    return { ...next, roundDeadlineAt: previous.roundDeadlineAt };
  }
  return { ...next, roundDeadlineAt: pvpRoundDeadline(now) };
}

export function pvpDeadlineMs(state: Pick<BattleState, 'roundDeadlineAt'>): number | null {
  if (!state.roundDeadlineAt) return null;
  const stamp = Date.parse(state.roundDeadlineAt);
  return Number.isFinite(stamp) ? stamp : null;
}

export function isPvpDeadlineDue(
  state: BattleState,
  now: number = Date.now(),
): boolean {
  if (state.status !== 'active') return false;
  if (state.phase !== 'player_turn') return false;
  if (!isPvpBattle(state)) return false;
  const deadline = pvpDeadlineMs(state);
  return deadline !== null && now >= deadline;
}
