// v0.6-LAN3: city bank storage screen.
// v0.40: rebuilt as two cell grids (bank on top, carried goods below) with a
// single detail card. The old two-column row list squeezed the name, stats and
// controls into 50% width each, so labels overlapped; the grids use the same
// `inv-item` cells as the inventory screen.

import { getBank, getInventory, depositBankItem, withdrawBankItem } from '../api.js';
import { t } from '../i18n.js';
import { itemIcon } from '../icons.js';
import { armorStatsHtml, isOverLevel, itemStatsText, statBuffed, statDebuffed } from '../item-stats.js';

/** @type {Record<string, string>} */
const QUALITY_COLORS = {
  common: '#d4c9b8',
  blue: '#4a9eff',
  yellow: '#e0c341',
  purple: '#b56cff',
};

/**
 * @typedef {object} BankEntry
 * @property {string} [itemId]
 * @property {number} [bankId]
 * @property {number} [inventoryId]
 * @property {number} [qty]
 * @property {number} [rounds]
 * @property {string | null} [equippedSlot]
 * @property {string | null} [boundTo]
 * @property {string} [quality]
 * @property {any} [item]
 * @property {any} [baseItem]
 * @property {{ current: number, max: number }} [condition]
 */

/**
 * @param {BankEntry} entry
 * @returns {string}
 */
function itemLabel(entry) {
  const item = entry.item;
  if (!item) return entry.itemId ?? '';
  return t(item.nameKey);
}

/** @param {BankEntry} entry */
function conditionText(entry) {
  const c = entry.condition;
  if (!c) return '';
  return ` · ${c.current}/${c.max}`;
}

/** @param {BankEntry} entry */
function ammoRounds(entry) {
  if (entry.item?.type !== 'ammo') return null;
  const perPack = Math.max(1, entry.item?.charges ?? 1);
  const qty = entry.qty ?? 0;
  const rounds = entry.rounds ?? 0;
  return rounds > 0 ? (qty - 1) * perPack + rounds : qty * perPack;
}

/**
 * @param {Element} root
 * @param {{ onBack?: () => void, onCharacter?: () => void, onCharacterUpdated?: (character: any) => void }} [options]
 */
export async function renderBank(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'bank-screen';
  const head = document.createElement('div');
  head.className = 'location-head';
  const title = document.createElement('h2');
  title.className = 'location-title';
  title.textContent = t('ui.bank.title');
  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const back = document.createElement('button');
  back.className = 'btn btn-secondary';
  back.textContent = t('ui.bank.button.back');
  back.addEventListener('click', () => options.onBack?.());
  const char = document.createElement('button');
  char.className = 'btn btn-secondary';
  char.textContent = t('ui.bank.button.character');
  char.addEventListener('click', () => options.onCharacter?.());
  buttons.append(back, char);
  head.append(title, buttons);

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';

  const layout = document.createElement('div');
  layout.className = 'bank-layout';
  const main = document.createElement('div');
  main.className = 'bank-main';
  const detail = document.createElement('aside');
  detail.className = 'bank-detail panel';
  layout.append(main, detail);
  const toolbar = document.createElement('div');
  toolbar.className = 'bank-toolbar';
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'bank-search';
  searchInput.placeholder = t('ui.bank.search');
  searchInput.setAttribute('aria-label', t('ui.bank.search'));
  const filterSelect = document.createElement('select');
  filterSelect.className = 'bank-filter';
  filterSelect.setAttribute('aria-label', t('ui.bank.filter'));
  for (const key of ['all', 'weapon', 'armor', 'consumable', 'ammo', 'backpack', 'misc']) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = t(`ui.bank.filter.${key}`);
    filterSelect.append(opt);
  }
  toolbar.append(searchInput, filterSelect);
  const sectionsEl = document.createElement('div');
  sectionsEl.className = 'bank-sections';

  wrap.append(head, errorEl, layout);
  root.replaceChildren(wrap);

  /** @type {BankEntry[]} */
  let bank = [];
  /** @type {BankEntry[]} */
  let inventory = [];
  /** @type {{ side: 'bank' | 'inventory', entry: BankEntry } | null} */
  let selected = null;
  let bankSearch = '';
  let bankFilter = 'all';
  let playerLevel = 0;

  async function load() {
    const [bankRes, invRes] = await Promise.all([getBank(), getInventory()]);
    if (bankRes.status !== 200) {
      errorEl.textContent = t(`ui.bank.error.${bankRes.data?.error ?? 'not_in_city'}`);
      return;
    }
    if (invRes.status === 200) inventory = invRes.data.items ?? [];
    bank = bankRes.data.bank ?? [];
    if (bankRes.data.character) {
      playerLevel = Number(bankRes.data.character.level ?? playerLevel);
      options.onCharacterUpdated?.(bankRes.data.character);
    }
    // Keep the selection alive across a reload, drop it when the row is gone.
    const current = selected;
    if (current?.side === 'bank') {
      const match = bank.find((entry) => entry.bankId === current.entry.bankId);
      selected = match ? { side: 'bank', entry: match } : null;
    } else if (current?.side === 'inventory') {
      const row = inventory.find((entry) => entry.inventoryId === current.entry.inventoryId);
      selected = row ? { side: 'inventory', entry: row } : null;
    }
    render();
  }

  /**
   * @param {() => Promise<{ status: number, data: any }>} action
   */
  async function act(action) {
    errorEl.textContent = '';
    const res = await action();
    if (res.status !== 200) {
      errorEl.textContent = t(`ui.bank.error.${res.data?.error ?? 'not_found'}`);
      return;
    }
    if (res.data.character) options.onCharacterUpdated?.(res.data.character);
    await load();
  }

  /**
   * One grid cell, same markup as the inventory screen.
   * @param {BankEntry} entry
   * @param {'bank' | 'inventory'} side
   * @returns {HTMLButtonElement}
   */
  function cell(entry, side) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'inv-item';
    if (isOverLevel(entry.item, playerLevel)) el.classList.add('item-over-level');
    if (entry.quality) el.dataset.quality = entry.quality;
    if (entry.item?.type) el.dataset.itemType = entry.item.type;
    el.setAttribute('aria-label', itemLabel(entry));
    const current = selected;
    if (
      current?.side === side &&
      (side === 'bank'
        ? current.entry.bankId === entry.bankId
        : current.entry.inventoryId === entry.inventoryId)
    ) {
      el.classList.add('is-selected');
    }
    const iconWrap = document.createElement('span');
    iconWrap.className = 'inv-item-icon-wrap';
    iconWrap.append(itemIcon(entry.item, '❓', 'inv-item-icon item-icon'));
    const name = document.createElement('span');
    name.className = 'inv-item-name';
    name.textContent = itemLabel(entry);
    name.style.color = QUALITY_COLORS[entry.quality ?? 'common'] ?? QUALITY_COLORS.common;
    el.append(iconWrap, name);
    const rounds = ammoRounds(entry);
    const qty = entry.qty ?? 0;
    const badge = rounds !== null ? t('ui.inventory.ammo_count', { n: rounds })
      : qty > 1 ? `×${qty}` : '';
    if (badge) {
      const qty = document.createElement('span');
      qty.className = 'inv-item-qty';
      qty.textContent = badge;
      el.append(qty);
    }
    const stats = itemStatsText(entry.item, entry.baseItem);
    el.title = [
      itemLabel(entry),
      `${t('ui.bank.qty')}: ${qty}${conditionText(entry)}`,
      entry.boundTo ? t('ui.inventory.detail.bound_to', { name: entry.boundTo }) : '',
      stats,
    ]
      .filter(Boolean)
      .join('\n');
    el.addEventListener('click', () => {
      selected = { side, entry };
      render();
    });
    // v0.41: double-click transfers one unit in either direction; the detail
    // card remains the place for a custom quantity.
    el.addEventListener('dblclick', () => {
      if (side === 'inventory') {
        const inventoryId = entry.inventoryId;
        if (entry.equippedSlot !== null || inventoryId === undefined) return;
        void act(() => depositBankItem(inventoryId, 1));
      } else {
        const bankId = entry.bankId;
        if (bankId !== undefined) void act(() => withdrawBankItem(bankId, 1));
      }
    });
    return el;
  }

  /**
   * @param {string} nameKey
   * @param {BankEntry[]} entries
   * @param {'bank' | 'inventory'} side
   * @returns {HTMLElement}
   */
  function section(nameKey, entries, side) {
    const sectionEl = document.createElement('section');
    sectionEl.className = 'bank-section';
    const headEl = document.createElement('header');
    headEl.className = 'bank-section-head';
    const sectionTitle = document.createElement('h3');
    sectionTitle.className = 'bank-section-title';
    sectionTitle.textContent = t(nameKey);
    const count = document.createElement('span');
    count.className = 'bank-section-count';
    count.textContent = String(entries.length);
    headEl.append(sectionTitle, count);
    sectionEl.append(headEl);
    if (entries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'inv-empty';
      empty.textContent = t('ui.bank.empty');
      sectionEl.append(empty);
    } else {
      const grid = document.createElement('div');
      grid.className = 'inv-grid bank-grid';
      for (const entry of entries) grid.append(cell(entry, side));
      sectionEl.append(grid);
    }
    return sectionEl;
  }

  function renderDetail() {
    detail.replaceChildren();
    if (!selected) {
      const hint = document.createElement('p');
      hint.className = 'bank-hint';
      hint.textContent = t('ui.bank.hint');
      detail.append(hint);
      return;
    }
    const { entry, side } = selected;
    const headEl = document.createElement('div');
    headEl.className = 'bank-detail-head';
    const icon = itemIcon(entry.item, '❓', 'bank-detail-icon item-icon');
    const titleEl = document.createElement('div');
    titleEl.className = 'bank-detail-title';
    const name = document.createElement('p');
    name.className = 'bank-detail-name';
    name.textContent = itemLabel(entry);
    name.style.color = QUALITY_COLORS[entry.quality ?? 'common'] ?? QUALITY_COLORS.common;
    const meta = document.createElement('p');
    meta.className = 'bank-meta';
    meta.textContent = `${t('ui.bank.qty')}: ${entry.qty ?? 0}${conditionText(entry)}`;
    titleEl.append(name, meta);
    if (entry.boundTo) {
      const bound = document.createElement('p');
      bound.className = 'bank-meta bank-bound';
      bound.textContent = t('ui.inventory.detail.bound_to', { name: entry.boundTo });
      titleEl.append(bound);
    }
    headEl.append(icon, titleEl);
    detail.append(headEl);

    const armorHtml = armorStatsHtml(entry.item, entry.baseItem);
    if (armorHtml) {
      const statsEl = document.createElement('div');
      statsEl.className = 'bank-meta bank-stats bank-stats--armor';
      statsEl.innerHTML = armorHtml;
      detail.append(statsEl);
    } else {
      const stats = itemStatsText(entry.item, entry.baseItem);
      if (stats) {
        const statsEl = document.createElement('p');
        statsEl.className = 'bank-meta bank-stats';
        if (statBuffed(entry.item, entry.baseItem)) statsEl.classList.add('stat-buffed');
        else if (statDebuffed(entry.item, entry.baseItem)) statsEl.classList.add('stat-debuffed');
        statsEl.textContent = stats;
        detail.append(statsEl);
      }
    }

    const controls = document.createElement('div');
    controls.className = 'bank-detail-controls';
    let qtyInput = null;
    if ((entry.qty ?? 0) > 1) {
      qtyInput = document.createElement('input');
      qtyInput.type = 'number';
      qtyInput.className = 'bank-qty';
      qtyInput.min = '1';
      qtyInput.max = String(entry.qty ?? 0);
      qtyInput.value = String(entry.qty ?? 0);
      qtyInput.setAttribute('aria-label', t('ui.bank.qty'));
      controls.append(qtyInput);
    }
    const btn = document.createElement('button');
    btn.className = 'btn bank-action';
    if (side === 'inventory') {
      btn.textContent = t('ui.bank.button.deposit');
      btn.disabled = entry.equippedSlot !== null;
      if (btn.disabled) {
        btn.title = t('ui.bank.reason.equipped');
        const reason = document.createElement('p');
        reason.className = 'bank-reason';
        reason.textContent = t('ui.bank.reason.equipped');
        detail.append(reason);
      }
      btn.addEventListener('click', () => {
        const inventoryId = entry.inventoryId;
        if (inventoryId === undefined) return;
        const qty = qtyInput ? Number(qtyInput.value) : 1;
        void act(() => depositBankItem(inventoryId, qty));
      });
    } else {
      btn.textContent = t('ui.bank.button.withdraw');
      btn.addEventListener('click', () => {
        const bankId = entry.bankId;
        if (bankId === undefined) return;
        const qty = qtyInput ? Number(qtyInput.value) : 1;
        void act(() => withdrawBankItem(bankId, qty));
      });
    }
    controls.append(btn);
    detail.append(controls);
  }

  /** @param {BankEntry} entry */
  function matchesBank(entry) {
    if (bankFilter !== 'all' && entry.item?.type !== bankFilter) return false;
    if (!bankSearch) return true;
    const hay = `${itemLabel(entry)} ${entry.itemId ?? ''}`.toLowerCase();
    return hay.includes(bankSearch);
  }

  function renderSections() {
    const hint = document.createElement('p');
    hint.className = 'bank-hint bank-double-click-hint';
    hint.textContent = t('ui.bank.hint.double_click');
    const bankRows = bank.filter(matchesBank);
    const invRows = inventory
      .filter((entry) => !entry.equippedSlot)
      .filter(matchesBank);
    const previousScroll = [...sectionsEl.querySelectorAll('.bank-grid')].map(
      (grid) => /** @type {HTMLElement} */ (grid).scrollTop,
    );
    // A filter that hides the selected entry must not leave a ghost detail.
    if (selected?.side === 'bank' && !bankRows.includes(selected.entry)) selected = null;
    if (selected?.side === 'inventory' && !invRows.includes(selected.entry)) selected = null;
    sectionsEl.replaceChildren(
      section('ui.bank.section.bank', bankRows, 'bank'),
      section('ui.bank.section.inventory', invRows, 'inventory'),
    );
    [...sectionsEl.querySelectorAll('.bank-grid')].forEach((grid, index) => {
      /** @type {HTMLElement} */ (grid).scrollTop = previousScroll[index] ?? 0;
    });
    if (main.childElementCount === 0) {
      main.append(hint, toolbar, sectionsEl);
    }
    renderDetail();
  }

  function render() {
    renderSections();
  }

  searchInput.addEventListener('input', () => {
    bankSearch = searchInput.value.trim().toLowerCase();
    renderSections();
  });
  filterSelect.addEventListener('change', () => {
    bankFilter = filterSelect.value;
    renderSections();
  });

  await load();
}
