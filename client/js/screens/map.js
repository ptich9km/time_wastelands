// Stage 3: world map. The map is open (every location is visible), but travel
// still follows the road graph. v0.14 adds a place list, selection, BFS route
// preview and an auto-walk that stops on battles/patrols.

import { getWorld, teleport as teleportApi, travel } from '../api.js';
import { loadDungeons } from '../dungeon-catalog.js';
import { getLang, t } from '../i18n.js';
import { BIOME_TILES } from '../map-biomes.js';
import {
  BIOME_BLOBS,
  TERRAIN_STAMPS,
  biomeAtPoint,
  buildTerrainDecor,
  hashText,
  locationArtKey,
  locationIconUrl,
} from '../map-art.js';
import { panelIcon } from '../icons.js';


/**
 * @typedef {object} MapCoords
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {object} MapConnection
 * @property {string} to
 * @property {string} type
 */

/**
 * @typedef {object} MapBattleInfo
 * @property {string} id
 * @property {string} hostName
 * @property {number} players
 * @property {string} [mode]
 */

/**
 * @typedef {object} MapLocation
 * @property {string} id
 * @property {string} [type]
 * @property {string} [nameKey]
 * @property {MapCoords} coords
 * @property {number} [dangerLevel]
 * @property {number} [effectiveDangerLevel]
 * @property {[number, number]} [levelRange]
 * @property {MapConnection[]} [connections]
 * @property {boolean} isVisible
 * @property {boolean} [isVisited]
 * @property {string | null} [controllingFaction]
 * @property {string | null} [activeControllerId]
 * @property {boolean} [freeCity]
 * @property {boolean} [factionBase]
 * @property {{ min: number, max: number } | null} [radiation]
 * @property {boolean} [teleport]
 * @property {{ nameKey: string, descriptionKey: string, dangerBand: string, status: string, mobIds: string[] } | null} [blockade]
 * @property {{ id: string, nameKey: string, icon?: string } | null} [faction]
 * @property {{ id: string, nameKey: string, icon?: string } | null} [activeFaction]
 * @property {{ nameKey: string, descriptionKey: string, tone: string, dangerMod?: number } | null} [event]
 * @property {MapBattleInfo | null} [activeBattle]
 * @property {MapServices} [services]
 * @property {string} [sectorId]
 */

/**
 * @typedef {object} MapServices
 * @property {boolean} [shop]
 * @property {boolean} [bank]
 * @property {boolean} [contracts]
 * @property {boolean} [workshop]
 * @property {boolean} [arena]
 * @property {boolean} [dungeon]
 * @property {number} [npcCount]
 */

/**
 * @typedef {object} MapSector
 * @property {string} id
 * @property {string} nameKey
 * @property {string} kind
 * @property {string} [factionId]
 * @property {boolean} [safeZone]
 * @property {boolean} [capturable]
 * @property {[number, number]} levelRange
 */

/**
 * @typedef {object} WorldTeleportRoute
 * @property {string} id
 * @property {string} from
 * @property {string} to
 * @property {number} fee
 * @property {string} [factionId]
 */

/**
 * @typedef {object} WorldData
 * @property {MapLocation[]} locations
 * @property {MapSector[]} [sectors]
 * @property {string} current
 * @property {{ minX: number, minY: number, maxX: number, maxY: number }} bounds
 * @property {WorldTeleportRoute[]} [teleports]
 * @property {number} [characterLevel]
 */

/**
 * @typedef {object} MapOptions
 * @property {() => void} [onCharacter]
 * @property {(locationId: string) => void} onLocation
 * @property {() => void} [onQuests]
 * @property {() => void} [onQuestsChanged]
 * @property {(travelResult: any) => void} onTraveled
 * @property {string} [focusLocationId]
 * @property {{ filter?: string, search?: string, selectedId?: string, scrollLeft?: number, scrollTop?: number }} [initialState]
 * @property {(patch: { filter?: string, search?: string, selectedId?: string, scrollLeft?: number, scrollTop?: number }) => void} [onStateChange]
 */

/**
 * @typedef {object} MapViewCenter
 * @property {number} fx
 * @property {number} fy
 */

/**
 * @typedef {object} MapDragState
 * @property {number} x
 * @property {number} y
 * @property {number} left
 * @property {number} top
 * @property {boolean} moved
 */

/** @typedef {{ kind: 'loc', loc: MapLocation, x: number, y: number, fixed: boolean }} MapLocEntry */
/** @typedef {{ kind: 'cluster', group: MapLocation[], x: number, y: number, fixed: boolean }} MapClusterEntry */
/** @typedef {MapLocEntry | MapClusterEntry} MapMarkerEntry */

/** @typedef {{ icon: string, label: string, className?: string, image?: string }} MapLegendEntry */

/** @type {Record<string, string>} */
export const TYPE_ICONS = {
  city: '🏙️',
  waste: '🌫️',
  ruins: '🏚️',
  mine: '⛏️',
  road: '🛤️',
  camp: '🏕️',
};

// Base travel animation duration by connection type (matches the server).
/** @type {Record<string, number>} */
export const TRAVEL_TIME_MS = { road: 900, plain: 1500 };

/** @type {Array<[string, string, string]>} */
const SERVICE_DEFS = [
  ['shop', '🛒', 'ui.map.service.shop'],
  ['bank', '🏦', 'ui.map.service.bank'],
  ['contracts', '📜', 'ui.map.service.contracts'],
  ['workshop', '🛠', 'ui.map.service.workshop'],
  ['arena', '🎯', 'ui.map.service.arena'],
  ['dungeon', '💀', 'ui.map.service.dungeon'],
];
// Art 54: painted map markers; active markers use the 4-frame pulse atlas.
/** @type {Record<string, string>} */
const SERVICE_MARKERS = {
  shop: 'marker_shop',
  bank: 'marker_bank',
  workshop: 'marker_workshop',
  arena: 'marker_arena',
  dungeon: 'marker_dungeon',
};
const MARKER_ANIM_FRAME_MS = 160;
const MAP_MARKERS = {
  battle: '/assets/icons/map/marker_battle.png',
  caravan: '/assets/icons/map/marker_caravan.png',
  boss: '/assets/icons/map/marker_boss.png',
  teleport: '/assets/icons/map/marker_teleport.png',
  event: '/assets/icons/map/marker_event.png',
  quest: '/assets/icons/map/marker_quest.png',
};
/** @param {string} name */
function markerImg(name, className = 'map-marker-icon') {
  const img = document.createElement('img');
  img.className = className;
  img.src = `/assets/icons/map/${name}.png`;
  img.alt = '';
  img.draggable = false;
  return img;
}
/** @param {string} clip */
function markerAnimImg(clip) {
  const img = markerImg(clip, 'map-marker-icon map-marker-anim');
  img.src = `/assets/fx/map/${clip}_0.png`;
  img.dataset.anim = clip;
  img.dataset.frame = '0';
  return img;
}

// v0.50: the field is always larger than the viewport, so the whole world is
// explored by scrolling instead of being squeezed into one static square.
const MAP_BASE_MIN = 980;
const MAP_BASE_MAX = 2000;

/**
 * @param {number} viewportHeight
 * @returns {number}
 */
export function mapBaseSize(viewportHeight) {
  const available = Math.max(320, (viewportHeight || 768) - 234);
  return Math.round(Math.min(MAP_BASE_MAX, Math.max(MAP_BASE_MIN, available * 2)));
}

// Faction territory wash and the bottom legend share one palette.
/** @type {Record<string, string>} */
export const FACTION_COLORS = {
  soviet: '#a83232',
  usa: '#4669a8',
  europe: '#408c78',
  china: '#c9a227',
  neutral: '#8a8178',
};
/** @type {string[]} */
export const MAP_FACTION_IDS = ['soviet', 'usa', 'europe', 'china'];

const MAP_COLS = 12;
const MAP_ROWS = 12;

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Runs a travel request with the "on the way" animation.
// Returns { status, data } after at least baseTimeMs has passed.
/**
 * @param {HTMLElement} progressEl
 * @param {string} toId
 * @param {string} name
 * @param {number} baseTimeMs
 * @returns {Promise<{ status: number, data: any }>}
 */
export async function travelWithProgress(progressEl, toId, name, baseTimeMs) {
  progressEl.replaceChildren();
  progressEl.classList.add('active');
  const label = document.createElement('span');
  label.className = 'bar-label';
  label.textContent = t('ui.travel.progress', { name });
  const fill = document.createElement('div');
  fill.className = 'travel-progress-fill';
  fill.style.transitionDuration = `${baseTimeMs}ms`;
  progressEl.append(fill, label);
  // Force a reflow so the width transition actually animates.
  void fill.offsetWidth;
  fill.style.width = '100%';
  const [result] = await Promise.all([travel(toId, getLang()), delay(baseTimeMs)]);
  progressEl.classList.remove('active');
  progressEl.replaceChildren();
  // Stage 7: an encounter flashes a notice before the battle screen opens.
  if (result.status === 200 && result.data?.battle) {
    const participants = /** @type {any[]} */ (
      result.data.battle.participants ?? []
    );
    const key = result.data?.blockade
      ? 'ui.travel.blockade'
      : result.data?.ambush
        ? 'ui.travel.ambush'
        : participants.some((p) => p.isGolden)
          ? 'ui.travel.encounter_golden'
          : participants.some((p) => p.isElite)
            ? 'ui.travel.encounter_elite'
            : 'ui.travel.encounter';
    const notice = document.createElement('span');
    notice.className = 'bar-label';
    notice.textContent = t(key, result.data?.blockade
      ? { name: t(result.data.blockade.nameKey) }
      : result.data?.ambush
        ? { name: t(result.data.ambush.nameKey) }
        : {});
    progressEl.append(notice);
    await delay(800);
    progressEl.replaceChildren();
  }
  return result;
}

/**
 * @param {string} fromId
 * @param {string} toId
 * @param {Map<string, MapLocation>} byId
 * @param {WorldTeleportRoute[]} [teleports]
 * @returns {string[] | null}
 */
function bfsPath(fromId, toId, byId, teleports = []) {
  if (fromId === toId) return [fromId];
  /** @type {string[][]} */
  const queue = [[fromId]];
  const seen = new Set([fromId]);
  while (queue.length > 0) {
    const path = queue.shift();
    if (!path) break;
    const current = path[path.length - 1];
    const loc = byId.get(current);
    // Walking edges plus paid teleport routes: both connect two locations,
    // but only teleports can bridge otherwise disconnected faction zones.
    const neighbors = (loc?.connections ?? []).map((conn) => conn.to);
    for (const route of teleports) {
      if (route.from === current) neighbors.push(route.to);
    }
    for (const neighborId of neighbors) {
      if (seen.has(neighborId)) continue;
      const next = [...path, neighborId];
      if (neighborId === toId) return next;
      seen.add(neighborId);
      queue.push(next);
    }
  }
  return null;
}

/**
 * @param {string} fromId
 * @param {Map<string, MapLocation>} byId
 * @param {MapLocation[]} locations
 * @returns {Map<string, number>}
 */
function routeDistanceMap(fromId, byId, locations) {
  const distances = new Map([[fromId, 0]]);
  const queue = [fromId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;
    const loc = byId.get(current);
    for (const connection of loc?.connections ?? []) {
      if (distances.has(connection.to)) continue;
      distances.set(connection.to, (distances.get(current) ?? 0) + 1);
      queue.push(connection.to);
    }
  }
  for (const loc of locations) {
    if (!distances.has(loc.id)) distances.set(loc.id, Number.POSITIVE_INFINITY);
  }
  return distances;
}

/**
 * options: { onCharacter(), onLocation(id), onTraveled(travelResult),
 * focusLocationId?, initialState?, onStateChange(patch) }
 * @param {HTMLElement} root
 * @param {MapOptions} options
 */
export function renderMap(root, options) {
  const initial = options.initialState ?? {};
  const wrap = document.createElement('div');
  wrap.className = 'map-screen';

  const layout = document.createElement('div');
  layout.className = 'map-layout';

  const sidebar = document.createElement('aside');
  sidebar.className = 'map-sidebar';
  const sidebarHead = document.createElement('div');
  sidebarHead.className = 'map-sidebar-head';
  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'map-search';
  search.placeholder = t('ui.map.search');
  search.setAttribute('aria-label', t('ui.map.search'));
  const filter = document.createElement('select');
  filter.className = 'map-filter';
  for (const key of ['all', 'city', 'road', 'waste', 'ruins', 'mine', 'camp', 'high']) {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = t(`ui.map.filter.${key}`);
    filter.append(option);
  }
  if (typeof initial.filter === 'string' && filter.querySelector(`option[value="${initial.filter}"]`)) {
    filter.value = initial.filter;
  }
  if (typeof initial.search === 'string') search.value = initial.search;
  filter.addEventListener('change', () => options.onStateChange?.({ filter: filter.value }));
  search.addEventListener('input', () => options.onStateChange?.({ search: search.value }));
  sidebarHead.append(search, filter);
  const placeList = document.createElement('div');
  placeList.className = 'map-place-list';

  // Details and the legend live in the sidebar: they must be visible at the
  // same time as the map, not pushed below a 600-700px field.
  const panel = document.createElement('section');
  panel.className = 'map-panel';
  const legend = document.createElement('details');
  legend.className = 'map-legend';
  const legendSummary = document.createElement('summary');
  legendSummary.textContent = t('ui.map.legend.title');
  legend.append(legendSummary);

  sidebar.append(sidebarHead, panel, placeList, legend);

  const center = document.createElement('div');
  center.className = 'map-center';

  let zoom = 1;
  // v0.37: deep zoom lets dense mine fields split; mouse drag pans the field.
  const MAX_ZOOM = 16;
  /** @type {{ minX: number, minY: number, maxX: number, maxY: number } | null} */
  let mapBounds = null;
  let redrawMarkers = () => {};
  let centerOnCurrent = () => {};
  const zoomBar = document.createElement('div');
  zoomBar.className = 'map-zoom';
  const zoomOut = document.createElement('button');
  zoomOut.type = 'button';
  zoomOut.className = 'icon-btn map-zoom-btn';
  zoomOut.title = t('ui.map.zoom.out');
  zoomOut.setAttribute('aria-label', t('ui.map.zoom.out'));
  zoomOut.append(panelIcon('action_zoom_out', '−', 'ui-icon map-ctrl-icon'));

  const zoomLabel = document.createElement('span');
  zoomLabel.className = 'map-zoom-label';
  zoomLabel.textContent = '1×';

  const zoomIn = document.createElement('button');
  zoomIn.type = 'button';
  zoomIn.className = 'icon-btn map-zoom-btn';
  zoomIn.title = t('ui.map.zoom.in');
  zoomIn.setAttribute('aria-label', t('ui.map.zoom.in'));
  zoomIn.append(panelIcon('action_zoom_in', '+', 'ui-icon map-ctrl-icon'));

  const zoomReset = document.createElement('button');
  zoomReset.type = 'button';
  zoomReset.className = 'icon-btn map-zoom-reset';
  zoomReset.title = t('ui.map.zoom.reset');
  zoomReset.setAttribute('aria-label', t('ui.map.zoom.reset'));
  zoomReset.append(panelIcon('action_zoom_reset', '1×', 'ui-icon map-ctrl-icon'));

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'icon-btn map-zoom-reset map-refresh-btn';
  refreshBtn.title = t('ui.map.button.refresh');
  refreshBtn.setAttribute('aria-label', t('ui.map.button.refresh'));
  refreshBtn.append(panelIcon('action_refresh', t('ui.map.button.refresh'), 'ui-icon map-ctrl-icon'));
  refreshBtn.addEventListener('click', () => renderMap(root, options));

  /** @param {number} next */
  const setZoom = (next) => {
    const clamped = Math.max(1, Math.min(MAX_ZOOM, next));
    if (clamped === zoom) return;
    const viewCenter = captureViewCenter();
    zoom = clamped;
    zoomLabel.textContent = `${zoom}×`;
    // The field is always bigger than the viewport: scrolling is the primary
    // way to explore the world, zoom only multiplies the base size.
    worldEl.style.width = `${mapBaseSize(window.innerHeight) * zoom}px`;
    gridWrap.classList.toggle('is-zoomed', zoom > 1);
    redrawMarkers();
    restoreViewCenter(viewCenter);
  };
  zoomOut.addEventListener('click', () => setZoom(zoom - 1));
  zoomIn.addEventListener('click', () => setZoom(zoom + 1));
  zoomReset.addEventListener('click', () => {
    setZoom(1);
    centerOnCurrent();
  });
  zoomBar.append(zoomOut, zoomLabel, zoomIn, zoomReset, refreshBtn);
  center.append(zoomBar);

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';
  const progressEl = document.createElement('div');
  progressEl.className = 'travel-progress';
  // Permanent faction decoding under the field: the colours painted into the
  // background must be explained without opening a collapsed legend.
  const legendBar = document.createElement('div');
  legendBar.className = 'map-legend-bar';
  // Right-click menu on map markers and place-list rows: compact vertical
  // actions that do not scroll away with the sidebar list.
  const contextMenu = document.createElement('div');
  contextMenu.className = 'map-context-menu';
  contextMenu.hidden = true;
  contextMenu.setAttribute('role', 'menu');

  const gridWrap = document.createElement('div');
  gridWrap.className = 'map-grid-wrap';
  // TimeZero-style rectangular world. The SVG draws terrain, roads and the
  // selected route; HTML markers keep labels, tooltips and click targets.
  const worldEl = document.createElement('div');
  worldEl.className = 'map-world';
  worldEl.style.width = `${mapBaseSize(typeof window === 'undefined' ? 768 : window.innerHeight)}px`;
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'map-world-svg');
  svg.setAttribute('viewBox', '-179 -179 359 359');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const markers = document.createElement('div');
  markers.className = 'map-world-locations';
  worldEl.append(svg, markers);
  /** @type {ReturnType<typeof setInterval> | null} */
  let markerAnimTimer = null;
  let markerAnimFrame = 0;
  function startMarkerAnim() {
    if (markerAnimTimer !== null) return;
    markerAnimTimer = setInterval(() => {
      if (!root.isConnected) {
        if (markerAnimTimer !== null) clearInterval(markerAnimTimer);
        markerAnimTimer = null;
        return;
      }
      markerAnimFrame = (markerAnimFrame + 1) % 4;
      for (const img of root.querySelectorAll('img.map-marker-anim')) {
        const clip = /** @type {HTMLImageElement} */ (img).dataset.anim;
        if (!clip) continue;
        /** @type {HTMLImageElement} */ (img).src = `/assets/fx/map/${clip}_${markerAnimFrame}.png`;
        /** @type {HTMLImageElement} */ (img).dataset.frame = String(markerAnimFrame);
      }
    }, MARKER_ANIM_FRAME_MS);
  }
  gridWrap.append(worldEl);

  // v0.37: keep the same world point under the cursor when zoom changes.
  /** @returns {MapViewCenter | null} */
  function captureViewCenter() {
    if (!mapBounds) return null;
    const wrapRect = gridWrap.getBoundingClientRect();
    const worldRect = worldEl.getBoundingClientRect();
    if (!worldRect.width || !worldRect.height) return null;
    return {
      fx: (wrapRect.left + wrapRect.width / 2 - worldRect.left) / worldRect.width,
      fy: (wrapRect.top + wrapRect.height / 2 - worldRect.top) / worldRect.height,
    };
  }

  /** @param {MapViewCenter | null} point */
  function restoreViewCenter(point) {
    if (!point) return;
    const raf = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (/** @type {() => void} */ callback) => setTimeout(callback, 0);
    raf(() => {
      const wrapRect = gridWrap.getBoundingClientRect();
      const worldRect = worldEl.getBoundingClientRect();
      if (!worldRect.width || !worldRect.height) return;
      gridWrap.scrollLeft +=
        worldRect.left + point.fx * worldRect.width - (wrapRect.left + wrapRect.width / 2);
      gridWrap.scrollTop +=
        worldRect.top + point.fy * worldRect.height - (wrapRect.top + wrapRect.height / 2);
    });
  }

  // v0.37: mouse drag pans the zoomed field. A drag must not also select the
  // marker it started on, hence the short click-suppression window.
  /** @type {MapDragState | null} */
  let dragState = null;
  let suppressClickUntil = 0;
  gridWrap.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' || event.button !== 0) return;
    dragState = {
      x: event.clientX,
      y: event.clientY,
      left: gridWrap.scrollLeft,
      top: gridWrap.scrollTop,
      moved: false,
    };
    /** @param {PointerEvent} moveEvent */
    const onMove = (moveEvent) => {
      if (!dragState) return;
      const dx = moveEvent.clientX - dragState.x;
      const dy = moveEvent.clientY - dragState.y;
      if (!dragState.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
      dragState.moved = true;
      moveEvent.preventDefault();
      gridWrap.scrollLeft = dragState.left - dx;
      gridWrap.scrollTop = dragState.top - dy;
      gridWrap.classList.add('dragging');
    };
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      gridWrap.classList.remove('dragging');
      if (dragState?.moved) suppressClickUntil = Date.now() + 300;
      dragState = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  });
  gridWrap.addEventListener('click', (event) => {
    if (Date.now() >= suppressClickUntil) return;
    suppressClickUntil = 0;
    event.stopPropagation();
    event.preventDefault();
  }, true);

  center.append(errorEl, progressEl, gridWrap, legendBar);

  layout.append(sidebar, center);
  wrap.append(layout, contextMenu);
  root.replaceChildren(wrap);

  /**
   * @param {string} titleKey
   * @param {MapLegendEntry[]} entries
   * @returns {HTMLElement}
   */
  function legendGroup(titleKey, entries) {
    const group = document.createElement('div');
    group.className = 'map-legend-group';
    const groupTitle = document.createElement('span');
    groupTitle.className = 'map-legend-title';
    groupTitle.textContent = t(titleKey);
    group.append(groupTitle);
    for (const entry of entries) {
      const item = document.createElement('span');
      item.className = 'map-legend-item';
      const icon = document.createElement('span');
      icon.className = `map-legend-icon ${entry.className ?? ''}`;
      if (entry.image) {
        const img = document.createElement('img');
        img.className = 'map-legend-img';
        img.src = entry.image;
        img.alt = '';
        icon.append(img);
      } else {
        icon.textContent = entry.icon;
      }
      const label = document.createElement('span');
      label.textContent = entry.label;
      item.append(icon, label);
      group.append(item);
    }
    return group;
  }

  legend.append(
    legendGroup('ui.map.legend.events', [
      { icon: '', image: MAP_MARKERS.event, label: t('ui.map.legend.event.danger') },
      { icon: '', image: MAP_MARKERS.event, label: t('ui.map.legend.event.loot') },
      { icon: '', image: MAP_MARKERS.event, label: t('ui.map.legend.event.calm') },
      { icon: '', image: MAP_MARKERS.event, label: t('ui.map.legend.event.mystery') },
      { icon: '', image: MAP_MARKERS.battle, label: t('ui.map.legend.battle') },
    ]),
    legendGroup('ui.map.legend.hazards', [
      { icon: '☢', label: t('ui.map.radiation'), className: 'hazard-radiation' },
      { icon: '🚧', label: t('ui.map.blockade'), className: 'hazard-blockade' },
    ]),
    legendGroup('ui.map.legend.places', [
      { icon: '', image: '/assets/icons/map/marker_shop.png', label: t('ui.map.service.shop') },
      { icon: '', image: '/assets/icons/map/marker_bank.png', label: t('ui.map.service.bank') },
      { icon: '📜', label: t('ui.map.service.contracts') },
      { icon: '', image: '/assets/icons/map/marker_workshop.png', label: t('ui.map.service.workshop') },
      { icon: '', image: '/assets/icons/map/marker_arena.png', label: t('ui.map.service.arena') },
      { icon: '', image: '/assets/icons/map/marker_dungeon.png', label: t('ui.map.service.dungeon') },
      { icon: '', image: MAP_MARKERS.teleport, label: t('ui.map.legend.teleport') },
    ]),
  );

  (async () => {
    const { status, data: rawWorld } = await getWorld();
    if (status !== 200) {
      errorEl.textContent = t('ui.error.data');
      return;
    }
    const data = /** @type {WorldData} */ (rawWorld);
    const bounds = data.bounds ?? { minX: -179, minY: -179, maxX: 180, maxY: 180 };
    mapBounds = bounds;
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanY = Math.max(1, bounds.maxY - bounds.minY);
    /** @param {number} x */
    const leftPct = (x) => ((x - bounds.minX) / spanX) * 100;
    /** @param {number} y */
    const topPct = (y) => ((y - bounds.minY) / spanY) * 100;

    // v0.50: with a scrollable field the player must not open the map on an
    // empty corner. Center the viewport on the current location once.
    /** @param {{ x: number, y: number }} point */
    const centerOnPoint = (point) => {
      const raf = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (/** @type {() => void} */ callback) => setTimeout(callback, 0);
      raf(() => {
        const wrapRect = gridWrap.getBoundingClientRect();
        const worldRect = worldEl.getBoundingClientRect();
        if (!worldRect.width || !worldRect.height) return;
        gridWrap.scrollLeft =
          ((point.x - bounds.minX) / spanX) * worldRect.width - wrapRect.width / 2;
        gridWrap.scrollTop =
          ((point.y - bounds.minY) / spanY) * worldRect.height - wrapRect.height / 2;
      });
    };
    centerOnCurrent = () => {
      if (current) centerOnPoint(current.coords);
    };
    const byId = new Map(data.locations.map((loc) => [loc.id, loc]));
    // v1.96.1: paid teleport routes and the character level for route danger.
    /** @type {WorldTeleportRoute[]} */
    const teleportRoutes = data.teleports ?? [];
    const characterLevel = data.characterLevel ?? 0;
    let current = byId.get(data.current);
    let adjacent = new Set((current?.connections ?? []).map((conn) => conn.to));
    const focusId = options.focusLocationId;
    const saved = options.initialState;
    // v1.96: a full re-render (interlude close, language switch) must not yank
    // the viewport away from the chosen destination — restore the saved
    // selection and scroll; only a fresh map centers on the current location.
    const savedSelected = saved?.selectedId;
    let selectedId = focusId && byId.has(focusId)
      ? focusId
      : savedSelected && byId.has(savedSelected)
        ? savedSelected
        : data.current;
    let routePath = bfsPath(data.current, selectedId, byId, teleportRoutes) ?? [data.current];

    /**
     * v1.96.1: the teleport route for step `i` of the path (path[i-1] →
     * path[i]), or null when the step is a plain walk.
     * @param {string[]} path
     * @param {number} i
     * @returns {WorldTeleportRoute | null}
     */
    const teleportStepAt = (path, i) =>
      teleportRoutes.find((route) => route.from === path[i - 1] && route.to === path[i]) ?? null;
    let traveling = false;
    let autoRunning = false;
    const savedScroll = saved && Number.isFinite(saved.scrollLeft) && Number.isFinite(saved.scrollTop)
      ? {
          left: /** @type {number} */ (saved.scrollLeft),
          top: /** @type {number} */ (saved.scrollTop),
        }
      : null;

    // Build the map defs: a warm terrain wash instead of a black rectangle.
    const defs = document.createElementNS(svgNS, 'defs');
    const terrain = document.createElementNS(svgNS, 'radialGradient');
    terrain.setAttribute('id', 'map-terrain');
    terrain.setAttribute('cx', '38%');
    terrain.setAttribute('cy', '34%');
    terrain.setAttribute('r', '82%');
    for (const [offset, color] of [
      ['0%', '#4a4031'],
      ['38%', '#2d2720'],
      ['100%', '#1a1612'],
    ]) {
      const stop = document.createElementNS(svgNS, 'stop');
      stop.setAttribute('offset', offset);
      stop.setAttribute('stop-color', color);
      terrain.append(stop);
    }
    defs.append(terrain);

    const bg = document.createElementNS(svgNS, 'rect');
    bg.setAttribute('x', String(bounds.minX));
    bg.setAttribute('y', String(bounds.minY));
    bg.setAttribute('width', String(spanX));
    bg.setAttribute('height', String(spanY));
    bg.setAttribute('class', 'map-world-bg');
    bg.setAttribute('fill', 'url(#map-terrain)');
    svg.append(defs, bg);

    // v0.38: TimeZero-style matrix of rectangular map cells. v0.39 replaced the
    // flat biome fills with the seamless textures from art 37: one <pattern> per
    // biome, keyed in user space (two cells across) so the ground is a single
    // continuous field instead of restarting at every cell border.
    const cellW = spanX / MAP_COLS;
    const cellH = spanY / MAP_ROWS;
    const patternW = cellW * 2;
    const patternH = cellH * 2;
    for (const [biome, url] of Object.entries(BIOME_TILES)) {
      const pattern = document.createElementNS(svgNS, 'pattern');
      pattern.setAttribute('id', `map-biome-${biome}`);
      pattern.setAttribute('patternUnits', 'userSpaceOnUse');
      pattern.setAttribute('width', String(patternW));
      pattern.setAttribute('height', String(patternH));
      const image = document.createElementNS(svgNS, 'image');
      image.setAttribute('href', url);
      image.setAttribute('width', String(patternW));
      image.setAttribute('height', String(patternH));
      image.setAttribute('preserveAspectRatio', 'none');
      pattern.append(image);
      defs.append(pattern);
    }
    /**
     * @param {number} col
     * @param {number} row
     * @returns {string}
     */
    function cellBiome(col, row) {
      if (col <= 2 && row <= 2) return 'grass';
      if (col >= 9 && row <= 5) return 'ash';
      if (col >= 9 || row >= 9) return 'desert';
      if (col <= 2 && row >= 9) return 'desert';
      return (col * 3 + row * 5) % 5 === 0 ? 'ash' : 'dirt';
    }
    const cellsLayer = document.createElementNS(svgNS, 'g');
    cellsLayer.setAttribute('class', 'map-cells');
    for (let row = 0; row < MAP_ROWS; row += 1) {
      for (let col = 0; col < MAP_COLS; col += 1) {
        const cell = document.createElementNS(svgNS, 'rect');
        cell.setAttribute('x', String(bounds.minX + col * cellW));
        cell.setAttribute('y', String(bounds.minY + row * cellH));
        cell.setAttribute('width', String(cellW));
        cell.setAttribute('height', String(cellH));
        cell.setAttribute('class', 'map-cell');
        cell.setAttribute('data-biome', cellBiome(col, row));
        cell.setAttribute('data-col', String(col));
        cell.setAttribute('data-row', String(row));
        cellsLayer.append(cell);
      }
    }
    svg.append(cellsLayer);

    // v0.93: the 12x12 cells stay in the DOM as biome metadata, but the
    // visible ground is organic: dirt base plus soft-edged masked blobs of
    // grass, ash and desert. This hides the old hard cell borders.
    const biomeField = document.createElementNS(svgNS, 'g');
    biomeField.setAttribute('class', 'map-biome-field');
    const baseRect = document.createElementNS(svgNS, 'rect');
    baseRect.setAttribute('x', String(bounds.minX));
    baseRect.setAttribute('y', String(bounds.minY));
    baseRect.setAttribute('width', String(spanX));
    baseRect.setAttribute('height', String(spanY));
    baseRect.setAttribute('class', 'map-biome-base');
    baseRect.setAttribute('fill', 'url(#map-biome-dirt)');
    biomeField.append(baseRect);

    const blurFilter = document.createElementNS(svgNS, 'filter');
    blurFilter.setAttribute('id', 'map-biome-blur');
    blurFilter.setAttribute('x', '-20%');
    blurFilter.setAttribute('y', '-20%');
    blurFilter.setAttribute('width', '140%');
    blurFilter.setAttribute('height', '140%');
    const blur = document.createElementNS(svgNS, 'feGaussianBlur');
    blur.setAttribute('stdDeviation', '17');
    blurFilter.append(blur);
    defs.append(blurFilter);

    for (const [biome, blobs] of Object.entries(BIOME_BLOBS)) {
      const mask = document.createElementNS(svgNS, 'mask');
      mask.setAttribute('id', `map-biome-mask-${biome}`);
      mask.setAttribute('maskUnits', 'userSpaceOnUse');
      mask.setAttribute('x', String(bounds.minX));
      mask.setAttribute('y', String(bounds.minY));
      mask.setAttribute('width', String(spanX));
      mask.setAttribute('height', String(spanY));
      const maskBg = document.createElementNS(svgNS, 'rect');
      maskBg.setAttribute('x', String(bounds.minX));
      maskBg.setAttribute('y', String(bounds.minY));
      maskBg.setAttribute('width', String(spanX));
      maskBg.setAttribute('height', String(spanY));
      maskBg.setAttribute('fill', '#000');
      mask.append(maskBg);
      const shapes = document.createElementNS(svgNS, 'g');
      shapes.setAttribute('fill', '#fff');
      shapes.setAttribute('filter', 'url(#map-biome-blur)');
      for (const [cx, cy, rx, ry] of blobs) {
        const ellipse = document.createElementNS(svgNS, 'ellipse');
        ellipse.setAttribute('cx', String(cx));
        ellipse.setAttribute('cy', String(cy));
        ellipse.setAttribute('rx', String(rx));
        ellipse.setAttribute('ry', String(ry));
        shapes.append(ellipse);
      }
      mask.append(shapes);
      defs.append(mask);
      const layer = document.createElementNS(svgNS, 'rect');
      layer.setAttribute('x', String(bounds.minX));
      layer.setAttribute('y', String(bounds.minY));
      layer.setAttribute('width', String(spanX));
      layer.setAttribute('height', String(spanY));
      layer.setAttribute('class', `map-biome-layer map-biome-layer-${biome}`);
      layer.setAttribute('fill', `url(#map-biome-${biome})`);
      layer.setAttribute('mask', `url(#map-biome-mask-${biome})`);
      biomeField.append(layer);
    }
    svg.append(biomeField);

    // v0.93: soft hill-shade overlay over the ground tiles so the field reads
    // as terrain instead of a flat colored sheet. Kept underneath territory,
    // terrain stamps and roads.
    const relief = document.createElementNS(svgNS, 'image');
    relief.setAttribute('href', '/assets/textures/map/relief_shade.png');
    relief.setAttribute('x', String(bounds.minX));
    relief.setAttribute('y', String(bounds.minY));
    relief.setAttribute('width', String(spanX));
    relief.setAttribute('height', String(spanY));
    relief.setAttribute('preserveAspectRatio', 'none');
    relief.setAttribute('class', 'map-relief-shade');
    svg.append(relief);

    // v0.50: light faction wash. Every matrix cell belongs to the nearest
    // visible location, so a captured garrison repaints the ground on the next
    // refresh. The fill stays translucent and keeps the biome art visible.
    const territoryLayer = document.createElementNS(svgNS, 'g');
    territoryLayer.setAttribute('class', 'map-territory');
    const visibleLocations = data.locations.filter((loc) => loc.isVisible);
    /**
     * @param {number} x
     * @param {number} y
     * @returns {string | null}
     */
    const controllerIdAt = (x, y) => {
      let best = null;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const loc of visibleLocations) {
        const dx = loc.coords.x - x;
        const dy = loc.coords.y - y;
        const distance = dx * dx + dy * dy;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = loc;
        }
      }
      return best ? best.activeControllerId ?? best.controllingFaction ?? null : null;
    };
    for (let row = 0; row < MAP_ROWS; row += 1) {
      for (let col = 0; col < MAP_COLS; col += 1) {
        const cell = document.createElementNS(svgNS, 'rect');
        cell.setAttribute('x', String(bounds.minX + col * cellW));
        cell.setAttribute('y', String(bounds.minY + row * cellH));
        cell.setAttribute('width', String(cellW));
        cell.setAttribute('height', String(cellH));
        cell.setAttribute('class', 'map-territory-cell');
        const controller = controllerIdAt(
          bounds.minX + (col + 0.5) * cellW,
          bounds.minY + (row + 0.5) * cellH,
        );
        cell.setAttribute('data-controller', controller ?? 'neutral');
        cell.setAttribute(
          'fill',
          controller ? FACTION_COLORS[controller] ?? FACTION_COLORS.neutral : FACTION_COLORS.neutral,
        );
        cell.setAttribute('fill-opacity', controller ? '0.12' : '0.05');
        territoryLayer.append(cell);
      }
    }
    svg.append(territoryLayer);

    // Soft heartlands around the four faction bases: the corners read as
    // someone's territory even while most locations are still neutral.
    const haloLayer = document.createElementNS(svgNS, 'g');
    haloLayer.setAttribute('class', 'map-faction-halos');
    for (const loc of data.locations) {
      if (!loc.isVisible || !loc.factionBase) continue;
      const factionId = loc.activeControllerId ?? loc.controllingFaction;
      if (!factionId || !FACTION_COLORS[factionId]) continue;
      const gradientId = `map-halo-${factionId}`;
      if (!defs.querySelector(`#${gradientId}`)) {
        const gradient = document.createElementNS(svgNS, 'radialGradient');
        gradient.setAttribute('id', gradientId);
        gradient.setAttribute('cx', '50%');
        gradient.setAttribute('cy', '50%');
        gradient.setAttribute('r', '50%');
        for (const [offset, opacity] of /** @type {Array<[string, string]>} */ ([
          ['0%', '0.15'],
          ['55%', '0.07'],
          ['100%', '0'],
        ])) {
          const stop = document.createElementNS(svgNS, 'stop');
          stop.setAttribute('offset', offset);
          stop.setAttribute('stop-color', FACTION_COLORS[factionId]);
          stop.setAttribute('stop-opacity', opacity);
          gradient.append(stop);
        }
        defs.append(gradient);
      }
      const halo = document.createElementNS(svgNS, 'ellipse');
      halo.setAttribute('cx', String(loc.coords.x));
      halo.setAttribute('cy', String(loc.coords.y));
      halo.setAttribute('rx', '140');
      halo.setAttribute('ry', '100');
      halo.setAttribute('class', `map-faction-halo map-faction-halo-${factionId}`);
      halo.setAttribute('fill', `url(#${gradientId})`);
      haloLayer.append(halo);
    }
    svg.append(haloLayer);

    // Region tint blobs: broad visual anchors, not interactive areas.
    const regions = document.createElementNS(svgNS, 'g');
    regions.setAttribute('class', 'map-regions');
    for (const [x, y, radius, color] of /** @type {Array<[number, number, number, string]>} */ ([
      [-145, -40, 72, 'rgba(112, 88, 54, 0.18)'],
      [-40, -40, 68, 'rgba(84, 104, 72, 0.16)'],
      [80, -60, 74, 'rgba(102, 74, 56, 0.16)'],
      [0, 70, 78, 'rgba(92, 92, 68, 0.16)'],
      [138, 145, 88, 'rgba(122, 76, 62, 0.16)'],
    ])) {
      const blob = document.createElementNS(svgNS, 'ellipse');
      blob.setAttribute('cx', String(x));
      blob.setAttribute('cy', String(y));
      blob.setAttribute('rx', String(radius));
      blob.setAttribute('ry', String(radius * 0.72));
      blob.setAttribute('fill', color);
      regions.append(blob);
    }
    svg.append(regions);

    // v0.93: illustrated terrain stamps (mountains, forests, dunes, craters)
    // scattered deterministically around nodes and roads, matched to the same
    // biome blobs that paint the ground.
    const terrainLayer = document.createElementNS(svgNS, 'g');
    terrainLayer.setAttribute('class', 'map-terrain');
    for (const stamp of buildTerrainDecor(visibleLocations, bounds, biomeAtPoint)) {
      const image = document.createElementNS(svgNS, 'image');
      image.setAttribute('href', TERRAIN_STAMPS[stamp.name] ?? stamp.url);
      image.setAttribute('x', String(-stamp.size / 2));
      image.setAttribute('y', String(-stamp.size / 2));
      image.setAttribute('width', String(stamp.size));
      image.setAttribute('height', String(stamp.size));
      image.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      image.setAttribute(
        'transform',
        `translate(${stamp.x.toFixed(2)} ${stamp.y.toFixed(2)}) scale(${stamp.flip} 1)`,
      );
      image.setAttribute('class', 'map-terrain-stamp');
      terrainLayer.append(image);
    }
    svg.append(terrainLayer);

    for (const [cls, text] of /** @type {Array<[string, string]>} */ ([
      ['map-coord-tl', `${bounds.minX},${bounds.minY}`],
      ['map-coord-tr', `${bounds.maxX},${bounds.minY}`],
      ['map-coord-bl', `${bounds.minX},${bounds.maxY}`],
      ['map-coord-br', `${bounds.maxX},${bounds.maxY}`],
    ])) {
      const label = document.createElement('span');
      label.className = `map-coord ${cls}`;
      label.textContent = text;
      worldEl.append(label);
    }

    // v0.93: roads are gently bowed trails instead of ruler-straight rays.
    // The bow is deterministic per edge (hash of both ids), so the same road
    // always bends the same way and the route preview follows the same curve.
    /** @param {{x:number,y:number}} from @param {{x:number,y:number}} to @param {string} key */
    const curveControl = (from, to, key) => {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.001) return { x: from.x, y: from.y };
      const hash = hashText(key);
      const direction = hash & 1 ? 1 : -1;
      const amount = 0.6 + ((hash >>> 1) % 100) / 100 * 0.6;
      const amp = Math.min(9, len * 0.14) * direction * amount;
      return {
        x: (from.x + to.x) / 2 - (dy / len) * amp,
        y: (from.y + to.y) / 2 + (dx / len) * amp,
      };
    };
    /** @param {{x:number,y:number}} from @param {{x:number,y:number}} to @param {string} key */
    const curveSegment = (from, to, key) => {
      const control = curveControl(from, to, key);
      return `Q ${control.x.toFixed(2)} ${control.y.toFixed(2)} ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;
    };

    // Roads connect locations wherever the graph says there is a route.
    const roads = document.createElementNS(svgNS, 'g');
    roads.setAttribute('class', 'map-roads');
    const drawnRoads = new Set();
    for (const loc of data.locations) {
      if (!loc.isVisible) continue;
      for (const conn of loc.connections ?? []) {
        const target = byId.get(conn.to);
        if (!target?.isVisible) continue;
        const key = [loc.id, target.id].sort().join('|');
        if (drawnRoads.has(key)) continue;
        drawnRoads.add(key);
        const d =
          `M ${loc.coords.x.toFixed(2)} ${loc.coords.y.toFixed(2)} ` +
          curveSegment(loc.coords, target.coords, key);
        const casing = document.createElementNS(svgNS, 'path');
        casing.setAttribute('d', d);
        casing.setAttribute('class', `map-road-casing map-road-casing-${conn.type}`);
        const line = document.createElementNS(svgNS, 'path');
        line.setAttribute('d', d);
        line.setAttribute('class', `map-road map-road-${conn.type}`);
        roads.append(casing, line);
      }
    }
    svg.append(roads);

    const routeLayer = document.createElementNS(svgNS, 'g');
    routeLayer.setAttribute('class', 'map-route-layer');
    svg.append(routeLayer);

    const catalog = await loadDungeons();
    const dungeonByLocation = new Map(catalog.map((d) => [d.locationId, d]));

    const routeDistances = () => routeDistanceMap(data.current, byId, data.locations);

    /**
     * v1.96.1: path rendered step by step — teleport hops carry a fee badge,
     * steps whose level range starts above the character's level get a danger
     * marker.
     * @param {string[]} path
     * @returns {string}
     */
    function routeNames(path) {
      const parts = [t(byId.get(path[0])?.nameKey ?? `location.${path[0]}.name`)];
      for (let i = 1; i < path.length; i += 1) {
        const loc = byId.get(path[i]);
        const name = t(loc?.nameKey ?? `location.${path[i]}.name`);
        const teleport = teleportStepAt(path, i);
        const aboveLevel = !teleport && characterLevel > 0
          && (loc?.levelRange?.[0] ?? 0) > characterLevel;
        const badge = teleport
          ? `<span class="map-route-teleport" title="${t('ui.map.panel.teleport_fee', { n: teleport.fee })}"> ⇄ ${t('ui.map.panel.teleport', { n: teleport.fee })}</span>`
          : aboveLevel
            ? `<span class="map-route-danger" title="${t('ui.map.panel.danger_level', { min: loc?.levelRange?.[0] ?? 0 })}"> ☠</span>`
            : '';
        parts.push(` → ${name}${badge}`);
      }
      return parts.join('');
    }

    /** @param {string[] | null} path */
    function drawRoute(path) {
      routeLayer.replaceChildren();
      if (!path || path.length < 2) return;
      /** @type {MapLocation[]} */
      const pathLocs = [];
      for (const id of path) {
        const loc = byId.get(id);
        if (loc) pathLocs.push(loc);
      }
      let prev = pathLocs[0];
      if (!prev) return;
      let d = `M ${prev.coords.x.toFixed(2)} ${prev.coords.y.toFixed(2)}`;
      for (let i = 1; i < pathLocs.length; i += 1) {
        const next = pathLocs[i];
        if (!next) continue;
        const key = [prev.id, next.id].sort().join('|');
        d += ` ${curveSegment(prev.coords, next.coords, key)}`;
        prev = next;
      }
      if (prev === pathLocs[0]) return;
      const halo = document.createElementNS(svgNS, 'path');
      halo.setAttribute('d', d);
      halo.setAttribute('class', 'map-route-halo');
      const line = document.createElementNS(svgNS, 'path');
      line.setAttribute('d', d);
      line.setAttribute('class', 'map-route-line');
      routeLayer.append(halo, line);
      for (let i = 0; i < path.length; i += 1) {
        const loc = byId.get(path[i]);
        if (!loc) continue;
        const dot = document.createElementNS(svgNS, 'circle');
        dot.setAttribute('cx', String(loc.coords.x));
        dot.setAttribute('cy', String(loc.coords.y));
        dot.setAttribute('r', '2.6');
        // v1.96.1: teleport hops and above-level steps get distinct markers.
        const teleport = i > 0 ? teleportStepAt(path, i) : null;
        const aboveLevel = !teleport && i > 0 && characterLevel > 0
          && (loc.levelRange?.[0] ?? 0) > characterLevel;
        dot.setAttribute('class', teleport
          ? 'map-route-dot map-route-dot-teleport'
          : aboveLevel
            ? 'map-route-dot map-route-dot-danger'
            : 'map-route-dot');
        routeLayer.append(dot);
      }
    }

    function selectedLocation() {
      return byId.get(selectedId) ?? current;
    }

    /** @param {string} id */
    function setSelected(id) {
      selectedId = id;
      options.onStateChange?.({ selectedId: id });
      const target = selectedLocation();
      routePath = bfsPath(data.current, target?.id ?? data.current, byId, teleportRoutes) ?? [data.current];
      drawRoute(routePath);
      redrawMarkers();
      refreshList();
      renderPanel();
    }

    function renderPanel() {
      const loc = selectedLocation();
      if (!loc) return;
      const path = routePath.length > 0 ? routePath : [data.current];
      const isCurrent = loc.id === data.current;
      const isAdjacent = adjacent.has(loc.id);
      const steps = Math.max(0, path.length - 1);
      // The sidebar is a place selector, not a second location sheet: only the
      // name goes here. Danger is a decision input, so it sits with the action
      // buttons at the bottom of the panel.
      const lines = [`<h3 class="map-panel-title">${t(loc.nameKey ?? '')}</h3>`];
      const sector = (data.sectors ?? []).find((entry) => entry.id === loc.sectorId);
      if (sector) {
        lines.push(
          `<p class="map-panel-line map-panel-sector">${t('ui.map.panel.sector', {
            name: t(sector.nameKey),
            min: sector.levelRange[0],
            max: sector.levelRange[1],
          })}</p>`,
        );
      }
      const activeFaction = loc.activeFaction ?? loc.faction;
      if (activeFaction) {
        lines.push(`<p class="map-panel-line">${t('ui.map.panel.faction', { faction: t(activeFaction.nameKey) })}</p>`);
      }
      if (loc.freeCity) lines.push(`<p class="map-panel-line">${t('ui.map.free_city')}</p>`);
      if (loc.event) {
        lines.push(`<p class="map-panel-line">${t('ui.map.panel.event', { event: t(loc.event.nameKey) })}</p>`);
      }
      if (loc.blockade && loc.blockade.status !== 'safe') {
        lines.push(`<p class="map-panel-line">${t('ui.map.panel.blockade', {
          name: t(loc.blockade.nameKey),
          band: t(`ui.blockade.band.${loc.blockade.dangerBand}`),
        })}</p>`);
      }
      if (loc.radiation) {
        lines.push(`<p class="map-panel-line">${t('ui.map.panel.radiation', { min: loc.radiation.min, max: loc.radiation.max })}</p>`);
      }
      const npcCount = loc.services?.npcCount ?? 0;
      if (npcCount > 0) {
        lines.push(`<p class="map-panel-line">${t('ui.map.service.npcs_count', { n: npcCount })}</p>`);
      }
      if (isCurrent) {
        const exits = (loc.connections ?? [])
          .map((conn) => t(byId.get(conn.to)?.nameKey ?? `location.${conn.to}.name`))
          .join(', ');
        lines.push(`<p class="map-panel-exits">${t('ui.map.panel.exits', { exits: exits || t('ui.map.panel.no_exits') })}</p>`);
      } else {
        lines.push(`<p class="map-panel-route">${steps === 0 ? t('ui.map.panel.current') : t('ui.map.panel.route_steps', { n: steps })}</p>`);
        if (path.length > 1) lines.push(`<p class="map-panel-path">${routeNames(path)}</p>`);
        if (!isAdjacent) lines.push(`<p class="map-panel-hint">${t('ui.map.panel.auto_hint')}</p>`);
      }
      panel.innerHTML = lines.join('');
      const actions = document.createElement('div');
      actions.className = 'map-panel-actions';
      const danger = document.createElement('p');
      danger.className = 'map-panel-danger';
      danger.textContent = `☠ ${t('ui.map.panel.danger', {
        value: loc.effectiveDangerLevel ?? loc.dangerLevel ?? 0,
      })}`;
      actions.append(danger);
      if (isCurrent) {
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'btn btn-secondary map-open-btn';
        open.textContent = t('ui.map.button.open');
        open.addEventListener('click', () => options.onLocation(loc.id));
        actions.append(open);
      } else {
        // A foreign location is a preview, not a place the player stands in.
        // The button shows the road instead of opening a dead-end screen.
        const route = document.createElement('button');
        route.type = 'button';
        route.className = 'btn btn-secondary map-route-btn';
        route.textContent = t('ui.map.button.route');
        route.addEventListener('click', () => {
          setSelected(loc.id);
        });
        actions.append(route);
      }
      if (!isCurrent && isAdjacent) {
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'btn map-travel-btn';
        go.textContent = t('ui.map.button.travel');
        go.addEventListener('click', async () => {
          if (traveling || autoRunning) return;
          const result = await travelStep(loc.id, false);
          if (!result || result.status !== 200) return;
          options.onTraveled(result.data);
        });
        actions.append(go);
      }
      if (!isCurrent && path.length > 1) {
        const auto = document.createElement('button');
        auto.type = 'button';
        auto.className = 'btn btn-secondary map-auto-btn';
        auto.textContent = autoRunning ? t('ui.map.button.auto_running') : t('ui.map.button.auto');
        auto.disabled = autoRunning;
        auto.addEventListener('click', () => {
          if (!traveling && !autoRunning) void startAutoRoute();
        });
        actions.append(auto);
      }
      if (!isCurrent) {
        const reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'btn btn-secondary map-reset-route-btn';
        reset.textContent = t('ui.map.button.reset_route');
        reset.addEventListener('click', () => setSelected(data.current));
        actions.append(reset);
      }
      panel.append(actions);
    }

    function refreshList() {
      const query = search.value.trim().toLowerCase();
      const filterValue = filter.value;
      const distances = routeDistances();
      const rows = data.locations
        .filter((loc) => loc.isVisible)
        .filter((loc) => {
          if (filterValue === 'all') return true;
          if (filterValue === 'high') return (loc.levelRange?.[1] ?? 0) > 10;
          return loc.type === filterValue;
        })
        .filter((loc) => !query || t(loc.nameKey ?? '').toLowerCase().includes(query))
        .sort((a, b) => {
          const da = distances.get(a.id) ?? Number.POSITIVE_INFINITY;
          const db = distances.get(b.id) ?? Number.POSITIVE_INFINITY;
          if (da !== db) return da - db;
          return t(a.nameKey ?? '').localeCompare(t(b.nameKey ?? ''));
        });
      placeList.replaceChildren();
      if (rows.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'map-list-empty';
        empty.textContent = query ? t('ui.map.search_empty') : t('ui.map.filter_empty');
        placeList.append(empty);
        return;
      }
      for (const loc of rows) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'map-place';
        row.dataset.placeId = loc.id;
        if (loc.id === data.current) row.classList.add('current');
        if (loc.id === selectedId) row.classList.add('selected');
        if (adjacent.has(loc.id)) row.classList.add('reachable');
        const icon = document.createElement('span');
        icon.className = 'map-place-icon';
        icon.textContent = TYPE_ICONS[loc.type ?? ''] ?? '❓';
        const body = document.createElement('span');
        body.className = 'map-place-body';
        const name = document.createElement('span');
        name.className = 'map-place-name';
        name.textContent = t(loc.nameKey ?? '');
        const meta = document.createElement('span');
        meta.className = 'map-place-meta';
        const distance = distances.get(loc.id);
        const distanceText = loc.id === data.current
          ? t('ui.map.place.current')
          : Number.isFinite(distance)
            ? t('ui.map.place.distance', { n: distance ?? 0 })
            : t('ui.map.place.no_route');
        const [levelMin, levelMax] = loc.levelRange ?? [0, 0];
        meta.textContent = `${t(`ui.location.type.${loc.type ?? ''}`)} · ${levelMin}–${levelMax} · ${distanceText}`;
        body.append(name, meta);
        row.append(icon, body);
        if (loc.id === data.current) {
          const badge = document.createElement('span');
          badge.className = 'map-place-badge current';
          badge.textContent = t('ui.map.place.here');
          row.append(badge);
        } else if (adjacent.has(loc.id)) {
          const badge = document.createElement('span');
          badge.className = 'map-place-badge reachable';
          badge.textContent = t('ui.map.place.reachable');
          row.append(badge);
        }
        row.addEventListener('click', () => setSelected(loc.id));
        row.addEventListener('contextmenu', (event) => {
          event.preventDefault();
          openContextMenu(loc.id, event.clientX, event.clientY);
        });
        placeList.append(row);
      }
    }

    /**
     * @param {string} targetId
     * @param {boolean} stay
     */
    async function travelStep(targetId, stay) {
      const conn = (current?.connections ?? []).find((entry) => entry.to === targetId);
      if (!conn) {
        errorEl.textContent = t('ui.map.error.not_adjacent');
        return null;
      }
      traveling = true;
      const target = byId.get(targetId);
      const result = await travelWithProgress(
        progressEl,
        targetId,
        t(target?.nameKey ?? `location.${targetId}.name`),
        TRAVEL_TIME_MS[conn.type] ?? TRAVEL_TIME_MS.plain,
      );
      traveling = false;
      if (result.status !== 200) {
        const code = result.data?.error ?? 'unknown_location';
        errorEl.textContent =
          code === 'active_dungeon_run'
            ? t('ui.dungeon.error.active_dungeon_run')
            : t(`ui.map.error.${code}`);
        return result;
      }
      data.current = result.data.toLocationId ?? targetId;
      current = byId.get(data.current);
      adjacent = new Set((current?.connections ?? []).map((entry) => entry.to));
      if (stay) {
        setSelected(targetId);
      }
      return result;
    }

    async function startAutoRoute() {
      const targetId = selectedId;
      const path = bfsPath(data.current, targetId, byId, teleportRoutes);
      if (!path || path.length < 2) return;
      autoRunning = true;
      errorEl.textContent = '';
      renderPanel();
      for (let i = 1; i < path.length; i += 1) {
        const next = path[i];
        // v1.96.1: a teleport hop is not a walk — pay the pad route instead.
        const hop = teleportStepAt(path, i);
        let result;
        if (hop) {
          traveling = true;
          result = await teleportApi(hop.id);
          traveling = false;
          if (result.status !== 200) {
            const code = result.data?.error ?? 'unknown_location';
            errorEl.textContent =
              code === 'not_enough_money'
                ? t('ui.teleport.not_enough_money')
                : t(`ui.map.error.${code}`);
            break;
          }
          data.current = result.data.toLocationId ?? next;
          current = byId.get(data.current);
          adjacent = new Set((current?.connections ?? []).map((entry) => entry.to));
        } else {
          result = await travelStep(next, next !== targetId);
          if (!result) break;
          if (result.status !== 200) break;
        }
        const dataResult = result.data;
        if (dataResult?.battle || dataResult?.npcEncounter || dataResult?.ambush) {
          options.onTraveled(dataResult);
          break;
        }
        if (next === targetId) {
          options.onTraveled(dataResult);
          break;
        }
      }
      autoRunning = false;
      if (selectedId !== data.current) renderPanel();
    }

    function closeContextMenu() {
      if (contextMenu.hidden) return;
      contextMenu.hidden = true;
      contextMenu.replaceChildren();
      contextMenu.removeAttribute('data-location-id');
    }

    /**
     * @param {string} id
     * @param {number} x
     * @param {number} y
     */
    function openContextMenu(id, x, y) {
      const loc = byId.get(id);
      if (!loc) return;
      setSelected(id);
      const isCurrent = id === data.current;
      const path = routePath.length > 0 ? routePath : [data.current];
      const canTravel = !isCurrent && adjacent.has(id) && !traveling && !autoRunning;
      const canAuto = !isCurrent && path.length > 1 && !traveling && !autoRunning;
      contextMenu.replaceChildren();
      contextMenu.dataset.locationId = id;
      const title = document.createElement('span');
      title.className = 'map-context-title';
      title.textContent = t(loc.nameKey ?? '');
      contextMenu.append(title);
      /** @type {Array<{ action: string, labelKey: string, enabled: boolean, run: () => void }>} */
      const items = [
        {
          action: 'travel',
          labelKey: 'ui.map.button.travel',
          enabled: canTravel,
          run: async () => {
            if (traveling || autoRunning) return;
            const result = await travelStep(loc.id, false);
            if (!result || result.status !== 200) return;
            options.onTraveled(result.data);
          },
        },
        {
          action: 'auto',
          labelKey: 'ui.map.button.auto',
          enabled: canAuto,
          run: () => {
            if (traveling || autoRunning) return;
            void startAutoRoute();
          },
        },
        {
          action: 'close',
          labelKey: 'ui.map.button.close',
          enabled: true,
          run: () => {},
        },
      ];
      let firstEnabled = null;
      for (const item of items) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'map-context-item';
        button.dataset.action = item.action;
        button.setAttribute('role', 'menuitem');
        button.textContent = t(item.labelKey);
        button.disabled = !item.enabled;
        if (item.enabled && !firstEnabled) firstEnabled = button;
        button.addEventListener('click', () => {
          if (button.disabled) return;
          closeContextMenu();
          item.run();
        });
        contextMenu.append(button);
      }
      contextMenu.hidden = false;
      const width = 150;
      const height = 132;
      const viewportW = typeof window === 'undefined' ? 1024 : window.innerWidth || 1024;
      const viewportH = typeof window === 'undefined' ? 768 : window.innerHeight || 768;
      const left = Math.max(4, Math.min(x, viewportW - width - 4));
      const top = Math.max(4, Math.min(y, viewportH - height - 4));
      contextMenu.style.left = `${left}px`;
      contextMenu.style.top = `${top}px`;
      firstEnabled?.focus();
    }

    wrap.addEventListener('pointerdown', (event) => {
      if (contextMenu.hidden) return;
      if (contextMenu.contains(/** @type {Node} */ (event.target))) return;
      closeContextMenu();
    }, true);
    wrap.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !contextMenu.hidden) {
        event.preventDefault();
        closeContextMenu();
      }
    });
    gridWrap.addEventListener('scroll', closeContextMenu, { passive: true });
    placeList.addEventListener('scroll', closeContextMenu, { passive: true });

    search.addEventListener('input', refreshList);
    filter.addEventListener('change', refreshList);

    /**
     * @param {MapLocation} loc
     * @param {MapCoords} [at]
     * @returns {HTMLButtonElement}
     */
    const makeMarker = (loc, at = loc.coords) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'map-location visible';
      cell.dataset.locationId = loc.id;
      cell.dataset.type = loc.type;
      cell.style.left = `${leftPct(at.x)}%`;
      cell.style.top = `${topPct(at.y)}%`;
      cell.dataset.faction = loc.activeControllerId ?? loc.controllingFaction ?? 'neutral';
      if (loc.freeCity) cell.dataset.freeCity = 'true';
      // v0.93: every marker is an illustrated art icon (city / mine / ruin /
      // camp / wasteland landmark) with a faction flag instead of a 32px
      // emoji disc or a rectangular thumbnail.
      const artKey = locationArtKey(loc);
      cell.dataset.art = artKey;
      cell.classList.add('has-art');
      const image = document.createElement('img');
      image.className = 'map-location-art';
      image.src = locationIconUrl(loc);
      image.alt = '';
      image.draggable = false;
      cell.append(image);
      const faction = loc.activeFaction ?? loc.faction;
      const controllerId = loc.activeControllerId ?? loc.controllingFaction ?? null;
      if (loc.freeCity || controllerId || faction) {
        const flag = document.createElement('span');
        flag.className = 'map-location-flag';
        flag.setAttribute('aria-hidden', 'true');
        if (loc.freeCity) flag.dataset.free = 'true';
        cell.append(flag);
      }
      const label = document.createElement('span');
      label.className = 'map-location-label';
      label.textContent = t(loc.nameKey ?? '');
      cell.append(label);
      const dungeonHere = dungeonByLocation.get(loc.id);
      const lines = [
        t('ui.map.tooltip', {
          name: t(loc.nameKey ?? ''),
          level: `${loc.levelRange?.[0] ?? 0}–${loc.levelRange?.[1] ?? 0}`,
          danger: loc.effectiveDangerLevel ?? loc.dangerLevel ?? 0,
        }),
      ];
      const activeFaction = loc.activeFaction ?? loc.faction;
      if (activeFaction) {
        lines.push(t('ui.map.tooltip.faction', { faction: t(activeFaction.nameKey) }));
      }
      if (loc.freeCity) lines.push(t('ui.map.free_city'));
      if (loc.event) {
        lines.push(t('ui.map.tooltip.event', {
          event: t(loc.event.nameKey),
          desc: t(loc.event.descriptionKey),
        }));
        const badge = document.createElement('span');
        badge.className = `map-marker map-marker-event tone-${loc.event.tone}`;
        badge.append(markerImg('marker_event'));
        badge.title = `${t(loc.event.nameKey)} — ${t(loc.event.descriptionKey)}`;
        cell.append(badge);
      }
      if (loc.activeBattle) {
        const battle = loc.activeBattle;
        lines.push(t('ui.map.tooltip.battle', { host: battle.hostName || '—', n: battle.players }));
        const badge = document.createElement('span');
        badge.className = 'map-marker map-marker-battle';
        badge.append(markerAnimImg('battle_pulse'));
        badge.title = t('ui.map.tooltip.battle', { host: battle.hostName || '—', n: battle.players });
        cell.append(badge);
      }
      if (loc.radiation && loc.radiation.max > 0) {
        lines.push(t('ui.map.tooltip.radiation', { min: loc.radiation.min, max: loc.radiation.max }));
        const badge = document.createElement('span');
        badge.className = 'map-marker map-marker-radiation';
        badge.textContent = '☢';
        badge.title = t('ui.map.tooltip.radiation', { min: loc.radiation.min, max: loc.radiation.max });
        cell.append(badge);
      }
      if (loc.teleport) {
        lines.push(t('ui.map.tooltip.teleport'));
        const badge = document.createElement('span');
        badge.className = 'map-marker map-marker-teleport';
        badge.append(markerAnimImg('teleport_glow'));
        badge.title = t('ui.map.tooltip.teleport');
        cell.append(badge);
      }
      if (loc.blockade) {
        const band = t(`ui.blockade.band.${loc.blockade.dangerBand}`);
        if (loc.blockade.status === 'safe') {
          lines.push(t('ui.location.blockade.cleared'));
        } else {
          lines.push(t('ui.map.tooltip.blockade', { name: t(loc.blockade.nameKey), band }));
          const badge = document.createElement('span');
          badge.className = 'map-marker map-marker-blockade';
          badge.textContent = loc.blockade.status === 'unknown' ? '?' : '🚧';
          badge.title = loc.blockade.status === 'unknown'
            ? t('ui.map.blockade.unknown')
            : t(loc.blockade.nameKey);
          cell.append(badge);
        }
      }
      const services = loc.services ?? {};
      const serviceFlags = /** @type {Record<string, any>} */ (services);
      const serviceItems = SERVICE_DEFS.filter(([key]) => serviceFlags[key]);
      const serviceNpcCount = services.npcCount ?? 0;
      if (serviceNpcCount > 0) serviceItems.push(['npcs', '👥', 'ui.map.service.npcs']);
      if (serviceItems.length > 0) {
        const row = document.createElement('span');
        row.className = 'map-services';
        // A 32-36px marker cannot carry five emoji legibly. Keep two and turn
        // the rest into a +N badge; the panel and tooltip carry the full list.
        for (const [key, icon, labelKey] of serviceItems.slice(0, 2)) {
          const service = document.createElement('span');
          service.className = `map-service map-service-${key}`;
          const markerName = SERVICE_MARKERS[key];
          if (markerName) {
            service.append(markerImg(markerName, 'map-service-icon'));
          } else {
            service.textContent = icon;
          }
          service.title =
            key === 'dungeon' && dungeonHere
              ? t(dungeonHere.nameKey)
              : key === 'npcs'
                ? t('ui.map.service.npcs_count', { n: serviceNpcCount })
                : t(labelKey);
          row.append(service);
        }
        if (serviceItems.length > 2) {
          const more = document.createElement('span');
          more.className = 'map-service map-service-more';
          more.textContent = `+${serviceItems.length - 2}`;
          row.append(more);
        }
        cell.append(row);
        lines.push(t('ui.map.tooltip.services', {
          services: serviceItems
            .map(([key, , labelKey]) =>
              key === 'npcs'
                ? t('ui.map.service.npcs_count', { n: serviceNpcCount })
                : t(labelKey))
            .join(', '),
        }));
      }
      cell.title = lines.join('\n');
      cell.setAttribute('aria-label', lines.join('. '));
      cell.addEventListener('click', () => {
        if (loc.id === data.current) {
          options.onLocation(loc.id);
          return;
        }
        setSelected(loc.id);
      });
      cell.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        openContextMenu(loc.id, event.clientX, event.clientY);
      });
      if (loc.id === data.current) cell.classList.add('current');
      if (adjacent.has(loc.id)) cell.classList.add('reachable');
      if (loc.id === selectedId) cell.classList.add('selected');
      return cell;
    };

    // v0.37: markers are clustered by real distance, not by grid cells. The
    // old floor(x / cell) split neighbours that sat on opposite sides of a cell
    // border (e.g. two mines one world unit apart), so their 36-100px markers
    // landed on top of each other.
    /**
     * @param {MapLocation[]} locations
     * @param {number} threshold
     * @returns {MapLocation[][]}
     */
    function clusterByDistance(locations, threshold) {
      const parent = locations.map((_, index) => index);
      /** @param {number} index */
      const find = (index) => {
        let root = index;
        while (parent[root] !== root) root = parent[root];
        while (parent[index] !== root) {
          const next = parent[index];
          parent[index] = root;
          index = next;
        }
        return root;
      };
      for (let i = 0; i < locations.length; i += 1) {
        for (let j = i + 1; j < locations.length; j += 1) {
          const dx = locations[i].coords.x - locations[j].coords.x;
          const dy = locations[i].coords.y - locations[j].coords.y;
          if (Math.hypot(dx, dy) > threshold) continue;
          const a = find(i);
          const b = find(j);
          if (a !== b) parent[b] = a;
        }
      }
      const groups = new Map();
      locations.forEach((loc, index) => {
        const root = find(index);
        const group = groups.get(root) ?? [];
        group.push(loc);
        groups.set(root, group);
      });
      return [...groups.values()];
    }

    // Pushes overlapping marker centres apart in world units. The current
    // location stays pinned; everything else moves just enough for a gap.
    /**
     * @param {MapMarkerEntry[]} entries
     * @param {number} widthPx
     */
    function declutter(entries, widthPx) {
      const worldPerPx = spanX / Math.max(1, widthPx);
      const minPx = 76;
      for (let pass = 0; pass < 3; pass += 1) {
        for (let i = 0; i < entries.length; i += 1) {
          for (let j = i + 1; j < entries.length; j += 1) {
            const a = entries[i];
            const b = entries[j];
            const dxPx = (b.x - a.x) / worldPerPx;
            const dyPx = (b.y - a.y) / worldPerPx;
            const distancePx = Math.hypot(dxPx, dyPx);
            if (distancePx >= minPx) continue;
            if (a.fixed && b.fixed) continue;
            const push = (minPx - distancePx + 0.5) * worldPerPx;
            const ux = distancePx > 0.001 ? dxPx / distancePx : 1;
            const uy = distancePx > 0.001 ? dyPx / distancePx : 0;
            if (a.fixed) {
              b.x += ux * push;
              b.y += uy * push;
            } else if (b.fixed) {
              a.x -= ux * push;
              a.y -= uy * push;
            } else {
              a.x -= (ux * push) / 2;
              a.y -= (uy * push) / 2;
              b.x += (ux * push) / 2;
              b.y += (uy * push) / 2;
            }
          }
        }
      }
    }

    redrawMarkers = () => {
      const frag = document.createDocumentFragment();
      const currentLoc = data.locations.find((loc) => loc.isVisible && loc.id === data.current);
      const pool = data.locations.filter((loc) => loc.isVisible && loc.id !== data.current);
      // One marker is 36px plus a small gap; convert that to world units for
      // the current rendered width (clientWidth is 0 in jsdom, hence a zoom
      // based fallback).
      const widthPx = worldEl.clientWidth || mapBaseSize(window.innerHeight) * zoom;
      const worldPerPx = spanX / Math.max(1, widthPx);
      const groups = clusterByDistance(pool, 56 * worldPerPx);
      const atMaxZoom = zoom >= MAX_ZOOM;
      /** @type {MapMarkerEntry[]} */
      const entries = [];
      for (const group of groups) {
        if (group.length === 1) {
          const loc = group[0];
          entries.push({ kind: 'loc', loc, x: loc.coords.x, y: loc.coords.y, fixed: false });
          continue;
        }
        const avgX = group.reduce((sum, loc) => sum + loc.coords.x, 0) / group.length;
        const avgY = group.reduce((sum, loc) => sum + loc.coords.y, 0) / group.length;
        if (!atMaxZoom) {
          entries.push({ kind: 'cluster', group, x: avgX, y: avgY, fixed: false });
          continue;
        }
        // At max zoom a cluster is fanned out instead of trapping the player:
        // every member becomes a clickable marker around the group centre.
        const radiusPx = Math.max(38, group.length * 16);
        group.forEach((loc, index) => {
          const angle = (index / group.length) * Math.PI * 2 - Math.PI / 2;
          entries.push({
            kind: 'loc',
            loc,
            x: avgX + Math.cos(angle) * radiusPx * worldPerPx,
            y: avgY + Math.sin(angle) * radiusPx * worldPerPx,
            fixed: false,
          });
        });
      }
      if (currentLoc) {
        entries.push({
          kind: 'loc',
          loc: currentLoc,
          x: currentLoc.coords.x,
          y: currentLoc.coords.y,
          fixed: true,
        });
      }
      declutter(entries, widthPx);
      for (const entry of entries) {
        if (entry.kind === 'loc') {
          frag.append(makeMarker(entry.loc, { x: entry.x, y: entry.y }));
          continue;
        }
        const cluster = document.createElement('button');
        cluster.type = 'button';
        cluster.className = 'map-cluster';
        cluster.dataset.count = String(entry.group.length);
        cluster.style.left = `${leftPct(entry.x)}%`;
        cluster.style.top = `${topPct(entry.y)}%`;
        cluster.textContent = `⛏×${entry.group.length}`;
        cluster.title = `${t('ui.map.cluster', { n: entry.group.length })}\n${t('ui.map.cluster.hint')}`;
        cluster.addEventListener('click', () => setZoom(zoom * 2));
        frag.append(cluster);
      }
      markers.replaceChildren(frag);
      startMarkerAnim();
    };

    const renderLegendBar = () => {
      legendBar.replaceChildren();
      const counts = new Map();
      let neutral = 0;
      let free = 0;
      for (const loc of data.locations) {
        if (!loc.isVisible) continue;
        if (loc.freeCity) free += 1;
        const controller = loc.activeControllerId ?? loc.controllingFaction ?? null;
        if (controller) counts.set(controller, (counts.get(controller) ?? 0) + 1);
        else neutral += 1;
      }
      /**
       * @param {string} factionId
       * @param {string} color
       * @param {string} labelText
       * @param {string} countText
       * @returns {HTMLElement}
       */
      const makeItem = (factionId, color, labelText, countText) => {
        const item = document.createElement('span');
        item.className = 'map-legend-bar-item';
        item.dataset.faction = factionId;
        const swatch = document.createElement('span');
        swatch.className = `map-legend-swatch faction-${factionId}`;
        swatch.style.background = color;
        const label = document.createElement('span');
        label.className = 'map-legend-bar-label';
        label.textContent = labelText;
        const count = document.createElement('span');
        count.className = 'map-legend-bar-count';
        count.textContent = countText;
        item.append(swatch, label, count);
        return item;
      };
      const title = document.createElement('span');
      title.className = 'map-legend-bar-title';
      title.textContent = t('ui.map.legend.territory');
      legendBar.append(title);
      for (const factionId of MAP_FACTION_IDS) {
        legendBar.append(makeItem(
          factionId,
          FACTION_COLORS[factionId],
          t(`faction.${factionId}.name`),
          t('ui.map.legend.controls', { n: counts.get(factionId) ?? 0 }),
        ));
      }
      legendBar.append(makeItem(
        'neutral',
        FACTION_COLORS.neutral,
        t('ui.map.legend.neutral'),
        t('ui.map.legend.controls', { n: neutral }),
      ));
      if (free > 0) {
        const freeItem = document.createElement('span');
        freeItem.className = 'map-legend-bar-item map-legend-bar-free';
        freeItem.textContent = `🏳 ${t('ui.map.free_city')}`;
        legendBar.append(freeItem);
      }
    };

    legend.append(
      legendGroup(
        'ui.map.legend.sectors',
        (data.sectors ?? []).map((sector) => ({
          icon: '▮',
          label: `${t(sector.nameKey)} · ${t('ui.map.legend.level_range', {
            min: sector.levelRange[0],
            max: sector.levelRange[1],
          })}`,
          className: sector.factionId
            ? `faction-${sector.factionId}`
            : sector.kind === 'central'
              ? 'faction-neutral'
              : '',
        })),
      ),
    );
    setSelected(selectedId);
    redrawMarkers();
    // Restore the saved viewport when re-rendering mid-route; a fresh map
    // (no saved scroll) keeps the classic center-on-current behaviour.
    const raf = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (/** @type {() => void} */ callback) => setTimeout(callback, 0);
    if (savedScroll) {
      raf(() => {
        gridWrap.scrollLeft = savedScroll.left;
        gridWrap.scrollTop = savedScroll.top;
      });
    } else {
      centerOnCurrent();
    }
    // Persist the viewport so any full re-render puts the player back where
    // they were looking (the selection itself is saved in setSelected).
    gridWrap.addEventListener('scroll', () => {
      options.onStateChange?.({
        scrollLeft: gridWrap.scrollLeft,
        scrollTop: gridWrap.scrollTop,
      });
    }, { passive: true });
    renderLegendBar();
  })();
}
