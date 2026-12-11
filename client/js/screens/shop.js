// Stage 8: shop screen — buy tab (live prices, stock, requirements) and
// sell tab (inventory, 50% / 70% for the trend item).

import { buyItem, cancelShopOrder, createShopOrder, getCharacter, getInventory, getShop, getShopLots, getShopOrders, sellItem } from '../api.js';
import { t } from '../i18n.js';
import { itemIcon } from '../icons.js';
import { itemStatsText } from '../item-stats.js';
import { audio } from '../audio.js';
import { matchesItemFilter, itemCategory, renderItemFilterBar } from './item-filters.js';

/** @type {Record<string, string>} */

/**
 * @typedef {object} ShopRequirements
 * @property {number} [level]
 * @property {number} [str]
 * @property {number} [agi]
 * @property {number} [int]
 * @property {number} [end]
 * @property {number} [per]
 * @property {number} [intel]
 * @property {string} [profession]
 */

/**
 * @typedef {object} ShopItem
 * @property {string} id
 * @property {string} itemId
 * @property {string} nameKey
 * @property {string} type
 * @property {number} price
 * @property {number} stock
 * @property {number} inflation
 * @property {boolean} trend
 * @property {ShopRequirements} [requirements]
 * @property {string} [rarity]
 * @property {string[]} [tags]
 * @property {string} [icon]
 * @property {string} [iconImage]
 * @property {boolean} [unlocked]
 * @property {number} [requiredRep]
 * @property {string} [factionId]
 * @property {number} [lotQty]
 * @property {number} [lotSellers]
 * @property {string} [sellerName]
 * @property {string} [source]
 * @property {boolean} [eventOffer]
 * @property {string} [expiresAt]
 * @property {string} [ammoType]
 * @property {number} [charges]
 * @property {number} [packSize]
 * @property {{ min: number, max: number }} [damage]
 * @property {number} [burst]
 * @property {number} [apCost]
 * @property {number} [range]
 * @property {number} [pen]
 * @property {string} [weaponCategory]
 * @property {{ head?: number, torso?: number, arms?: number, legs?: number }} [armor]
 * @property {number} [armorLevel]
 * @property {number} [level]
 * @property {string} [slot]
 * @property {{ cells: number, capacityKg: number, loadReduction?: number }} [backpack]
 */

/**
 * @typedef {object} ShopFactionContract
 * @property {string} targetFactionId
 * @property {number} progress
 * @property {number} count
 * @property {number} repReward
 * @property {number} completed
 */

/**
 * @typedef {object} ShopFaction
 * @property {string} id
 * @property {string} nameKey
 * @property {number} reputation
 * @property {string} [allyId]
 * @property {ShopFactionContract} contract
 */

/**
 * @typedef {object} Shop
 * @property {string} id
 * @property {string} nameKey
 * @property {string | null} [starterWeaponId]
 * @property {boolean} [freeCity]
 * @property {ShopFaction[]} [factions]
 * @property {{ titleKey: string, descriptionKey: string, discountPercent: number, locationNameKey?: string }} [importEvent]
 * @property {{ rank: number, nameKey?: string, discountPercent: number }} [military]
 * @property {{ baseMultiplier?: number, weaponMultiplier?: number, armorMultiplier?: number, rates?: Record<string, number> }} [sell]
 * @property {ShopItem[]} items
 */

/**
 * @typedef {object} ShopCharacter
 * @property {number} money
 * @property {number} level
 * @property {Record<string, { base: number } | undefined>} [statBreakdown]
 * @property {Record<string, number>} [stats]
 */

/**
 * @typedef {object} ShopInventoryRow
 * @property {number} inventoryId
 * @property {number} qty
 * @property {number} [rounds]
 * @property {string | null} [equippedSlot]
 * @property {ShopItem} item
 */

/**
 * @typedef {object} ShopOptions
 * @property {() => void} [onBack]
 * @property {{ tab?: string, filter?: string }} [initialState]
 * @property {(patch: { tab?: string, filter?: string }) => void} [onStateChange]
 */

/** @type {Record<string, string>} */
const RARITY_COLORS = {
  common: '#d4c9b8',
  uncommon: '#5a8ba8',
  rare: '#c9a227',
  epic: '#a83232',
};

// v0.5 shop departments: one counter per faction. Weapons are routed by the
// `faction:<id>` tag; untagged goods (medkits, ammo, armor, base weapons) stay
// on the general counter. Keep this list in sync with the item tags.
/** @type {{ id: string, nameKey: string }[]} */
const DEPARTMENTS = [
  { id: 'soviet', nameKey: 'ui.shop.department.soviet' },
  { id: 'usa', nameKey: 'ui.shop.department.usa' },
  { id: 'europe', nameKey: 'ui.shop.department.europe' },
  { id: 'china', nameKey: 'ui.shop.department.china' },
];

const FACTION_PREFIX = 'faction:';

/**
 * @param {ShopItem} entry
 * @returns {string | null}
 */
function itemFaction(entry) {
  const tag = (entry.tags ?? []).find((value) => value.startsWith(FACTION_PREFIX));
  return tag ? tag.slice(FACTION_PREFIX.length) : null;
}

/**
 * @param {ShopRequirements | undefined} requirements
 * @returns {string}
 */
function requirementText(requirements) {
  /** @type {Array<keyof ShopRequirements>} */
  const keys = ['level', 'str', 'agi', 'int', 'end', 'per', 'intel'];
  const parts = [];
  for (const key of keys) {
    if (requirements?.[key] !== undefined) {
      parts.push(`${t(`ui.stat.${key}`)} ${requirements[key]}`);
    }
  }
  return parts.join(' · ');
}

/**
 * @param {ShopCharacter} character
 * @param {ShopRequirements | undefined} requirements
 * @returns {boolean}
 */
function requirementsMet(character, requirements) {
  for (const [key, need] of Object.entries(requirements ?? {})) {
    // v0.21: the server checks equipment requirements against the persisted
    // base stats, so the shop must not green-light a gun because a set bonus
    // pushed the sheet value over the line.
    const value = key === 'level'
      ? (character.level ?? 0)
      : (character.statBreakdown?.[key]?.base ?? character.stats?.[key] ?? 0);
    if (value < Number(need)) return false;
  }
  return true;
}

/**
 * @param {Shop | null} shop
 * @param {ShopItem} item
 * @returns {number}
 */
function sellPrice(shop, item) {
  const exact = shop?.sell?.rates?.[item.id];
  if (exact !== undefined) return exact;
  // Backpacks use the same low gear vendor rate as weapons and armor; they are
  // equipment, not ordinary loot.
  const isGear =
    item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack';
  const multiplier = isGear
    ? (shop?.sell?.[item.type === 'armor' ? 'armorMultiplier' : 'weaponMultiplier']
        ?? 0.5 * 0.16)
    : (shop?.sell?.baseMultiplier ?? 0.5);
  return Math.floor(item.price * multiplier);
}

// v0.5-fix: ammo rows keep packs in qty and the opened pack in rounds.
/**
 * @param {ShopInventoryRow | null | undefined} row
 * @returns {number | null}
 */
function ammoRounds(row) {
  const item = row?.item;
  if (!item || item.type !== 'ammo') return null;
  const perPack = Math.max(1, item.charges ?? 1);
  const rounds = row.rounds ?? 0;
  return rounds > 0 ? Math.max(0, (row.qty - 1) * perPack + rounds) : row.qty * perPack;
}

/**
 * options: { onBack() }
 * @param {HTMLElement} root
 * @param {string} shopId
 * @param {ShopOptions} options
 */
export function renderShop(root, shopId, options) {
  const initial = options.initialState ?? {};
  const wrap = document.createElement('div');
  wrap.className = 'shop-screen';

  const head = document.createElement('div');
  head.className = 'location-head';
  const title = document.createElement('h2');
  title.className = 'location-title';
  title.textContent = t('ui.shop.title');
  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const refreshBtn = document.createElement('button');
  refreshBtn.className = 'btn btn-secondary';
  refreshBtn.textContent = t('ui.shop.button.refresh');
  const backBtn = document.createElement('button');
  backBtn.className = 'btn btn-secondary';
  backBtn.textContent = t('ui.shop.button.back');
  backBtn.addEventListener('click', () => options.onBack?.());
  buttons.append(refreshBtn, backBtn);
  head.append(title, buttons);

  const moneyEl = document.createElement('p');
  moneyEl.className = 'location-meta';
  moneyEl.title = t('ui.character.money_tooltip');

  const rankEl = document.createElement('p');
  rankEl.className = 'shop-rank-discount';
  rankEl.hidden = true;
  const starterEl = document.createElement('p');
  starterEl.className = 'location-meta shop-starter-note';
  starterEl.hidden = true;

  const tabs = document.createElement('div');
  tabs.className = 'shop-tabs';
  const buyTab = document.createElement('button');
  buyTab.className = 'btn btn-secondary shop-tab active';
  buyTab.textContent = t('ui.shop.tab.buy');
  const sellTab = document.createElement('button');
  sellTab.className = 'btn btn-secondary shop-tab';
  sellTab.textContent = t('ui.shop.tab.sell');
  tabs.append(buyTab, sellTab);

  const filterEl = document.createElement('div');
  filterEl.className = 'shop-filters';

  const importEl = document.createElement('section');
  importEl.className = 'shop-import';
  importEl.hidden = true;

  const hintEl = document.createElement('p');
  hintEl.className = 'shop-hint';

  const messageEl = document.createElement('p');
  messageEl.className = 'location-action-message';
  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';

  const content = document.createElement('div');
  wrap.append(
    head,
    moneyEl,
    rankEl,
    starterEl,
    tabs,
    filterEl,
    importEl,
    hintEl,
    messageEl,
    errorEl,
    content,
  );
  root.replaceChildren(wrap);

  /** @type {Shop | null} */
  let shop = null;
  /** @type {ShopCharacter | null} */
  let character = null;
  /** @type {ShopInventoryRow[]} */
  let inventory = [];
  let activeTab = initial.tab === 'sell' ? 'sell' : 'buy';
  let activeFilter = typeof initial.filter === 'string' ? initial.filter : 'all';

  if (activeTab === 'sell') {
    buyTab.classList.remove('active');
    sellTab.classList.add('active');
  }

  function persistView() {
    options.onStateChange?.({ tab: activeTab, filter: activeFilter });
  }

  // Balance updates always show the delta, so a trade never feels like the
  // number silently changed somewhere off-screen.
  /**
   * @param {number} value
   * @param {number} [delta]
   */
  function updateMoney(value, delta = 0) {
    moneyEl.textContent = `🪖 ${t('ui.character.money', { money: value })}`;
    if (!delta) return;
    const chip = document.createElement('span');
    chip.className = `shop-money-delta ${delta > 0 ? 'plus' : 'minus'}`;
    chip.textContent = `${delta > 0 ? '+' : ''}${delta}`;
    moneyEl.append(' ', chip);
    window.setTimeout(() => chip.remove(), 1600);
  }

  /** @param {any} data */
  function describeError(data) {
    const code = data?.error;
    const known = [
      'not_enough_money', 'out_of_stock', 'requirements_not_met',
      'not_in_city', 'not_found', 'not_sellable', 'reputation_not_met',
      'inventory_full', 'needs_backpack', 'bound', 'last_backpack',
    ];
    return code && known.includes(code)
      ? t(`ui.shop.error.${code}`)
      : t('ui.error.data');
  }

  async function reload() {
    errorEl.textContent = '';
    const [shopRes, charRes, invRes] = await Promise.all([
      getShop(shopId),
      getCharacter(),
      getInventory(),
    ]);
    if (shopRes.status !== 200) {
      errorEl.textContent = describeError(shopRes.data);
      shop = null;
      content.replaceChildren();
      return;
    }
    const loaded = /** @type {Shop} */ (shopRes.data.shop);
    shop = loaded;
    if (charRes.status === 200) character = charRes.data.character;
    if (invRes.status === 200) inventory = invRes.data.items ?? [];
    title.textContent = t(loaded.nameKey);
    starterEl.hidden = !loaded.starterWeaponId;
    starterEl.textContent = loaded.starterWeaponId
      ? t('ui.shop.faction_single_gun')
      : '';
    updateMoney(character?.money ?? 0);
    renderContent();
  }

  function sellableRows() {
    return inventory.filter((row) => {
      if (row.equippedSlot) return false;
      const rounds = ammoRounds(row);
      return rounds === null || rounds > 0;
    });
  }

  function availableCategories() {
    const source = activeTab === 'buy'
      ? (shop?.items ?? []).map((entry) => entry)
      : sellableRows().map((row) => row.item);
    return new Set(source.map((item) => itemCategory(item)));
  }

  function renderRank() {
    const military = shop?.military;
    if (!military?.rank || !military.discountPercent) {
      rankEl.hidden = true;
      return;
    }
    rankEl.hidden = false;
    rankEl.textContent = t('ui.shop.rank_discount', {
      rank: military.nameKey ? t(military.nameKey) : military.rank,
      percent: military.discountPercent,
    });
  }

  function renderImport() {
    importEl.replaceChildren();
    const event = shop?.importEvent;
    if (!event) {
      importEl.hidden = true;
      return;
    }
    importEl.hidden = false;
    const title = document.createElement('strong');
    title.className = 'shop-import-title';
    title.textContent = `📦 ${t(event.titleKey)}`;
    const discount = document.createElement('span');
    discount.className = 'shop-import-discount';
    discount.textContent = t('ui.shop.import.discount', {
      percent: event.discountPercent,
    });
    const desc = document.createElement('p');
    desc.className = 'shop-import-desc';
    desc.textContent = t(event.descriptionKey, {
      location: t(event.locationNameKey ?? shop?.nameKey ?? ''),
    });
    importEl.append(title, discount, desc);
  }

  function renderContent() {
    content.replaceChildren();
    renderRank();
    renderImport();
    if (shop && character) {
      const available = availableCategories();
      if (activeFilter !== 'all' && !available.has(activeFilter)) {
        activeFilter = 'all';
      }
      filterEl.replaceChildren(
        renderItemFilterBar(activeFilter, (next) => {
          activeFilter = next;
          persistView();
          renderContent();
        }, available),
      );
    } else {
      filterEl.replaceChildren();
    }
    hintEl.textContent = t(
      activeTab === 'buy' ? 'ui.shop.hint.buy' : 'ui.shop.hint.sell',
    );
    if (!shop || !character) return;
    if (activeTab === 'buy') renderBuyTab(shop);
    else renderSellTab(shop);
  }

  /** @param {Shop} shopData */
  function renderBuyTab(shopData) {
    const visible = shopData.items.filter((entry) =>
      matchesItemFilter(entry, activeFilter),
    );
    if (visible.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.filter.empty');
      content.append(empty);
      return;
    }

    // v0.34: one-use blueprints get their own section, they are not goods.
    const blueprints = visible.filter((entry) => entry.type === 'recipe');
    if (blueprints.length > 0) {
      content.append(
        renderDepartment(
          { id: 'blueprints', nameKey: 'ui.shop.blueprints' },
          blueprints,
        ),
      );
    }
    const supply = visible.filter(
      (entry) => itemFaction(entry) === null && entry.type !== 'recipe',
    );

    if (supply.length > 0) {
      content.append(renderDepartment({ id: 'supply', nameKey: 'ui.shop.supply' }, supply));
    }

    for (const department of shopData.freeCity ? [] : DEPARTMENTS) {
      const items = visible.filter(
        (entry) => itemFaction(entry) === department.id && entry.type !== 'recipe',
      );
      // With a category filter active, hide departments that have no matches;
      // in the default "all" view the empty counters remain visible.
      if (activeFilter === 'all' || items.length > 0) {
        content.append(renderDepartment(department, items));
      }
    }
    content.append(renderOrders(visible, shopData));
  }

  // v0.34: standing buy contracts for this shop.
  /**
   * @param {ShopItem[]} visible
   * @param {Shop} shopData
   */
  function renderOrders(visible, shopData) {
    const section = document.createElement('section');
    section.className = 'shop-orders panel';
    const title = document.createElement('h3');
    title.textContent = t('ui.shop.orders.title');
    const hint = document.createElement('p');
    hint.className = 'location-meta';
    hint.textContent = t('ui.shop.orders.hint');
    section.append(title, hint);

    const form = document.createElement('div');
    form.className = 'shop-order-form';
    const select = document.createElement('select');
    select.className = 'shop-order-item';
    for (const entry of visible.filter((row) => row.type !== 'recipe')) {
      const option = document.createElement('option');
      option.value = entry.itemId;
      option.textContent = t(entry.nameKey);
      select.append(option);
    }
    const qty = document.createElement('input');
    qty.type = 'number';
    qty.min = '1';
    qty.value = '1';
    qty.className = 'shop-order-qty';
    qty.setAttribute('aria-label', t('ui.shop.orders.qty'));
    const price = document.createElement('input');
    price.type = 'number';
    price.min = '1';
    price.value = '1';
    price.className = 'shop-order-price';
    price.setAttribute('aria-label', t('ui.shop.orders.price'));
    const create = document.createElement('button');
    create.type = 'button';
    create.className = 'btn shop-order-create';
    create.textContent = t('ui.shop.orders.create');
    create.addEventListener('click', async () => {
      errorEl.textContent = '';
      messageEl.textContent = '';
      const res = await createShopOrder(
        shopData.id,
        select.value,
        Number(qty.value),
        Number(price.value),
      );
      if (res.status === 200) {
        messageEl.textContent = t('ui.shop.orders.created');
        await reloadOrders(section, shopData);
        await reload();
        return;
      }
      errorEl.textContent = t('ui.shop.orders.error');
    });
    form.append(select, qty, price, create);
    section.append(form);

    const list = document.createElement('div');
    list.className = 'shop-orders-list';
    section.append(list);
    reloadOrdersInto(list, shopData);
    return section;
  }

  /**
   * @param {Element} section
   * @param {Shop} shopData
   */
  async function reloadOrders(section, shopData) {
    const list = section.querySelector('.shop-orders-list');
    if (list) await reloadOrdersInto(list, shopData);
  }

  /**
   * @param {Element} list
   * @param {Shop} shopData
   */
  async function reloadOrdersInto(list, shopData) {
    const res = await getShopOrders(shopData.id);
    list.replaceChildren();
    if (res.status !== 200 || !res.data) {
      const error = document.createElement('p');
      error.className = 'location-meta';
      error.textContent = t('ui.shop.orders.error');
      list.append(error);
      return;
    }
    const orders = res.data.orders ?? [];
    if (orders.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.shop.orders.empty');
      list.append(empty);
      return;
    }
    for (const order of orders) {
      const row = document.createElement('div');
      row.className = 'shop-order-row';
      const name = document.createElement('span');
      name.textContent = t(`item.${order.itemId}.name`);
      const meta = document.createElement('span');
      meta.className = 'shop-order-meta';
      meta.textContent = `${order.remaining}/${order.qty} × ${order.price}`;
      const buyer = document.createElement('span');
      buyer.className = 'shop-order-buyer';
      buyer.textContent = order.agent
        ? t('ui.shop.orders.agent')
        : t('ui.shop.orders.buyer', {
            name: order.buyerName ?? '—',
          });
      row.append(name, meta, buyer);
      if (order.mine) {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'btn btn-secondary shop-order-cancel';
        cancel.textContent = t('ui.shop.orders.cancel');
        cancel.addEventListener('click', async () => {
          const res2 = await cancelShopOrder(shopData.id, order.id);
          if (res2.status === 200) {
            messageEl.textContent = t('ui.shop.orders.cancelled');
            await reloadOrdersInto(list, shopData);
            await reload();
          } else {
            errorEl.textContent = t('ui.shop.orders.error');
          }
        });
        row.append(cancel);
      }
      list.append(row);
    }
  }

  /**
   * @param {{ id: string, nameKey: string }} department
   * @param {ShopItem[]} entries
   * @returns {HTMLElement}
   */
  function renderDepartment(department, entries) {
    const section = document.createElement('section');
    section.className = 'shop-department';
    section.dataset.faction = department.id;

    const head = document.createElement('div');
    head.className = 'shop-department-head';
    const title = document.createElement('h3');
    title.className = 'shop-department-title';
    title.textContent = t(department.nameKey);
    const count = document.createElement('span');
    count.className = 'shop-department-count';
    count.textContent = t('ui.shop.department.count', { count: entries.length });
    head.append(title, count);
    section.append(head);

    const faction = shop?.factions?.find((entry) => entry.id === department.id);
    if (faction) {
      const meta = document.createElement('div');
      meta.className = 'shop-department-meta';

      const reputation = document.createElement('span');
      reputation.className = 'shop-department-reputation';
      reputation.textContent = t('ui.shop.department.reputation', {
        rep: faction.reputation,
      });
      meta.append(reputation);

      const target = (shop?.factions ?? []).find(
        (entry) => entry.id === faction.contract.targetFactionId,
      );
      const contract = document.createElement('span');
      contract.className = 'shop-department-contract';
      contract.textContent = t('ui.shop.department.contract', {
        target: target ? t(target.nameKey) : faction.contract.targetFactionId,
        progress: faction.contract.progress,
        count: faction.contract.count,
        reward: faction.contract.repReward,
      });
      meta.append(contract);

      const ally = (shop?.factions ?? []).find((entry) => entry.id === faction.allyId);
      if (ally) {
        const allyEl = document.createElement('span');
        allyEl.className = 'shop-department-ally';
        allyEl.textContent = t('ui.shop.department.ally', {
          faction: t(ally.nameKey),
        });
        meta.append(allyEl);
      }

      if (faction.contract.completed > 0) {
        const done = document.createElement('span');
        done.className = 'shop-department-contract-done';
        done.textContent = t('ui.shop.department.contract_done', {
          count: faction.contract.completed,
        });
        meta.append(done);
      }
      section.append(meta);
    }

    if (entries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'shop-department-empty';
      empty.textContent = t('ui.shop.department.empty');
      section.append(empty);
      return section;
    }

    section.append(buildShopTable(entries));
    return section;
  }

  /** @param {ShopItem[]} entries */
  /** @param {ShopItem[]} entries */
  function buildShopTable(entries) {
    const table = document.createElement('div');
    table.className = 'shop-table';

    const header = document.createElement('div');
    header.className = 'shop-row shop-row-head';
    header.innerHTML = `
      <span></span>
      <span>${t('ui.shop.column.item')}</span>
      <span>${t('ui.shop.column.price')}</span>
      <span>${t('ui.shop.column.stock')}</span>
      <span>${t('ui.shop.column.requirements')}</span>
      <span>${t('ui.shop.column.action')}</span>
    `;
    table.append(header);

    for (const entry of entries) {
      const met = requirementsMet(
        character ?? { money: 0, level: 1 },
        entry.requirements,
      );
      const unlocked = entry.unlocked !== false;
      const buyable =
        unlocked && entry.stock > 0 && (character?.money ?? 0) >= entry.price && met;
      const row = document.createElement('div');
      row.className = `shop-row${buyable ? '' : ' disabled'}${unlocked ? '' : ' locked'}`;

      const icon = itemIcon(entry, '❓', 'shop-icon item-icon');

      const name = document.createElement('span');
      name.className = 'shop-name';
      name.style.color = RARITY_COLORS[entry.rarity ?? ''] ?? RARITY_COLORS.common;
      name.textContent = t(entry.nameKey);
      if (entry.trend) {
        const badge = document.createElement('span');
        badge.className = 'shop-trend';
        badge.textContent = t('ui.shop.trend');
        name.append(' ', badge);
      }
      if (entry.eventOffer) {
        const minutes = Math.max(
          0,
          Math.ceil((Date.parse(entry.expiresAt ?? '') - Date.now()) / 60_000),
        );
        const badge = document.createElement('span');
        badge.className = 'shop-event-offer';
        badge.textContent = t('ui.shop.event_offer', { min: minutes });
        name.append(' ', badge);
      }
      if (entry.ammoType) {
        const ammo = document.createElement('span');
        ammo.className = 'shop-ammo';
        ammo.textContent = t('ui.shop.ammo', {
          ammo: t(`item.ammo_${entry.ammoType}.name`),
          n: entry.charges ?? 0,
        });
        name.append(ammo);
      }
      if (entry.packSize) {
        const pack = document.createElement('span');
        pack.className = 'shop-ammo';
        pack.textContent = t('ui.shop.pack', { n: entry.packSize });
        name.append(pack);
      }
      const stats = itemStatsText(entry);
      if (stats) {
        const line = document.createElement('span');
        line.className = 'shop-item-stats';
        line.textContent = stats;
        name.append(line);
      }
      // v0.31: who put the unit on the counter — the shop or another player.
      if (entry.type === 'weapon' || entry.type === 'armor' || entry.type === 'backpack') {
        const made = document.createElement('span');
        made.className =
          entry.source === 'player' ? 'shop-made-by shop-made-by-player' : 'shop-made-by';
        made.textContent =
          entry.source === 'player'
            ? t('ui.shop.made_by', {
                name: entry.sellerName ?? t('ui.shop.made_by_unknown'),
              })
            : t('ui.shop.made_by_shop');
        name.append(made);
      }

      // v0.34: best price is shown; lots can be expanded.
      if ((entry.lotQty ?? 0) > 0) {
        const lotsBtn = document.createElement('button');
        lotsBtn.type = 'button';
        lotsBtn.className = 'btn btn-secondary shop-lots-btn';
        lotsBtn.textContent = t('ui.shop.lots.button', { n: entry.lotQty ?? 0 });
        lotsBtn.addEventListener('click', async () => {
          const res = await getShopLots(shop?.id ?? '', entry.itemId);
          const box = document.createElement('div');
          box.className = 'shop-lots-list';
          if (res.status === 200 && res.data) {
            for (const lot of res.data.lots ?? []) {
              const line = document.createElement('div');
              line.className = 'shop-lot-row';
              line.textContent = `${lot.qty} × ${lot.price} · ${t('ui.shop.lots.seller', {
                name: lot.sellerName ?? t('ui.shop.lots.shop'),
              })}`;
              box.append(line);
            }
          }
          if (box.children.length === 0) {
            box.textContent = t('ui.shop.lots.empty');
          }
          if (lotsBtn.dataset.open === '1') {
            row.querySelector('.shop-lots-list')?.remove();
            lotsBtn.dataset.open = '0';
            return;
          }
          lotsBtn.dataset.open = '1';
          row.append(box);
        });
        name.append(' ', lotsBtn);
      }
      const price = document.createElement('span');
      price.className = 'shop-price';
      price.textContent = String(entry.price);
      if (entry.inflation > 0) {
        const inflation = document.createElement('span');
        inflation.className = 'shop-inflation';
        inflation.textContent = t('ui.shop.inflation', { percent: entry.inflation });
        price.append(' ', inflation);
      }

      const stock = document.createElement('span');
      stock.className = 'shop-stock';
      stock.textContent = String(entry.stock);

      const req = document.createElement('span');
      req.className = `shop-requirements${met ? '' : ' unmet'}`;
      const requirementParts = [];
      if (!unlocked) {
        requirementParts.push(t('ui.shop.department.locked', { rep: entry.requiredRep ?? 0 }));
      }
      const baseRequirement = requirementText(entry.requirements);
      if (baseRequirement) requirementParts.push(baseRequirement);
      req.textContent = requirementParts.join(' · ') || '—';

      const buyBtn = document.createElement('button');
      buyBtn.className = 'btn btn-secondary';
      buyBtn.textContent = t('ui.shop.button.buy');
      buyBtn.title = `${t(entry.nameKey)} — ${entry.price}`;
      buyBtn.disabled = !buyable;
      if (!buyable) {
        buyBtn.title = !unlocked
          ? t('ui.shop.department.locked', { rep: entry.requiredRep ?? 0 })
          : entry.stock <= 0
            ? t('ui.shop.error.out_of_stock')
            : (character?.money ?? 0) < entry.price
              ? t('ui.shop.error.not_enough_money')
              : t('ui.shop.error.requirements_not_met');
      }
      buyBtn.addEventListener('click', async () => {
        messageEl.textContent = '';
        errorEl.textContent = '';
        const res = await buyItem(shopId, entry.itemId);
        if (res.status === 200) {
          const updated = /** @type {ShopCharacter} */ (res.data.character);
          character = updated;
          shop = res.data.shop;
          // Shop replies carry raw rows (no item definitions), so the sell
          // tab needs the inventory endpoint again or it goes blank.
          const invRes = await getInventory();
          if (invRes.status === 200) inventory = invRes.data.items ?? [];
          audio.playBuy();
          updateMoney(updated.money, -entry.price);
          messageEl.textContent = t('ui.shop.bought', {
            item: t(entry.nameKey),
            price: entry.price,
          });
          renderContent();
        } else {
          errorEl.textContent = describeError(res.data);
        }
      });

      row.append(icon, name, price, stock, req, buyBtn);
      table.append(row);
    }
    return table;
  }

  /** @param {Shop} shopData */
  function renderSellTab(shopData) {
    const trendIds = new Set(shopData.items.filter((i) => i.trend).map((i) => i.itemId));
    // Partial ammo packs are sold at a proportional price by the server.
    const sellableAll = sellableRows();
    const sellable = sellableAll.filter((row) =>
      matchesItemFilter(row.item, activeFilter),
    );

    if (sellable.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t(
        sellableAll.length > 0 ? 'ui.filter.empty' : 'ui.inventory.empty',
      );
      content.append(empty);
      return;
    }

    const table = document.createElement('div');
    table.className = 'shop-table';
    const header = document.createElement('div');
    header.className = 'shop-row shop-row-head shop-row-sell';
    header.innerHTML = `
      <span></span>
      <span>${t('ui.shop.column.item')}</span>
      <span>${t('ui.shop.column.income')}</span>
      <span>${t('ui.shop.column.action')}</span>
    `;
    table.append(header);
    for (const row of sellable) {
      const item = row.item;
      if (!item) continue;
      const isTrend = trendIds.has(item.id);
      const packPrice = sellPrice(shopData, item);
      const rounds = ammoRounds(row);
      const partialPack =
        rounds !== null && rounds < Math.max(1, item.charges ?? 1);
      const price = partialPack
        ? Math.max(1, Math.floor((packPrice * rounds) / Math.max(1, item.charges ?? 1)))
        : packPrice;

      const rowEl = document.createElement('div');
      rowEl.className = 'shop-row shop-row-sell';

      const icon = itemIcon(item, '❓', 'shop-icon item-icon');

      const name = document.createElement('span');
      name.className = 'shop-name';
      name.style.color = RARITY_COLORS[item.rarity ?? ''] ?? RARITY_COLORS.common;
      name.textContent =
        rounds === null
          ? `${t(item.nameKey)} ×${row.qty}`
          : `${t(item.nameKey)} ×${rounds}`;
      if (isTrend) {
        const badge = document.createElement('span');
        badge.className = 'shop-trend';
        badge.textContent = t('ui.shop.trend');
        name.append(' ', badge);
      }
      const stats = itemStatsText(item);
      if (stats) {
        const line = document.createElement('span');
        line.className = 'shop-item-stats';
        line.textContent = stats;
        name.append(line);
      }

      const priceEl = document.createElement('span');
      priceEl.className = 'shop-price';
      priceEl.textContent = String(price);

      const sellBtn = document.createElement('button');
      sellBtn.className = 'btn btn-secondary';
      sellBtn.textContent = t('ui.shop.button.sell');
      sellBtn.title =
        rounds === null
          ? `${t(item.nameKey)} — +${price}`
          : `${t(item.nameKey)} — +${price} (${
              partialPack ? t('ui.shop.per_round') : t('ui.shop.per_pack')
            })`;
      sellBtn.addEventListener('click', async () => {
        messageEl.textContent = '';
        errorEl.textContent = '';
        const res = await sellItem(shopId, row.inventoryId);
        if (res.status === 200) {
          const updated = /** @type {ShopCharacter} */ (res.data.character);
          character = updated;
          shop = res.data.shop;
          const invRes = await getInventory();
          if (invRes.status === 200) inventory = invRes.data.items ?? [];
          audio.playSale();
          updateMoney(updated.money, res.data.price);
          messageEl.textContent = t('ui.shop.sold', { price: res.data.price });
          renderContent();
        } else {
          errorEl.textContent = describeError(res.data);
        }
      });

      rowEl.append(icon, name, priceEl, sellBtn);
      table.append(rowEl);
    }
    content.append(table);
  }

  buyTab.addEventListener('click', () => {
    activeTab = 'buy';
    buyTab.classList.add('active');
    sellTab.classList.remove('active');
    persistView();
    renderContent();
  });
  sellTab.addEventListener('click', () => {
    activeTab = 'sell';
    sellTab.classList.add('active');
    buyTab.classList.remove('active');
    persistView();
    renderContent();
  });
  refreshBtn.addEventListener('click', () => reload());

  reload();
}
