// @vitest-environment jsdom
// v0.6: enlistment-office screen — mission list, application and room progress.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getDictionary: vi.fn(),
    getCharacter: vi.fn(),
    getMissions: vi.fn(),
    missionAccept: vi.fn(),
    missionNext: vi.fn(),
    missionExit: vi.fn(),
  };
});

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { disposeMissionsScreen, renderMissions } from '../client/js/screens/missions.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data', 'i18n', 'ru.json'), 'utf8'));

const MISSION = {
  id: 'clear_ash_road',
  nameKey: 'mission.clear_ash_road.name',
  descriptionKey: 'mission.clear_ash_road.desc',
  officeLocationId: 'zarya',
  battleLocationId: 'ash_road',
  factionId: 'soviet',
  minLevel: 2,
  maxLevel: 4,
  fee: 10,
  roomsCount: 3,
  roomNameKeys: [
    'mission.clear_ash_road.room.1',
    'mission.clear_ash_road.room.2',
    'mission.clear_ash_road.room.3',
  ],
  kit: [{ itemId: 'medkit', qty: 1 }],
  rewards: { money: 50, reputation: 10, perkPoints: 1, items: [] },
  completions: 0,
  scaledToLevel: 4,
  canAccept: true,
};

const OTHER_OFFICE = {
  ...MISSION,
  id: 'purge_lab',
  officeLocationId: 'rusty_key',
  canAccept: false,
  reason: 'not_in_location',
};

let root = null;

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  root = document.createElement('div');
  document.body.replaceChildren(root);
  vi.clearAllMocks();
  api.getCharacter.mockResolvedValue({
    status: 200,
    data: { character: { id: 1, location_id: 'zarya' } },
  });
});

afterEach(() => {
  disposeMissionsScreen();
});

describe('missions screen', () => {
  it('lists only the missions of the current office with rewards and fee', async () => {
    api.getMissions.mockResolvedValue({
      status: 200,
      data: {
        officeLocationId: 'zarya',
        missions: [MISSION, OTHER_OFFICE],
        run: null,
        latestRun: null,
      },
    });

    await renderMissions(root, {});
    await settle();

    const cards = root.querySelectorAll('.mission-card');
    expect(cards).toHaveLength(1);
    const text = cards[0].textContent;
    expect(text).toContain(t('mission.clear_ash_road.name'));
    expect(text).toContain(t('ui.mission.fee', { fee: 10 }));
    expect(text).toContain(t('ui.mission.level', { min: 2, max: 4 }));
    expect(text).toContain(t('ui.mission.scaled_to', { level: 4 }));
    expect(text).toContain(t('ui.mission.reward.money', { money: 50 }));
    expect(text).toContain(t('ui.mission.reward.perk', { points: 1 }));
    const accept = cards[0].querySelector('button');
    expect(accept.disabled).toBe(false);
    expect(accept.textContent).toBe(t('ui.mission.accept'));
  });

  it('renders localized kit and item rewards and a visible lock reason', async () => {
    const rich = {
      ...MISSION,
      kit: [{ itemId: 'medkit', qty: 1 }],
      rewards: {
        ...MISSION.rewards,
        items: [{ itemId: 'medkit', qty: 2 }],
      },
      canAccept: false,
      reason: 'inventory_full',
    };
    api.getMissions.mockResolvedValue({
      status: 200,
      data: {
        officeLocationId: 'zarya',
        missions: [rich],
        tokens: 0,
        money: 10,
        run: null,
        latestRun: null,
      },
    });

    await renderMissions(root, {});
    await settle();

    const card = root.querySelector('.mission-card');
    expect(card.textContent).toContain(`${t('item.medkit.name')} ×2`);
    expect(card.textContent).not.toContain('medkit ×2');
    expect(card.querySelector('.mission-lock-reason').textContent).toBe(
      t('ui.mission.error.inventory_full'),
    );
    expect(root.querySelector('.mission-money').textContent).toContain('10');
    expect(root.querySelector('.mission-tokens').textContent).toContain('0');
  });

  it('disables the application and shows the reason when requirements fail', async () => {
    api.getMissions.mockResolvedValue({
      status: 200,
      data: {
        officeLocationId: 'zarya',
        missions: [{ ...MISSION, canAccept: false, reason: 'no_fee' }],
        run: null,
        latestRun: null,
      },
    });

    await renderMissions(root, {});
    await settle();

    const accept = root.querySelector('.mission-card button');
    expect(accept.disabled).toBe(true);
    expect(accept.title).toBe(t('ui.mission.error.no_fee'));
  });

  it('shows room progress and the no-skill-growth warning during a run', async () => {
    api.getMissions.mockResolvedValue({
      status: 200,
      data: {
        officeLocationId: 'zarya',
        missions: [MISSION],
        run: {
          id: 7,
          missionId: 'clear_ash_road',
          currentRoom: 1,
          status: 'active',
          startedAt: '2026-12-01T00:00:00.000Z',
          finishedAt: null,
        },
        latestRun: null,
      },
    });

    await renderMissions(root, {});
    await settle();

    const text = root.textContent;
    expect(text).toContain(t('ui.mission.run_title', {
      name: t('mission.clear_ash_road.name'),
    }));
    expect(text).toContain(t('ui.mission.progress', { current: 2, total: 3 }));
    expect(text).toContain(t('ui.mission.skills_warning'));
    expect(root.querySelectorAll('.dungeon-room.passed')).toHaveLength(1);
    expect(root.querySelectorAll('.dungeon-room.current')).toHaveLength(1);
  });

  it('applies through the API and re-renders the run', async () => {
    api.getMissions
      .mockResolvedValueOnce({
        status: 200,
        data: { officeLocationId: 'zarya', missions: [MISSION], run: null, latestRun: null },
      })
      .mockResolvedValueOnce({
        status: 200,
        data: {
          officeLocationId: 'zarya',
          missions: [MISSION],
          run: { id: 8, missionId: 'clear_ash_road', currentRoom: 0, status: 'active', startedAt: '', finishedAt: null },
          latestRun: null,
        },
      });
    api.missionAccept.mockResolvedValue({
      status: 200,
      data: { run: { id: 8, status: 'active' } },
    });

    await renderMissions(root, {});
    await settle();
    root.querySelector('.mission-card button').click();
    await settle();
    await settle();

    expect(api.missionAccept).toHaveBeenCalledWith('clear_ash_road');
    expect(api.getMissions).toHaveBeenCalledTimes(2);
    expect(root.textContent).toContain(t('ui.mission.next'));
  });

  it('starts the current room battle and hands the id to the router', async () => {
    api.getMissions.mockResolvedValue({
      status: 200,
      data: {
        officeLocationId: 'zarya',
        missions: [MISSION],
        run: { id: 9, missionId: 'clear_ash_road', currentRoom: 0, status: 'active', startedAt: '', finishedAt: null },
        latestRun: null,
      },
    });
    api.missionNext.mockResolvedValue({ status: 200, data: { battle: { id: 'battle-1' } } });

    const onBattle = vi.fn();
    await renderMissions(root, { onBattle });
    await settle();

    const next = Array.from(root.querySelectorAll('button')).find(
      (btn) => btn.textContent === t('ui.mission.next'),
    );
    expect(next).toBeTruthy();
    next.click();
    await settle();
    await settle();

    expect(api.missionNext).toHaveBeenCalled();
    expect(onBattle).toHaveBeenCalledWith('battle-1');
  });

  it('shows the remaining cooldown time on a cooling mission', async () => {
    const cooldownUntil = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
    api.getMissions.mockResolvedValue({
      status: 200,
      data: {
        officeLocationId: 'zarya',
        missions: [
          {
            ...MISSION,
            canAccept: false,
            reason: 'cooldown',
            cooldownUntil,
          },
        ],
        run: null,
        latestRun: null,
      },
    });
    await renderMissions(root, {});
    await settle();
    const cooldown = root.querySelector('.mission-cooldown');
    expect(cooldown).toBeTruthy();
    expect(cooldown.dataset.cooldownUntil).toBe(cooldownUntil);
    expect(cooldown.textContent).toMatch(/Откат миссии: осталось/);
    expect(cooldown.textContent).toMatch(/\d+ ч \d+ мин \d+ с/);
    expect(root.querySelector('.mission-lock-reason')?.textContent).toBe(
      t('ui.mission.error.cooldown'),
    );
  });
});
