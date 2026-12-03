// v0.6: shared fixed right rail. The world activity panel and quest tracker
// both render into it, so the world section always stays above the quest log.

let rail = null;
let worldSlot = null;
let questSlot = null;

export function resetRightRail() {
  rail?.remove();
  rail = null;
  worldSlot = null;
  questSlot = null;
}

export function ensureRightRail() {
  if (rail) {
    return { rail, world: worldSlot, quest: questSlot };
  }
  rail = document.createElement('aside');
  rail.className = 'right-rail';
  worldSlot = document.createElement('div');
  worldSlot.className = 'right-rail-world';
  questSlot = document.createElement('div');
  questSlot.className = 'right-rail-quest';
  rail.append(worldSlot, questSlot);
  document.body.append(rail);
  return { rail, world: worldSlot, quest: questSlot };
}
