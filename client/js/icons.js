// Stage 10c-3: sprite icons with an emoji/number fallback.

import { defaultPortrait, portraitImage } from './portraits.js';

/** @typedef {{ icon?: string, iconImage?: string }} IconItem */
/** @typedef {{ spriteId?: string, refId?: string, isGolden?: boolean, isElite?: boolean }} IconParticipant */
/** @typedef {{ id?: string | number, gender?: string, has_custom_portrait?: boolean, portrait?: string }} IconCharacter */
/** @typedef {{ id?: string, portrait?: string }} IconNpc */

/**
 * @param {string} text
 * @param {string} className
 * @returns {HTMLSpanElement}
 */
function fallbackElement(text, className) {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  return el;
}

/**
 * @param {(string | null | undefined)[]} sources
 * @param {string} fallbackText
 * @param {string} className
 * @returns {HTMLElement}
 */
function imageWithFallbacks(sources, fallbackText, className) {
  /** @type {string[]} */
  const filtered = [];
  for (const source of sources) {
    if (typeof source === 'string' && source.length > 0) filtered.push(source);
  }
  /** @type {string[]} */
  const unique = [...new Set(filtered)];
  if (unique.length === 0) return fallbackElement(fallbackText, className);
  const img = document.createElement('img');
  img.className = className;
  img.alt = '';
  // v1.11: icons must never start a native browser image drag.
  img.draggable = false;
  let index = 0;
  img.addEventListener('error', () => {
    index += 1;
    if (index < unique.length) {
      img.src = unique[index];
    } else {
      img.replaceWith(fallbackElement(fallbackText, className));
    }
  });
  img.src = unique[0];
  return img;
}

/** Generic sprite with an emoji/text fallback; used by UI icon screens. */
/**
 * @param {(string | null | undefined)[]} sources
 * @param {string} [fallbackText]
 * @param {string} [className]
 * @returns {HTMLElement}
 */
export function spriteIcon(sources, fallbackText = '?', className = 'sprite-icon') {
  return imageWithFallbacks(sources, fallbackText, className);
}

/** v0.21: themed panel/navigation/service icon from the 6x6 atlas. */
/**
 * @param {string} name
 * @param {string} [fallbackText]
 * @param {string} [className]
 * @returns {HTMLElement}
 */
export function panelIcon(name, fallbackText = '•', className = 'ui-icon') {
  return imageWithFallbacks(
    [`/assets/icons/ui/${name}.png`],
    fallbackText,
    className,
  );
}

/**
 * @param {IconItem | null | undefined} item
 * @param {string} [fallbackText]
 * @param {string} [className]
 * @returns {HTMLElement}
 */
export function itemIcon(item, fallbackText = '?', className = 'item-icon') {
  const fallback = item?.icon ?? fallbackText;
  if (!item?.iconImage) return fallbackElement(fallback, className);
  return imageWithFallbacks([item.iconImage], fallback, className);
}

/**
 * @param {IconParticipant | null | undefined} participant
 * @param {string} [fallbackText]
 * @param {string} [className]
 * @returns {HTMLElement}
 */
export function mobIcon(participant, fallbackText = '?', className = 'mob-icon') {
  if (!participant) return fallbackElement(fallbackText, className);
  const refId = participant.spriteId ?? participant.refId;
  if (!refId) return fallbackElement(fallbackText, className);
  // v0.4: golden wins over elite; a missing _golden asset falls back to base.
  const sources = participant.isGolden
    ? [
        `/assets/mobs/${refId}_golden.png`,
        `/assets/mobs/${refId}_elite.png`,
        `/assets/mobs/${refId}.png`,
      ]
    : participant.isElite
      ? [`/assets/mobs/${refId}_elite.png`, `/assets/mobs/${refId}.png`]
      : [`/assets/mobs/${refId}.png`];
  return imageWithFallbacks(sources, fallbackText, className);
}

/**
 * @param {IconCharacter | null | undefined} character
 * @param {string} [className]
 * @returns {HTMLElement}
 */
export function characterPortrait(character, className = 'char-portrait') {
  const gender = character?.gender === 'female' ? 'female' : 'male';
  const fallbackText = gender === 'female' ? '♀' : '♂';
  const custom =
    character?.has_custom_portrait && character?.id
      ? `/api/characters/${encodeURIComponent(character.id)}/portrait`
      : null;
  const portrait = character?.portrait ? portraitImage(character.portrait) : null;
  return imageWithFallbacks(
    [custom, portrait, portraitImage(defaultPortrait(gender))],
    fallbackText,
    className,
  );
}

/**
 * @param {IconNpc | string | null | undefined} npc
 * @param {string} [fallbackText]
 * @param {string} [className]
 * @returns {HTMLElement}
 */
export function npcPortrait(npc, fallbackText = '💬', className = 'npc-portrait') {
  const npcObj = typeof npc === 'string' ? null : npc;
  const id = typeof npc === 'string' ? npc : npcObj?.id;
  if (!id && !npcObj?.portrait) return fallbackElement(fallbackText, className);
  // Prefer the id-based runtime file so a stale server portrait path cannot
  // show an old face after an art swap. The explicit data path is the fallback
  // for NPCs that reuse another portrait (for example envoys).
  const sources = [
    id ? `/assets/npcs/${id}.png` : null,
    npcObj?.portrait,
  ];
  return imageWithFallbacks(sources, fallbackText, className);
}
