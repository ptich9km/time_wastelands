// Shared item-category filters for the inventory and shop screens.
// The filter only changes what is visible; the server stays the source of
// truth for what can be equipped, bought or sold.

import { t } from '../i18n.js';

/** @typedef {{ type?: string, tags?: string[] }} FilterItem */

/** @type {string[]} */
export const ITEM_FILTERS = ['all', 'armor', 'weapon', 'launcher', 'ammo', 'backpack', 'items'];

/**
 * Maps an item definition to one of the UI categories.
 * @param {FilterItem | null | undefined} item
 * @returns {string}
 */
export function itemCategory(item) {
  // Launchers are weapons with the `launcher` tag; the separate filter keeps
  // the 32 RPGs from being buried among a hundred ordinary firearms.
  if (item?.tags?.includes('launcher')) return 'launcher';
  switch (item?.type) {
    case 'armor':
      return 'armor';
    case 'weapon':
      return 'weapon';
    case 'ammo':
    case 'throwable':
      // Grenades, molotovs, flares and throwing knives are consumable
      // ammunition in the UI, not firearms.
      return 'ammo';
    case 'backpack':
      return 'backpack';
    default:
      return 'items';
  }
}

/**
 * @param {FilterItem | null | undefined} item
 * @param {string} filter
 * @returns {boolean}
 */
export function matchesItemFilter(item, filter) {
  return filter === 'all' || itemCategory(item) === filter;
}

/**
 * Builds the filter bar. `active` is one of ITEM_FILTERS; `onChange` receives
 * the newly clicked category. `available` optionally disables categories that
 * have no entries in the current list (e.g. no armor in a shop).
 */
/**
 * @param {string} active
 * @param {(filter: string) => void} onChange
 * @param {Set<string> | null} [available]
 * @returns {HTMLDivElement}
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
