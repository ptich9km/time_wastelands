// Stage 4b: inventory screen — equipment slots, item grid, detail panel.

import { getInventory, equipItem, unequipItem, repairItem, dropItem, discardBoundItem, dismantleItem, useItem, getBlueprints } from '../api.js';
import { t } from '../i18n.js';
import { itemIcon, panelIcon } from '../icons.js';
import {
  armorStatsHtml,
  damageDeltaText,
  itemStatsText,
  isOverLevel,
  requiredLevel,
  statBuffed,
  statDebuffed,
  statDelta,
} from '../item-stats.js';
import { setById, setPreviewEntries } from '../armor-set-lines.js';
import { hideGameTooltip, scheduleGameTooltip } from '../tooltip.js';
import { matchesItemFilter, itemCategory, renderItemFilterBar } from './item-filters.js';
import {
  ITEM_DRAG_MIME,
  clearDraggedItem,
  equipSlotForItem,
  getDraggedItem,
  parseDraggedItem,
  setDraggedItem,
} from '../item-drag.js';


/**
 * @typedef {object} InventoryItem
 * @property {string} nameKey
 * @property {string} [id]
 * @property {string} [descriptionKey]
 * @property {string} [type]
 * @property {string} [rarity]
 * @property {number} [level]
 * @property {number} [armorLevel]
 * @property {string} [setId]
 * @property {string} [slot]
 * @property {number} price
 * @property {number} weight
 * @property {string} [icon]
 * @property {string} [iconImage]
 * @property {string[]} [tags]
 * @property {string} [weaponCategory]
 * @property {string} [ammoType]
 * @property {number} [charges]
 * @property {number} [burst]
 * @property {number} [range]
 * @property {number} [pen]
 * @property {number} [apCost]
 * @property {{ level?: number, str?: number, agi?: number, int?: number, end?: number, per?: number, intel?: number, profession?: string }} [requirements]
 * @property {{ head?: number, torso?: number, arms?: number, legs?: number }} [armor]
 * @property {{ min: number, max: number }} [damage]
 * @property {{ cells: number, capacityKg: number, loadReduction?: number }} [backpack]
 * @property {InventoryConsumableEffect} [effect]
 */

/**
 * @typedef {object} InventoryConsumableEffect
 * @property {number} [heal]
 * @property {number} [psiRestore]
 * @property {number} [durationRounds]
 * @property {{ apBonus?: number }} [buff]
 * @property {{ stats?: Record<string, number>, hpFlat?: number, apFlat?: number, durationSeconds?: number }} [foodBuff]
 */

/**
 * @typedef {object} InventoryCondition
 * @property {number} current
 * @property {number} max
 * @property {number} base
 * @property {number} accuracy
 * @property {number} magazine
 * @property {number} range
 * @property {number} [damage]
 */

/**
 * v1.87: one material a city service demands for this instance, plus how much
 * of it the backpack already holds, so the card can paint the chip red.
 *
 * @typedef {object} ServiceCost
 * @property {string} itemId
 * @property {number} qty
 * @property {number} [have]
 * @property {Partial<InventoryItem> | null} [item]
 */

/**
 * @typedef {object} InventoryEntry
 * @property {number} inventoryId
 * @property {string} [itemId]
 * @property {string} [quality]
 * @property {number} qty
 * @property {number} [rounds]
 * @property {string | null} equippedSlot
 * @property {string | null} [boundTo]
 * @property {InventoryCondition} [condition]
 * @property {ServiceCost[]} [repairResources]
 * @property {{ stat: string, variant?: string, level?: number, perLevel: number, unit?: string, titleKey?: string, conditionKey?: string }[]} [upgradeOptions]
 * @property {{ slot: number, material: string | null, zone: string | null, code: number, physical: number, energy: number, radiation: number, poisonResist: number }[]} [armorPlates]
 * @property {InventoryItem} item
 * @property {InventoryItem} [baseItem]
 */

/**
 * @typedef {object} InventoryCapacity
 * @property {number} [usedCells]
 * @property {number} [usedSlots]
 * @property {number} [maxCells]
 * @property {number} [maxSlots]
 * @property {number} [usedWeight]
 * @property {number} [maxWeight]
 * @property {number} [loadRatio]
 * @property {number} [apPenalty]
 * @property {{ cells: number, capacityKg: number }} [backpack]
 */

/**
 * @typedef {object} InventoryState
 * @property {InventoryEntry[]} items
 * @property {Record<string, { inventoryId: number }>} equipped
 * @property {any} [armorSets]
 * @property {{ money: number, level?: number }} [character]
 * @property {InventoryCapacity} [capacity]
 * @property {{ available?: boolean, canDismantle?: boolean, repairResources?: ServiceCost[] }} [workshop]
 * @property {any} [setBonuses]
 */

/**
 * @typedef {object} InventoryOptions
 * @property {(state: InventoryState) => void} [onChanged]
 * @property {() => void} [onCharacter]
 */

/** @type {(() => void) | null} */
let activeDragCleanup = null;

/** @type {Record<string, string>} */
const RARITY_COLORS = {
  common: '#d4c9b8',
  uncommon: '#5a8ba8',
  rare: '#c9a227',
  epic: '#a83232',
};

// v0.6: instance quality wins over the base rarity colour.
/** @type {Record<string, string>} */
const QUALITY_COLORS = {
  common: '#d4c9b8',
  blue: '#4a9eff',
  yellow: '#e0c341',
  purple: '#b56cff',
};

/** @type {('weapon'|'head'|'torso'|'jacket'|'legs'|'boots')[]} */
const SLOT_ORDER = ['weapon', 'head', 'torso', 'jacket', 'legs', 'boots'];

/**
 * @param {string | number} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/**
 * @param {InventoryEntry} entry
 * @returns {string}
 */
function entryColor(entry) {
  return (
    QUALITY_COLORS[entry.quality ?? 'common'] ??
    RARITY_COLORS[entry.item?.rarity ?? ''] ??
    RARITY_COLORS.common
  );
}

// v0.5-fix: ammo rows store packs in `qty` and the rounds left in the opened
// pack in `rounds` (0 = the last pack is full). Both the grid and the detail
// panel speak in rounds so a partly used pack is never invisible.
/**
 * @param {InventoryEntry | null | undefined} entry
 * @returns {number | null}
 */
function ammoRounds(entry) {
  const item = entry?.item;
  if (!item || item.type !== 'ammo') return null;
  const perPack = Math.max(1, item.charges ?? 1);
  const rounds = entry.rounds ?? 0;
  return rounds > 0 ? Math.max(0, (entry.qty - 1) * perPack + rounds) : entry.qty * perPack;
}

/**
 * @param {InventoryItem} item
 * @returns {string[]}
 */
function requirementLines(item) {
  const req = item.requirements ?? {};
  /** @type {Array<'level'|'str'|'agi'|'int'|'end'|'per'|'intel'>} */
  const keys = ['level', 'str', 'agi', 'int', 'end', 'per', 'intel'];
  const lines = [];
  for (const key of keys) {
    if (req[key] !== undefined) {
      lines.push(`${t(`ui.stat.${key}`)}: ${req[key]}`);
    }
  }
  if (req.profession) {
    lines.push(t('ui.inventory.need_profession', {
      profession: t(`profession.${req.profession}.name`),
    }));
  }
  return lines;
}

/**
 * @param {Record<string, any>} missing
 * @param {InventoryItem | null} [item]
 * @returns {string}
 */
function missingText(missing, item = null) {
  const parts = [];
  for (const [key, value] of Object.entries(missing)) {
    if (key === 'profession') {
      const profession = item?.requirements?.profession;
      parts.push(t('ui.inventory.need_profession', {
        profession: profession ? t(`profession.${profession}.name`) : '',
      }));
    } else if (value && typeof value === 'object') {
      parts.push(`${t(`ui.stat.${key}`)} ${value.need} (${t('ui.inventory.have', { have: value.have })})`);
    }
  }
  return parts.join(', ');
}

/**
 * @param {InventoryItem} item
 * @param {InventoryItem | null} [baseItem]
 * @returns {HTMLElement[]}
 */
function detailStatNodes(item, baseItem = null) {
  /** @type {HTMLElement[]} */
  const nodes = [];
  /**
   * @param {string} text
   * @param {number} [tone]
   */
  const push = (text, tone = 0) => {
    const p = document.createElement('p');
    p.className = 'inv-detail-stat';
    if (tone > 0) p.classList.add('stat-buffed');
    else if (tone < 0) p.classList.add('stat-debuffed');
    p.textContent = text;
    nodes.push(p);
  };
  if (item.type === 'ammo') {
    // v0.5-fix: ammo rows carry packs in qty and the opened pack in rounds.
    push(t('ui.inventory.detail.ammo_type', { ammo: t(`item.ammo_${item.ammoType}.name`) }));
    push(t('ui.inventory.detail.pack', { n: item.charges ?? 0 }));
  }
  if (item.type === 'weapon') {
    if (item.damage) {
      const tone = baseItem?.damage
        ? item.damage.max > baseItem.damage.max
          ? 1
          : item.damage.max < baseItem.damage.max
            ? -1
            : 0
        : 0;
      push(
        `${t('ui.inventory.detail.damage', { min: item.damage.min, max: item.damage.max })}${
          baseItem?.damage
            ? damageDeltaText(
                item.damage.min,
                item.damage.max,
                baseItem.damage.min,
                baseItem.damage.max,
              )
            : ''
        }`,
        tone,
      );
    }
    if ((item.burst ?? 1) > 1) {
      push(t('ui.item.burst_line', { n: item.burst ?? 0 }));
    }
    if (item.range !== undefined) {
      const delta = baseItem ? item.range - (baseItem.range ?? 0) : 0;
      push(
        `${t('ui.inventory.detail.range', { r: item.range })}${statDelta(item.range, baseItem?.range)}`,
        delta,
      );
    }
    if (item.pen !== undefined) push(t('ui.inventory.detail.pen', { pen: item.pen }));
    if (item.apCost !== undefined) {
      push(t(
        item.weaponCategory === 'melee'
          ? 'ui.inventory.detail.ap_melee'
          : 'ui.inventory.detail.ap',
        { ap: item.apCost },
      ));
    }
    if (item.ammoType) {
      push(t('ui.inventory.detail.ammo', { ammo: t(`item.ammo_${item.ammoType}.name`) }));
    }
    if (item.charges !== undefined) {
      const delta = baseItem ? item.charges - (baseItem.charges ?? 0) : 0;
      push(
        `${t('ui.inventory.detail.magazine', { n: item.charges })}${statDelta(item.charges, baseItem?.charges)}`,
        delta,
      );
    }
  }
  if (item.type === 'throwable') {
    if (item.damage) {
      push(t('ui.inventory.detail.damage', { min: item.damage.min, max: item.damage.max }));
    }
    if (item.range !== undefined) push(t('ui.inventory.detail.range', { r: item.range }));
    if (item.pen !== undefined) push(t('ui.inventory.detail.pen', { pen: item.pen }));
    if (item.apCost !== undefined) push(t('ui.inventory.detail.ap', { ap: item.apCost }));
  }
  if (item.type === 'armor') {
    push(t('ui.inventory.detail.armor_level', { level: requiredLevel(item) }));
    const armorHtml = armorStatsHtml(item, baseItem);
    if (armorHtml) {
      const block = document.createElement('div');
      block.className = 'inv-detail-stat inv-detail-armor';
      block.innerHTML = armorHtml;
      nodes.push(block);
    }
  }
  if (item.type === 'backpack' && item.backpack) {
    push(t('ui.item.level', { level: item.level ?? 0 }));
    push(t('ui.item.backpack.cells', { n: item.backpack.cells }));
    push(
      `${t('ui.item.backpack.capacity', { kg: item.backpack.capacityKg })}${statDelta(
        item.backpack.capacityKg,
        baseItem?.backpack?.capacityKg,
      )}`,
      statBuffed(item, baseItem) ? 1 : statDebuffed(item, baseItem) ? -1 : 0,
    );
    push(
      t('ui.item.backpack.load', {
        percent: Math.round((item.backpack.loadReduction ?? 0) * 100),
      }),
    );
  }
  for (const line of foodEffectLines(item)) push(line);
  push(t('ui.inventory.detail.weight', { w: item.weight }));
  push(t('ui.inventory.detail.price', { price: item.price }));
  return nodes;
}

/**
 * Human-readable stat summary for a food buff, e.g. "Выносливость +2".
 * @param {Record<string, number> | undefined} stats
 * @returns {string}
 */
function foodStatsText(stats) {
  if (!stats) return '';
  return Object.entries(stats)
    .filter(([, value]) => typeof value === 'number' && value !== 0)
    .map(([key, value]) => `${t(`ui.stat.${key}`)} ${value > 0 ? '+' : ''}${value}`)
    .join(', ');
}

/**
 * @param {InventoryItem} item
 * @returns {string[]}
 */
function foodEffectLines(item) {
  /** @type {string[]} */
  const lines = [];
  if (item.tags?.includes('ingredient')) {
    lines.push(t('ui.inventory.detail.ingredient'));
    return lines;
  }
  const effect = item.effect;
  if (!effect) return lines;
  if ((effect.heal ?? 0) > 0) {
    lines.push(t('ui.inventory.detail.food_heal', { hp: effect.heal ?? 0 }));
  }
  if ((effect.psiRestore ?? 0) > 0) {
    lines.push(t('ui.inventory.detail.psi_restore', { psi: effect.psiRestore ?? 0 }));
  }
  if (effect.foodBuff) {
    const minutes = Math.max(1, Math.round((effect.foodBuff.durationSeconds ?? 60) / 60));
    const statsText = foodStatsText(effect.foodBuff.stats);
    if (statsText) {
      lines.push(t('ui.inventory.detail.food_stats', {
        time: t('ui.time.minutes', { n: minutes }),
        stats: statsText,
      }));
    }
    if ((effect.foodBuff.hpFlat ?? 0) > 0) {
      lines.push(t('ui.inventory.detail.food_hp', { hp: effect.foodBuff.hpFlat ?? 0 }));
    }
    if ((effect.foodBuff.apFlat ?? 0) > 0) {
      lines.push(t('ui.inventory.detail.food_ap', { ap: effect.foodBuff.apFlat ?? 0 }));
    }
    lines.push(t('ui.inventory.detail.food_note'));
  }
  if (effect.buff?.apBonus) {
    lines.push(t('ui.inventory.detail.food_battle', {
      ap: effect.buff.apBonus,
      rounds: effect.durationRounds ?? 1,
    }));
  }
  return lines;
}

/**
 * @param {InventoryEntry} entry
 * @returns {string[]}
 */
function conditionLines(entry) {
  const c = entry.condition;
  if (!c) return [];
  const lines = [
    t('ui.inventory.detail.durability', { cur: c.current, max: c.max, base: c.base }),
  ];
  /** @type {Record<string, number>} */
  const conditionValues = {
    accuracy: c.accuracy,
    magazine: c.magazine,
    range: c.range,
    damage: c.damage ?? 0,
  };
  /** @type {string[]} */
  const upgrades = [];
  const seen = new Set();
  for (const option of entry.upgradeOptions ?? []) {
    const key = option.conditionKey ?? option.stat;
    if (seen.has(key)) continue;
    seen.add(key);
    const level =
      typeof option.level === 'number'
        ? option.level
        : conditionValues[key] ?? 0;
    if (level <= 0) continue;
    const perLevel = option.perLevel ?? 0;
    const value =
      (option.unit ?? (key === 'accuracy' || key === 'damage' ? 'percent' : 'flat')) === 'percent'
        ? `+${level * perLevel}%`
        : `+${level * perLevel}`;
    const label = t(
      option.titleKey ??
        (key === 'accuracy'
          ? 'ui.inventory.upgrade.accuracy'
          : key === 'magazine'
            ? 'ui.inventory.upgrade.magazine'
            : key === 'range'
              ? 'ui.inventory.upgrade.range'
              : 'ui.inventory.upgrade.damage'),
    );
    upgrades.push(`${label} ${value}`);
  }
  if (upgrades.length === 0 && entry.item?.type === 'weapon') {
    // Legacy/mock weapon rows without upgradeOptions still show raw levels.
    if (c.accuracy > 0) upgrades.push(`${t('ui.inventory.upgrade.accuracy')} +${c.accuracy * 2}%`);
    if ((c.damage ?? 0) > 0) upgrades.push(`${t('ui.inventory.upgrade.damage')} +${(c.damage ?? 0) * 10}%`);
    if (c.magazine > 0) upgrades.push(`${t('ui.inventory.upgrade.magazine')} +${c.magazine}`);
    if (c.range > 0) upgrades.push(`${t('ui.inventory.upgrade.range')} +${c.range}`);
  }
  if (upgrades.length > 0) lines.push(`${t('ui.inventory.detail.upgrades')}: ${upgrades.join(', ')}`);
  if (entry.item?.type === 'armor' && Array.isArray(entry.armorPlates)) {
    for (const plate of entry.armorPlates) {
      if (!plate.material || !plate.zone) continue;
      const zone = t(`ui.armor_plate.zone.${plate.zone}`);
      if (plate.material === 'asbestos') {
        lines.push(t('ui.inventory.plate.asbestos', { value: plate.physical, zone }));
      } else if (plate.material === 'titanium') {
        lines.push(t('ui.inventory.plate.titanium', { value: plate.energy, zone }));
      } else if (plate.material === 'lead') {
        lines.push(
          t('ui.inventory.plate.lead', {
            value: plate.radiation,
            poison: plate.poisonResist,
            zone,
          }),
        );
      }
    }
  }
  return lines;
}

/** Rich hover card for an inventory cell; mirrors the doll slot tooltip. */
/**
 * v1.99.3: recipe-scroll blueprint index, fetched once and cached. Keyed by
 * recipe id; tooltips read it synchronously, so a first hover before the
 * fetch lands just shows the short form.
 * @type {Map<string, {level: number, profession?: string, inputs: Array<{qty: number, nameKey: string}>, output: {itemId: string, qty: number, nameKey: string, type: string, weaponCategory?: string}}>}
 */
const blueprintIndex = new Map();
/** @type {Promise<void> | null} */
let blueprintFetch = null;
/** Awaitable loader: tooltips are built synchronously from the cached index. */
function ensureBlueprintsLoaded() {
  if (!blueprintFetch) {
    blueprintFetch = getBlueprints()
      .then(({ status, data }) => {
        if (status === 200 && data?.recipes) {
          for (const recipe of data.recipes) blueprintIndex.set(recipe.recipeId, recipe);
        }
      })
      .catch(() => {});
  }
  return blueprintFetch;
}
/** Sync probe used while building tooltip HTML. */
function ensureBlueprints() {
  ensureBlueprintsLoaded();
}

/**
 * Blueprint block for a recipe scroll: what it produces, item class, the
 * level/profession gate and the ingredient list.
 * @param {any} item
 * @returns {string[]}
 */
function blueprintLines(item) {
  if (item.type !== 'recipe' || !item.recipeId) return [];
  ensureBlueprints();
  const recipe = blueprintIndex.get(item.recipeId);
  if (!recipe) return [];
  const lines = [];
  lines.push(
    `<div class="tooltip-line tooltip-blueprint-output">${escapeHtml(
      t('ui.inventory.detail.blueprint_makes', {
        name: t(recipe.output.nameKey),
        qty: recipe.output.qty,
      }),
    )}</div>`,
  );
  const classKey = recipe.output.weaponCategory
    ? `ui.skill.weapon_${recipe.output.weaponCategory}`
    : `ui.item.class.${recipe.output.type}`;
  const className = t(classKey);
  if (className !== classKey) {
    lines.push(
      `<div class="tooltip-line">${escapeHtml(
        t('ui.inventory.detail.blueprint_class', { type: className }),
      )}</div>`,
    );
  }
  lines.push(
    `<div class="tooltip-line">${escapeHtml(
      t('ui.item.level', { level: recipe.level }),
    )}</div>`,
  );
  if (recipe.profession) {
    lines.push(
      `<div class="tooltip-line">${escapeHtml(
        t('ui.inventory.detail.blueprint_profession', {
          profession: t(`profession.${recipe.profession}.name`),
        }),
      )}</div>`,
    );
  }
  const inputs = recipe.inputs
    .map((input) => `${input.qty}× ${t(input.nameKey)}`)
    .join(', ');
  lines.push(
    `<div class="tooltip-line tooltip-blueprint-inputs">${escapeHtml(
      t('ui.inventory.detail.blueprint_inputs', { list: inputs }),
    )}</div>`,
  );
  // v1.99.5: the scroll is consumed by crafting — say it explicitly.
  lines.push(
    `<div class="tooltip-line tooltip-bound">${escapeHtml(
      t('ui.inventory.detail.blueprint_consumed'),
    )}</div>`,
  );
  return lines;
}

/**
 * @param {InventoryEntry} entry
 * @param {InventoryState | null} state
 * @returns {string}
 */
function itemTooltipHtml(entry, state) {
  const item = entry.item;
  const parts = [];
  const color = entryColor(entry);
  parts.push(
    `<div class="tooltip-title" style="color:${color}">${escapeHtml(
      t(item.nameKey ?? entry.itemId ?? ''),
    )}</div>`,
  );
  if (entry.quality && entry.quality !== 'common') {
    parts.push(
      `<div class="tooltip-line" style="color:${color}">${escapeHtml(
        t(`ui.quality.${entry.quality}`),
      )}</div>`,
    );
  }
  if (entry.boundTo) {
    parts.push(
      `<div class="tooltip-line tooltip-bound">${escapeHtml(
        t('ui.inventory.detail.bound_to', { name: entry.boundTo }),
      )}</div>`,
    );
  }
  if (item.descriptionKey) {
    parts.push(`<div class="tooltip-desc">${escapeHtml(t(item.descriptionKey))}</div>`);
  }
  // v1.99.3: recipe scrolls explain themselves — output, class, gate, inputs.
  parts.push(...blueprintLines(item));
  if (item.type === 'ammo') {
    parts.push(
      `<div class="tooltip-line">${escapeHtml(
        t('ui.inventory.detail.ammo_type', { ammo: t(`item.ammo_${item.ammoType}.name`) }),
      )}</div>`,
      `<div class="tooltip-line">${escapeHtml(
        t('ui.inventory.detail.pack', { n: item.charges ?? 0 }),
      )}</div>`,
    );
  }
  if (item.type === 'armor' && item.armor) {
    parts.push(
      `<div class="tooltip-line">${escapeHtml(
        t('ui.item.level', { level: requiredLevel(item) }),
      )}</div>`,
    );
    parts.push(armorStatsHtml(item, entry.baseItem ?? null));
  } else {
    const stats = itemStatsText(item, entry.baseItem ?? null);
    if (stats) {
      const tone = statBuffed(item, entry.baseItem)
        ? ' stat-buffed'
        : statDebuffed(item, entry.baseItem)
          ? ' stat-debuffed'
          : '';
      parts.push(`<div class="tooltip-line${tone}">${escapeHtml(stats)}</div>`);
    }
  }
  const rounds = ammoRounds(entry);
  if (rounds !== null) {
    parts.push(
      `<div class="tooltip-line">${escapeHtml(
        t('ui.inventory.detail.ammo_rounds', { n: rounds }),
      )}</div>`,
    );
  }
  for (const line of foodEffectLines(item)) {
    parts.push(`<div class="tooltip-line">${escapeHtml(line)}</div>`);
  }
  for (const line of conditionLines(entry)) {
    parts.push(`<div class="tooltip-line">${escapeHtml(line)}</div>`);
  }
  if (item.setId) {
    const set = setById(state?.armorSets, item.setId);
    if (set) {
      const equippedPieces =
        state?.items?.filter((row) => row.equippedSlot && row.item?.setId === item.setId)
          .length ?? 0;
      for (const entry of setPreviewEntries(
        set,
        state?.armorSets,
        equippedPieces,
        set.items?.length ?? 5,
      )) {
        const tone = entry.kind === 'tier'
          ? ` set-tier-${entry.active ? 'active' : 'inactive'}`
          : ' set-tier-summary';
        parts.push(`<div class="tooltip-set${tone}">${escapeHtml(entry.text)}</div>`);
      }
    }
  }
  parts.push(
    `<div class="tooltip-price">${escapeHtml(
      t('ui.inventory.detail.price', { price: item.price }),
    )}</div>`,
  );
  return parts.join('');
}

/**
 * Inventory cells are icon-first, so the full stat block lives in a hover card.
 * The character sheet has its own binder for `data-tooltip*`; this one uses a
 * distinct attribute so the two never create duplicate tooltips.
 */
/** @param {HTMLElement} host */
function bindInventoryTooltips(host) {
  host.addEventListener('mouseover', (event) => {
    const card = /** @type {HTMLElement | null} */ (
      event.target instanceof Element
        ? event.target.closest('.inv-item[data-item-tooltip]')
        : null
    );
    const html = card?.dataset?.itemTooltip;
    if (!card || !html) return;
    scheduleGameTooltip(card, { html, placement: 'right' }, 220);
  });
  host.addEventListener('mouseout', (event) => {
    const card = /** @type {HTMLElement | null} */ (
      event.target instanceof Element
        ? event.target.closest('.inv-item[data-item-tooltip]')
        : null
    );
    if (!card) return;
    const next = /** @type {HTMLElement | null} */ (
      event.relatedTarget instanceof Element
        ? event.relatedTarget.closest('.inv-item[data-item-tooltip]')
        : null
    );
    if (next && next === card) return;
    hideGameTooltip(card);
  });
  host.addEventListener('scroll', () => hideGameTooltip(), true);
  host.addEventListener('click', () => hideGameTooltip(), true);
}

// options: { onCharacter(), onChanged(state) }
// The same panel is used both by the legacy standalone route and inside the
// character sheet. `embedded` hides the duplicate equipment strip because the
// character sheet already renders the paper doll.
/**
 * @param {HTMLElement} host
 * @param {InventoryOptions} options
 * @param {boolean} embedded
 * @returns {{ refresh: () => Promise<void>, selectEntry: (inventoryId: number) => boolean }}
 */
function mountInventory(host, options, embedded) {
  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';

  const layout = document.createElement('div');
  layout.className = 'inventory-layout';

  const left = document.createElement('div');
  const slotsEl = document.createElement('div');
  slotsEl.className = 'equip-slots';
  const filtersEl = document.createElement('div');
  filtersEl.className = 'inventory-filters';
  const grid = document.createElement('div');
  grid.className = 'inv-grid';
  if (!embedded) left.append(slotsEl);
  left.append(filtersEl, grid);

  const detailEl = document.createElement('div');
  detailEl.className = 'inv-detail';
  layout.append(left, detailEl);

  const wrap = document.createElement('div');
  wrap.className = embedded ? 'inventory-embedded' : '';
  wrap.append(errorEl, layout);
  host.replaceChildren(wrap);
  bindInventoryTooltips(wrap);

  /** @type {InventoryState} */
  let state = { items: [], equipped: {} };
  let activeFilter = 'all';
  // v0.8: the detail frame is never left blank on purpose. The first visible
  // row is selected on load, after a filter change and after Close.
  /** @type {number | null} */
  let selectedInventoryId = null;

  /**
   * @param {number} id
   * @returns {InventoryEntry | null}
   */
  function itemByInventoryId(id) {
    return state?.items.find((i) => i.inventoryId === id) ?? null;
  }

  // v0.41: the grid card owns equipping now; the detail panel keeps only the
  // non-equipped actions (drop, repair) and an unequip fallback.
  /** @param {InventoryEntry} entry */
  async function equipFromGrid(entry) {
    if (!entry || entry.equippedSlot) return;
    const item = entry.item;
    if (!item || !['weapon', 'armor', 'backpack'].includes(item.type ?? '')) return;
    errorEl.textContent = '';
    const res = await equipItem(entry.inventoryId);
    if (res.status === 200) {
      state = {
        ...state,
        equipped: res.data.equipped ?? state.equipped,
        items: res.data.inventory ?? state.items,
      };
      options.onChanged?.(state);
      renderAll();
      return;
    }
    const code = res.data?.error ?? 'not_found';
    errorEl.textContent = code === 'requirements_not_met'
      ? t('ui.inventory.error.requirements_not_met', {
          missing: missingText(res.data.missing ?? {}, entry.item),
        })
      : t(`ui.inventory.error.${code}`);
  }

  /** @param {InventoryEntry | null} entry */
  function renderDetail(entry) {
    detailEl.replaceChildren();
    detailEl.scrollTop = 0;
    if (!entry) return;
    const { item } = entry;
    const h = document.createElement('h3');
    h.textContent = t(item.nameKey);
    h.style.color =
      QUALITY_COLORS[entry.quality ?? 'common'] ??
      RARITY_COLORS[item.rarity ?? ''] ??
      RARITY_COLORS.common;

    if (entry.quality && entry.quality !== 'common') {
      const quality = document.createElement('p');
      quality.className = 'inv-detail-note';
      quality.style.color = QUALITY_COLORS[entry.quality] ?? QUALITY_COLORS.common;
      quality.textContent = t(`ui.quality.${entry.quality}`);
      detailEl.append(quality);
    }
    if (entry.boundTo) {
      const bound = document.createElement('p');
      bound.className = 'inv-detail-bound';
      bound.textContent = t('ui.inventory.detail.bound_to', { name: entry.boundTo });
      detailEl.append(bound);
    }
    if (item.setId) {
      const set = document.createElement('p');
      set.className = 'inv-detail-set-name';
      set.textContent = `${t('ui.set.piece')}: ${t(`armor_set.${item.setId}.name`)}`;
      detailEl.append(set);
      const catalogSet = setById(state.armorSets, item.setId);
      if (catalogSet) {
        const equippedPieces = state.items.filter(
          (row) => row.equippedSlot && row.item?.setId === item.setId,
        ).length;
        for (const entry of setPreviewEntries(
          catalogSet,
          state.armorSets,
          equippedPieces,
          catalogSet.items?.length ?? 5,
        )) {
          const tier = document.createElement('p');
          const tone = entry.kind === 'tier'
            ? ` set-tier-${entry.active ? 'active' : 'inactive'}`
            : ' set-tier-summary';
          tier.className = `inv-detail-set-tier${tone}`;
          tier.textContent = entry.text;
          detailEl.append(tier);
        }
      }
    }

    const desc = document.createElement('p');
    desc.textContent = t(item.descriptionKey ?? '');

    detailEl.append(h, desc);
    const actionsMount = document.createElement('div');
    actionsMount.className = 'inv-detail-actions';
    detailEl.append(actionsMount);

    const reqs = requirementLines(item);
    if (reqs.length > 0) {
      const reqTitle = document.createElement('p');
      reqTitle.className = 'inv-detail-label';
      reqTitle.textContent = t('ui.inventory.detail.requirements');
      detailEl.append(reqTitle);
      for (const line of reqs) {
        const p = document.createElement('p');
        p.textContent = line;
        detailEl.append(p);
      }
    }

    for (const node of detailStatNodes(item, entry.baseItem ?? null)) {
      detailEl.append(node);
    }
    const rounds = ammoRounds(entry);
    if (rounds !== null) {
      const p = document.createElement('p');
      p.className = 'inv-detail-stat';
      p.textContent = t('ui.inventory.detail.ammo_rounds', { n: rounds });
      detailEl.append(p);
    }
    for (const line of conditionLines(entry)) {
      const p = document.createElement('p');
      p.className = 'inv-detail-stat';
      p.textContent = line;
      detailEl.append(p);
    }
    if (item.type === 'weapon') {
      const note = document.createElement('p');
      note.className = 'inv-detail-note';
      note.textContent = t('ui.inventory.detail.upgrades_workshop');
      detailEl.append(note);
    }
    if (item.type === 'weapon' || item.type === 'armor') {
      const warning = document.createElement('p');
      warning.className = 'inv-detail-note inv-repair-warning';
      warning.textContent = t('ui.inventory.detail.repair_warning');
      detailEl.append(warning);
    }

    const currentInventoryId = entry.inventoryId;
    /** @param {() => Promise<any>} action */
    async function applyItemAction(action) {
      errorEl.textContent = '';
      const res = await action();
      if (res.status === 200) {
        state = {
          ...state,
          items: res.data.inventory,
          equipped: res.data.equipped ?? state.equipped,
          character: res.data.character ?? state.character,
          capacity: res.data.capacity ?? state.capacity,
          setBonuses: res.data.setBonuses ?? state.setBonuses,
        };
        options.onChanged?.(state);
        renderAll();
        const updated = itemByInventoryId(currentInventoryId);
        if (updated) renderDetail(updated);
      } else {
        const code = res.data?.error ?? 'not_found';
        errorEl.textContent =
          code === 'missing_resources'
            ? t('ui.inventory.error.missing_repair_resources')
            : t(`ui.inventory.error.${code}`);
      }
    }

    const serviceRow = document.createElement('div');
    serviceRow.className = 'screen-buttons';
    if (state.workshop?.available && entry.condition) {
      // v1.86: the server prices repair per instance (graded materials and a
      // wear multiplier). v1.87: the list is drawn as picture chips with
      // have/need instead of one long sentence — the card is narrow and the
      // material names wrap into unreadable noise.
      const costs = (entry.repairResources ?? state.workshop.repairResources ?? []).filter(
        (cost) => cost.qty > 0,
      );
      let missingMaterials = false;
      if (costs.length > 0) {
        const box = document.createElement('div');
        box.className = 'inv-repair-costs';
        const title = document.createElement('span');
        title.className = 'inv-repair-costs-title';
        title.textContent = t('ui.inventory.service.repair_materials');
        box.append(title);
        for (const cost of costs) {
          const name = t(cost.item?.nameKey ?? cost.itemId);
          // Legacy/mock rows may omit `have`; then no colour verdict is drawn.
          const have = typeof cost.have === 'number' ? cost.have : null;
          const short = have !== null && have < cost.qty;
          if (short) missingMaterials = true;
          const chip = document.createElement('span');
          chip.className = `inv-repair-cost${short ? ' missing' : have !== null ? ' ok' : ''}`;
          chip.setAttribute(
            'title',
            have === null ? `${name} ×${cost.qty}` : `${name}: ${have} / ${cost.qty}`,
          );
          chip.append(itemIcon(cost.item, '?', 'inv-repair-cost-icon'));
          const count = document.createElement('span');
          count.className = 'inv-repair-cost-count';
          count.textContent = have === null ? `×${cost.qty}` : `${have}/${cost.qty}`;
          chip.append(count);
          box.append(chip);
        }
        serviceRow.append(box);
      }
      if (entry.condition.current < entry.condition.max) {
        const repairBtn = document.createElement('button');
        repairBtn.className = 'clean-btn';
        repairBtn.textContent = t('ui.inventory.button.repair');
        repairBtn.disabled = (state.character?.money ?? 0) < 10 || missingMaterials;
        if (missingMaterials) {
          repairBtn.setAttribute('title', t('ui.inventory.error.missing_repair_resources'));
        }
        repairBtn.addEventListener('click', () => applyItemAction(() => repairItem(entry.inventoryId)));
        serviceRow.append(repairBtn);
      }
    }
    if (item.type === 'consumable' && !entry.equippedSlot) {
      const useBtn = document.createElement('button');
      useBtn.className = 'clean-btn inv-use-btn';
      useBtn.textContent = t('ui.inventory.button.use');
      useBtn.addEventListener('click', () => applyItemAction(() => useItem(entry.inventoryId)));
      serviceRow.append(useBtn);
    }
    if (serviceRow.childElementCount > 0) actionsMount.append(serviceRow);

    const isEquipped = entry.equippedSlot !== null;
    const isEquippable =
      item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack';
    // v0.41: equipping is a double-click on the grid card. The detail keeps an
    // unequip action only for the rare case an equipped row is selected.
    /** @type {HTMLButtonElement | null} */
    let equipBtn = null;
    if (isEquipped) {
      equipBtn = document.createElement('button');
      equipBtn.className = 'clean-btn';
      equipBtn.textContent = t('ui.inventory.button.unequip');
      equipBtn.addEventListener('click', async () => {
        errorEl.textContent = '';
        const res = await unequipItem(entry.inventoryId);
        if (res.status === 200) {
          state = {
            ...state,
            equipped: res.data.equipped,
            items: res.data.inventory,
          };
          options.onChanged?.(state);
          renderAll();
        } else {
          const code = res.data?.error ?? 'not_found';
          errorEl.textContent = t(`ui.inventory.error.${code}`);
        }
      });
    }

    // v0.22: discard must be deliberate. The quantity defaults to one item,
    // and equipped gear has to be removed before it can be thrown away.
    const dropQty = document.createElement('input');
    dropQty.type = 'number';
    dropQty.className = 'inv-qty';
    dropQty.min = '1';
    dropQty.max = String(entry.qty);
    dropQty.value = '1';
    dropQty.setAttribute('aria-label', t('ui.inventory.drop.qty'));
    const dropBtn = document.createElement('button');
    dropBtn.className = 'icon-btn btn-icon-action';
    dropBtn.setAttribute('aria-label', t('ui.inventory.button.drop'));
    dropBtn.append(panelIcon('action_delete', '🗑', 'ui-icon inv-action-icon'));
    const dropLabel = document.createElement('span');
    dropLabel.className = 'sr-only';
    dropLabel.textContent = t('ui.inventory.button.drop');
    dropBtn.append(dropLabel);
    const bound =
      item.tags?.includes('bound') === true || Boolean(entry.boundTo);
    /** @type {HTMLButtonElement | null} */
    let boundRetireBtn = null;
    if (bound && !isEquipped) {
      const retireBtn = document.createElement('button');
      boundRetireBtn = retireBtn;
      retireBtn.className = 'clean-btn inv-bound-retire';
      retireBtn.textContent = t('ui.inventory.button.destroy_bound');
      let confirming = false;
      retireBtn.addEventListener('click', async () => {
        if (!confirming) {
          confirming = true;
          retireBtn.textContent = t('ui.inventory.button.destroy_bound_confirm');
          return;
        }
        const res = await discardBoundItem(entry.inventoryId);
        if (res.status === 200) {
          state = {
            ...state,
            items: res.data.inventory ?? state.items,
            equipped: res.data.equipped ?? state.equipped,
            capacity: res.data.capacity ?? state.capacity,
            setBonuses: res.data.setBonuses ?? state.setBonuses,
          };
          options.onChanged?.(state);
          renderAll();
        } else {
          const code = res.data?.error ?? 'not_found';
          errorEl.textContent = t(`ui.inventory.error.${code}`);
        }
      });
    }
    // v1.78: a personal item cannot be handed to someone else, but throwing it
    // away is the owner's business — only worn gear must be removed first.
    dropBtn.disabled = isEquipped;
    if (isEquipped) dropBtn.title = t('ui.inventory.error.equipped');
    else dropBtn.title = t('ui.inventory.button.drop');
    dropBtn.addEventListener('click', () => {
      const qty = entry.qty > 1 ? Number(dropQty.value) : entry.qty;
      void applyItemAction(() => dropItem(entry.inventoryId, qty));
    });
    const dropRow = document.createElement('div');
    dropRow.className = 'inv-drop-row';
    if (entry.qty > 1) dropRow.append(dropQty);
    dropRow.append(dropBtn);

    const salvageMaterials = new Set(['scrap_metal', 'polymer', 'leather', 'thread', 'sulfur', 'rope']);
    const canDismantle =
      !isEquipped &&
      !bound &&
      item.type !== 'recipe' &&
      !item.tags?.includes('resource') &&
      !item.tags?.includes('currency') &&
      !item.tags?.includes('ingredient') &&
      !salvageMaterials.has(item.id ?? '');
    const dismantleBtn = document.createElement('button');
    dismantleBtn.className = 'icon-btn btn-icon-action';
    dismantleBtn.setAttribute('aria-label', t('ui.inventory.button.dismantle'));
    dismantleBtn.append(panelIcon('action_dismantle', '⚙', 'ui-icon inv-action-icon'));
    const dismantleLabel = document.createElement('span');
    dismantleLabel.className = 'sr-only';
    dismantleLabel.textContent = t('ui.inventory.button.dismantle');
    dismantleBtn.append(dismantleLabel);
    // v0.82: dismantling works from any location; only the item itself can
    // block it.
    const dismantleAvailable = state.workshop?.canDismantle !== false;
    dismantleBtn.disabled = !dismantleAvailable || !canDismantle;
    if (!dismantleAvailable) dismantleBtn.title = t('ui.inventory.error.not_in_workshop');
    else if (bound) dismantleBtn.title = t('ui.inventory.error.bound');
    else if (!canDismantle) dismantleBtn.title = t('ui.inventory.error.not_dismantlable');
    else dismantleBtn.title = t('ui.inventory.button.dismantle');
    // v1.88: salvaging a pile should be one click, not one per unit. A stack
    // gets a quantity field plus a «макс» shortcut; the field starts at one so a
    // stray click can never eat the whole pile.
    /** @type {HTMLInputElement | null} */
    let dismantleQtyInput = null;
    /** @type {HTMLDivElement | null} */
    let dismantleBox = null;
    if (entry.qty > 1 && canDismantle && dismantleAvailable) {
      dismantleBox = document.createElement('div');
      dismantleBox.className = 'inv-dismantle-box';
      dismantleQtyInput = document.createElement('input');
      dismantleQtyInput.type = 'number';
      dismantleQtyInput.className = 'inv-qty inv-dismantle-qty';
      dismantleQtyInput.min = '1';
      dismantleQtyInput.max = String(entry.qty);
      dismantleQtyInput.step = '1';
      dismantleQtyInput.value = '1';
      dismantleQtyInput.setAttribute('aria-label', t('ui.inventory.dismantle.qty'));
      const dismantleMax = document.createElement('button');
      dismantleMax.type = 'button';
      dismantleMax.className = 'clean-btn inv-dismantle-max';
      dismantleMax.textContent = t('ui.inventory.dismantle.max');
      dismantleMax.addEventListener('click', () => {
        if (dismantleQtyInput) dismantleQtyInput.value = String(entry.qty);
      });
      dismantleBox.append(dismantleQtyInput, dismantleMax, dismantleBtn);
    }
    dismantleBtn.addEventListener('click', async () => {
      errorEl.textContent = '';
      const take = dismantleQtyInput
        ? Math.min(
            Math.max(1, Math.floor(Number(dismantleQtyInput.value) || 1)),
            entry.qty,
          )
        : 1;
      const res = await dismantleItem(entry.inventoryId, take);
      if (res.status === 200) {
        state = {
          ...state,
          items: res.data.inventory,
          equipped: res.data.equipped ?? state.equipped,
          character: res.data.character ?? state.character,
          capacity: res.data.capacity ?? state.capacity,
          setBonuses: res.data.setBonuses ?? state.setBonuses,
        };
        options.onChanged?.(state);
        renderAll();
        const names = (res.data.yield ?? [])
          .map((/** @type {{ nameKey?: string, itemId?: string, qty: number }} */ y) =>
            `${t(y.nameKey ?? y.itemId ?? '')} ×${y.qty}`)
          .join(', ');
        errorEl.textContent = t('ui.inventory.dismantle.result', { items: names });
      } else {
        const code = res.data?.error ?? 'not_found';
        errorEl.textContent = t(`ui.inventory.error.${code}`);
      }
    });

    if (!isEquipped && isEquippable) {
      const hint = document.createElement('p');
      hint.className = 'inv-detail-note';
      hint.textContent = t('ui.inventory.hint.double_click_equip');
      actionsMount.append(hint);
    }

    const btnRow = document.createElement('div');
    btnRow.className = 'screen-buttons';
    if (equipBtn) btnRow.append(equipBtn);
    if (boundRetireBtn) btnRow.append(boundRetireBtn);
    btnRow.append(dropRow, dismantleBox ?? dismantleBtn);
    actionsMount.append(btnRow);
  }

  function renderAll() {
    const playerLevel = Number(state.character?.level ?? 0);
    // Equipment slots panel.
    slotsEl.replaceChildren();
    for (const slot of SLOT_ORDER) {
      const cell = document.createElement('div');
      cell.className = 'equip-slot';
      cell.dataset.slot = slot;
      const label = document.createElement('span');
      label.className = 'equip-slot-label';
      label.textContent = t(`ui.inventory.slot.${slot}`);
      cell.append(label);
      const eq = state.equipped[slot];
      if (eq) {
        const entry = itemByInventoryId(eq.inventoryId);
        if (entry) {
          if (isOverLevel(entry.item, playerLevel)) cell.classList.add('item-over-level');
          const icon = itemIcon(entry.item, '❓', 'equip-slot-icon item-icon');
          const name = document.createElement('span');
          name.className = 'equip-slot-name';
          name.textContent = t(entry.item.nameKey);
          cell.append(icon, name);
          cell.addEventListener('click', () => renderDetail(entry));
        }
      } else {
        cell.classList.add('empty');
        const empty = document.createElement('span');
        empty.className = 'equip-slot-empty';
        empty.textContent = t('ui.inventory.slot.empty');
        cell.append(empty);
      }
      slotsEl.append(cell);
    }

    // Items grid.
    const available = new Set(
      state.items.map((entry) => itemCategory(entry.item)),
    );
    if (activeFilter !== 'all' && !available.has(activeFilter)) {
      activeFilter = 'all';
    }
    filtersEl.replaceChildren(
      renderItemFilterBar(activeFilter, (next) => {
        activeFilter = next;
        renderAll();
      }, available),
    );
    grid.replaceChildren();
    if (state.items.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'inv-empty';
      empty.textContent = t('ui.inventory.empty');
      grid.append(empty);
      return;
    }

    // The grid is the backpack: it lists carried rows only. Worn gear lives in
    // the equipment slots above, so showing it here too would read as a second
    // copy of the same instance (v1.78 reverted after that complaint).
    const visibleItems = state.items.filter((entry) =>
      !entry.equippedSlot && matchesItemFilter(entry.item, activeFilter),
    );
    if (visibleItems.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'inv-empty';
      empty.textContent = t('ui.filter.empty');
      grid.append(empty);
    }

    for (const entry of visibleItems) {
      const card = document.createElement('div');
      card.className = 'inv-item';
      if (entry.equippedSlot) card.classList.add('equipped');
      if (isOverLevel(entry.item, playerLevel)) card.classList.add('item-over-level');
      if (entry.quality) card.dataset.quality = entry.quality;
      if (entry.item?.type) card.dataset.itemType = entry.item.type;
      card.dataset.inventoryId = String(entry.inventoryId);
      card.dataset.itemTooltip = itemTooltipHtml(entry, state);
      const iconWrap = document.createElement('span');
      iconWrap.className = 'inv-item-icon-wrap';
      iconWrap.append(itemIcon(entry.item, '❓', 'inv-item-icon item-icon'));
      // The hover tooltip already owns the name/description. Keep the name in
      // the DOM for accessibility/tests, but the CSS clips it visually so the
      // grid stays icon-first instead of rows of small paintings.
      card.setAttribute('aria-label', t(entry.item?.nameKey ?? entry.itemId));
      const name = document.createElement('span');
      name.className = 'inv-item-name';
      name.textContent = t(entry.item?.nameKey ?? entry.itemId);
      name.style.color = entryColor(entry);
      card.append(iconWrap, name);
      const rounds = ammoRounds(entry);
      if (rounds !== null) {
        const qty = document.createElement('span');
        qty.className = 'inv-item-qty';
        qty.textContent = t('ui.inventory.ammo_count', { n: rounds });
        card.append(qty);
      } else if (entry.qty > 1) {
        const qty = document.createElement('span');
        qty.className = 'inv-item-qty';
        qty.textContent = `×${entry.qty}`;
        card.append(qty);
      }
      card.addEventListener('click', () => {
        selectedInventoryId = entry.inventoryId;
        renderDetail(entry);
      });
      card.addEventListener('dblclick', () => {
        void equipFromGrid(entry);
      });
      // v1.11: drag the card onto its matching equipment slot.
      const dragSlot = equipSlotForItem(entry.item);
      if (dragSlot) {
        card.draggable = true;
        card.classList.add('is-draggable');
        card.addEventListener('dragstart', (event) => {
          setDraggedItem({
            inventoryId: entry.inventoryId,
            slot: dragSlot,
            nameKey: entry.item?.nameKey,
          });
          card.classList.add('is-dragging');
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(
              ITEM_DRAG_MIME,
              JSON.stringify({ inventoryId: entry.inventoryId, slot: dragSlot }),
            );
            event.dataTransfer.setData(
              'text/plain',
              t(entry.item?.nameKey ?? entry.itemId ?? ''),
            );
          }
          hideGameTooltip(card);
        });
        card.addEventListener('dragend', () => clearDraggedItem());
      }
      grid.append(card);
    }

    if (state.capacity) {
      const capacity = document.createElement('p');
      capacity.className = 'inv-capacity';
      capacity.textContent = t('ui.inventory.capacity', {
        used: state.capacity.usedCells ?? state.capacity.usedSlots ?? 0,
        max: state.capacity.maxCells ?? state.capacity.maxSlots ?? 0,
      });
      const weight = document.createElement('p');
      weight.className = 'inv-capacity inv-weight';
      const load = Math.round((state.capacity.loadRatio ?? 0) * 100);
      weight.textContent = t('ui.inventory.weight', {
        used: state.capacity.usedWeight ?? 0,
        max: state.capacity.maxWeight ?? 0,
        percent: load,
      });
      if ((state.capacity.apPenalty ?? 0) > 0) {
        weight.classList.add('overloaded');
        weight.textContent += ` · ${t('ui.inventory.weight_penalty', {
          ap: state.capacity.apPenalty ?? 0,
        })}`;
      }
      grid.append(capacity);
      if (state.capacity.backpack) {
        const backpack = document.createElement('p');
        backpack.className = 'inv-capacity inv-backpack';
        backpack.textContent = t('ui.inventory.backpack', {
          cells: state.capacity.backpack.cells,
          kg: state.capacity.backpack.capacityKg,
        });
        grid.append(backpack);
      }
      grid.append(weight);
    }

    // v1.78: a worn piece deliberately selected from the paper doll keeps its
    // card open across grid re-renders — it is not a carried row, so the
    // carried-item fallback must not steal the panel away from it.
    const wornSelection =
      selectedInventoryId === null
        ? null
        : state.items.find(
            (entry) => entry.inventoryId === selectedInventoryId && entry.equippedSlot,
          ) ?? null;
    const selected =
      visibleItems.find((entry) => entry.inventoryId === selectedInventoryId)
      ?? wornSelection
      ?? visibleItems[0];
    if (selected) {
      selectedInventoryId = selected.inventoryId;
      renderDetail(selected);
    } else {
      selectedInventoryId = null;
      detailEl.replaceChildren();
    }
  }

  async function refresh() {
    // v1.99.3-fix: the blueprint index must be loaded BEFORE the cards are
    // built — tooltip HTML is generated once per card, so a lazy fetch that
    // lands later never reaches the already-rendered tooltips.
    await ensureBlueprintsLoaded();
    const { status, data } = await getInventory();
    if (status !== 200) {
      errorEl.textContent = t('ui.error.data');
      return;
    }
    state = data;
    renderAll();
  }

  /**
   * v1.78: open one instance in the detail card even when it is not a carried
   * grid row. The character paper doll calls this on a filled slot so worn gear
   * can be repaired (and removed) from its own card, instead of the slot click
   * unequipping straight away or the piece being listed a second time in the
   * backpack.
   * @param {number} inventoryId
   * @returns {boolean} whether the card was opened
   */
  function selectEntry(inventoryId) {
    const entry = itemByInventoryId(inventoryId);
    if (!entry) return false;
    selectedInventoryId = inventoryId;
    renderDetail(entry);
    return true;
  }

  // v1.11: delegated drop targets for both the character paper doll and the
  // legacy standalone equipment slots. Cleared when another inventory mounts
  // or when the host leaves the DOM.
  if (activeDragCleanup) activeDragCleanup();
  /** @param {DragEvent} event */
  const onDragOverSlot = (event) => {
    if (!wrap.isConnected) return;
    const drag = getDraggedItem();
    const target = event.target instanceof Element ? event.target : null;
    const slotEl = /** @type {HTMLElement | null} */ (
      target ? target.closest('.equip-slot[data-slot]') : null
    );
    for (const node of document.querySelectorAll('.equip-slot.drag-over')) {
      if (node !== slotEl) node.classList.remove('drag-over');
    }
    if (!drag || !slotEl || slotEl.dataset.slot !== drag.slot) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    slotEl.classList.add('drag-over');
  };
  /** @param {DragEvent} event */
  const onDropOnSlot = (event) => {
    if (!wrap.isConnected) return;
    const drag = parseDraggedItem(event.dataTransfer);
    if (!drag) return;
    const target = event.target instanceof Element ? event.target : null;
    const slotEl = /** @type {HTMLElement | null} */ (
      target ? target.closest('.equip-slot[data-slot]') : null
    );
    event.preventDefault();
    if (!slotEl) {
      clearDraggedItem();
      return;
    }
    if (slotEl.dataset.slot !== drag.slot) {
      errorEl.textContent = t('ui.inventory.error.wrong_slot');
      clearDraggedItem();
      return;
    }
    const entry = itemByInventoryId(drag.inventoryId);
    clearDraggedItem();
    if (entry) void equipFromGrid(entry);
  };
  document.addEventListener('dragover', onDragOverSlot);
  document.addEventListener('drop', onDropOnSlot);
  activeDragCleanup = () => {
    document.removeEventListener('dragover', onDragOverSlot);
    document.removeEventListener('drop', onDropOnSlot);
    activeDragCleanup = null;
  };

  refresh();
  return { refresh, selectEntry };
}

/** Inventory block for the character sheet; equipment stays on the paper doll. */
/**
 * @param {HTMLElement} host
 * @param {InventoryOptions} [options]
 */
export function renderInventoryPanel(host, options = {}) {
  return mountInventory(host, options, true);
}

/** Legacy standalone route kept for direct links and the existing screen tests. */
/**
 * @param {HTMLElement} root
 * @param {InventoryOptions} options
 */
export function renderInventory(root, options) {
  const wrap = document.createElement('div');
  wrap.className = 'inventory-screen';

  const head = document.createElement('div');
  head.className = 'inventory-head';
  const title = document.createElement('h2');
  title.className = 'inventory-title';
  title.textContent = t('ui.inventory.title');
  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const charBtn = document.createElement('button');
  charBtn.className = 'btn btn-secondary';
  charBtn.textContent = t('ui.inventory.button.character');
  charBtn.addEventListener('click', () => options.onCharacter?.());
  buttons.append(charBtn);
  head.append(title, buttons);

  const host = document.createElement('div');
  wrap.append(head, host);
  root.replaceChildren(wrap);
  return mountInventory(host, options, false);
}
