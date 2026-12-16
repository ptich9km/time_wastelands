// v0.92: battle access checks. Once accounts exist, only participants may
// read a battle state or subscribe to its websocket; the zero-account legacy
// mode stays localhost-only at the auth layer.

import type { BattleState } from './state';

export function isBattleParticipant(
  state: Pick<BattleState, 'participants'>,
  characterId: number | null | undefined,
): boolean {
  if (characterId === null || characterId === undefined) return false;
  const refId = String(characterId);
  return state.participants.some(
    (participant) => participant.kind === 'player' && participant.refId === refId,
  );
}
