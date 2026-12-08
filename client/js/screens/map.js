// Stage 3: world map. The map is open (every location is visible), but travel
// still follows the road graph. v0.14 adds a place list, selection, BFS route
// preview and an auto-walk that stops on battles/patrols.

import { getWorld, travel } from '../api.js';
import { loadDungeons } from '../dungeon-catalog.js';
import { getLang, t } from '../i18n.js';

export const TYPE_ICONS = {
  city: '🏙️',
  waste: '🌫️',
  ruins: '🏚️',
  mine: '⛏️',
  road: '🛤️',
  camp: '🏕️',
};

// Base travel animation duration by connection type (matches the server).
export const TRAVEL_TIME_MS = { road: 900, plain: 1500 };

const EVENT_ICONS = { danger: '⚠', loot: '💰', calm: '☀', mystery: '❓' };
const SERVICE_DEFS = [
  ['shop', '🛒', 'ui.map.service.shop'],
  ['bank', '🏦', 'ui.map.service.bank'],
  ['contracts', '📜', 'ui.map.service.contracts'],
  ['workshop', '🛠', 'ui.map.service.workshop'],
  ['arena', '🎯', 'ui.map.service.arena'],
  ['dungeon', '💀', 'ui.map.service.dungeon'],
];

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Runs a travel request with the "on the way" animation.
// Returns { status, data } after at least baseTimeMs has passed.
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
    const participants = result.data.battle.participants ?? [];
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

function bfsPath(fromId, toId, byId) {
  if (fromId === toId) return [fromId];
  const queue = [[fromId]];
  const seen = new Set([fromId]);
  while (queue.length > 0) {
    const path = queue.shift();
    const current = path[path.length - 1];
    const loc = byId.get(current);
    for (const connection of loc?.connections ?? []) {
      if (seen.has(connection.to)) continue;
      const next = [...path, connection.to];
      if (connection.to === toId) return next;
      seen.add(connection.to);
      queue.push(next);
    }
  }
  return null;
}

function routeDistanceMap(fromId, byId, locations) {
  const distances = new Map([[fromId, 0]]);
  const queue = [fromId];
  while (queue.length > 0) {
    const current = queue.shift();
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

// options: { onCharacter(), onLocation(id), onTraveled(travelResult),
//            focusLocationId?, initialState?, onStateChange(patch) }
export function renderMap(root, options) {
  const initial = options.initialState ?? {};
  const wrap = document.createElement('div');
  wrap.className = 'map-screen';

  const head = document.createElement('div');
  head.className = 'map-head';
  const title = document.createElement('h2');
  title.className = 'map-title';
  title.textContent = t('ui.map.title');
  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const refreshBtn = document.createElement('button');
  refreshBtn.className = 'btn btn-secondary';
  refreshBtn.textContent = t('ui.map.button.refresh');
  refreshBtn.addEventListener('click', () => renderMap(root, options));
  // Character and current-location shortcuts live in the persistent game nav;
  // repeating them here only added noise above the map.
  buttons.append(refreshBtn);
  head.append(title, buttons);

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
  let redrawMarkers = () => {};
  const zoomBar = document.createElement('div');
  zoomBar.className = 'map-zoom';
  const zoomOut = document.createElement('button');
  zoomOut.type = 'button';
  zoomOut.className = 'btn btn-secondary map-zoom-btn';
  zoomOut.textContent = '−';
  zoomOut.title = t('ui.map.zoom.out');
  const zoomLabel = document.createElement('span');
  zoomLabel.className = 'map-zoom-label';
  zoomLabel.textContent = '1×';
  const zoomIn = document.createElement('button');
  zoomIn.type = 'button';
  zoomIn.className = 'btn btn-secondary map-zoom-btn';
  zoomIn.textContent = '+';
  zoomIn.title = t('ui.map.zoom.in');
  const zoomReset = document.createElement('button');
  zoomReset.type = 'button';
  zoomReset.className = 'btn btn-secondary map-zoom-reset';
  zoomReset.textContent = t('ui.map.zoom.reset');
  const setZoom = (next) => {
    zoom = Math.max(1, Math.min(8, next));
    zoomLabel.textContent = `${zoom}×`;
    // At 1x let CSS cap the square by viewport height; percentages above 1x
    // intentionally overflow the scroll wrapper for zooming.
    worldEl.style.width = zoom === 1 ? '' : `${zoom * 100}%`;
    worldEl.classList.toggle('show-labels', zoom >= 2);
    redrawMarkers();
  };
  zoomOut.addEventListener('click', () => setZoom(zoom - 1));
  zoomIn.addEventListener('click', () => setZoom(zoom + 1));
  zoomReset.addEventListener('click', () => setZoom(1));
  zoomBar.append(zoomOut, zoomLabel, zoomIn, zoomReset);
  center.append(zoomBar);

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';
  const progressEl = document.createElement('div');
  progressEl.className = 'travel-progress';

  const gridWrap = document.createElement('div');
  gridWrap.className = 'map-grid-wrap';
  // TimeZero-style rectangular world. The SVG draws terrain, roads and the
  // selected route; HTML markers keep labels, tooltips and click targets.
  const worldEl = document.createElement('div');
  worldEl.className = 'map-world';
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'map-world-svg');
  svg.setAttribute('viewBox', '-179 -179 359 359');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const markers = document.createElement('div');
  markers.className = 'map-world-locations';
  worldEl.append(svg, markers);
  gridWrap.append(worldEl);

  center.append(errorEl, progressEl, gridWrap);

  layout.append(sidebar, center);
  wrap.append(head, layout);
  root.replaceChildren(wrap);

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
      icon.textContent = entry.icon;
      const label = document.createElement('span');
      label.textContent = entry.label;
      item.append(icon, label);
      group.append(item);
    }
    return group;
  }

  legend.append(
    legendGroup('ui.map.legend.factions', [
      { icon: '☭', label: t('faction.soviet.name'), className: 'faction-soviet' },
      { icon: '🦅', label: t('faction.usa.name'), className: 'faction-usa' },
      { icon: '⚕', label: t('faction.europe.name'), className: 'faction-europe' },
      { icon: '🐉', label: t('faction.china.name'), className: 'faction-china' },
      { icon: '•', label: t('ui.map.legend.neutral'), className: 'faction-neutral' },
      { icon: '🏳', label: t('ui.map.free_city'), className: 'faction-neutral' },
    ]),
    legendGroup('ui.map.legend.events', [
      { icon: EVENT_ICONS.danger, label: t('ui.map.legend.event.danger') },
      { icon: EVENT_ICONS.loot, label: t('ui.map.legend.event.loot') },
      { icon: EVENT_ICONS.calm, label: t('ui.map.legend.event.calm') },
      { icon: EVENT_ICONS.mystery, label: t('ui.map.legend.event.mystery') },
      { icon: '⚔', label: t('ui.map.legend.battle') },
    ]),
    legendGroup('ui.map.legend.hazards', [
      { icon: '☢', label: t('ui.map.radiation'), className: 'hazard-radiation' },
      { icon: '🚧', label: t('ui.map.blockade'), className: 'hazard-blockade' },
    ]),
    legendGroup('ui.map.legend.places', [
      { icon: '🛒', label: t('ui.map.service.shop') },
      { icon: '🏦', label: t('ui.map.service.bank') },
      { icon: '📜', label: t('ui.map.service.contracts') },
      { icon: '🛠', label: t('ui.map.service.workshop') },
      { icon: '🎯', label: t('ui.map.service.arena') },
      { icon: '💀', label: t('ui.map.service.dungeon') },
    ]),
  );

  (async () => {
    const { status, data } = await getWorld();
    if (status !== 200) {
      errorEl.textContent = t('ui.error.data');
      return;
    }
    const bounds = data.bounds ?? { minX: -179, minY: -179, maxX: 180, maxY: 180 };
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanY = Math.max(1, bounds.maxY - bounds.minY);
    const leftPct = (x) => ((x - bounds.minX) / spanX) * 100;
    const topPct = (y) => ((y - bounds.minY) / spanY) * 100;
    let byId = new Map(data.locations.map((loc) => [loc.id, loc]));
    let current = byId.get(data.current);
    let adjacent = new Set((current?.connections ?? []).map((conn) => conn.to));
    const focusId = options.focusLocationId;
    let selectedId = focusId && byId.has(focusId) ? focusId : data.current;
    let routePath = bfsPath(data.current, selectedId, byId) ?? [data.current];
    let traveling = false;
    let autoRunning = false;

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
    const pattern = document.createElementNS(svgNS, 'pattern');
    pattern.setAttribute('id', 'map-grid-pattern');
    pattern.setAttribute('width', '30');
    pattern.setAttribute('height', '30');
    pattern.setAttribute('patternUnits', 'userSpaceOnUse');
    const gridPath = document.createElementNS(svgNS, 'path');
    gridPath.setAttribute('d', 'M 30 0 L 0 0 0 30');
    gridPath.setAttribute('fill', 'none');
    gridPath.setAttribute('stroke', 'rgba(196, 178, 146, 0.13)');
    gridPath.setAttribute('stroke-width', '0.7');
    pattern.append(gridPath);
    defs.append(terrain, pattern);

    const bg = document.createElementNS(svgNS, 'rect');
    bg.setAttribute('x', String(bounds.minX));
    bg.setAttribute('y', String(bounds.minY));
    bg.setAttribute('width', String(spanX));
    bg.setAttribute('height', String(spanY));
    bg.setAttribute('class', 'map-world-bg');
    bg.setAttribute('fill', 'url(#map-terrain)');
    const gridRect = document.createElementNS(svgNS, 'rect');
    gridRect.setAttribute('x', String(bounds.minX));
    gridRect.setAttribute('y', String(bounds.minY));
    gridRect.setAttribute('width', String(spanX));
    gridRect.setAttribute('height', String(spanY));
    gridRect.setAttribute('fill', 'url(#map-grid-pattern)');
    svg.append(defs, bg, gridRect);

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

    // Roads connect locations wherever the graph says there is a route.
    const roads = document.createElementNS(svgNS, 'g');
    roads.setAttribute('class', 'map-roads');
    const drawnRoads = new Set();
    for (const loc of data.locations) {
      if (!loc.isVisible) continue;
      for (const conn of loc.connections) {
        const target = byId.get(conn.to);
        if (!target?.isVisible) continue;
        const key = [loc.id, target.id].sort().join('|');
        if (drawnRoads.has(key)) continue;
        drawnRoads.add(key);
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', String(loc.coords.x));
        line.setAttribute('y1', String(loc.coords.y));
        line.setAttribute('x2', String(target.coords.x));
        line.setAttribute('y2', String(target.coords.y));
        line.setAttribute('class', `map-road map-road-${conn.type}`);
        roads.append(line);
      }
    }
    svg.append(roads);

    const routeLayer = document.createElementNS(svgNS, 'g');
    routeLayer.setAttribute('class', 'map-route-layer');
    svg.append(routeLayer);

    const catalog = await loadDungeons();
    const dungeonByLocation = new Map(catalog.map((d) => [d.locationId, d]));

    const routeDistances = () => routeDistanceMap(data.current, byId, data.locations);

    function routeNames(path) {
      return path
        .map((id) => t(byId.get(id)?.nameKey ?? `location.${id}.name`))
        .join(' → ');
    }

    function drawRoute(path) {
      routeLayer.replaceChildren();
      if (!path || path.length < 2) return;
      const points = path
        .map((id) => {
          const loc = byId.get(id);
          return loc ? `${loc.coords.x},${loc.coords.y}` : null;
        })
        .filter(Boolean)
        .join(' ');
      const halo = document.createElementNS(svgNS, 'polyline');
      halo.setAttribute('points', points);
      halo.setAttribute('class', 'map-route-halo');
      const line = document.createElementNS(svgNS, 'polyline');
      line.setAttribute('points', points);
      line.setAttribute('class', 'map-route-line');
      routeLayer.append(halo, line);
      for (const id of path) {
        const loc = byId.get(id);
        if (!loc) continue;
        const dot = document.createElementNS(svgNS, 'circle');
        dot.setAttribute('cx', String(loc.coords.x));
        dot.setAttribute('cy', String(loc.coords.y));
        dot.setAttribute('r', '2.6');
        dot.setAttribute('class', 'map-route-dot');
        routeLayer.append(dot);
      }
    }

    function selectedLocation() {
      return byId.get(selectedId) ?? current;
    }

    function setSelected(id) {
      selectedId = id;
      const target = selectedLocation();
      routePath = bfsPath(data.current, target?.id ?? data.current, byId) ?? [data.current];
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
      const lines = [`<h3 class="map-panel-title">${t(loc.nameKey)}</h3>`];
      if (loc.faction) {
        lines.push(`<p class="map-panel-line">${t('ui.map.panel.faction', { faction: t(loc.faction.nameKey) })}</p>`);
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
      if (loc.services?.npcCount > 0) {
        lines.push(`<p class="map-panel-line">${t('ui.map.service.npcs_count', { n: loc.services.npcCount })}</p>`);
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
        value: loc.effectiveDangerLevel ?? loc.dangerLevel,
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
        go.addEventListener('click', () => {
          if (!traveling) void travelStep(loc.id, false);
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
          if (filterValue === 'high') return loc.levelRange[1] > 10;
          return loc.type === filterValue;
        })
        .filter((loc) => !query || t(loc.nameKey).toLowerCase().includes(query))
        .sort((a, b) => {
          const da = distances.get(a.id) ?? Number.POSITIVE_INFINITY;
          const db = distances.get(b.id) ?? Number.POSITIVE_INFINITY;
          if (da !== db) return da - db;
          return t(a.nameKey).localeCompare(t(b.nameKey));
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
        icon.textContent = TYPE_ICONS[loc.type] ?? '❓';
        const body = document.createElement('span');
        body.className = 'map-place-body';
        const name = document.createElement('span');
        name.className = 'map-place-name';
        name.textContent = t(loc.nameKey);
        const meta = document.createElement('span');
        meta.className = 'map-place-meta';
        const distance = distances.get(loc.id);
        const distanceText = loc.id === data.current
          ? t('ui.map.place.current')
          : Number.isFinite(distance)
            ? t('ui.map.place.distance', { n: distance })
            : t('ui.map.place.no_route');
        meta.textContent = `${t(`ui.location.type.${loc.type}`)} · ${loc.levelRange[0]}–${loc.levelRange[1]} · ${distanceText}`;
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
        placeList.append(row);
      }
    }

    async function travelStep(targetId, stay) {
      const conn = current?.connections.find((entry) => entry.to === targetId);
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
        selectedId = targetId;
        routePath = bfsPath(data.current, targetId, byId) ?? [data.current];
        drawRoute(routePath);
        redrawMarkers();
        refreshList();
        renderPanel();
      }
      return result;
    }

    async function startAutoRoute() {
      const targetId = selectedId;
      const path = bfsPath(data.current, targetId, byId);
      if (!path || path.length < 2) return;
      autoRunning = true;
      errorEl.textContent = '';
      renderPanel();
      for (let i = 1; i < path.length; i += 1) {
        const next = path[i];
        const result = await travelStep(next, next !== targetId);
        if (!result) break;
        if (result.status !== 200) break;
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

    search.addEventListener('input', refreshList);
    filter.addEventListener('change', refreshList);

    const makeMarker = (loc) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'map-location visible';
      cell.dataset.locationId = loc.id;
      cell.dataset.type = loc.type;
      cell.style.left = `${leftPct(loc.coords.x)}%`;
      cell.style.top = `${topPct(loc.coords.y)}%`;
      cell.dataset.faction = loc.controllingFaction ?? 'neutral';
      if (loc.freeCity) cell.dataset.freeCity = 'true';
      cell.textContent = loc.freeCity ? '🏳' : TYPE_ICONS[loc.type] ?? '❓';
      const label = document.createElement('span');
      label.className = 'map-location-label';
      label.textContent = t(loc.nameKey);
      cell.append(label);
      const dungeonHere = dungeonByLocation.get(loc.id);
      const lines = [
        t('ui.map.tooltip', {
          name: t(loc.nameKey),
          level: `${loc.levelRange[0]}–${loc.levelRange[1]}`,
          danger: loc.effectiveDangerLevel ?? loc.dangerLevel,
        }),
      ];
      if (loc.faction) {
        lines.push(t('ui.map.tooltip.faction', { faction: t(loc.faction.nameKey) }));
      }
      if (loc.freeCity) lines.push(t('ui.map.free_city'));
      if (loc.event) {
        lines.push(t('ui.map.tooltip.event', {
          event: t(loc.event.nameKey),
          desc: t(loc.event.descriptionKey),
        }));
        const badge = document.createElement('span');
        badge.className = `map-marker map-marker-event tone-${loc.event.tone}`;
        badge.textContent = EVENT_ICONS[loc.event.tone] ?? '?';
        badge.title = `${t(loc.event.nameKey)} — ${t(loc.event.descriptionKey)}`;
        cell.append(badge);
      }
      if (loc.activeBattle) {
        const battle = loc.activeBattle;
        lines.push(t('ui.map.tooltip.battle', { host: battle.hostName || '—', n: battle.players }));
        const badge = document.createElement('span');
        badge.className = 'map-marker map-marker-battle';
        badge.textContent = '⚔';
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
      const serviceItems = SERVICE_DEFS.filter(([key]) => services[key]);
      if (services.npcCount > 0) serviceItems.push(['npcs', '👥', 'ui.map.service.npcs']);
      if (serviceItems.length > 0) {
        const row = document.createElement('span');
        row.className = 'map-services';
        // A 32-36px marker cannot carry five emoji legibly. Keep two and turn
        // the rest into a +N badge; the panel and tooltip carry the full list.
        for (const [key, icon, labelKey] of serviceItems.slice(0, 2)) {
          const service = document.createElement('span');
          service.className = `map-service map-service-${key}`;
          service.textContent = icon;
          service.title =
            key === 'dungeon' && dungeonHere
              ? t(dungeonHere.nameKey)
              : key === 'npcs'
                ? t('ui.map.service.npcs_count', { n: services.npcCount })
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
                ? t('ui.map.service.npcs_count', { n: services.npcCount })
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
      if (loc.id === data.current) cell.classList.add('current');
      if (adjacent.has(loc.id)) cell.classList.add('reachable');
      if (loc.id === selectedId) cell.classList.add('selected');
      return cell;
    };

    redrawMarkers = () => {
      const frag = document.createDocumentFragment();
      const currentLoc = data.locations.find((loc) => loc.isVisible && loc.id === data.current);
      const pool = data.locations.filter((loc) => loc.isVisible && loc.id !== data.current);
      const clusterSize = Math.max(1.2, 28 / zoom);
      const groups = new Map();
      for (const loc of pool) {
        const key = `${Math.floor(loc.coords.x / clusterSize)}:${Math.floor(loc.coords.y / clusterSize)}`;
        const group = groups.get(key) ?? [];
        group.push(loc);
        groups.set(key, group);
      }
      for (const group of groups.values()) {
        if (group.length > 1) {
          const avgX = group.reduce((sum, loc) => sum + loc.coords.x, 0) / group.length;
          const avgY = group.reduce((sum, loc) => sum + loc.coords.y, 0) / group.length;
          const cluster = document.createElement('button');
          cluster.type = 'button';
          cluster.className = 'map-cluster';
          cluster.dataset.count = String(group.length);
          cluster.style.left = `${leftPct(avgX)}%`;
          cluster.style.top = `${topPct(avgY)}%`;
          cluster.textContent = `⛏×${group.length}`;
          cluster.title = `${t('ui.map.cluster', { n: group.length })}\n${t('ui.map.cluster.hint')}`;
          cluster.addEventListener('click', () => setZoom(8));
          frag.append(cluster);
        } else {
          frag.append(makeMarker(group[0]));
        }
      }
      if (currentLoc) frag.append(makeMarker(currentLoc));
      markers.replaceChildren(frag);
    };

    setSelected(selectedId);
    redrawMarkers();
  })();
}
