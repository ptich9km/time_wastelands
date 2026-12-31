// Stage 4b: inventory and equipment REST API.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { psiMaxFor } from '../game/entities/psi';
import { updateCharacter } from '../db/character-repo';
import {
  getInventory,
  getItemById,
  equipItem,
  unequipItem,
  removeItem,
  countItem,
  consumeItem,
  getEquipped,
  setItemCondition,
  setItemUpgrade,
  setItemArmorPlate,
  EQUIP_SLOTS,
  type EquipSlot,
  type InventoryRow,
} from '../db/inventory-repo';
import type { Item } from '../schemas/items';
import { getCharacterProfessionBonuses } from '../game/entities/profession';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getSkillFlatBonus, incrementSkill } from '../game/entities/skills';
import {
  repairCost,
  repairedMaxDurability,
  upgradeCost,
  repairResourceCost,
  upgradeResourceCost,
  plateResourceCost,
  type ItemCondition,
} from '../game/items/condition';
import { carryCapacity, inventoryWeight, loadApPenalty } from '../game/items/weight';
import {
  canCarryWithoutBackpack,
  canFitEntries,
  getCapacityState,
  isLastBackpack,
  POCKET_CELLS,
} from '../game/items/capacity';
import { isUniqueItem } from '../game/items/unique';
import { isItemBound } from '../game/items/bound';
import { normalizeQuality } from '../game/items/quality';
import { effectiveItemForDisplay } from '../game/items/display';
import { getArmorSetBonuses } from '../game/entities/armor-set';
import { getCharacterStatsView } from '../game/entities/character-stats';
import { canDismantleItem, dismantleYield } from '../game/items/dismantle';
import { addItem } from '../db/inventory-repo';
import { applyFoodBuff } from '../game/entities/food-buffs';
import {
  specialVariantState,
  upgradeSpecsFor,
  type UpgradeColumn,
  type UpgradeVariant,
} from '../game/items/upgrades';
import {
  ARMOR_PLATE_SLOTS,
  armorPlateBonusFor,
  armorPlateCodesFromCondition,
  armorPlatesFromCondition,
  encodeArmorPlate,
  isArmorPlateMaterial,
  isArmorPlateZone,
} from '../game/items/armor-plates';

function conditionOf(row: InventoryRow, item: Item | undefined): ItemCondition | null {
  if (!item || (item.type !== 'weapon' && item.type !== 'armor')) return null;
  const base = item.durability;
  const max = row.durabilityMax ?? base;
  return {
    current: row.durability ?? max,
    max,
    base,
    accuracy: row.upgradeAccuracy,
    magazine: row.upgradeMagazine,
    range: row.upgradeRange,
    damage: row.upgradeDamage,
  };
}

interface UpgradeOption {
  stat: 'accuracy' | 'magazine' | 'range' | 'damage' | 'special';
  variant?: UpgradeVariant;
  level: number;
  maxLevel: number;
  price: number;
  perLevel: number;
  unit: 'percent' | 'flat';
  titleKey: string;
  partKey: string;
  part: string;
  order: number;
  conditionKey: UpgradeColumn;
  resources: Array<{ itemId: string; need: number; have: number }>;
  canUpgrade: boolean;
}

interface UpgradeConfig {
  maxLevel: number;
  accuracyPerLevel: number;
  magazinePerLevel: number;
  rangeMaxLevel: number;
  rangePerLevel: number;
  damagePerLevel: number;
}

function upgradeLevelFromRow(row: InventoryRow, column: UpgradeColumn): number {
  if (column === 'accuracy') return row.upgradeAccuracy;
  if (column === 'magazine') return row.upgradeMagazine;
  if (column === 'range') return row.upgradeRange;
  return row.upgradeDamage;
}

function upgradePerLevel(
  cfg: UpgradeConfig,
  stat: UpgradeOption['stat'],
  variant?: UpgradeVariant,
): number {
  if (stat === 'accuracy') return cfg.accuracyPerLevel;
  if (stat === 'magazine') return cfg.magazinePerLevel;
  if (stat === 'range') return cfg.rangePerLevel;
  if (stat === 'damage') return cfg.damagePerLevel;
  return variant === 'range' ? cfg.rangePerLevel : cfg.damagePerLevel;
}

function upgradeOptionsFor(
  row: InventoryRow,
  item: Item | undefined,
  cfg: UpgradeConfig,
  discount = 0,
  resourceCosts: Array<{ itemId: string; qty: number }> = [],
  resourceHave: Map<string, number> = new Map(),
): UpgradeOption[] {
  if (!item || item.type !== 'weapon') return [];
  const resources = resourceCosts.map((cost) => ({
    itemId: cost.itemId,
    need: cost.qty,
    have: resourceHave.get(cost.itemId) ?? 0,
  }));
  const canUpgrade = resources.every((resource) => resource.have >= resource.need);
  const specs = upgradeSpecsFor(item);
  const special = specialVariantState({
    accuracy: row.upgradeAccuracy,
    damage: row.upgradeDamage,
  });
  const chosenSpecial =
    special.damage > 0 ? 'damage' : special.range > 0 ? 'range' : null;
  return specs
    .filter((spec) => {
      if (spec.stat !== 'special') return true;
      // Once a lens / accelerator / accumulator variant is chosen, the other
      // one disappears: only one variant can be upgraded for all three levels.
      return chosenSpecial === null || chosenSpecial === spec.variant;
    })
    .map((spec) => {
      const level = upgradeLevelFromRow(row, spec.column);
      return {
        stat: spec.stat,
        ...(spec.variant ? { variant: spec.variant } : {}),
        level,
        maxLevel: cfg.maxLevel,
        price: Math.max(1, Math.floor(upgradeCost(item, level) * (1 - discount))),
        perLevel: upgradePerLevel(cfg, spec.stat, spec.variant),
        unit: spec.unit,
        titleKey: spec.titleKey,
        partKey: spec.partKey,
        part: spec.part,
        order: spec.order,
        conditionKey: spec.column,
        resources,
        canUpgrade,
      };
    });
}

function armorPlateView(row: InventoryRow) {
  const plates = armorPlatesFromCondition({
    accuracy: row.upgradeAccuracy,
    magazine: row.upgradeMagazine,
    range: row.upgradeRange,
  });
  return Array.from({ length: ARMOR_PLATE_SLOTS }, (_, slot) => {
    const plate = plates[slot] ?? null;
    if (!plate) {
      return {
        slot,
        material: null,
        zone: null,
        code: 0,
        physical: 0,
        energy: 0,
        radiation: 0,
        poisonResist: 0,
      };
    }
    return {
      slot,
      material: plate.material,
      zone: plate.zone,
      code: plate.code,
      ...armorPlateBonusFor(plate),
    };
  });
}

function armorPlateCostsFor(
  item: Item,
  app: FastifyInstance,
  resourceCosts: Array<{ itemId: string; qty: number }>,
  resourceHave: Map<string, number>,
) {
  const discount = upgradeDiscount(app);
  return Array.from({ length: ARMOR_PLATE_SLOTS }, (_, slot) => {
    const resources = resourceCosts.map((cost) => ({
      itemId: cost.itemId,
      need: cost.qty,
      have: resourceHave.get(cost.itemId) ?? 0,
    }));
    return {
      slot,
      price: Math.max(1, Math.floor(upgradeCost(item, slot) * (1 - discount))),
      resources,
      canUpgrade: resources.every((resource) => resource.have >= resource.need),
    };
  });
}

function buildState(app: FastifyInstance) {
  const rows = getInventory(app.db);
  const conditionCfg = app.gameData.battleConfig.itemCondition;
  const upgradeCfg = conditionCfg.upgrades;
  // v1.86: service materials depend on each item's gate, so the "can afford"
  // map is built per row instead of once from the global config list.
  const haveFor = (costs: Array<{ itemId: string; qty: number }>) =>
    new Map(costs.map((cost) => [cost.itemId, countItem(app.db, cost.itemId)]));
  // v0.21: the equipped weapon shows the same category bonuses the battle
  // engine applies (Eagle Eye range, Billy Kid damage, ...). Unequipped rows
  // stay at their own instance stats so comparing loot is still honest.
  const perkBonuses = getCharacterPerkBonuses(
    app.db,
    app.gameData.perks?.perks ?? [],
  );
  const items = rows.map((row) => {
    const item = getItemById(app.gameData, row.itemId) ?? null;
    const quality = normalizeQuality(row.quality);
    const condition = conditionOf(row, item ?? undefined);
    // The inventory shows the effective instance stats (upgrades, quality and
    // critical wear), while the shared item definition stays untouched. The
    // raw definition rides along as `baseItem` for the UI delta markers.
    let shownItem = item
      ? effectiveItemForDisplay(
          item,
          condition ?? undefined,
          quality,
          app.gameData.battleConfig.itemCondition,
        )
      : null;
    let combatBonuses: Record<string, number> | null = null;
    if (item?.type === 'weapon' && shownItem?.type === 'weapon') {
      const category = item.weaponCategory;
      const perkRange = perkBonuses.weaponRange[category] ?? 0;
      const perkDamageMin = perkBonuses.weaponDamageMin[category] ?? 0;
      const perkDamageMax = perkBonuses.weaponDamageMax[category] ?? 0;
      if (
        row.equippedSlot === 'weapon' &&
        (perkRange !== 0 || perkDamageMax !== 0)
      ) {
        shownItem = {
          ...shownItem,
          range: shownItem.range + perkRange,
          damage: {
            min: shownItem.damage.min + perkDamageMin,
            max: shownItem.damage.max + perkDamageMax,
          },
        };
        combatBonuses = { perkRange, perkDamageMin, perkDamageMax };
      }
    }
    return {
      inventoryId: row.id,
      itemId: row.itemId,
      qty: row.qty,
      rounds: row.rounds,
      quality,
      equippedSlot: row.equippedSlot,
      boundTo: row.boundTo,
      condition,
      // v1.86: what repairing THIS instance costs (graded materials, wear
      // multiplier), so the UI never shows a price the server will not charge.
      // v1.87: `have` rides along so the card can mark each icon red when the
      // backpack is short, instead of failing only on the repair click.
      ...(item && condition
        ? {
            repairResources: repairResourceCost(
              item,
              condition,
              app.gameData.battleConfig.itemCondition,
            ).map((cost) => ({
              ...cost,
              have: countItem(app.db, cost.itemId),
              item: getItemById(app.gameData, cost.itemId) ?? null,
            })),
          }
        : {}),
      ...(item?.type === 'weapon'
        ? {
            upgradeOptions: upgradeOptionsFor(
              row,
              item,
              upgradeCfg,
              upgradeDiscount(app),
              upgradeResourceCost(item, conditionCfg),
              haveFor(upgradeResourceCost(item, conditionCfg)),
            ),
          }
        : {}),
      ...(item?.type === 'armor' && item.slot === 'torso'
        ? {
            armorPlates: armorPlateView(row),
            armorPlateCosts: armorPlateCostsFor(
              item,
              app,
              plateResourceCost(item, conditionCfg),
              haveFor(plateResourceCost(item, conditionCfg)),
            ),
          }
        : {}),
      ...(combatBonuses ? { combatBonuses } : {}),
      item: shownItem,
      baseItem: item,
    };
  });
  const equipped: Partial<Record<EquipSlot, { inventoryId: number; itemId: string; quality: string }>> = {};
  for (const e of getEquipped(app.db)) {
    equipped[e.slot] = { inventoryId: e.inventoryId, itemId: e.itemId, quality: e.quality };
  }
  const character = getCharacter(app.db)!;
  const location = app.gameData.world.locations.find((l) => l.id === character.location_id);
  const city = location?.type === 'city';
  const professionBonuses = getCharacterProfessionBonuses(
    app.db,
    app.gameData.professions?.professions ?? [],
  );
  const itemById = new Map(app.gameData.items.items.map((i: Item) => [i.id, i]));
  const usedWeight = inventoryWeight(rows, itemById);
  const cells = getCapacityState(app.db, app.gameData.items.items);
  const statsView = getCharacterStatsView(app.db, character, app.gameData);
  const setBonuses = statsView.setBonuses;
  // v0.21/v0.70: set STR and cooked-food STR count toward carry capacity; the
  // shared stats view is the same source the character sheet and battle use.
  const backpack = cells.backpack;
  const maxWeight = carryCapacity(
    statsView.stats.str,
    professionBonuses.carryCapacityMult *
      getCharacterPerkBonuses(app.db, app.gameData.perks.perks).carryCapacityMult,
    backpack?.capacityKg ?? 0,
  );
  // The bar shows the real carried weight; the backpack's reduction applies
  // only to the AP penalty, so the two numbers stay understandable.
  const loadRatio = maxWeight > 0 ? usedWeight / maxWeight : 0;
  const apPenalty = loadApPenalty(
    usedWeight,
    maxWeight,
    backpack?.loadReduction ?? 0,
  );
  return {
    items,
    equipped,
    setBonuses,
    // v0.21: the inventory tooltip previews the 3/4/5-piece tiers even before
    // the set is complete.
    armorSets: app.gameData.armorSets,
    // v0.5: repair and upgrades are city services; the screen hides the
    // buttons outside a city but the server re-checks on every write.
    workshop: {
      available: city,
      // v0.82: dismantling is a field action, not a workshop service.
      canDismantle: true,
      locationId: character.location_id,
      // v1.87: `have` is what the icon chips colour themselves from; the global
      // list only serves legacy rows without a per-instance price.
      repairResources: app.gameData.battleConfig.itemCondition.repairResources.map((cost) => ({
        ...cost,
        have: countItem(app.db, cost.itemId),
        item: getItemById(app.gameData, cost.itemId) ?? null,
      })),
      upgradeResources: app.gameData.battleConfig.itemCondition.upgradeResources.map((cost) => ({
        ...cost,
        item: getItemById(app.gameData, cost.itemId) ?? null,
      })),
    },
    character,
    capacity: {
      usedWeight: Math.round(usedWeight * 100) / 100,
      maxWeight,
      loadRatio: Math.round(loadRatio * 100) / 100,
      apPenalty,
      usedCells: cells.usedCells,
      maxCells: cells.maxCells,
      pocketCells: cells.pocketCells,
      backpackCells: cells.backpackCells,
      backpack,
      // Legacy aliases. Remove after every client switches to the cell names.
      usedSlots: cells.usedCells,
      maxSlots: cells.maxCells,
    },
  };
}

function findInventoryItem(app: FastifyInstance, inventoryId: number): {
  row: InventoryRow;
  item: Item;
} | null {
  const row = getInventory(app.db).find((r) => r.id === inventoryId);
  if (!row) return null;
  const item = getItemById(app.gameData, row.itemId);
  return item ? { row, item } : null;
}

function cityDiscount(app: FastifyInstance): number {
  const profession = getCharacterProfessionBonuses(
    app.db,
    app.gameData.professions?.professions ?? [],
  ).repairDiscount;
  const set = getArmorSetBonuses(app.db, app.gameData.armorSets).repairDiscount;
  return Math.min(0.9, profession + set);
}

function upgradeDiscount(app: FastifyInstance): number {
  return getArmorSetBonuses(app.db, app.gameData.armorSets).upgradeDiscount;
}

function discountedUpgradeCost(item: Item, level: number, app: FastifyInstance): number {
  return Math.max(1, Math.floor(upgradeCost(item, level) * (1 - upgradeDiscount(app))));
}

function missingResources(
  app: FastifyInstance,
  costs: Array<{ itemId: string; qty: number }>,
): Record<string, { need: number; have: number }> {
  const missing: Record<string, { need: number; have: number }> = {};
  for (const cost of costs) {
    if (cost.qty <= 0) continue;
    const have = countItem(app.db, cost.itemId);
    if (have < cost.qty) missing[cost.itemId] = { need: cost.qty, have };
  }
  return missing;
}

/** v1.88: ceiling for one dismantle request; the stack size is the real limit. */
const MAX_DISMANTLE_BATCH = 500;

export async function inventoryRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/inventory', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    return buildState(app);
  });

  app.post<{ Body: unknown }>('/api/inventory/equip', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { inventoryId?: unknown };
    const inventoryId = typeof body.inventoryId === 'number' ? body.inventoryId : NaN;
    // A smaller backpack must not strand rows outside the remaining cells.
    const target = getInventory(app.db).find((entry) => entry.id === inventoryId);
    const targetItem = target ? getItemById(app.gameData, target.itemId) : null;
    if (targetItem?.type === 'backpack') {
      const current = getEquipped(app.db).find((entry) => entry.slot === 'backpack');
      if (current && current.inventoryId !== inventoryId) {
        const usedAfter =
          getInventory(app.db).filter(
            (entry) => entry.equippedSlot === null && entry.id !== inventoryId,
          ).length + 1; // the old backpack returns to the inventory
        const maxAfter = POCKET_CELLS + targetItem.backpack.cells;
        if (usedAfter > maxAfter) {
          return reply.status(400).send({ error: 'inventory_full' });
        }
      }
    }
    const result = equipItem(app.db, character, inventoryId, app.gameData);
    if (!result.ok) {
      if (result.error === 'requirements_not_met') {
        return reply.status(400).send({ error: result.error, missing: result.missing });
      }
      return reply.status(400).send({ error: result.error });
    }
    const state = buildState(app);
    return { equipped: state.equipped, inventory: state.items };
  });

  app.post<{ Body: unknown }>('/api/inventory/unequip', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { inventoryId?: unknown };
    const inventoryId = typeof body.inventoryId === 'number' ? body.inventoryId : NaN;
    const row = getInventory(app.db).find((entry) => entry.id === inventoryId);
    if (row?.equippedSlot === 'backpack') {
      const check = canCarryWithoutBackpack(
        app.db,
        app.gameData.items.items,
        row.id,
      );
      if (!check.ok) {
        return reply.status(400).send({ error: check.error });
      }
    }
    const result = unequipItem(app.db, inventoryId);
    if (!result.ok) {
      return reply.status(400).send({ error: result.error });
    }
    const state = buildState(app);
    return { equipped: state.equipped, inventory: state.items };
  });

  // v0.22: discard items from the backpack. Dropped goods vanish immediately;
  // there is no world pickup. Equipped gear must be removed first so the drop
  // cannot silently strip a weapon the battle currently references.
  // v1.78: soulbinding only blocks passing an item to somebody else (trade,
  // shop sale, salvage), so throwing your own gear away stays allowed.
  app.post<{ Body: unknown }>('/api/inventory/drop', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { inventoryId?: unknown; qty?: unknown };
    const inventoryId = typeof body.inventoryId === 'number' ? body.inventoryId : NaN;
    const row = getInventory(app.db).find((entry) => entry.id === inventoryId);
    if (!row) return reply.status(400).send({ error: 'not_found' });
    if (row.equippedSlot !== null) {
      return reply.status(400).send({ error: 'equipped' });
    }
    if (isLastBackpack(app.db, app.gameData.items.items, inventoryId)) {
      return reply.status(400).send({ error: 'last_backpack' });
    }
    const requested = body.qty === undefined ? row.qty : Number(body.qty);
    if (
      !Number.isInteger(requested) ||
      requested <= 0 ||
      requested > row.qty
    ) {
      return reply.status(400).send({ error: 'invalid_qty' });
    }
    removeItem(app.db, inventoryId, requested);
    const state = buildState(app);
    return {
      inventory: state.items,
      equipped: state.equipped,
      capacity: state.capacity,
      setBonuses: state.setBonuses,
      dropped: { itemId: row.itemId, qty: requested },
    };
  });

  // v1.49: retire bound gear without any refund (no money, no materials, no
  // durability restoration). Only unequipped rows can be disposed.
  app.post<{ Body: unknown }>('/api/inventory/discard-bound', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { inventoryId?: unknown };
    const inventoryId = typeof body.inventoryId === 'number' ? body.inventoryId : NaN;
    const row = getInventory(app.db).find((entry) => entry.id === inventoryId);
    if (!row) return reply.status(400).send({ error: 'not_found' });
    if (row.equippedSlot !== null) return reply.status(400).send({ error: 'equipped' });
    const item = getItemById(app.gameData, row.itemId);
    if (!isItemBound(row, item)) return reply.status(400).send({ error: 'not_bound' });
    if (isLastBackpack(app.db, app.gameData.items.items, inventoryId)) {
      return reply.status(400).send({ error: 'last_backpack' });
    }
    removeItem(app.db, inventoryId, row.qty);
    const state = buildState(app);
    return {
      inventory: state.items,
      equipped: state.equipped,
      capacity: state.capacity,
      setBonuses: state.setBonuses,
      destroyed: { itemId: row.itemId, qty: row.qty },
    };
  });

  // Dismantle an item into fixed salvage materials (50% of resource value,
  // never zero). Available anywhere (v0.82); the source item is consumed
  // atomically.
  app.post<{ Body: unknown }>('/api/inventory/dismantle', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { inventoryId?: unknown; qty?: unknown };
    const inventoryId = typeof body.inventoryId === 'number' ? body.inventoryId : NaN;
    const row = getInventory(app.db).find((entry) => entry.id === inventoryId);
    if (!row) return reply.status(400).send({ error: 'not_found' });
    const item = getItemById(app.gameData, row.itemId);
    if (!item) return reply.status(400).send({ error: 'not_found' });
    const check = canDismantleItem(row, item, isLastBackpack(app.db, app.gameData.items.items, inventoryId));
    if (!check.ok) return reply.status(400).send({ error: check.error });

    // v1.88: an optional batch size (one unit by default, capped by the stack),
    // so emptying a 140-unit pile is one click instead of 140.
    const wanted = Number.isInteger(body.qty) ? Math.max(1, Math.min(body.qty as number, MAX_DISMANTLE_BATCH)) : 1;
    const takeQty = Math.min(wanted, row.qty);
    if (takeQty < 1) return reply.status(400).send({ error: 'not_found' });

    const yieldItems = dismantleYield(item).map((entry) => ({
      itemId: entry.itemId,
      qty: entry.qty * takeQty,
    }));

    try {
      app.db.transaction(() => {
        // Remove source first: it may free a cell for the yielded materials.
        removeItem(app.db, inventoryId, takeQty);
        const fitAfter = canFitEntries(
          app.db,
          yieldItems.map((entry) => ({ itemId: entry.itemId, qty: entry.qty })),
          app.gameData.items.items,
        );
        if (!fitAfter.ok) throw new Error(fitAfter.error);
        for (const entry of yieldItems) {
          const def = getItemById(app.gameData, entry.itemId);
          addItem(app.db, entry.itemId, entry.qty, null, [], isUniqueItem(def));
        }
      })();
    } catch (err) {
      const code = err instanceof Error ? err.message : 'inventory_full';
      if (code === 'inventory_full' || code === 'needs_backpack') {
        return reply.status(400).send({ error: code });
      }
      throw err;
    }

    const state = buildState(app);
    return {
      inventory: state.items,
      equipped: state.equipped,
      capacity: state.capacity,
      setBonuses: state.setBonuses,
      dismantled: { itemId: row.itemId, qty: takeQty },
      requested: wanted,
      yield: yieldItems.map((entry) => {
        const def = getItemById(app.gameData, entry.itemId);
        return {
          itemId: entry.itemId,
          qty: entry.qty,
          nameKey: def?.nameKey ?? null,
          icon: def?.icon ?? null,
          iconImage: def?.iconImage ?? null,
        };
      }),
    };
  });

  // v0.5: repair a weapon/armor instance. The city check, money and permanent
  // max-durability loss are all server-side.
  app.post<{ Body: unknown }>('/api/inventory/repair', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const location = app.gameData.world.locations.find((l) => l.id === character.location_id);
    if (location?.type !== 'city') return reply.status(400).send({ error: 'not_in_city' });
    const body = (req.body ?? {}) as { inventoryId?: unknown };
    const inventoryId = typeof body.inventoryId === 'number' ? body.inventoryId : NaN;
    const found = findInventoryItem(app, inventoryId);
    if (!found) return reply.status(400).send({ error: 'not_found' });
    const { row, item } = found;
    if (item.type !== 'weapon' && item.type !== 'armor') {
      return reply.status(400).send({ error: 'not_repairable' });
    }
    const condition = conditionOf(row, item);
    if (!condition) return reply.status(400).send({ error: 'not_repairable' });
    if (condition.current >= condition.max) {
      return reply.status(400).send({ error: 'already_full' });
    }
    const price = repairCost(item, condition, app.gameData.battleConfig.itemCondition, cityDiscount(app));
    if (character.money < price) return reply.status(400).send({ error: 'not_enough_money' });
    const resourceCosts = repairResourceCost(
      item,
      condition,
      app.gameData.battleConfig.itemCondition,
    );
    const missing = missingResources(app, resourceCosts);
    if (Object.keys(missing).length > 0) {
      return reply.status(400).send({ error: 'missing_resources', missing });
    }
    const nextMax = repairedMaxDurability(item, condition, app.gameData.battleConfig.itemCondition);
    const apply = app.db.transaction(() => {
      updateCharacter(app.db, { id: character.id, money: character.money - price });
      for (const cost of resourceCosts) consumeItem(app.db, cost.itemId, cost.qty);
      setItemCondition(app.db, inventoryId, nextMax, nextMax);
    });
    apply();
    const state = buildState(app);
    return { character: getCharacter(app.db), inventory: state.items, equipped: state.equipped, price, condition: conditionOf({ ...row, durability: nextMax, durabilityMax: nextMax }, item) };
  });

  // v0.5: per-instance accuracy / magazine / range upgrades in a city.
  app.post<{ Body: unknown }>('/api/inventory/upgrade', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const location = app.gameData.world.locations.find((l) => l.id === character.location_id);
    if (location?.type !== 'city') return reply.status(400).send({ error: 'not_in_city' });
    const body = (req.body ?? {}) as {
      inventoryId?: unknown;
      stat?: unknown;
      variant?: unknown;
    };
    const inventoryId = typeof body.inventoryId === 'number' ? body.inventoryId : NaN;
    const stat = body.stat;
    const variant =
      body.variant === 'damage' || body.variant === 'range'
        ? body.variant
        : undefined;
    if (
      stat !== 'accuracy' &&
      stat !== 'magazine' &&
      stat !== 'range' &&
      stat !== 'damage' &&
      stat !== 'special'
    ) {
      return reply.status(400).send({ error: 'invalid_upgrade' });
    }
    const found = findInventoryItem(app, inventoryId);
    if (!found) return reply.status(400).send({ error: 'not_found' });
    const { row, item } = found;
    if (item.type !== 'weapon') return reply.status(400).send({ error: 'not_upgradable' });
    const specs = upgradeSpecsFor(item);
    const spec = specs.find(
      (entry) =>
        entry.stat === stat &&
        (entry.variant ?? undefined) === (stat === 'special' ? variant : undefined),
    );
    if (!spec) {
      if (stat === 'special' && !variant) {
        return reply.status(400).send({ error: 'invalid_upgrade' });
      }
      return reply.status(400).send({ error: 'not_upgradable' });
    }
    const cfg = app.gameData.battleConfig.itemCondition.upgrades;
    const currentLevel = upgradeLevelFromRow(row, spec.column);
    const maxLevel = cfg.maxLevel;
    if (currentLevel >= maxLevel) return reply.status(400).send({ error: 'max_level' });
    if (spec.stat === 'special' && spec.variant) {
      const other = specs.find(
        (entry) => entry.stat === 'special' && entry.variant !== spec.variant,
      );
      if (other && upgradeLevelFromRow(row, other.column) > 0) {
        return reply.status(400).send({ error: 'variant_locked' });
      }
    }
    const price = discountedUpgradeCost(item, currentLevel, app);
    if (character.money < price) return reply.status(400).send({ error: 'not_enough_money' });
    // v1.86: the next slot level costs the materials of THIS item's gate.
    const resourceCosts = upgradeResourceCost(
      item,
      app.gameData.battleConfig.itemCondition,
    );
    const missing = missingResources(app, resourceCosts);
    if (Object.keys(missing).length > 0) {
      return reply.status(400).send({ error: 'missing_resources', missing });
    }
    const apply = app.db.transaction(() => {
      updateCharacter(app.db, { id: character.id, money: character.money - price });
      for (const cost of resourceCosts) consumeItem(app.db, cost.itemId, cost.qty);
      setItemUpgrade(app.db, inventoryId, spec.column, currentLevel + 1);
    });
    apply();
    const state = buildState(app);
    return {
      character: getCharacter(app.db),
      inventory: state.items,
      equipped: state.equipped,
      price,
      stat: spec.stat,
      ...(spec.variant ? { variant: spec.variant } : {}),
      level: currentLevel + 1,
    };
  });

  // v1.70: torso armor (vest) has three armor plate slots. Each slot picks a
  // material plate (asbestos/titanium/lead) and a coverage zone.
  app.post<{ Body: unknown }>('/api/inventory/armor-plates', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const location = app.gameData.world.locations.find((l) => l.id === character.location_id);
    if (location?.type !== 'city') return reply.status(400).send({ error: 'not_in_city' });
    const body = (req.body ?? {}) as {
      inventoryId?: unknown;
      slot?: unknown;
      material?: unknown;
      zone?: unknown;
    };
    const inventoryId = typeof body.inventoryId === 'number' ? body.inventoryId : NaN;
    const slot = body.slot;
    if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 0 || slot >= ARMOR_PLATE_SLOTS) {
      return reply.status(400).send({ error: 'invalid_plate' });
    }
    const material = body.material;
    const zone = body.zone;
    const clearing = material === null || material === undefined || material === '';
    if (clearing) {
      if (zone !== null && zone !== undefined && zone !== '') {
        return reply.status(400).send({ error: 'invalid_plate' });
      }
    } else if (!isArmorPlateMaterial(material) || !isArmorPlateZone(zone)) {
      return reply.status(400).send({ error: 'invalid_plate' });
    }
    const found = findInventoryItem(app, inventoryId);
    if (!found) return reply.status(400).send({ error: 'not_found' });
    const { row, item } = found;
    if (item.type !== 'armor' || item.slot !== 'torso') {
      return reply.status(400).send({ error: 'not_upgradable' });
    }
    const codes = armorPlateCodesFromCondition({
      accuracy: row.upgradeAccuracy,
      magazine: row.upgradeMagazine,
      range: row.upgradeRange,
    });
    const nextCode = clearing
      ? 0
      : encodeArmorPlate(
          material as Parameters<typeof encodeArmorPlate>[0],
          zone as Parameters<typeof encodeArmorPlate>[1],
        );
    if (codes[slot] === nextCode) {
      const state = buildState(app);
      return {
        character: getCharacter(app.db),
        inventory: state.items,
        equipped: state.equipped,
        price: 0,
        slot,
        material: clearing ? null : material,
        zone: clearing ? null : zone,
      };
    }
    let price = 0;
    // v1.86: a plate is bolted with the materials of this vest's gate.
    const resourceCosts = plateResourceCost(
      item,
      app.gameData.battleConfig.itemCondition,
    );
    if (!clearing) {
      price = discountedUpgradeCost(item, slot, app);
      if (character.money < price) return reply.status(400).send({ error: 'not_enough_money' });
      const missing = missingResources(app, resourceCosts);
      if (Object.keys(missing).length > 0) {
        return reply.status(400).send({ error: 'missing_resources', missing });
      }
    }
    const apply = app.db.transaction(() => {
      if (!clearing) {
        updateCharacter(app.db, { id: character.id, money: character.money - price });
        for (const cost of resourceCosts) consumeItem(app.db, cost.itemId, cost.qty);
      }
      setItemArmorPlate(app.db, inventoryId, slot, nextCode);
    });
    apply();
    const state = buildState(app);
    return {
      character: getCharacter(app.db),
      inventory: state.items,
      equipped: state.equipped,
      price,
      slot,
      material: clearing ? null : material,
      zone: clearing ? null : zone,
    };
  });

  // Out-of-battle consumable use (stage 06b-fix): healing items only.
  app.post<{ Body: unknown }>('/api/inventory/use', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { inventoryId?: unknown };
    const inventoryId = typeof body.inventoryId === 'number' ? body.inventoryId : NaN;
    const row = getInventory(app.db).find((r) => r.id === inventoryId);
    if (!row) {
      return reply.status(400).send({ error: 'not_found' });
    }
    const item = getItemById(app.gameData, row.itemId);
    if (!item) {
      return reply.status(400).send({ error: 'not_found' });
    }
    if (item.type !== 'consumable') {
      return reply.status(400).send({ error: 'not_consumable' });
    }
    const healAmount = item.effect.heal ?? 0;
    const psiRestore = item.effect.psiRestore ?? 0;
    const hasFoodBuff =
      item.type === 'consumable' && item.effect.foodBuff !== undefined;
    if (healAmount <= 0 && psiRestore <= 0 && !hasFoodBuff) {
      return reply.status(400).send({ error: 'no_heal_effect' });
    }
    const psiMax = psiMaxFor(character, getArmorSetBonuses(app.db, app.gameData.armorSets).psiMaxFlat);
    // v0.22 fix: set/gear HP is battle-only; the persisted row is the ceiling.
    const hpMax = character.hp_max;
    if (
      healAmount > 0 &&
      character.hp_current >= hpMax &&
      psiRestore <= 0 &&
      !hasFoodBuff
    ) {
      return reply.status(400).send({ error: 'full_hp' });
    }
    if (
      psiRestore > 0 &&
      character.psi_current >= psiMax &&
      healAmount <= 0 &&
      !hasFoodBuff
    ) {
      return reply.status(400).send({ error: 'full_psi' });
    }
    // v0.2-B4 / v0.5-fix: medicine adds flat HP scaled by the share of the
    // level cap (20 HP at a full cap).
    const medicineConfig = app.gameData.battleConfig.skills.medicine;
    const medicineBonus = getSkillFlatBonus(app.db, 'medicine', medicineConfig);
    // v0.5-fix: Swift Learner speeds medicine training as well.
    const perkBonuses = getCharacterPerkBonuses(
      app.db,
      app.gameData.perks.perks,
    );
    const skillGrowthMult = perkBonuses.skillGrowthMult;
    // v0.3: the medic's heal_mult scales the whole heal (item + skill bonus).
    const healMult = getCharacterProfessionBonuses(
      app.db,
      app.gameData.professions?.professions ?? [],
    ).healMult;
    // v1.98: perk split — Знахарь scales medicine, Сытый папа scales food.
    // Food is a consumable with a foodBuff; everything else is medicine.
    const perkHealMult = hasFoodBuff
      ? perkBonuses.foodHealMult
      : perkBonuses.medicineHealMult;
    // v1.49: scale flat item healing with character level (same 6%/level curve
    // as battle item use) so late-game medkits are not negligible.
    const levelHealMult = 1 + 0.06 * (Math.max(1, character.level) - 1);
    const heal = healAmount > 0
      ? Math.min(
          Math.floor(
            (Math.floor(healAmount * levelHealMult) + medicineBonus) *
              healMult * perkHealMult,
          ),
          hpMax - character.hp_current,
        )
      : 0;
    const psiRestored = psiRestore > 0
      ? Math.min(psiRestore, Math.max(0, psiMax - character.psi_current))
      : 0;
    let appliedBuff: ReturnType<typeof applyFoodBuff> = null;
    const apply = app.db.transaction(() => {
      const updated = updateCharacter(app.db, {
        id: character.id,
        hp_current: character.hp_current + heal,
        psi_current: character.psi_current + psiRestored,
      });
      removeItem(app.db, inventoryId, 1);
      // v0.70: eating a dish replaces any previous food buff.
      if (hasFoodBuff) appliedBuff = applyFoodBuff(app.db, character.id, item, Date.now());
      // v0.2-B4: a spent medkit counts as one medicine use.
      if (heal > 0) incrementSkill(app.db, 'medicine', medicineConfig, skillGrowthMult);
      return updated;
    });
    const updated = apply();
    const state = buildState(app);
    return {
      character: updated,
      inventory: state.items,
      healed: heal,
      psiRestored,
      ...(appliedBuff ? { activeBuffs: [appliedBuff] } : {}),
    };
  });
}

// Re-export for tests.
export { EQUIP_SLOTS };
