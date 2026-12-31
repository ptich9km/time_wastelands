// Stage 5d: battle action types — Zod schemas are the source of truth.

import { z } from 'zod';
import { HexCoordSchema, PositionSchema, type BattleLogEntry, type BattleState } from './state';

export const ZoneSchema = z.enum(['head', 'torso', 'arms', 'legs']);
export type Zone = z.infer<typeof ZoneSchema>;

export const ActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('move'), to: HexCoordSchema }),
  // v1.99.7: a whole walk in one action — adjacent steps applied in order,
  // AP charged per step, the walk stops when the AP pool runs out.
  z.object({
    type: z.literal('movePath'),
    path: z.array(HexCoordSchema).min(1).max(32),
  }),
  z.object({
    type: z.literal('throw'),
    itemId: z.string().min(1),
    inventoryId: z.number().int().positive(),
    to: HexCoordSchema,
  }),
  z.object({
    type: z.literal('fireFlare'),
    // The UI targets a hex (the flare lights an area); the spec form targets a
    // participant id. Both are accepted, but at least one must be present.
    to: HexCoordSchema.optional(),
    targetId: z.string().min(1).optional(),
    ammoId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('shoot'),
    // targetId is the normal targeted shot. `to` is a ground shot: the same
    // ammo/AP path, but an empty hex pays only the shot cost.
    targetId: z.string().min(1).optional(),
    to: HexCoordSchema.optional(),
    zone: ZoneSchema.optional(),
  }).refine(
    (value) => Boolean(value.targetId) || Boolean(value.to),
    'shoot requires targetId or to',
  ),
  z.object({ type: z.literal('setStance'), stance: PositionSchema }),
  z.object({ type: z.literal('reload') }),
  z.object({
    type: z.literal('useItem'),
    itemId: z.string().min(1),
    inventoryId: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('switchWeapon'),
    itemId: z.string().min(1),
    inventoryId: z.number().int().positive(),
  }),
  // v0.21: switch the loaded ammo type without touching the weapon. The engine
  // loads the magazine from the chosen item's own pool.
  z.object({
    type: z.literal('selectAmmo'),
    itemId: z.string().min(1),
  }),
  z.object({
    type: z.literal('useAbility'),
    abilityId: z.string().min(1),
    targetId: z.string().min(1).optional(),
    to: HexCoordSchema.optional(),
  }),
  z.object({ type: z.literal('openCrate'), crateId: z.string().min(1) }),
  z.object({ type: z.literal('gather'), forageableId: z.string().min(1) }),
  z.object({ type: z.literal('flee') }),
  z.object({ type: z.literal('endTurn') }),
  z.object({ type: z.literal('aim') }),
]);
export type Action = z.infer<typeof ActionSchema>;
export type ActionType = Action['type'];

// v0.17: a tactical plan is executed server-side in one request. The cap keeps
// a hostile client from submitting an unbounded loop.
export const BattlePlanSchema = z.object({
  actions: z.array(ActionSchema).min(1).max(32),
});
export type BattlePlan = z.infer<typeof BattlePlanSchema>;

export type ActionError =
  | 'not_your_turn'
  | 'battle_finished'
  | 'not_enough_ap'
  | 'invalid_target'
  | 'out_of_range'
  | 'no_line_of_sight'
  | 'melee_blocked'
  | 'arm_broken'
  | 'arm_broken_two_handed'
  | 'no_weapon'
  | 'no_ammo'
  | 'not_throwable'
  | 'no_flare'
  | 'flare_action_required'
  | 'occupied'
  | 'out_of_bounds'
  | 'blocked'
  | 'not_adjacent'
  | 'cannot_flee'
  | 'invalid_stance'
  | 'not_equipped'
  | 'already_equipped'
  | 'unknown_item'
  | 'requirements_not_met'
  | 'cover_not_available'
  | 'run_not_available'
  | 'unknown_ability'
  | 'ability_unavailable'
  | 'not_enough_psi'
  | 'ability_cooldown'
  | 'invalid_ability_target'
  | 'crate_not_found'
  | 'crate_opened'
  | 'crate_out_of_range'
  | 'forage_not_found'
  | 'forage_gathered'
  | 'forage_out_of_range'
  | 'inventory_full'
  | 'needs_backpack'
  | 'invalid_action';

export type ActionResult =
  | {
      ok: true;
      newState: BattleState;
      logEntries: BattleLogEntry[];
      // Stage 9: set when the PLAYER lands a hit/crit — the service layer
      // increments the weapon skill (the engine itself never touches the DB).
      weaponCategoryHit?: string;
      // v0.6: a crate was opened; the service grants this to the opener.
      crateLoot?: { participantId: string; itemId: string; qty: number };
      // v0.70: a mushroom patch was gathered; the service grants it too.
      forageLoot?: { participantId: string; itemId: string; qty: number };
    }
  | {
      ok: false;
      error: ActionError;
      message?: string;
    };
