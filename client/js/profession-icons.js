// Shared profession icon map: PNG art with an emoji fallback.

import { spriteIcon } from './icons.js';

/** @type {Record<string, string>} */
export const PROFESSION_ICONS = {
  stalker: '🥾',
  engineer: '🔧',
  trader: '💰',
  medic: '💊',
  mercenary: '⚔️',
  scavenger: '🎒',
  psionik: '🧠',
};

/** @type {Record<string, string>} */
export const PROFESSION_ICON_IMAGES = {
  engineer: '/assets/icons/professions/engineer.png',
  medic: '/assets/icons/professions/medic.png',
  mercenary: '/assets/icons/professions/mercenary.png',
  psionik: '/assets/icons/professions/psionik.png',
  stalker: '/assets/icons/professions/stalker.png',
  trader: '/assets/icons/professions/trader.png',
  scavenger: '/assets/icons/professions/scavenger.png',
};

/**
 * @param {string} id
 * @param {string} [className]
 * @returns {HTMLElement}
 */
export function professionIconElement(id, className = 'profession-icon') {
  const fallback = PROFESSION_ICONS[id] ?? '•';
  const source = PROFESSION_ICON_IMAGES[id];
  if (source) return spriteIcon([source], fallback, className);
  const span = document.createElement('span');
  span.className = className;
  span.textContent = fallback;
  return span;
}

/**
 * @param {string} id
 * @param {string} [className]
 * @returns {string}
 */
export function professionIconHtml(id, className = 'profession-icon') {
  const fallback = PROFESSION_ICONS[id] ?? '•';
  const source = PROFESSION_ICON_IMAGES[id];
  if (!source) return `<span class="${className}">${fallback}</span>`;
  return `<img class="${className}" src="${source}" alt="">`;
}
