// v0.25 scene vignettes for solo activities and caravans.
//
// The art layer is HTML on top of the location painting. `atlas_poi_props1.png`
// supplies one 1024px panel per vignette: caravan ambush, faction call and
// stalker rescue. Muzzle flashes are baked into the art; the image itself gets
// a slow recoil/brightness pulse so it still reads as a live firefight without
// a second flash layer.

const SCENE_ART = {
  caravan: '/assets/scene/caravan.png',
  faction: '/assets/scene/faction_call.png',
  stalker: '/assets/scene/stalker.png',
  // Generic solo ambush has no dedicated panel; the crouched stalker fits.
  crossfire: '/assets/scene/stalker.png',
};

/**
 * @param {string} src
 * @param {string} className
 * @param {string} [alt]
 * @returns {HTMLImageElement}
 */
function image(src, className, alt = '') {
  const img = document.createElement('img');
  img.className = className;
  img.src = src;
  img.alt = alt;
  img.draggable = false;
  return img;
}

/**
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLSpanElement}
 */
function span(className, text = '') {
  const node = document.createElement('span');
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

/**
 * Build the vignette for one scene activity.
 * @param {'caravan'|'faction'|'stalker'|'crossfire'} kind
 * @param {{ seed?: number, controllingFaction?: string | null }} [options]
 */
export function buildSceneActivityStage(kind, options = {}) {
  const stage = span(`scene-activity-stage has-art kind-${kind}`);
  stage.dataset.seed = String((options.seed ?? 0) % 2);
  stage.append(image(SCENE_ART[kind] ?? SCENE_ART.crossfire, 'scene-activity-art'));
  return stage;
}

/**
 * Map an activity row to a vignette kind. The API returns a numeric row id, so
 * the stable template name is read from titleKey; a string argument is also
 * accepted for tests and for future template-id fields.
 * @param {string | { id?: number | string, titleKey?: string }} activity
 */
export function activitySceneKind(activity) {
  const key = typeof activity === 'string'
    ? activity
    : `${activity?.titleKey ?? ''} ${activity?.id ?? ''}`;
  if (key.includes('faction_call')) return 'faction';
  if (key.includes('stalker')) return 'stalker';
  return 'crossfire';
}
