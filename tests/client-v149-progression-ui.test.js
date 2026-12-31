// @vitest-environment jsdom
// v1.49: progression UI hooks — irreversible repair warning, bound junk
// retirement, quest abandon and paid stat/perk respec.
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const mocks = vi.hoisted(() => ({
  getDictionary: vi.fn(),
  getInventory: vi.fn(),
  getBlueprints: vi.fn(async () => ({ status: 200, data: { recipes: [] } })),
  equipItem: vi.fn(),
  unequipItem: vi.fn(),
  repairItem: vi.fn(),
  dropItem: vi.fn(),
  discardBoundItem: vi.fn(),
  dismantleItem: vi.fn(),
  useItem: vi.fn(),
  getQuests: vi.fn(),
  startQuest: vi.fn(),
  claimQuest: vi.fn(),
  abandonQuest: vi.fn(),
  getCharacter: vi.fn(),
  spendStatPoint: vi.fn(),
  respecCharacter: vi.fn(),
  getFactionState: vi.fn(),
}));

vi.mock('../client/js/api.js', () => mocks);

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { renderInventory } from '../client/js/screens/inventory.js';
import { renderQuests } from '../client/js/screens/quests.js';
import { renderCharacter } from '../client/js/screens/character.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data', 'i18n', 'ru.json'), 'utf8'));

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  api.getDictionary.mockResolvedValue(RU);
  document.body.innerHTML = '<div id="root"></div>';
});

describe('v1.49 repair warning and bound junk retirement', () => {
  it('shows irreversible repair warning and retires bound gear after confirmation', async () => {
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: {},
        items: [{
          inventoryId: 12,
          itemId: 'leather_jacket',
          qty: 1,
          equippedSlot: null,
          boundTo: 'Лёша',
          quality: 'common',
          condition: { current: 30, max: 100, base: 100, accuracy: 0, magazine: 0, range: 0, damage: 0 },
          item: {
            id: 'leather_jacket',
            nameKey: 'item.leather_jacket.name',
            descriptionKey: 'item.leather_jacket.desc',
            type: 'armor',
            price: 50,
            weight: 2,
            tags: ['armor'],
            armor: { head: 0, torso: 3, arms: 1, legs: 0 },
            requirements: { level: 1 },
          },
        }],
      },
    });
    api.discardBoundItem.mockResolvedValue({
      status: 200,
      data: { inventory: [], equipped: {}, capacity: null, setBonuses: null },
    });
    const root = document.getElementById('root');
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    expect(root.querySelector('.inv-repair-warning')?.textContent).toBe(
      t('ui.inventory.detail.repair_warning'),
    );
    const retire = root.querySelector('.inv-bound-retire');
    expect(retire).toBeTruthy();
    expect(retire.textContent).toBe(t('ui.inventory.button.destroy_bound'));
    retire.click();
    expect(api.discardBoundItem).not.toHaveBeenCalled();
    expect(retire.textContent).toBe(t('ui.inventory.button.destroy_bound_confirm'));
    retire.click();
    await settle();
    expect(api.discardBoundItem).toHaveBeenCalledWith(12);
  });
});

describe('v1.49 quest abandon UI', () => {
  it('shows the abandon action and calls the API after confirmation', async () => {
    const active = {
      questId: 'wake_up',
      nameKey: 'quest.wake_up.name',
      descriptionKey: 'quest.wake_up.desc',
      giverNpcId: 'koval',
      giverHere: true,
      previousQuests: [],
      requirements: { previousQuests: [] },
      status: 'active',
      progress: { 0: 0 },
      canStart: false,
      startRecipeNameKeys: [],
      objectives: [{ type: 'talk', targetId: 'koval', count: 1, descriptionKey: 'quest.radio_deal.obj.talk' }],
      rewards: { xp: 50, money: 0, reputation: 0, items: [], recipeNameKeys: [] },
    };
    api.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [], active: [active], completed: [] },
    });
    api.abandonQuest.mockResolvedValue({
      status: 200,
      data: {
        quests: [],
        available: [{ ...active, status: 'available', canStart: true, progress: {} }],
        active: [],
        completed: [],
      },
    });
    const root = document.getElementById('root');
    renderQuests(root, { initialState: { tab: 'active' } });
    await settle();
    root.querySelector('.quests-tab[data-tab="active"]')?.click();
    const button = root.querySelector('.quest-abandon');
    expect(button, root.innerHTML.slice(0, 500)).toBeTruthy();
    button.click();
    expect(api.abandonQuest).not.toHaveBeenCalled();
    button.click();
    await settle();
    expect(api.abandonQuest).toHaveBeenCalledWith('wake_up');
  });
});

describe('v1.49 character respec buttons', () => {
  it('renders the respec menu and calls the API after confirmation', async () => {
    document.querySelector('.char-respec-overlay')?.remove();
    const character = {
      id: 1, name: 'Лёша', gender: 'male', level: 5, xp: 0, xpNext: 3000,
      hp_current: 75, hp_max: 75, ap_max: 21, psi_max: 0, psi_current: 0,
      money: 2000, location_id: 'zarya', str: 5, agi: 5, int: 5, end: 5, per: 0, intel: 0,
      perk_points: 1, stat_points: 0, profession: null, faction_id: null,
      regen: { perMinute: 1, multiplier: 1 }, skills: [], activeBuffs: [],
    };
    api.respecCharacter.mockResolvedValue({ status: 200, data: { character } });
    api.getCharacter.mockResolvedValue({ status: 200, data: { character } });
    api.getFactionState.mockResolvedValue({ status: 200, data: { membership: null, factions: [] } });
    const root = document.getElementById('root');
    renderCharacter(root, character, {});
    await settle();
    const stats = root.querySelector('.char-respec-btn[data-respec="stats"]');
    const perks = root.querySelector('.char-respec-btn[data-respec="perks"]');
    expect(stats).not.toBeNull();
    expect(perks).not.toBeNull();
    expect(stats?.title).toContain('250');
    expect(perks?.title).toContain('250');
    expect(stats?.querySelector('img.char-respec-icon')).not.toBeNull();
    expect(root.querySelector('.char-respec-menu')).toBeNull();
    stats.click();
    await settle();
    expect(api.respecCharacter).toHaveBeenCalledWith('stats');
  });
});
