// v0.6-LAN3: city bank storage screen.
// v0.40: rebuilt as two cell grids (bank on top, carried goods below) with a
// single detail card. The old two-column row list squeezed the name, stats and
// controls into 50% width each, so labels overlapped; the grids use the same
// `inv-item` cells as the inventory screen.

import { getBank, getInventory, depositBankItem, withdrawBankItem } from '../api.js';
import { t } from '../i18n.js';
import { itemIcon } from '../icons.js';
import { itemStatsText, statBuffed, statDebuffed } from '../item-stats.js';

const QUALITY_COLORS = {
  common: '#d4c9b8',
  blue: '#4a9eff',
  yellow: '#e0c341',
  purple: '#b56cff',
};

function itemLabel(entry) {
  const item = entry.item;
  if (!item) return entry.itemId;
  return t(item.nameKey);
}

function conditionText(entry) {
  const c = entry.condition;
  if (!c) return '';
  return ` · ${c.current}/${c.max}`;
}

function ammoRounds(entry) {
  if (entry.item?.type !== 'ammo') return null;
  const perPack = Math.max(1, entry.item?.charges ?? 1);
  return entry.rounds > 0 ? (entry.qty - 1) * perPack + entry.rounds : entry.qty * perPack;
}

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

  wrap.append(head, errorEl, layout);
  root.replaceChildren(wrap);

  let bank = [];
  let inventory = [];
  /** @type {{ side: 'bank' | 'inventory', entry: any } | null} */
  let selected = null;

  async function load() {
    const [bankRes, invRes] = await Promise.all([getBank(), getInventory()]);
    if (bankRes.status !== 200) {
      errorEl.textContent = t(`ui.bank.error.${bankRes.data?.error ?? 'not_in_city'}`);
      return;
    }
    if (invRes.status === 200) inventory = invRes.data.items ?? [];
    bank = bankRes.data.bank ?? [];
    if (bankRes.data.character) options.onCharacterUpdated?.(bankRes.data.character);
    // Keep the selection alive across a reload, drop it when the row is gone.
    if (selected?.side === 'bank') {
      selected = bank.find((entry) => entry.bankId === selected.entry.bankId)
        ? { side: 'bank', entry: bank.find((entry) => entry.bankId === selected.entry.bankId) }
        : null;
    } else if (selected?.side === 'inventory') {
      const row = inventory.find((entry) => entry.inventoryId === selected.entry.inventoryId);
      selected = row ? { side: 'inventory', entry: row } : null;
    }
    render();
  }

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

  /** One grid cell, same markup as the inventory screen. */
  function cell(entry, side) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'inv-item';
    if (entry.quality) el.dataset.quality = entry.quality;
    if (entry.item?.type) el.dataset.itemType = entry.item.type;
    el.setAttribute('aria-label', itemLabel(entry));
    if (selected?.side === side &&
        (side === 'bank' ? selected.entry.bankId === entry.bankId
                         : selected.entry.inventoryId === entry.inventoryId)) {
      el.classList.add('is-selected');
    }
    const iconWrap = document.createElement('span');
    iconWrap.className = 'inv-item-icon-wrap';
    iconWrap.append(itemIcon(entry.item, '❓', 'inv-item-icon item-icon'));
    const name = document.createElement('span');
    name.className = 'inv-item-name';
    name.textContent = itemLabel(entry);
    name.style.color = QUALITY_COLORS[entry.quality] ?? QUALITY_COLORS.common;
    el.append(iconWrap, name);
    const rounds = ammoRounds(entry);
    const badge = rounds !== null ? t('ui.inventory.ammo_count', { n: rounds })
      : entry.qty > 1 ? `×${entry.qty}` : '';
    if (badge) {
      const qty = document.createElement('span');
      qty.className = 'inv-item-qty';
      qty.textContent = badge;
      el.append(qty);
    }
    el.addEventListener('click', () => {
      selected = { side, entry };
      render();
    });
    // v0.41: double-click transfers one unit in either direction; the detail
    // card remains the place for a custom quantity.
    el.addEventListener('dblclick', () => {
      if (side === 'inventory') {
        if (entry.equippedSlot !== null) return;
        void act(() => depositBankItem(entry.inventoryId, 1));
      } else {
        void act(() => withdrawBankItem(entry.bankId, 1));
      }
    });
    return el;
  }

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
    name.style.color = QUALITY_COLORS[entry.quality] ?? QUALITY_COLORS.common;
    const meta = document.createElement('p');
    meta.className = 'bank-meta';
    meta.textContent = `${t('ui.bank.qty')}: ${entry.qty}${conditionText(entry)}`;
    titleEl.append(name, meta);
    headEl.append(icon, titleEl);
    detail.append(headEl);

    const stats = itemStatsText(entry.item, entry.baseItem);
    if (stats) {
      const statsEl = document.createElement('p');
      statsEl.className = 'bank-meta bank-stats';
      if (statBuffed(entry.item, entry.baseItem)) statsEl.classList.add('stat-buffed');
      else if (statDebuffed(entry.item, entry.baseItem)) statsEl.classList.add('stat-debuffed');
      statsEl.textContent = stats;
      detail.append(statsEl);
    }

    const controls = document.createElement('div');
    controls.className = 'bank-detail-controls';
    let qtyInput = null;
    if (entry.qty > 1) {
      qtyInput = document.createElement('input');
      qtyInput.type = 'number';
      qtyInput.className = 'bank-qty';
      qtyInput.min = '1';
      qtyInput.max = String(entry.qty);
      qtyInput.value = String(entry.qty);
      qtyInput.setAttribute('aria-label', t('ui.bank.qty'));
      controls.append(qtyInput);
    }
    const btn = document.createElement('button');
    btn.className = 'btn bank-action';
    if (side === 'inventory') {
      btn.textContent = t('ui.bank.button.deposit');
      btn.disabled = entry.equippedSlot !== null;
      btn.addEventListener('click', () => {
        const qty = qtyInput ? Number(qtyInput.value) : 1;
        void act(() => depositBankItem(entry.inventoryId, qty));
      });
    } else {
      btn.textContent = t('ui.bank.button.withdraw');
      btn.addEventListener('click', () => {
        const qty = qtyInput ? Number(qtyInput.value) : 1;
        void act(() => withdrawBankItem(entry.bankId, qty));
      });
    }
    controls.append(btn);
    detail.append(controls);
  }

  function render() {
    const hint = document.createElement('p');
    hint.className = 'bank-hint bank-double-click-hint';
    hint.textContent = t('ui.bank.hint.double_click');
    main.replaceChildren(
      hint,
      section('ui.bank.section.bank', bank, 'bank'),
      section('ui.bank.section.inventory', inventory.filter((entry) => !entry.equippedSlot), 'inventory'),
    );
    renderDetail();
  }

  await load();
}
