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

import { questErrorText, renderQuests } from '../client/js/screens/quests.js';

const quest = (id, canStart, reason) => ({
  questId: id,
  nameKey: `quest.${id}.name`,
  descriptionKey: `quest.${id}.desc`,
  giverNpcId: 'koval',
  previousQuests: [],
  requirements: { previousQuests: [] },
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

describe('quest reward capacity errors', () => {
  it('maps inventory_full and needs_backpack to localized quest errors', () => {
    expect(questErrorText('inventory_full')).toBe('ui.quest.error.inventory_full');
    expect(questErrorText('needs_backpack')).toBe('ui.quest.error.needs_backpack');
  });
});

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
    expect(root.querySelector('.quests-tabs').getAttribute('role')).toBe('tablist');
    const activeTab = root.querySelector('.quests-tab.active');
    expect(activeTab.getAttribute('aria-selected')).toBe('true');
    expect(activeTab.tabIndex).toBe(0);
    expect(root.querySelector('.quests-count').hidden).toBe(false);

    const clickFilter = (value) => {
      const btn = root.querySelector(`.quests-filter-btn[data-filter="${value}"]`);
      btn.click();
    };

    clickFilter('cannot');
    expect(cards().map((card) => card.querySelector('.quest-name').textContent)).toEqual([
      'quest.locked_quest.name',
    ]);

    clickFilter('all');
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

describe('quest map shortcut', () => {
  it('opens the map on the objective location', async () => {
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
    const onShowOnMap = vi.fn();
    const root = document.getElementById('root');
    renderQuests(root, { onShowOnMap });
    await settle();
    root.querySelector('.quest-map').click();
    expect(onShowOnMap).toHaveBeenCalledWith('mine_entrance');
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

describe('v0.21 quest log comprehension', () => {
  it('sorts takeable and local quests before alphabet and shows exact filter counts', async () => {
    const side = { ...quest('zzz_side', true), requirements: { level: 1, previousQuests: [] } };
    const wake = {
      ...quest('wake_up', true),
      giverHere: true,
      giverLocationNameKey: 'location.zarya.name',
      requirements: { level: 1, previousQuests: [] },
    };
    const arena = { ...quest('arena_trial', true), requirements: { level: 1, previousQuests: [] } };
    const locked = {
      ...quest('mine_scout', false, 'level'),
      requirements: { level: 4, previousQuests: [] },
    };
    mocks.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [side, locked, arena, wake], active: [], completed: [] },
    });
    const root = document.getElementById('root');
    renderQuests(root, {});
    await settle();

    const order = [...root.querySelectorAll('.quest-card')].map(
      (card) => card.dataset.questId,
    );
    expect(order).toEqual(['wake_up', 'arena_trial', 'zzz_side']);

    const filter = (value) =>
      root.querySelector(`.quests-filter-btn[data-filter="${value}"]`).textContent;
    expect(filter('can')).toContain('(3)');
    expect(filter('cannot')).toContain('(1)');
    expect(filter('all')).toContain('(4)');

    const wakeCard = root.querySelector('.quest-card[data-quest-id="wake_up"]');
    expect(wakeCard.querySelector('.quest-giver').textContent).toContain(
      'ui.quest.target_here',
    );
    expect(wakeCard.querySelector('.quest-kind').textContent).toBe(
      'ui.quest.kind.prologue',
    );
  });

  it('names the level or prerequisite that blocks an offer', async () => {
    const previous = { ...quest('previous_quest', true), requirements: { level: 1, previousQuests: [] } };
    const locked = {
      ...quest('locked_quest', false, 'previous'),
      previousQuests: ['previous_quest'],
      requirements: { level: 1, previousQuests: ['previous_quest'] },
    };
    mocks.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [previous, locked], active: [], completed: [] },
    });
    const root = document.getElementById('root');
    renderQuests(root, {});
    await settle();
    root.querySelector('.quests-filter-btn[data-filter="cannot"]').click();
    const lockedText = root.querySelector('.quest-card[data-quest-id="locked_quest"] .quest-locked')
      .textContent;
    expect(lockedText).toContain('ui.quest.locked_previous');
  });
});

// v0.26: a branching workshop quest asks for the pick before it can be taken.
describe('quest choice', () => {
  const branchQuest = () => ({
    ...quest('workshop_weapon', true),
    startRecipeNameKeys: ['recipe.craft_bone_pistol.name'],
    objectives: [
      { type: 'fetch', targetId: 'bone_pistol', count: 1, descriptionKey: 'obj' },
    ],
    choice: {
      nameKey: 'quest.workshop_weapon.choice.name',
      descriptionKey: 'quest.workshop_weapon.choice.desc',
      options: [
        {
          id: 'bone_pistol',
          nameKey: 'quest.workshop_weapon.option.bone_pistol.name',
          descriptionKey: 'quest.workshop_weapon.option.bone_pistol.desc',
          recipeIds: ['craft_bone_pistol'],
          recipeNameKeys: ['recipe.craft_bone_pistol.name'],
        },
        {
          id: 'pipe_carbine',
          nameKey: 'quest.workshop_weapon.option.pipe_carbine.name',
          descriptionKey: 'quest.workshop_weapon.option.pipe_carbine.desc',
          recipeIds: ['craft_pipe_carbine'],
          recipeNameKeys: ['recipe.craft_pipe_carbine.name'],
        },
      ],
    },
  });

  it('renders the options, shows the granted recipes and sends the pick', async () => {
    mocks.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [branchQuest()], active: [], completed: [] },
    });
    mocks.startQuest.mockResolvedValue({
      status: 200,
      data: { quests: [], available: [], active: [], completed: [] },
    });
    const root = document.getElementById('root');
    renderQuests(root, {});
    await settle();

    const options = root.querySelectorAll('.quest-choice-option');
    expect(options).toHaveLength(2);
    expect(root.textContent).toContain('quest.workshop_weapon.option.pipe_carbine.desc');
    expect(root.textContent).toContain('ui.quest.start_recipes');

    const takeBtn = root.querySelector('.quest-take');
    expect(takeBtn.disabled).toBe(true);

    root.querySelector('.quest-choice-option[data-option-id="pipe_carbine"]').click();
    expect(takeBtn.disabled).toBe(false);
    takeBtn.click();
    await settle();

    expect(mocks.startQuest).toHaveBeenCalledWith('workshop_weapon', 'pipe_carbine');
  });
});
