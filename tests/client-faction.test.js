// @vitest-environment jsdom
// The faction status panel must switch from "neutral" to the joined faction;
// leaving must restore the neutral text and join buttons.

import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getFactionState: vi.fn(),
  joinFaction: vi.fn(),
  leaveFaction: vi.fn(),
}));

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { renderFaction } from '../client/js/screens/faction.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data', 'i18n', 'ru.json'), 'utf8'));

const AVAILABLE = [
  {
    id: 'soviet',
    nameKey: 'faction.soviet.name',
    icon: '☭',
    allyId: 'china',
  },
  {
    id: 'usa',
    nameKey: 'faction.usa.name',
    icon: '🦅',
    allyId: 'europe',
  },
];

const FACTIONS = AVAILABLE.map((faction) => ({
  ...faction,
  reputation: 10,
  contract: { targetFactionId: 'usa', count: 3, repReward: 20, progress: 0, completed: 0 },
}));

function factionState(membership) {
  return {
    status: 200,
    data: { membership, available: AVAILABLE, factions: FACTIONS },
  };
}

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

let root;

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  api.getDictionary.mockResolvedValue(RU);
  document.body.innerHTML = '<section id="root"></section>';
  root = document.getElementById('root');
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('faction membership panel', () => {
  it('replaces the neutral message after joining and restores it after leaving', async () => {
    api.getFactionState.mockResolvedValue(factionState(null));
    api.joinFaction.mockResolvedValue({
      status: 200,
      data: {
        membership: 'soviet',
        factions: FACTIONS,
        character: { faction_id: 'soviet' },
      },
    });
    api.leaveFaction.mockResolvedValue({
      status: 200,
      data: { membership: null, factions: FACTIONS, character: { faction_id: null } },
    });
    const onCharacterUpdated = vi.fn();

    renderFaction(root, { onCharacterUpdated });
    await settle();

    const panel = root.querySelector('.faction-neutral');
    expect(panel.textContent).toContain(t('ui.faction.neutral'));
    expect(panel.textContent).toContain(t('ui.faction.neutral_desc'));
    expect(panel.classList.contains('active')).toBe(false);

    root.querySelector('[data-faction="soviet"] button').click();
    await settle();

    expect(onCharacterUpdated).toHaveBeenCalledWith({ faction_id: 'soviet' });
    expect(panel.textContent).toContain(
      `${t('ui.faction.member')}: ${t('faction.soviet.name')}`,
    );
    expect(panel.textContent).toContain(t('ui.faction.member_desc'));
    expect(panel.textContent).not.toContain(t('ui.faction.neutral_desc'));
    expect(panel.classList.contains('active')).toBe(true);
    expect(root.querySelector('[data-faction="soviet"] button')).toBeNull();

    panel.querySelector('button').click();
    // v0.87: leaving needs a second confirmation click.
    expect(api.leaveFaction).not.toHaveBeenCalled();
    expect(panel.querySelector('button').textContent).toBe(t('ui.faction.leave_confirm'));
    panel.querySelector('button').click();
    await settle();

    expect(api.leaveFaction).toHaveBeenCalledTimes(1);
    expect(panel.textContent).toContain(t('ui.faction.neutral'));
    expect(panel.textContent).toContain(t('ui.faction.neutral_desc'));
    expect(panel.classList.contains('active')).toBe(false);
    expect(root.querySelectorAll('.faction-card button')).toHaveLength(2);
  });

  it('renders the joined faction after reload instead of neutral text', async () => {
    api.getFactionState.mockResolvedValue(factionState('soviet'));

    renderFaction(root, {});
    await settle();

    const panel = root.querySelector('.faction-neutral');
    expect(panel.textContent).toContain(
      `${t('ui.faction.member')}: ${t('faction.soviet.name')}`,
    );
    expect(panel.textContent).toContain(t('ui.faction.member_desc'));
    expect(panel.textContent).not.toContain(t('ui.faction.neutral_desc'));
    expect(root.querySelectorAll('.faction-card button')).toHaveLength(0);
    expect(root.querySelector('.faction-card.active').dataset.faction).toBe('soviet');
  });

  it('lets any character join a circle for 15 army tags and marks it joined', async () => {
    const guild = {
      id: 'traders_guild',
      kind: 'guild',
      nameKey: 'faction.traders_guild.name',
      icon: '🪙',
      baseLocationId: 'zarya',
      reputation: 0,
      member: false,
    };
    api.getFactionState.mockResolvedValue({
      status: 200,
      data: {
        membership: 'soviet',
        guildMemberships: [],
        guildJoinCost: 15,
        available: AVAILABLE,
        factions: [...FACTIONS, guild],
      },
    });
    api.joinFaction.mockResolvedValue({
      status: 200,
      data: {
        membership: 'soviet',
        guildMemberships: ['traders_guild'],
        guildJoinCost: 15,
        factions: [...FACTIONS, { ...guild, member: true }],
        character: { id: 1, money: 85 },
      },
    });
    const onCharacterUpdated = vi.fn();

    renderFaction(root, { onCharacterUpdated });
    await settle();

    const guildCard = root.querySelector('[data-faction="traders_guild"]');
    expect(guildCard.textContent).toContain(t('ui.faction.guild_join_cost', { cost: 15 }));
    expect(guildCard.textContent).toContain(t('ui.faction.guild_join'));
    guildCard.querySelector('button').click();
    await settle();

    expect(api.joinFaction).toHaveBeenCalledWith('traders_guild');
    expect(onCharacterUpdated).toHaveBeenCalledWith({ id: 1, money: 85 });
    const joinedCard = root.querySelector('[data-faction="traders_guild"]');
    expect(joinedCard.classList.contains('active')).toBe(true);
    expect(joinedCard.textContent).toContain(t('ui.faction.guild_member'));
    expect(joinedCard.querySelector('button')).toBeNull();
    expect(root.querySelector('.faction-neutral').textContent).toContain(
      `${t('ui.faction.member')}: ${t('faction.soviet.name')}`,
    );
  });
});
