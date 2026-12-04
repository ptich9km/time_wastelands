import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const ContractKindSchema = z.enum(['kill', 'deliver']);

export const ContractRewardItemSchema = z.object({
  itemId: IdSchema,
  qty: z.number().int().min(1),
});

export const ContractReputationSchema = z.object({
  factionId: IdSchema,
  amount: z.number().int(),
});

export const ContractRewardSchema = z.object({
  money: z.number().int().min(0).default(0),
  xp: z.number().int().min(0).default(0),
  // v0.6 Spec-15: the single supported format. The old singular `reputation`
  // is still accepted for old saves/fixtures and folded into `reputations`.
  reputations: z.array(ContractReputationSchema).default([]),
  reputation: ContractReputationSchema.optional(),
  items: z.array(ContractRewardItemSchema).default([]),
});

export const ContractSchema = z
  .object({
    id: IdSchema,
    nameKey: I18nKey,
    descriptionKey: I18nKey,
    kind: ContractKindSchema,
    // Board city where the contract is accepted.
    locationId: IdSchema,
    // Deliver contracts are claimed at the destination city. Kill contracts
    // omit it and are claimed at locationId.
    destinationId: IdSchema.optional(),
    // Mob id for kill contracts; item id for deliver contracts.
    targetId: IdSchema,
    qty: z.number().int().min(1),
    minLevel: z.number().int().min(1).default(1),
    factionId: IdSchema.optional(),
    // v0.6 Spec-15: profession progression and guild gate.
    professionId: IdSchema.optional(),
    minProfessionRank: z.number().int().min(1).max(5).default(1),
    professionPoints: z.number().int().min(0).default(2),
    repairFactionId: IdSchema.optional(),
    // The object the repair job restores. Art ids live in
    // art_extraction/20-repair-targets-caravans.md.
    repairTargetId: IdSchema.optional(),
    minFactionReputation: z.number().int().min(-100).max(100).default(-100),
    // Assassin contracts force the next road encounter onto this faction.
    forcedEncounterFactionId: IdSchema.optional(),
    cooldownMinutes: z.number().int().min(0).default(30),
    // Caravan cargo handed over on accept. The player must physically carry it
    // to destinationId, which turns the contract into a trade route.
    cargo: z
      .object({
        itemId: IdSchema,
        qty: z.number().int().min(1),
      })
      .optional(),
    rewards: ContractRewardSchema,
  })
  .superRefine((contract, ctx) => {
    if (contract.kind === 'deliver' && !contract.destinationId) {
      ctx.addIssue({
        code: 'custom',
        message: 'Deliver contract requires destinationId',
        path: ['destinationId'],
      });
    }
    if (contract.forcedEncounterFactionId && contract.kind !== 'kill') {
      ctx.addIssue({
        code: 'custom',
        message: 'forcedEncounterFactionId is only valid for kill contracts',
        path: ['forcedEncounterFactionId'],
      });
    }
    if (contract.repairFactionId && contract.kind !== 'deliver') {
      ctx.addIssue({
        code: 'custom',
        message: 'repairFactionId is only valid for deliver contracts',
        path: ['repairFactionId'],
      });
    }
    if (contract.repairTargetId && !contract.repairFactionId) {
      ctx.addIssue({
        code: 'custom',
        message: 'repairTargetId requires repairFactionId',
        path: ['repairTargetId'],
      });
    }
  });

export const ContractsFileSchema = z
  .object({
    version: z.string(),
    contracts: z.array(ContractSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const ids = new Set<string>();
    for (const [i, contract] of data.contracts.entries()) {
      if (ids.has(contract.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate contract id: ${contract.id}`,
          path: ['contracts', i, 'id'],
        });
      }
      ids.add(contract.id);
    }
  });

export type Contract = z.infer<typeof ContractSchema>;
export type ContractReputation = z.infer<typeof ContractReputationSchema>;
export type ContractsFile = z.infer<typeof ContractsFileSchema>;

/** Normalizes the supported reputation list, including the legacy alias. */
export function contractReputations(contract: Contract): ContractReputation[] {
  const list = [...contract.rewards.reputations];
  const legacy = contract.rewards.reputation;
  if (legacy && !list.some((entry) => entry.factionId === legacy.factionId)) {
    list.push(legacy);
  }
  return list;
}
