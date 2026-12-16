// v0.91: city action icons and hover animation cut from the Qwen atlases
// (import/city_actions_static_4x4.png and city_actions_hover_8x8.png).

export const CITY_ICON_KEYS = [
  'shop',
  'bank',
  'workshop',
  'missions',
  'arena',
  'contracts',
  'rest',
  'hospital',
  'dungeon',
  'expedition',
  'caravan',
  'garrison',
  'teleport',
  'prosperity',
  'patrol_crime',
  'city_robot',
];

/** Legacy 32px UI atlas names still used by the location action builder. */
/** @type {Record<string, string>} */
export const CITY_ICON_ALIASES = {
  service_shop: 'shop',
  service_bank: 'bank',
  service_workshop: 'workshop',
  service_missions: 'missions',
  service_arena: 'arena',
  service_contracts: 'contracts',
  service_rest: 'rest',
  service_hospital: 'hospital',
  service_dungeon: 'dungeon',
  service_caravan: 'caravan',
  action_travel: 'teleport',
};

const CITY_ICON_SET = new Set(CITY_ICON_KEYS);
const FRAME_COUNT = 4;
const FRAME_MS = 110;
/** @type {Set<string>} */
const preloadedKeys = new Set();
/** @type {WeakMap<HTMLElement, number>} */
const hoverTimers = new WeakMap();

/**
 * @param {string | null | undefined} name
 * @returns {string | null}
 */
export function resolveCityIconKey(name) {
  if (!name) return null;
  if (CITY_ICON_SET.has(name)) return name;
  return CITY_ICON_ALIASES[name] ?? null;
}

/**
 * @param {string} key
 * @returns {string}
 */
export function cityIconUrl(key) {
  return `/assets/icons/ui/city/${key}.png`;
}

/**
 * @param {string} key
 * @param {number} frame
 * @returns {string}
 */
export function cityIconFrameUrl(key, frame) {
  return `/assets/icons/ui/city/${key}_${frame}.png`;
}

/**
 * Preloads the four hover frames of an icon once per session.
 * @param {string} key
 */
export function preloadCityIconFrames(key) {
  if (preloadedKeys.has(key)) return;
  if (typeof Image === 'undefined') return;
  preloadedKeys.add(key);
  for (let frame = 0; frame < FRAME_COUNT; frame += 1) {
    const img = new Image();
    img.src = cityIconFrameUrl(key, frame);
  }
}

/**
 * @param {HTMLElement} button
 * @param {boolean} reset
 */
function stopHover(button, reset) {
  const timer = hoverTimers.get(button);
  if (timer !== undefined) {
    clearTimeout(timer);
    hoverTimers.delete(button);
  }
  if (!reset) return;
  const img = button.querySelector('img.city-action-icon');
  if (img instanceof HTMLImageElement) {
    const key = button.dataset.cityIcon;
    if (key) img.src = cityIconUrl(key);
  }
}

/**
 * Plays the 4-frame hover animation once on pointer enter or keyboard focus.
 * @param {HTMLButtonElement} button
 * @param {string} key
 */
export function bindCityIconHover(button, key) {
  if (!CITY_ICON_SET.has(key)) return;
  const img = button.querySelector('img.city-action-icon');
  if (!(img instanceof HTMLImageElement)) return;
  if (button.dataset.cityHoverBound === '1') return;
  button.dataset.cityHoverBound = '1';
  button.dataset.cityIcon = key;
  preloadCityIconFrames(key);

  const play = () => {
    if (button.disabled) return;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    stopHover(button, false);
    let frame = 0;
    const tick = () => {
      if (!button.isConnected || button.disabled) {
        stopHover(button, true);
        return;
      }
      if (frame >= FRAME_COUNT) {
        img.src = cityIconUrl(key);
        hoverTimers.delete(button);
        return;
      }
      img.src = cityIconFrameUrl(key, frame);
      frame += 1;
      hoverTimers.set(button, window.setTimeout(tick, FRAME_MS));
    };
    tick();
  };

  button.addEventListener('mouseenter', play);
  button.addEventListener('focus', play);
  button.addEventListener('mouseleave', () => stopHover(button, true));
  button.addEventListener('blur', () => stopHover(button, true));
}
