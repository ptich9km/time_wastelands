// v0.2-C6b: workbench screen — recipe cards with ingredient progress, the
// craft action and its inline result. The recipe data, rules and the craft
// transaction stay server-side (v0.2-C6a); this module only renders them.

import {
  getCraft,
  getCharacter,
  getInventory,
  getLocation,
  craftItem,
  claimCraft,
  upgradeItem,
  setArmorPlate,
  trainRecipe,
} from '../api.js';
import { t } from '../i18n.js';
import { itemIcon, spriteIcon } from '../icons.js';
import { armorStatsHtml } from '../item-stats.js';
import { setTierEntries } from '../armor-set-lines.js';
import { itemCategory } from './item-filters.js';

// Emoji fallbacks for the items used by recipes. Names always come from the
// `item.<id>.name` i18n keys, so no user-facing text is hardcoded here.

// v0.75/v0.76: the upgrade schematic has one visual attachment per stat. The
// nine icons (three parts x three qualities) are cut from art atlas 56.
/** @type {Record<string, { part: string, partKey: string }>} */
const UPGRADE_SLOTS = {
  accuracy: {
    part: 'muzzle',
    partKey: 'ui.craft.upgrade.slot.accuracy',
  },
  range: {
    part: 'scope',
    partKey: 'ui.craft.upgrade.slot.range',
  },
  magazine: {
    part: 'magazine',
    partKey: 'ui.craft.upgrade.slot.magazine',
  },
  damage: {
    part: 'melee',
    partKey: 'ui.craft.upgrade.slot.damage',
  },
};
const UPGRADE_SLOT_ORDER = ['damage', 'accuracy', 'range', 'magazine'];

// v1.70: torso armor uses three plate slots instead of weapon attachments.
const PLATE_MATERIALS = ['asbestos', 'titanium', 'lead'];
const PLATE_ZONES = ['head', 'arms', 'torso', 'legs'];

/**
 * @typedef {object} CraftRequirements
 * @property {number} [level]
 * @property {string} [profession]
 * @property {number} [cooking]
 */

/**
 * @typedef {object} CraftItemDef
 * @property {string} [id]
 * @property {string} [nameKey]
 * @property {string} [descriptionKey]
 * @property {string} [type]
 * @property {string} [icon]
 * @property {string} [iconImage]
 * @property {number} [level]
 * @property {number} [armorLevel]
 * @property {string} [setId]
 * @property {string} [slot]
 * @property {string} [weaponCategory]
 * @property {number} [handsRequired]
 * @property {string} [ammoType]
 * @property {number} [charges]
 * @property {number} [burst]
 * @property {number} [range]
 * @property {number} [pen]
 * @property {number} [apCost]
 * @property {number} [damageBonus]
 * @property {number} [penBonus]
 * @property {{ min: number, max: number }} [damage]
 * @property {{ head?: number, torso?: number, arms?: number, legs?: number }} [armor]
 * @property {CraftRequirements} [requirements]
 * @property {{ heal?: number, psiRestore?: number, durationRounds?: number, buff?: { apBonus?: number }, foodBuff?: { stats?: Record<string, number>, hpFlat?: number, apFlat?: number, durationSeconds?: number } }} [effect]
 * @property {string[]} [tags]
 */

/**
 * @typedef {object} CraftInput
 * @property {string} itemId
 * @property {number} qty
 */

/**
 * @typedef {object} CraftRecipe
 * @property {string} recipeId
 * @property {string} nameKey
 * @property {string} descriptionKey
 * @property {CraftRequirements} [requirements]
 * @property {CraftInput[]} inputs
 * @property {{ itemId: string, qty: number }} output
 * @property {number} craftTime
 * @property {boolean} oneShot
 * @property {number} [maxBatch] v1.88: copies the current materials can pay for
 * @property {boolean} canCraft
 * @property {string} [error]
 */

/**
 * @typedef {object} CraftResult
 * @property {boolean} ok
 * @property {string} [itemId]
 * @property {number} [qty]
 * @property {string} [error]
 */

/**
 * @typedef {object} CraftSetTier
 * @property {string} type
 * @property {number} value
 * @property {number} pieces
 */

/**
 * @typedef {object} CraftArmorSet
 * @property {string} id
 * @property {string} nameKey
 * @property {string} weightClass
 * @property {number} level
 * @property {string} [stat]
 * @property {CraftSetTier[]} [tiers]
 * @property {string[]} [items]
 */

/**
 * @typedef {object} CraftArmorCatalog
 * @property {Record<string, CraftSetTier[]>} [tiers]
 * @property {CraftArmorSet[]} [sets]
 */

/**
 * @typedef {object} CraftTrainingOffer
 * @property {string} recipeId
 * @property {string} nameKey
 * @property {string} descriptionKey
 * @property {number} price
 * @property {CraftRequirements} [requirements]
 * @property {{ itemId: string, qty: number, icon?: string, iconImage?: string } | null} [output]
 * @property {boolean} known
 * @property {boolean} canBuy
 * @property {string} [error]
 */

/**
 * @typedef {object} CraftActiveJob
 * @property {string} recipeId
 * @property {string} nameKey
 * @property {boolean} ready
 * @property {string} startedAt
 * @property {string} finishesAt
 * @property {{ itemId: string, qty: number }} output
 */

/**
 * @typedef {object} CraftUpgradeResource
 * @property {string} itemId
 * @property {number} need
 * @property {number} have
 */

/**
 * @typedef {object} CraftUpgradeOption
 * @property {string} stat
 * @property {string} [variant]
 * @property {number} level
 * @property {number} maxLevel
 * @property {number} price
 * @property {number} perLevel
 * @property {string} unit
 * @property {string} [titleKey]
 * @property {string} [partKey]
 * @property {string} [part]
 * @property {number} [order]
 * @property {CraftUpgradeResource[]} [resources]
 */

/**
 * @typedef {object} CraftInventoryRow
 * @property {number} inventoryId
 * @property {string} itemId
 * @property {number} qty
 * @property {CraftItemDef} [item]
 * @property {string | null} [equippedSlot]
 * @property {CraftUpgradeOption[]} [upgradeOptions]
 * @property {{ slot: number, material: string | null, zone: string | null, code: number, physical: number, energy: number, radiation: number, poisonResist: number }[]} [armorPlates]
 * @property {{ slot: number, price: number, resources: CraftUpgradeResource[], canUpgrade: boolean }[]} [armorPlateCosts]
 */

/**
 * @typedef {object} CraftCharacter
 * @property {number} money
 * @property {string} [location_id]
 */

/**
 * @typedef {object} CraftOptions
 * @property {() => void} [onBack]
 * @property {() => void} [onInventory]
 * @property {(character: any) => void} [onCharacterUpdated]
 * @property {string} [titleKey]
 * @property {{ tab?: string, filter?: string, levelDesc?: boolean, expandedRecipeId?: string }} [initialState]
 * @property {(patch: { tab?: string, filter?: string, levelDesc?: boolean, expandedRecipeId?: string | null }) => void} [onStateChange]
 */

/**
 * @typedef {object} CraftArmorGroup
 * @property {string} setId
 * @property {CraftArmorSet | null} set
 * @property {CraftRecipe[]} recipes
 */

/**
 * @typedef {object} CraftLevelGroup
 * @property {number} level
 * @property {CraftRecipe[]} recipes
 */

/** @type {Record<string, string>} */
const ITEM_ICONS = {
  bandage: '🩹',
  chemicals: '🧪',
  medkit: '🩹',
  scrap_metal: '⚙️',
  polymer: '🧬',
  wood: '🪵',
  sulfur: '🟡',
  bone_pistol: '🦴',
  pipe_carbine: '🔫',
  scrap_hand_cannon: '💥',
  bone_sniper: '🎯',
  ammo_light: '🔸',
  electronics: '🔌',
  energy_cell: '🔋',
  rat_pelt: '🐀',
  leather_jacket: '🧥',
  thread: '🧵',
  rope: '🪢',
  duffel_bag: '🎒',
  canvas_backpack: '🎒',
  tactical_backpack: '🎒',
  assault_backpack: '🎒',
};

const CRAFT_ERRORS = new Set([
  'not_in_city',
  'level',
  'missing_ingredients',
  'profession',
  'cooking',
  'not_known',
  'job_in_progress',
  'not_ready',
  'no_job',
  'not_found',
  'no_character',
  'inventory_full',
  'needs_backpack',
  // v0.26: workshop training (recipe purchase) errors.
  'already_known',
  'not_enough_money',
]);

/**
 * @param {number} ms
 * @returns {string}
 */
// v0.70: the craft menu is branch-first. There is no "all" branch: the player
// picks a discipline and sees its banner art, recipes and filters. Each branch
// owns a 96x96 icon and an animated backdrop from the existing game art.
/**
 * @typedef {object} CraftWorker
 * @property {string} clip
 * @property {string} left
 * @property {string} bottom
 * @property {number} scale
 * @property {boolean} [mirror]
 */
/**
 * @typedef {object} CraftBranch
 * @property {string} icon
 * @property {string} [animIcon]
 * @property {string} art
 * @property {string} labelKey
 * @property {string} descKey
 * @property {CraftWorker[]} workers
 */
// Art 47/51: each branch owns a drawn backdrop and a 4-frame craftsperson clip.
// `animIcon` cycles the animated section icon (art 51) on the banner.
/** @type {Record<string, CraftBranch>} */
const CRAFT_BRANCHES = {
  weapon: {
    icon: '/assets/craft/branch_weapon.png',
    art: '/assets/craft/branch_bg_armory.png',
    labelKey: 'ui.craft.branch.weapon',
    descKey: 'ui.craft.branch.weapon_desc',
    workers: [
      { clip: 'gunsmith', left: '76%', bottom: '0', scale: 1.12 },
    ],
  },
  launcher: {
    icon: '/assets/craft/branch_launcher.png',
    art: '/assets/craft/branch_bg_armory.png',
    labelKey: 'ui.craft.branch.launcher',
    descKey: 'ui.craft.branch.launcher_desc',
    workers: [
      { clip: 'gunsmith', left: '74%', bottom: '0', scale: 1.12 },
    ],
  },
  armor: {
    icon: '/assets/craft/branch_armor.png',
    art: '/assets/craft/branch_bg_workshop.png',
    labelKey: 'ui.craft.branch.armor',
    descKey: 'ui.craft.branch.armor_desc',
    workers: [
      { clip: 'armorer', left: '74%', bottom: '0', scale: 1.12 },
    ],
  },
  ammo: {
    icon: '/assets/craft/branch_ammo.png',
    art: '/assets/craft/branch_bg_forge.png',
    labelKey: 'ui.craft.branch.ammo',
    descKey: 'ui.craft.branch.ammo_desc',
    workers: [
      { clip: 'smith', left: '74%', bottom: '0', scale: 1.12 },
    ],
  },
  backpack: {
    icon: '/assets/craft/branch_backpack.png',
    art: '/assets/craft/branch_bg_workshop.png',
    labelKey: 'ui.craft.branch.backpack',
    descKey: 'ui.craft.branch.backpack_desc',
    workers: [
      { clip: 'armorer', left: '74%', bottom: '0', scale: 1.12 },
    ],
  },
  food: {
    icon: '/assets/craft/branch_food.png',
    animIcon: 'cooking',
    art: '/assets/craft/branch_bg_kitchen.png',
    labelKey: 'ui.craft.branch.food',
    descKey: 'ui.craft.branch.food_desc',
    workers: [
      { clip: 'cook', left: '74%', bottom: '0', scale: 1.12 },
    ],
  },
  items: {
    icon: '/assets/craft/branch_items.png',
    animIcon: 'craft',
    art: '/assets/craft/branch_bg_workshop.png',
    labelKey: 'ui.craft.branch.items',
    descKey: 'ui.craft.branch.items_desc',
    workers: [
      { clip: 'armorer', left: '74%', bottom: '0', scale: 1.12 },
    ],
  },
};
const CRAFT_BRANCH_ORDER = [
  'weapon', 'launcher', 'armor', 'ammo', 'backpack', 'food', 'items',
];

/**
 * @param {CraftItemDef | null | undefined} item
 * @returns {string}
 */
function craftBranchOf(item) {
  if (item?.tags?.includes('food') || item?.tags?.includes('ingredient')) return 'food';
  return itemCategory(item);
}

/**
 * @param {Record<string, number> | undefined} stats
 * @returns {string}
 */
function foodStatsTextLocal(stats) {
  if (!stats) return '';
  return Object.entries(stats)
    .filter(([, value]) => typeof value === 'number' && value !== 0)
    .map(([key, value]) => `${t(`ui.stat.${key}`)} ${value > 0 ? '+' : ''}${value}`)
    .join(', ');
}

/**
 * @param {number} ms
 * @returns {string}
 */
function formatDuration(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * @param {string} itemId
 * @returns {string}
 */
function itemName(itemId) {
  return t(`item.${itemId}.name`);
}

/**
 * @param {{ error?: string } | null | undefined} recipe
 * @returns {string}
 */
function craftErrorText(recipe) {
  const code = recipe?.error;
  if (code && CRAFT_ERRORS.has(code)) return t(`ui.craft.error.${code}`);
  return t('ui.error.data');
}

/**
 * @param {string | null | undefined} code
 * @returns {string}
 */
function postErrorText(code) {
  return code && CRAFT_ERRORS.has(code)
    ? t(`ui.craft.error.${code}`)
    : t('ui.error.data');
}

const UPGRADE_ERRORS = new Set([
  'not_in_city',
  'not_found',
  'not_upgradable',
  'max_level',
  'invalid_upgrade',
  'invalid_plate',
  'variant_locked',
  'not_enough_money',
  'missing_resources',
]);

/**
 * @param {string | null | undefined} code
 * @param {any} data
 * @returns {string}
 */
function upgradeErrorText(code, data) {
  if (code === 'no_character') return t('ui.craft.error.no_character');
  if (code === 'missing_resources') {
    const resources = Object.keys(data?.missing ?? {})
      .map((itemId) => t(`item.${itemId}.name`))
      .join(', ');
    return t('ui.inventory.error.missing_resources', {
      resources: resources || t('ui.craft.upgrade.resources_unknown'),
    });
  }
  return code && UPGRADE_ERRORS.has(code)
    ? t(`ui.inventory.error.${code}`)
    : t('ui.error.data');
}

/**
 * @param {CraftUpgradeOption} option
 * @param {number} level
 * @returns {string}
 */
function formatUpgradeValue(option, level) {
  const value = Math.max(0, level) * option.perLevel;
  return option.unit === 'percent' ? `+${value}%` : `+${value}`;
}

/**
 * Resolve the slot icon, part caption and title. The server sends these per
 * option because lasers/plasma use different names for the same stat column.
 * @param {CraftUpgradeOption} option
 */
function upgradeOptionMeta(option) {
  const fallback = UPGRADE_SLOTS[option.stat];
  return {
    part: option.part ?? fallback?.part ?? 'muzzle',
    partKey:
      option.partKey ?? fallback?.partKey ?? `ui.inventory.upgrade.${option.stat}`,
    titleKey: option.titleKey ?? `ui.inventory.upgrade.${option.stat}`,
  };
}

/**
 * @param {string} src
 * @returns {HTMLImageElement}
 */
function tabIcon(src) {
  const icon = document.createElement('img');
  icon.className = 'craft-tab-icon';
  icon.src = src;
  icon.alt = '';
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

/**
 * @param {string} key
 * @returns {HTMLSpanElement}
 */
function tabLabel(key) {
  const label = document.createElement('span');
  label.className = 'craft-tab-label';
  label.textContent = t(key);
  return label;
}

/**
 * options: { onBack(), onInventory(), onCharacterUpdated(character) }
 * @param {HTMLElement} root
 * @param {CraftOptions} [options]
 */
export function renderCraft(root, options = {}) {
  const initial = options.initialState ?? {};
  const wrap = document.createElement('div');
  wrap.className = 'craft-screen';

  const head = document.createElement('div');
  head.className = 'location-head';
  const title = document.createElement('h2');
  title.className = 'location-title';
  title.textContent = t(options.titleKey ?? 'ui.craft.title');

  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const inventoryBtn = document.createElement('button');
  inventoryBtn.className = 'btn btn-secondary';
  inventoryBtn.textContent = t('ui.craft.button.inventory');
  inventoryBtn.addEventListener('click', () => options.onInventory?.());
  const backBtn = document.createElement('button');
  backBtn.className = 'btn btn-secondary';
  backBtn.textContent = t('ui.craft.button.back');
  backBtn.addEventListener('click', () => options.onBack?.());
  buttons.append(inventoryBtn, backBtn);
  head.append(title, buttons);

  const moneyEl = document.createElement('p');
  moneyEl.className = 'location-meta';
  moneyEl.title = t('ui.character.money_tooltip');

  // v1.99.1: floating "+N XP" tick after a craft, mirroring the shop money
  // chip — the player must see that the action paid experience.
  /** @param {number} amount @param {{ levelUp?: boolean, newLevel?: number }} [info] */
  function showXpTick(amount, info = {}) {
    if (!amount) return;
    const chip = document.createElement('span');
    chip.className = 'craft-xp-delta';
    chip.textContent = `+${amount} XP`;
    moneyEl.append(' ', chip);
    if (info.levelUp) {
      const levelChip = document.createElement('span');
      levelChip.className = 'craft-xp-delta craft-xp-levelup';
      levelChip.textContent = t('ui.craft.xp_levelup', { level: info.newLevel ?? '' });
      moneyEl.append(' ', levelChip);
    }
    window.setTimeout(() => chip.remove(), 2000);
    moneyEl.querySelectorAll('.craft-xp-levelup').forEach((el) => {
      window.setTimeout(() => el.remove(), 3500);
    });
  }

  const cityError = document.createElement('p');
  cityError.className = 'craft-error';
  cityError.hidden = true;

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';
  const messageEl = document.createElement('p');
  messageEl.className = 'location-action-message';

  const tabsEl = document.createElement('div');
  tabsEl.className = 'craft-tabs';
  tabsEl.setAttribute('role', 'tablist');
  const craftTabBtn = document.createElement('button');
  craftTabBtn.className = 'craft-tab craft-tab-craft';
  craftTabBtn.type = 'button';
  craftTabBtn.append(
    tabIcon('/assets/icons/ui/craft_tab_craft.png'),
    tabLabel('ui.craft.tab.craft'),
  );
  craftTabBtn.addEventListener('click', () => setActiveTab('craft'));
  const upgradeTabBtn = document.createElement('button');
  upgradeTabBtn.className = 'craft-tab craft-tab-upgrades';
  upgradeTabBtn.type = 'button';
  upgradeTabBtn.append(
    tabIcon('/assets/icons/ui/craft_tab_upgrades.png'),
    tabLabel('ui.craft.tab.upgrades'),
  );
  upgradeTabBtn.addEventListener('click', () => setActiveTab('upgrades'));
  // v0.26: recipe learning moved from the NPC dialog into its own tab.
  const trainingTabBtn = document.createElement('button');
  trainingTabBtn.className = 'craft-tab craft-tab-training';
  trainingTabBtn.type = 'button';
  trainingTabBtn.append(
    tabIcon('/assets/icons/ui/craft_tab_training.png'),
    tabLabel('ui.craft.tab.training'),
  );
  trainingTabBtn.addEventListener('click', () => setActiveTab('training'));
  tabsEl.append(craftTabBtn, upgradeTabBtn, trainingTabBtn);

  const list = document.createElement('div');
  list.className = 'craft-recipes';

  wrap.append(head, tabsEl, moneyEl, cityError, errorEl, messageEl, list);
  root.replaceChildren(wrap);

  // One tooltip element per screen; list-level delegation keeps the rebuilt
  // cards free of per-row listeners.
  list.addEventListener('pointerover', (event) => {
    const host = /** @type {HTMLElement | null} */ (
      event.target instanceof Element
        ? event.target.closest('[data-set-id]')
        : null
    );
    if (host) showSetTooltip(host);
  });
  list.addEventListener('pointerout', (event) => {
    const host = event.target instanceof Element
      ? event.target.closest('[data-set-id]')
      : null;
    const next = event.relatedTarget instanceof Element
      ? event.relatedTarget.closest('[data-set-id]')
      : null;
    if (!next || next !== host) hideSetTooltip();
  });
  list.addEventListener('focusin', (event) => {
    const host = /** @type {HTMLElement | null} */ (
      event.target instanceof Element
        ? event.target.closest('[data-set-id]')
        : null
    );
    if (host) showSetTooltip(host);
  });
  list.addEventListener('focusout', () => hideSetTooltip());

  /** @type {CraftRecipe[]} */
  let recipes = [];
  /** @type {CraftCharacter | null} */
  let character = null;
  /** @type {CraftInventoryRow[]} */
  let inventory = [];
  let inCity = true;
  let busy = false;
  /** @type {CraftActiveJob | null} */
  let activeJob = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let jobTimer = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let workerTimer = null;
  let notice = '';
  let activeTab = initial.tab === 'upgrades'
    ? 'upgrades'
    : initial.tab === 'training'
      ? 'training'
      : 'craft';
  // v0.26: workshop training catalog (recipes for sale).
  /** @type {CraftTrainingOffer[]} */
  let training = [];
  // v0.87: compact training browser state (search + known/unknown filter).
  let trainingSearch = '';
  let trainingFilter = 'all';
  // v0.70: cooking skill summary (skill growth + next unlock).
  /** @type {any} */
  let cooking = null;
  let activeFilter = typeof initial.filter === 'string' ? initial.filter : 'weapon';
  // v0.8: recipe sort is category-first, then level; the button flips the
  // level direction so high-tier recipes can be reached without scrolling.
  let levelDesc = Boolean(initial.levelDesc);
  // recipeId -> { ok: true, itemId, qty } | { ok: false, error }
  /** @type {Map<string, CraftResult>} */
  const results = new Map();
  // v1.88: the batch size typed into an expanded instant recipe (absent = 1).
  /** @type {Map<string, number>} */
  const batchQty = new Map();
  // v0.4/v0.6: full item definitions shipped with GET /api/craft, so ingredient
  // slots use real sprites and the output panel can show level, damage and armour.
  /** @type {Map<string, CraftItemDef>} */
  const itemDefs = new Map();

  /** Wearing level of a set: lowest requirements.level among its five parts. */
  /**
   * @param {CraftArmorSet | null | undefined} set
   * @returns {number}
   */
  function setRequiredLevel(set) {
    const levels = (set?.items ?? [])
      .map((itemId) => itemDefs.get(itemId)?.requirements?.level)
      .filter((level) => typeof level === 'number' && Number.isFinite(level));
    return levels.length > 0
      ? Math.min(.../** @type {number[]} */ (levels))
      : (set?.level ?? 0);
  }
  // v0.9: armor set catalog (class tier table + named sets) for grouping and
  // the 3/4/5-piece preview tooltip.
  /** @type {Record<string, CraftSetTier[]> | null} */
  let armorTiers = null;
  /** @type {Map<string, CraftArmorSet>} */
  const armorSetsById = new Map();
  // v0.9: recipes are compact by default; only one is expanded at a time.
  let expandedRecipeId = typeof initial.expandedRecipeId === 'string'
    ? initial.expandedRecipeId
    : null;
  // v0.75: the weapon whose attachment schematic is open in the upgrades tab.
  /** @type {number | null} */
  let selectedUpgradeId = null;

  function persistView() {
    options.onStateChange?.({
      tab: activeTab,
      filter: activeFilter,
      levelDesc,
      expandedRecipeId,
    });
  }

  /**
   * @param {string} itemId
   * @returns {number}
   */
  function countItem(itemId) {
    return inventory
      .filter((row) => row.itemId === itemId)
      .reduce((sum, row) => sum + row.qty, 0);
  }

  /**
   * @param {string} itemId
   * @returns {CraftItemDef}
   */
  function itemDef(itemId) {
    return itemDefs.get(itemId) ?? { icon: ITEM_ICONS[itemId] ?? '❓' };
  }

  /**
   * @param {CraftRecipe} recipe
   * @returns {CraftItemDef}
   */
  function outputItem(recipe) {
    return itemDef(recipe.output.itemId);
  }

  // The expanded blueprint shows the produced item as a pen sketch on the same
  // squared paper as the recipe scroll. Unknown/test outputs fall back to the
  // regular item icon.
  /**
   * @param {CraftItemDef} item
   * @param {string} itemId
   * @returns {HTMLElement}
   */
  function outputSketchIcon(item, itemId) {
    const className = 'craft-output-icon craft-output-sketch item-icon';
    if (!item?.iconImage || !itemId) return itemIcon(item, '❓', className);
    return spriteIcon(
      [`/assets/icons/sketches/${itemId}.png`, item.iconImage],
      item.icon ?? '❓',
      className,
    );
  }

  /**
   * @param {CraftRecipe} recipe
   * @returns {string}
   */
  function outputCategory(recipe) {
    return itemCategory(outputItem(recipe));
  }

  function availableBranches() {
    const available = new Set();
    for (const recipe of recipes) available.add(craftBranchOf(outputItem(recipe)));
    return available;
  }

  /** @type {Record<string, number>} */
  const CATEGORY_ORDER = { weapon: 0, armor: 1, ammo: 2, items: 3 };

  function sortedRecipes() {
    return recipes
      .filter((recipe) => craftBranchOf(outputItem(recipe)) === activeFilter)
      .sort((a, b) => {
        const categoryA = CATEGORY_ORDER[outputCategory(a)] ?? 9;
        const categoryB = CATEGORY_ORDER[outputCategory(b)] ?? 9;
        if (categoryA !== categoryB) return categoryA - categoryB;
        const levelA = outputItem(a).level ?? 0;
        const levelB = outputItem(b).level ?? 0;
        if (levelA !== levelB) return levelDesc ? levelB - levelA : levelA - levelB;
        return itemName(a.output.itemId).localeCompare(itemName(b.output.itemId));
      });
  }

  /** @type {Record<string, number>} */
  const ARMOR_SLOT_ORDER = { head: 0, torso: 1, jacket: 2, legs: 3, boots: 4 };
  /** @type {Record<string, number>} */
  const ARMOR_CLASS_ORDER = { light: 0, medium: 1, heavy: 2 };

  // Armor is browsed by set: light → medium → heavy, then level and name.
  // Recipes without a set land in a separate "other armor" group.
  function groupedArmorRecipes() {
    /** @type {Map<string, CraftArmorGroup>} */
    const groups = new Map();
    for (const recipe of recipes) {
      const item = outputItem(recipe);
      if (craftBranchOf(item) !== 'armor') continue;
      const setId = item.setId ?? '';
      const set = setId ? armorSetsById.get(setId) : null;
      const group =
        groups.get(setId) ??
        /** @type {CraftArmorGroup} */ ({ setId, set, recipes: [] });
      group.recipes.push(recipe);
      groups.set(setId, group);
    }
    const result = [...groups.values()];
    for (const group of result) {
      group.recipes.sort((a, b) => {
        const slotA = ARMOR_SLOT_ORDER[outputItem(a).slot ?? ''] ?? 9;
        const slotB = ARMOR_SLOT_ORDER[outputItem(b).slot ?? ''] ?? 9;
        if (slotA !== slotB) return slotA - slotB;
        return itemName(a.output.itemId).localeCompare(itemName(b.output.itemId));
      });
    }
    result.sort((a, b) => {
      if (!a.set) return 1;
      if (!b.set) return -1;
      const classA = ARMOR_CLASS_ORDER[a.set.weightClass] ?? 9;
      const classB = ARMOR_CLASS_ORDER[b.set.weightClass] ?? 9;
      if (classA !== classB) return classA - classB;
      if (a.set.level !== b.set.level) {
        return levelDesc ? b.set.level - a.set.level : a.set.level - b.set.level;
      }
      return t(a.set.nameKey).localeCompare(t(b.set.nameKey));
    });
    return result;
  }

  /** @type {HTMLElement | null} */
  let setTooltip = null;

  function ensureSetTooltip() {
    if (setTooltip) return setTooltip;
    setTooltip = document.createElement('div');
    setTooltip.className = 'craft-set-tooltip';
    setTooltip.setAttribute('role', 'tooltip');
    setTooltip.hidden = true;
    wrap.append(setTooltip);
    return setTooltip;
  }

  /** @param {HTMLElement | null} host */
  function showSetTooltip(host) {
    const setId = host?.dataset?.setId;
    const set = setId ? armorSetsById.get(setId) : null;
    if (!set || !host) return;
    const tooltip = ensureSetTooltip();
    const title = document.createElement('div');
    title.className = 'craft-set-tooltip-title';
    title.textContent = t(set.nameKey);
    const meta = document.createElement('div');
    meta.className = 'craft-set-tooltip-meta';
    meta.textContent = `${t(`ui.armor.class.${set.weightClass}`)} · ${t('ui.craft.armor_level', {
      level: setRequiredLevel(set),
    })}`;
    const equippedPieces = equippedSetCount(set.id);
    const equipped = document.createElement('div');
    equipped.className = 'craft-set-tooltip-equipped';
    equipped.textContent = t('ui.craft.set_bonus.equipped', {
      have: equippedPieces,
      total: 5,
    });
    const bonusTitle = document.createElement('div');
    bonusTitle.className = 'craft-set-tooltip-title';
    bonusTitle.textContent = t('ui.craft.set_bonus.title');
    tooltip.replaceChildren(title, meta, equipped, bonusTitle);
    for (const entry of setTierEntries(
      set,
      { tiers: armorTiers ?? undefined },
      equippedPieces,
    )) {
      const row = document.createElement('div');
      row.className = `craft-set-tooltip-tier set-tier-${entry.active ? 'active' : 'inactive'}`;
      row.textContent = entry.text;
      tooltip.append(row);
    }
    const hint = document.createElement('div');
    hint.className = 'craft-set-tooltip-hint';
    hint.textContent = t('ui.craft.set_bonus.quality_hint');
    tooltip.append(hint);
    tooltip.hidden = false;

    const rect = host.getBoundingClientRect();
    const width = tooltip.offsetWidth || 280;
    const height = tooltip.offsetHeight || 140;
    let left = rect.left + rect.width / 2 - width / 2;
    let top = rect.top - height - 10;
    if (top < 8) top = rect.bottom + 10;
    left = Math.min(Math.max(8, left), window.innerWidth - width - 8);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  function hideSetTooltip() {
    if (setTooltip) setTooltip.hidden = true;
  }

  /**
   * @param {CraftItemDef | null | undefined} item
   * @returns {string}
   */
  function outputTypeText(item) {
    if (item?.type === 'weapon') {
      const key = `ui.weapon_category.${item.weaponCategory}`;
      const label = t(key);
      return label === key ? t('ui.filter.weapon') : label;
    }
    if (item?.type === 'armor') {
      const slot = item.slot ? ` · ${t(`ui.inventory.slot.${item.slot}`)}` : '';
      return `${t('ui.filter.armor')}${slot}`;
    }
    if (item?.type === 'ammo') return t('ui.craft.type.ammo');
    if (item?.type === 'throwable') return t('ui.craft.type.throwable');
    if (item?.type === 'consumable') return t('ui.craft.type.consumable');
    if (item?.type === 'misc') return t('ui.craft.type.misc');
    return t('ui.filter.items');
  }

  /**
   * @param {CraftItemDef | null | undefined} item
   * @returns {string}
   */
  function outputLevelKey(item) {
    if (item?.type === 'weapon') return 'ui.craft.weapon_level';
    if (item?.type === 'armor') return 'ui.craft.armor_level';
    return 'ui.craft.item_level';
  }

  // Armour class (light/medium/heavy) lives on the set, not on the item row, so
  // a piece can only be labelled when it belongs to a set. Uniques show no chip.
  /**
   * @param {CraftItemDef | null | undefined} item
   * @returns {string | null}
   */
  function armorClassOf(item) {
    const set = item?.setId ? armorSetsById.get(item.setId) : null;
    return set?.weightClass ?? null;
  }

  /**
   * @param {CraftItemDef | null | undefined} item
   * @returns {string[]}
   */
  function outputStatTexts(item) {
    /** @type {string[]} */
    const stats = [];
    if (item?.type === 'weapon' || item?.type === 'throwable') {
      if (item.damage) {
        stats.push(t('ui.item.damage', { min: item.damage.min, max: item.damage.max }));
      }
      if ((item.burst ?? 1) > 1) stats.push(t('ui.item.burst', { n: item.burst ?? 0 }));
      if (item.range) stats.push(t('ui.item.range', { n: item.range }));
      if (item.pen !== undefined) {
        stats.push(t('ui.inventory.detail.pen', { pen: item.pen }));
      }
      if (item.apCost) stats.push(t('ui.item.ap', { n: item.apCost }));
      if (item.ammoType) {
        stats.push(
          t('ui.inventory.detail.ammo', { ammo: t(`item.ammo_${item.ammoType}.name`) }),
        );
      }
      if (item.charges !== undefined) {
        stats.push(t('ui.craft.charges', { n: item.charges }));
      }
    }
    if (item?.type === 'armor' && item.armor) {
      if (item.setId) {
        stats.push(t('ui.craft.set', { name: t(`armor_set.${item.setId}.name`) }));
      }
    }
    if (item?.type === 'ammo') {
      if (item.ammoType) {
        stats.push(t('ui.craft.ammo_type', { ammo: t(`item.ammo_${item.ammoType}.name`) }));
      }
      if (item.charges !== undefined) {
        stats.push(t('ui.craft.pack', { n: item.charges }));
      }
      if (item.damageBonus) stats.push(t('ui.craft.damage_bonus', { n: item.damageBonus }));
      if (item.penBonus) stats.push(t('ui.craft.pen_bonus', { n: item.penBonus }));
    }
    if (item?.type === 'consumable' && item.effect) {
      if ((item.effect.heal ?? 0) > 0) {
        stats.push(t('ui.craft.food_heal', { hp: item.effect.heal ?? 0 }));
      }
      const food = item.effect.foodBuff;
      if (food) {
        const statsText = foodStatsTextLocal(food.stats);
        if (statsText) {
          stats.push(t('ui.craft.food_buff', {
            stats: statsText,
            minutes: Math.max(1, Math.round((food.durationSeconds ?? 60) / 60)),
          }));
        }
      }
      if (item.effect.buff?.apBonus) {
        stats.push(t('ui.craft.food_battle', {
          ap: item.effect.buff.apBonus,
          rounds: item.effect.durationRounds ?? 1,
        }));
      }
    }
    return stats;
  }

  /** @param {any} craftData */
  function rememberItemDefs(craftData) {
    for (const def of craftData?.items ?? []) {
      itemDefs.set(def.id, def);
    }
    const sets = /** @type {CraftArmorCatalog | undefined} */ (craftData?.armorSets);
    if (sets) {
      armorTiers = sets.tiers ?? null;
      armorSetsById.clear();
      for (const set of sets.sets ?? []) armorSetsById.set(set.id, set);
    }
  }

  // Equipped pieces of one set; the tier preview and the character sheet agree
  // because both count the same equipped rows.
  /**
   * @param {string} setId
   * @returns {number}
   */
  function equippedSetCount(setId) {
    return inventory.filter(
      (row) => row.equippedSlot && row.item?.setId === setId,
    ).length;
  }

  function renderMoney() {
    moneyEl.textContent = character
      ? `🪖 ${t('ui.character.money', { money: character.money })}`
      : '';
  }

  function stopJobTimer() {
    if (jobTimer) {
      clearInterval(jobTimer);
      jobTimer = null;
    }
  }

  /** @param {string} tab */
  function setActiveTab(tab) {
    if (activeTab === tab) return;
    activeTab = tab;
    notice = '';
    errorEl.textContent = '';
    persistView();
    render();
  }

  function renderTabs() {
    craftTabBtn.classList.toggle('active', activeTab === 'craft');
    upgradeTabBtn.classList.toggle('active', activeTab === 'upgrades');
    trainingTabBtn.classList.toggle('active', activeTab === 'training');
    craftTabBtn.setAttribute('aria-selected', String(activeTab === 'craft'));
    upgradeTabBtn.setAttribute('aria-selected', String(activeTab === 'upgrades'));
    trainingTabBtn.setAttribute('aria-selected', String(activeTab === 'training'));
  }

  function render() {
    stopJobTimer();
    if (workerTimer) {
      clearInterval(workerTimer);
      workerTimer = null;
    }
    renderMoney();
    renderTabs();
    // Single-column tabs: the training rows need ~530 px for their five columns,
    // so a half-width grid column (the default two-column recipe grid) squeezed
    // the title and pushed the price/button outside the row border.
    list.className =
      activeTab === 'upgrades'
        ? 'craft-recipes craft-upgrades'
        : activeTab === 'training'
          ? 'craft-recipes craft-training-list'
          : 'craft-recipes craft-levels';
    list.replaceChildren();
    messageEl.textContent = notice;

    cityError.hidden = inCity;
    if (!inCity) cityError.textContent = t('ui.craft.error.not_in_city');

    if (activeTab === 'upgrades') {
      renderUpgrades();
      return;
    }

    if (activeTab === 'training') {
      renderTraining();
      return;
    }

    // A one-use blueprint is spent as soon as a timed job starts, so the recipe
    // card disappears from GET /api/craft. Keep the active job visible on its
    // own banner; otherwise the player has no way to know where the item is or
    // how to collect it.
    const currentJob = activeJob;
    const jobRecipeMissing = currentJob
      ? !recipes.some((entry) => entry.recipeId === currentJob.recipeId)
      : false;
    if (jobRecipeMissing && currentJob) {
      const banner = document.createElement('div');
      banner.className = 'craft-job-banner';
      const jobPanel = buildJobPanel(currentJob);
      jobPanel.classList.add('craft-job-detached');
      const hint = document.createElement('p');
      hint.className = 'craft-job-hint';
      hint.textContent = t('ui.craft.job.one_shot_hint');
      banner.append(jobPanel, hint);
      list.append(banner);
    }

    if (recipes.length === 0) {
      if (jobRecipeMissing) return;
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.craft.no_recipes');
      list.append(empty);
      return;
    }

    const available = availableBranches();
    // v0.70: no "all" branch. Always select a concrete discipline; if the old
    // remembered filter is gone (or 'all'), fall back to the first available.
    if (!available.has(activeFilter)) {
      activeFilter =
        CRAFT_BRANCH_ORDER.find((id) => available.has(id)) ?? [...available][0] ?? 'weapon';
    }
    // Open the blueprint with the active timed job so its progress and claim
    // button are visible without an extra click.
    if (activeJob && expandedRecipeId === null) {
      const jobRecipeId = activeJob.recipeId;
      const jobRecipe = recipes.find((recipe) => recipe.recipeId === jobRecipeId);
      if (jobRecipe && craftBranchOf(outputItem(jobRecipe)) === activeFilter) {
        expandedRecipeId = jobRecipe.recipeId;
      }
    }
    // v0.70-fix: the static branch art sits at the very top, flush to the
    // screen edges, with animated workers placed on it.
    if (available.has(activeFilter)) {
      list.append(buildBranchBanner(activeFilter));
      startBranchWorkers();
    }
    list.append(buildBranchNav(available));
    if (activeFilter === 'food' && cooking) list.append(buildCookingPanel());
    const sortBar = document.createElement('div');
    sortBar.className = 'craft-sort-bar';
    const sortBtn = document.createElement('button');
    sortBtn.type = 'button';
    sortBtn.className = 'btn btn-secondary craft-sort-btn';
    sortBtn.textContent = t(levelDesc ? 'ui.craft.sort.level_desc' : 'ui.craft.sort.level');
    sortBtn.title = t('ui.craft.sort.hint');
    sortBtn.addEventListener('click', () => {
      levelDesc = !levelDesc;
      persistView();
      render();
    });
    sortBar.append(sortBtn);
    list.append(sortBar);
    if (activeFilter === 'weapon' && !available.has('weapon')) {
      const hint = document.createElement('p');
      hint.className = 'location-meta craft-weapon-hint';
      hint.textContent = t('ui.craft.weapon_hint');
      list.append(hint);
    }

    const shown = sortedRecipes();
    if (shown.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.filter.empty');
      list.append(empty);
      return;
    }

    if (activeFilter === 'armor') {
      for (const group of groupedArmorRecipes()) list.append(buildSetGroup(group));
      return;
    }
    for (const group of levelGroups(shown)) list.append(buildLevelGroup(group));
  }

  /**
   * Branch selector: one card per available craft discipline with an animated
   * backdrop and its own icon. No universal "all" card.
   * @param {Set<string>} available
   * @returns {HTMLElement}
   */
  function buildBranchNav(available) {
    const nav = document.createElement('nav');
    nav.className = 'craft-branches';
    nav.setAttribute('aria-label', t('ui.craft.branch_mastery', { branch: '' }).trim());
    for (const branchId of CRAFT_BRANCH_ORDER) {
      if (!available.has(branchId)) continue;
      const branch = CRAFT_BRANCHES[branchId];
      if (!branch) continue;
      const count = recipes.filter(
        (recipe) => craftBranchOf(outputItem(recipe)) === branchId,
      ).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `craft-branch-card${branchId === activeFilter ? ' active' : ''}`;
      btn.dataset.branch = branchId;
      btn.style.setProperty('--branch-art', `url('${branch.art}')`);
      btn.setAttribute('aria-pressed', String(branchId === activeFilter));
      const art = document.createElement('span');
      art.className = 'craft-branch-card-art';
      art.setAttribute('aria-hidden', 'true');
      const icon = document.createElement('img');
      icon.className = 'craft-branch-card-icon';
      icon.src = branch.icon;
      icon.alt = '';
      icon.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'craft-branch-card-label';
      label.textContent = t(branch.labelKey);
      const countEl = document.createElement('span');
      countEl.className = 'craft-branch-card-count';
      countEl.textContent = String(count);
      btn.append(art, icon, label, countEl);
      btn.addEventListener('click', () => {
        if (activeFilter === branchId) return;
        activeFilter = branchId;
        expandedRecipeId = null;
        persistView();
        render();
      });
      nav.append(btn);
    }
    return nav;
  }

  /**
   * Wide animated art banner for the selected craft branch.
   * @param {string} branchId
   * @returns {HTMLElement}
   */
  function buildBranchBanner(branchId) {
    const branch = CRAFT_BRANCHES[branchId];
    const banner = document.createElement('section');
    banner.className = 'craft-branch-banner';
    banner.dataset.branch = branchId;
    if (branch) {
      banner.style.setProperty('--branch-art', `url('${branch.art}')`);
      const art = document.createElement('div');
      art.className = 'craft-branch-banner-art';
      art.setAttribute('aria-hidden', 'true');
      const iconWrap = document.createElement('div');
      iconWrap.className = 'craft-branch-banner-icon-wrap';
      const icon = document.createElement('img');
      icon.className = 'craft-branch-banner-icon';
      icon.src = branch.icon;
      icon.alt = '';
      if (branch.animIcon) {
        icon.dataset.animClip = branch.animIcon;
        icon.dataset.frame = '0';
      }
      iconWrap.append(icon);
      const text = document.createElement('div');
      text.className = 'craft-branch-banner-text';
      const title = document.createElement('h3');
      title.className = 'craft-branch-banner-title';
      title.textContent = t(branch.labelKey);
      const desc = document.createElement('p');
      desc.className = 'craft-branch-banner-desc';
      desc.textContent = t(branch.descKey);
      const mastery = document.createElement('span');
      mastery.className = 'craft-branch-banner-mastery';
      mastery.textContent = t('ui.craft.branch_mastery', {
        branch: t(branch.labelKey),
      });
      text.append(title, desc, mastery);
      banner.append(art, iconWrap, text);
      const people = document.createElement('div');
      people.className = 'craft-branch-people';
      people.setAttribute('aria-hidden', 'true');
      for (const [index, worker] of (branch.workers ?? []).entries()) {
        const wrap = document.createElement('div');
        wrap.className = 'craft-branch-worker-wrap';
        wrap.style.left = worker.left;
        wrap.style.bottom = worker.bottom;
        wrap.style.setProperty('--worker-scale', String(worker.scale ?? 1));
        wrap.style.setProperty('--flip', worker.mirror ? '-1' : '1');
        const img = document.createElement('img');
        img.className = 'craft-branch-worker';
        img.dataset.workerIndex = String(index);
        img.dataset.clip = worker.clip;
        img.dataset.frame = '0';
        img.alt = '';
        img.src = `/assets/craft/workers/${worker.clip}_1.png`;
        const badge = document.createElement('img');
        badge.className = 'craft-branch-worker-badge';
        badge.src = branch.icon;
        badge.alt = '';
        wrap.append(img, badge);
        people.append(wrap);
      }
      if (people.childElementCount > 0) banner.append(people);
    }
    return banner;
  }

  // Loops the 4-frame craftsperson clips and animated section icons on the
  // static branch backdrop. One shared timer updates every placed image.
  function startBranchWorkers() {
    if (workerTimer) {
      clearInterval(workerTimer);
      workerTimer = null;
    }
    /** @type {Array<{ img: HTMLImageElement, clip: string, last: number }>} */
    const workers = [];
    for (const img of list.querySelectorAll('.craft-branch-worker')) {
      if (!(img instanceof HTMLImageElement)) continue;
      workers.push({ img, clip: img.dataset.clip ?? 'smith', last: -1 });
    }
    /** @type {Array<{ img: HTMLImageElement, clip: string, last: number }>} */
    const animIcons = [];
    for (const img of list.querySelectorAll('.craft-branch-banner-icon[data-anim-clip]')) {
      if (!(img instanceof HTMLImageElement)) continue;
      animIcons.push({ img, clip: img.dataset.animClip ?? 'cooking', last: -1 });
    }
    if (workers.length === 0 && animIcons.length === 0) return;
    // Craftspeople animate slowly (3 fps) so the 4-frame loop reads as work;
    // the small section icons keep a livelier 6 fps.
    const workerFps = 3;
    const iconFps = 6;
    const started = Date.now();
    const tick = () => {
      if (!list.isConnected) {
        if (workerTimer) clearInterval(workerTimer);
        workerTimer = null;
        return;
      }
      const elapsed = Date.now() - started;
      const workerFrame = Math.floor((elapsed * workerFps) / 1000) % 4;
      const iconFrame = Math.floor((elapsed * iconFps) / 1000) % 4;
      for (const worker of workers) {
        if (workerFrame === worker.last) continue;
        worker.last = workerFrame;
        worker.img.dataset.frame = String(workerFrame);
        worker.img.src = `/assets/craft/workers/${worker.clip}_${workerFrame + 1}.png`;
      }
      for (const icon of animIcons) {
        if (iconFrame === icon.last) continue;
        icon.last = iconFrame;
        icon.img.dataset.frame = String(iconFrame);
        icon.img.src = `/assets/icons/ui/anim/${icon.clip}_${iconFrame}.png`;
      }
    };
    tick();
    workerTimer = setInterval(tick, 100);
  }

  /**
   * Cooking skill card: rank, progress bar, growth time and next unlock.
   * @returns {HTMLElement}
   */
  function buildCookingPanel() {
    const panel = document.createElement('section');
    panel.className = 'craft-cooking-panel';
    const title = document.createElement('h3');
    title.className = 'craft-cooking-title';
    const titleIcon = document.createElement('img');
    titleIcon.className = 'craft-cooking-title-icon';
    titleIcon.src = '/assets/icons/buffs/buff_food.png';
    titleIcon.alt = '';
    title.append(titleIcon, document.createTextNode(t('ui.craft.cooking.title')));
    const level = document.createElement('span');
    level.className = 'craft-cooking-level';
    level.textContent = t('ui.craft.cooking.level', { level: cooking.level ?? 1 });
    const head = document.createElement('div');
    head.className = 'craft-cooking-head';
    head.append(title, level);
    const track = document.createElement('div');
    track.className = 'craft-cooking-track';
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(cooking.cap ?? 10));
    track.setAttribute('aria-valuenow', String(cooking.value ?? 0));
    const fill = document.createElement('span');
    fill.className = 'craft-cooking-fill';
    fill.style.width = `${Math.max(0, Math.min(100, cooking.percent ?? 0))}%`;
    track.append(fill);
    const progress = document.createElement('p');
    progress.className = 'craft-cooking-progress';
    progress.textContent = t('ui.craft.cooking.progress', {
      value: cooking.value ?? 0,
      cap: cooking.cap ?? 10,
    });
    const meta = document.createElement('p');
    meta.className = 'craft-cooking-meta';
    meta.textContent = cooking.maxed
      ? t('ui.skill.max')
      : t('ui.skill.uses.cooking', {
          uses: cooking.uses ?? 0,
          need: cooking.need ?? 1,
        });
    const next = document.createElement('p');
    next.className = 'craft-cooking-next';
    next.textContent = cooking.nextRecipe
      ? t('ui.craft.cooking.next', {
          name: t(cooking.nextRecipe.nameKey),
          level: cooking.nextRecipe.requiredLevel,
        })
      : t('ui.craft.cooking.all_learned');
    const hint = document.createElement('p');
    hint.className = 'craft-cooking-hint';
    hint.textContent = t('ui.craft.cooking.unlock_hint');
    panel.append(head, track, progress, meta, next, hint);
    return panel;
  }

  function renderUpgrades() {
    const hint = document.createElement('p');
    hint.className = 'location-meta upgrade-hint';
    hint.textContent = t('ui.craft.upgrade.hint');
    list.append(hint);

    const weapons = inventory.filter(
      (entry) =>
        (entry.item?.type === 'weapon' && entry.upgradeOptions?.length) ||
        (entry.item?.type === 'armor' &&
          entry.item?.slot === 'torso' &&
          Array.isArray(entry.armorPlates)),
    );
    if (weapons.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.craft.upgrade.no_weapons');
      list.append(empty);
      return;
    }

    const selected = weapons.find(
      (entry) => entry.inventoryId === selectedUpgradeId,
    ) ?? weapons[0];
    selectedUpgradeId = selected.inventoryId;

    const picker = document.createElement('div');
    picker.className = 'upgrade-weapon-list';
    for (const entry of weapons) {
      picker.append(buildUpgradeWeaponPick(entry, entry.inventoryId === selected.inventoryId));
    }
    list.append(picker);
    list.append(buildUpgradeSchematic(selected));
  }

  /**
   * @param {CraftInventoryRow} entry
   * @param {boolean} active
   * @returns {HTMLElement}
   */
  function buildUpgradeWeaponPick(entry, active) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `upgrade-weapon-pick${active ? ' active' : ''}`;
    button.dataset.inventoryId = String(entry.inventoryId);
    button.setAttribute('aria-pressed', String(active));
    const icon = itemIcon(entry.item, '❓', 'upgrade-weapon-pick-icon item-icon');
    const name = document.createElement('span');
    name.className = 'upgrade-weapon-pick-name';
    name.textContent = t(entry.item?.nameKey ?? '');
    button.append(icon, name);
    button.addEventListener('click', () => {
      selectedUpgradeId = entry.inventoryId;
      render();
    });
    return button;
  }

  /**
   * @param {CraftInventoryRow} entry
   * @returns {HTMLElement}
   */
  function buildUpgradeSchematic(entry) {
    if (entry.item?.type === 'armor') return buildArmorPlateSchematic(entry);
    const card = document.createElement('div');
    card.className = 'craft-card upgrade-card';
    card.dataset.inventoryId = String(entry.inventoryId);

    const schematic = document.createElement('div');
    schematic.className = 'upgrade-schematic';

    const figure = document.createElement('div');
    figure.className = 'upgrade-schematic-weapon';
    const icon = itemIcon(entry.item, '❓', 'upgrade-schematic-icon item-icon');
    const name = document.createElement('h3');
    name.className = 'craft-card-name upgrade-schematic-name';
    name.textContent = t(entry.item?.nameKey ?? '');
    const caption = document.createElement('p');
    caption.className = 'upgrade-schematic-caption';
    caption.textContent = t('ui.craft.upgrade.schematic');
    figure.append(icon, name, caption);

    const options = [...(entry.upgradeOptions ?? [])].sort((a, b) => {
      if (typeof a.order === 'number' && typeof b.order === 'number') {
        return a.order - b.order;
      }
      return (
        UPGRADE_SLOT_ORDER.indexOf(a.stat) - UPGRADE_SLOT_ORDER.indexOf(b.stat)
      );
    });
    const slots = document.createElement('div');
    slots.className = 'upgrade-slots';
    for (const option of options) slots.append(buildUpgradeSlot(entry, option));
    schematic.append(figure, slots);
    card.append(schematic);
    return card;
  }

  /**
   * @param {CraftInventoryRow} entry
   */
  function buildArmorPlateSchematic(entry) {
    const card = document.createElement('div');
    card.className = 'craft-card upgrade-card armor-plate-card';
    card.dataset.inventoryId = String(entry.inventoryId);
    const schematic = document.createElement('div');
    schematic.className = 'upgrade-schematic armor-plate-schematic';

    const figure = document.createElement('div');
    figure.className = 'upgrade-schematic-weapon';
    const icon = itemIcon(entry.item, '❓', 'upgrade-schematic-icon item-icon');
    const name = document.createElement('h3');
    name.className = 'craft-card-name upgrade-schematic-name';
    name.textContent = t(entry.item?.nameKey ?? '');
    const caption = document.createElement('p');
    caption.className = 'upgrade-schematic-caption';
    caption.textContent = t('ui.craft.upgrade.armor_schematic');
    figure.append(icon, name, caption);

    const slots = document.createElement('div');
    slots.className = 'upgrade-slots armor-plate-slots';
    const plates = entry.armorPlates ?? [];
    const costs = entry.armorPlateCosts ?? [];
    for (let slotIndex = 0; slotIndex < 3; slotIndex += 1) {
      const plate =
        plates.find((item) => item.slot === slotIndex) ?? {
          slot: slotIndex,
          material: null,
          zone: null,
          code: 0,
          physical: 0,
          energy: 0,
          radiation: 0,
          poisonResist: 0,
        };
      const cost = costs.find((item) => item.slot === slotIndex) ?? null;
      slots.append(buildArmorPlateSlot(entry, plate, cost));
    }
    schematic.append(figure, slots);
    card.append(schematic);
    return card;
  }

  /**
   * @param {CraftInventoryRow} entry
   * @param {{ slot: number, material: string | null, zone: string | null, physical: number, energy: number, radiation: number, poisonResist: number }} plate
   * @param {{ price: number, resources?: CraftUpgradeResource[] } | null} cost
   */
  function buildArmorPlateSlot(entry, plate, cost) {
    const slotIndex = plate.slot;
    const slot = document.createElement('div');
    slot.className = `upgrade-slot armor-plate-slot${plate.material ? '' : ' empty'}`;
    slot.dataset.slot = String(slotIndex);
    if (plate.material) slot.dataset.material = plate.material;
    if (plate.zone) slot.dataset.zone = plate.zone;

    const icon = plate.material
      ? spriteIcon(
          [`/assets/icons/plates/${plate.material}.png`, entry.item?.iconImage],
          '🛡️',
          'upgrade-slot-icon armor-plate-icon item-icon',
        )
      : itemIcon(entry.item, '🛡️', 'upgrade-slot-icon armor-plate-icon item-icon');

    const head = document.createElement('div');
    head.className = 'upgrade-slot-head';
    const title = document.createElement('span');
    title.className = 'upgrade-slot-title';
    title.textContent = t('ui.armor_plate.slot', { n: slotIndex + 1 });
    const part = document.createElement('span');
    part.className = 'upgrade-slot-part armor-plate-status';
    part.textContent = plate.material && plate.zone
      ? `${t(`ui.armor_plate.material.${plate.material}`)} — ${t(`ui.armor_plate.zone.${plate.zone}`)}`
      : t('ui.armor_plate.empty');
    head.append(title, part);

    const bonus = document.createElement('span');
    bonus.className = 'upgrade-summary armor-plate-bonus';
    if (plate.material === 'asbestos') {
      bonus.textContent = t('ui.armor_plate.bonus.asbestos', { value: plate.physical });
    } else if (plate.material === 'titanium') {
      bonus.textContent = t('ui.armor_plate.bonus.titanium', { value: plate.energy });
    } else if (plate.material === 'lead') {
      bonus.textContent = t('ui.armor_plate.bonus.lead', {
        value: plate.radiation,
        poison: plate.poisonResist,
      });
    } else {
      bonus.textContent = t('ui.armor_plate.bonus.empty');
    }

    const controls = document.createElement('div');
    controls.className = 'armor-plate-controls';
    const materialSelect = document.createElement('select');
    materialSelect.className = 'plate-material-select';
    materialSelect.setAttribute('aria-label', t('ui.armor_plate.material.label'));
    const emptyMaterial = document.createElement('option');
    emptyMaterial.value = '';
    emptyMaterial.textContent = t('ui.armor_plate.material.none');
    materialSelect.append(emptyMaterial);
    for (const material of PLATE_MATERIALS) {
      const option = document.createElement('option');
      option.value = material;
      option.textContent = t(`ui.armor_plate.material.${material}`);
      materialSelect.append(option);
    }
    materialSelect.value = plate.material ?? '';

    const zoneSelect = document.createElement('select');
    zoneSelect.className = 'plate-zone-select';
    zoneSelect.setAttribute('aria-label', t('ui.armor_plate.zone.label'));
    const emptyZone = document.createElement('option');
    emptyZone.value = '';
    emptyZone.textContent = t('ui.armor_plate.zone.none');
    zoneSelect.append(emptyZone);
    for (const zone of PLATE_ZONES) {
      const option = document.createElement('option');
      option.value = zone;
      option.textContent = t(`ui.armor_plate.zone.${zone}`);
      zoneSelect.append(option);
    }
    zoneSelect.value = plate.zone ?? '';

    const costLine = document.createElement('span');
    costLine.className = 'upgrade-cost armor-plate-cost';
    const refreshCost = () => {
      if (!materialSelect.value) {
        costLine.textContent = t('ui.armor_plate.free_clear');
        costLine.classList.remove('missing');
      } else if (!zoneSelect.value) {
        costLine.textContent = t('ui.armor_plate.choose_zone');
        costLine.classList.remove('missing');
      } else if (cost) {
        const missing = cost.resources?.some((resource) => resource.have < resource.need);
        costLine.classList.toggle('missing', Boolean(missing));
        costLine.textContent = missing
          ? t('ui.craft.upgrade.missing_resources_title', {
              resources: (cost.resources ?? [])
                .filter((resource) => resource.have < resource.need)
                .map((resource) => `${t(`item.${resource.itemId}.name`)} ${resource.have}/${resource.need}`)
                .join(', '),
            })
          : t('ui.craft.upgrade.cost', { price: cost.price });
      } else {
        costLine.textContent = '';
      }
    };
    materialSelect.addEventListener('change', refreshCost);
    zoneSelect.addEventListener('change', refreshCost);
    refreshCost();
    controls.append(materialSelect, zoneSelect);

    const btn = document.createElement('button');
    btn.className = 'btn craft-btn upgrade-btn plate-btn';
    btn.type = 'button';
    btn.textContent = t('ui.armor_plate.apply');
    btn.disabled = busy || !inCity;
    if (!inCity) btn.title = t('ui.craft.upgrade.city_only');
    btn.addEventListener('click', () => {
      void applyPlate(entry, slotIndex, materialSelect.value || null, zoneSelect.value || null);
    });

    slot.append(icon, head, bonus, controls, costLine, btn);
    return slot;
  }

  /**
   * @param {CraftInventoryRow} entry
   * @param {number} slot
   * @param {string | null} material
   * @param {string | null} zone
   */
  async function applyPlate(entry, slot, material, zone) {
    if (busy) return;
    busy = true;
    errorEl.textContent = '';
    notice = '';
    let status = 0;
    let data = null;
    try {
      ({ status, data } = await setArmorPlate(entry.inventoryId, slot, material, zone));
    } catch (err) {
      console.error(err);
    }
    if (status === 200 && data) {
      character = data.character ?? character;
      inventory = data.inventory ?? inventory;
      options.onCharacterUpdated?.(character);
      notice = material && zone
        ? t('ui.armor_plate.saved', {
            slot: slot + 1,
            material: t(`ui.armor_plate.material.${material}`),
            zone: t(`ui.armor_plate.zone.${zone}`),
          })
        : t('ui.armor_plate.cleared', { slot: slot + 1 });
    } else {
      errorEl.textContent = upgradeErrorText(data?.error, data);
    }
    busy = false;
    render();
  }

  // v0.26: workshop training tab — the old NPC trainer list, now one catalog
  // available at any workshop. Unknown recipes come first, learned ones stay
  // visible with a badge so the list does not jump around after a purchase.
  function renderTraining() {
    const hint = document.createElement('p');
    hint.className = 'location-meta craft-training-hint';
    hint.textContent = t('ui.craft.training.hint');
    list.append(hint);

    if (!inCity) {
      const blocked = document.createElement('p');
      blocked.className = 'location-meta';
      blocked.textContent = t('ui.craft.training.city_only');
      list.append(blocked);
      return;
    }

    if (training.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.craft.training.empty');
      list.append(empty);
      return;
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'craft-training-toolbar';
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'craft-training-search';
    search.placeholder = t('ui.craft.training.search');
    search.setAttribute('aria-label', t('ui.craft.training.search'));
    search.value = trainingSearch;
    const table = document.createElement('div');
    table.className = 'craft-training compact-window';

    const renderRows = () => {
      const scrollTop = table.scrollTop;
      table.replaceChildren();
      const sorted = [...training]
        .filter((offer) => {
          if (trainingFilter === 'unknown' && offer.known) return false;
          if (trainingFilter === 'known' && !offer.known) return false;
          if (!trainingSearch) return true;
          const hay = `${t(offer.nameKey)} ${offer.output ? itemName(offer.output.itemId) : ''} ${offer.recipeId}`.toLowerCase();
          return hay.includes(trainingSearch);
        })
        .sort((a, b) => {
          if (a.known !== b.known) return a.known ? 1 : -1;
          const priceA = a.price ?? 0;
          const priceB = b.price ?? 0;
          if (priceA !== priceB) return priceA - priceB;
          return t(a.nameKey).localeCompare(t(b.nameKey));
        });
      if (sorted.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'location-meta';
        empty.textContent = t('ui.filter.empty');
        table.append(empty);
        return;
      }
      for (const offer of sorted) table.append(buildTrainingRow(offer));
      table.scrollTop = scrollTop;
    };

    search.addEventListener('input', () => {
      trainingSearch = search.value.trim().toLowerCase();
      renderRows();
    });
    toolbar.append(search);
    for (const key of ['all', 'unknown', 'known']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn btn-secondary craft-training-filter${trainingFilter === key ? ' active' : ''}`;
      btn.dataset.filter = key;
      btn.textContent = t(`ui.craft.training.filter.${key}`);
      btn.addEventListener('click', () => {
        trainingFilter = key;
        for (const other of toolbar.querySelectorAll('.craft-training-filter')) {
          const otherBtn = /** @type {HTMLButtonElement} */ (other);
          otherBtn.classList.toggle('active', otherBtn.dataset.filter === key);
        }
        renderRows();
      });
      toolbar.append(btn);
    }
    renderRows();
    list.append(toolbar, table);
  }

  /**
   * @param {CraftTrainingOffer} offer
   * @returns {HTMLElement}
   */
  function buildTrainingRow(offer) {
    const row = document.createElement('div');
    row.className = `craft-training-row${offer.known ? ' known' : ''}`;

    const output = offer.output ?? null;
    const icon = itemIcon(
      output ?? { icon: '📜', iconImage: '/assets/icons/loot/old_coin.png' },
      '📜',
      'craft-training-icon item-icon',
    );

    const main = document.createElement('div');
    main.className = 'craft-training-main';
    const name = document.createElement('span');
    name.className = 'craft-training-name';
    name.textContent = t(offer.nameKey);
    const meta = document.createElement('span');
    meta.className = 'craft-training-meta';
    if (output) meta.textContent = itemName(output.itemId);
    if (offer.requirements?.level !== undefined) {
      const level = document.createElement('span');
      level.className = 'craft-training-level';
      level.textContent = t('ui.craft.req_level', { level: offer.requirements.level });
      meta.append(meta.textContent ? document.createTextNode(' · ') : '', level);
    }
    main.append(name, meta);

    const price = document.createElement('span');
    price.className = 'craft-training-price';
    price.textContent = offer.price > 0
      ? t('ui.craft.upgrade.cost', { price: offer.price })
      : t('ui.craft.training.free');

    const status = document.createElement('span');
    status.className = 'craft-training-status';
    if (offer.known) {
      status.textContent = t('ui.craft.training.known');
      status.classList.add('known');
    } else if (offer.error) {
      status.textContent = craftErrorText(offer);
      status.classList.add('error');
    }

    const btn = document.createElement('button');
    btn.className = 'btn craft-btn craft-training-btn';
    btn.type = 'button';
    btn.textContent = t('ui.craft.training.learn');
    btn.disabled = busy || !offer.canBuy;
    if (!offer.canBuy && offer.error) btn.title = craftErrorText(offer);
    btn.addEventListener('click', () => learn(offer));

    const tip = [
      t(offer.nameKey),
      offer.descriptionKey ? t(offer.descriptionKey) : '',
      output ? itemName(output.itemId) : '',
      offer.requirements?.level !== undefined
        ? t('ui.craft.req_level', { level: offer.requirements.level })
        : '',
      price.textContent,
      status.textContent,
    ].filter(Boolean).join('\n');
    row.title = tip;
    row.append(icon, main, price, status, btn);
    return row;
  }

  /** @param {CraftTrainingOffer} offer */
  async function learn(offer) {
    if (busy || !offer.canBuy) return;
    busy = true;
    notice = '';
    errorEl.textContent = '';
    render();

    let status = 0;
    let data = null;
    try {
      ({ status, data } = await trainRecipe(offer.recipeId));
    } catch (err) {
      console.error(err);
    }

    if (status === 200 && data) {
      character = data.character ?? character;
      options.onCharacterUpdated?.(character);
      notice = t('ui.craft.training.done', { name: t(offer.nameKey) });
      await reloadRecipes();
    } else {
      errorEl.textContent = data?.error
        ? craftErrorText({ error: data.error })
        : t('ui.error.data');
    }

    busy = false;
    render();
  }

  /**
   * @param {CraftInventoryRow} entry
   * @param {CraftUpgradeOption} option
   * @returns {HTMLElement}
   */
  function buildUpgradeSlot(entry, option) {
    const maxed = option.level >= option.maxLevel;
    const money = character?.money ?? 0;
    const missing = Math.max(0, option.price - money);
    const missingResources = (option.resources ?? []).filter(
      (resource) => resource.have < resource.need,
    );
    const resourceText = missingResources
      .map((resource) => `${t(`item.${resource.itemId}.name`)} ${resource.have}/${resource.need}`)
      .join(', ');
    const meta = upgradeOptionMeta(option);
    // The slot previews the quality being installed: level 0 shows quality I,
    // level 1 quality II, and a maxed level 2/3 slot shows quality III.
    const quality = Math.min(3, Math.max(1, option.level + 1));
    const qualityRoman = ['I', 'II', 'III'][quality - 1];

    const slot = document.createElement('div');
    slot.className = `upgrade-slot upgrade-slot-${option.stat}${option.variant ? ` upgrade-slot-${option.variant}` : ''}${maxed ? ' maxed' : ''}`;
    slot.dataset.stat = option.stat;
    if (option.variant) slot.dataset.variant = option.variant;

    const partId = meta.part;
    const icon = spriteIcon(
      [
        `/assets/icons/upgrades/${partId}_${quality}.png`,
        entry.item?.iconImage,
      ],
      '🔧',
      'upgrade-slot-icon item-icon',
    );
    const head = document.createElement('div');
    head.className = 'upgrade-slot-head';
    const title = document.createElement('span');
    title.className = 'upgrade-slot-title';
    title.textContent = t(meta.titleKey);
    const part = document.createElement('span');
    part.className = 'upgrade-slot-part';
    part.textContent = t(meta.partKey);
    const qualityLabel = document.createElement('span');
    qualityLabel.className = 'upgrade-slot-quality';
    qualityLabel.textContent = t('ui.craft.upgrade.quality', { quality: qualityRoman });
    head.append(title, part, qualityLabel);

    const pips = document.createElement('span');
    pips.className = 'upgrade-slot-pips';
    pips.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < option.maxLevel; index += 1) {
      const pip = document.createElement('span');
      pip.className = `upgrade-pip${index < option.level ? ' filled' : ''}`;
      pips.append(pip);
    }

    const summary = document.createElement('span');
    summary.className = 'upgrade-summary';
    summary.textContent = maxed
      ? t('ui.craft.upgrade.summary_max', {
          level: option.level,
          max: option.maxLevel,
          current: formatUpgradeValue(option, option.level),
        })
      : t('ui.craft.upgrade.summary', {
          level: option.level,
          max: option.maxLevel,
          current: formatUpgradeValue(option, option.level),
          next: formatUpgradeValue(option, option.level + 1),
        });

    slot.append(icon, head, pips, summary);

    if (!maxed) {
      const price = document.createElement('span');
      price.className = 'upgrade-cost';
      if (missingResources.length > 0) {
        price.classList.add('missing');
        price.textContent = t('ui.craft.upgrade.cost_resources', {
          resources: resourceText,
        });
      } else if (missing > 0) {
        price.classList.add('missing');
        price.textContent = t('ui.craft.upgrade.cost_missing', {
          price: option.price,
          missing,
        });
      } else {
        price.textContent = t('ui.craft.upgrade.cost', { price: option.price });
      }
      slot.append(price);
    }

    if (maxed) {
      const max = document.createElement('span');
      max.className = 'upgrade-max';
      max.textContent = t('ui.craft.upgrade.max');
      slot.append(max);
      return slot;
    }

    const btn = document.createElement('button');
    btn.className = 'btn craft-btn upgrade-btn';
    btn.textContent = t('ui.craft.upgrade.button');
    btn.disabled = busy || !inCity || missing > 0 || missingResources.length > 0;
    if (!inCity) btn.title = t('ui.craft.upgrade.city_only');
    else if (missingResources.length > 0) {
      btn.title = t('ui.craft.upgrade.missing_resources_title', {
        resources: resourceText,
      });
    } else if (missing > 0) btn.title = t('ui.craft.upgrade.not_enough');
    btn.addEventListener('click', () => {
      void applyUpgrade(entry, option);
    });
    slot.append(btn);
    return slot;
  }

  /**
   * @param {CraftInventoryRow} entry
   * @param {CraftUpgradeOption} option
   */
  async function applyUpgrade(entry, option) {
    if (busy) return;
    busy = true;
    errorEl.textContent = '';
    notice = '';

    let status = 0;
    let data = null;
    try {
      ({ status, data } = option.variant
        ? await upgradeItem(entry.inventoryId, option.stat, option.variant)
        : await upgradeItem(entry.inventoryId, option.stat));
    } catch (err) {
      console.error(err);
    }

    if (status === 200 && data) {
      character = data.character ?? character;
      inventory = data.inventory ?? inventory;
      options.onCharacterUpdated?.(character);
      notice = t('ui.craft.upgrade.done', {
        name: t(entry.item?.nameKey ?? ''),
        stat: t(upgradeOptionMeta(option).titleKey),
        value: formatUpgradeValue(option, data.level ?? option.level + 1),
      });
    } else {
      errorEl.textContent = upgradeErrorText(data?.error, data);
    }
    busy = false;
    render();
  }

  /**
   * @param {CraftActiveJob} job
   * @param {HTMLElement | null} [summaryFill]
   * @param {HTMLElement | null} [summaryState]
   */
  function buildJobPanel(job, summaryFill = null, summaryState = null) {
    const panel = document.createElement('div');
    panel.className = `craft-job${job.ready ? ' ready' : ''}`;

    const title = document.createElement('h3');
    title.className = 'craft-job-title';
    title.textContent = t('ui.craft.job.title');

    const name = document.createElement('p');
    name.className = 'craft-job-name';
    name.textContent = t(job.nameKey);

    const output = job.output;
    const outputRow = document.createElement('div');
    outputRow.className = 'craft-job-output';
    if (output?.itemId) {
      outputRow.append(outputSketchIcon(itemDef(output.itemId), output.itemId));
    }
    const outputName = document.createElement('span');
    outputName.className = 'craft-job-output-name';
    outputName.textContent = t('ui.craft.job.output', {
      name: t(`item.${output?.itemId ?? ''}.name`),
      qty: output?.qty ?? 1,
    });
    outputRow.append(outputName);

    const progress = document.createElement('div');
    progress.className = 'craft-job-progress';
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-valuemin', '0');
    progress.setAttribute('aria-valuemax', '100');
    const fill = document.createElement('span');
    fill.className = 'craft-job-progress-fill';
    progress.append(fill);

    const timer = document.createElement('p');
    timer.className = 'craft-job-timer';

    const claimBtn = document.createElement('button');
    claimBtn.className = 'btn craft-btn';
    claimBtn.textContent = t('ui.craft.job.claim');

    const startMs = Date.parse(job.startedAt);
    const finishMs = Date.parse(job.finishesAt);
    const duration = Number.isFinite(startMs) && Number.isFinite(finishMs) && finishMs > startMs
      ? finishMs - startMs
      : 0;

    const update = () => {
      const now = Date.now();
      const left = Math.max(0, finishMs - now);
      const ratio = duration > 0
        ? Math.max(0, Math.min(1, (now - startMs) / duration))
        : left > 0 ? 0 : 1;
      const percent = Math.round(ratio * 100);
      fill.style.width = `${percent}%`;
      progress.setAttribute('aria-valuenow', String(percent));
      if (summaryFill) summaryFill.style.width = `${percent}%`;
      const stateText = left > 0
        ? t('ui.craft.job.remaining', { time: formatDuration(left) })
        : t('ui.craft.job.ready');
      timer.textContent = stateText;
      if (summaryState) summaryState.textContent = stateText;
      claimBtn.disabled = busy || left > 0;
      panel.classList.toggle('ready', left === 0);
    };

    claimBtn.addEventListener('click', claim);
    panel.append(title, name, outputRow, progress, timer, claimBtn);
    update();
    if (!job.ready) {
      jobTimer = setInterval(() => {
        if (!panel.isConnected) {
          stopJobTimer();
          return;
        }
        update();
      }, 1000);
    }
    return panel;
  }

  async function claim() {
    if (busy || !activeJob) return;
    busy = true;
    errorEl.textContent = '';
    notice = '';
    let status = 0;
    let data = null;
    try {
      ({ status, data } = await claimCraft());
    } catch (err) {
      console.error(err);
    }
    if (status === 200 && data) {
      character = data.character ?? character;
      inventory = data.inventory ?? inventory;
      options.onCharacterUpdated?.(character);
      showXpTick(data.xpGained ?? 0, { levelUp: data.levelUp, newLevel: data.newLevel });
      results.set(activeJob.recipeId, {
        ok: true,
        itemId: data.output?.itemId ?? activeJob.output.itemId,
        qty: data.output?.qty ?? activeJob.output.qty,
      });
      activeJob = null;
      notice = t('ui.craft.job.claimed', {
        name: t(`item.${data.output?.itemId ?? ''}.name`),
      });
      await reloadRecipes();
    } else {
      errorEl.textContent = postErrorText(data?.error);
    }
    busy = false;
    render();
  }

  /**
   * @param {CraftRecipe} recipe
   * @returns {HTMLElement}
   */
  function buildOutputPanel(recipe) {
    const item = outputItem(recipe);
    const panel = document.createElement('div');
    panel.className = 'craft-output';

    const head = document.createElement('div');
    head.className = 'craft-output-head';
    const icon = outputSketchIcon(item, recipe.output.itemId);
    const title = document.createElement('div');
    title.className = 'craft-output-title';
    const name = document.createElement('span');
    name.className = 'craft-output-name';
    name.textContent = `${itemName(recipe.output.itemId)} ×${recipe.output.qty}`;
    const meta = document.createElement('div');
    meta.className = 'craft-output-meta';
    const type = document.createElement('span');
    type.className = 'craft-output-type';
    type.textContent = outputTypeText(item);
    meta.append(type);
    if (item?.level !== undefined) {
      const level = document.createElement('span');
      level.className = 'craft-output-level';
      level.textContent = t(outputLevelKey(item), {
        level: item.requirements?.level ?? item.level,
      });
      meta.append(level);
    }
    if (item?.type === 'weapon' && item.handsRequired) {
      const hands = document.createElement('span');
      hands.className = 'craft-output-hands';
      hands.textContent = t(
        item.handsRequired > 1 ? 'ui.craft.hands.two' : 'ui.craft.hands.one',
      );
      meta.append(hands);
    }
    const armorClass = armorClassOf(item);
    if (armorClass) {
      const chip = document.createElement('span');
      chip.className = `craft-output-class craft-class-${armorClass}`;
      chip.textContent = t(`ui.armor.class.${armorClass}`);
      meta.append(chip);
    }
    title.append(name, meta);
    head.append(icon, title);
    panel.append(head);

    const stats = outputStatTexts(item);
    const armorHtml = armorStatsHtml(item);
    if (stats.length > 0 || armorHtml) {
      const statList = document.createElement('div');
      statList.className = 'craft-output-stats';
      for (const text of stats) {
        const stat = document.createElement('span');
        stat.className = 'craft-output-stat';
        stat.textContent = text;
        statList.append(stat);
      }
      if (armorHtml) statList.insertAdjacentHTML('beforeend', armorHtml);
      panel.append(statList);
    }

    const descKey = item?.descriptionKey ?? recipe.descriptionKey;
    if (descKey) {
      const desc = document.createElement('p');
      desc.className = 'craft-output-desc';
      desc.textContent = t(descKey);
      panel.append(desc);
    }
    return panel;
  }

  // Recipes are browsed by item level: one section per tier, so a level-6 player
  // is not scrolling past tier-8 gear. `shown` is already level-sorted, so the
  // sections inherit the current sort direction.
  /**
   * @param {CraftRecipe[]} shown
   * @returns {CraftLevelGroup[]}
   */
  function levelGroups(shown) {
    /** @type {Map<number, CraftLevelGroup>} */
    const groups = new Map();
    for (const recipe of shown) {
      const level = outputItem(recipe).level ?? 0;
      const group = groups.get(level) ?? { level, recipes: [] };
      group.recipes.push(recipe);
      groups.set(level, group);
    }
    return [...groups.values()];
  }

  /**
   * @param {CraftLevelGroup} group
   * @returns {HTMLElement}
   */
  function buildLevelGroup(group) {
    const section = document.createElement('section');
    section.className = 'craft-level-group';
    const head = document.createElement('div');
    head.className = 'craft-level-head';
    const title = document.createElement('h3');
    title.className = 'craft-level-title';
    title.textContent = group.level
      ? t('ui.craft.level_group', { level: group.level })
      : t('ui.craft.level_group_any');
    head.append(title);
    const gates = [...new Set(
      group.recipes
        .map((recipe) => recipe.requirements?.level)
        .filter((level) => level !== undefined),
    )].sort((a, b) => a - b);
    if (gates.length === 1) {
      const gate = document.createElement('span');
      gate.className = 'craft-level-gate';
      gate.textContent = t('ui.craft.req_level', { level: gates[0] });
      head.append(gate);
    } else if (gates.length > 1) {
      const gate = document.createElement('span');
      gate.className = 'craft-level-gate';
      gate.textContent = t('ui.craft.req_level_range', {
        min: gates[0],
        max: gates[gates.length - 1],
      });
      head.append(gate);
    }
    const grid = document.createElement('div');
    grid.className = 'craft-level-grid';
    for (const recipe of group.recipes) grid.append(buildCard(recipe));
    section.append(head, grid);
    return section;
  }

  /**
   * @param {CraftArmorGroup} group
   * @returns {HTMLElement}
   */
  function buildSetGroup(group) {
    const section = document.createElement('section');
    section.className = 'craft-set-group';
    const header = document.createElement('div');
    header.className = 'craft-set-group-head';
    const title = document.createElement('h3');
    title.className = 'craft-set-group-name';
    if (group.set) {
      header.dataset.setId = group.set.id;
      header.tabIndex = 0;
      title.textContent = t(group.set.nameKey);
      const meta = document.createElement('span');
      meta.className = 'craft-set-group-meta';
      meta.textContent = `${t(`ui.armor.class.${group.set.weightClass}`)} · ${t(
        'ui.craft.armor_level',
        { level: setRequiredLevel(group.set) },
      )}`;
      const equipped = document.createElement('span');
      equipped.className = 'craft-set-group-equipped';
      equipped.textContent = t('ui.craft.set_bonus.equipped', {
        have: equippedSetCount(group.set.id),
        total: 5,
      });
      header.append(title, meta, equipped);
    } else {
      title.textContent = t('ui.craft.other_armor');
      header.append(title);
    }
    const grid = document.createElement('div');
    grid.className = 'craft-set-grid';
    for (const recipe of group.recipes) grid.append(buildCard(recipe));
    section.append(header, grid);
    return section;
  }

  /**
   * v1.88: the batch field is clamped to the copies the materials can pay for,
   * so a typed "99999" can never reach the server as a claim about capacity.
   * @param {string | number} value
   * @param {number} maxBatch
   * @returns {number}
   */
  function clampBatch(value, maxBatch) {
    const parsed = Math.floor(Number(value));
    if (!Number.isFinite(parsed) || parsed < 1) return 1;
    return Math.min(parsed, maxBatch);
  }

  /**
   * v1.99.3: no "×N" suffix — the qty input next to the button already shows
   * the batch, and a changing caption made the button jump in width after
   * every craft (the batch shrinks once the recipe list re-reads).
   * @returns {string}
   */
  function craftLabel() {
    return t('ui.craft.button.craft');
  }

  /**
   * @param {CraftRecipe} recipe
   * @returns {HTMLElement}
   */
  function buildCard(recipe) {
    const item = outputItem(recipe);
    const expanded = expandedRecipeId === recipe.recipeId;
    const card = document.createElement('div');
    card.className = `craft-card${recipe.canCraft ? '' : ' disabled'}${expanded ? ' expanded' : ''}`;
    if (item.setId) card.dataset.setId = item.setId;

    const summary = document.createElement('button');
    summary.type = 'button';
    summary.className = 'craft-card-summary';
    summary.setAttribute('aria-expanded', String(expanded));
    summary.title = recipe.canCraft
      ? t(expanded ? 'ui.craft.collapse' : 'ui.craft.expand')
      : craftErrorText(recipe);

    const icon = itemIcon(item, '❓', 'craft-summary-icon item-icon');
    const main = document.createElement('span');
    main.className = 'craft-summary-main';
    const name = document.createElement('span');
    name.className = 'craft-card-name';
    name.textContent = t(recipe.nameKey);
    const meta = document.createElement('span');
    meta.className = 'craft-summary-meta';
    const itemLabel = document.createElement('span');
    itemLabel.className = 'craft-summary-item-name';
    itemLabel.textContent = itemName(recipe.output.itemId);
    meta.append(itemLabel);
    if (item?.level !== undefined) {
      const level = document.createElement('span');
      level.className = 'craft-summary-level';
      level.textContent = t(outputLevelKey(item), {
        level: item.requirements?.level ?? item.level,
      });
      meta.append(level);
    }
    const type = document.createElement('span');
    type.className = 'craft-summary-type';
    type.textContent = outputTypeText(item);
    meta.append(type);
    if (item.setId && armorSetsById.has(item.setId)) {
      const set = document.createElement('span');
      set.className = 'craft-summary-set';
      set.textContent = t('ui.craft.set', {
        name: t(`armor_set.${item.setId}.name`),
      });
      meta.append(set);
    }
    const armorClass = armorClassOf(item);
    if (armorClass) {
      const chip = document.createElement('span');
      chip.className = `craft-summary-class craft-class-${armorClass}`;
      chip.textContent = t(`ui.armor.class.${armorClass}`);
      meta.append(chip);
    }
    main.append(name, meta);
    const job = activeJob && activeJob.recipeId === recipe.recipeId ? activeJob : null;
    /** @type {HTMLElement | null} */
    let summaryJobFill = null;
    /** @type {HTMLElement | null} */
    let summaryJobState = null;
    if (job) {
      card.classList.add('craft-card-job');
      if (job.ready) card.classList.add('craft-card-job-ready');
      summaryJobState = document.createElement('span');
      summaryJobState.className = 'craft-summary-job';
      meta.append(summaryJobState);
    }

    const inputStrip = document.createElement('span');
    inputStrip.className = 'craft-summary-inputs';
    for (const input of recipe.inputs) {
      const have = countItem(input.itemId);
      const ok = have >= input.qty;
      const slot = document.createElement('span');
      slot.className = `craft-summary-input${ok ? '' : ' missing'}`;
      slot.title = `${itemName(input.itemId)} ${have}/${input.qty}`;
      slot.append(itemIcon(itemDef(input.itemId), '❓', 'craft-summary-input-icon item-icon'));
      const count = document.createElement('span');
      count.className = 'craft-summary-input-count';
      count.textContent = `${have}/${input.qty}`;
      slot.append(count);
      inputStrip.append(slot);
    }

    const chevron = document.createElement('span');
    chevron.className = 'craft-summary-chevron';
    chevron.textContent = expanded ? '▾' : '▸';
    chevron.setAttribute('aria-hidden', 'true');

    summary.append(icon, main, inputStrip, chevron);
    if (job) {
      // Timed craft: the progress bar lives on the recipe card itself.
      const bar = document.createElement('span');
      bar.className = 'craft-job-bar';
      summaryJobFill = document.createElement('span');
      summaryJobFill.className = 'craft-job-bar-fill';
      bar.append(summaryJobFill);
      summary.append(bar);
    }
    summary.addEventListener('click', () => {
      expandedRecipeId = expanded ? null : recipe.recipeId;
      persistView();
      render();
    });
    card.append(summary);
    if (!expanded) return card;

    const desc = document.createElement('p');
    desc.className = 'craft-card-desc';
    desc.textContent = t(recipe.descriptionKey);
    const requirements = document.createElement('div');
    requirements.className = 'craft-requirements';
    const reqLabel = document.createElement('span');
    reqLabel.className = 'craft-requirements-label';
    reqLabel.textContent = t('ui.craft.requirements');
    requirements.append(reqLabel);
    if (recipe.requirements?.level !== undefined) {
      const level = document.createElement('span');
      level.className = 'craft-requirement';
      level.textContent = t('ui.craft.req_level', { level: recipe.requirements.level });
      requirements.append(level);
    }
    if (recipe.requirements?.profession) {
      const profession = document.createElement('span');
      profession.className = 'craft-requirement';
      profession.textContent = t('ui.craft.req_profession', {
        profession: t(`profession.${recipe.requirements.profession}.name`),
      });
      requirements.append(profession);
    }
    if (recipe.requirements?.cooking !== undefined) {
      const cookingReq = document.createElement('span');
      cookingReq.className = 'craft-requirement';
      cookingReq.textContent = t('ui.craft.req_cooking', {
        level: recipe.requirements.cooking,
      });
      requirements.append(cookingReq);
    }
    if (recipe.craftTime > 0) {
      const time = document.createElement('span');
      time.className = 'craft-requirement';
      time.textContent = t('ui.craft.craft_time', {
        time: formatDuration(recipe.craftTime * 1000),
      });
      requirements.append(time);
    }
    if (recipe.oneShot) {
      const oneShot = document.createElement('span');
      oneShot.className = 'craft-requirement craft-one-shot';
      oneShot.textContent = t('ui.craft.one_shot');
      requirements.append(oneShot);
    }

    const inputsLabel = document.createElement('p');
    inputsLabel.className = 'craft-section-label';
    inputsLabel.textContent = t('ui.craft.inputs');
    const inputs = document.createElement('div');
    inputs.className = 'craft-inputs';
    for (const input of recipe.inputs) {
      const have = countItem(input.itemId);
      const ok = have >= input.qty;
      const row = document.createElement('div');
      row.className = `craft-input ${ok ? 'ok' : 'missing'}`;

      // v1.79: the amount line is what players actually read here, so it is
      // spelled out instead of one "3 / 5" string: a check/cross disc, the
      // picture, the name and then how many are in the backpack versus how many
      // the recipe wants. No new prose, so nothing to translate.
      const mark = document.createElement('span');
      mark.className = 'craft-input-mark';
      mark.textContent = ok ? '✓' : '✗';
      mark.setAttribute('aria-hidden', 'true');

      const inputIcon = itemIcon(
        itemDef(input.itemId),
        '❓',
        'craft-input-icon item-icon',
      );
      const inputName = document.createElement('span');
      inputName.className = 'craft-input-name';
      inputName.textContent = itemName(input.itemId);
      const progress = document.createElement('span');
      progress.className = 'craft-input-progress';
      const haveCount = document.createElement('span');
      haveCount.className = 'craft-input-have';
      haveCount.textContent = String(have);
      const needCount = document.createElement('span');
      needCount.className = 'craft-input-need';
      needCount.textContent = `×${input.qty}`;
      progress.append(haveCount, document.createTextNode(' / '), needCount);
      row.append(mark, inputIcon, inputName, progress);
      inputs.append(row);
    }

    // The output sheet already carries the produced item's name and sketch, so
    // it needs no section label of its own (v1.79, compact expanded card).
    const output = buildOutputPanel(recipe);

    const actions = document.createElement('div');
    actions.className = 'craft-actions';

    // v1.88: an instant recipe may run many times in one click. The batch box is
    // offered only when the backpack can actually pay for more than one copy; a
    // timed recipe still owns a single job slot, a one-use blueprint one item.
    const maxBatch = recipe.craftTime === 0 && !recipe.oneShot ? (recipe.maxBatch ?? 1) : 1;
    const wanted = maxBatch > 1
      ? Math.min(Math.max(batchQty.get(recipe.recipeId) ?? 1, 1), maxBatch)
      : 1;

    const craftBtn = document.createElement('button');
    craftBtn.className = 'btn craft-btn';
    craftBtn.textContent = craftLabel();
    craftBtn.disabled = busy || !recipe.canCraft;
    if (!recipe.canCraft) craftBtn.title = craftErrorText(recipe);
    craftBtn.addEventListener('click', () => craft(recipe, wanted));

    // v1.99.3: Craft first, qty input + «макс» beside it. When the last craft
    // drops maxBatch to 1 the qty box disappears — the button must stay put,
    // anchored as the first element of the row.
    actions.append(craftBtn);
    if (maxBatch > 1) {
      const qtyBox = document.createElement('div');
      qtyBox.className = 'craft-qty-box';
      const qtyLabel = document.createElement('span');
      qtyLabel.className = 'craft-qty-label';
      qtyLabel.textContent = t('ui.craft.qty_label');
      const qtyInput = document.createElement('input');
      qtyInput.type = 'number';
      qtyInput.className = 'craft-qty';
      qtyInput.min = '1';
      qtyInput.max = String(maxBatch);
      qtyInput.step = '1';
      qtyInput.value = String(wanted);
      qtyInput.setAttribute('aria-label', t('ui.craft.qty_label'));
      qtyInput.title = t('ui.craft.qty_hint', { n: maxBatch });
      // Typing must not re-render the card (the field would lose focus), so the
      // button caption is patched in place.
      qtyInput.addEventListener('input', () => {
        const next = clampBatch(qtyInput.value, maxBatch);
        batchQty.set(recipe.recipeId, next);
        qtyInput.value = String(next);
        // caption stays fixed; the input shows the batch
      });
      const maxBtn = document.createElement('button');
      maxBtn.type = 'button';
      maxBtn.className = 'clean-btn craft-qty-max';
      maxBtn.textContent = t('ui.craft.qty_max');
      maxBtn.title = t('ui.craft.qty_hint', { n: maxBatch });
      maxBtn.addEventListener('click', () => {
        batchQty.set(recipe.recipeId, maxBatch);
        render();
      });
      qtyBox.append(qtyLabel, qtyInput, maxBtn);
      actions.append(qtyBox);
    }

    const result = results.get(recipe.recipeId);
    const resultEl = document.createElement('p');
    if (result?.ok) {
      resultEl.className = 'craft-created';
      resultEl.textContent = t('ui.craft.created', {
        name: itemName(result.itemId ?? ''),
        qty: result.qty ?? 0,
      });
    } else if (result) {
      resultEl.className = 'craft-error';
      resultEl.textContent = postErrorText(result.error);
    }
    actions.append(craftBtn, resultEl);

    card.append(desc, requirements, inputsLabel, inputs, output);
    if (job) {
      card.append(buildJobPanel(job, summaryJobFill, summaryJobState));
    } else {
      card.append(actions);
    }
    return card;
  }

  /**
   * @param {CraftRecipe} recipe
   * @param {number} [qty] v1.88: batch size for an instant recipe
   */
  async function craft(recipe, qty = 1) {
    if (busy || !recipe.canCraft) return;
    busy = true;
    results.delete(recipe.recipeId);
    notice = '';
    render();

    let status = 0;
    let data = null;
    try {
      ({ status, data } = await craftItem(recipe.recipeId, qty));
    } catch (err) {
      console.error(err);
    }

    if (status === 200 && data) {
      character = data.character ?? character;
      inventory = data.inventory ?? inventory;
      options.onCharacterUpdated?.(character);
      showXpTick(data.xpGained ?? 0, { levelUp: data.levelUp, newLevel: data.newLevel });
      if (data.mode === 'job') {
        activeJob = data.job ?? null;
        notice = t('ui.craft.job.started', { name: t(recipe.nameKey) });
      } else {
        // The server answers with how many times the recipe ran; the reported
        // quantity is the total units produced (140 crafts of 2 thread = 280).
        const crafted = data.crafted ?? 1;
        results.set(recipe.recipeId, {
          ok: true,
          itemId: data.output?.itemId ?? recipe.output.itemId,
          qty: (data.output?.qty ?? recipe.output.qty) * crafted,
        });
      }
      await reloadRecipes();
    } else {
      results.set(recipe.recipeId, { ok: false, error: data?.error });
      // A rejected craft means the cached list is stale: refresh ingredients.
      await reloadRecipes();
    }

    busy = false;
    render();
  }

  // Re-reads the server-owned availability, then the inventory that backs the
  // per-ingredient progress (GET /craft does not carry item counts).
  async function reloadRecipes() {
    const [craftRes, invRes] = await Promise.all([getCraft(), getInventory()]);
    if (craftRes.status === 200 && craftRes.data) {
      recipes = craftRes.data.recipes ?? [];
      training = craftRes.data.training ?? [];
      activeJob = craftRes.data.activeJob ?? null;
      cooking = craftRes.data.cooking ?? cooking;
      rememberItemDefs(craftRes.data);
    } else if (craftRes.status === 404) {
      recipes = [];
      training = [];
      activeJob = null;
      errorEl.textContent = t('ui.craft.error.no_character');
    }
    if (invRes.status === 200) inventory = invRes.data.items ?? [];
  }

  (async () => {
    errorEl.textContent = '';
    const [craftRes, charRes, invRes] = await Promise.all([
      getCraft(),
      getCharacter(),
      getInventory(),
    ]);

    if (charRes.status === 200) character = charRes.data.character;
    if (invRes.status === 200) inventory = invRes.data.items ?? [];

    if (character?.location_id) {
      const locRes = await getLocation(character.location_id);
      // v0.26: same rule as the server — a city, or a location with the
      // explicit `crafting` flag (the caravan stop).
      inCity =
        locRes.status === 200 &&
        (locRes.data?.type === 'city' || Boolean(locRes.data?.crafting));
    } else {
      inCity = false;
    }

    if (craftRes.status === 200 && craftRes.data) {
      recipes = craftRes.data.recipes ?? [];
      training = craftRes.data.training ?? [];
      activeJob = craftRes.data.activeJob ?? null;
      cooking = craftRes.data.cooking ?? cooking;
      rememberItemDefs(craftRes.data);
    } else if (craftRes.status === 404) {
      errorEl.textContent = t('ui.craft.error.no_character');
    } else {
      errorEl.textContent = t('ui.error.data');
    }

    render();
  })();
}
