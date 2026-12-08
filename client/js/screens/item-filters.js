// Shared item-category filters for the inventory and shop screens.
// The filter only changes what is visible; the server stays the source of
// truth for what can be equipped, bought or sold.

import { t } from '../i18n.js';

export const ITEM_FILTERS = ['all', 'armor', 'weapon', 'ammo', 'backpack', 'items'];

/** Maps an item definition to one of the four UI categories. */
export function itemCategory(item) {
  switch (item?.type) {
    case 'armor':
      return 'armor';
    case 'weapon':
    case 'throwable':
      return 'weapon';
    case 'ammo':
      return 'ammo';
    case 'backpack':
      return 'backpack';
    default:
      return 'items';
  }
}

export function matchesItemFilter(item, filter) {
  return filter === 'all' || itemCategory(item) === filter;
}

/**
 * Builds the filter bar. `active` is one of ITEM_FILTERS; `onChange` receives
 * the newly clicked category. `available` optionally disables categories that
 * have no entries in the current list (e.g. no armor in a shop).
 */
export function renderItemFilterBar(active, onChange, available = null) {
  const bar = document.createElement('div');
  bar.className = 'item-filter-bar';
  bar.setAttribute('role', 'group');

  for (const filter of ITEM_FILTERS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-secondary item-filter-btn';
    btn.dataset.filter = filter;
    btn.textContent = t(`ui.filter.${filter}`);
    btn.setAttribute('aria-pressed', String(filter === active));
    if (filter === active) btn.classList.add('active');
    if (available && filter !== 'all' && !available.has(filter)) {
      btn.disabled = true;
      btn.title = t('ui.filter.empty');
    }
    btn.addEventListener('click', () => {
      if (filter !== active) onChange(filter);
    });
    bar.append(btn);
  }

  return bar;
}
