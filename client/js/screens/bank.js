// v0.6-LAN3: city bank storage screen.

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

export async function renderBank(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'screen bank-screen';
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
  const columns = document.createElement('div');
  columns.className = 'bank-columns';
  const inventoryCol = document.createElement('div');
  inventoryCol.className = 'panel bank-panel';
  const bankCol = document.createElement('div');
  bankCol.className = 'panel bank-panel';
  columns.append(inventoryCol, bankCol);
  wrap.append(head, errorEl, columns);
  root.replaceChildren(wrap);

  let bank = [];
  let inventory = [];

  async function load() {
    const [bankRes, invRes] = await Promise.all([getBank(), getInventory()]);
    if (bankRes.status !== 200) {
      errorEl.textContent = t(`ui.bank.error.${bankRes.data?.error ?? 'not_in_city'}`);
      return;
    }
    if (invRes.status === 200) inventory = invRes.data.items ?? [];
    bank = bankRes.data.bank ?? [];
    if (bankRes.data.character) options.onCharacterUpdated?.(bankRes.data.character);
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

  function row(entry, side) {
    const el = document.createElement('div');
    el.className = 'bank-row';
    const icon = document.createElement('span');
    icon.className = 'bank-icon';
    icon.append(itemIcon(entry.item, entry.itemId));
    const name = document.createElement('span');
    name.className = 'bank-name';
    name.textContent = itemLabel(entry);
    name.style.color = QUALITY_COLORS[entry.quality] ?? QUALITY_COLORS.common;
    const meta = document.createElement('span');
    meta.className = 'bank-meta';
    const perPack = Math.max(1, entry.item?.charges ?? 1);
    const rounds = entry.item?.type === 'ammo'
      ? ` · ${entry.rounds > 0 ? (entry.qty - 1) * perPack + entry.rounds : entry.qty * perPack}`
      : '';
    meta.textContent = `×${entry.qty}${rounds}${conditionText(entry)}`;
    const controls = document.createElement('div');
    controls.className = 'bank-row-controls';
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
    btn.className = 'btn';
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
    const main = document.createElement('div');
    main.className = 'bank-row-main';
    main.append(icon, name, meta);
    // v0.21: stored guns keep their upgrades; show the effective range and
    // magazine instead of only the item name.
    const stats = itemStatsText(entry.item, entry.baseItem);
    if (stats) {
      const statsEl = document.createElement('span');
      statsEl.className = 'bank-meta bank-stats';
      if (statBuffed(entry.item, entry.baseItem)) statsEl.classList.add('stat-buffed');
      else if (statDebuffed(entry.item, entry.baseItem)) statsEl.classList.add('stat-debuffed');
      statsEl.textContent = stats;
      main.append(statsEl);
    }
    el.append(main, controls);
    return el;
  }

  function render() {
    inventoryCol.replaceChildren();
    const invTitle = document.createElement('h3');
    invTitle.className = 'panel-title';
    invTitle.textContent = t('ui.bank.inventory');
    inventoryCol.append(invTitle);
    for (const entry of inventory) {
      if (entry.equippedSlot) continue;
      inventoryCol.append(row(entry, 'inventory'));
    }
    if (inventoryCol.childElementCount === 1) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.bank.empty');
      inventoryCol.append(empty);
    }

    bankCol.replaceChildren();
    const bankTitle = document.createElement('h3');
    bankTitle.className = 'panel-title';
    bankTitle.textContent = t('ui.bank.storage');
    bankCol.append(bankTitle);
    for (const entry of bank) bankCol.append(row(entry, 'bank'));
    if (bankCol.childElementCount === 1) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.bank.empty');
      bankCol.append(empty);
    }
  }

  await load();
}
