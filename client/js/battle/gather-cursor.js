// v0.71: dynamic gathering cursor for battlefield resources (mushrooms, herbs
// and loot crates). The cursor art lives in /assets/cursors/gather/ and changes
// with the hover state: far (walk closer), blocked (not enough AP) and ready
// (animated 4-frame glow loop, set by battle-map.js).

export const GATHER_CURSOR_HOTSPOT = '2 2';
export const GATHER_CURSOR_FRAME_MS = 140;
export const GATHER_CURSOR_KEYS = ['wild_mushroom', 'wild_herbs', 'wood', 'crate'];

/**
 * @typedef {'far' | 'blocked' | 'ready' | null} GatherCursorMode
 * @typedef {{ hovered: boolean, ready: boolean, mode: string, distance: number, ap: number, cost: number }} GatherCursorInput
 */

/**
 * Pure state resolver so the cursor logic can be tested without a browser.
 * @param {GatherCursorInput} input
 * @returns {GatherCursorMode}
 */
export function gatherCursorState(input) {
  if (!input.hovered || !input.ready || input.mode !== 'idle') return null;
  if (input.distance > 1) return 'far';
  if (input.ap < input.cost) return 'blocked';
  return 'ready';
}

/**
 * Maps an item id to a cursor art set. Unknown forageables reuse the mushroom
 * set rather than leaving the cursor without art.
 * @param {string | null | undefined} itemId
 * @returns {string}
 */
export function gatherCursorKey(itemId) {
  if (itemId === 'crate') return 'crate';
  if (itemId === 'wild_herbs') return 'wild_herbs';
  if (itemId === 'wood') return 'wood';
  return 'wild_mushroom';
}

/**
 * @param {string | null | undefined} itemId
 * @param {'far' | 'blocked' | 'ready'} mode
 * @param {number} [frame]
 * @returns {string}
 */
export function gatherCursorUrl(itemId, mode, frame = 0) {
  const key = gatherCursorKey(itemId);
  if (mode === 'ready') {
    const index = ((Math.trunc(frame) % 4) + 4) % 4;
    return `/assets/cursors/gather/${key}_ready_${index}.png`;
  }
  return `/assets/cursors/gather/${key}_${mode}.png`;
}

/**
 * Full CSS cursor value for `cursor: var(--gather-cursor)`.
 * @param {string | null | undefined} itemId
 * @param {'far' | 'blocked' | 'ready'} mode
 * @param {number} [frame]
 * @returns {string}
 */
export function gatherCursorCss(itemId, mode, frame = 0) {
  const [hotX, hotY] = GATHER_CURSOR_HOTSPOT.split(' ');
  return `url('${gatherCursorUrl(itemId, mode, frame)}') ${hotX} ${hotY}, pointer`;
}

/** Every runtime frame URL, used to preload the cursors before hovering. */
export function gatherCursorPreloadUrls() {
  /** @type {string[]} */
  const urls = [];
  for (const key of GATHER_CURSOR_KEYS) {
    urls.push(`/assets/cursors/gather/${key}_far.png`);
    urls.push(`/assets/cursors/gather/${key}_blocked.png`);
    for (let frame = 0; frame < 4; frame += 1) {
      urls.push(`/assets/cursors/gather/${key}_ready_${frame}.png`);
    }
  }
  return urls;
}
