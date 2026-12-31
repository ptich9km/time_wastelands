// Stage 8 / v0.86: shop screen. EVE-style market layout: sticky wallet,
// searchable/sortable catalog, department chips, quantity steppers and a
// dedicated buy-contracts tab.

import {
  buyFactionBlueprint,
  buyItem,
  buyLabBlueprint,
  buyLibraryBlueprint,
  getLibraryState,
  cancelShopOrder,
  createShopOrder,
  getCharacter,
  getFactionState,
  getInventory,
  getLabState,
  getMissions,
  getShop,
  getShopLots,
  getShopOrders,
  missionBlueprintBuy,
  missionStoreBuy,
  sellItem,
} from '../api.js';
import { t } from '../i18n.js';
import { itemIcon } from '../icons.js';
import { armorStatsHtml, isOverLevel, itemStatsText } from '../item-stats.js';
import { audio } from '../audio.js';
import { matchesItemFilter, itemCategory, renderItemFilterBar } from './item-filters.js';

/** @type {Record<string, string>} */
const RARITY_COLORS = {
  common: '#d4c9b8',
  uncommon: '#5a8ba8',
  rare: '#c9a227',
  epic: '#a83232',
};

/** Top-level store departments: ordinary shelves, faction war goods, office stock. */
const SHOP_DEPARTMENTS = [
  {
    id: 'regular',
    nameKey: 'ui.shop.dept.regular',
    hintKey: 'ui.shop.dept.regular_hint',
    icon: '/assets/icons/ui/compact/shop_regular.png',
  },
  {
    id: 'library',
    nameKey: 'ui.shop.dept.library',
    hintKey: 'ui.shop.dept.library_hint',
    icon: '/assets/icons/ui/compact/shop_regular.png',
  },
  {
    id: 'faction',
    nameKey: 'ui.shop.dept.faction',
    hintKey: 'ui.shop.dept.faction_hint',
    icon: '/assets/icons/ui/compact/shop_faction.png',
  },
  {
    id: 'office',
    nameKey: 'ui.shop.dept.office',
    hintKey: 'ui.shop.dept.office_hint',
    icon: '/assets/icons/ui/compact/shop_office.png',
  },
  {
    id: 'lab',
    nameKey: 'ui.shop.dept.lab',
    hintKey: 'ui.shop.dept.lab_hint',
    icon: '/assets/icons/ui/service_workshop.png',
  },
];

/** @param {any} entry */
function offerName(entry) {
  return t(entry.outputNameKey ?? entry.weaponNameKey ?? entry.nameKey ?? `item.${entry.itemId ?? entry.id}.name`);
}

/** @param {any} iso */
function formatOfferExpiry(iso) {
  const stamp = Date.parse(iso ?? '');
  if (!Number.isFinite(stamp)) return '';
  const mins = Math.max(0, Math.ceil((stamp - Date.now()) / 60_000));
  const time = new Date(stamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${time} (${Math.floor(mins / 60)}h ${mins % 60}m)`;
}

/** Ordered weapon sections for faction blueprints. */
const BLUEPRINT_CATEGORY_ORDER = ['light', 'medium', 'heavy', 'sniper'];
/** All known localizable weapon categories (tooltips also cover energy). */
const WEAPON_CATEGORY_KEYS = [...BLUEPRINT_CATEGORY_ORDER, 'energy', 'melee', 'flare'];
/** Ordered lab blueprint sections. */
const LAB_SERIES_ORDER = ['energy', 'plasma', 'gauss'];

/** @param {any} entry */
function blueprintLevel(entry) {
  const raw = entry?.requiredLevel ?? entry?.requirements?.level ?? entry?.tier;
  if (raw === undefined || raw === null) return 0;
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
}

/** @param {any} offer */
function blueprintCategory(offer) {
  const category = offer?.weaponCategory;
  return typeof category === 'string' && BLUEPRINT_CATEGORY_ORDER.includes(category)
    ? category
    : 'other';
}

/** @param {any[]} materials */
function blueprintMaterialsText(materials) {
  if (!Array.isArray(materials) || materials.length === 0) return '';
  return materials
    .map((material) => {
      const name = t(material?.nameKey ?? `item.${material?.itemId}.name`);
      return `${name} ×${material?.qty ?? 0}`;
    })
    .join(', ');
}

/** @param {any} offer @param {any} [output] */
function blueprintTooltip(offer, output = null) {
  const target = output ?? offer;
  const lines = [offerName(offer)];
  // v1.99.5: every recipe scroll is consumed by crafting — say so up front.
  lines.push(t('ui.shop.blueprint_consumed'));
  if (output?.descriptionKey) lines.push(t(output.descriptionKey));
  const stats = itemStatsText(target);
  if (stats) lines.push(stats);
  const level = blueprintLevel(target) || blueprintLevel(offer);
  if (level) {
    const levelLabel = t('ui.item.level', { level });
    if (!stats || !stats.includes(levelLabel)) {
      lines.push(`${t('ui.stat.level')}: ${level}`);
    }
  }
  const category = target?.weaponCategory ?? offer?.weaponCategory;
  if (category && WEAPON_CATEGORY_KEYS.includes(category)) {
    lines.push(t(`ui.weapon_category.${category}`));
  }
  if (offer?.guildId && offer?.reputation !== undefined) {
    lines.push(t('ui.lab.tooltip_guild', {
      guild: t(offer.guildNameKey ?? `faction.${offer.guildId}.name`),
      need: offer.reputation,
      have: offer.standing ?? 0,
    }));
  }
  const materials = blueprintMaterialsText(output?.materials ?? offer?.materials);
  if (materials) {
    lines.push(`${t('ui.faction.blueprints.materials')}: ${materials}`);
  }
  return lines.filter(Boolean).join('\n');
}

const FACTION_PREFIX = 'faction:';

/** @param {any} entry */
function itemFaction(entry) {
  const tag = (entry.tags ?? []).find((/** @type {any} */ value) => value.startsWith(FACTION_PREFIX));
  return tag ? tag.slice(FACTION_PREFIX.length) : null;
}

/** Icons for currencies and requirements shown next to their amounts. */
/** @type {Record<string, string>} */
const COST_ICONS = {
  money: '/assets/icons/ui/stat_money.png',
  operation: '/assets/icons/ui/leaderboard/banner.png',
  front: '/assets/icons/ui/compact/faction_tokens.png',
  reputation: '/assets/icons/ui/leaderboard/shield.png',
  timer: '/assets/icons/ui/leaderboard/timer.png',
};

/**
 * @typedef {{ kind: string, amount?: number | string, text?: string, title?: string }} CostPart
 */

/**
 * Renders a compact row of currency/requirement chips. Non-text chips show a
 * small icon followed by the amount (army tags, badges, reputation, time).
 * @param {CostPart[]} parts
 * @param {string} className
 * @returns {HTMLElement}
 */
function buildCostLine(parts, className) {
  const line = document.createElement('span');
  line.className = className;
  for (const part of parts) {
    if (part.kind === 'text') {
      const text = document.createElement('span');
      text.className = 'shop-cost-text';
      text.textContent = part.text ?? '';
      if (part.title) text.title = part.title;
      line.append(text);
      continue;
    }
    const chip = document.createElement('span');
    chip.className = `shop-cost shop-cost--${part.kind}`;
    if (part.title) chip.title = part.title;
    const icon = document.createElement('img');
    icon.className = 'shop-currency-icon';
    icon.src = COST_ICONS[part.kind] ?? '';
    icon.alt = '';
    const amount = document.createElement('span');
    amount.className = 'shop-cost-amount';
    amount.textContent = part.text ?? String(part.amount ?? '');
    chip.append(icon, amount);
    line.append(chip);
  }
  return line;
}

/**
 * Total cost of `qty` units across the available price tiers (cheapest first).
 * Used by the buy button so a multi-unit order over varied lots does not show
 * a misleading qty × cheapest price.
 * @param {any} entry
 * @param {number} qty
 * @returns {number}
 */
function totalForQty(entry, qty) {
  const tiers = Array.isArray(entry?.priceTiers) ? entry.priceTiers : null;
  if (!tiers || tiers.length === 0) return qty * Number(entry?.price ?? 0);
  let remaining = qty;
  let total = 0;
  for (const tier of tiers) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, Number(tier?.qty ?? 0));
    if (take <= 0) continue;
    total += take * Number(tier?.price ?? entry.price ?? 0);
    remaining -= take;
  }
  if (remaining > 0) total += remaining * Number(entry?.price ?? 0);
  return total;
}

/** @param {any} requirements */
function requirementText(requirements) {
  /** @type {string[]} */
  const keys = ['level', 'str', 'agi', 'int', 'end', 'per', 'intel'];
  const parts = [];
  for (const key of keys) {
    if (requirements?.[key] !== undefined) {
      parts.push(`${t(`ui.stat.${key}`)} ${requirements[key]}`);
    }
  }
  return parts.join(' · ');
}

/** @param {any} character
 * @param {any} requirements */
function requirementsMet(character, requirements) {
  for (const [key, need] of Object.entries(requirements ?? {})) {
    if (typeof need !== 'number') continue;
    const value = key === 'level'
      ? (character.level ?? 0)
      : (character.statBreakdown?.[key]?.total
          ?? character.stats?.[key]
          ?? character[key]
          ?? 0);
    if (value < Number(need)) return false;
  }
  return true;
}

/** @param {any} shop
 * @param {any} item */
function sellPrice(shop, item) {
  const exact = shop?.sell?.rates?.[item.id];
  if (exact !== undefined) return exact;
  const isGear =
    item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack';
  const multiplier = isGear
    ? (shop?.sell?.[item.type === 'armor' ? 'armorMultiplier' : 'weaponMultiplier']
        ?? 0.5 * 0.16)
    : (shop?.sell?.baseMultiplier ?? 0.5);
  return Math.floor(item.price * multiplier);
}

/** @param {any} row */
function ammoRounds(row) {
  const item = row?.item;
  if (!item || item.type !== 'ammo') return null;
  const perPack = Math.max(1, item.charges ?? 1);
  const rounds = row.rounds ?? 0;
  return rounds > 0 ? Math.max(0, (row.qty - 1) * perPack + rounds) : row.qty * perPack;
}

/**
 * @param {HTMLElement} root
 * @param {string} shopId
 * @param {{ onBack?: () => void, onCharacterUpdated?: (character: any) => void, initialState?: { tab?: string, filter?: string, department?: string }, onStateChange?: (patch: { tab?: string, filter?: string, department?: string }) => void }} options
 */
export function renderShop(root, shopId, options) {
  const initial = options.initialState ?? {};
  const wrap = document.createElement('div');
  wrap.className = 'shop-screen';

  const head = document.createElement('div');
  head.className = 'location-head shop-head';
  const heading = document.createElement('div');
  heading.className = 'shop-heading';
  const titleArt = document.createElement('img');
  titleArt.className = 'shop-title-art';
  titleArt.src = '/assets/icons/ui/compact/shop_regular.png';
  titleArt.alt = '';
  titleArt.title = t('ui.shop.title');
  const title = document.createElement('h2');
  title.className = 'location-title';
  title.textContent = t('ui.shop.title');
  heading.append(titleArt, title);
  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const refreshBtn = document.createElement('button');
  refreshBtn.className = 'btn btn-secondary shop-refresh-btn';
  refreshBtn.textContent = t('ui.shop.button.refresh');
  refreshBtn.title = t('ui.shop.button.refresh');
  const backBtn = document.createElement('button');
  backBtn.className = 'btn btn-secondary';
  backBtn.textContent = t('ui.shop.button.back');
  backBtn.title = t('ui.shop.button.back');
  backBtn.addEventListener('click', () => options.onBack?.());
  buttons.append(refreshBtn, backBtn);
  head.append(heading, buttons);

  // v0.86: sticky wallet keeps the balance and modifiers visible while the
  // long catalog scrolls.
  const wallet = document.createElement('div');
  wallet.className = 'shop-wallet panel';
  const moneyEl = document.createElement('p');
  moneyEl.className = 'location-meta shop-wallet-money';
  moneyEl.title = t('ui.character.money_tooltip');
  const cityGainEl = document.createElement('p');
  cityGainEl.className = 'shop-city-gain';
  const rankEl = document.createElement('p');
  rankEl.className = 'shop-rank-discount';
  rankEl.hidden = true;
  const importEl = document.createElement('section');
  importEl.className = 'shop-import';
  importEl.hidden = true;
  const starterEl = document.createElement('p');
  starterEl.className = 'location-meta shop-starter-note';
  starterEl.hidden = true;
  const messageEl = document.createElement('p');
  messageEl.className = 'location-action-message shop-message';
  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error shop-error';
  wallet.append(moneyEl, rankEl, importEl, starterEl);
  // v0.89-fix: notices are outside the sticky wallet so a long trade message
  // does not resize the sticky header and push the catalog down.
  const noticesEl = document.createElement('div');
  noticesEl.className = 'shop-notices';
  noticesEl.setAttribute('aria-live', 'polite');
  noticesEl.append(messageEl, cityGainEl, errorEl);
  // The notice line is clipped to one line to keep the window stable; keep a
  // full-text tooltip on each notice so long errors stay readable.
  const syncNoticeTitles = () => {
    for (const node of [messageEl, cityGainEl, errorEl]) {
      node.title = node.textContent ?? '';
    }
  };
  const noticeObserver = new MutationObserver(syncNoticeTitles);
  noticeObserver.observe(noticesEl, { childList: true, subtree: true, characterData: true });

  const tabs = document.createElement('div');
  tabs.className = 'shop-tabs';
  tabs.setAttribute('role', 'tablist');
  const tabButtons = /** @type {HTMLButtonElement[]} */ ([]);
  for (const tab of ['buy', 'sell', 'orders']) {
    const btn = document.createElement('button');
    btn.className = 'btn btn-secondary shop-tab';
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.dataset.tab = tab;
    btn.textContent = t(`ui.shop.tab.${tab}`);
    btn.addEventListener('click', () => {
      activeTab = tab;
      syncTabs();
      persistView();
      messageEl.textContent = '';
      errorEl.textContent = '';
      renderContent();
      if (tab === 'buy') {
        if (activeDepartment === 'library') void ensureLibraryLoaded();
        else if (activeDepartment === 'faction') void ensureFactionLoaded();
        else if (activeDepartment === 'office') void ensureMissionsLoaded();
        else if (activeDepartment === 'lab') void ensureLabLoaded();
      }
    });
    tabButtons.push(btn);
    tabs.append(btn);
  }

  const toolbar = document.createElement('div');
  toolbar.className = 'shop-toolbar';
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'shop-search';
  searchInput.placeholder = t('ui.shop.search_placeholder');
  searchInput.setAttribute('aria-label', t('ui.shop.search_placeholder'));
  searchInput.addEventListener('input', () => {
    search = searchInput.value.trim().toLowerCase();
    renderContent();
  });
  const sortSelect = document.createElement('select');
  sortSelect.className = 'shop-sort';
  sortSelect.setAttribute('aria-label', t('ui.shop.sort.label'));
  for (const key of ['default', 'name', 'price_asc', 'price_desc', 'stock']) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = t(`ui.shop.sort.${key}`);
    sortSelect.append(opt);
  }
  sortSelect.addEventListener('change', () => {
    sort = sortSelect.value;
    renderContent();
  });
  const tierWrap = document.createElement('div');
  tierWrap.className = 'shop-toolbar-field';
  tierWrap.hidden = true;
  const tierSelect = document.createElement('select');
  tierSelect.className = 'faction-blueprint-tier shop-dept-select';
  tierSelect.title = t('ui.faction.blueprints.all_tiers');
  tierSelect.setAttribute('aria-label', t('ui.faction.blueprints.all_tiers'));
  const allTiers = document.createElement('option');
  allTiers.value = 'all';
  allTiers.textContent = t('ui.faction.blueprints.all_tiers');
  tierSelect.append(allTiers);
  for (let n = 2; n <= 8; n += 1) {
    const opt = document.createElement('option');
    opt.value = String(n);
    opt.textContent = t('ui.faction.blueprints.tier', { tier: n });
    tierSelect.append(opt);
  }
  tierSelect.addEventListener('change', () => {
    factionTier = tierSelect.value;
    renderContent();
  });
  tierWrap.append(tierSelect);
  const deptFilterEl = document.createElement('div');
  deptFilterEl.className = 'shop-dept-filter shop-department-tabs';
  const filterEl = document.createElement('div');
  filterEl.className = 'shop-filters item-filters';
  toolbar.append(searchInput, sortSelect, tierWrap, filterEl);

  const hintEl = document.createElement('p');
  hintEl.className = 'shop-hint';
  const content = document.createElement('div');
  content.className = 'shop-content';

  wrap.append(head, wallet, noticesEl, tabs, deptFilterEl, toolbar, hintEl, content);
  root.replaceChildren(wrap);

  /** @type {any} */
  let shop = null;
  /** @type {any} */
  let character = null;
  /** @type {any[]} */
  let inventory = [];
  let activeTab = initial.tab === 'sell' || initial.tab === 'orders'
    ? initial.tab
    : 'buy';
  let activeFilter = typeof initial.filter === 'string' ? initial.filter : 'all';
  let activeDepartment = SHOP_DEPARTMENTS.some((dept) => dept.id === initial.department)
    ? /** @type {string} */ (initial.department)
    : 'regular';
  let search = '';
  let sort = 'default';
  /** @type {any[]} */
  let orders = [];
  /** @type {boolean} */
  let ordersLoaded = false;
  /** @type {string | null} */
  let ordersError = null;
  /** @type {any} */
  let factionState = null;
  let factionLoaded = false;
  let factionLoading = false;
  /** @type {string | null} */
  let factionError = null;
  let factionTier = 'all';
  /** @type {any} */
  let missionState = null;
  let missionLoaded = false;
  let missionLoading = false;
  /** @type {string | null} */
  let missionError = null;
  /** @type {any} */
  let labState = null;
  let labLoaded = false;
  let labLoading = false;
  /** @type {string | null} */
  let labError = null;
  /** @type {any} */
  let libraryState = null;
  let libraryLoaded = false;
  let libraryLoading = false;
  /** @type {string | null} */
  let libraryError = null;
  let deptBusy = false;
  /** @type {Map<string, string>} */
  const offerErrors = new Map();

  function syncTabs() {
    buyTabActive();
  }
  function buyTabActive() {
    for (const btn of tabButtons) {
      const active = btn.dataset.tab === activeTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    }
  }
  syncTabs();

  function persistView() {
    options.onStateChange?.({
      tab: activeTab,
      filter: activeFilter,
      department: activeDepartment,
    });
  }

  /** @param {any} value
 * @param {any} [delta] */
  function updateMoney(value, delta = 0) {
    const walletIcon = document.createElement('img');
    walletIcon.className = 'shop-wallet-icon';
    walletIcon.src = COST_ICONS.money;
    walletIcon.alt = '';
    moneyEl.replaceChildren(
      walletIcon,
      document.createTextNode(` ${t('ui.character.money', { money: value })}`),
    );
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
      'invalid_qty', 'invalid_price', 'not_owner', 'item_required',
    ];
    return code && known.includes(code)
      ? t(`ui.shop.error.${code}`)
      : t('ui.error.data');
  }

  /** @param {any} updated */
  function setCharacter(updated) {
    if (!updated) return;
    character = { ...character, ...updated };
    options.onCharacterUpdated?.(updated);
    updateMoney(character.money ?? 0);
  }

  async function reload() {
    errorEl.textContent = '';
    cityGainEl.textContent = '';
    const libraryRequest = typeof getLibraryState === 'function'
      ? getLibraryState().catch(() => null)
      : Promise.resolve(null);
    const [shopRes, charRes, invRes, factionRes, missionRes, labRes, libraryRes] = await Promise.all([
      getShop(shopId),
      getCharacter(),
      getInventory(),
      getFactionState().catch(() => null),
      getMissions().catch(() => null),
      getLabState().catch(() => null),
      libraryRequest,
    ]);
    if (shopRes.status !== 200) {
      errorEl.textContent = describeError(shopRes.data);
      shop = null;
      content.replaceChildren();
      return;
    }
    shop = shopRes.data.shop;
    if (charRes.status === 200) character = charRes.data.character;
    if (invRes.status === 200) inventory = invRes.data.items ?? [];
    factionLoading = false;
    if (factionRes && factionRes.status === 200 && factionRes.data) {
      factionState = factionRes.data;
      factionError = null;
      factionLoaded = true;
    } else {
      factionState = null;
      factionError = 'load';
      factionLoaded = false;
    }
    missionLoading = false;
    if (missionRes && missionRes.status === 200 && missionRes.data) {
      missionState = missionRes.data;
      missionError = null;
      missionLoaded = true;
    } else {
      missionState = null;
      missionError = 'load';
      missionLoaded = false;
    }
    labLoading = false;
    if (labRes && labRes.status === 200 && labRes.data) {
      labState = labRes.data;
      labError = null;
      labLoaded = true;
    } else {
      labState = null;
      labError = 'load';
      labLoaded = false;
    }
    libraryLoading = false;
    if (libraryRes && libraryRes.status === 200 && libraryRes.data) {
      libraryState = libraryRes.data;
      libraryError = null;
      libraryLoaded = true;
    } else if (libraryRes) {
      libraryState = null;
      libraryError = 'load';
      libraryLoaded = false;
    } else {
      libraryLoaded = true;
      libraryError = null;
    }
    title.textContent = t(shop.nameKey);
    starterEl.hidden = !shop.starterWeaponId;
    starterEl.textContent = shop.starterWeaponId
      ? t('ui.shop.faction_single_gun')
      : '';
    updateMoney(character?.money ?? 0);
    renderRank();
    renderImport();
    syncDeptFilter();
    renderContent();
    if (activeTab === 'orders') void loadOrders();
    if (activeTab === 'buy') {
      if (activeDepartment === 'library') void ensureLibraryLoaded();
      else if (activeDepartment === 'faction') void ensureFactionLoaded();
      else if (activeDepartment === 'office') void ensureMissionsLoaded();
      else if (activeDepartment === 'lab') void ensureLabLoaded();
    }
  }

  function sellableRows() {
    return inventory.filter((row) => {
      if (row.equippedSlot) return false;
      if (row.boundTo || row.item?.tags?.includes('bound')) return false;
      const rounds = ammoRounds(row);
      return rounds === null || rounds > 0;
    });
  }

  function availableCategories() {
    const source = activeTab === 'buy'
      ? (shop?.items ?? []).filter((/** @type {any} */ entry) => itemFaction(entry) === null)
      : activeTab === 'sell'
        ? sellableRows().map((/** @type {any} */ row) => row.item)
        : [];
    return new Set(source.map((/** @type {any} */ item) => itemCategory(item)));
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
    const titleEl = document.createElement('strong');
    titleEl.className = 'shop-import-title';
    titleEl.textContent = `📦 ${t(event.titleKey)}`;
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
    importEl.append(titleEl, discount, desc);
  }

  /** @param {any} entry */
  function matchesSearch(entry) {
    if (!search) return true;
    const name = t(entry.nameKey ?? `item.${entry.itemId}.name`).toLowerCase();
    return name.includes(search) || String(entry.itemId ?? '').toLowerCase().includes(search);
  }

  /** @param {any} entry */
  function matchesOfferSearch(entry) {
    if (!search) return true;
    const name = offerName(entry).toLowerCase();
    return name.includes(search)
      || String(entry.itemId ?? entry.id ?? '').toLowerCase().includes(search);
  }

  /** @param {any[]} entries
 * @returns {any[]} */
  function sortEntries(entries) {
    if (sort === 'default') return entries;
    const list = [...entries];
    if (sort === 'name') {
      list.sort((a, b) => t(a.nameKey ?? `item.${a.itemId}.name`)
        .localeCompare(t(b.nameKey ?? `item.${b.itemId}.name`)));
    } else if (sort === 'price_asc') {
      list.sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
    } else if (sort === 'price_desc') {
      list.sort((a, b) => (b.price ?? 0) - (a.price ?? 0));
    } else if (sort === 'stock') {
      list.sort((a, b) => (b.stock ?? 0) - (a.stock ?? 0));
    }
    return list;
  }

  /** @param {any} entry */
  function offerSortPrice(entry) {
    return Number(entry?.tokenPrice ?? entry?.price ?? entry?.priceMoney ?? 0);
  }

  /** @param {any[]} entries
   * @returns {any[]} */
  function sortOffers(entries) {
    const list = [...entries];
    /** @param {any} entry */
    const levelOf = (entry) => {
      const raw = entry?.requiredLevel ?? entry?.requirements?.level ?? entry?.tier;
      return raw === undefined || raw === null ? null : Number(raw);
    };
    /** @param {any} a @param {any} b */
    const byLevelThenName = (a, b) => {
      const la = levelOf(a);
      const lb = levelOf(b);
      if (la !== null || lb !== null) {
        const diff = (la ?? 0) - (lb ?? 0);
        if (diff !== 0) return diff;
        return offerName(a).localeCompare(offerName(b));
      }
      return 0;
    };
    if (sort === 'default') {
      list.sort(byLevelThenName);
    } else if (sort === 'name') {
      list.sort((a, b) => offerName(a).localeCompare(offerName(b)));
    } else if (sort === 'price_asc') {
      list.sort((a, b) => offerSortPrice(a) - offerSortPrice(b));
    } else if (sort === 'price_desc') {
      list.sort((a, b) => offerSortPrice(b) - offerSortPrice(a));
    } else if (sort === 'stock') {
      list.sort(byLevelThenName);
    }
    return list;
  }

  /** The territorial faction whose base city hosts this shop, if any. */
  function localFactionInfo() {
    const locationId = shop?.locationId ?? null;
    if (!locationId) return null;
    /** @type {any[]} */
    const candidates = [
      ...(shop?.factions ?? []),
      ...(factionState?.available ?? []),
      ...(factionState?.factions ?? []),
    ];
    return /** @type {any} */ (
      candidates.find((entry) => entry
        && entry.kind !== 'guild'
        && entry.baseLocationId === locationId)
      ?? null
    );
  }

  /** @returns {Map<string, number>} */
  function departmentCounts() {
    /** @type {Map<string, number>} */
    const counts = new Map();
    const shopItems = shop?.items ?? [];
    const local = localFactionInfo();
    const regularCount = shopItems.filter((/** @type {any} */ entry) => itemFaction(entry) === null).length;
    const factionStock = local
      ? shopItems.filter((/** @type {any} */ entry) => itemFaction(entry) === local.id).length
      : 0;
    const localBlueprints = local
      ? (factionState?.blueprints ?? []).filter(
          (/** @type {any} */ offer) => offer.factionId === local.id,
        ).length
      : 0;
    counts.set('regular', regularCount);
    counts.set('library', libraryState?.blueprints?.length ?? 0);
    counts.set('faction', factionStock + localBlueprints);
    if (missionState) {
      counts.set('office', (missionState.store?.length ?? 0) + (missionState.blueprints?.length ?? 0));
    } else {
      counts.set('office', 0);
    }
    counts.set('lab', labState?.blueprints?.length ?? 0);
    return counts;
  }

  function syncDeptFilter() {
    deptFilterEl.replaceChildren();
    deptFilterEl.setAttribute('role', 'tablist');
    deptFilterEl.hidden = activeTab !== 'buy';
    if (activeTab !== 'buy') return;
    const counts = departmentCounts();
    for (const dept of SHOP_DEPARTMENTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.className = `shop-dept-btn${activeDepartment === dept.id ? ' active' : ''}`;
      btn.dataset.dept = dept.id;
      btn.title = t(dept.hintKey);
      btn.setAttribute('aria-selected', String(activeDepartment === dept.id));
      const icon = document.createElement('img');
      icon.className = 'shop-dept-icon';
      icon.src = dept.icon;
      icon.alt = '';
      const label = document.createElement('span');
      label.className = 'shop-dept-label';
      label.textContent = t(dept.nameKey);
      const count = document.createElement('span');
      count.className = 'shop-dept-count';
      const n = counts.get(dept.id);
      count.textContent = n === undefined ? '' : `(${n})`;
      btn.append(icon, label, count);
      btn.addEventListener('click', () => {
        if (activeDepartment === dept.id) return;
        activeDepartment = dept.id;
        activeFilter = 'all';
        messageEl.textContent = '';
        errorEl.textContent = '';
        persistView();
        renderContent();
        if (activeDepartment === 'library') void ensureLibraryLoaded();
        else if (activeDepartment === 'faction') void ensureFactionLoaded();
        else if (activeDepartment === 'office') void ensureMissionsLoaded();
        else if (activeDepartment === 'lab') void ensureLabLoaded();
      });
      deptFilterEl.append(btn);
    }
  }

  async function ensureFactionLoaded() {
    if (factionLoaded || factionLoading) return;
    factionLoading = true;
    factionError = null;
    const res = await getFactionState().catch(() => ({ status: 0, data: null }));
    factionLoading = false;
    factionLoaded = true;
    if (res.status === 200 && res.data) factionState = res.data;
    else factionError = 'load';
    if (wrap.isConnected && activeTab === 'buy' && activeDepartment === 'faction') {
      renderContent();
    }
  }

  async function ensureMissionsLoaded() {
    if (missionLoaded || missionLoading) return;
    missionLoading = true;
    missionError = null;
    const res = await getMissions().catch(() => ({ status: 0, data: null }));
    missionLoading = false;
    missionLoaded = true;
    if (res.status === 200 && res.data) missionState = res.data;
    else missionError = 'load';
    if (wrap.isConnected && activeTab === 'buy' && activeDepartment === 'office') {
      renderContent();
    }
  }

  async function refreshMissions() {
    missionLoaded = false;
    missionLoading = false;
    await ensureMissionsLoaded();
  }

  async function ensureLabLoaded() {
    if (labLoaded || labLoading) return;
    labLoading = true;
    labError = null;
    const res = await getLabState().catch(() => ({ status: 0, data: null }));
    labLoading = false;
    labLoaded = true;
    if (res.status === 200 && res.data) labState = res.data;
    else labError = 'load';
    if (wrap.isConnected && activeTab === 'buy' && activeDepartment === 'lab') {
      renderContent();
    }
  }

  async function ensureLibraryLoaded() {
    if (libraryLoaded || libraryLoading) return;
    if (typeof getLibraryState !== 'function') {
      libraryLoaded = true;
      return;
    }
    libraryLoading = true;
    libraryError = null;
    const res = await getLibraryState().catch(() => ({ status: 0, data: null }));
    libraryLoading = false;
    libraryLoaded = true;
    if (res.status === 200 && res.data) libraryState = res.data;
    else libraryError = 'load';
    if (wrap.isConnected && activeTab === 'buy' && activeDepartment === 'library') {
      renderContent();
    }
  }

  function renderContent() {
    syncDeptFilter();
    if (!shop || !character) {
      filterEl.replaceChildren();
      content.replaceChildren();
      return;
    }
    const regularBuy = activeTab === 'buy' && activeDepartment === 'regular';
    const showFilters = regularBuy || activeTab === 'sell';
    const ordersTab = activeTab === 'orders';
    toolbar.hidden = ordersTab;
    sortSelect.hidden = ordersTab;
    tierWrap.hidden = !(
      activeTab === 'buy'
      && (activeDepartment === 'faction' || activeDepartment === 'lab')
    );
    tierSelect.value = factionTier;
    filterEl.hidden = !showFilters;
    if (showFilters) {
      const available = availableCategories();
      if (activeFilter !== 'all' && !available.has(activeFilter)) {
        activeFilter = 'all';
      }
      filterEl.replaceChildren(
        renderItemFilterBar(activeFilter, (next) => {
          activeFilter = next;
          persistView();
          syncDeptFilter();
          renderContent();
        }, available),
      );
    } else {
      filterEl.replaceChildren();
    }
    titleArt.src = activeTab === 'buy'
      ? (SHOP_DEPARTMENTS.find((dept) => dept.id === activeDepartment)?.icon
        ?? '/assets/icons/ui/compact/shop_regular.png')
      : '/assets/icons/ui/compact/shop_regular.png';
    titleArt.title = activeTab === 'buy'
      ? t(SHOP_DEPARTMENTS.find((dept) => dept.id === activeDepartment)?.nameKey ?? 'ui.shop.title')
      : t('ui.shop.title');
    hintEl.hidden = ordersTab;
    const hintText = t(
      activeTab === 'buy'
        ? activeDepartment === 'library'
          ? 'ui.library.hint'
          : activeDepartment === 'faction'
          ? 'ui.faction.blueprints.hint'
          : activeDepartment === 'office'
            ? 'ui.mission.store.hint'
            : activeDepartment === 'lab'
              ? 'ui.lab.hint'
              : 'ui.shop.hint.buy'
        : activeTab === 'sell'
          ? 'ui.shop.hint.sell'
          : 'ui.shop.orders.hint',
    );
    hintEl.textContent = hintText;
    hintEl.title = hintText;
    const scrollTop = content.scrollTop;
    content.replaceChildren();
    if (activeTab === 'buy') {
      if (activeDepartment === 'library') renderLibraryDepartment();
      else if (activeDepartment === 'faction') renderFactionDepartment();
      else if (activeDepartment === 'office') renderOfficeDepartment();
      else if (activeDepartment === 'lab') renderLabDepartment();
      else renderBuyTab(shop);
    } else if (activeTab === 'sell') {
      renderSellTab(shop);
    } else {
      renderOrdersTab(shop);
    }
    content.scrollTop = scrollTop;
  }

  /** @param {any} shopData */
  function renderBuyTab(shopData) {
    const allVisible = shopData.items.filter((/** @type {any} */ entry) =>
      matchesItemFilter(entry, activeFilter)
      && matchesSearch(entry)
      && itemFaction(entry) === null,
    );
    if (allVisible.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta shop-empty';
      empty.textContent = t('ui.filter.empty');
      content.append(empty);
      return;
    }
    content.append(buildShopTable(sortEntries(allVisible)));
  }

  /** @param {string | null | undefined} code */
  function factionErrorText(code) {
    /** @type {Record<string, string>} */
    const map = {
      not_at_base: 'ui.faction.blueprints.error.not_at_base',
      not_member: 'ui.faction.blueprints.error.not_member',
      reputation: 'ui.faction.blueprints.error.reputation',
      front_tokens: 'ui.faction.blueprints.error.front_tokens',
      not_found: 'ui.faction.blueprints.error.not_found',
      inventory_full: 'ui.inventory.error.inventory_full',
      needs_backpack: 'ui.inventory.error.needs_backpack',
    };
    return t((code && map[code]) ?? 'ui.error.data');
  }

  /** @param {string | null | undefined} code */
  function labErrorText(code) {
    /** @type {Record<string, string>} */
    const map = {
      not_in_city: 'ui.lab.error.not_in_city',
      reputation: 'ui.lab.error.reputation',
      not_enough_tokens: 'ui.lab.error.not_enough_tokens',
      not_found: 'ui.lab.error.not_found',
      inventory_full: 'ui.inventory.error.inventory_full',
      needs_backpack: 'ui.inventory.error.needs_backpack',
    };
    return t((code && map[code]) ?? 'ui.error.data');
  }

  /** @param {string | null | undefined} code */
  function officeErrorText(code) {
    /** @type {Record<string, string>} */
    const map = {
      not_at_office: 'ui.mission.store.error.not_at_office',
      not_enough_tokens: 'ui.mission.store.error.not_enough_tokens',
      not_enough_money: 'ui.mission.error.no_fee',
      inventory_full: 'ui.mission.store.error.inventory_full',
      needs_backpack: 'ui.mission.store.error.needs_backpack',
      not_found: 'ui.mission.store.error.not_found',
    };
    return t((code && map[code]) ?? 'ui.error.data');
  }

  /** @param {string | null} iconSrc @param {string} textKey */
  function shopGroupTitle(iconSrc, textKey) {
    const title = document.createElement('div');
    title.className = 'shop-group-title';
    if (iconSrc) {
      const icon = document.createElement('img');
      icon.className = 'shop-group-title-icon';
      icon.src = iconSrc;
      icon.alt = '';
      title.append(icon);
    }
    title.append(document.createTextNode(t(textKey)));
    return title;
  }

  /**
   * Same six-column row shell as buildShopTable, used by faction/office stock.
   * @param {{
   *   kind?: string,
   *   rowTitle?: string,
   *   iconEntry?: any,
   *   fallbackIcon?: string,
   *   name: string,
   *   badge?: string,
   *   stats?: string,
   *   statsHtml?: string,
   *   price?: string,
   *   priceParts?: CostPart[],
   *   priceExtras?: HTMLElement[],
   *   priceSub?: string,
   *   stock?: string,
   *   requirements?: string,
   *   requirementsParts?: CostPart[],
   *   requirementsMet?: boolean,
   *   lockReason?: string,
   *   action?: string,
   *   buttonClass?: string,
   *   disabled?: boolean,
   *   onBuy?: (btn: HTMLButtonElement) => void | Promise<void>,
   * }} opts
   */
  function buildOfferRow(opts) {
    const row = document.createElement('div');
    const blocked = Boolean(opts.lockReason || opts.disabled);
    row.className = `shop-row shop-offer-row${blocked ? ' disabled' : ''}`;
    if (opts.kind) row.dataset.offerKind = opts.kind;
    if (opts.rowTitle) row.title = opts.rowTitle;

    const icon = itemIcon(
      opts.iconEntry ?? {},
      opts.fallbackIcon ?? '❓',
      'shop-icon item-icon',
    );
    const name = document.createElement('span');
    name.className = 'shop-name';
    const nameTitle = document.createElement('span');
    nameTitle.className = 'shop-name-title';
    nameTitle.textContent = opts.name;
    name.append(nameTitle);
    if (opts.badge) {
      const badge = document.createElement('span');
      badge.className = 'shop-offer-badge';
      badge.textContent = opts.badge;
      name.append(' ', badge);
    }
    if (opts.statsHtml || opts.stats) {
      const stats = document.createElement('span');
      stats.className = 'shop-item-stats';
      if (opts.statsHtml) {
        stats.classList.add('shop-item-stats--armor');
        stats.innerHTML = opts.statsHtml;
      } else {
        stats.textContent = opts.stats ?? '';
      }
      name.append(stats);
    }
    if (opts.lockReason) {
      const reason = document.createElement('span');
      reason.className = 'shop-lock-reason';
      reason.textContent = opts.lockReason;
      name.append(reason);
    }

    const price = opts.priceParts && opts.priceParts.length > 0
      ? buildCostLine(opts.priceParts, 'shop-price')
      : document.createElement('span');
    if (!opts.priceParts || opts.priceParts.length === 0) {
      price.className = 'shop-price';
      price.textContent = opts.price ?? '—';
    }
    if (opts.priceExtras) price.append(...opts.priceExtras);
    if (opts.priceSub) {
      const sub = document.createElement('span');
      sub.className = 'shop-base-price';
      sub.textContent = opts.priceSub;
      price.append(' ', sub);
    }

    const meta = document.createElement('div');
    meta.className = 'shop-row-meta';
    meta.append(price);

    if (opts.stock !== undefined) {
      const stock = document.createElement('span');
      stock.className = `shop-stock${opts.stock === '∞' ? ' shop-stock--unlimited' : ''}`;
      stock.textContent = opts.stock;
      stock.title = t('ui.shop.column.stock');
      meta.append(stock);
    }

    const reqParts = opts.requirementsParts && opts.requirementsParts.length > 0
      ? opts.requirementsParts
      : opts.requirements
        ? [{ kind: 'text', text: opts.requirements }]
        : [];
    if (reqParts.length > 0) {
      const reqState = opts.requirementsMet === true
        ? ' met'
        : opts.requirementsMet === false
          ? ' unmet'
          : '';
      meta.append(buildCostLine(reqParts, `shop-requirements${reqState}`));
    }

    const actions = document.createElement('div');
    actions.className = 'shop-row-actions';
    const buy = document.createElement('button');
    buy.type = 'button';
    buy.className = `btn btn-secondary shop-buy-btn${opts.buttonClass ? ` ${opts.buttonClass}` : ''}`;
    buy.textContent = opts.action ?? t('ui.shop.button.buy');
    buy.disabled = blocked;
    buy.title = opts.lockReason || opts.rowTitle || opts.name;
    buy.addEventListener('click', () => {
      if (blocked) return;
      void opts.onBuy?.(buy);
    });
    actions.append(buy);

    row.append(icon, name, meta, actions);
    return row;
  }

  function renderFactionDepartment() {
    const section = document.createElement('section');
    section.className = 'shop-dept-panel shop-dept-faction';

    if (factionError) {
      const error = document.createElement('p');
      error.className = 'inline-error';
      error.textContent = t('ui.error.data');
      section.append(error);
      content.append(section);
      return;
    }
    if (!factionState) {
      const loading = document.createElement('p');
      loading.className = 'location-meta shop-empty';
      loading.textContent = t('ui.shop.loading');
      section.append(loading);
      content.append(section);
      return;
    }

    const local = localFactionInfo();
    const factionStock = local
      ? sortEntries((shop?.items ?? []).filter(
          (/** @type {any} */ entry) => itemFaction(entry) === local.id && matchesSearch(entry),
        ))
      : [];
    const offers = local
      ? sortOffers((factionState.blueprints ?? []).filter((/** @type {any} */ offer) => {
          if (offer.factionId !== local.id) return false;
          if (factionTier !== 'all' && String(offer.tier) !== factionTier) return false;
          return matchesOfferSearch(offer);
        }))
      : [];

    if (!local || (factionStock.length === 0 && offers.length === 0)) {
      const empty = document.createElement('p');
      empty.className = 'location-meta shop-empty';
      empty.textContent = !local
        ? t('ui.shop.faction.no_base')
        : t(search ? 'ui.filter.empty' : 'ui.faction.blueprints.empty');
      section.append(empty);
      content.append(section);
      return;
    }

    const table = buildShopTable([], null, true);
    if (factionStock.length > 0) {
      table.append(shopGroupTitle('/assets/icons/ui/compact/shop_regular.png', 'ui.shop.faction.stock_title'));
      buildShopTable(factionStock, table, false);
    }
    if (offers.length > 0) {
      const blueTitle = shopGroupTitle(
        '/assets/icons/ui/compact/office_blueprint.png',
        'ui.faction.blueprints.title',
      );
      const factionLabel = document.createElement('span');
      factionLabel.className = 'shop-group-meta';
      factionLabel.textContent = t(local.nameKey);
      blueTitle.append(factionLabel);
      table.append(blueTitle);
      /** @type {Map<string, any[]>} */
      const groupedOffers = new Map();
      for (const offer of offers) {
        const category = blueprintCategory(offer);
        if (!groupedOffers.has(category)) groupedOffers.set(category, []);
        groupedOffers.get(category)?.push(offer);
      }
      const categoryKeys = [
        ...BLUEPRINT_CATEGORY_ORDER,
        ...[...groupedOffers.keys()].filter((key) => !BLUEPRINT_CATEGORY_ORDER.includes(key)),
      ];
      for (const category of categoryKeys) {
        const categoryOffers = groupedOffers.get(category);
        if (!categoryOffers || categoryOffers.length === 0) continue;
        const categoryTitle = document.createElement('div');
        categoryTitle.className = 'shop-blueprint-category';
        categoryTitle.dataset.category = category;
        categoryTitle.textContent = category === 'other'
          ? t('ui.faction.blueprints.category_other')
          : t(`ui.weapon_category.${category}`);
        table.append(categoryTitle);
        for (const offer of categoryOffers) {
          const statsText = itemStatsText(offer);
          const level = blueprintLevel(offer);
          const badge = level
            ? `${t('ui.item.level', { level })} · ${t('ui.faction.blueprints.tier', { tier: offer.tier })}`
            : t('ui.faction.blueprints.tier', { tier: offer.tier });
          const lockReason = offerErrors.get(`faction:${offer.itemId}`)
            ?? (offer.canBuy ? '' : factionErrorText(offer.reason));
          const repMet = Number(offer.standing ?? 0) >= Number(offer.reputation ?? 0);
          table.append(buildOfferRow({
            kind: 'faction-blueprint',
            iconEntry: { iconImage: offer.iconImage ?? offer.weaponIconImage },
            fallbackIcon: '📜',
            name: offerName(offer),
            badge,
            stats: statsText,
            statsHtml: armorStatsHtml(offer),
            priceParts: [{
              kind: 'front',
              amount: offer.tokenPrice,
              title: t('ui.faction.blueprints.price', { n: offer.tokenPrice }),
            }],
            stock: '1',
            requirementsParts: [{
              kind: 'reputation',
              amount: offer.reputation,
              title: t('ui.faction.blueprints.rep_balance', {
                n: offer.reputation,
                have: offer.standing ?? 0,
              }),
            }],
            requirementsMet: repMet,
            rowTitle: blueprintTooltip(offer),
            lockReason,
            action: t('ui.faction.blueprints.buy'),
            buttonClass: 'faction-blueprint-buy',
            onBuy: async (btn) => {
              if (deptBusy) return;
              deptBusy = true;
              errorEl.textContent = '';
              messageEl.textContent = '';
              btn.disabled = true;
              const res = await buyFactionBlueprint(offer.itemId).catch(() => ({ status: 0, data: null }));
              deptBusy = false;
              if (res.status === 200 && res.data) {
                factionState = {
                  ...factionState,
                  frontTokens: res.data.frontTokens,
                  blueprints: res.data.blueprints,
                };
                if (res.data.character) setCharacter(res.data.character);
                offerErrors.delete(`faction:${offer.itemId}`);
                audio.playBuy();
                messageEl.textContent = t('ui.faction.blueprints.bought', { name: offerName(offer) });
                renderContent();
                return;
              }
              const text = factionErrorText(res.data?.error);
              offerErrors.set(`faction:${offer.itemId}`, text);
              errorEl.textContent = text;
              renderContent();
            },
          }));
        }
      }
    }
    section.append(table);
    content.append(section);
  }

  function renderOfficeDepartment() {
    const section = document.createElement('section');
    section.className = 'shop-dept-panel shop-dept-office';

    if (missionError) {
      const error = document.createElement('p');
      error.className = 'inline-error';
      error.textContent = t('ui.error.data');
      section.append(error);
      content.append(section);
      return;
    }
    if (!missionState) {
      const loading = document.createElement('p');
      loading.className = 'location-meta shop-empty';
      loading.textContent = t('ui.shop.loading');
      section.append(loading);
      content.append(section);
      return;
    }
    if (!missionState.officeLocationId) {
      const empty = document.createElement('p');
      empty.className = 'location-meta shop-empty';
      empty.textContent = t('ui.mission.store.error.not_at_office');
      section.append(empty);
      content.append(section);
      return;
    }

    const storeOffers = sortOffers((missionState.store ?? []).filter(matchesOfferSearch));
    const blueprintOffers = sortOffers((missionState.blueprints ?? []).filter(matchesOfferSearch));
    if (storeOffers.length === 0 && blueprintOffers.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta shop-empty';
      empty.textContent = t(search ? 'ui.filter.empty' : 'ui.mission.store.empty');
      section.append(empty);
      content.append(section);
      return;
    }

    const table = buildShopTable([], null, true);
    const tokensBalance = missionState?.tokens ?? 0;
    const moneyBalance = character?.money ?? missionState?.money ?? 0;
    if (storeOffers.length > 0) {
      const storeTitle = shopGroupTitle('/assets/icons/ui/compact/office_store.png', 'ui.mission.store.title');
      const meta = document.createElement('span');
      meta.className = 'shop-group-meta shop-office-tokens';
      meta.title = t('ui.mission.store.hint');
      const parts = [t('ui.mission.tokens', { n: tokensBalance })];
      if (missionState.military?.rank) {
        parts.push(t('ui.mission.rank_status', {
          rank: t(missionState.military.rank.nameKey),
          count: missionState.military.totalMissions,
        }));
      }
      meta.textContent = parts.join(' · ');
      storeTitle.append(meta);
      table.append(storeTitle);
      for (const offer of storeOffers) {
        const missing = tokensBalance < offer.price;
        const lockReason = offerErrors.get(`store:${offer.id}`)
          ?? (missing ? t('ui.mission.store.error.not_enough_tokens') : '');
        const title = [
          `${t(offer.nameKey)} ×${offer.qty}`,
          offer.descriptionKey ? t(offer.descriptionKey) : '',
          t('ui.mission.store.price', { n: offer.price }),
        ].filter(Boolean).join('\n');
        table.append(buildOfferRow({
          kind: 'office-store',
          iconEntry: offer,
          fallbackIcon: '📦',
          name: `${t(offer.nameKey)} ×${offer.qty}`,
          priceParts: [{
            kind: 'operation',
            amount: offer.price,
            title: t('ui.mission.store.price', { n: offer.price }),
          }],
          stock: '∞',
          rowTitle: title,
          lockReason,
          action: t('ui.mission.store.buy'),
          buttonClass: 'mission-store-buy',
          onBuy: async (btn) => {
            if (deptBusy) return;
            deptBusy = true;
            errorEl.textContent = '';
            messageEl.textContent = '';
            btn.disabled = true;
            const res = await missionStoreBuy(offer.id).catch(() => ({ status: 0, data: null }));
            deptBusy = false;
            if (res.status === 200) {
              if (res.data?.character) setCharacter(res.data.character);
              if (missionState) {
                missionState = { ...missionState, tokens: res.data?.tokens ?? missionState.tokens };
              }
              offerErrors.delete(`store:${offer.id}`);
              audio.playBuy();
              messageEl.textContent = t('ui.mission.store.bought', {
                item: t(offer.nameKey),
                qty: offer.qty,
              });
              renderContent();
              return;
            }
            const text = officeErrorText(res.data?.error);
            offerErrors.set(`store:${offer.id}`, text);
            errorEl.textContent = text;
            renderContent();
          },
        }));
      }
    }
    if (blueprintOffers.length > 0) {
      table.append(shopGroupTitle('/assets/icons/ui/compact/office_blueprint.png', 'ui.mission.blueprints.title'));
      for (const offer of blueprintOffers) {
        const missingMoney = moneyBalance < offer.priceMoney;
        const missingTokens = tokensBalance < offer.priceTokens;
        const lockReason = offerErrors.get(`blueprint:${offer.id}`)
          ?? (missingMoney
            ? t('ui.mission.blueprints.error.not_enough_money')
            : missingTokens
              ? t('ui.mission.blueprints.error.not_enough_tokens')
              : '');
        const expiry = offer.expiresAt ? formatOfferExpiry(offer.expiresAt) : '';
        const output = offer.output ?? null;
        const level = blueprintLevel(output) || blueprintLevel(offer);
        const badge = level
          ? `${t('ui.item.level', { level })} · ${t('ui.mission.blueprints.tier', { tier: offer.tier })}`
          : t('ui.mission.blueprints.tier', { tier: offer.tier });
        table.append(buildOfferRow({
          kind: 'office-blueprint',
          iconEntry: offer,
          fallbackIcon: '📜',
          name: t(offer.nameKey),
          badge,
          priceParts: [
            {
              kind: 'money',
              amount: offer.priceMoney,
              title: t('ui.character.money', { money: offer.priceMoney }),
            },
            {
              kind: 'operation',
              amount: offer.priceTokens,
              title: t('ui.mission.tokens', { n: offer.priceTokens }),
            },
          ],
          stock: '1',
          requirementsParts: expiry ? [{
            kind: 'timer',
            text: expiry,
            title: t('ui.mission.blueprints.expires', { time: expiry }),
          }] : [],
          rowTitle: blueprintTooltip(offer, output),
          lockReason,
          action: t('ui.shop.button.buy'),
          buttonClass: 'mission-blueprint-buy',
          onBuy: async (btn) => {
            if (deptBusy) return;
            deptBusy = true;
            errorEl.textContent = '';
            messageEl.textContent = '';
            btn.disabled = true;
            const res = await missionBlueprintBuy(offer.id).catch(() => ({ status: 0, data: null }));
            deptBusy = false;
            if (res.status === 200) {
              if (res.data?.character) setCharacter(res.data.character);
              offerErrors.delete(`blueprint:${offer.id}`);
              audio.playBuy();
              messageEl.textContent = t('ui.mission.blueprints.bought', {
                name: t(offer.nameKey),
              });
              await refreshMissions();
              renderContent();
              return;
            }
            const text = officeErrorText(res.data?.error);
            offerErrors.set(`blueprint:${offer.id}`, text);
            errorEl.textContent = text;
            renderContent();
          },
        }));
      }
    }
    section.append(table);
    content.append(section);
  }

  /** @param {string | null | undefined} code */
  function libraryErrorText(code) {
    /** @type {Record<string, string>} */
    const map = {
      not_in_city: 'ui.library.error.not_in_city',
      not_enough_money: 'ui.library.error.not_enough_money',
      not_found: 'ui.library.error.not_found',
      inventory_full: 'ui.inventory.error.inventory_full',
      needs_backpack: 'ui.inventory.error.needs_backpack',
    };
    return t((code && map[code]) ?? 'ui.error.data');
  }

  function renderLibraryDepartment() {
    const section = document.createElement('section');
    section.className = 'shop-dept-panel shop-dept-library';

    if (libraryError) {
      const error = document.createElement('p');
      error.className = 'inline-error';
      error.textContent = t('ui.error.data');
      section.append(error);
      content.append(section);
      return;
    }
    if (!libraryState) {
      const loading = document.createElement('p');
      loading.className = 'location-meta shop-empty';
      loading.textContent = t('ui.shop.loading');
      section.append(loading);
      content.append(section);
      return;
    }

    const offers = sortOffers((libraryState.blueprints ?? []).filter((/** @type {any} */ offer) => {
      if (factionTier !== 'all' && String(offer.tier) !== factionTier) return false;
      return matchesOfferSearch(offer);
    }));
    if (offers.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta shop-empty';
      empty.textContent = t(search ? 'ui.filter.empty' : 'ui.library.empty');
      section.append(empty);
      content.append(section);
      return;
    }

    const table = buildShopTable([], null, true);
    const groups = [
      { key: 'weapon', titleKey: 'ui.library.group.weapons' },
      { key: 'armor', titleKey: 'ui.library.group.armor' },
    ];
    for (const group of groups) {
      const list = offers.filter((/** @type {any} */ offer) => offer.type === group.key);
      if (list.length === 0) continue;
      table.append(shopGroupTitle('/assets/icons/ui/compact/office_blueprint.png', group.titleKey));
      for (const offer of list) {
        const statsText = itemStatsText(offer);
        const level = blueprintLevel(offer);
        const lockReason = offerErrors.get(`library:${offer.itemId}`)
          ?? (offer.canBuy ? '' : libraryErrorText(offer.reason));
        table.append(buildOfferRow({
          kind: 'library-blueprint',
          iconEntry: { iconImage: offer.iconImage ?? offer.outputIconImage },
          fallbackIcon: '📜',
          name: offerName(offer),
          stats: statsText,
          statsHtml: armorStatsHtml(offer),
          badge: level ? t('ui.item.level', { level }) : '',
          priceParts: [{
            kind: 'money',
            amount: offer.price,
            title: t('ui.library.price', { n: offer.price }),
          }],
          stock: '1',
          rowTitle: blueprintTooltip(offer),
          lockReason,
          action: t('ui.shop.button.buy'),
          buttonClass: 'library-blueprint-buy',
          onBuy: async (btn) => {
            if (deptBusy) return;
            deptBusy = true;
            errorEl.textContent = '';
            messageEl.textContent = '';
            btn.disabled = true;
            const res = await buyLibraryBlueprint(offer.itemId).catch(() => ({ status: 0, data: null }));
            deptBusy = false;
            if (res.status === 200 && res.data) {
              libraryState = {
                ...libraryState,
                money: res.data.money ?? libraryState.money,
                blueprints: res.data.blueprints ?? libraryState.blueprints,
              };
              if (res.data.character) setCharacter(res.data.character);
              offerErrors.delete(`library:${offer.itemId}`);
              audio.playBuy();
              messageEl.textContent = t('ui.library.bought', { name: offerName(offer) });
              renderContent();
              return;
            }
            const text = libraryErrorText(res.data?.error);
            offerErrors.set(`library:${offer.itemId}`, text);
            errorEl.textContent = text;
            renderContent();
          },
        }));
      }
    }
    section.append(table);
    content.append(section);
  }

  function renderLabDepartment() {
    const section = document.createElement('section');
    section.className = 'shop-dept-panel shop-dept-lab';

    if (labError) {
      const error = document.createElement('p');
      error.className = 'inline-error';
      error.textContent = t('ui.error.data');
      section.append(error);
      content.append(section);
      return;
    }
    if (!labState) {
      const loading = document.createElement('p');
      loading.className = 'location-meta shop-empty';
      loading.textContent = t('ui.shop.loading');
      section.append(loading);
      content.append(section);
      return;
    }

    const offers = sortOffers((labState.blueprints ?? []).filter((/** @type {any} */ offer) => {
      if (factionTier !== 'all' && String(offer.tier) !== factionTier) return false;
      return matchesOfferSearch(offer);
    }));

    if (offers.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta shop-empty';
      empty.textContent = t(search ? 'ui.filter.empty' : 'ui.lab.empty');
      section.append(empty);
      content.append(section);
      return;
    }

    const table = buildShopTable([], null, true);
    /** @type {Map<string, any[]>} */
    const groups = new Map();
    for (const offer of offers) {
      const series = LAB_SERIES_ORDER.includes(offer.series) ? offer.series : 'energy';
      if (!groups.has(series)) groups.set(series, []);
      groups.get(series)?.push(offer);
    }
    for (const series of LAB_SERIES_ORDER) {
      const list = groups.get(series);
      if (!list || list.length === 0) continue;
      const heading = document.createElement('div');
      heading.className = 'shop-blueprint-category';
      heading.dataset.series = series;
      heading.textContent = t(`ui.lab.series.${series}`);
      table.append(heading);
      for (const offer of list) {
        const statsText = itemStatsText(offer);
        const level = blueprintLevel(offer);
        const badge = level
          ? `${t('ui.item.level', { level })} · ${t('ui.faction.blueprints.tier', { tier: offer.tier })}`
          : t('ui.faction.blueprints.tier', { tier: offer.tier });
        const lockReason = offerErrors.get(`lab:${offer.itemId}`)
          ?? (offer.canBuy ? '' : labErrorText(offer.reason));
        const repMet = Number(offer.standing ?? 0) >= Number(offer.reputation ?? 0);
        table.append(buildOfferRow({
          kind: 'lab-blueprint',
          iconEntry: { iconImage: offer.iconImage ?? offer.weaponIconImage },
          fallbackIcon: '📜',
          name: offerName(offer),
          badge,
          stats: statsText,
          statsHtml: armorStatsHtml(offer),
          priceParts: [{
            kind: 'front',
            amount: offer.tokenPrice,
            title: t('ui.lab.price_tokens', { n: offer.tokenPrice }),
          }],
          stock: '1',
          requirementsParts: [{
            kind: 'reputation',
            amount: offer.reputation,
            title: t('ui.lab.requirement', {
              guild: t(offer.guildNameKey ?? `faction.${offer.guildId}.name`),
              n: offer.reputation,
            }),
          }],
          requirementsMet: repMet,
          rowTitle: blueprintTooltip(offer),
          lockReason,
          action: t('ui.shop.button.buy'),
          buttonClass: 'lab-blueprint-buy',
          onBuy: async (btn) => {
            if (deptBusy) return;
            deptBusy = true;
            errorEl.textContent = '';
            messageEl.textContent = '';
            btn.disabled = true;
            const res = await buyLabBlueprint(offer.itemId).catch(() => ({ status: 0, data: null }));
            deptBusy = false;
            if (res.status === 200 && res.data) {
              labState = {
                ...labState,
                blueprints: res.data.blueprints ?? labState.blueprints,
                guilds: res.data.guilds ?? labState.guilds,
                money: res.data.money ?? labState.money,
              };
              if (res.data.character) setCharacter(res.data.character);
              offerErrors.delete(`lab:${offer.itemId}`);
              audio.playBuy();
              messageEl.textContent = t('ui.lab.bought', { name: offerName(offer) });
              renderContent();
              return;
            }
            const text = labErrorText(res.data?.error);
            offerErrors.set(`lab:${offer.itemId}`, text);
            errorEl.textContent = text;
            renderContent();
          },
        }));
      }
    }
    section.append(table);
    content.append(section);
  }

  /** @param {any} shopData */
  function renderOrdersTab(shopData) {
    const section = document.createElement('section');
    section.className = 'shop-orders';
    const heading = document.createElement('h3');
    heading.className = 'shop-orders-title';
    heading.textContent = t('ui.shop.orders.title');
    const hint = document.createElement('p');
    hint.className = 'location-meta';
    hint.textContent = t('ui.shop.orders.hint');
    section.append(heading, hint);

    const form = document.createElement('div');
    form.className = 'shop-order-form';
    const itemLabel = document.createElement('label');
    itemLabel.className = 'shop-order-field';
    itemLabel.append(document.createTextNode(t('ui.shop.orders.item')));
    const select = document.createElement('select');
    select.className = 'shop-order-item';
    const catalog = [...shopData.items]
      .filter((/** @type {any} */ row) => row.type !== 'recipe')
      .sort((/** @type {any} */ a, /** @type {any} */ b) => t(a.nameKey ?? `item.${a.itemId}.name`)
        .localeCompare(t(b.nameKey ?? `item.${b.itemId}.name`)));
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = '—';
    select.append(placeholder);
    for (const entry of catalog) {
      const option = document.createElement('option');
      option.value = entry.itemId;
      option.textContent = t(entry.nameKey ?? `item.${entry.itemId}.name`);
      select.append(option);
    }
    const searchOrder = document.createElement('input');
    searchOrder.type = 'search';
    searchOrder.className = 'shop-order-search';
    searchOrder.placeholder = t('ui.shop.search_placeholder');
    searchOrder.setAttribute('aria-label', t('ui.shop.search_placeholder'));
    const filterOptions = () => {
      const q = searchOrder.value.trim().toLowerCase();
      for (const option of [...select.options]) {
        if (!option.value) continue;
        const label = option.textContent ?? '';
        const def = catalog.find((entry) => entry.itemId === option.value);
        option.hidden = Boolean(q) && !label.toLowerCase().includes(q)
          && !String(def?.itemId ?? '').includes(q);
      }
    };
    searchOrder.addEventListener('input', filterOptions);
    itemLabel.append(searchOrder, select);

    const qtyLabel = document.createElement('label');
    qtyLabel.className = 'shop-order-field shop-order-field-sm';
    qtyLabel.append(document.createTextNode(t('ui.shop.orders.qty')));
    const qtyInput = document.createElement('input');
    qtyInput.type = 'number';
    qtyInput.min = '1';
    qtyInput.max = '999';
    qtyInput.value = '1';
    qtyInput.className = 'shop-order-qty';
    qtyInput.setAttribute('aria-label', t('ui.shop.orders.qty'));
    qtyLabel.append(qtyInput);

    const priceLabel = document.createElement('label');
    priceLabel.className = 'shop-order-field shop-order-field-sm';
    priceLabel.append(document.createTextNode(t('ui.shop.orders.price')));
    const priceInput = document.createElement('input');
    priceInput.type = 'number';
    priceInput.min = '1';
    priceInput.value = '1';
    priceInput.className = 'shop-order-price';
    priceInput.setAttribute('aria-label', t('ui.shop.orders.price'));
    priceLabel.append(priceInput);

    const totalEl = document.createElement('p');
    totalEl.className = 'shop-order-total';
    const create = document.createElement('button');
    create.type = 'button';
    create.className = 'btn shop-order-create';
    let orderBusy = false;
    const syncOrderForm = () => {
      const qtyValue = Number(qtyInput.value);
      const priceValue = Number(priceInput.value);
      const valid =
        select.value !== '' &&
        Number.isInteger(qtyValue) && qtyValue >= 1 && qtyValue <= 999 &&
        Number.isInteger(priceValue) && priceValue >= 1;
      const total = valid ? qtyValue * priceValue : 0;
      totalEl.textContent = valid
        ? t('ui.shop.orders.total', { total })
        : '';
      const affordable = valid && (character?.money ?? 0) >= total;
      create.disabled = orderBusy || !valid || !affordable;
      create.textContent = valid
        ? t('ui.shop.orders.create_total', { total })
        : t('ui.shop.orders.create');
      create.title = !valid
        ? t('ui.shop.orders.error.invalid_qty')
        : !affordable
          ? t('ui.shop.error.not_enough_money')
          : '';
    };
    select.addEventListener('change', syncOrderForm);
    qtyInput.addEventListener('input', syncOrderForm);
    priceInput.addEventListener('input', syncOrderForm);
    create.addEventListener('click', async () => {
      if (orderBusy) return;
      errorEl.textContent = '';
      messageEl.textContent = '';
      orderBusy = true;
      syncOrderForm();
      const res = await createShopOrder(
        shopData.id,
        select.value,
        Number(qtyInput.value),
        Number(priceInput.value),
      ).catch(() => ({ status: 0, data: null }));
      orderBusy = false;
      syncOrderForm();
      if (res.status === 200) {
        messageEl.textContent = t('ui.shop.orders.created');
        if (res.data?.character) setCharacter(res.data.character);
        await reload();
        return;
      }
      errorEl.textContent = describeOrderError(res.data?.error);
    });
    syncOrderForm();
    form.append(itemLabel, qtyLabel, priceLabel, totalEl, create);
    section.append(form);

    const list = document.createElement('div');
    list.className = 'shop-orders-list';
    section.append(list);
    renderOrdersInto(list);
    content.append(section);
  }

  /** @param {any} code */
  function describeOrderError(code) {
    const known = ['not_enough_money', 'invalid_qty', 'invalid_price', 'not_found', 'not_owner'];
    return code && known.includes(code)
      ? t(`ui.shop.orders.error.${code}`)
      : t('ui.shop.orders.error.generic');
  }

  async function loadOrders() {
    ordersLoaded = false;
    const res = await getShopOrders(shopId).catch(() => ({ status: 0, data: null }));
    ordersLoaded = true;
    if (res.status !== 200 || !res.data) {
      orders = [];
      ordersError = 'load';
    } else {
      ordersError = null;
      orders = res.data.orders ?? [];
    }
    const list = content.querySelector('.shop-orders-list');
    if (list) renderOrdersInto(list);
  }

  /** @param {any} list */
  function renderOrdersInto(list) {
    list.replaceChildren();
    if (!ordersLoaded && orders.length === 0) {
      const loading = document.createElement('p');
      loading.className = 'location-meta';
      loading.textContent = t('ui.shop.orders.loading');
      list.append(loading);
      return;
    }
    if (ordersError) {
      const error = document.createElement('p');
      error.className = 'location-meta';
      error.textContent = t('ui.shop.orders.error.generic');
      list.append(error);
      return;
    }
    if (orders.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.shop.orders.empty');
      list.append(empty);
      return;
    }
    const table = document.createElement('div');
    table.className = 'shop-orders-table';
    for (const order of /** @type {any[]} */ (orders)) {
      const row = document.createElement('div');
      row.className = 'shop-order-row';
      const entry = shop?.items?.find((/** @type {any} */ item) => item.itemId === order.itemId);
      const name = document.createElement('span');
      name.className = 'shop-order-name';
      name.textContent = t(entry?.nameKey ?? `item.${order.itemId}.name`);
      const meta = document.createElement('span');
      meta.className = 'shop-order-meta';
      meta.textContent = `${order.remaining}/${order.qty} × ${order.price}`;
      const buyer = document.createElement('span');
      buyer.className = 'shop-order-buyer';
      buyer.textContent = order.agent
        ? t('ui.shop.orders.agent')
        : t('ui.shop.orders.buyer', { name: order.buyerName ?? '—' });
      row.append(name, meta, buyer);
      if (order.mine) {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'btn btn-secondary shop-order-cancel';
        cancel.textContent = t('ui.shop.orders.cancel');
        cancel.dataset.confirm = '0';
        cancel.addEventListener('click', async () => {
          if (cancel.dataset.confirm !== '1') {
            cancel.dataset.confirm = '1';
            cancel.textContent = t('ui.shop.orders.cancel_confirm');
            return;
          }
          cancel.disabled = true;
          const res = await cancelShopOrder(shopId, order.id).catch(() => ({ status: 0, data: null }));
          if (res.status === 200) {
            messageEl.textContent = t('ui.shop.orders.cancelled_refund', {
              refund: res.data?.refund ?? 0,
            });
            if (res.data?.character) setCharacter(res.data.character);
            await reload();
          } else {
            cancel.disabled = false;
            cancel.dataset.confirm = '0';
            cancel.textContent = t('ui.shop.orders.cancel');
            errorEl.textContent = describeOrderError(res.data?.error);
          }
        });
        row.append(cancel);
      }
      table.append(row);
    }
    list.append(table);
  }

  /** @param {any} entry
 * @param {any} buyable
 * @param {any} unlocked
 * @param {any} met */
  function lockReason(entry, buyable, unlocked, met) {
    if (buyable) return '';
    if (!unlocked) return t('ui.shop.department.locked', { rep: entry.requiredRep ?? 0 });
    if (entry.stock <= 0) return t('ui.shop.error.out_of_stock');
    if ((character?.money ?? 0) < entry.price) return t('ui.shop.error.not_enough_money');
    if (!met) return t('ui.shop.error.requirements_not_met');
    return '';
  }

  /**
   * @param {any[]} entries
   * @param {HTMLElement | null} [existing]
   * @param {boolean} [_withHeader]
   */
  function buildShopTable(entries, existing = null, _withHeader = true) {
    const table = existing ?? document.createElement('div');
    table.className = 'shop-table';

    for (const entry of entries) {
      const met = requirementsMet(
        character ?? { money: 0, level: 1 },
        entry.requirements,
      );
      const unlocked = entry.unlocked !== false;
      const price = Number(entry.price ?? 0);
      const stackable = !['weapon', 'armor', 'backpack'].includes(entry.type);
      const maxQty = Math.max(1, entry.stock);
      let qty = 1;
      const buyable =
        unlocked && entry.stock > 0 && (character?.money ?? 0) >= price && met;
      const row = document.createElement('div');
      row.className = `shop-row${buyable ? '' : ' disabled'}${unlocked ? '' : ' locked'}${
        isOverLevel(entry, character?.level ?? 0) ? ' item-over-level' : ''
      }`;

      const icon = itemIcon(entry, '❓', 'shop-icon item-icon');

      const name = document.createElement('span');
      name.className = 'shop-name';
      name.style.color = RARITY_COLORS[entry.rarity ?? ''] ?? RARITY_COLORS.common;
      const nameTitle = document.createElement('span');
      nameTitle.className = 'shop-name-title';
      nameTitle.textContent = t(entry.nameKey ?? `item.${entry.itemId}.name`);
      name.append(nameTitle);
      const factionTag = itemFaction(entry);
      if (factionTag) {
        const badge = document.createElement('span');
        badge.className = 'shop-offer-badge shop-faction-badge';
        badge.textContent = t(`faction.${factionTag}.name`);
        name.append(' ', badge);
      }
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
      const statsHtml = armorStatsHtml(entry);
      if (statsHtml || stats) {
        const line = document.createElement('span');
        line.className = 'shop-item-stats';
        if (statsHtml) {
          line.classList.add('shop-item-stats--armor');
          line.innerHTML = statsHtml;
        } else {
          line.textContent = stats;
        }
        name.append(line);
      }
      // v1.99.5: tooltips answer "what is this, what does it give, price".
      name.title = [
        t(entry.nameKey ?? `item.${entry.itemId}.name`),
        entry.descriptionKey ? t(entry.descriptionKey) : '',
        stats,
        requirementText(entry.requirements),
        t('ui.inventory.detail.price', { price: entry.price }),
      ].filter(Boolean).join('\n');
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
      if (!buyable) {
        const reason = lockReason(entry, buyable, unlocked, met);
        if (reason) {
          const note = document.createElement('span');
          note.className = 'shop-lock-reason';
          note.textContent = reason;
          name.append(note);
        }
      }
      if ((entry.lotQty ?? 0) > 0) {
        const lotsBtn = document.createElement('button');
        lotsBtn.type = 'button';
        lotsBtn.className = 'btn btn-secondary shop-lots-btn';
        lotsBtn.textContent = t('ui.shop.lots.button', { n: entry.lotQty ?? 0 });
        lotsBtn.addEventListener('click', async () => {
          const existing = row.querySelector('.shop-lots-list');
          if (lotsBtn.dataset.open === '1') {
            existing?.remove();
            lotsBtn.dataset.open = '0';
            return;
          }
          if (existing) existing.remove();
          const res = await getShopLots(shop?.id ?? '', entry.itemId);
          const box = document.createElement('div');
          box.className = 'shop-lots-list';
          if (res.status === 200 && res.data) {
            const lots = /** @type {any[]} */ (res.data.lots ?? []);
            lots.forEach((lot, index) => {
              const line = document.createElement('div');
              line.className = `shop-lot-row${index === 0 ? ' is-best' : ''}`;
              const price = buildCostLine([
                {
                  kind: 'money',
                  amount: lot.price,
                  title: t('ui.character.money', { money: lot.price }),
                },
              ], 'shop-lot-price');
              const qtyEl = document.createElement('span');
              qtyEl.className = 'shop-lot-qty';
              qtyEl.textContent = `×${lot.qty}`;
              const sellerName = lot.sellerName ?? t('ui.shop.lots.shop');
              const seller = document.createElement('span');
              seller.className = 'shop-lot-seller';
              seller.textContent = sellerName;
              seller.title = t('ui.shop.lots.seller', { name: sellerName });
              line.append(price, qtyEl, seller);
              box.append(line);
            });
          }
          if (box.children.length === 0) {
            box.textContent = t('ui.shop.lots.empty');
          }
          lotsBtn.dataset.open = '1';
          row.append(box);
        });
        name.append(' ', lotsBtn);
      }

      const priceEl = buildCostLine([
        {
          kind: 'money',
          amount: entry.price,
          title: `${t(entry.nameKey ?? `item.${entry.itemId}.name`)} — ${entry.price}`,
        },
      ], 'shop-price');
      if (entry.basePrice !== undefined && entry.basePrice !== entry.price) {
        const base = document.createElement('span');
        base.className = 'shop-base-price';
        base.textContent = t('ui.shop.base_price', { price: entry.basePrice });
        priceEl.append(base);
      }
      if (entry.inflation > 0) {
        const inflation = document.createElement('span');
        inflation.className = 'shop-inflation';
        inflation.textContent = t('ui.shop.inflation', { percent: entry.inflation });
        priceEl.append(inflation);
      }

      const stock = document.createElement('span');
      stock.className = 'shop-stock';
      stock.textContent = String(entry.stock);
      stock.title = t('ui.shop.column.stock');

      const meta = document.createElement('div');
      meta.className = 'shop-row-meta';
      meta.append(priceEl, stock);

      /** @type {CostPart[]} */
      const reqParts = [];
      if (!unlocked) {
        reqParts.push({
          kind: 'reputation',
          amount: entry.requiredRep ?? 0,
          title: t('ui.shop.department.locked', { rep: entry.requiredRep ?? 0 }),
        });
      }
      const baseRequirement = requirementText(entry.requirements);
      if (baseRequirement) reqParts.push({ kind: 'text', text: baseRequirement });
      if (reqParts.length > 0) {
        meta.append(buildCostLine(reqParts, `shop-requirements${met && unlocked ? '' : ' unmet'}`));
      }

      const actions = document.createElement('div');
      actions.className = 'shop-row-actions';
      /** @type {HTMLInputElement | null} */
      let qtyInput = null;
      const buyBtn = document.createElement('button');
      buyBtn.className = 'btn btn-secondary shop-buy-btn';
      buyBtn.textContent = t('ui.shop.button.buy');
      buyBtn.title = `${t(entry.nameKey ?? `item.${entry.itemId}.name`)} — ${entry.price}`;
      let busy = false;
      const syncBuyButton = () => {
        const total = totalForQty(entry, qty);
        buyBtn.textContent = qty > 1
          ? t('ui.shop.button.buy_qty', { n: qty, total })
          : t('ui.shop.button.buy');
        buyBtn.disabled = busy || !buyable || (character?.money ?? 0) < total;
        if (qty > 1 && (character?.money ?? 0) < total) {
          buyBtn.title = t('ui.shop.error.not_enough_money');
        } else if (!buyable) {
          buyBtn.title = lockReason(entry, buyable, unlocked, met);
        }
      };
      if (stackable) {
        qtyInput = document.createElement('input');
        qtyInput.type = 'number';
        qtyInput.className = 'shop-qty-input';
        qtyInput.min = '1';
        qtyInput.max = String(maxQty);
        qtyInput.value = '1';
        qtyInput.setAttribute('aria-label', t('ui.shop.qty'));
        qtyInput.addEventListener('input', () => {
          const parsed = Math.floor(Number(qtyInput?.value));
          qty = Number.isFinite(parsed) ? Math.min(maxQty, Math.max(1, parsed)) : 1;
          if (qtyInput) qtyInput.value = String(qty);
          syncBuyButton();
        });
        actions.append(qtyInput);
      }
      syncBuyButton();
      buyBtn.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        errorEl.textContent = '';
        messageEl.textContent = '';
        cityGainEl.textContent = '';
        syncBuyButton();
        const estimate = totalForQty(entry, qty);
        const res = qty === 1
          ? await buyItem(shopId, entry.itemId).catch(() => ({ status: 0, data: null }))
          : await buyItem(shopId, entry.itemId, qty).catch(() => ({ status: 0, data: null }));
        busy = false;
        if (res.status === 200) {
          const updated = res.data.character;
          const total = typeof res.data.total === 'number' ? res.data.total : estimate;
          character = updated;
          options.onCharacterUpdated?.(updated);
          shop = res.data.shop;
          const invRes = await getInventory().catch(() => ({ status: 0, data: null }));
          if (invRes.status === 200) inventory = invRes.data.items ?? [];
          audio.playBuy();
          updateMoney(updated.money, -total);
          messageEl.textContent = t('ui.shop.bought', {
            item: t(entry.nameKey ?? `item.${entry.itemId}.name`),
            price: total,
          });
          renderContent();
        } else {
          syncBuyButton();
          errorEl.textContent = describeError(res.data);
        }
      });
      actions.append(buyBtn);

      row.append(icon, name, meta, actions);
      table.append(row);
    }
    return table;
  }

  /** @param {any} shopData */
  function renderSellTab(shopData) {
    const trendIds = new Set(shopData.items.filter((/** @type {any} */ i) => i.trend).map((/** @type {any} */ i) => i.itemId));
    const sellableAll = sellableRows();
    const sellable = sortEntries(
      sellableAll
        .filter((/** @type {any} */ row) => matchesItemFilter(row.item, activeFilter) && matchesSearch(row.item))
        .map((/** @type {any} */ row) => ({ ...row.item, price: sellPrice(shopData, row.item), _sellPrice: sellPrice(shopData, row.item), _row: row })),
    );

    if (sellable.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta shop-empty';
      empty.textContent = t(
        sellableAll.length > 0 ? 'ui.filter.empty' : 'ui.inventory.empty',
      );
      content.append(empty);
      return;
    }

    const table = document.createElement('div');
    table.className = 'shop-table';
    for (const item of sellable) {
      const row = /** @type {any} */ (item._row);
      const isTrend = trendIds.has(item.id);
      const packPrice = item._sellPrice;
      const rounds = ammoRounds(row);
      const partialPack =
        rounds !== null && rounds < Math.max(1, item.charges ?? 1);
      const price = partialPack
        ? Math.max(1, Math.floor((packPrice * rounds) / Math.max(1, item.charges ?? 1)))
        : packPrice;
      const maxQty = partialPack ? 1 : Math.max(1, row.qty);
      let qty = 1;

      const rowEl = document.createElement('div');
      rowEl.className = 'shop-row shop-row-sell';

      const icon = itemIcon(item, '❓', 'shop-icon item-icon');

      const name = document.createElement('span');
      name.className = 'shop-name';
      name.style.color = RARITY_COLORS[item.rarity ?? ''] ?? RARITY_COLORS.common;
      const nameTitle = document.createElement('span');
      nameTitle.className = 'shop-name-title';
      nameTitle.textContent =
        rounds === null
          ? `${t(item.nameKey ?? `item.${item.id}.name`)} ×${row.qty}`
          : `${t(item.nameKey ?? `item.${item.id}.name`)} ×${rounds}`;
      name.append(nameTitle);
      if (isTrend) {
        const badge = document.createElement('span');
        badge.className = 'shop-trend';
        badge.textContent = t('ui.shop.trend');
        name.append(' ', badge);
      }
      const stats = itemStatsText(item);
      const statsHtml = armorStatsHtml(item);
      if (statsHtml || stats) {
        const line = document.createElement('span');
        line.className = 'shop-item-stats';
        if (statsHtml) {
          line.classList.add('shop-item-stats--armor');
          line.innerHTML = statsHtml;
        } else {
          line.textContent = stats;
        }
        name.append(line);
      }

      const priceEl = buildCostLine([
        { kind: 'money', amount: price, title: t('ui.shop.sold', { price }) },
      ], 'shop-price');
      if (partialPack) {
        const perRound = document.createElement('span');
        perRound.className = 'shop-base-price';
        perRound.textContent = t('ui.shop.per_round');
        priceEl.append(perRound);
      }
      const meta = document.createElement('div');
      meta.className = 'shop-row-meta';
      meta.append(priceEl);

      const actions = document.createElement('div');
      actions.className = 'shop-row-actions';
      /** @type {HTMLInputElement | null} */
      let qtyInput = null;
      const sellBtn = document.createElement('button');
      sellBtn.className = 'btn btn-secondary shop-sell-btn';
      let busy = false;
      const syncSellButton = () => {
        const total = qty * price;
        sellBtn.textContent = qty > 1
          ? t('ui.shop.button.sell_qty', { n: qty, total })
          : t('ui.shop.button.sell');
        sellBtn.disabled = busy;
        sellBtn.title =
          rounds === null
            ? `${t(item.nameKey ?? `item.${item.id}.name`)} — +${total}`
            : `${t(item.nameKey ?? `item.${item.id}.name`)} — +${total} (${
                partialPack ? t('ui.shop.per_round') : t('ui.shop.per_pack')
              })`;
      };
      if (maxQty > 1) {
        qtyInput = document.createElement('input');
        qtyInput.type = 'number';
        qtyInput.className = 'shop-qty-input';
        qtyInput.min = '1';
        qtyInput.max = String(maxQty);
        qtyInput.value = '1';
        qtyInput.setAttribute('aria-label', t('ui.shop.qty'));
        qtyInput.addEventListener('input', () => {
          const parsed = Math.floor(Number(qtyInput?.value));
          qty = Number.isFinite(parsed) ? Math.min(maxQty, Math.max(1, parsed)) : 1;
          if (qtyInput) qtyInput.value = String(qty);
          syncSellButton();
        });
        actions.append(qtyInput);
      }
      syncSellButton();
      sellBtn.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        errorEl.textContent = '';
        messageEl.textContent = '';
        cityGainEl.textContent = '';
        syncSellButton();
        const res = qty === 1
          ? await sellItem(shopId, row.inventoryId).catch(() => ({ status: 0, data: null }))
          : await sellItem(shopId, row.inventoryId, qty).catch(() => ({ status: 0, data: null }));
        busy = false;
        if (res.status === 200) {
          const updated = res.data.character;
          character = updated;
          options.onCharacterUpdated?.(updated);
          shop = res.data.shop;
          const invRes = await getInventory().catch(() => ({ status: 0, data: null }));
          if (invRes.status === 200) inventory = invRes.data.items ?? [];
          audio.playSale();
          updateMoney(updated.money, res.data.price);
          messageEl.textContent = t('ui.shop.sold', { price: res.data.price });
          if (res.data.city && res.data.city.points > 0) {
            cityGainEl.textContent = t('ui.shop.city_gain', {
              points: res.data.city.points,
              prosperity: res.data.city.prosperity,
            });
          }
          renderContent();
        } else {
          syncSellButton();
          errorEl.textContent = describeError(res.data);
        }
      });
      actions.append(sellBtn);

      rowEl.append(icon, name, meta, actions);
      table.append(rowEl);
    }
    content.append(table);
  }

  refreshBtn.addEventListener('click', () => {
    ordersLoaded = false;
    offerErrors.clear();
    factionState = null;
    factionLoaded = false;
    factionLoading = false;
    factionError = null;
    missionState = null;
    missionLoaded = false;
    missionLoading = false;
    missionError = null;
    labState = null;
    labLoaded = false;
    labLoading = false;
    labError = null;
    void reload();
  });

  void reload();

}
