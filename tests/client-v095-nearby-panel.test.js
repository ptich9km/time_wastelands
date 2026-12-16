// @vitest-environment jsdom
// v0.95: compact location observation rows, role/opportunity hints and
// trader/miner trade modals for actors and agents.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getFactionState: vi.fn(),
  getLocation: vi.fn(),
  attackLocationActor: vi.fn(),
  attackWorldAgent: vi.fn(),
  joinBattle: vi.fn(),
  getAgentTrade: vi.fn(),
  buyAgentTrade: vi.fn(),
  sellAgentTrade: vi.fn(),
  getActorTrade: vi.fn(),
  buyActorTrade: vi.fn(),
  sellActorTrade: vi.fn(),
  setHomeCity: vi.fn(),
  patrolCity: vi.fn(),
}));

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import {
  NEARBY_REFRESH_MS,
  disposeNearbyPanel,
  renderNearbyPanel,
} from '../client/js/screens/nearby-panel.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));
const CSS = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function baseLoc(overrides = {}) {
  return {
    id: 'ash_road',
    nameKey: 'location.ash_road.name',
    type: 'road',
    dangerLevel: 10,
    connections: [],
    player: null,
    lanPlayers: [],
    activeBattles: [],
    activeControllerId: null,
    controllingFaction: null,
    ...overrides,
    actors: [
      {
        id: 55,
        nameKey: 'actor.name.1',
        factionId: 'neutral',
        factionNameKey: 'ui.faction.neutral',
        icon: '•',
        archetype: 'neutral',
        profession: 'trader',
        level: 4,
        hp: 60,
        hpMax: 60,
        isPlayer: false,
      },
      {
        id: 56,
        nameKey: 'actor.name.2',
        factionId: 'neutral',
        factionNameKey: 'ui.faction.neutral',
        icon: '•',
        archetype: 'neutral',
        profession: 'scavenger',
        level: 4,
        hp: 60,
        hpMax: 60,
        isPlayer: false,
      },
      {
        id: 57,
        nameKey: 'actor.name.3',
        factionId: 'neutral',
        factionNameKey: 'ui.faction.neutral',
        icon: '•',
        archetype: 'corsair',
        profession: 'mercenary',
        level: 5,
        hp: 70,
        hpMax: 70,
        isPlayer: false,
      },
      {
        id: 58,
        nameKey: 'actor.name.4',
        factionId: 'neutral',
        factionNameKey: 'ui.faction.neutral',
        icon: '•',
        archetype: 'neutral',
        profession: 'mercenary',
        level: 3,
        hp: 50,
        hpMax: 50,
        isPlayer: false,
      },
    ],
    agents: [
      {
        id: 101,
        nameKey: 'agent.0.name',
        factionId: 'neutral',
        factionNameKey: 'ui.faction.neutral',
        icon: '•',
        archetype: 'killer',
        profession: 'mercenary',
        level: 5,
        hp: 80,
        hpMax: 80,
        isPlayer: false,
        isLan: false,
        isAgent: true,
        advanced: false,
      },
      {
        id: 102,
        nameKey: 'agent.1.name',
        factionId: 'neutral',
        factionNameKey: 'ui.faction.neutral',
        icon: '•',
        archetype: 'producer',
        profession: 'scavenger',
        level: 3,
        hp: 70,
        hpMax: 70,
        isPlayer: false,
        isLan: false,
        isAgent: true,
        advanced: false,
      },
      {
        id: 103,
        nameKey: 'agent.2.name',
        factionId: 'neutral',
        factionNameKey: 'ui.faction.neutral',
        icon: '•',
        archetype: 'miner',
        profession: 'medic',
        level: 2,
        hp: 60,
        hpMax: 60,
        isPlayer: false,
        isLan: false,
        isAgent: true,
        advanced: false,
      },
    ],
    ...(overrides.actors ? {} : {}),
  };
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '<div id="root"></div>';
  api.getFactionState.mockResolvedValue({ status: 200, data: { factions: [] } });
});

afterEach(() => {
  disposeNearbyPanel();
  document.querySelectorAll('.trade-overlay').forEach((node) => {
    node.remove();
  });
  document.body.innerHTML = '';
});

describe('v0.95 compact nearby panel', () => {
  it('polls more often and renders dense one-line role rows with opportunity chips', async () => {
    expect(NEARBY_REFRESH_MS).toBe(3_000);
    const loc = baseLoc();
    await renderNearbyPanel(loc, { refreshMs: 0 });

    const rows = [...document.querySelectorAll('.nearby-row')];
    expect(rows).toHaveLength(7);
    for (const row of rows) {
      expect(row.querySelector('.nearby-line')).toBeTruthy();
      expect(row.querySelector('.nearby-name-text')).toBeTruthy();
    }
    const roleTexts = rows.map(
      (row) => row.querySelector('.nearby-role')?.textContent ?? '',
    );
    expect(roleTexts).toContain(t('ui.location.players.role.trader'));
    expect(roleTexts).toContain(t('ui.location.players.role.miner'));
    expect(roleTexts).toContain(t('ui.location.players.role.corsair'));
    expect(roleTexts).toContain(t('ui.location.players.role.raider'));

    const opportunities = [...document.querySelectorAll('.nearby-opportunity')];
    expect(opportunities.map((chip) => chip.dataset.opportunity)).toEqual([
      'fight',
      'trader',
      'miner',
    ]);
    expect(opportunities[0].textContent).toBe(
      t('ui.location.players.opportunity.fight', { n: 2 }),
    );
    expect(opportunities[0].getAttribute('title')).toBe(
      t('ui.location.role_hint.raider'),
    );
    expect(opportunities[1].textContent).toBe(
      t('ui.location.players.opportunity.trader', { n: 2 }),
    );
    expect(opportunities[2].textContent).toBe(
      t('ui.location.players.opportunity.miner', { n: 2 }),
    );

    const traderRow = rows.find((row) =>
      row.textContent.includes(t('actor.name.1')),
    );
    expect(traderRow.querySelector('.nearby-trade')).toBeTruthy();
    expect(traderRow.querySelector('.actor-attack')).toBeTruthy();
    expect(traderRow.dataset.tooltip).toContain(t('ui.location.role_hint.trader'));
    const raiderAgent = rows.find((row) =>
      row.textContent.includes(t('agent.0.name')),
    );
    expect(raiderAgent.querySelector('.nearby-trade')).toBeNull();
    expect(raiderAgent.querySelector('.actor-attack')).toBeTruthy();
    expect(raiderAgent.dataset.tooltip).toContain(t('ui.location.role_hint.raider'));
    const producerAgent = rows.find((row) =>
      row.textContent.includes(t('agent.1.name')),
    );
    expect(producerAgent.querySelector('.nearby-trade')).toBeTruthy();

    expect(CSS).toMatch(/\.nearby-list \{[\s\S]*?gap: 2px;[\s\S]*?max-height: min\(40vh, 320px\);/);
    expect(CSS).toMatch(/body \.nearby-panel \.nearby-row \{[\s\S]*?grid-template-columns: 20px minmax\(0, 1fr\) 18px auto;[\s\S]*?min-height: 24px;/);
    expect(CSS).toMatch(/\.nearby-role\.role-trader \{/);
    expect(CSS).toMatch(/\.nearby-opportunity\.opportunity-fight \{/);
  });

  it('opens an actor trader trade modal and buys ammo/medicine', async () => {
    const onCharacterUpdated = vi.fn();
    const onInventoryChanged = vi.fn();
    await renderNearbyPanel(baseLoc(), { refreshMs: 0, onCharacterUpdated, onInventoryChanged });
    const traderRow = [...document.querySelectorAll('.nearby-row')].find((row) =>
      row.textContent.includes(t('actor.name.1')),
    );
    api.getActorTrade.mockResolvedValue({
      status: 200,
      data: {
        actorId: 55,
        nameKey: 'actor.name.1',
        level: 4,
        mode: 'trader',
        role: 'trader',
        offers: [
          {
            itemId: 'medkit',
            nameKey: 'item.medkit.name',
            type: 'consumable',
            price: 45,
            qty: 3,
            canBuy: true,
          },
        ],
        sellItems: [],
      },
    });
    api.buyActorTrade.mockResolvedValue({
      status: 200,
      data: { character: { id: 1, money: 955 } },
    });
    traderRow.querySelector('.nearby-trade').click();
    await settle();
    await settle();

    expect(api.getActorTrade).toHaveBeenCalledWith(55);
    const dialog = document.querySelector('.trade-overlay .trade-dialog');
    expect(dialog).toBeTruthy();
    expect(dialog.querySelector('.trade-mode').textContent).toBe(
      t('ui.location.players.trade_mode.trader'),
    );
    expect(dialog.querySelectorAll('.trade-row')).toHaveLength(1);
    expect(dialog.querySelector('.trade-sell-row')).toBeNull();
    dialog.querySelector('.trade-buy').click();
    await settle();
    await settle();
    expect(api.buyActorTrade).toHaveBeenCalledWith(55, 'medkit');
    expect(onCharacterUpdated).toHaveBeenCalledWith({ id: 1, money: 955 });
    expect(onInventoryChanged).toHaveBeenCalledTimes(1);
  });

  it('lets a miner actor buy and sell resources with prices in the modal', async () => {
    const onCharacterUpdated = vi.fn();
    await renderNearbyPanel(baseLoc(), { refreshMs: 0, onCharacterUpdated });
    const minerRow = [...document.querySelectorAll('.nearby-row')].find((row) =>
      row.textContent.includes(t('actor.name.2')),
    );
    api.getActorTrade.mockResolvedValue({
      status: 200,
      data: {
        actorId: 56,
        nameKey: 'actor.name.2',
        level: 4,
        mode: 'miner',
        role: 'miner',
        offers: [
          {
            itemId: 'scrap_metal',
            nameKey: 'item.scrap_metal.name',
            type: 'misc',
            price: 6,
            qty: 4,
            canBuy: true,
          },
        ],
        sellItems: [
          {
            inventoryId: 7,
            itemId: 'scrap_metal',
            nameKey: 'item.scrap_metal.name',
            iconImage: '/assets/icons/loot/scrap_metal.png',
            qty: 2,
            price: 5,
          },
        ],
      },
    });
    api.sellActorTrade.mockResolvedValue({
      status: 200,
      data: { character: { id: 1, money: 5 }, price: 5 },
    });
    minerRow.querySelector('.nearby-trade').click();
    await settle();
    await settle();

    const dialog = document.querySelector('.trade-overlay .trade-dialog');
    expect(dialog.querySelector('.trade-mode').textContent).toBe(
      t('ui.location.players.trade_mode.miner'),
    );
    expect(dialog.querySelector('.trade-sell-title').textContent).toBe(
      t('ui.location.players.trade_sell_title'),
    );
    expect(dialog.querySelectorAll('.trade-sell-row')).toHaveLength(1);
    dialog.querySelector('.trade-sell-btn').click();
    await settle();
    await settle();
    expect(api.sellActorTrade).toHaveBeenCalledWith(56, 7, 1);
    expect(onCharacterUpdated).toHaveBeenCalledWith({ id: 1, money: 5 });
    expect(dialog.querySelector('.trade-message').textContent).toBe(
      t('ui.location.players.trade_sell_done', {
        name: t('item.scrap_metal.name'),
        n: 1,
        price: 5,
      }),
    );
  });

  it('uses the agent trade endpoints for agent traders and miners', async () => {
    await renderNearbyPanel(baseLoc(), { refreshMs: 0 });
    const producerRow = [...document.querySelectorAll('.nearby-row')].find((row) =>
      row.textContent.includes(t('agent.1.name')),
    );
    api.getAgentTrade.mockResolvedValue({
      status: 200,
      data: {
        agentId: 102,
        nameKey: 'agent.1.name',
        level: 3,
        mode: 'miner',
        role: 'miner',
        offers: [
          {
            itemId: 'scrap_metal',
            nameKey: 'item.scrap_metal.name',
            type: 'misc',
            price: 6,
            qty: 2,
            canBuy: true,
          },
        ],
        sellItems: [
          {
            inventoryId: 9,
            itemId: 'wood',
            nameKey: 'item.wood.name',
            qty: 1,
            price: 4,
          },
        ],
      },
    });
    api.sellAgentTrade.mockResolvedValue({
      status: 200,
      data: { character: { id: 1, money: 4 }, price: 4 },
    });
    producerRow.querySelector('.nearby-trade').click();
    await settle();
    await settle();
    expect(api.getAgentTrade).toHaveBeenCalledWith(102);
    const dialog = document.querySelector('.trade-overlay .trade-dialog');
    dialog.querySelector('.trade-sell-btn').click();
    await settle();
    await settle();
    expect(api.sellAgentTrade).toHaveBeenCalledWith(102, 9, 1);
  });
});
