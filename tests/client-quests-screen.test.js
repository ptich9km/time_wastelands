// @vitest-environment jsdom

// v0.8: quest log defaults to offers the character can actually take and lets
// the player switch to locked offers or the full list.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getQuests: vi.fn(),
  startQuest: vi.fn(),
  claimQuest: vi.fn(),
}));

vi.mock('../client/js/api.js', () => ({
  getQuests: mocks.getQuests,
  startQuest: mocks.startQuest,
  claimQuest: mocks.claimQuest,
}));
vi.mock('../client/js/i18n.js', () => ({
  t: (key) => key,
}));

import { renderQuests } from '../client/js/screens/quests.js';

const quest = (id, canStart, reason) => ({
  questId: id,
  nameKey: `quest.${id}.name`,
  descriptionKey: `quest.${id}.desc`,
  giverNpcId: 'koval',
  previousQuests: [],
  status: 'available',
  progress: {},
  canStart,
  ...(reason ? { reason } : {}),
  objectives: [{ type: 'kill', targetId: 'pipe_rat', count: 1, descriptionKey: 'obj' }],
  rewards: { xp: 10, money: 0, reputation: 0, items: [] },
});

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  document.body.innerHTML = '<section id="root"></section>';
  mocks.getQuests.mockResolvedValue({
    status: 200,
    data: {
      available: [
        quest('open_quest', true),
        quest('locked_quest', false, 'level'),
      ],
      active: [],
      completed: [],
    },
  });
});

describe('quest log availability filter', () => {
  it('shows only takeable offers by default and can switch to locked or all', async () => {
    const root = document.getElementById('root');
    renderQuests(root, {});
    await settle();

    const cards = () => [...root.querySelectorAll('.quest-card')];
    expect(cards().map((card) => card.querySelector('.quest-name').textContent)).toEqual([
      'quest.open_quest.name',
    ]);

    const clickFilter = (key) => {
      const btn = [...root.querySelectorAll('.quests-filter-btn')].find(
        (node) => node.textContent === key,
      );
      btn.click();
    };

    clickFilter('ui.quests.filter.cannot');
    expect(cards().map((card) => card.querySelector('.quest-name').textContent)).toEqual([
      'quest.locked_quest.name',
    ]);

    clickFilter('ui.quests.filter.all');
    expect(cards()).toHaveLength(2);
  });
});


describe('quest log start refresh', () => {
  it('shows the accepted quest on the active tab instead of an empty log', async () => {
    const accepted = {
      ...quest('open_quest', true),
      status: 'active',
      canStart: false,
    };
    mocks.startQuest.mockResolvedValue({
      status: 200,
      data: {
        quests: [accepted],
        available: [],
        active: [accepted],
        completed: [],
      },
    });
    const root = document.getElementById('root');
    renderQuests(root, {});
    await settle();

    root.querySelector('.quest-take').click();
    await settle();

    const activeTab = root.querySelector('.quests-tab.active');
    expect(activeTab.textContent).toContain('ui.quests.tab.active');
    expect(root.querySelectorAll('.quest-card')).toHaveLength(1);
    expect(root.querySelector('.quests-empty')).toBeNull();
  });
});


describe('quest log focus from the tracker', () => {
  it('opens the tab that owns the quest and highlights its card', async () => {
    const active = { ...quest('active_quest', true), status: 'active', canStart: false };
    const ready = { ...quest('ready_quest', true), status: 'completed', canStart: false };
    mocks.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [], active: [active], completed: [ready] },
    });
    const root = document.getElementById('root');
    renderQuests(root, { focusQuestId: 'ready_quest' });
    await settle();

    const tab = root.querySelector('.quests-tab.active');
    expect(tab.textContent).toContain('ui.quests.tab.completed');
    const card = root.querySelector('.quest-card.quest-focus');
    expect(card.dataset.questId).toBe('ready_quest');
    expect(root.querySelectorAll('.quest-card.quest-focus')).toHaveLength(1);
  });
});

describe('quest target line', () => {
  it('renders the target location when the API supplies it', async () => {
    const withTarget = quest('mine_scout', true);
    withTarget.objectives = [{
      type: 'explore',
      targetId: 'mine_entrance',
      count: 1,
      descriptionKey: 'quest.mine_scout.obj',
      targetNameKey: 'location.mine_entrance.name',
      targetLocationId: 'mine_entrance',
      targetLocationNameKey: 'location.mine_entrance.name',
      targetHere: false,
    }];
    mocks.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [withTarget], active: [], completed: [] },
    });
    const root = document.getElementById('root');
    renderQuests(root, {});
    await settle();
    expect(root.querySelector('.quest-objective-target')).toBeTruthy();
  });
});
