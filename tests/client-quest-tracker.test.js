// @vitest-environment jsdom

// v0.8: the right-rail quest tracker is a persistent, scrollable list. Story
// and profession quests are pinned above repeatable jobs instead of being cut
// off after three rows.

import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getQuests: vi.fn(),
}));

vi.mock('../client/js/api.js', () => ({
  getQuests: mocks.getQuests,
  startQuest: vi.fn(),
  claimQuest: vi.fn(),
}));
vi.mock('../client/js/i18n.js', () => ({
  t: (key) => key,
}));

import {
  renderQuestTracker,
  removeQuestTracker,
} from '../client/js/screens/quest-tracker.js';
import {
  nextQuestInChain,
  questChainInfo,
  splitQuestGroups,
} from '../client/js/screens/quests.js';
import { resetRightRail } from '../client/js/screens/right-rail.js';

const quest = (id, status = 'active') => ({
  questId: id,
  status,
  nameKey: `quest.${id}.name`,
  objectives: [{ count: 5 }],
  progress: [1],
});

afterEach(() => {
  removeQuestTracker();
  resetRightRail();
  document.body.innerHTML = '';
});

describe('right-rail quest tracker', () => {
  it('resolves chain roots, steps and the next available step', () => {
    const state = splitQuestGroups({
      available: [{
        ...quest('soviet_oath', 'available'),
        previousQuests: ['faction_intro_soviet'],
      }],
      active: [{
        ...quest('faction_intro_soviet'),
        previousQuests: [],
      }],
      completed: [],
    });
    const all = [...state.available, ...state.active];
    const active = all.find((entry) => entry.questId === 'faction_intro_soviet');
    const next = all.find((entry) => entry.questId === 'soviet_oath');
    expect(questChainInfo(next, all)).toMatchObject({ step: 2, isChain: true });
    expect(questChainInfo(active, all)).toMatchObject({ step: 1, isChain: false });
    expect(nextQuestInChain('faction_intro_soviet', state)?.questId).toBe('soviet_oath');
  });

  it('keeps every active quest and pins story/profession rows first', async () => {
    mocks.getQuests.mockResolvedValue({
      status: 200,
      data: {
        available: [],
        active: [
          quest('rat_hunt'),
          quest('sec_1'),
          quest('sec_2'),
          quest('workshop_bone_pistol'),
          quest('wake_up'),
        ],
        completed: [quest('psi_awakening', 'completed')],
      },
    });

    await renderQuestTracker({ onOpen: vi.fn() });

    const rows = [...document.querySelectorAll('.quest-tracker-item')];
    expect(rows).toHaveLength(6);
    expect(rows[0].dataset.kind).toBe('story');
    expect(rows[0].classList.contains('priority-story')).toBe(true);
    expect(rows[1].dataset.kind).toBe('story');
    expect(rows[2].dataset.kind).toBe('profession');
    expect(rows[2].classList.contains('priority-profession')).toBe(true);
    expect(rows.slice(3).every((row) => !row.dataset.kind)).toBe(true);
  });

  it('treats faction quests as story and pins them above jobs', async () => {
    mocks.getQuests.mockResolvedValue({
      status: 200,
      data: {
        available: [],
        active: [
          { ...quest('soviet_oath'), factionId: 'soviet' },
          quest('plain_job'),
        ],
        completed: [],
      },
    });

    await renderQuestTracker({ onOpen: vi.fn() });

    const rows = [...document.querySelectorAll('.quest-tracker-item')];
    expect(rows).toHaveLength(2);
    expect(rows[0].dataset.kind).toBe('story');
    expect(rows[0].classList.contains('priority-story')).toBe(true);
    expect(rows[1].dataset.kind).toBeUndefined();
  });

  it('passes the clicked quest id to the quest log', async () => {
    mocks.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [], active: [quest('wake_up')], completed: [] },
    });
    const onOpen = vi.fn();

    await renderQuestTracker({ onOpen });
    document.querySelector('.quest-tracker-item').click();

    expect(onOpen).toHaveBeenCalledWith('wake_up');
  });

  it('renders an empty state instead of removing the panel', async () => {
    mocks.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [], active: [], completed: [] },
    });

    await renderQuestTracker({ onOpen: vi.fn() });

    expect(document.querySelector('.quest-tracker')).toBeTruthy();
    expect(document.querySelector('.quest-tracker-empty').textContent).toBe(
      'ui.quest.tracker_empty',
    );
  });
});
