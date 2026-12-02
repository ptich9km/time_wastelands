// v0.6-LAN3: repeatable contract board and caravan delivery API.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import {
  abandonContract,
  acceptContract,
  claimContract,
  getContractBoard,
  type ContractView,
} from '../game/economy/contracts';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getCharacterProfessionBonuses } from '../game/entities/profession';
import type { Contract } from '../schemas/contracts';

function serialize(app: FastifyInstance, view: ContractView) {
  const contract = view.contract;
  return {
    contractId: contract.id,
    nameKey: contract.nameKey,
    descriptionKey: contract.descriptionKey,
    kind: contract.kind,
    locationId: contract.locationId,
    locationNameKey:
      app.gameData.world.locations.find((loc) => loc.id === contract.locationId)?.nameKey ??
      contract.locationId,
    destinationId: contract.destinationId ?? null,
    destinationNameKey: contract.destinationId
      ? (app.gameData.world.locations.find((loc) => loc.id === contract.destinationId)
          ?.nameKey ?? contract.destinationId)
      : null,
    targetId: contract.targetId,
    qty: contract.qty,
    minLevel: contract.minLevel,
    progress: view.progress,
    status: view.status,
    canAccept: view.canAccept,
    canClaim: view.canClaim,
    reason: view.reason ?? null,
    cooldownUntil: view.cooldownUntil,
    cargo: contract.cargo ?? null,
    rewards: contract.rewards,
  };
}

function board(app: FastifyInstance) {
  const character = getCharacter(app.db);
  if (!character) return null;
  const contracts = app.gameData.contracts?.contracts ?? [];
  return getContractBoard(app.db, character, contracts).map((view) =>
    serialize(app, view),
  );
}

function findContract(app: FastifyInstance, id: string): Contract | null {
  return (app.gameData.contracts?.contracts ?? []).find((entry) => entry.id === id) ?? null;
}

export async function contractRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/contracts', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const contracts = board(app) ?? [];
    return {
      contracts,
      character,
      locationId: character.location_id,
      activeContractId:
        contracts.find((entry) => entry.status === 'active')?.contractId ?? null,
    };
  });

  app.post<{ Body: unknown }>('/api/contracts/accept', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { contractId?: unknown };
    const id = typeof body.contractId === 'string' ? body.contractId : '';
    const contract = findContract(app, id);
    if (!contract) return reply.status(404).send({ error: 'not_found' });
    const result = acceptContract(
      app.db,
      character,
      contract,
      app.gameData.items.items,
    );
    if (!result.ok) return reply.status(400).send({ error: result.error });
    return { contracts: board(app) ?? [], character: getCharacter(app.db) };
  });

  app.post<{ Body: unknown }>('/api/contracts/claim', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { contractId?: unknown };
    const id = typeof body.contractId === 'string' ? body.contractId : '';
    const contract = findContract(app, id);
    if (!contract) return reply.status(404).send({ error: 'not_found' });
    const result = claimContract(app.db, contract, {
      levelTable: app.gameData.levelTable,
      xpConfig: app.gameData.battleConfig.xp,
      perkBonuses: getCharacterPerkBonuses(app.db, app.gameData.perks.perks),
      professionBonuses: getCharacterProfessionBonuses(
        app.db,
        app.gameData.professions.professions,
      ),
      items: app.gameData.items.items,
    });
    if (!result.ok) return reply.status(400).send({ error: result.error });
    return {
      contracts: board(app) ?? [],
      character: getCharacter(app.db),
      rewards: result.rewards,
    };
  });

  app.post<{ Body: unknown }>('/api/contracts/abandon', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { contractId?: unknown };
    const id = typeof body.contractId === 'string' ? body.contractId : '';
    const contract = findContract(app, id);
    if (!contract) return reply.status(404).send({ error: 'not_found' });
    const result = abandonContract(app.db, character, contract);
    if (!result.ok) return reply.status(400).send({ error: result.error });
    return { contracts: board(app) ?? [], character: getCharacter(app.db) };
  });
}
