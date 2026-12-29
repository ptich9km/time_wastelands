// @vitest-environment jsdom
// v0.90: the city prosperity card is pinned under the nearby characters panel
// in the fixed right rail, and city action icons are native-size art.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getFactionState: vi.fn(),
  getChat: vi.fn(),
  sendChat: vi.fn(),
  setHomeCity: vi.fn(),
  patrolCity: vi.fn(),
}));

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import {
  disposeNearbyPanel,
  renderNearbyPanel,
} from '../client/js/screens/nearby-panel.js';
import { buildCityPanel } from '../client/js/screens/city-panel.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data', 'i18n', 'ru.json'), 'utf8'));

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function cityLoc(overrides = {}) {
  return {
    id: 'zarya',
    type: 'city',
    nameKey: 'location.zarya.name',
    isCurrent: true,
    player: { id: '1', name: 'Tester', level: 5, isPlayer: true },
    actors: [],
    lanPlayers: [],
    agents: [],
    ...overrides,
    city: {
      prosperity: 55,
      crime: 20,
      baseline: 50,
      homeCity: false,
      canPatrol: true,
      contribution: { points: 12, soldValue: 340, crimeWins: 1 },
      history: [
        { date: '2026-12-10', points: 2, prosperity: 50, crime: 30, current: false },
        { date: '2026-12-16', points: 10, prosperity: 55, crime: 20, current: true },
      ],
      unlocked: [
        {
          nameKey: 'item.resin.name',
          iconImage: '/assets/icons/loot/resin.png',
          minProsperity: 55,
        },
      ],
      nextUnlock: null,
      ...(overrides.city ?? {}),
    },
  };
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  document.body.innerHTML = '<div id="root"></div>';
  api.getFactionState.mockResolvedValue({
    status: 200,
    data: { factions: [] },
  });
  api.getChat.mockResolvedValue({ status: 200, data: { messages: [] } });
});

afterEach(() => {
  disposeNearbyPanel();
  document.body.innerHTML = '';
});

describe('v0.90 city rail card', () => {
  it('pins the docked chat as the first block and the city card right after it', async () => {
    await renderNearbyPanel(cityLoc(), { onBattle: vi.fn() });
    await settle();

    const slot = document.querySelector('.right-rail-nearby');
    expect(slot).toBeTruthy();
    const children = [...slot.children].map((child) => child.className);
    expect(children[0]).toContain('nearby-panel');
    // v1.94: the prosperity/crime card (with the patrol battle button) is back
    // in the rail, right under the chat dock and the players list.
    expect(children).toHaveLength(2);
    expect(slot.querySelector('.nearby-chat')).toBeTruthy();
    expect(slot.querySelector('.city-rail-panel')).toBeTruthy();
    expect(document.querySelector('.location-actions .city-panel')).toBeNull();
  });

  it('leaves the city card out of the rail outside cities', async () => {
    await renderNearbyPanel({ ...cityLoc(), type: 'forest', city: undefined }, { onBattle: vi.fn() });
    await settle();

    const slot = document.querySelector('.right-rail-nearby');
    expect(slot.querySelector('.city-rail-panel')).toBeNull();
  });

  it('uses native-size art icons for city meters, goods and nearby rows', async () => {
    document.body.append(
      buildCityPanel(cityLoc({ actors: [] }), { onBattle: vi.fn() }),
    );
    await renderNearbyPanel(
      cityLoc({
        actors: [
          {
            id: 'actor_1',
            nameKey: 'npc.trader.name',
            factionId: 'soviet',
            profession: 'trader',
            level: 4,
          },
        ],
      }),
      { onBattle: vi.fn() },
    );
    await settle();

    const prosperityIcon = document.querySelector('.city-meter-prosperity .city-meter-icon');
    expect(prosperityIcon?.getAttribute('src')).toBe('/assets/icons/ui/city/prosperity.png');
    const crimeIcon = document.querySelector('.city-meter-crime .city-meter-icon');
    expect(crimeIcon?.getAttribute('src')).toBe('/assets/icons/ui/city/patrol_crime.png');
    const goodIcon = document.querySelector('.city-good-icon');
    expect(goodIcon?.getAttribute('src')).toBe('/assets/icons/loot/resin.png');
    expect(document.querySelector('.city-help-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/help.png',
    );
    expect(document.querySelector('.nearby-profession-icon')?.getAttribute('src')).toBe(
      '/assets/icons/professions/trader.png',
    );

    const css = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
    expect(css).toMatch(/\.scene-command-strip \.btn \.ui-icon,[\s\S]*?width: 48px;[\s\S]*?height: 48px;/);
    expect(css).toMatch(/\.scene-command-strip \{[\s\S]*?gap: 0;[\s\S]*?margin: -1px 0 0;/);
    expect(css).toMatch(/\.location-stage \{[\s\S]*?width: min\(100%, calc\(48vh/);
    expect(css).toMatch(/\.city-good-icon \{[\s\S]*?width: 32px;[\s\S]*?height: 32px;/);
    expect(css).toMatch(/\.city-meter-icon \{[\s\S]*?width: 24px;[\s\S]*?height: 24px;/);
    expect(css).toMatch(/\.nearby-profession-icon \{[\s\S]*?width: 30px;[\s\S]*?height: 30px;/);
    expect(css).toMatch(/\.nearby-attack-icon \{[\s\S]*?width: 24px;[\s\S]*?height: 24px;/);
  });

  it('settles the home city in place from the city card (robot dialog context)', async () => {
    const loc = cityLoc();
    document.body.append(buildCityPanel(loc, { onBattle: vi.fn() }));
    await settle();
    expect(api.setHomeCity).not.toHaveBeenCalled();

    const home = document.querySelector('.city-home-btn');
    expect(home).toBeTruthy();
    api.setHomeCity.mockResolvedValue({
      status: 200,
      data: { city: { ...loc.city, homeCity: true } },
    });
    home.click();
    await settle();

    expect(api.setHomeCity).toHaveBeenCalledWith('zarya');
    expect(document.querySelector('.city-home-badge')?.textContent).toBe(
      t('ui.city.home_badge'),
    );
    expect(document.querySelector('.city-rail-message')?.textContent).toBe(
      t('ui.city.home_set', { city: t('location.zarya.name') }),
    );
  });

  it('starts a patrol from the city card', async () => {
    const onBattle = vi.fn();
    document.body.append(buildCityPanel(cityLoc(), { onBattle }));
    await settle();
    api.patrolCity.mockResolvedValue({
      status: 201,
      data: { battleId: 'battle_42' },
    });
    const patrol = document.querySelector('.city-patrol-btn');
    expect(patrol).toBeTruthy();
    patrol.click();
    await settle();

    expect(api.patrolCity).toHaveBeenCalledWith('zarya', 'ru');
    expect(onBattle).toHaveBeenCalledWith('battle_42');
  });

  it('shows patrol errors in the card when there is no crime', async () => {
    document.body.append(buildCityPanel(cityLoc(), { onBattle: vi.fn() }));
    await settle();
    api.patrolCity.mockResolvedValue({ status: 400, data: { error: 'no_crime' } });
    document.querySelector('.city-patrol-btn').click();
    await settle();
    expect(document.querySelector('.city-rail-message')?.textContent).toBe(
      t('ui.city.error.no_crime'),
    );
  });

  it('keeps city panel rendering out of the main location action grid', async () => {
    const source = readFileSync(
      path.join(ROOT, 'client/js/screens/location.js'),
      'utf8',
    );
    expect(source).not.toContain('actionsEl.append(buildCityPanel');
    expect(source).not.toContain('city-patrol-btn');
  });

  it('uses the atlas robot icon in the robot dialog city header', () => {
    const loc = cityLoc();
    const panel = /** @type {HTMLElement} */ (buildCityPanel(loc, { headerIcon: 'city_robot', onBattle: vi.fn() }));
    const head = panel.querySelector('.city-head-icon');
    expect(head?.getAttribute('src')).toBe('/assets/icons/ui/city/city_robot.png');
    const homeIcon = panel.querySelector('.city-home-btn .city-btn-icon');
    expect(homeIcon?.getAttribute('src')).toBe('/assets/icons/ui/city/rest.png');
    const patrolIcon = panel.querySelector('.city-patrol-btn .city-btn-icon');
    expect(patrolIcon?.getAttribute('src')).toBe('/assets/icons/ui/city/patrol_crime.png');
  });
});
