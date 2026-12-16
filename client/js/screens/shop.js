// Stage 8 / v0.86: shop screen. EVE-style market layout: sticky wallet,
// searchable/sortable catalog, department chips, quantity steppers and a
// dedicated buy-contracts tab.

import { buyItem, cancelShopOrder, createShopOrder, getCharacter, getInventory, getShop, getShopLots, getShopOrders, sellItem } from '../api.js';
import { t } from '../i18n.js';
import { itemIcon } from '../icons.js';
import { itemStatsText } from '../item-stats.js';
import { audio } from '../audio.js';
import { matchesItemFilter, itemCategory, renderItemFilterBar } from './item-filters.js';

/** @type {Record<string, string>} */
const RARITY_COLORS = {
  common: '#d4c9b8',
  uncommon: '#5a8ba8',
  rare: '#c9a227',
  epic: '#a83232',
};

/** @type {{ id: string, nameKey: string }[]} */
const DEPARTMENTS = [
  { id: 'soviet', nameKey: 'ui.shop.department.soviet' },
  { id: 'usa', nameKey: 'ui.shop.department.usa' },
  { id: 'europe', nameKey: 'ui.shop.department.europe' },
  { id: 'china', nameKey: 'ui.shop.department.china' },
];

const FACTION_PREFIX = 'faction:';

/** @param {any} entry */
function itemFaction(entry) {
  const tag = (entry.tags ?? []).find((/** @type {any} */ value) => value.startsWith(FACTION_PREFIX));
  return tag ? tag.slice(FACTION_PREFIX.length) : null;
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
    const value = key === 'level'
      ? (character.level ?? 0)
      : (character.statBreakdown?.[key]?.base ?? character.stats?.[key] ?? 0);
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
 * @param {{ onBack?: () => void, onCharacterUpdated?: (character: any) => void, initialState?: { tab?: string, filter?: string }, onStateChange?: (patch: { tab?: string, filter?: string }) => void }} options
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
  refreshBtn.className = 'btn btn-secondary shop-refresh-btn';
  refreshBtn.textContent = t('ui.shop.button.refresh');
  const backBtn = document.createElement('button');
  backBtn.className = 'btn btn-secondary';
  backBtn.textContent = t('ui.shop.button.back');
  backBtn.addEventListener('click', () => options.onBack?.());
  buttons.append(refreshBtn, backBtn);
  head.append(title, buttons);

  // v0.86: sticky wallet keeps the balance and modifiers visible while the
  // long catalog scrolls.
  const wallet = document.createElement('div');
  wallet.className = 'shop-wallet panel';
  const moneyEl = document.createElement('p');
  moneyEl.className = 'location-meta shop-wallet-money';
  moneyEl.title = t('ui.character.money_tooltip');
  const cityEl = document.createElement('div');
  cityEl.className = 'shop-city';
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
  wallet.append(moneyEl, cityEl, rankEl, importEl, starterEl);
  // v0.89-fix: notices are outside the sticky wallet so a long trade message
  // does not resize the sticky header and push the catalog down.
  const noticesEl = document.createElement('div');
  noticesEl.className = 'shop-notices';
  noticesEl.append(messageEl, cityGainEl, errorEl);

  const tabs = document.createElement('div');
  tabs.className = 'shop-tabs';
  const tabButtons = /** @type {HTMLButtonElement[]} */ ([]);
  for (const tab of ['buy', 'sell', 'orders']) {
    const btn = document.createElement('button');
    btn.className = 'btn btn-secondary shop-tab';
    btn.dataset.tab = tab;
    btn.textContent = t(`ui.shop.tab.${tab}`);
    btn.addEventListener('click', () => {
      activeTab = tab;
      syncTabs();
      persistView();
      messageEl.textContent = '';
      errorEl.textContent = '';
      renderContent();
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
  const deptFilterEl = document.createElement('div');
  deptFilterEl.className = 'shop-dept-filter';
  const filterEl = document.createElement('div');
  filterEl.className = 'shop-filters item-filters';
  toolbar.append(searchInput, sortSelect, deptFilterEl, filterEl);

  const hintEl = document.createElement('p');
  hintEl.className = 'shop-hint';
  const content = document.createElement('div');
  content.className = 'shop-content';

  wrap.append(head, wallet, noticesEl, tabs, toolbar, hintEl, content);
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
  let activeDepartment = 'all';
  let search = '';
  let sort = 'default';
  /** @type {any[]} */
  let orders = [];
  /** @type {boolean} */
  let ordersLoaded = false;
  /** @type {string | null} */
  let ordersError = null;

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
    options.onStateChange?.({ tab: activeTab, filter: activeFilter });
  }

  /** @param {any} value
 * @param {any} [delta] */
  function updateMoney(value, delta = 0) {
    moneyEl.replaceChildren(
      document.createTextNode(`🪖 ${t('ui.character.money', { money: value })}`),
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
    shop = shopRes.data.shop;
    if (charRes.status === 200) character = charRes.data.character;
    if (invRes.status === 200) inventory = invRes.data.items ?? [];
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
      ? (shop?.items ?? [])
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

  function renderCityStrip() {
    cityEl.replaceChildren();
    const city = shop?.city;
    if (!city) {
      cityEl.hidden = true;
      return;
    }
    cityEl.hidden = false;
    const line = document.createElement('span');
    line.className = 'shop-city-main';
    line.textContent = t('ui.shop.city_strip', {
      city: t(city.nameKey ?? ''),
      prosperity: city.prosperity,
      crime: city.crime,
    });
    cityEl.append(line);
    if (city.homeCity) {
      const badge = document.createElement('span');
      badge.className = 'shop-city-home';
      badge.textContent = t('ui.shop.city_home_bonus');
      cityEl.append(badge);
    }
    const unlocked = city.unlocked ?? [];
    if (unlocked.length > 0) {
      const names = unlocked
        .map((/** @type {any} */ id) => t(`item.${id}.name`))
        .join(', ');
      const goods = document.createElement('span');
      goods.className = 'shop-city-goods';
      goods.textContent = t('ui.shop.city_goods', { items: names });
      cityEl.append(goods);
    }
    cityEl.title = t('ui.shop.city_tooltip');
  }

  /** @param {any} entry */
  function matchesSearch(entry) {
    if (!search) return true;
    const name = t(entry.nameKey ?? `item.${entry.itemId}.name`).toLowerCase();
    return name.includes(search) || String(entry.itemId ?? '').toLowerCase().includes(search);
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

  /** @returns {Map<string, number>} */
  function departmentCounts() {
    /** @type {Map<string, number>} */
    const counts = new Map();
    if (activeTab === 'buy') {
      for (const entry of (shop?.items ?? [])) {
        if (!matchesItemFilter(entry, activeFilter) || !matchesSearch(entry)) continue;
        const key = entry.type === 'recipe' ? 'blueprints' : (itemFaction(entry) ?? 'supply');
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return counts;
  }

  function syncDeptFilter() {
    deptFilterEl.replaceChildren();
    if (activeTab !== 'buy') return;
    const counts = departmentCounts();
    const options = [
      { id: 'all', label: t('ui.shop.department.all'), count: [...counts.values()].reduce((a, b) => a + b, 0) },
      { id: 'supply', label: t('ui.shop.supply'), count: counts.get('supply') ?? 0 },
      ...DEPARTMENTS.map((dept) => ({
        id: dept.id,
        label: t(dept.nameKey),
        count: counts.get(dept.id) ?? 0,
      })),
    ];
    if ((counts.get('blueprints') ?? 0) > 0) {
      options.push({
        id: 'blueprints',
        label: t('ui.shop.blueprints'),
        count: counts.get('blueprints') ?? 0,
      });
    }
    if (activeDepartment !== 'all' && !options.some((opt) => opt.id === activeDepartment && opt.count > 0)) {
      activeDepartment = 'all';
    }
    for (const opt of options) {
      if (opt.id !== 'all' && opt.count === 0) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `shop-dept-btn${activeDepartment === opt.id ? ' active' : ''}`;
      btn.dataset.dept = opt.id;
      btn.textContent = `${opt.label} (${opt.count})`;
      btn.addEventListener('click', () => {
        activeDepartment = opt.id;
        syncDeptFilter();
        renderContent();
      });
      deptFilterEl.append(btn);
    }
  }

  function renderContent() {
    renderCityStrip();
    syncDeptFilter();
    if (!shop || !character) {
      filterEl.replaceChildren();
      content.replaceChildren();
      return;
    }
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
    hintEl.textContent = t(
      activeTab === 'buy'
        ? 'ui.shop.hint.buy'
        : activeTab === 'sell'
          ? 'ui.shop.hint.sell'
          : 'ui.shop.orders.hint',
    );
    const scrollTop = content.scrollTop;
    content.replaceChildren();
    if (activeTab === 'buy') renderBuyTab(shop);
    else if (activeTab === 'sell') renderSellTab(shop);
    else renderOrdersTab(shop);
    content.scrollTop = scrollTop;
  }

  /** @param {any} shopData */
  function renderBuyTab(shopData) {
    const allVisible = shopData.items.filter((/** @type {any} */ entry) =>
      matchesItemFilter(entry, activeFilter) && matchesSearch(entry),
    );
    if (allVisible.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta shop-empty';
      empty.textContent = t('ui.filter.empty');
      content.append(empty);
      return;
    }
    const sections = [];
    const blueprints = allVisible.filter((/** @type {any} */ entry) => entry.type === 'recipe');
    if (blueprints.length > 0) {
      sections.push({
        department: { id: 'blueprints', nameKey: 'ui.shop.blueprints' },
        entries: blueprints,
        hidden: activeDepartment !== 'all' && activeDepartment !== 'blueprints',
      });
    }
    const supply = allVisible.filter(
      (/** @type {any} */ entry) => itemFaction(entry) === null && entry.type !== 'recipe',
    );
    sections.push({
      department: { id: 'supply', nameKey: 'ui.shop.supply' },
      entries: supply,
      hidden: activeDepartment !== 'all' && activeDepartment !== 'supply',
    });
    for (const department of shopData.freeCity ? [] : DEPARTMENTS) {
      const entries = allVisible.filter(
        (/** @type {any} */ entry) => itemFaction(entry) === department.id && entry.type !== 'recipe',
      );
      sections.push({
        department,
        entries,
        hidden: activeDepartment !== 'all' && activeDepartment !== department.id,
      });
    }
    const filteredView = activeFilter !== 'all' || activeDepartment !== 'all' || Boolean(search);
    for (const section of sections) {
      if (section.hidden) continue;
      if (filteredView && section.entries.length === 0) continue;
      const node = renderDepartment(section.department, sortEntries(section.entries));
      if (section.entries.length === 0) node.hidden = true;
      content.append(node);
    }
  }

  /** @param {any} shopData */
  function renderOrdersTab(shopData) {
    const section = document.createElement('section');
    section.className = 'shop-orders panel';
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

  /** @param {any} department
 * @param {any[]} entries */
  function renderDepartment(department, entries) {
    const section = document.createElement('section');
    section.className = 'shop-department';
    section.dataset.faction = department.id;

    const headEl = document.createElement('div');
    headEl.className = 'shop-department-head';
    const titleEl = document.createElement('h3');
    titleEl.className = 'shop-department-title';
    titleEl.textContent = t(department.nameKey);
    const count = document.createElement('span');
    count.className = 'shop-department-count';
    count.textContent = t('ui.shop.department.count', { count: entries.length });
    headEl.append(titleEl, count);
    section.append(headEl);

    const faction = shop?.factions?.find((/** @type {any} */ entry) => entry.id === department.id);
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
        (/** @type {any} */ entry) => entry.id === faction.contract.targetFactionId,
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

      const ally = (shop?.factions ?? []).find((/** @type {any} */ entry) => entry.id === faction.allyId);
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
      empty.textContent = t('ui.shop.empty');
      section.append(empty);
      return section;
    }
    section.append(buildShopTable(entries));
    return section;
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

  /** @param {any[]} entries */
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
      const price = Number(entry.price ?? 0);
      const stackable = !['weapon', 'armor', 'backpack'].includes(entry.type);
      const maxQty = Math.max(1, entry.stock);
      let qty = 1;
      const buyable =
        unlocked && entry.stock > 0 && (character?.money ?? 0) >= price && met;
      const row = document.createElement('div');
      row.className = `shop-row${buyable ? '' : ' disabled'}${unlocked ? '' : ' locked'}`;

      const icon = itemIcon(entry, '❓', 'shop-icon item-icon');

      const name = document.createElement('span');
      name.className = 'shop-name';
      name.style.color = RARITY_COLORS[entry.rarity ?? ''] ?? RARITY_COLORS.common;
      name.textContent = t(entry.nameKey ?? `item.${entry.itemId}.name`);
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
      name.title = [
        t(entry.nameKey ?? `item.${entry.itemId}.name`),
        stats,
        requirementText(entry.requirements),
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
          lotsBtn.dataset.open = '1';
          row.append(box);
        });
        name.append(' ', lotsBtn);
      }

      const priceEl = document.createElement('span');
      priceEl.className = 'shop-price';
      priceEl.textContent = String(entry.price);
      if (entry.basePrice !== undefined && entry.basePrice !== entry.price) {
        const base = document.createElement('span');
        base.className = 'shop-base-price';
        base.textContent = t('ui.shop.base_price', { price: entry.basePrice });
        priceEl.append(' ', base);
      }
      if (entry.inflation > 0) {
        const inflation = document.createElement('span');
        inflation.className = 'shop-inflation';
        inflation.textContent = t('ui.shop.inflation', { percent: entry.inflation });
        priceEl.append(' ', inflation);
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
        const total = qty * price;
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
        const total = qty * price;
        const res = qty === 1
          ? await buyItem(shopId, entry.itemId).catch(() => ({ status: 0, data: null }))
          : await buyItem(shopId, entry.itemId, qty).catch(() => ({ status: 0, data: null }));
        busy = false;
        if (res.status === 200) {
          const updated = res.data.character;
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

      row.append(icon, name, priceEl, stock, req, actions);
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
    const header = document.createElement('div');
    header.className = 'shop-row shop-row-head shop-row-sell';
    header.innerHTML = `
      <span></span>
      <span>${t('ui.shop.column.item')}</span>
      <span>${t('ui.shop.column.income')}</span>
      <span>${t('ui.shop.column.action')}</span>
    `;
    table.append(header);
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
      name.textContent =
        rounds === null
          ? `${t(item.nameKey ?? `item.${item.id}.name`)} ×${row.qty}`
          : `${t(item.nameKey ?? `item.${item.id}.name`)} ×${rounds}`;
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
      if (partialPack) {
        const perRound = document.createElement('span');
        perRound.className = 'shop-base-price';
        perRound.textContent = t('ui.shop.per_round');
        priceEl.append(' ', perRound);
      }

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

      rowEl.append(icon, name, priceEl, actions);
      table.append(rowEl);
    }
    content.append(table);
  }

  refreshBtn.addEventListener('click', () => {
    ordersLoaded = false;
    void reload();
  });

  void reload();

}
