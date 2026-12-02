import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const ContractKindSchema = z.enum(['kill', 'deliver']);

export const ContractRewardItemSchema = z.object({
  itemId: IdSchema,
  qty: z.number().int().min(1),
});

export const ContractRewardSchema = z.object({
  money: z.number().int().min(0).default(0),
  xp: z.number().int().min(0).default(0),
  reputation: z
    .object({
      factionId: IdSchema,
      amount: z.number().int(),
    })
    .optional(),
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
export type ContractsFile = z.infer<typeof ContractsFileSchema>;
