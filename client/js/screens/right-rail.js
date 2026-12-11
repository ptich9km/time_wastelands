// v0.6: shared fixed right rail. The world activity panel and quest tracker
// both render into it, so the world section always stays above the quest log.

/** @type {HTMLElement | null} */
let rail = null;
/** @type {HTMLElement | null} */
let nearbySlot = null;
/** @type {HTMLElement | null} */
let worldSlot = null;
/** @type {HTMLElement | null} */
let questSlot = null;

export function resetRightRail() {
  rail?.remove();
  rail = null;
  nearbySlot = null;
  worldSlot = null;
  questSlot = null;
}

/**
 * @typedef {object} RightRailSlots
 * @property {HTMLElement} rail
 * @property {HTMLElement} nearby
 * @property {HTMLElement} world
 * @property {HTMLElement} quest
 */

/** @returns {RightRailSlots} */
export function ensureRightRail() {
  if (rail?.isConnected && nearbySlot && worldSlot && questSlot) {
    return { rail, nearby: nearbySlot, world: worldSlot, quest: questSlot };
  }
  // A full body replacement (or a screen reset) can orphan the old rail, so a
  // fresh tree is built and the module slots are repointed at it.
  const nextRail = document.createElement('aside');
  nextRail.className = 'right-rail';
  const nextNearby = document.createElement('div');
  nextNearby.className = 'right-rail-nearby';
  const nextWorld = document.createElement('div');
  nextWorld.className = 'right-rail-world';
  const nextQuest = document.createElement('div');
  nextQuest.className = 'right-rail-quest';
  nextRail.append(nextNearby, nextWorld, nextQuest);
  document.body.append(nextRail);
  rail = nextRail;
  nearbySlot = nextNearby;
  worldSlot = nextWorld;
  questSlot = nextQuest;
  return { rail: nextRail, nearby: nextNearby, world: nextWorld, quest: nextQuest };
}
