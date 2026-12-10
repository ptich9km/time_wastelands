// v0.16: active abilities are gated by level, profession and prerequisites.
// The reply carries only the unlocked list; locked entries are summarised so
// the client can show a short hint without leaking the full tree.

import type { FastifyInstance } from 'fastify';
import { getActiveBattleForParticipant } from '../db/battle-repo';
import { getCharacter } from '../game/entities/character';
import {
  abilityLockReason,
  unlockedAbilities,
} from '../game/entities/ability';
import { psiMaxFor } from '../game/entities/psi';
import { getArmorSetBonuses } from '../game/entities/armor-set';

export async function abilityRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/abilities', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const all = app.gameData.abilities.abilities;
    const unlocked = unlockedAbilities(all, character);
    const locked = all
      .map((ability) => ({
        id: ability.id,
        reason: abilityLockReason(ability, character, all),
      }))
      .filter((entry) => entry.reason !== null);
    const battle = getActiveBattleForParticipant(app.db, character.id);
    const player = battle?.participants.find(
      (p) => p.kind === 'player' && p.refId === String(character.id),
    );
    return {
      available: unlocked.length > 0,
      psi: player?.psi ?? character.psi_current,
      psiMax: player?.psiMax ?? psiMaxFor(character, getArmorSetBonuses(app.db, app.gameData.armorSets).psiMaxFlat),
      cooldowns: player?.abilityCooldowns ?? {},
      abilities: unlocked,
      locked,
    };
  });
}
