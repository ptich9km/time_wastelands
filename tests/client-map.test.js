// @vitest-environment jsdom
// v0.10: the world map is a TimeZero-style 360×360 rectangle. Locations are
// markers on the field, roads come from connections, and no 20×20 cell grid is
// generated.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getWorld: vi.fn(),
  getDungeons: vi.fn(),
  travel: vi.fn(),
  teleport: vi.fn(),
}));

vi.mock('../client/js/api.js', () => ({
  getWorld: mocks.getWorld,
  getDungeons: mocks.getDungeons,
  travel: mocks.travel,
  teleport: mocks.teleport,
}));
vi.mock('../client/js/i18n.js', () => ({
  t: (key) => key,
  getLang: () => 'ru',
}));

import { renderMap, mapBaseSize, TRAVEL_TIME_MS } from '../client/js/screens/map.js';
import { resetDungeonCatalog } from '../client/js/dungeon-catalog.js';

function location(id, x, y, connections = [], extra = {}) {
  return {
    id,
    nameKey: `location.${id}.name`,
    type: 'road',
    coords: { x, y },
    dangerLevel: 5,
    levelRange: [1, 3],
    connections,
    isVisible: true,
    isVisited: true,
    controllingFaction: null,
    freeCity: false,
    services: {},
    ...extra,
  };
}

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  document.body.innerHTML = '<section id="root"></section>';
  resetDungeonCatalog();
  mocks.travel.mockReset();
  mocks.teleport.mockReset();
  mocks.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });
  mocks.getWorld.mockResolvedValue({
    status: 200,
    data: {
      size: { width: 360, height: 360 },
      bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
      current: 'zarya',
      visible: ['zarya', 'ash_road'],
      locations: [
        location('zarya', -150, -125, [{ to: 'ash_road', type: 'road' }], {
          type: 'city',
        }),
        location('ash_road', -150, -75, [{ to: 'zarya', type: 'road' }]),
        location('institute_9', 100, -75, [], { isVisible: false }),
      ],
    },
  });
});

describe('world map 360×360', () => {
  it('draws the TZ rectangle, roads and only visible markers', async () => {
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled: vi.fn() });
    await settle();

    const world = root.querySelector('.map-world');
    expect(world).not.toBeNull();
    expect(root.querySelector('.map-world-svg').getAttribute('viewBox')).toBe(
      '-179 -179 359 359',
    );
    expect(root.querySelectorAll('.map-road')).toHaveLength(1);
    // v0.38: the world is a 12x12 matrix of biome rectangles.
    const cells = [...root.querySelectorAll('.map-cell')];
    expect(cells).toHaveLength(144);
    const biomes = new Set(cells.map((cell) => cell.getAttribute('data-biome')));
    expect(biomes.size).toBeGreaterThan(1);
    expect(biomes.has('grass') || biomes.has('desert') || biomes.has('dirt')).toBe(true);
    // v0.39: each biome is painted by an SVG pattern holding the ground tile.
    const patterns = [...root.querySelectorAll('pattern[id^="map-biome-"]')];
    expect(patterns.map((node) => node.id)).toEqual([
      'map-biome-grass',
      'map-biome-dirt',
      'map-biome-desert',
      'map-biome-ash',
    ]);
    for (const pattern of patterns) {
      const image = pattern.querySelector('image');
      expect(image.getAttribute('href')).toMatch(/^\/assets\/textures\/map\/biome_\w+\.png$/);
    }
    expect(root.querySelectorAll('.map-location')).toHaveLength(2);
    expect(root.querySelector('.map-location.current')).not.toBeNull();
    // v0.93: locations are illustrated art icons instead of thumbnails/emoji.
    expect(root.querySelectorAll('.map-location-thumb')).toHaveLength(0);
    const artIcons = [...root.querySelectorAll('.map-location-art')];
    expect(artIcons.map((img) => img.getAttribute('src')).sort()).toEqual([
      '/assets/map/locations/city_neutral.png',
      '/assets/map/locations/road_post.png',
    ]);
    // v0.93: terrain stamps and relief overlay make the field non-flat.
    expect(root.querySelectorAll('.map-terrain image.map-terrain-stamp').length)
      .toBeGreaterThan(10);
    expect(root.querySelector('.map-relief-shade').getAttribute('href'))
      .toBe('/assets/textures/map/relief_shade.png');
    // v0.93: the old flat cell fills are metadata; biomes paint as soft blobs.
    expect(root.querySelectorAll('.map-biome-layer')).toHaveLength(3);
    expect(root.querySelector('.map-biome-base')).not.toBeNull();
    for (const biome of ['grass', 'ash', 'desert']) {
      expect(root.querySelector(`#map-biome-mask-${biome}`)).not.toBeNull();
    }
    // Each road gets a casing line under the coloured core line.
    expect(root.querySelectorAll('.map-road-casing')).toHaveLength(1);
    expect(root.querySelector('.map-road').tagName.toLowerCase()).toBe('path');
    expect(root.querySelector('.map-sidebar .map-panel')).not.toBeNull();
    expect(root.querySelector('.map-sidebar .map-legend')).not.toBeNull();
    // The place panel is a selector: no description/type/level/danger meta line.
    expect(root.querySelector('.map-panel-meta')).toBeNull();
    const danger = root.querySelector('.map-panel-actions .map-panel-danger');
    expect(danger).not.toBeNull();
    expect(danger.textContent).toContain('ui.map.panel.danger');

    const zarya = root.querySelector('[data-location-id="zarya"]');
    expect(Number.parseFloat(zarya.style.left)).toBeCloseTo((29 / 359) * 100, 3);
    expect(Number.parseFloat(zarya.style.top)).toBeCloseTo((54 / 359) * 100, 3);
    expect(root.textContent).toContain('-179,-179');
    expect(root.textContent).toContain('180,180');
  });

  it('focuses a quest target and offers a route instead of a dead-end preview', async () => {
    const onLocation = vi.fn();
    const root = document.getElementById('root');
    renderMap(root, {
      onCharacter: vi.fn(),
      onLocation,
      onTraveled: vi.fn(),
      focusLocationId: 'ash_road',
    });
    await settle();

    expect(root.querySelector('[data-location-id="ash_road"]').classList.contains('selected'))
      .toBe(true);
    const route = root.querySelector('.map-route-btn');
    expect(route).not.toBeNull();
    expect(route.textContent).toBe('ui.map.button.route');
    expect(root.querySelector('.map-open-btn')).toBeNull();
    route.click();
    expect(onLocation).not.toHaveBeenCalled();
  });

  it('restores the map filter from the screen state', async () => {
    const root = document.getElementById('root');
    renderMap(root, {
      onCharacter: vi.fn(),
      onLocation: vi.fn(),
      onTraveled: vi.fn(),
      initialState: { filter: 'city' },
    });
    await settle();
    expect(root.querySelector('.map-filter').value).toBe('city');
    expect(root.querySelectorAll('.map-place')).toHaveLength(1);
  });

  it('v1.96: keeps the chosen destination and viewport across a re-render', async () => {
    const root = document.getElementById('root');
    const onStateChange = vi.fn();
    renderMap(root, {
      onCharacter: vi.fn(),
      onLocation: vi.fn(),
      onTraveled: vi.fn(),
      initialState: { selectedId: 'ash_road', scrollLeft: 120, scrollTop: 80 },
      onStateChange,
    });
    await settle();
    // The saved destination stays selected (not snapped back to the current
    // location) after an interlude close re-renders the screen.
    expect(root.querySelector('[data-location-id="ash_road"]').classList.contains('selected'))
      .toBe(true);
    expect(root.querySelector('[data-location-id="zarya"]').classList.contains('selected'))
      .toBe(false);
    // The saved viewport is restored instead of centering on the current spot.
    const wrap = root.querySelector('.map-grid-wrap');
    expect(wrap.scrollLeft).toBe(120);
    expect(wrap.scrollTop).toBe(80);
    // The initial restore persists the saved choice.
    const selection = onStateChange.mock.calls.map(([patch]) => patch.selectedId);
    expect(selection).toContain('ash_road');
  });

  it('opens the current location without a travel request', async () => {
    const onLocation = vi.fn();
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation, onTraveled: vi.fn() });
    await settle();

    root.querySelector('.map-location.current').click();
    expect(onLocation).toHaveBeenCalledWith('zarya');
    expect(mocks.travel).not.toHaveBeenCalled();
  });

  it('zooms the field and shows radiation/blockade badges', async () => {
    mocks.getWorld.mockResolvedValue({
      status: 200,
      data: {
        size: { width: 360, height: 360 },
        bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
        current: 'zarya',
        visible: ['zarya', 'ash_road'],
        locations: [
          location('zarya', 0, 0, [], {
            type: 'city',
            radiation: { min: 1, max: 2 },
          }),
          location('ash_road', 50, 50, [], {
            blockade: {
              id: 'b1',
              nameKey: 'blockade.test.name',
              descriptionKey: 'blockade.test.desc',
              dangerBand: 'medium',
              status: 'mobs',
              mobIds: ['bandit_scout'],
            },
          }),
        ],
      },
    });
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled: vi.fn() });
    await settle();

    expect(root.querySelector('.map-marker-radiation')).not.toBeNull();
    expect(root.querySelector('.map-marker-blockade')).not.toBeNull();
    root.querySelectorAll('.map-zoom-btn')[1].click();
    expect(root.querySelector('.map-world').style.width)
      .toBe(`${mapBaseSize(window.innerHeight) * 2}px`);
  });

  it('lists places and previews a route without travelling', async () => {
    mocks.getWorld.mockResolvedValue({
      status: 200,
      data: {
        size: { width: 360, height: 360 },
        bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
        current: 'zarya',
        visible: ['zarya', 'ash_road', 'old_crossing'],
        locations: [
          location('zarya', 0, 0, [{ to: 'ash_road', type: 'road' }], { type: 'city' }),
          location('ash_road', 40, 40, [
            { to: 'zarya', type: 'road' },
            { to: 'old_crossing', type: 'road' },
          ]),
          location('old_crossing', 80, 80, [{ to: 'ash_road', type: 'road' }]),
        ],
      },
    });
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled: vi.fn() });
    await settle();

    expect(root.querySelectorAll('.map-place')).toHaveLength(3);
    root.querySelector('[data-location-id="old_crossing"]').click();
    expect(root.querySelector('.map-panel-title').textContent).toBe(
      'location.old_crossing.name',
    );
    expect(root.querySelector('.map-route-line')).not.toBeNull();
    expect(root.querySelector('.map-panel-path').textContent).toContain(
      'location.zarya.name',
    );
    expect(root.querySelector('.map-auto-btn')).not.toBeNull();
    expect(root.querySelector('.map-travel-btn')).toBeNull();
    expect(mocks.travel).not.toHaveBeenCalled();
  });

  it('auto-travels through adjacent steps and calls onTraveled once', async () => {
    const oldRoad = TRAVEL_TIME_MS.road;
    TRAVEL_TIME_MS.road = 0;
    mocks.travel.mockImplementation(async (to) => ({
      status: 200,
      data: { toLocationId: to, character: { location_id: to } },
    }));
    mocks.getWorld.mockResolvedValue({
      status: 200,
      data: {
        size: { width: 360, height: 360 },
        bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
        current: 'zarya',
        visible: ['zarya', 'ash_road', 'old_crossing'],
        locations: [
          location('zarya', -100, -100, [{ to: 'ash_road', type: 'road' }], { type: 'city' }),
          location('ash_road', 0, 0, [
            { to: 'zarya', type: 'road' },
            { to: 'old_crossing', type: 'road' },
          ]),
          location('old_crossing', 100, 100, [{ to: 'ash_road', type: 'road' }]),
        ],
      },
    });
    const onTraveled = vi.fn();
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled });
    await settle();
    root.querySelector('[data-location-id="old_crossing"]').click();
    root.querySelector('.map-auto-btn').click();
    // The auto-travel chain is async; poll instead of assuming a fixed 30 ms
    // budget, which flaked under the full-suite load.
    for (let i = 0; i < 40 && mocks.travel.mock.calls.length < 2; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await settle();

    expect(mocks.travel.mock.calls.map((call) => call[0])).toEqual([
      'ash_road',
      'old_crossing',
    ]);
    expect(onTraveled).toHaveBeenCalledTimes(1);
    expect(onTraveled.mock.calls[0][0].toLocationId).toBe('old_crossing');
    TRAVEL_TIME_MS.road = oldRoad;
  });

  it('v1.96.1: routes through paid teleports and flags above-level steps', async () => {
    mocks.getWorld.mockResolvedValue({
      status: 200,
      data: {
        size: { width: 360, height: 360 },
        bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
        current: 'zarya',
        characterLevel: 4,
        teleports: [
          { id: 'neutral_china', from: 'ash_fields', to: 'rotten_hollow', fee: 20 },
        ],
        visible: ['zarya', 'ash_fields', 'rotten_hollow', 'deep_pit'],
        locations: [
          location('zarya', -100, -100, [
            { to: 'ash_fields', type: 'road' },
            { to: 'deep_pit', type: 'road' },
          ], { type: 'city' }),
          location('ash_fields', 0, 0, [{ to: 'zarya', type: 'road' }]),
          // The faction outpost: only reachable through the teleport pad.
          location('rotten_hollow', 100, 100, [], { levelRange: [3, 6] }),
          // A walkable location above the character's level, parked far from
          // the other markers so decluttering cannot drop it.
          location('deep_pit', -179, 179, [{ to: 'zarya', type: 'road' }], {
            levelRange: [7, 12],
          }),
        ],
      },
    });
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled: vi.fn() });
    await settle();

    // The route to the outpost includes a teleport hop, shown with its fee.
    root.querySelector('[data-location-id="rotten_hollow"]').click();
    const path = root.querySelector('.map-panel-path').textContent;
    expect(path).toContain('location.rotten_hollow.name');
    expect(path).toContain('ui.map.panel.teleport');
    // A walkable step above the character's level carries a danger marker.
    root.querySelector('[data-location-id="deep_pit"]').click();
    expect(root.querySelector('.map-panel-path').innerHTML)
      .toContain('map-route-danger');
    // The map line marks the teleport hop and the dangerous dot distinctly.
    root.querySelector('[data-location-id="rotten_hollow"]').click();
    expect(root.querySelector('.map-route-dot-teleport')).not.toBeNull();
    root.querySelector('[data-location-id="deep_pit"]').click();
    expect(root.querySelector('.map-route-dot-danger')).not.toBeNull();
  });

  it('v1.96.1: auto-travel pays a teleport hop instead of walking', async () => {
    TRAVEL_TIME_MS.road = 0;
    mocks.travel.mockImplementation(async (to) => ({
      status: 200,
      data: { toLocationId: to, character: { location_id: to } },
    }));
    mocks.teleport.mockImplementation(async () => ({
      status: 200,
      data: { toLocationId: 'rotten_hollow', character: { location_id: 'rotten_hollow' } },
    }));
    mocks.getWorld.mockResolvedValue({
      status: 200,
      data: {
        size: { width: 360, height: 360 },
        bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
        current: 'zarya',
        teleports: [
          { id: 'neutral_china', from: 'ash_fields', to: 'rotten_hollow', fee: 20 },
        ],
        visible: ['zarya', 'ash_fields', 'rotten_hollow'],
        locations: [
          location('zarya', -100, -100, [{ to: 'ash_fields', type: 'road' }], { type: 'city' }),
          location('ash_fields', 0, 0, [{ to: 'zarya', type: 'road' }]),
          location('rotten_hollow', 100, 100, []),
        ],
      },
    });
    const onTraveled = vi.fn();
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled });
    await settle();
    root.querySelector('[data-location-id="rotten_hollow"]').click();
    root.querySelector('.map-auto-btn').click();
    for (let i = 0; i < 40 && !mocks.teleport.mock.calls.length; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await settle();

    // One walking step to the pad, then the paid hop — no extra travel call.
    expect(mocks.travel.mock.calls.map((call) => call[0])).toEqual(['ash_fields']);
    expect(mocks.teleport.mock.calls.map((call) => call[0])).toEqual(['neutral_china']);
    expect(onTraveled).toHaveBeenCalledTimes(1);
    TRAVEL_TIME_MS.road = 900;
  });

  it('stops auto-travel on an encounter instead of walking past it', async () => {
    const oldRoad = TRAVEL_TIME_MS.road;
    TRAVEL_TIME_MS.road = 0;
    mocks.travel.mockImplementation(async (to) => ({
      status: 200,
      data: {
        toLocationId: to,
        character: { location_id: to },
        npcEncounter: to === 'old_crossing'
          ? { npcId: 'patrol', factionId: 'soviet' }
          : undefined,
      },
    }));
    mocks.getWorld.mockResolvedValue({
      status: 200,
      data: {
        size: { width: 360, height: 360 },
        bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
        current: 'zarya',
        visible: ['zarya', 'ash_road', 'old_crossing'],
        locations: [
          location('zarya', -100, -100, [{ to: 'ash_road', type: 'road' }], { type: 'city' }),
          location('ash_road', 0, 0, [
            { to: 'zarya', type: 'road' },
            { to: 'old_crossing', type: 'road' },
          ]),
          location('old_crossing', 100, 100, [{ to: 'ash_road', type: 'road' }]),
        ],
      },
    });
    const onTraveled = vi.fn();
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled });
    await settle();
    root.querySelector('[data-location-id="old_crossing"]').click();
    root.querySelector('.map-auto-btn').click();
    for (let i = 0; i < 150 && onTraveled.mock.calls.length === 0; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await settle();

    expect(mocks.travel.mock.calls.map((call) => call[0])).toEqual([
      'ash_road',
      'old_crossing',
    ]);
    expect(onTraveled).toHaveBeenCalledTimes(1);
    expect(onTraveled.mock.calls[0][0].npcEncounter.npcId).toBe('patrol');
    TRAVEL_TIME_MS.road = oldRoad;
  });

  it('opens a compact vertical context menu on right-click and auto-travels', async () => {
    const oldRoad = TRAVEL_TIME_MS.road;
    TRAVEL_TIME_MS.road = 0;
    mocks.travel.mockImplementation(async (to) => ({
      status: 200,
      data: { toLocationId: to, character: { location_id: to } },
    }));
    mocks.getWorld.mockResolvedValue({
      status: 200,
      data: {
        size: { width: 360, height: 360 },
        bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
        current: 'zarya',
        visible: ['zarya', 'ash_road', 'old_crossing'],
        locations: [
          location('zarya', -100, -100, [{ to: 'ash_road', type: 'road' }], { type: 'city' }),
          location('ash_road', 0, 0, [
            { to: 'zarya', type: 'road' },
            { to: 'old_crossing', type: 'road' },
          ]),
          location('old_crossing', 100, 100, [{ to: 'ash_road', type: 'road' }]),
        ],
      },
    });
    const onTraveled = vi.fn();
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled });
    await settle();

    const menu = root.querySelector('.map-context-menu');
    expect(menu.hidden).toBe(true);
    const marker = root.querySelector('[data-location-id="old_crossing"]');
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 320,
      clientY: 240,
    });
    marker.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(menu.hidden).toBe(false);
    expect(menu.querySelector('.map-context-title').textContent)
      .toBe('location.old_crossing.name');
    const items = [...menu.querySelectorAll('.map-context-item')];
    expect(items.map((btn) => btn.dataset.action)).toEqual(['travel', 'auto', 'close']);
    expect(items.map((btn) => btn.textContent)).toEqual([
      'ui.map.button.travel',
      'ui.map.button.auto',
      'ui.map.button.close',
    ]);
    expect(items[0].disabled).toBe(true); // not adjacent
    expect(items[1].disabled).toBe(false);
    expect(menu.style.left).toBe('320px');
    expect(menu.style.top).toBe('240px');

    items[1].click();
    expect(menu.hidden).toBe(true);
    for (let i = 0; i < 40 && mocks.travel.mock.calls.length < 2; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await settle();
    expect(mocks.travel.mock.calls.map((call) => call[0])).toEqual([
      'ash_road',
      'old_crossing',
    ]);
    expect(onTraveled).toHaveBeenCalledTimes(1);
    TRAVEL_TIME_MS.road = oldRoad;
  });

  it('travels or closes from the right-click menu on an adjacent place', async () => {
    const oldRoad = TRAVEL_TIME_MS.road;
    TRAVEL_TIME_MS.road = 0;
    mocks.travel.mockImplementation(async (to) => ({
      status: 200,
      data: { toLocationId: to, character: { location_id: to } },
    }));
    const onTraveled = vi.fn();
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled });
    await settle();

    const row = root.querySelector('.map-place[data-place-id="ash_road"]');
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const menu = root.querySelector('.map-context-menu');
    expect(menu.hidden).toBe(false);
    expect(menu.querySelector('[data-action="travel"]').disabled).toBe(false);
    menu.querySelector('[data-action="close"]').click();
    expect(menu.hidden).toBe(true);
    expect(mocks.travel).not.toHaveBeenCalled();

    root.querySelector('.map-location[data-location-id="ash_road"]')
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    root.querySelector('.map-context-menu [data-action="travel"]').click();
    for (let i = 0; i < 40 && onTraveled.mock.calls.length === 0; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(mocks.travel.mock.calls.map((call) => call[0])).toEqual(['ash_road']);
    expect(onTraveled).toHaveBeenCalledWith({ toLocationId: 'ash_road', character: { location_id: 'ash_road' } });
    TRAVEL_TIME_MS.road = oldRoad;
  });

  it('filters the place list by search', async () => {
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled: vi.fn() });
    await settle();
    const search = root.querySelector('.map-search');
    search.value = 'institute';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    // The default fixture marks institute_9 as hidden, so the result is empty.
    expect(root.querySelector('.map-list-empty')).not.toBeNull();
  });

  it('collapses nearby mines into a cluster and zooms in on click', async () => {
    mocks.getWorld.mockResolvedValue({
      status: 200,
      data: {
        size: { width: 360, height: 360 },
        bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
        current: 'zarya',
        visible: ['zarya', 'mine_a', 'mine_b'],
        locations: [
          location('zarya', -100, -100),
          location('mine_a', 10, 10, [], { type: 'mine' }),
          location('mine_b', 11, 10, [], { type: 'mine' }),
        ],
      },
    });
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled: vi.fn() });
    await settle();

    const cluster = root.querySelector('.map-cluster');
    expect(cluster).not.toBeNull();
    expect(cluster.textContent).toContain('2');
    // Each cluster click doubles the zoom; dense mines can stay grouped until
    // the field is far enough apart, then they fan out instead of overlapping.
    for (let step = 0; step < 6 && root.querySelector('.map-cluster'); step += 1) {
      root.querySelector('.map-cluster').click();
    }
    expect(root.querySelector('.map-world').style.width)
      .toBe(`${mapBaseSize(window.innerHeight) * 16}px`);
    const markers = [...root.querySelectorAll('.map-location')];
    expect(markers).toHaveLength(3);
    const positions = new Set(markers.map((m) => `${m.style.left}/${m.style.top}`));
    expect(positions.size).toBe(3);
  });

  it('marks teleport pads on the matrix', async () => {
    mocks.getWorld.mockResolvedValue({
      status: 200,
      data: {
        size: { width: 360, height: 360 },
        bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
        current: 'zarya',
        visible: ['zarya', 'ash_fields'],
        locations: [
          location('zarya', 0, 0, [{ to: 'ash_fields', type: 'road' }], { type: 'city' }),
          location('ash_fields', -45, -45, [{ to: 'zarya', type: 'road' }], {
            teleport: true,
          }),
        ],
      },
    });
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled: vi.fn() });
    await settle();
    const badge = root.querySelector('.map-marker-teleport');
    expect(badge).not.toBeNull();
    const img = badge.querySelector('img.map-marker-anim');
    expect(img).not.toBeNull();
    expect(img.getAttribute('src')).toContain('/assets/fx/map/teleport_glow_0.png');
  });

  it('clusters neighbours that fall on opposite sides of a grid cell', async () => {
    // 27.9 and 28.1 are one world unit apart but the old floor(x / 28) grid
    // put them in different cells, so their markers covered each other.
    mocks.getWorld.mockResolvedValue({
      status: 200,
      data: {
        size: { width: 360, height: 360 },
        bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
        current: 'zarya',
        visible: ['zarya', 'mine_a', 'mine_b'],
        locations: [
          location('zarya', -100, -100),
          location('mine_a', 27.9, 10, [], { type: 'mine' }),
          location('mine_b', 28.1, 10, [], { type: 'mine' }),
        ],
      },
    });
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled: vi.fn() });
    await settle();

    const cluster = root.querySelector('.map-cluster');
    expect(cluster).not.toBeNull();
    expect(cluster.textContent).toContain('2');
    expect(root.querySelectorAll('.map-location')).toHaveLength(1); // current only
  });

  it('paints faction territory, marks base halos and decodes them under the map', async () => {
    mocks.getWorld.mockResolvedValue({
      status: 200,
      data: {
        size: { width: 360, height: 360 },
        bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
        current: 'zarya',
        visible: ['zarya', 'soviet_base', 'pepel'],
        locations: [
          location('zarya', 0, 0, [], { type: 'city', freeCity: true }),
          location('soviet_base', -160, -160, [], {
            factionBase: 'soviet',
            controllingFaction: 'soviet',
          }),
          location('pepel', 160, -160, [], {
            factionBase: 'usa',
            controllingFaction: 'usa',
          }),
        ],
      },
    });
    const root = document.getElementById('root');
    renderMap(root, { onCharacter: vi.fn(), onLocation: vi.fn(), onTraveled: vi.fn() });
    await settle();

    // The field is bigger than its viewport and scrolls; zoom multiplies the
    // same pixel base instead of a percentage of the wrapper.
    const world = root.querySelector('.map-world');
    expect(world.style.width).toBe(`${mapBaseSize(window.innerHeight)}px`);

    // v0.50: every matrix cell is tinted by its nearest location controller.
    const territory = root.querySelector('.map-territory');
    expect(territory).not.toBeNull();
    const cells = [...territory.querySelectorAll('.map-territory-cell')];
    expect(cells).toHaveLength(144);
    const controllers = new Set(cells.map((cell) => cell.getAttribute('data-controller')));
    expect(controllers).toEqual(new Set(['soviet', 'usa', 'neutral']));
    const sovietCell = cells.find(
      (cell) => cell.getAttribute('data-controller') === 'soviet',
    );
    expect(sovietCell.getAttribute('fill')).toBe('#a83232');
    expect(Number.parseFloat(sovietCell.getAttribute('fill-opacity'))).toBeLessThan(0.2);
    const neutralCell = cells.find(
      (cell) => cell.getAttribute('data-controller') === 'neutral',
    );
    expect(neutralCell.getAttribute('fill')).toBe('#8a8178');

    // Both faction bases get a soft heartland halo.
    const halos = [...root.querySelectorAll('.map-faction-halo')];
    expect(halos).toHaveLength(2);
    expect(halos.map((halo) => halo.getAttribute('class')).join(' ')).toContain(
      'map-faction-halo-soviet',
    );

    // Permanent decoding under the field: colours, names and location counts.
    const bar = root.querySelector('.map-legend-bar');
    expect(bar).not.toBeNull();
    expect(bar.querySelector('.map-legend-bar-title').textContent)
      .toBe('ui.map.legend.territory');
    const items = [...bar.querySelectorAll('.map-legend-bar-item')];
    expect(items.map((item) => item.dataset.faction).filter(Boolean)).toEqual([
      'soviet',
      'usa',
      'europe',
      'china',
      'neutral',
    ]);
    expect(bar.querySelectorAll('.map-legend-swatch')).toHaveLength(5);
    const sovietItem = items.find((item) => item.dataset.faction === 'soviet');
    expect(sovietItem.querySelector('.map-legend-bar-label').textContent)
      .toBe('faction.soviet.name');
    expect(sovietItem.querySelector('.map-legend-bar-count').textContent)
      .toContain('ui.map.legend.controls');
    expect(bar.textContent).toContain('ui.map.free_city');
    // The faction group left the collapsible sidebar legend, so the single
    // decoding lives under the map.
    expect(root.querySelector('.map-sidebar').textContent)
      .not.toContain('ui.map.legend.factions');
  });
});
