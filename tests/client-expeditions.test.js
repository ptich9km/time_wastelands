// @vitest-environment jsdom
// v0.63: expedition board rendering and the start/next hand-off to the battle
// screen. The server owns the offers; the test pins what the player sees.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getDictionary: vi.fn(),
    getExpeditions: vi.fn(),
    startExpedition: vi.fn(),
    nextExpeditionRoom: vi.fn(),
    exitExpedition: vi.fn(),
  };
});

import * as api from '../client/js/api.js';
import { setLang } from '../client/js/i18n.js';
import { renderExpeditions } from '../client/js/screens/expeditions.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data', 'i18n', 'ru.json'), 'utf8'));

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

const OFFERS = {
  offers: [
    {
      id: '100:0',
      locationId: 'ash_fields',
      locationNameKey: 'location.ash_fields.name',
      modifierIds: ['swarm', 'rich'],
      modifiers: [
        { id: 'swarm', nameKey: 'expedition.swarm.name', descriptionKey: 'expedition.swarm.desc' },
        { id: 'rich', nameKey: 'expedition.rich.name', descriptionKey: 'expedition.rich.desc' },
      ],
      rooms: 3,
      rewardMoney: 420,
      danger: 30,
    },
    {
      id: '100:1',
      locationId: 'ash_fields',
      locationNameKey: 'location.ash_fields.name',
      modifierIds: ['fog'],
      modifiers: [
        { id: 'fog', nameKey: 'expedition.fog.name', descriptionKey: 'expedition.fog.desc' },
      ],
      rooms: 3,
      rewardMoney: 260,
      danger: 30,
    },
  ],
  run: null,
  eligible: true,
  reason: null,
  locationId: 'ash_fields',
  minDanger: 10,
};

let root;

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  api.getDictionary.mockResolvedValue(RU);
  root = document.createElement('div');
  document.body.append(root);
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('v0.63 expedition board', () => {
  it('lists offers with their modifiers and reward', async () => {
    api.getExpeditions.mockResolvedValue({ status: 200, data: OFFERS });
    renderExpeditions(root, {});
    await settle();
    expect(root.querySelectorAll('.expedition-offer')).toHaveLength(2);
    const mods = [...root.querySelectorAll('.expedition-mod')].map(
      (node) => node.textContent,
    );
    expect(mods).toContain(RU['expedition.swarm.name']);
    expect(mods).toContain(RU['expedition.fog.name']);
    expect(root.textContent).toContain('420');
  });

  it('starts the run and opens the battle', async () => {
    api.getExpeditions.mockResolvedValue({ status: 200, data: OFFERS });
    api.startExpedition.mockResolvedValue({
      status: 201,
      data: { battle: { id: 'battle-9' } },
    });
    const onBattle = vi.fn();
    renderExpeditions(root, { onBattle });
    await settle();
    root.querySelector('.expedition-offer .btn').click();
    await settle();
    expect(api.startExpedition).toHaveBeenCalledWith('100:0', 'ru');
    expect(onBattle).toHaveBeenCalledWith('battle-9');
  });

  it('shows the active run progress and continues it', async () => {
    api.getExpeditions.mockResolvedValue({
      status: 200,
      data: {
        ...OFFERS,
        offers: [],
        run: {
          id: 5,
          locationId: 'ash_fields',
          locationNameKey: 'location.ash_fields.name',
          status: 'active',
          rooms: 3,
          cleared: 1,
          rewardMoney: 400,
          modifiers: [
            { id: 'deep', nameKey: 'expedition.deep.name', descriptionKey: 'expedition.deep.desc' },
          ],
        },
      },
    });
    api.nextExpeditionRoom.mockResolvedValue({
      status: 201,
      data: { battle: { id: 'battle-10' } },
    });
    const onBattle = vi.fn();
    renderExpeditions(root, { onBattle });
    await settle();
    expect(root.querySelector('.expedition-status').textContent).toContain('1');
    root.querySelector('.expedition-run .btn').click();
    await settle();
    expect(onBattle).toHaveBeenCalledWith('battle-10');
  });

  it('explains why a safe location has no offers', async () => {
    api.getExpeditions.mockResolvedValue({
      status: 200,
      data: { ...OFFERS, offers: [], eligible: false },
    });
    renderExpeditions(root, {});
    await settle();
    expect(root.textContent).toContain(RU['ui.expeditions.not_here'].replace('{danger}', '10'));
  });
});
