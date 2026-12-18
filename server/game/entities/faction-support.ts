// v0.6 Spec-15: a territorial faction with strong standing may send one
// temporary squad buff into an open-world fight. This is deliberately a buff,
// not an allied token.

import type Database from 'better-sqlite3';
import type { BattleState } from '../battle/state';
import { getReputation, REPUTATION_MAX } from '../../db/faction-repo';
import { t, type Lang } from '../../i18n';
import {
  FACTIONS,
  getTerritorialFaction,
  type TerritorialFactionDef,
} from './faction';
import type { Character } from './character';
import { getLocationActors } from './location-actor';

export interface FactionSupportContext {
  locationId: string;
  attackerFactionId?: string | null;
}

export interface FactionSupport {
  factionId: string;
  nameKey: string;
  icon: string;
  apBonus: number;
  ttlRounds: number;
}

function hasLivingActor(
  db: Database.Database,
  locationId: string,
  factionId: string,
): boolean {
  return getLocationActors(db, locationId).some(
    (actor) => actor.status === 'alive' && actor.factionId === factionId,
  );
}

/**
 * Picks the supporting faction. Membership comes first (even at 0 standing,
 * where the chance is the 10% base); otherwise the best reputation at 25+ is
 * considered. The attacker's own faction is never a helper.
 */
export function resolveFactionSupport(
  db: Database.Database,
  character: Character,
  context: FactionSupportContext,
  rng: () => number = Math.random,
): FactionSupport | null {
  const candidates: TerritorialFactionDef[] = [];
  const member = character.faction_id
    ? getTerritorialFaction(character.faction_id)
    : null;
  if (member && member.id !== context.attackerFactionId) {
    candidates.push(member);
  }
  const others = FACTIONS
    .filter((faction) => faction.id !== member?.id)
    .filter((faction) => faction.id !== context.attackerFactionId)
    .filter((faction) => getReputation(db, faction.id) >= 25)
    .sort((a, b) => getReputation(db, b.id) - getReputation(db, a.id));
  candidates.push(...others);

  const chosen = candidates.find((faction) =>
    hasLivingActor(db, context.locationId, faction.id),
  );
  if (!chosen) return null;
  const reputation = getReputation(db, chosen.id);
  if (reputation < 0) return null;
  const chance = Math.min(
    0.6,
    Math.max(0, 0.1 + (reputation / Math.max(1, REPUTATION_MAX)) * 0.5),
  );
  if (rng() >= chance) return null;
  return {
    factionId: chosen.id,
    nameKey: chosen.nameKey,
    icon: chosen.icon,
    apBonus: 1,
    ttlRounds: 3,
  };
}

/** Adds the buff to the player participant and writes the battle log line. */
export function applyFactionSupport(
  battle: BattleState,
  support: FactionSupport,
  lang: Lang,
): void {
  const player = battle.participants.find((participant) => participant.kind === 'player');
  if (!player) return;
  const id = `faction_support_${support.factionId}`;
  player.effects = player.effects.filter((effect) => effect.id !== id);
  player.effects.push({
    id,
    kind: 'buff',
    ttlRounds: support.ttlRounds,
    payload: { apBonus: support.apBonus },
  });
  player.ap += support.apBonus;
  battle.log.push({
    round: battle.round,
    actor: 'system',
    type: 'system',
    text: t('battle.log.faction_support', lang, {
      faction: t(support.nameKey, lang),
      ap: support.apBonus,
    }),
    meta: { factionId: support.factionId, apBonus: support.apBonus },
    createdAt: new Date().toISOString(),
  });
}
