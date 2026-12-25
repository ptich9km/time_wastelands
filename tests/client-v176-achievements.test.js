// @vitest-environment jsdom
// v1.76: achievements screen — tabs, locked/unlocked cards, progress bars,
// newly-unlocked highlight and badge art hooks.

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getAchievements: vi.fn(),
}));

import * as api from '../client/js/api.js';
import { setLang } from '../client/js/i18n.js';
import { renderAchievements } from '../client/js/screens/achievements.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));
const CSS = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** @param {string} id @param {Partial<import('../client/js/screens/achievements.js').AchievementView>} patch */
function entry(id, patch = {}) {
  return {
    id,
    group: 'combat',
    tier: 1,
    metric: 'kills',
    threshold: 10,
    rewardMoney: 50,
    nameKey: `achievement.${id}.name`,
    descKey: `achievement.${id}.desc`,
    progress: 4,
    unlocked: false,
    unlockedAt: null,
    ...patch,
  };
}

const FRESH = {
  id: 'money_1k', group: 'wealth', metric: 'money', threshold: 1000, rewardMoney: 50,
  nameKey: 'achievement.money_1k.name', descKey: 'achievement.money_1k.desc',
  progress: 1000, unlocked: true, unlockedAt: '2026-12-24T11:00:00.000Z', tier: 1,
};

const DATA = {
  achievements: [
    entry('kills_10', { progress: 10, unlocked: true, unlockedAt: '2026-12-24T10:00:00.000Z' }),
    entry('kills_100', { tier: 2, threshold: 100, progress: 40, rewardMoney: 150 }),
    entry('money_1k', { ...FRESH }),
    entry('recipes_5', { group: 'craft', metric: 'recipes_known', threshold: 5, progress: 2 }),
  ],
  unlockedCount: 2,
  totalCount: 4,
  newlyUnlocked: [FRESH],
};

beforeAll(() => {
  api.getDictionary.mockResolvedValue(RU);
  setLang('ru');
});

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  document.head.innerHTML = `<style>${CSS}</style>`;
  vi.clearAllMocks();
  api.getDictionary.mockResolvedValue(RU);
});

describe('v1.76 achievements screen', () => {
  it('renders tabs, the count line and cards with progress bars', async () => {
    api.getAchievements.mockResolvedValue({ status: 200, data: { ...DATA, newlyUnlocked: [] } });
    const root = document.getElementById('root');
    renderAchievements(root);
    await settle();
    await settle();

    const tabs = [...document.querySelectorAll('.achievements-tab')];
    expect(tabs.map((tab) => tab.dataset.group)).toEqual([
      'all', 'combat', 'wealth', 'character', 'world', 'quests', 'craft',
    ]);
    expect(document.querySelector('.achievements-count')?.textContent).toContain('2');
    expect(document.querySelector('.achievements-count')?.textContent).toContain('4');

    const cards = [...document.querySelectorAll('.achievement-card')];
    expect(cards).toHaveLength(4);
    const unlocked = cards.find((card) => card.dataset.achievementId === 'kills_10');
    expect(unlocked?.classList.contains('is-unlocked')).toBe(true);
    const locked = cards.find((card) => card.dataset.achievementId === 'kills_100');
    expect(locked?.classList.contains('is-locked')).toBe(true);
    const fill = locked?.querySelector('.achievement-progress-fill');
    expect(fill?.style.width).toBe('40%');
    expect(unlocked?.querySelector('.achievement-progress-text')?.textContent).toBe(
      RU['ui.achievements.progress_done'],
    );
    expect(document.querySelector('.achievement-card')?.title).toContain(
      RU['achievement.kills_10.desc'],
    );
  });

  it('filters by group tab and marks newly unlocked cards', async () => {
    api.getAchievements.mockResolvedValue({ status: 200, data: DATA });
    const root = document.getElementById('root');
    renderAchievements(root);
    await settle();
    await settle();

    expect(document.querySelector('.achievements-message')?.textContent).toContain(
      RU['achievement.money_1k.name'],
    );
    expect(
      document.querySelector('[data-achievement-id="money_1k"]')?.classList.contains('just-unlocked'),
    ).toBe(true);

    const craftTab = /** @type {HTMLElement} */ (
      [...document.querySelectorAll('.achievements-tab')].find((tab) => tab.dataset.group === 'craft')
    );
    craftTab?.click();
    let cards = [...document.querySelectorAll('.achievement-card')];
    expect(cards).toHaveLength(1);
    expect(cards[0].dataset.achievementId).toBe('recipes_5');

    const allTab = /** @type {HTMLElement} */ (
      [...document.querySelectorAll('.achievements-tab')].find((tab) => tab.dataset.group === 'all')
    );
    allTab?.click();
    cards = [...document.querySelectorAll('.achievement-card')];
    expect(cards).toHaveLength(4);
  });

  it('shows the error line when the API fails', async () => {
    api.getAchievements.mockResolvedValue({ status: 500, data: null });
    renderAchievements(document.getElementById('root'));
    await settle();
    await settle();
    expect(document.querySelector('.achievements-message')?.textContent).toBe(
      RU['ui.achievements.error'],
    );
    expect(document.querySelectorAll('.achievement-card')).toHaveLength(0);
  });

  it('wires badge art and CSS hooks', () => {
    const dir = path.join(ROOT, 'client/assets/icons/ui/achievements');
    const files = readdirSync(dir).sort();
    expect(files).toEqual([
      'combat.png', 'craft.png', 'crown.png', 'emblem.png',
      'quests.png', 'wealth.png', 'world.png',
    ]);
    expect(CSS).toContain('.achievements-grid');
    expect(CSS).toContain('.achievement-card.is-locked');
    expect(CSS).toContain('.achievement-badge');
    expect(CSS).toContain('.achievement-progress-fill');
  });

  it('ships matching RU/EN keys for the screen and every achievement', () => {
    const EN = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/en.json'), 'utf8'));
    const screenKeys = Object.keys(RU).filter((key) => key.startsWith('ui.achievements.'));
    for (const key of screenKeys) {
      expect(EN[key], key).toBeDefined();
    }
    const achievementKeys = Object.keys(RU).filter((key) => key.startsWith('achievement.'));
    expect(achievementKeys.length).toBeGreaterThanOrEqual(70);
    for (const key of achievementKeys) {
      expect(EN[key], key).toBeDefined();
    }
    // Every catalog name/desc key resolves into both dictionaries.
    for (const entry of DATA.achievements) {
      expect(RU[entry.nameKey], entry.nameKey).toBeDefined();
      expect(RU[entry.descKey], entry.descKey).toBeDefined();
    }
  });

  it('renders an embedded panel without the standalone title/back (character tab)', async () => {
    api.getAchievements.mockResolvedValue({ status: 200, data: { ...DATA, newlyUnlocked: [] } });
    const root = document.getElementById('root');
    renderAchievements(root, { embedded: true });
    await settle();
    await settle();
    const wrap = root.querySelector('.achievements-screen');
    expect(wrap?.classList.contains('achievements-embedded')).toBe(true);
    // The character-sheet tab header names the panel, so no duplicate title/back.
    expect(root.querySelector('.achievements-back')).toBeNull();
    expect(root.querySelector('.achievements-head')).toBeNull();
    expect(root.querySelector('.achievements-title')).toBeNull();
    // Group tabs and a refresh control stay usable; cards still load.
    expect(root.querySelector('.achievements-refresh')).toBeTruthy();
    expect([...root.querySelectorAll('.achievements-tab')]).toHaveLength(7);
    expect(root.querySelectorAll('.achievement-card')).toHaveLength(4);
  });

  it('exposes the character-sheet achievements tab label in both dictionaries', () => {
    const EN = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/en.json'), 'utf8'));
    expect(RU['ui.character.tab.achievements']).toBeTruthy();
    expect(EN['ui.character.tab.achievements']).toBeTruthy();
    expect(CSS).toContain('.achievements-embedded');
  });
});
