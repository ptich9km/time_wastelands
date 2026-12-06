// Stage 10c-3: sprite icons with an emoji/number fallback.

import { defaultPortrait, portraitImage } from './portraits.js';

function fallbackElement(text, className) {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  return el;
}

function imageWithFallbacks(sources, fallbackText, className) {
  const unique = [...new Set(sources.filter(Boolean))];
  if (unique.length === 0) return fallbackElement(fallbackText, className);
  const img = document.createElement('img');
  img.className = className;
  img.alt = '';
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
export function spriteIcon(sources, fallbackText = '?', className = 'sprite-icon') {
  return imageWithFallbacks(sources, fallbackText, className);
}

/** v0.21: themed panel/navigation/service icon from the 6x6 atlas. */
export function panelIcon(name, fallbackText = '•', className = 'ui-icon') {
  return imageWithFallbacks(
    [`/assets/icons/ui/${name}.png`],
    fallbackText,
    className,
  );
}

export function itemIcon(item, fallbackText = '?', className = 'item-icon') {
  const fallback = item?.icon ?? fallbackText;
  if (!item?.iconImage) return fallbackElement(fallback, className);
  return imageWithFallbacks([item.iconImage], fallback, className);
}

export function mobIcon(participant, fallbackText = '?', className = 'mob-icon') {
  const refId = participant?.spriteId ?? participant?.refId;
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

export function characterPortrait(character, className = 'char-portrait') {
  const gender = character?.gender === 'female' ? 'female' : 'male';
  const fallbackText = gender === 'female' ? '♀' : '♂';
  const custom =
    character?.has_custom_portrait && character?.id
      ? `/api/characters/${encodeURIComponent(character.id)}/portrait`
      : null;
  return imageWithFallbacks(
    [custom, portraitImage(character?.portrait), portraitImage(defaultPortrait(gender))],
    fallbackText,
    className,
  );
}

export function npcPortrait(npc, fallbackText = '💬', className = 'npc-portrait') {
  const id = typeof npc === 'string' ? npc : npc?.id;
  if (!id && !npc?.portrait) return fallbackElement(fallbackText, className);
  // Prefer the id-based runtime file so a stale server portrait path cannot
  // show an old face after an art swap. The explicit data path is the fallback
  // for NPCs that reuse another portrait (for example envoys).
  const sources = [
    id ? `/assets/npcs/${id}.png` : null,
    npc?.portrait,
  ];
  return imageWithFallbacks(sources, fallbackText, className);
}
