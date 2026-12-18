// @vitest-environment jsdom
// v1.19: the chronicle renders AI pressure metrics and the new bounty/buy events.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getFeed: vi.fn(),
}));

vi.mock('../client/js/api.js', () => ({
  getFeed: mocks.getFeed,
}));
vi.mock('../client/js/i18n.js', () => ({
  t: (key, params = {}) => {
    let text = key;
    for (const [name, value] of Object.entries(params)) {
      text += ` ${name}=${value}`;
    }
    return text;
  },
}));

import { renderFeed, disposeFeedScreen } from '../client/js/screens/feed.js';

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  mocks.getFeed.mockReset();
});

describe('v1.19 feed AI pressure section', () => {
  it('renders metrics and bounty events', async () => {
    mocks.getFeed.mockResolvedValue({
      status: 200,
      data: {
        now: '2026-12-19T00:00:00.000Z',
        events: [
          {
            id: 1,
            kind: 'bounty_issued',
            payload: {
              characterName: 'Странник',
              hunterNameKey: 'agent.50.name',
              locationNameKey: 'location.ash_road.name',
              reward: 300,
            },
            createdAt: '2026-12-19T00:00:00.000Z',
          },
          {
            id: 2,
            kind: 'agent_buy',
            payload: {
              nameKey: 'agent.0.name',
              itemNameKey: 'item.medkit.name',
              locationNameKey: 'location.zarya.name',
            },
            createdAt: '2026-12-19T00:00:00.000Z',
          },
        ],
        agentMetrics: {
          hour: {
            ambushes: 2,
            playerDeaths: 1,
            agentsKilled: 3,
            bountiesIssued: 1,
            bountiesKilled: 0,
            economicActions: 4,
          },
          agents: {
            total: 125,
            alive: 124,
            producers: 10,
            miners: 40,
            killers: 74,
            avgLevel: 5.5,
          },
          market: { agentLots: 7, agentOrders: 2, avgResourceLotPrice: 12 },
          bounties: { active: 1 },
          heat: { character: 55 },
        },
      },
    });
    const root = document.getElementById('root');
    await renderFeed(root, {});
    disposeFeedScreen();
    expect(root.textContent).toContain('ui.feed.ai.title');
    expect(root.textContent).toContain('ui.feed.ai.ambushes n=2');
    expect(root.textContent).toContain('ui.feed.ai.deaths n=1');
    expect(root.textContent).toContain('ui.feed.ai.heat heat=55');
    expect(root.textContent).toContain('ui.feed.bounty_issued target=Странник');
    expect(root.textContent).toContain('ui.feed.agent_buy name=agent.0.name item=item.medkit.name');
  });
});
