// v0.6: shared fixed right rail. The world activity panel and quest tracker
// both render into it, so the world section always stays above the quest log.

let rail = null;
let nearbySlot = null;
let worldSlot = null;
let questSlot = null;

export function resetRightRail() {
  rail?.remove();
  rail = null;
  nearbySlot = null;
  worldSlot = null;
  questSlot = null;
}

export function ensureRightRail() {
  if (rail?.isConnected) {
    return { rail, nearby: nearbySlot, world: worldSlot, quest: questSlot };
  }
  // A full body replacement (or a screen reset) can orphan the old rail.
  rail = null;
  nearbySlot = null;
  worldSlot = null;
  questSlot = null;
  rail = document.createElement('aside');
  rail.className = 'right-rail';
  nearbySlot = document.createElement('div');
  nearbySlot.className = 'right-rail-nearby';
  worldSlot = document.createElement('div');
  worldSlot.className = 'right-rail-world';
  questSlot = document.createElement('div');
  questSlot.className = 'right-rail-quest';
  rail.append(nearbySlot, worldSlot, questSlot);
  document.body.append(rail);
  return { rail, nearby: nearbySlot, world: worldSlot, quest: questSlot };
}
