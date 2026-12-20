// @vitest-environment jsdom
// v0.96: compact leaderboard screen (experience / kill rate / economy) and
// PvP timer UI hooks.

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getLeaderboard: vi.fn(),
}));

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { renderLeaderboard } from '../client/js/screens/leaderboard.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));
const CSS = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
const BATTLE_CSS = readFileSync(path.join(ROOT, 'client/css/battle.css'), 'utf8');

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function entry(overrides = {}) {
  return {
    characterId: 1,
    name: 'Альфа',
    level: 5,
    profession: 'medic',
    factionId: 'soviet',
    portrait: 'male_wanderer',
    gender: 'male',
    hasCustomPortrait: false,
    points: 12345,
    experience: { totalXp: 12345, xp: 100, xpNext: 3000 },
    kills: {
      kills: 4,
      deaths: 1,
      pvpKills: 2,
      pvpDeaths: 1,
      killRate: 4,
      battlesWon: 3,
      battlesLost: 1,
    },
    economy: { wealth: 500, money: 100, itemsValue: 400, bankValue: 0 },
    rank: 1,
    ...overrides,
  };
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '<div id="root"></div>';
});

describe('v0.96 leaderboard screen', () => {
  it('renders compact rows, points, tooltips and switches the sort tab', async () => {
    const first = entry();
    const bot = entry({
      characterId: -7,
      isBot: true,
      nameKey: 'agent.0.name',
      name: 'agent.0.name',
      archetype: 'killer',
      profession: 'mercenary',
      factionId: null,
      level: 3,
      rank: 2,
      points: 300,
      experience: { totalXp: 300, xp: 0, xpNext: 1800 },
    });
    api.getLeaderboard.mockResolvedValue({
      status: 200,
      data: { sort: 'experience', total: 2, entries: [first, bot], me: first },
    });
    const root = document.getElementById('root');
    renderLeaderboard(root, {});
    await settle();

    expect(api.getLeaderboard).toHaveBeenCalledWith('experience');
    const rows = [...root.querySelectorAll('.leaderboard-row')];
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('.leaderboard-rank').textContent).toBe('#1');
    expect(rows[0].querySelector('.leaderboard-name').textContent).toBe('Альфа');
    expect(rows[0].querySelector('.leaderboard-points').textContent).toBe(
      t('ui.leaderboard.points.experience', { n: (12345).toLocaleString() }),
    );
    expect(rows[0].getAttribute('title')).toContain(t('ui.leaderboard.detail.kills', {
      kills: 4,
      deaths: 1,
      pvpKills: 2,
      pvpDeaths: 1,
    }));
    expect(rows[0].classList.contains('is-me')).toBe(true);
    expect(rows[0].querySelector('.leaderboard-you')).toBeTruthy();

    expect(rows[1].classList.contains('is-bot')).toBe(true);
    expect(rows[1].querySelector('.leaderboard-name').textContent).toBe(
      t('agent.0.name'),
    );
    expect(rows[1].querySelector('.leaderboard-bot-badge').textContent).toBe(
      t('ui.leaderboard.bot_badge'),
    );
    expect(rows[1].querySelector('.leaderboard-avatar-bot')?.getAttribute('src')).toBe(
      '/assets/icons/ui/city/city_robot.png',
    );
    expect(root.querySelector('.leaderboard-me').hidden).toBe(false);
    expect(root.querySelector('.leaderboard-me').textContent).toContain('#1');

    api.getLeaderboard.mockResolvedValue({
      status: 200,
      data: {
        sort: 'kills',
        total: 2,
        entries: [{ ...first, points: 4 }, { ...bot, points: 3 }],
        me: { ...first, points: 4 },
      },
    });
    root.querySelector('.leaderboard-tab[data-sort="kills"]').click();
    await settle();
    expect(api.getLeaderboard).toHaveBeenLastCalledWith('kills');
    expect(root.querySelector('.leaderboard-points').textContent).toBe(
      t('ui.leaderboard.points.kills', { rate: 4 }),
    );

    api.getLeaderboard.mockResolvedValue({
      status: 200,
      data: {
        sort: 'economy',
        total: 2,
        entries: [{ ...first, points: 500 }, { ...bot, points: 100 }],
        me: { ...first, points: 500 },
      },
    });
    root.querySelector('.leaderboard-tab[data-sort="economy"]').click();
    await settle();
    expect(api.getLeaderboard).toHaveBeenLastCalledWith('economy');
    expect(root.querySelector('.leaderboard-points').textContent).toBe(
      t('ui.leaderboard.points.economy', { n: '500' }),
    );
  });

  it('shows the AI bots fallback notice when the server has no players', async () => {
    const bot = entry({
      characterId: -3,
      isBot: true,
      nameKey: 'agent.1.name',
      name: 'agent.1.name',
      archetype: 'miner',
      rank: 1,
    });
    api.getLeaderboard.mockResolvedValue({
      status: 200,
      data: { sort: 'experience', total: 1, entries: [bot], me: null },
    });
    const root = document.getElementById('root');
    renderLeaderboard(root, {});
    await settle();
    expect(root.querySelector('.leaderboard-bots-note').textContent).toBe(
      t('ui.leaderboard.bots_only'),
    );
    expect(root.querySelector('.leaderboard-me').hidden).toBe(true);
    expect(root.querySelectorAll('.leaderboard-row.is-bot')).toHaveLength(1);
    expect(root.querySelector('.leaderboard-meta').textContent).toContain(
      t('ui.location.players.role.miner'),
    );
  });

  it('pins compact leaderboard layout and PvP timer UI hooks', () => {
    expect(CSS).toMatch(/body:has\(\.leaderboard-screen\) #screen-root[\s\S]*?padding: 0;[\s\S]*?border-image: none;/);
    expect(CSS).toMatch(/body:has\(\.leaderboard-screen\) \.right-rail,[\s\S]*?display: flex;/);
    expect(CSS).toMatch(/body \.leaderboard-list\.compact-window \{[\s\S]*?max-height: calc\(100vh - 200px\);/);
    expect(CSS).toMatch(/\.leaderboard-row \{[\s\S]*?grid-template-columns: 34px 30px minmax\(0, 1fr\) auto;/);

    const battleSource = readFileSync(
      path.join(ROOT, 'client/js/screens/battle-map.js'),
      'utf8',
    );
    expect(battleSource).toContain('battle-pvp-timer');
    expect(battleSource).toContain('roundDeadlineAt');
    expect(battleSource).toContain('postBattleTimeout');
    expect(battleSource).toContain("socket.send(JSON.stringify({ type: 'timeout' }))");
    expect(BATTLE_CSS).toMatch(/\.battle-pvp-timer \{[\s\S]*?position: absolute;[\s\S]*?pointer-events: none;/);
    expect(BATTLE_CSS).toMatch(/\.battle-pvp-timer\.is-low \{/);
    const apiSource = readFileSync(path.join(ROOT, 'client/js/api.js'), 'utf8');
    expect(apiSource).toContain('/timeout?lang=');
    expect(apiSource).toContain('/api/battle/');
    expect(apiSource).toContain('/api/leaderboard?sort=');
    const mainSource = readFileSync(path.join(ROOT, 'client/js/main.js'), 'utf8');
    expect(mainSource).toContain("screen === 'leaderboard'");
    expect(mainSource).toContain('leaderboard-toggle');
  });
});
