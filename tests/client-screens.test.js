// @vitest-environment jsdom
// v0.3: first DOM tests for framework-free screens. They pin what the user
// sees (rendered text/state) and the click -> API -> re-render loop, without a
// real server. i18n uses the real RU dictionary so missing keys fail tests.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getDictionary: vi.fn(),
    getInventory: vi.fn(),
  getBlueprints: vi.fn(async () => ({ status: 200, data: { recipes: [] } })),
    getQuests: vi.fn(),
    getPerks: vi.fn(),
    takePerk: vi.fn(),
    getShop: vi.fn(),
    getShopLots: vi.fn(),
    getShopOrders: vi.fn(),
    createShopOrder: vi.fn(),
    cancelShopOrder: vi.fn(),
    getCharacter: vi.fn(),
    buyItem: vi.fn(),
    sellItem: vi.fn(),
    attackFactionNpc: vi.fn(),
    getCraft: vi.fn(),
    craftItem: vi.fn(),
    claimCraft: vi.fn(),
    upgradeItem: vi.fn(),
    getLocation: vi.fn(),
    joinBattle: vi.fn(),
    getNpc: vi.fn(),
    startQuest: vi.fn(),
    claimQuest: vi.fn(),
    trainRecipe: vi.fn(),
    getWorld: vi.fn(),
    getDungeonCurrent: vi.fn(),
    getDungeons: vi.fn(),
    getDungeonBattle: vi.fn(),
    getFeed: vi.fn(),
    getActivities: vi.fn(),
    joinActivity: vi.fn(),
    searchPoi: vi.fn(),
    getProfession: vi.fn(),
    chooseProfession: vi.fn(),
    changeProfession: vi.fn(),
    dungeonMove: vi.fn(),
    dungeonNext: vi.fn(),
    dungeonExit: vi.fn(),
    dungeonRetreat: vi.fn(),
    getFactionState: vi.fn(),
    getLabState: vi.fn(),
    buyLabBlueprint: vi.fn(),
    getTeleports: vi.fn(),
    teleport: vi.fn(),
    getCityReport: vi.fn(),
    unequipItem: vi.fn(),
    repairItem: vi.fn(),
    collectTerritoryIncome: vi.fn(),
    equipItem: vi.fn(),
    dropItem: vi.fn(),
    getBank: vi.fn(),
    depositBankItem: vi.fn(),
    withdrawBankItem: vi.fn(),
    useItem: vi.fn(),
    rest: vi.fn(),
    heal: vi.fn(),
  };
});

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { audio } from '../client/js/audio.js';
import { renderCharacter } from '../client/js/screens/character.js';
import { renderPerks } from '../client/js/screens/perks.js';
import { renderShop } from '../client/js/screens/shop.js';
import { renderInventory } from '../client/js/screens/inventory.js';
import { renderCraft } from '../client/js/screens/craft.js';
import { renderLocation } from '../client/js/screens/location.js';
import { buildSceneActivityStage } from '../client/js/screens/scene-activity.js';
import { renderBank } from '../client/js/screens/bank.js';
import { resetDungeonCatalog } from '../client/js/dungeon-catalog.js';
import { renderDungeon } from '../client/js/screens/dungeon.js';
import { renderFeed, disposeFeedScreen } from '../client/js/screens/feed.js';
import { renderWorldPanel, disposeWorldPanel } from '../client/js/screens/world-panel.js';
import { disposeNearbyPanel, renderNearbyPanel } from '../client/js/screens/nearby-panel.js';
import { resetRightRail } from '../client/js/screens/right-rail.js';
import { showTravelEncounter } from '../client/js/screens/travel-encounter.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data', 'i18n', 'ru.json'), 'utf8'));

let root = null;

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
  api.getActivities.mockResolvedValue({ status: 200, data: { activities: [] } });
  api.getQuests.mockResolvedValue({
    status: 200,
    data: { available: [], active: [], completed: [] },
  });
  api.getFactionState.mockResolvedValue({
    status: 200,
    data: { membership: null, factions: [], reputationMax: 100 },
  });
  api.getLabState.mockResolvedValue({
    status: 200,
    data: { money: 0, guilds: [], blueprints: [] },
  });
  api.getShopOrders.mockResolvedValue({ status: 200, data: { orders: [] } });
  api.getTeleports.mockResolvedValue({ status: 200, data: { routes: [] } });
  api.getShopLots.mockResolvedValue({ status: 200, data: { lots: [] } });
  resetDungeonCatalog();
  document.body.innerHTML = '<section id="root"></section>';
  root = document.getElementById('root');
});

afterEach(() => {
  disposeNearbyPanel();
  document.body.innerHTML = '';
});

const CHARACTER = {
  name: 'Test Runner',
  level: 2,
  xp: 100,
  money: 50,
  location_id: 'zarya',
  hp_current: 40,
  hp_max: 65,
  ap_max: 21,
  str: 3,
  agi: 3,
  int: 3,
  end: 3,
  per: 0,
  intel: 0,
  profession: null,
  perk_points: 2,
  skills: [],
};

function inventoryResponse() {
  return {
    status: 200,
    data: {
      equipped: {
        weapon: { inventoryId: 7 },
        head: null,
        torso: null,
        jacket: null,
        legs: null,
        boots: null,
      },
      items: [
        {
          inventoryId: 7,
          item: { id: 'rusty_pipe', nameKey: 'item.rusty_pipe.name', icon: '🔧' },
        },
      ],
    },
  };
}

describe('character screen', () => {
  it('shows stat descriptions and spend buttons when points are available', () => {
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    renderCharacter(root, { ...CHARACTER, stat_points: 5 }, { onOpenMap: vi.fn() });
    expect(root.textContent).toContain(t('ui.stat.str.desc'));
    expect(root.textContent).toContain(t('ui.character.stat_points', { n: 5 }));
    expect(root.querySelectorAll('.stat-add')).toHaveLength(6);
  });

  it('opens on equipment and switches tabs with aria state', () => {
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    const onStateChange = vi.fn();
    renderCharacter(root, CHARACTER, { onStateChange });

    expect(root.querySelector('[data-tab-panel="equipment"]').hidden).toBe(false);
    expect(root.querySelector('[data-tab-panel="overview"]').hidden).toBe(true);
    expect(root.querySelector('[data-char-tab="equipment"]').getAttribute('aria-selected'))
      .toBe('true');

    root.querySelector('[data-char-tab="overview"]').click();
    expect(root.querySelector('[data-tab-panel="overview"]').hidden).toBe(false);
    expect(root.querySelector('[data-tab-panel="equipment"]').hidden).toBe(true);
    expect(root.querySelector('.char-sheet-head')).toBeNull();
    expect(onStateChange).toHaveBeenCalledWith({ tab: 'overview' });

    // v0.37: the separate inventory tab is gone; the gear tab owns both the
    // paper doll and the item grid.
    expect(root.querySelector('[data-char-tab="inventory"]')).toBeNull();
    expect(
      root.querySelector('[data-tab-panel="equipment"] .char-equipment'),
    ).toBeTruthy();
    expect(
      root.querySelector('[data-tab-panel="equipment"] .char-inventory'),
    ).toBeTruthy();
    expect(root.querySelector('.char-sheet-head')).toBeNull();
  });

  it('renders stats, tabs and async equipment/quest counter', async () => {
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [{}, {}] } });

    renderCharacter(root, CHARACTER, {});
    expect(root.textContent).toContain('Test Runner');
    expect(root.textContent).toContain(t('ui.character.level', { level: 2 }));
    expect(root.textContent).toContain(t('ui.character.money', { money: 50 }));
    expect(root.textContent).toContain(t('ui.character.perk_points', { n: 2 }));
    expect(root.querySelector('.hp-bar-fill').style.width).toBe('62%');
    expect(root.querySelector('.char-top .char-vitals')).toBeTruthy();
    expect(root.querySelector('.char-top .char-stats')).toBeTruthy();
    // v0.97: faction/lobby live in the top nav and Perks is a character tab.
    expect(root.querySelector('.char-controls')).toBeNull();
    expect(root.querySelector('[data-char-tab="perks"]')).toBeTruthy();
    const tabs = root.querySelector('.char-tabs');
    const equipment = root.querySelector('.char-equipment');
    expect(tabs).toBeTruthy();
    expect(
      tabs.compareDocumentPosition(equipment) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(root.querySelector('.char-inventory .inventory-embedded')).toBeTruthy();

    await settle();
    expect(root.querySelector('.char-equipment').textContent).toContain(
      t('item.rusty_pipe.name'),
    );
    // Eight fixed slots: weapon, head, torso, jacket, legs, boots, backpack,
    // plus the army-tag currency slot.
    expect(root.querySelectorAll('.char-equipment .equip-slot')).toHaveLength(8);
    const counter = root.querySelector('.char-quests-counter');
    expect(counter.hidden).toBe(false);
    expect(counter.textContent).toContain('2');
  });

  it('shows the out-of-battle regeneration rate and Restoration bonus', async () => {
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    renderCharacter(
      root,
      {
        ...CHARACTER,
        regen: { perMinute: 30, multiplier: 1.5, lastAt: null },
      },
      {},
    );

    expect(root.textContent).toContain(
      t('ui.character.regen', { hp: 30 }),
    );
    expect(root.textContent).toContain(
      t('ui.character.regen_bonus', { mult: 1.5 }),
    );
  });

  it('renders skill training as a cap bar with points and effect (v0.5-fix)', async () => {
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });

    renderCharacter(
      root,
      {
        ...CHARACTER,
        skills: [
          {
            skillType: 'weapon_medium',
            value: 5,
            uses: 1,
            cap: 10,
            percent: 50,
            need: 2,
            maxed: false,
            bonus: 5,
            damageBonus: 0.05,
          },
          {
            skillType: 'armor',
            value: 20,
            uses: 3,
            cap: 40,
            percent: 50,
            need: 6,
            maxed: false,
            bonus: 10,
          },
          {
            skillType: 'medicine',
            value: 10,
            uses: 0,
            cap: 10,
            percent: 100,
            need: 0,
            maxed: true,
            bonus: 2,
          },
        ],
      },
      {},
    );
    await settle();

    const rows = root.querySelectorAll('.char-skills .skill-row');
    expect(rows).toHaveLength(3);
    // Skills live in the free right half of the equipment tab, not a third tab.
    expect(root.querySelector('[data-tab-panel="equipment"] .char-skills')).toBeTruthy();
    expect(root.querySelector('[data-tab-panel="skills"]')).toBeNull();
    expect(root.querySelector('.char-skills .skill-hint').textContent).toBe(
      t('ui.skills.cap_hint'),
    );

    const medium = rows[0];
    expect(medium.textContent).toContain(
      t('ui.skill.points', { value: 5, cap: 10, percent: 50 }),
    );
    expect(medium.textContent).toContain(
      t('ui.skill.uses.weapon', { uses: 1, need: 2 }),
    );
    expect(medium.textContent).toContain(t('ui.skill.bonus.weapon', { bonus: 5 }));
    expect(medium.textContent).toContain(t('ui.skill.bonus.damage', { damage: 5 }));
    expect(medium.querySelector('.skill-fill').style.width).toBe('50%');

    expect(rows[1].textContent).toContain(t('ui.skill.bonus.armor', { bonus: 10 }));
    expect(rows[2].textContent).toContain(t('ui.skill.max'));
    expect(rows[2].querySelector('.skill-fill').style.width).toBe('100%');
  });

  it('shows a blue psi bar for a Psionik character', () => {
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    renderCharacter(
      root,
      {
        ...CHARACTER,
        level: 6,
        profession: 'psionik',
        psi_awakened: true,
        psi_current: 60,
        psi_max: 126,
      },
      {},
    );

    const bar = root.querySelector('.char-vitals .psi-bar');
    expect(bar).toBeTruthy();
    expect(bar.querySelector('.psi-bar-fill').style.width).toBe('48%');
    expect(bar.textContent).toContain(
      t('ui.character.psi', { cur: 60, max: 126 }),
    );
  });

  it('hides the psi bar for a character without psi access', () => {
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    renderCharacter(root, CHARACTER, {});
    expect(root.querySelector('.psi-bar')).toBeNull();
  });

  it('shows the joined faction and its reputation under the profession', async () => {
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    api.getFactionState.mockResolvedValue({
      status: 200,
      data: {
        membership: 'soviet',
        factions: [
          {
            id: 'soviet',
            nameKey: 'faction.soviet.name',
            icon: '☭',
            reputation: 85,
          },
        ],
        reputationMax: 100,
      },
    });

    renderCharacter(
      root,
      { ...CHARACTER, profession: 'stalker', faction_id: 'soviet' },
      {},
    );
    await settle();

    const line = root.querySelector('.char-faction');
    expect(line.textContent).toBe(
      t('ui.character.faction_reputation', {
        faction: `☭ ${t('faction.soviet.name')}`,
        rep: 85,
        max: 100,
      }),
    );
    expect(line.classList.contains('muted')).toBe(false);
  });

  it('keeps the equipment panel empty when inventory is unavailable', async () => {
    api.getInventory.mockResolvedValue({ status: 500, data: null });
    api.getQuests.mockResolvedValue({ status: 500, data: null });

    renderCharacter(root, CHARACTER, { onOpenMap: vi.fn() });
    await settle();
    expect(root.querySelector('.char-equipment').children).toHaveLength(0);
    expect(root.querySelector('.char-quests-counter').hidden).toBe(true);
  });

  it('renders the paper doll with per-zone armor totals and hover details', async () => {
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: {
          weapon: { inventoryId: 7 },
          head: { inventoryId: 8 },
          torso: { inventoryId: 9 },
          jacket: null,
          legs: null,
          boots: null,
        },
        items: [
          {
            inventoryId: 7,
            item: { id: 'rusty_pipe', nameKey: 'item.rusty_pipe.name', icon: '🔧' },
          },
          {
            inventoryId: 8,
            equippedSlot: 'head',
            condition: { current: 80, max: 80, base: 80, accuracy: 0, magazine: 0, range: 0 },
            item: {
              id: 'welder_mask',
              type: 'armor',
              level: 2,
              nameKey: 'item.welder_mask.name',
              descriptionKey: 'item.welder_mask.desc',
              icon: '🥽',
              price: 120,
              armor: { head: 4, torso: 0, arms: 0, legs: 0 },
            },
          },
          {
            inventoryId: 9,
            equippedSlot: 'torso',
            condition: { current: 110, max: 110, base: 110, accuracy: 0, magazine: 0, range: 0 },
            item: {
              id: 'army_vest',
              type: 'armor',
              level: 3,
              nameKey: 'item.army_vest.name',
              descriptionKey: 'item.army_vest.desc',
              icon: '🦺',
              price: 280,
              armor: { head: 0, torso: 7, arms: 2, legs: 0 },
            },
          },
        ],
      },
    });
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });

    renderCharacter(root, CHARACTER, { onOpenMap: vi.fn() });
    await settle();

    expect(root.querySelectorAll('.char-doll .char-doll-slot')).toHaveLength(8);
    const figure = root.querySelector('.char-doll-figure');
    expect(figure.getAttribute('src')).toContain('/assets/player/');
    const totals = [...root.querySelectorAll('.char-doll-total-row')]
      .map((row) => row.textContent);
    expect(totals).toEqual([
      `${t('ui.battle.zone.head')}4`,
      `${t('ui.battle.zone.torso')}7`,
      `${t('ui.battle.zone.arms')}2`,
      `${t('ui.battle.zone.legs')}0`,
    ]);
    const helmet = [...root.querySelectorAll('.char-doll-slot')].find(
      (slot) => slot.textContent.includes(t('item.welder_mask.name')),
    );
    const helmetTip = document.createElement('div');
    helmetTip.innerHTML = helmet.dataset.tooltipHtml;
    const headBlock = helmetTip.querySelector('.armor-stat-block');
    expect(headBlock).not.toBeNull();
    expect(headBlock.getAttribute('aria-label')).toBe(t('ui.item.armor_stats'));
    expect(helmetTip.querySelector('.armor-stat-row--physical')).not.toBeNull();
    expect(
      [...helmetTip.querySelectorAll('.armor-stat-row--physical .armor-stat-value')].map(
        (node) => node.textContent,
      ),
    ).toEqual(['4', '0', '0', '0']);
    expect(
      helmetTip.querySelector('.armor-stat-zone-icon[src="/assets/icons/ui/stats/head.png"]'),
    ).not.toBeNull();
    expect(helmet.dataset.tooltipHtml).toContain(
      t('ui.inventory.detail.price', { price: 120 }),
    );
    expect(helmet.dataset.tooltipHtml).toContain(t('ui.character.doll.open_hint'));
  });

  // v1.78: worn gear used to be unrepairable from the sheet — the slot click
  // stripped it off (and that needs a free backpack cell) and the grid never
  // listed it. The slot now opens the instance card instead.
  it('opens the worn item card from a doll slot and repairs it there', async () => {
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: {
          weapon: null,
          head: null,
          torso: { inventoryId: 9 },
          jacket: null,
          legs: null,
          boots: null,
        },
        items: [
          {
            inventoryId: 9,
            itemId: 'army_vest',
            qty: 1,
            equippedSlot: 'torso',
            boundTo: 'Лёша',
            condition: {
              current: 40, max: 110, base: 110, accuracy: 0, magazine: 0, range: 0, damage: 0,
            },
            item: {
              id: 'army_vest',
              type: 'armor',
              level: 3,
              slot: 'torso',
              nameKey: 'item.army_vest.name',
              descriptionKey: 'item.army_vest.desc',
              icon: '🦺',
              price: 280,
              armor: { head: 0, torso: 7, arms: 2, legs: 0 },
            },
          },
        ],
        workshop: { available: true, canDismantle: true, repairResources: [] },
        character: { ...CHARACTER, money: 1000 },
        capacity: { usedCells: 0, maxCells: 5, usedWeight: 0, maxWeight: 20 },
      },
    });
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    api.getCharacter.mockResolvedValue({ status: 200, data: { character: CHARACTER } });
    api.repairItem.mockResolvedValue({ status: 200, data: { inventory: [], equipped: {} } });
    renderCharacter(root, CHARACTER, {});
    await settle();
    await settle();

    root.querySelector('.char-doll-slot[data-slot="torso"]').click();
    await settle();

    // The piece stays worn: no unequip request, and no second card in the bag.
    expect(api.unequipItem).not.toHaveBeenCalled();
    expect(root.querySelector('.inv-item[data-inventory-id="9"]')).toBeNull();

    const detail = root.querySelector('.inv-detail');
    expect(detail.textContent).toContain(t('item.army_vest.name'));
    expect(detail.textContent).toContain(t('ui.inventory.detail.bound_to', { name: 'Лёша' }));
    const repair = [...detail.querySelectorAll('.clean-btn')].find(
      (button) => button.textContent === t('ui.inventory.button.repair'),
    );
    expect(repair).toBeTruthy();
    expect(repair.disabled).toBe(false);
    repair.click();
    await settle();
    expect(api.repairItem).toHaveBeenCalledWith(9);
    expect(
      [...detail.querySelectorAll('.clean-btn')].some(
        (button) => button.textContent === t('ui.inventory.button.unequip'),
      ),
    ).toBe(true);
  });

  // v1.83: territory income is banked unclaimed and only the button moves it.
  it('collects unclaimed territory income through the character sheet', async () => {
    const withPending = {
      ...CHARACTER,
      territory: {
        captures: [
          {
            locationId: 'billy_bounce_mine',
            nameKey: 'location.billy_bounce_mine.name',
            danger: 30,
            incomePerDay: 70,
            capturedAt: '2026-12-20T20:31:09.671Z',
            active: true,
          },
        ],
        totalPerDay: 70,
        pending: 210,
        notice: 0,
      },
    };
    const collected = {
      ...withPending,
      money: 1210,
      territory: { ...withPending.territory, pending: 0, notice: 210 },
    };
    api.getCharacter.mockResolvedValue({ status: 200, data: { character: withPending } });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    api.collectTerritoryIncome.mockResolvedValue({
      status: 200,
      data: { character: collected, collected: 210, territory: collected.territory },
    });
    renderCharacter(root, withPending, { onCharacterUpdated: vi.fn() });
    await settle();

    expect(root.querySelector('.char-territory')?.textContent).toContain('210');
    const button = /** @type {HTMLButtonElement | null} */ (
      root.querySelector('.char-territory-collect')
    );
    expect(button, root.querySelector('.char-territory')?.textContent).toBeTruthy();

    api.getCharacter.mockResolvedValue({ status: 200, data: { character: collected } });
    button.click();
    await settle();
    await settle();

    expect(api.collectTerritoryIncome).toHaveBeenCalledTimes(1);
    // After the collect the bucket is empty, so the button is gone and the
    // sheet reports what arrived.
    expect(root.querySelector('.char-territory-collect')).toBeNull();
    expect(root.querySelector('.char-territory')?.textContent).toContain('+210');
  });

  it('does not duplicate the top-nav shortcuts on the character sheet', () => {
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    const onLocation = vi.fn();
    const onOpenMap = vi.fn();
    const onOpenQuests = vi.fn();
    renderCharacter(root, CHARACTER, { onLocation, onOpenMap, onOpenQuests });
    expect(root.querySelector('.char-controls')).toBeNull();
    const labels = [...root.querySelectorAll('.char-tab')].map((entry) => entry.textContent.trim());
    expect(labels).toContain(t('ui.character.tab.overview'));
    expect(labels).toContain(t('ui.character.tab.equipment'));
    expect(labels).toContain(t('ui.character.tab.perks'));
    expect(labels).toContain(t('ui.character.tab.achievements'));
    expect(root.textContent).not.toContain(t('ui.location.button.faction'));
    expect(root.textContent).not.toContain(t('ui.lobby.button.open'));
    expect(onLocation).not.toHaveBeenCalled();
    expect(onOpenMap).not.toHaveBeenCalled();
    expect(onOpenQuests).not.toHaveBeenCalled();
  });

  it('refreshes set bonuses after equipping a piece', async () => {
    const response = inventoryResponse();
    response.data.items.push({
      inventoryId: 20,
      equippedSlot: null,
      quality: 'common',
      item: {
        id: 'scarecrow_hood',
        nameKey: 'item.scarecrow_hood.name',
        descriptionKey: 'item.scarecrow_hood.desc',
        type: 'armor',
        slot: 'head',
        setId: 'scarecrow',
        armor: { head: 5, torso: 0, arms: 0, legs: 0 },
        requirements: {},
        rarity: 'common',
        price: 10,
        icon: '🎩',
      },
    });
    response.data.armorSets = {
      tiers: {
        light: [
          { pieces: 3, type: 'ap', value: 1 },
          { pieces: 4, type: 'dodge', value: 10 },
          { pieces: 5, type: 'stat', value: 1 },
        ],
        medium: [],
        heavy: [],
      },
      sets: [
        {
          id: 'scarecrow',
          nameKey: 'armor_set.scarecrow.name',
          level: 1,
          weightClass: 'light',
          stat: 'agi',
          items: ['scarecrow_hood'],
        },
      ],
    };
    api.getInventory.mockResolvedValue(response);
    api.equipItem.mockResolvedValue({
      status: 200,
      data: { inventory: response.data.items, equipped: { ...response.data.equipped, head: { inventoryId: 20 } } },
    });
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: {
        character: {
          ...CHARACTER,
          setBonuses: {
            active: [
              {
                id: 'scarecrow',
                nameKey: 'armor_set.scarecrow.name',
                quality: 'common',
                weightClass: 'light',
                pieces: 5,
                tiers: [
                  { pieces: 3, type: 'ap', value: 1 },
                  { pieces: 4, type: 'dodge', value: 10 },
                  { pieces: 5, type: 'stat', stat: 'agi', value: 1 },
                ],
              },
            ],
            stats: { agi: 1 },
            armorFlat: 0,
            poisonResist: 0,
            hpFlat: 0,
            apFlat: 1,
            dodgeFlat: 10,
          },
        },
      },
    });

    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    const onCharacterUpdated = vi.fn();
    renderCharacter(root, CHARACTER, {
      onOpenMap: vi.fn(),
      onCharacterUpdated,
    });
    await settle();
    await settle();
    const hoodCard = [...root.querySelectorAll('.inv-item')].find((card) =>
      card.textContent.includes(t('item.scarecrow_hood.name')),
    );
    expect(hoodCard).toBeTruthy();
    hoodCard.click();
    // v0.41: the detail no longer has an «Надеть» button; a double-click on
    // the grid card equips it.
    expect(
      [...root.querySelectorAll('button')].some(
        (button) => button.textContent === t('ui.inventory.button.equip'),
      ),
    ).toBe(false);
    hoodCard.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await settle();
    await settle();

    expect(api.equipItem).toHaveBeenCalledWith(20);

    expect(api.getCharacter).toHaveBeenCalled();
    expect(onCharacterUpdated).toHaveBeenCalled();
    expect(root.querySelector('.char-set-bonus')).toBeNull();
  });
});

describe('inventory filters', () => {
  function inventoryFilterResponse() {
    return {
      status: 200,
      data: {
        equipped: {
          weapon: null,
          head: null,
          torso: null,
          jacket: null,
          legs: null,
          boots: null,
        },
        items: [
          {
            inventoryId: 1,
            qty: 1,
            equippedSlot: null,
            item: {
              id: 'army_vest',
              type: 'armor',
              level: 3,
              nameKey: 'item.army_vest.name',
              descriptionKey: 'item.army_vest.desc',
              rarity: 'uncommon',
              icon: '🦺',
              price: 280,
              armor: { head: 0, torso: 7, arms: 2, legs: 0 },
            },
          },
          {
            inventoryId: 2,
            qty: 1,
            equippedSlot: null,
            item: {
              id: 'ak47',
              type: 'weapon',
              nameKey: 'item.ak47.name',
              rarity: 'rare',
              icon: '🔫',
            },
          },
          {
            inventoryId: 3,
            qty: 1,
            rounds: 0,
            equippedSlot: null,
            item: {
              id: 'ammo_medium',
              type: 'ammo',
              charges: 30,
              nameKey: 'item.ammo_medium.name',
              rarity: 'common',
              icon: '📦',
            },
          },
          {
            inventoryId: 4,
            qty: 3,
            equippedSlot: null,
            item: {
              id: 'medkit',
              type: 'consumable',
              nameKey: 'item.medkit.name',
              rarity: 'common',
              icon: '💊',
            },
          },
        ],
        capacity: { usedSlots: 4, maxSlots: 40 },
        workshop: { available: true },
      },
    };
  }

  it('hides equipped items from the inventory grid', async () => {
    const response = inventoryFilterResponse();
    response.data.items[0].equippedSlot = 'weapon';
    api.getInventory.mockResolvedValue(response);
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();
    // The worn instance rides in the payload (the equipment slots draw it from
    // there) but must never appear as a second card in the backpack grid.
    expect(response.data.items[0].inventoryId).toBe(1);
    expect(root.querySelectorAll('.inv-item')).toHaveLength(3);
    expect(root.querySelector('.inv-item[data-inventory-id="1"]')).toBeNull();
  });

  it('separates tagged launchers from ordinary weapons', async () => {
    const response = inventoryFilterResponse();
    response.data.items.push({
      inventoryId: 5,
      qty: 1,
      equippedSlot: null,
      item: {
        id: 'rpg32',
        type: 'weapon',
        tags: ['launcher'],
        nameKey: 'item.rpg32.name',
        icon: '🚀',
      },
    });
    api.getInventory.mockResolvedValue(response);
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();
    expect(root.querySelectorAll('.inv-item')).toHaveLength(5);

    const launcherFilter = [...root.querySelectorAll('.item-filter-btn')].find(
      (btn) => btn.textContent === t('ui.filter.launcher'),
    );
    expect(launcherFilter).toBeTruthy();
    launcherFilter.click();
    await settle();
    expect(root.querySelectorAll('.inv-item')).toHaveLength(1);
    expect(root.querySelector('.inv-item').textContent).toContain(
      t('item.rpg32.name'),
    );
  });

  it('gives every inventory cell a large icon frame and a hover tooltip', async () => {
    api.getInventory.mockResolvedValue(inventoryFilterResponse());
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const card = [...root.querySelectorAll('.inv-item')].find((entry) =>
      entry.textContent.includes(t('item.army_vest.name')),
    );
    expect(card).toBeTruthy();
    expect(card.querySelector('.inv-item-icon-wrap')).toBeTruthy();
    expect(card.dataset.itemTooltip).toContain(t('item.army_vest.name'));
    expect(card.dataset.itemTooltip).toContain(
      t('ui.inventory.detail.price', { price: 280 }),
    );
  });

  it('opens the first visible item description instead of leaving an empty frame', async () => {
    api.getInventory.mockResolvedValue(inventoryFilterResponse());
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const detail = root.querySelector('.inv-detail');
    expect(detail.textContent).toContain(t('item.army_vest.name'));
    expect(detail.querySelector('h3')).toBeTruthy();

    // v0.44: the detail no longer carries a close button.
    const close = [...detail.querySelectorAll('button')].find(
      (btn) => btn.textContent === t('ui.inventory.button.close'),
    );
    expect(close).toBeUndefined();
  });

  it('previews 3/4/5 set tiers in the inventory detail', async () => {
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: { weapon: null, head: null, torso: null, jacket: null, legs: null, boots: null },
        items: [
          {
            inventoryId: 1,
            equippedSlot: null,
            quality: 'common',
            item: {
              id: 'scarecrow_hood',
              nameKey: 'item.scarecrow_hood.name',
              descriptionKey: 'item.scarecrow_hood.desc',
              type: 'armor',
              slot: 'head',
              setId: 'scarecrow',
              armor: { head: 5, torso: 0, arms: 0, legs: 0 },
              requirements: {},
              rarity: 'common',
              price: 10,
              icon: '🎩',
            },
          },
        ],
        armorSets: {
          tiers: {
            light: [
              { pieces: 3, type: 'ap', value: 1 },
              { pieces: 4, type: 'dodge', value: 10 },
              { pieces: 5, type: 'stat', value: 1 },
            ],
            medium: [],
            heavy: [],
          },
          sets: [
            {
              id: 'scarecrow',
              nameKey: 'armor_set.scarecrow.name',
              level: 1,
              weightClass: 'light',
              stat: 'agi',
              items: ['scarecrow_hood'],
            },
          ],
        },
      },
    });
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const tiers = [...root.querySelectorAll('.inv-detail-set-tier')].map(
      (node) => node.textContent,
    );
    expect(tiers).toHaveLength(4);
    expect(tiers[0]).toContain('0/1');
    expect(tiers[1]).toContain('+1');
    expect(tiers[2]).toContain('+10');
    expect(tiers[3]).toContain(t('ui.stat.agi'));
    // With zero pieces equipped every tier is inactive (red).
    expect(root.querySelectorAll('.inv-detail-set-tier.set-tier-inactive')).toHaveLength(3);
    expect(root.querySelectorAll('.inv-detail-set-tier.set-tier-active')).toHaveLength(0);
  });

  it('marks active set tiers green and inactive tiers red in detail and tooltips', async () => {
    const setItem = (inventoryId, slot, equippedSlot) => ({
      inventoryId,
      equippedSlot,
      quality: 'common',
      item: {
        id: `scarecrow_${slot}`,
        nameKey: 'item.scarecrow_hood.name',
        descriptionKey: 'item.scarecrow_hood.desc',
        type: 'armor',
        slot,
        setId: 'scarecrow',
        armor: { head: 5, torso: 0, arms: 0, legs: 0 },
        requirements: {},
        rarity: 'common',
        price: 10,
        icon: '🎩',
      },
    });
    const response = {
      status: 200,
      data: {
        equipped: {
          head: { inventoryId: 1 },
          torso: { inventoryId: 2 },
          jacket: { inventoryId: 3 },
          legs: { inventoryId: 4 },
        },
        items: [
          setItem(1, 'head', 'head'),
          setItem(2, 'torso', 'torso'),
          setItem(3, 'jacket', 'jacket'),
          setItem(4, 'legs', 'legs'),
          setItem(5, 'boots', null),
        ],
        armorSets: {
          tiers: {
            light: [
              { pieces: 3, type: 'ap', value: 1 },
              { pieces: 4, type: 'dodge', value: 10 },
              { pieces: 5, type: 'stat', value: 1 },
            ],
            medium: [],
            heavy: [],
          },
          sets: [
            {
              id: 'scarecrow',
              nameKey: 'armor_set.scarecrow.name',
              level: 1,
              weightClass: 'light',
              stat: 'agi',
              items: ['p1', 'p2', 'p3', 'p4', 'p5'],
            },
          ],
        },
      },
    };
    api.getInventory.mockResolvedValue(response);
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const tiers = [...root.querySelectorAll('.inv-detail-set-tier')];
    expect(tiers).toHaveLength(4);
    expect(tiers[0].textContent).toContain('4/5');
    expect(tiers[0].classList.contains('set-tier-summary')).toBe(true);
    expect(tiers[1].classList.contains('set-tier-active')).toBe(true);
    expect(tiers[2].classList.contains('set-tier-active')).toBe(true);
    expect(tiers[3].classList.contains('set-tier-inactive')).toBe(true);

    const card = root.querySelector('.inv-item[data-inventory-id="5"]');
    expect(card).toBeTruthy();
    expect(card.dataset.itemTooltip).toContain('tooltip-set set-tier-active');
    expect(card.dataset.itemTooltip.match(/tooltip-set set-tier-active/g)).toHaveLength(2);
    expect(card.dataset.itemTooltip).toContain('tooltip-set set-tier-inactive');

    // The paper-doll tooltip uses the same active/inactive classes.
    api.getCharacter.mockResolvedValue({ status: 200, data: { character: CHARACTER } });
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    renderCharacter(root, CHARACTER, {});
    await settle();
    await settle();
    const headSlot = root.querySelector('.char-doll-slot[data-slot="head"]');
    expect(headSlot).toBeTruthy();
    expect(headSlot.dataset.tooltipHtml).toContain('tooltip-set set-tier-active');
    expect(headSlot.dataset.tooltipHtml).toContain('tooltip-set set-tier-inactive');
    expect(headSlot.dataset.tooltipHtml.match(/tooltip-set set-tier-active/g)).toHaveLength(2);

    const css = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
    expect(css).toMatch(/\.inv-detail-set-tier\.set-tier-active \{[\s\S]*?color: #8fd18b;/);
    expect(css).toMatch(/\.inv-detail-set-tier\.set-tier-inactive \{[\s\S]*?color: #e08f84;/);
    expect(css).toMatch(/\.char-stat-tooltip \.tooltip-set\.set-tier-inactive \{[\s\S]*?color: #e08f84;/);
  });

  it('defaults to all and filters armor, weapons, ammo and items', async () => {
    api.getInventory.mockResolvedValue(inventoryFilterResponse());
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    expect(root.querySelectorAll('.inv-item')).toHaveLength(4);
    const active = root.querySelector('.item-filter-btn.active');
    expect(active.textContent).toBe(t('ui.filter.all'));

    const click = (label) => {
      const btn = [...root.querySelectorAll('.item-filter-btn')].find(
        (node) => node.textContent === label,
      );
      btn.click();
    };

    click(t('ui.filter.armor'));
    expect(root.querySelectorAll('.inv-item')).toHaveLength(1);
    expect(root.textContent).toContain(t('item.army_vest.name'));
    root.querySelector('.inv-item').click();
    const detail = root.querySelector('.inv-detail').textContent;
    expect(detail).toContain(t('ui.inventory.detail.armor_level', { level: 3 }));
    expect(detail).toContain(t('ui.inventory.detail.price', { price: 280 }));
    expect(detail).not.toContain('0/7/2/0');
    expect(detail).not.toContain(t('ui.item.armor_coverage', {
      head: 0, torso: 7, arms: 2, legs: 0,
    }));
    const armorBlock = root.querySelector('.inv-detail-armor .armor-stat-block');
    expect(armorBlock).not.toBeNull();
    expect(
      [...armorBlock.querySelectorAll('.armor-stat-row--physical .armor-stat-value')].map(
        (node) => node.textContent,
      ),
    ).toEqual(['0', '7', '2', '0']);
    expect(
      armorBlock.querySelector('.armor-stat-zone-icon[src="/assets/icons/ui/stats/torso.png"]'),
    ).not.toBeNull();

    click(t('ui.filter.weapon'));
    expect(root.querySelectorAll('.inv-item')).toHaveLength(1);
    expect(root.textContent).toContain(t('item.ak47.name'));

    click(t('ui.filter.ammo'));
    expect(root.querySelectorAll('.inv-item')).toHaveLength(1);
    expect(root.textContent).toContain(t('item.ammo_medium.name'));

    click(t('ui.filter.items'));
    expect(root.querySelectorAll('.inv-item')).toHaveLength(1);
    expect(root.textContent).toContain(t('item.medkit.name'));

    click(t('ui.filter.all'));
    expect(root.querySelectorAll('.inv-item')).toHaveLength(4);
  });

  it('includes thrown weapons in the ammunition filter', async () => {
    const response = inventoryFilterResponse();
    response.data.items.push({
      inventoryId: 6,
      qty: 2,
      equippedSlot: null,
      item: {
        id: 'grenade_f1',
        type: 'throwable',
        nameKey: 'item.grenade_f1.name',
        rarity: 'common',
        icon: '💣',
      },
    });
    api.getInventory.mockResolvedValue(response);
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const ammo = [...root.querySelectorAll('.item-filter-btn')].find(
      (btn) => btn.textContent === t('ui.filter.ammo'),
    );
    ammo.click();
    await settle();
    expect(root.querySelectorAll('.inv-item')).toHaveLength(2);
    expect(root.textContent).toContain(t('item.ammo_medium.name'));
    expect(root.textContent).toContain(t('item.grenade_f1.name'));
  });

  it('marks upgraded instance stats in green and shows the delta', async () => {
    const weapon = {
      id: 'type54',
      type: 'weapon',
      nameKey: 'item.type54.name',
      descriptionKey: 'item.type54.desc',
      icon: '🔫',
      rarity: 'uncommon',
      damage: { min: 8, max: 13 },
      range: 4,
      pen: 14,
      apCost: 8,
      ammoType: 'light',
      charges: 9,
      weight: 1,
      price: 50,
      requirements: {},
    };
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: { weapon: null, head: null, torso: null, jacket: null, legs: null, boots: null },
        items: [
          {
            inventoryId: 8,
            itemId: 'type54',
            qty: 1,
            equippedSlot: null,
            quality: 'common',
            condition: { current: 90, max: 90, base: 90, accuracy: 0, magazine: 1, range: 1 },
            item: weapon,
            baseItem: {
              ...weapon,
              range: 3,
              charges: 8,
              damage: { min: 7, max: 12 },
            },
          },
        ],
        capacity: { usedSlots: 1, maxSlots: 40 },
        workshop: { available: true },
      },
    });
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const buffed = [...root.querySelectorAll('.inv-detail-stat.stat-buffed')]
      .map((node) => node.textContent);
    expect(buffed.some((text) => text.includes('(+1)'))).toBe(true);
    expect(buffed.some((text) => text.includes(t('ui.item.range', { n: 4 })))).toBe(true);
  });

  it('drops a chosen quantity and keeps the rest of the stack', async () => {
    const wood = {
      id: 'wood',
      type: 'misc',
      nameKey: 'item.wood.name',
      descriptionKey: 'item.wood.desc',
      icon: '🪵',
      rarity: 'common',
      weight: 0.5,
      price: 2,
    };
    const row = (qty) => ({
      inventoryId: 12,
      itemId: 'wood',
      qty,
      equippedSlot: null,
      quality: 'common',
      condition: null,
      item: wood,
      baseItem: wood,
    });
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: { weapon: null, head: null, torso: null, jacket: null, legs: null, boots: null },
        items: [row(5)],
        capacity: { usedSlots: 1, maxSlots: 40, usedWeight: 2.5, maxWeight: 40, loadRatio: 0.06 },
        workshop: { available: true },
      },
    });
    api.dropItem.mockResolvedValue({
      status: 200,
      data: {
        inventory: [row(3)],
        equipped: {},
        capacity: { usedSlots: 1, maxSlots: 40, usedWeight: 1.5, maxWeight: 40, loadRatio: 0.04 },
      },
    });
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const qtyInput = root.querySelector('.inv-qty');
    qtyInput.value = '2';
    const dropBtn = [...root.querySelectorAll('.inv-detail .screen-buttons button')]
      .find((button) => button.textContent === t('ui.inventory.button.drop'));
    dropBtn.click();
    await settle();

    expect(api.dropItem).toHaveBeenCalledWith(12, 2);
    expect(root.querySelector('.inv-item-qty').textContent).toBe('×3');
    expect(root.querySelector('.inv-weight').textContent).toContain('1.5');
  });
});

const PERKS = [
  {
    perkId: 'tough_skin',
    nameKey: 'perk.tough_skin.name',
    descriptionKey: 'perk.tough_skin.desc',
    branch: 'survival',
    tier: 1,
    canTake: true,
    isTaken: false,
    requirements: { level: 2, end: 4, previousPerks: [] },
  },
  {
    perkId: 'quick_hands',
    nameKey: 'perk.quick_hands.name',
    descriptionKey: 'perk.quick_hands.desc',
    branch: 'combat',
    tier: 1,
    canTake: false,
    isTaken: false,
    reason: 'level',
    requirements: { level: 2, agi: 4, previousPerks: [] },
  },
  {
    perkId: 'silver_tongue',
    nameKey: 'perk.silver_tongue.name',
    descriptionKey: 'perk.silver_tongue.desc',
    branch: 'social',
    tier: 1,
    canTake: true,
    isTaken: false,
    requirements: { level: 2, intel: 1, previousPerks: [] },
  },
];

const REAL_PERKS = JSON.parse(
  readFileSync(path.join(ROOT, 'data', 'perks.json'), 'utf8'),
).perks.map((perk) => ({
  perkId: perk.id,
  nameKey: perk.nameKey,
  descriptionKey: perk.descriptionKey,
  branch: perk.branch,
  tier: perk.tier,
  ...(perk.chainId ? { chainId: perk.chainId, rank: perk.rank } : {}),
  effects: perk.effects,
  requirements: perk.requirements,
  isTaken: false,
  canTake: true,
}));

function perksResponse(available = PERKS, perkPoints = 1) {
  return {
    status: 200,
    data: { available, takenIds: [], perkPoints },
  };
}

function perkNodeByName(nameKey) {
  return [...root.querySelectorAll('.perk-node')].find((node) =>
    node.querySelector('.perk-node-name')?.textContent === t(nameKey),
  );
}

function clickBranch(branch) {
  root.querySelector(`.perk-tab[data-branch="${branch}"]`).click();
}

describe('perks screen', () => {
  it('renders D2 branch tabs and takes a perk from the detail pane', async () => {
    api.getPerks.mockResolvedValue(perksResponse());
    const onCharacterUpdated = vi.fn();
    const updatedCharacter = { ...CHARACTER, perk_points: 0 };

    renderPerks(root, { onBack: vi.fn(), onCharacterUpdated });
    await settle();

    expect(root.querySelectorAll('.perk-tab')).toHaveLength(5);
    expect(root.querySelectorAll('.perk-node')).toHaveLength(1);
    expect(root.querySelector('.perks-points').textContent).toContain('1');

    expect(root.querySelector('.perks-screen').dataset.branch).toBe('combat');
    expect(
      root.querySelector('.perk-tree-frame').style.getPropertyValue('--perk-branch-bg'),
    ).toContain('/assets/perks/bg_combat.png');
    clickBranch('survival');
    expect(root.querySelector('.perks-screen').dataset.branch).toBe('survival');
    expect(
      root.querySelector('.perk-tree-frame').style.getPropertyValue('--perk-branch-bg'),
    ).toContain('/assets/perks/bg_survival.png');
    const tough = perkNodeByName('perk.tough_skin.name');
    expect(tough.classList.contains('available')).toBe(true);
    expect(tough.querySelector('.perk-node-icon-img')?.getAttribute('src')).toBe(
      '/assets/icons/ui/compact/branch_survival.png',
    );
    tough.click();
    expect(root.querySelector('.perk-detail-title').textContent).toBe(
      t('perk.tough_skin.name'),
    );
    expect(root.querySelector('.perk-detail').dataset.status).toBe('available');
    expect(root.querySelector('.perk-detail-icon-img')?.getAttribute('src')).toBe(
      '/assets/icons/ui/compact/branch_survival.png',
    );
    const takeBtn = root.querySelector('.perk-detail .perk-take');
    expect(takeBtn.disabled).toBe(false);

    api.takePerk.mockResolvedValue({
      status: 200,
      data: {
        perks: PERKS.map((p) =>
          p.perkId === 'tough_skin' ? { ...p, isTaken: true, canTake: false } : p,
        ),
        takenIds: ['tough_skin'],
        perkPoints: 0,
        character: updatedCharacter,
      },
    });
    takeBtn.click();
    await settle();

    expect(api.takePerk).toHaveBeenCalledWith('tough_skin');
    expect(onCharacterUpdated).toHaveBeenCalledWith(updatedCharacter);
    expect(root.querySelector('.perks-points').textContent).toContain('0');
    const taken = perkNodeByName('perk.tough_skin.name');
    expect(taken.classList.contains('taken')).toBe(true);
    expect(taken.querySelector('.perk-node-icon-img')?.getAttribute('src')).toBe(
      '/assets/icons/ui/compact/branch_survival.png',
    );
    expect(root.querySelector('.perk-detail').dataset.status).toBe('taken');
    expect(root.querySelector('.perk-detail .perk-take').disabled).toBe(true);
  });

  it('uses a hover tooltip instead of an empty detail placeholder', async () => {
    api.getPerks.mockResolvedValue(perksResponse([PERKS[1]], 1));
    renderPerks(root, { onBack: vi.fn() });
    await settle();

    expect(root.querySelector('.perk-detail').hidden).toBe(true);
    expect(root.querySelector('.perk-tree-layout').classList.contains('no-detail')).toBe(true);
    const node = perkNodeByName('perk.quick_hands.name');
    node.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    const tooltip = document.querySelector('.perk-hover-tooltip');
    expect(tooltip).toBeTruthy();
    expect(tooltip.textContent).toContain(t('perk.quick_hands.name'));
    expect(tooltip.textContent).toContain(t('perk.quick_hands.desc'));
    expect(tooltip.dataset.status).toBe('locked');
    expect(tooltip.querySelector('.perk-tooltip-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/compact/branch_combat.png',
    );
    node.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
    expect(document.querySelector('.perk-hover-tooltip')).toBeNull();
  });

  it('shows the server reason for a rejected take', async () => {
    api.getPerks.mockResolvedValue(perksResponse([PERKS[0]], 1));
    api.takePerk.mockResolvedValue({ status: 400, data: { error: 'not_found' } });

    renderPerks(root, { onBack: vi.fn() });
    await settle();
    clickBranch('survival');
    perkNodeByName('perk.tough_skin.name').click();
    root.querySelector('.perk-detail .perk-take').click();
    await settle();

    expect(root.querySelector('.perks-error').textContent).toBe(
      t('ui.perks.error.not_found'),
    );
  });

  it('groups rank chains into one node and advances the active rank', async () => {
    const chain = [
      {
        perkId: 'chain_1',
        chainId: 'chain',
        rank: 1,
        nameKey: 'perk.tough_skin.name',
        descriptionKey: 'perk.tough_skin.desc',
        branch: 'combat',
        tier: 1,
        canTake: true,
        isTaken: false,
        requirements: { level: 2, previousPerks: [] },
      },
      {
        perkId: 'chain_2',
        chainId: 'chain',
        rank: 2,
        nameKey: 'perk.quick_hands.name',
        descriptionKey: 'perk.quick_hands.desc',
        branch: 'combat',
        tier: 2,
        canTake: false,
        isTaken: false,
        reason: 'previous',
        requirements: { level: 3, previousPerks: ['chain_1'] },
      },
    ];
    api.getPerks.mockResolvedValue(perksResponse(chain, 2));
    renderPerks(root, { onBack: vi.fn() });
    await settle();

    expect(root.querySelectorAll('.perk-node')).toHaveLength(1);
    const node = root.querySelector('.perk-node');
    expect(node.querySelector('.perk-node-rank').textContent).toBe('I/2');
    node.click();
    expect(root.querySelector('.perk-detail-ranks').textContent).toContain(
      t('ui.perks.rank', { current: 1, total: 2 }),
    );

    api.takePerk.mockResolvedValue({
      status: 200,
      data: {
        perks: [
          { ...chain[0], isTaken: true, canTake: false },
          { ...chain[1], canTake: true, reason: undefined },
        ],
        takenIds: ['chain_1'],
        perkPoints: 1,
        character: { ...CHARACTER, perk_points: 1 },
      },
    });
    root.querySelector('.perk-detail .perk-take').click();
    await settle();

    expect(api.takePerk).toHaveBeenCalledWith('chain_1');
    const advanced = root.querySelector('.perk-node');
    expect(advanced.querySelector('.perk-node-rank').textContent).toBe('II/2');
    expect(root.querySelector('.perk-detail-title').textContent).toBe(
      t('perk.quick_hands.name'),
    );
    expect(root.querySelector('.perk-detail .perk-take').disabled).toBe(false);
  });

  it('renders the real 60-perk data with links and rank chains', async () => {
    api.getPerks.mockResolvedValue(perksResponse(REAL_PERKS, 5));
    renderPerks(root, { onBack: vi.fn() });
    await settle();

    expect(root.querySelectorAll('.perk-tab')).toHaveLength(5);
    expect(root.querySelectorAll('.perk-node').length).toBeGreaterThan(10);
    expect(root.querySelectorAll('.perk-link').length).toBeGreaterThan(0);
    expect(root.querySelector('.perks-error').textContent).toBe('');

    for (const branch of ['combat', 'survival', 'social', 'military', 'psi']) {
      clickBranch(branch);
      const frame = root.querySelector('.perk-tree-frame');
      expect(frame.style.getPropertyValue('--perk-branch-bg')).toContain(
        `/assets/perks/bg_${branch}.png`,
      );
      const icons = [...root.querySelectorAll('.perk-node-icon-img')];
      expect(icons.length).toBe(root.querySelectorAll('.perk-node').length);
      for (const icon of icons) {
        expect(icon.getAttribute('src')).toMatch(/^\/assets\/icons\//);
      }
    }

    clickBranch('survival');
    expect(
      perkNodeByName('perk.tough_skin.name').querySelector('.perk-node-icon-img')?.getAttribute('src'),
    ).toBe('/assets/icons/perks/heart.png');
    clickBranch('combat');
    for (const icon of root.querySelectorAll('.perk-node-icon-img')) {
      expect(icon.getAttribute('src')).toMatch(/^\/assets\/icons\/(perks|ui|guide|loot)\//);
    }

    clickBranch('social');
    const swift = perkNodeByName('perk.swift_learner.name');
    expect(swift).toBeTruthy();
    expect(swift.querySelector('.perk-node-rank').textContent).toBe('I/3');
    expect(swift.querySelector('.perk-node-icon-img')?.getAttribute('src')).toBe(
      '/assets/icons/perks/book.png',
    );
    expect(root.querySelectorAll('.perk-node')).toHaveLength(9);

    clickBranch('military');
    expect(root.querySelectorAll('.perk-node')).toHaveLength(5);
    clickBranch('psi');
    expect(root.querySelectorAll('.perk-node')).toHaveLength(7);
  });

  it('explains the military rank and locked psi branches', async () => {
    api.getPerks.mockResolvedValue({
      status: 200,
      data: {
        available: PERKS,
        takenIds: [],
        perkPoints: 0,
        military: {
          totalMissions: 3,
          rank: {
            rank: 2,
            id: 'corporal',
            nameKey: 'military.rank.corporal',
            requiredMissions: 3,
            perkId: 'rank_corporal',
          },
          next: {
            rank: 3,
            id: 'sergeant',
            nameKey: 'military.rank.sergeant',
            requiredMissions: 6,
            perkId: 'rank_sergeant',
          },
          ranks: [],
        },
        psi: {
          unlocked: false,
          questId: 'psi_awakening',
          questNameKey: 'quest.psi_awakening.name',
          level: 6,
        },
      },
    });
    renderPerks(root, { onBack: vi.fn() });
    await settle();

    clickBranch('military');
    expect(root.querySelector('.perk-gate').textContent).toContain(
      t('military.rank.corporal'),
    );
    expect(root.querySelector('.perk-gate').textContent).toContain('3 / 6');

    clickBranch('psi');
    expect(root.querySelector('.perk-gate').textContent).toContain(
      t('quest.psi_awakening.name'),
    );
  });

  it('shows the data error when GET /api/perks fails', async () => {
    api.getPerks.mockResolvedValue({ status: 500, data: null });
    renderPerks(root, { onBack: vi.fn() });
    await settle();
    expect(root.querySelector('.perks-error').textContent).toBe(t('ui.error.data'));
  });
});

const SHOP = {
  id: 'zarya_shop',
  nameKey: 'shop.zarya.name',
  items: [
    {
      itemId: 'medkit',
      nameKey: 'item.medkit.name',
      type: 'consumable',
      price: 30,
      stock: 5,
      trend: false,
      rarity: 'common',
      requirements: {},
      icon: '💊',
    },
  ],
};

const SELL_ROW = {
  inventoryId: 11,
  qty: 2,
  equippedSlot: null,
  item: {
    id: 'rat_pelt',
    nameKey: 'item.rat_pelt.name',
    type: 'misc',
    price: 15,
    rarity: 'common',
    icon: '🐀',
  },
};

function shopResponse(shop = SHOP) {
  return { status: 200, data: { shop } };
}

describe('shop screen', () => {
  it('loads the buy tab, buys an item and refreshes money/stock', async () => {
    api.getShop.mockResolvedValue(shopResponse());
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, money: 100 } },
    });
    api.getInventory.mockResolvedValue({ status: 200, data: { items: [] } });

    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();

    expect(root.querySelector('.shop-screen')).not.toBeNull();
    expect(root.querySelectorAll('.shop-row')).toHaveLength(1);
    expect(root.textContent).toContain(t('item.medkit.name'));
    expect(root.querySelector('.location-meta').textContent).toContain('100');

    const buyRow = [...root.querySelectorAll('.shop-row')].find(
      (row) => row.querySelector('.shop-name')?.textContent === t('item.medkit.name'),
    );
    expect(buyRow.querySelector('.shop-icon')).not.toBeNull();
    expect(
      buyRow.querySelector('.shop-price .shop-cost--money .shop-currency-icon')?.getAttribute('src'),
    ).toBe('/assets/icons/ui/stat_money.png');
    expect(buyRow.querySelector('.shop-price .shop-cost--money .shop-cost-amount')?.textContent).toBe('30');
    expect(buyRow.querySelector('.shop-row-meta .shop-stock')?.textContent).toBe('5');
    expect(
      root.querySelector('.shop-wallet-icon')?.getAttribute('src'),
    ).toBe('/assets/icons/ui/stat_money.png');
    const buyBtn = buyRow.querySelector('button');
    expect(buyBtn.disabled).toBe(false);

    api.buyItem.mockResolvedValue({
      status: 200,
      data: {
        character: { ...CHARACTER, money: 70 },
        inventory: [],
        shop: { ...SHOP, items: [{ ...SHOP.items[0], stock: 4 }] },
      },
    });
    buyBtn.click();
    await settle();

    expect(api.buyItem).toHaveBeenCalledWith('zarya_shop', 'medkit');
    expect(root.querySelector('.location-meta').textContent).toContain('70');
    expect(root.querySelector('.shop-stock').textContent).toBe('4');
  });

  it('shows each lot with its own currency price in a readable ladder', async () => {
    api.getShop.mockResolvedValue(shopResponse({
      ...SHOP,
      items: [
        {
          itemId: 'bone_pistol',
          nameKey: 'item.bone_pistol.name',
          type: 'weapon',
          price: 108,
          priceTiers: [
            { price: 108, qty: 1 },
            { price: 111, qty: 1 },
            { price: 115, qty: 1 },
            { price: 120, qty: 1 },
          ],
          stock: 4,
          lotQty: 4,
          lotSellers: 4,
          sellerName: 'Голодный Волк',
          source: 'player',
          trend: false,
          rarity: 'common',
          requirements: {},
          icon: '🔫',
          iconImage: '/assets/icons/equipment/bone_pistol.png',
        },
      ],
    }));
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, money: 1000 } },
    });
    api.getInventory.mockResolvedValue({ status: 200, data: { items: [] } });
    api.getShopLots.mockResolvedValue({
      status: 200,
      data: {
        itemId: 'bone_pistol',
        lots: [
          { id: 1, qty: 1, price: 108, sellerName: 'Голодный Волк' },
          { id: 2, qty: 1, price: 111, sellerName: 'Гром' },
          { id: 3, qty: 1, price: 115, sellerName: 'Ржавый' },
          { id: 4, qty: 1, price: 120, sellerName: 'Тёмный Клык' },
        ],
      },
    });

    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();
    expect(root.querySelector('.shop-price .shop-cost-amount')?.textContent).toBe('108');
    expect(root.textContent).toContain(t('ui.shop.made_by', { name: 'Голодный Волк' }));

    root.querySelector('.shop-lots-btn').click();
    await settle();
    const rows = [...root.querySelectorAll('.shop-lot-row')];
    expect(rows).toHaveLength(4);
    expect(rows.map((row) => row.querySelector('.shop-cost-amount')?.textContent)).toEqual([
      '108', '111', '115', '120',
    ]);
    expect(rows.map((row) => row.querySelector('.shop-lot-seller')?.textContent)).toEqual([
      'Голодный Волк', 'Гром', 'Ржавый', 'Тёмный Клык',
    ]);
    expect(rows[0].classList.contains('is-best')).toBe(true);
    expect(
      rows[0].querySelector('.shop-currency-icon')?.getAttribute('src'),
    ).toBe('/assets/icons/ui/stat_money.png');
    expect(rows.map((row) => row.querySelector('.shop-lot-qty')?.textContent)).toEqual([
      '×1', '×1', '×1', '×1',
    ]);
  });

  it('totals mixed lot price tiers for a multi-unit purchase', async () => {
    api.getShop.mockResolvedValue(shopResponse({
      ...SHOP,
      items: [
        {
          ...SHOP.items[0],
          price: 108,
          stock: 4,
          priceTiers: [
            { price: 108, qty: 1 },
            { price: 111, qty: 1 },
            { price: 115, qty: 1 },
            { price: 120, qty: 1 },
          ],
        },
      ],
    }));
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, money: 1000 } },
    });
    api.getInventory.mockResolvedValue({ status: 200, data: { items: [] } });
    api.buyItem.mockResolvedValue({
      status: 200,
      data: {
        character: { ...CHARACTER, money: 546 },
        inventory: [],
        shop: { ...SHOP, items: [{ ...SHOP.items[0], stock: 0 }] },
        total: 454,
      },
    });

    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();
    const qtyInput = root.querySelector('.shop-qty-input');
    qtyInput.value = '4';
    qtyInput.dispatchEvent(new Event('input'));
    const buyBtn = root.querySelector('.shop-buy-btn');
    expect(buyBtn.textContent).toBe(
      t('ui.shop.button.buy_qty', { n: 4, total: 454 }),
    );
    buyBtn.click();
    await settle();
    expect(api.buyItem).toHaveBeenCalledWith('zarya_shop', 'medkit', 4);
    expect(root.querySelector('.location-meta').textContent).toContain('546');
    expect(root.querySelector('.shop-money-delta')?.textContent).toBe('-454');
    expect(root.querySelector('.location-action-message').textContent).toBe(
      t('ui.shop.bought', { item: t('item.medkit.name'), price: 454 }),
    );
  });

  it('shows the import event banner and discount', async () => {
    api.getShop.mockResolvedValue(shopResponse({
      ...SHOP,
      importEvent: {
        activityId: 7,
        titleKey: 'activity.server_import.title',
        descriptionKey: 'activity.server_import.desc',
        discountPercent: 10,
        stockBonus: 2,
        expiresAt: '2026-12-03T12:30:00.000Z',
      },
    }));
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, money: 100 } },
    });
    api.getInventory.mockResolvedValue({ status: 200, data: { items: [] } });

    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();

    const banner = root.querySelector('.shop-import');
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toContain(t('activity.server_import.title'));
    expect(banner.textContent).toContain(
      t('ui.shop.import.discount', { percent: 10 }),
    );
  });

  it('keeps ordinary stock in regular and moves local faction goods to the faction department', async () => {
    const taggedShop = {
      ...SHOP,
      locationId: 'soviet_base',
      items: [
        SHOP.items[0],
        {
          itemId: 'ak47',
          nameKey: 'item.ak47.name',
          type: 'weapon',
          price: 1100,
          stock: 1,
          trend: false,
          rarity: 'rare',
          requirements: {},
          icon: '🔫',
          tags: ['firearm', 'rifle', 'faction:soviet'],
          ammoType: 'medium',
          charges: 30,
        },
        {
          itemId: 'm4a1',
          nameKey: 'item.m4a1.name',
          type: 'weapon',
          price: 1400,
          stock: 1,
          trend: false,
          rarity: 'rare',
          requirements: {},
          icon: '🔫',
          tags: ['firearm', 'rifle', 'faction:usa'],
        },
      ],
    };
    api.getShop.mockResolvedValue(shopResponse(taggedShop));
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, money: 5000 } },
    });
    api.getInventory.mockResolvedValue({ status: 200, data: { items: [] } });
    api.getFactionState.mockResolvedValue({
      status: 200,
      data: {
        membership: null,
        available: [
          { id: 'soviet', kind: 'territorial', baseLocationId: 'soviet_base' },
          { id: 'usa', kind: 'territorial', baseLocationId: 'pepel' },
        ],
        factions: [],
        blueprints: [],
      },
    });

    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();

    // Regular goods never mix in faction-tagged weapons.
    expect(root.querySelectorAll('.shop-department-title')).toHaveLength(0);
    expect(root.querySelectorAll('.shop-table')).toHaveLength(1);
    expect(root.textContent).toContain(t('item.medkit.name'));
    expect(root.textContent).not.toContain(t('item.ak47.name'));

    root.querySelector('.shop-dept-btn[data-dept="faction"]').click();
    await settle();
    expect(root.textContent).toContain(t('item.ak47.name'));
    expect(root.textContent).not.toContain(t('item.m4a1.name'));
    expect(root.querySelectorAll('.shop-faction-badge')).toHaveLength(1);
    // v0.5-fix: the buy row names the ammo before the player spends tags.
    expect(root.querySelector('.shop-ammo').textContent).toBe(
      t('ui.shop.ammo', { ammo: t('item.ammo_medium.name'), n: 30 }),
    );
  });

  it('filters the buy and sell tabs by item category', async () => {
    const taggedShop = {
      ...SHOP,
      items: [
        SHOP.items[0],
        {
          itemId: 'pipe_carbine',
          nameKey: 'item.pipe_carbine.name',
          type: 'weapon',
          price: 1100,
          stock: 1,
          trend: false,
          rarity: 'rare',
          requirements: {},
          icon: '🔫',
          tags: ['firearm', 'rifle'],
          damage: { min: 11, max: 18 },
          burst: 2,
          apCost: 10,
          range: 6,
        },
      ],
    };
    api.getShop.mockResolvedValue(shopResponse(taggedShop));
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, money: 5000 } },
    });
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        items: [
          SELL_ROW,
          {
            inventoryId: 12,
            qty: 1,
            equippedSlot: null,
            item: {
              id: 'ak47',
              nameKey: 'item.ak47.name',
              type: 'weapon',
              price: 1100,
              rarity: 'rare',
              icon: '🔫',
            },
          },
        ],
      },
    });

    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();

    const filterButton = (label) =>
      [...root.querySelectorAll('.item-filter-btn')].find(
        (node) => node.textContent === label,
      );

    // Zarya does not stock armor, so the category is disabled instead of
    // letting the player open an empty counter.
    expect(filterButton(t('ui.filter.armor')).disabled).toBe(true);
    expect(filterButton(t('ui.filter.weapon')).disabled).toBe(false);

    const clickFilter = (label) => {
      filterButton(label).click();
    };

    clickFilter(t('ui.filter.weapon'));
    expect(root.textContent).toContain(t('item.pipe_carbine.name'));
    expect(root.textContent).not.toContain(t('item.medkit.name'));
    expect(root.querySelectorAll('.shop-table')).toHaveLength(1);
    const expectedStats = [
      t('ui.item.damage', { min: 11, max: 18 }),
      t('ui.item.burst', { n: 2 }),
      t('ui.item.ap', { n: 10 }),
      t('ui.item.range', { n: 6 }),
    ].join(' · ');
    expect(root.querySelector('.shop-item-stats').textContent).toBe(expectedStats);

    clickFilter(t('ui.filter.items'));
    expect(root.textContent).toContain(t('item.medkit.name'));
    expect(root.textContent).not.toContain(t('item.pipe_carbine.name'));

    root.querySelectorAll('.shop-tab')[1].click();
    clickFilter(t('ui.filter.weapon'));
    expect(root.textContent).toContain(`${t('item.ak47.name')} ×1`);
    expect(root.textContent).not.toContain(`${t('item.rat_pelt.name')} ×2`);
  });

  it('shows armor coverage for armor rows', async () => {
    api.getShop.mockResolvedValue(shopResponse({
      ...SHOP,
      items: [
        {
          itemId: 'welder_mask',
          nameKey: 'item.welder_mask.name',
          type: 'armor',
          price: 120,
          stock: 2,
          trend: false,
          rarity: 'common',
          requirements: { level: 1 },
          icon: '🥽',
          armor: { head: 4, torso: 0, arms: 0, legs: 0 },
          armorLevel: 2,
        },
      ],
    }));
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, money: 1000 } },
    });
    api.getInventory.mockResolvedValue({ status: 200, data: { items: [] } });

    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();

    const statsLine = root.querySelector('.shop-item-stats');
    expect(statsLine.classList.contains('shop-item-stats--armor')).toBe(true);
    expect(statsLine.textContent).not.toContain(t('ui.battle.zone.head'));
    expect(statsLine.querySelector('.armor-stat-block')).not.toBeNull();
    expect(
      [...statsLine.querySelectorAll('.armor-stat-row--physical .armor-stat-value')].map(
        (node) => node.textContent,
      ),
    ).toEqual(['4', '0', '0', '0']);
  });

  it('locks faction weapons behind reputation in the faction department', async () => {
    const lockedShop = {
      ...SHOP,
      locationId: 'soviet_base',
      factions: [
        {
          id: 'soviet',
          nameKey: 'faction.soviet.name',
          icon: '☭',
          allyId: 'china',
          defaultWeaponId: 'nagant_1895',
          reputation: 0,
          contract: {
            targetFactionId: 'usa',
            count: 3,
            repReward: 20,
            progress: 1,
            completed: 0,
          },
        },
      ],
      items: [
        SHOP.items[0],
        {
          itemId: 'ppsh41',
          nameKey: 'item.ppsh41.name',
          price: 2500,
          stock: 1,
          trend: false,
          rarity: 'rare',
          requirements: {},
          icon: '🔫',
          tags: ['firearm', 'smg', 'faction:soviet'],
          factionId: 'soviet',
          requiredRep: 20,
          unlocked: false,
        },
      ],
    };
    api.getShop.mockResolvedValue(shopResponse(lockedShop));
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, money: 5000 } },
    });
    api.getInventory.mockResolvedValue({ status: 200, data: { items: [] } });
    api.getFactionState.mockResolvedValue({
      status: 200,
      data: {
        membership: null,
        available: [
          { id: 'soviet', kind: 'territorial', baseLocationId: 'soviet_base' },
        ],
        factions: [],
        blueprints: [],
      },
    });

    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();
    root.querySelector('.shop-dept-btn[data-dept="faction"]').click();
    await settle();

    const ppshRow = [...root.querySelectorAll('.shop-row')].find(
      (row) => row.textContent.includes(t('item.ppsh41.name')),
    );
    expect(ppshRow.classList.contains('locked')).toBe(true);
    expect(ppshRow.querySelector('button').disabled).toBe(true);
    expect(ppshRow.textContent).toContain(
      t('ui.shop.department.locked', { rep: 20 }),
    );
  });

  it('switches to the sell tab, shows the 50% price and sells', async () => {
    api.getShop.mockResolvedValue(shopResponse());
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, money: 100 } },
    });
    api.getInventory.mockResolvedValue({
      status: 200,
      data: { items: [SELL_ROW] },
    });

    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();

    const tabs = root.querySelectorAll('.shop-tab');
    tabs[1].click();
    expect(root.querySelector('.shop-hint').textContent).toBe(t('ui.shop.hint.sell'));
    expect(root.textContent).toContain(`${t('item.rat_pelt.name')} ×2`);
    expect(root.querySelector('.shop-price').textContent).toBe('7');

    api.sellItem.mockResolvedValue({
      status: 200,
      data: {
        character: { ...CHARACTER, money: 107 },
        inventory: [],
        shop: SHOP,
        price: 7,
      },
    });
    root.querySelector('.shop-row:not(.shop-row-head) button').click();
    await settle();

    expect(api.sellItem).toHaveBeenCalledWith('zarya_shop', 11);
    expect(root.querySelector('.location-action-message').textContent).toBe(
      t('ui.shop.sold', { price: 7 }),
    );
    expect(root.querySelector('.location-meta').textContent).toContain('107');
    // v0.5-fix: the balance update is visible as a floating +price chip.
    expect(root.querySelector('.shop-money-delta').textContent).toBe('+7');
  });

  it('shows a shop error and no rows when GET /api/shop fails', async () => {
    api.getShop.mockResolvedValue({ status: 400, data: { error: 'not_in_city' } });
    api.getCharacter.mockResolvedValue({ status: 200, data: { character: CHARACTER } });
    api.getInventory.mockResolvedValue({ status: 200, data: { items: [] } });

    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();

    expect(root.querySelector('.inline-error').textContent).toBe(
      t('ui.shop.error.not_in_city'),
    );
    expect(root.querySelectorAll('.shop-row')).toHaveLength(0);
  });
});

const CRAFT_AMMO = {
  recipeId: 'craft_ammo_light',
  nameKey: 'recipe.craft_ammo_light.name',
  descriptionKey: 'recipe.craft_ammo_light.desc',
  requirements: { level: 2 },
  inputs: [
    { itemId: 'scrap_metal', qty: 2 },
    { itemId: 'chemicals', qty: 1 },
  ],
  output: { itemId: 'ammo_light', qty: 2 },
  craftTime: 20,
  canCraft: true,
};

function craftInventory() {
  return {
    status: 200,
    data: {
      items: [
        { inventoryId: 1, itemId: 'scrap_metal', qty: 2, qtyOwned: 2 },
        { inventoryId: 2, itemId: 'chemicals', qty: 1, qtyOwned: 1 },
      ],
    },
  };
}

function jobFixture(over = {}) {
  const now = Date.now();
  return {
    id: 1,
    recipeId: 'craft_ammo_light',
    nameKey: 'recipe.craft_ammo_light.name',
    output: { itemId: 'ammo_light', qty: 2 },
    startedAt: new Date(now - 1000).toISOString(),
    finishesAt: new Date(now + 20000).toISOString(),
    remainingMs: 20000,
    ready: false,
    ...over,
  };
}

function mockCraftLoad(craftData) {
  api.getCraft.mockResolvedValue({ status: 200, data: craftData });
  api.getCharacter.mockResolvedValue({
    status: 200,
    data: { character: { ...CHARACTER, money: 1000, level: 2 } },
  });
  api.getInventory.mockResolvedValue(craftInventory());
  api.getLocation.mockResolvedValue({ status: 200, data: { type: 'city' } });
}

function upgradeInventory() {
  return {
    status: 200,
    data: {
      items: [
        {
          inventoryId: 7,
          itemId: 'ak74',
          qty: 1,
          equippedSlot: 'weapon',
          condition: { current: 100, max: 100, base: 100, accuracy: 0, magazine: 0, range: 0 },
          upgradeOptions: [
            { stat: 'accuracy', level: 0, maxLevel: 3, price: 150, perLevel: 2, unit: 'percent' },
            { stat: 'magazine', level: 0, maxLevel: 3, price: 150, perLevel: 1, unit: 'flat' },
            { stat: 'range', level: 0, maxLevel: 2, price: 150, perLevel: 1, unit: 'flat' },
          ],
          item: {
            id: 'ak74',
            nameKey: 'item.ak74.name',
            type: 'weapon',
            weaponCategory: 'rifle',
            price: 1000,
            icon: '🔫',
          },
        },
      ],
    },
  };
}

describe('craft screen with real-time jobs', () => {
  it('explains the output item level, type and combat stats', async () => {
    const recipe = {
      ...CRAFT_AMMO,
      recipeId: 'craft_bone_pistol',
      requirements: { level: 1 },
      output: { itemId: 'bone_pistol', qty: 1 },
    };
    mockCraftLoad({
      recipes: [recipe],
      activeJob: null,
      items: [
        {
          id: 'bone_pistol',
          type: 'weapon',
          weaponCategory: 'light',
          handsRequired: 1,
          level: 1,
          damage: { min: 9, max: 15 },
          burst: 1,
          range: 3,
          pen: 12,
          apCost: 8,
          ammoType: 'light',
          charges: 1,
          descriptionKey: 'item.bone_pistol.desc',
          iconImage: '/assets/icons/equipment/bone_pistol.png',
        },
      ],
    });
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    root.querySelector('.craft-card-summary').click();

    expect(root.querySelector('.craft-output-sketch').getAttribute('src')).toBe(
      '/assets/icons/sketches/bone_pistol.png',
    );
    expect(root.querySelector('.craft-output-type').textContent).toBe(
      t('ui.weapon_category.light'),
    );
    expect(root.textContent).toContain(t('ui.craft.weapon_level', { level: 1 }));
    expect(root.textContent).toContain(t('ui.item.damage', { min: 9, max: 15 }));
    expect(root.textContent).toContain(t('ui.item.range', { n: 3 }));
    expect(root.textContent).toContain(t('ui.inventory.detail.pen', { pen: 12 }));
    expect(root.textContent).toContain(t('ui.craft.hands.one'));
  });

  it('filters recipes by the output item category', async () => {
    const weaponRecipe = {
      ...CRAFT_AMMO,
      recipeId: 'craft_bone_pistol',
      requirements: { level: 1 },
      output: { itemId: 'bone_pistol', qty: 1 },
    };
    const armorRecipe = {
      ...CRAFT_AMMO,
      recipeId: 'craft_scarecrow_hood',
      requirements: { level: 1 },
      output: { itemId: 'scarecrow_hood', qty: 1 },
    };
    mockCraftLoad({
      recipes: [weaponRecipe, armorRecipe],
      activeJob: null,
      items: [
        {
          id: 'bone_pistol',
          type: 'weapon',
          weaponCategory: 'light',
          level: 1,
          damage: { min: 9, max: 15 },
        },
        {
          id: 'scarecrow_hood',
          type: 'armor',
          slot: 'head',
          level: 1,
          armor: { head: 5, torso: 0, arms: 0, legs: 0 },
          setId: 'scarecrow',
        },
      ],
    });
    renderCraft(root, { onBack: vi.fn() });
    await settle();

    // v0.70: branch-first menu. No "all" branch; the first available branch
    // is selected automatically and each branch has its own art/icon/workers.
    expect(root.querySelector('.craft-branch-card[data-branch="all"]')).toBeNull();
    expect(root.querySelector('.craft-branch-card[data-branch="weapon"]').classList.contains('active')).toBe(true);
    expect(root.querySelectorAll('.craft-card')).toHaveLength(1);
    expect(root.textContent).toContain(t('item.bone_pistol.name'));
    expect(root.textContent).not.toContain(t('item.scarecrow_hood.name'));
    const banner = root.querySelector('.craft-branch-banner');
    expect(banner).not.toBeNull();
    expect(banner.style.getPropertyValue('--branch-art')).toContain('/assets/craft/branch_bg_armory.png');
    expect(banner.querySelectorAll('.craft-branch-worker').length).toBeGreaterThan(0);

    const armorBranch = root.querySelector('.craft-branch-card[data-branch="armor"]');
    armorBranch.click();
    await settle();

    expect(root.querySelectorAll('.craft-card')).toHaveLength(1);
    expect(root.textContent).toContain(t('item.scarecrow_hood.name'));
    expect(root.textContent).not.toContain(t('item.bone_pistol.name'));
    expect(root.querySelector('.craft-branch-banner').style.getPropertyValue('--branch-art')).toContain('branch_bg_workshop.png');
  });

  it('splits the recipe list into level sections and labels the armour class', async () => {
    // Art 32 follow-up: one flat list made tier-1 gear and tier-3 gear look the
    // same, and nothing on a set piece said which class it belongs to.
    const weaponRecipe = {
      ...CRAFT_AMMO,
      recipeId: 'craft_bone_pistol',
      requirements: { level: 1 },
      output: { itemId: 'bone_pistol', qty: 1 },
    };
    const armorRecipe = {
      ...CRAFT_AMMO,
      recipeId: 'craft_bear_vest',
      requirements: { level: 7 },
      output: { itemId: 'bear_vest', qty: 1 },
    };
    mockCraftLoad({
      recipes: [weaponRecipe, armorRecipe],
      activeJob: null,
      items: [
        {
          id: 'bone_pistol',
          type: 'weapon',
          weaponCategory: 'light',
          level: 1,
          damage: { min: 9, max: 15 },
        },
        {
          id: 'bear_vest',
          type: 'armor',
          slot: 'torso',
          level: 3,
          armor: { head: 0, torso: 12, arms: 4, legs: 0 },
          energyArmor: { head: 0, torso: 13, arms: 5, legs: 0 },
          radiationProtection: 22,
          setId: 'bear',
        },
      ],
      armorSets: {
        tiers: { light: [], medium: [], heavy: [] },
        sets: [
          {
            id: 'bear',
            nameKey: 'armor_set.bear.name',
            level: 3,
            weightClass: 'heavy',
            stat: 'end',
            items: ['bear_vest'],
          },
        ],
      },
    });
    renderCraft(root, { onBack: vi.fn() });
    await settle();

    // Weapon branch shows its own level section.
    const heads = [...root.querySelectorAll('.craft-level-title')].map(
      (node) => node.textContent,
    );
    expect(heads).toEqual([t('ui.craft.level_group', { level: 1 })]);
    const groups = [...root.querySelectorAll('.craft-level-group')];
    expect(groups[0].querySelectorAll('.craft-card')).toHaveLength(1);
    expect(groups[0].querySelector('.craft-summary-class')).toBeNull();

    // Switching to the armour branch groups the piece by set and labels its
    // heavy class chip instead of using the weapon level sections.
    root.querySelector('.craft-branch-card[data-branch="armor"]').click();
    await settle();
    expect(root.querySelectorAll('.craft-level-title')).toHaveLength(0);
    const setGroup = root.querySelector('.craft-set-group');
    expect(setGroup.querySelector('.craft-set-group-name').textContent).toBe(
      t('armor_set.bear.name'),
    );
    expect(setGroup.querySelectorAll('.craft-card')).toHaveLength(1);
    expect(setGroup.querySelector('.craft-summary-class').textContent).toBe(
      t('ui.armor.class.heavy'),
    );
    // The recipe gate is still shown when the card is expanded.
    setGroup.querySelector('.craft-card-summary').click();
    await settle();
    expect(root.querySelector('.craft-requirement').textContent).toContain(
      t('ui.craft.req_level', { level: 7 }),
    );
    // v1.59: the notebook sheet shows the compact icon block instead of a
    // long word list, with all three protection types.
    const output = root.querySelector('.craft-output');
    expect(output.textContent).not.toContain(
      t('ui.item.armor_coverage', { head: 0, torso: 12, arms: 4, legs: 0 }),
    );
    expect(output.querySelectorAll('.armor-stat-row')).toHaveLength(3);
    expect(
      [...output.querySelectorAll('.armor-stat-row--physical .armor-stat-value')].map(
        (node) => node.textContent,
      ),
    ).toEqual(['0', '12', '4', '0']);
    expect(
      [...output.querySelectorAll('.armor-stat-row--energy .armor-stat-value')].map(
        (node) => node.textContent,
      ),
    ).toEqual(['0', '13', '5', '0']);
    expect(
      output.querySelector('.armor-stat-row--radiation .armor-stat-value').textContent,
    ).toBe('22%');
    expect(output.querySelector('.armor-stat-zone-icon[src="/assets/icons/ui/stats/legs.png"]')).not.toBeNull();
  });

  it('starts a timed job and shows the countdown panel', async () => {
    mockCraftLoad({ recipes: [CRAFT_AMMO], activeJob: null });
    const job = jobFixture();
    api.craftItem.mockResolvedValue({
      status: 200,
      data: {
        mode: 'job',
        character: { ...CHARACTER, money: 1000, level: 2 },
        inventory: craftInventory().data.items,
        job,
      },
    });
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    // The reload after POST returns the active job and busy recipes.
    api.getCraft.mockResolvedValue({
      status: 200,
      data: {
        recipes: [{ ...CRAFT_AMMO, canCraft: false, error: 'job_in_progress' }],
        activeJob: job,
      },
    });
    root.querySelector('.craft-card-summary').click();
    root.querySelector('.craft-card .craft-btn').click();
    await settle();

    // v1.88: the card always states the batch size; a timed recipe still sends 1.
    expect(api.craftItem).toHaveBeenCalledWith('craft_ammo_light', 1);
    // The timed job lives on its recipe card, not in a top panel.
    expect(root.querySelector('.craft-recipes > .craft-job')).toBeNull();
    const jobCard = root.querySelector('.craft-card.craft-card-job');
    expect(jobCard).not.toBeNull();
    expect(jobCard.querySelector('.craft-job-bar-fill').style.width).not.toBe('');
    expect(jobCard.querySelector('.craft-job-progress')).not.toBeNull();
    expect(root.querySelector('.craft-job')).not.toBeNull();
    expect(root.querySelector('.craft-job-name').textContent).toBe(
      t('recipe.craft_ammo_light.name'),
    );
    expect(root.querySelector('.location-action-message').textContent).toBe(
      t('ui.craft.job.started', { name: t('recipe.craft_ammo_light.name') }),
    );
  });

  it('keeps a one-shot timed job visible after its blueprint recipe disappears', async () => {
    const readyJob = jobFixture({
      recipeId: 'craft_consumed_blueprint',
      ready: true,
      finishesAt: new Date(Date.now() - 1000).toISOString(),
      remainingMs: 0,
    });
    mockCraftLoad({ recipes: [], activeJob: readyJob });
    renderCraft(root, { onBack: vi.fn() });
    await settle();

    const banner = root.querySelector('.craft-job-banner');
    expect(banner).not.toBeNull();
    expect(banner.querySelector('.craft-job-detached')).not.toBeNull();
    expect(banner.querySelector('.craft-job-output-name').textContent).toBe(
      t('ui.craft.job.output', { name: t('item.ammo_light.name'), qty: 2 }),
    );
    expect(banner.querySelector('.craft-job-hint').textContent).toBe(
      t('ui.craft.job.one_shot_hint'),
    );
    expect(banner.querySelector('.craft-job .craft-btn').disabled).toBe(false);
  });

  it('keeps recipes collapsed until the summary is clicked', async () => {
    mockCraftLoad({ recipes: [CRAFT_AMMO], activeJob: null });
    renderCraft(root, { onBack: vi.fn() });
    await settle();

    expect(root.querySelector('.craft-card-summary')).not.toBeNull();
    expect(root.querySelector('.craft-output')).toBeNull();
    expect(root.querySelector('.craft-btn')).toBeNull();

    root.querySelector('.craft-card-summary').click();
    expect(root.querySelector('.craft-output')).not.toBeNull();
    expect(root.querySelector('.craft-btn')).not.toBeNull();

    root.querySelector('.craft-card-summary').click();
    expect(root.querySelector('.craft-output')).toBeNull();
  });

  it('groups armor by set and previews the 3/4/5-piece tiers', async () => {
    const armorRecipe = (recipeId, itemId) => ({
      ...CRAFT_AMMO,
      recipeId,
      requirements: { level: 1 },
      inputs: [{ itemId: 'scrap_metal', qty: 2 }],
      output: { itemId, qty: 1 },
      canCraft: true,
      craftTime: 0,
    });
    mockCraftLoad({
      recipes: [
        armorRecipe('craft_scarecrow_hood', 'scarecrow_hood'),
        armorRecipe('craft_fox_hood', 'fox_hood'),
      ],
      activeJob: null,
      items: [
        {
          id: 'scarecrow_hood',
          type: 'armor',
          slot: 'head',
          level: 1,
          armor: { head: 5, torso: 0, arms: 0, legs: 0 },
          setId: 'scarecrow',
        },
        {
          id: 'fox_hood',
          type: 'armor',
          slot: 'head',
          level: 2,
          armor: { head: 8, torso: 0, arms: 0, legs: 0 },
          setId: 'fox',
        },
      ],
      armorSets: {
        tiers: {
          light: [
            { pieces: 3, type: 'ap', value: 1 },
            { pieces: 4, type: 'dodge', value: 10 },
            { pieces: 5, type: 'stat', value: 1 },
          ],
          medium: [
            { pieces: 3, type: 'hp', value: 10 },
            { pieces: 4, type: 'dodge', value: 5 },
            { pieces: 5, type: 'stat', value: 1 },
          ],
          heavy: [
            { pieces: 3, type: 'hp', value: 20 },
            { pieces: 4, type: 'armor', value: 2 },
            { pieces: 5, type: 'stat', value: 1 },
          ],
        },
        sets: [
          { id: 'scarecrow', nameKey: 'armor_set.scarecrow.name', level: 1, weightClass: 'light', stat: 'agi', items: [] },
          { id: 'fox', nameKey: 'armor_set.fox.name', level: 2, weightClass: 'light', stat: 'agi', items: [] },
        ],
      },
    });
    renderCraft(root, { onBack: vi.fn() });
    await settle();

    const armorFilter = root.querySelector('.craft-branch-card[data-branch="armor"]');
    armorFilter.click();
    await settle();

    const groups = [...root.querySelectorAll('.craft-set-group')];
    expect(groups).toHaveLength(2);
    expect(groups[0].querySelector('.craft-set-group-name').textContent).toBe(
      t('armor_set.scarecrow.name'),
    );

    const head = groups[0].querySelector('.craft-set-group-head');
    head.dispatchEvent(new Event('focusin', { bubbles: true }));
    const tooltip = root.querySelector('.craft-set-tooltip');
    expect(tooltip.hidden).toBe(false);
    expect(tooltip.textContent).toContain(
      t('ui.set.tier', { pieces: 3, effect: `+1 ${t('ui.set.bonus.ap')}` }),
    );
    expect(tooltip.textContent).toContain(t('ui.craft.set_bonus.title'));
    expect(tooltip.querySelectorAll('.craft-set-tooltip-tier.set-tier-inactive')).toHaveLength(3);
  });

  it('uses the workshop tab icons from the art 31 atlas', async () => {
    mockCraftLoad({ recipes: [CRAFT_AMMO], activeJob: null });
    renderCraft(root, { onBack: vi.fn() });
    await settle();

    const iconSrc = (selector) =>
      root.querySelector(`${selector} .craft-tab-icon`).getAttribute('src');
    expect(iconSrc('.craft-tab-craft')).toBe('/assets/icons/ui/craft_tab_craft.png');
    expect(iconSrc('.craft-tab-upgrades')).toBe('/assets/icons/ui/craft_tab_upgrades.png');
    expect(iconSrc('.craft-tab-training')).toBe('/assets/icons/ui/craft_tab_training.png');
  });

  it('offers a level-direction sort toggle in the recipe grid', async () => {
    mockCraftLoad({ recipes: [CRAFT_AMMO], activeJob: null });
    renderCraft(root, { onBack: vi.fn() });
    await settle();

    const sortBtn = root.querySelector('.craft-sort-btn');
    expect(sortBtn.textContent).toBe(t('ui.craft.sort.level'));
    sortBtn.click();
    expect(root.querySelector('.craft-sort-btn').textContent).toBe(
      t('ui.craft.sort.level_desc'),
    );
  });

  it('shows weapon upgrades in the workshop tab with prices and effects', async () => {
    mockCraftLoad({ recipes: [CRAFT_AMMO], activeJob: null });
    api.getInventory.mockResolvedValue(upgradeInventory());
    api.upgradeItem.mockResolvedValue({
      status: 200,
      data: {
        character: { ...CHARACTER, money: 850, level: 2 },
        inventory: upgradeInventory().data.items,
        price: 150,
        stat: 'accuracy',
        level: 1,
      },
    });
    renderCraft(root, { onBack: vi.fn() });
    await settle();

    const upgradeTab = [...root.querySelectorAll('.craft-tab')].find(
      (btn) => btn.textContent === t('ui.craft.tab.upgrades'),
    );
    expect(upgradeTab).toBeTruthy();
    upgradeTab.click();
    await settle();

    // v0.75: a weapon is selected in the picker and its three attachment
    // slots are drawn as a schematic.
    expect(root.querySelectorAll('.upgrade-weapon-pick')).toHaveLength(1);
    expect(root.querySelectorAll('.upgrade-slot')).toHaveLength(3);
    const slotIcons = [...root.querySelectorAll('.upgrade-slot-icon')].map((node) =>
      node.getAttribute('src'),
    );
    expect(slotIcons).toEqual([
      '/assets/icons/upgrades/muzzle_1.png',
      '/assets/icons/upgrades/scope_1.png',
      '/assets/icons/upgrades/magazine_1.png',
    ]);
    expect(
      root.querySelector('.upgrade-slot[data-stat="accuracy"] .upgrade-slot-quality')
        .textContent,
    ).toBe(t('ui.craft.upgrade.quality', { quality: 'I' }));
    expect(
      root.querySelector('.upgrade-slot[data-stat="accuracy"] .upgrade-slot-part')
        .textContent,
    ).toBe(t('ui.craft.upgrade.slot.accuracy'));
    expect(
      root.querySelector('.upgrade-slot[data-stat="magazine"] .upgrade-slot-part')
        .textContent,
    ).toBe(t('ui.craft.upgrade.slot.magazine'));
    expect(root.textContent).toContain(
      t('ui.craft.upgrade.summary', {
        level: 0,
        max: 3,
        current: '+0%',
        next: '+2%',
      }),
    );
    expect(root.textContent).toContain(t('ui.craft.upgrade.cost', { price: 150 }));

    const accuracySlot = root.querySelector('.upgrade-slot[data-stat="accuracy"]');
    accuracySlot.querySelector('.upgrade-btn').click();
    await settle();

    expect(api.upgradeItem).toHaveBeenCalledWith(7, 'accuracy');
    expect(root.querySelector('.location-action-message').textContent).toBe(
      t('ui.craft.upgrade.done', {
        name: t('item.ak74.name'),
        stat: t('ui.inventory.upgrade.accuracy'),
        value: '+2%',
      }),
    );
  });

  it('switches the upgrade schematic when another weapon is picked', async () => {
    mockCraftLoad({ recipes: [CRAFT_AMMO], activeJob: null });
    const second = {
      ...upgradeInventory().data.items[0],
      inventoryId: 8,
      itemId: 'pm_pistol',
      item: {
        ...upgradeInventory().data.items[0].item,
        id: 'pm_pistol',
        nameKey: 'item.pm_pistol.name',
      },
      upgradeOptions: [
        { stat: 'accuracy', level: 1, maxLevel: 3, price: 120, perLevel: 2, unit: 'percent' },
        { stat: 'magazine', level: 0, maxLevel: 3, price: 120, perLevel: 1, unit: 'flat' },
      ],
    };
    api.getInventory.mockResolvedValue({
      status: 200,
      data: { items: [...upgradeInventory().data.items, second] },
    });
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    const upgradeTab = [...root.querySelectorAll('.craft-tab')].find(
      (btn) => btn.textContent === t('ui.craft.tab.upgrades'),
    );
    upgradeTab.click();
    await settle();

    const picks = [...root.querySelectorAll('.upgrade-weapon-pick')];
    expect(picks).toHaveLength(2);
    expect(picks[0].classList.contains('active')).toBe(true);
    expect(root.querySelector('.upgrade-schematic-name').textContent).toBe(
      t('item.ak74.name'),
    );

    picks[1].click();
    await settle();
    expect(root.querySelectorAll('.upgrade-weapon-pick')[1].classList.contains('active')).toBe(
      true,
    );
    expect(root.querySelector('.upgrade-schematic-name').textContent).toBe(
      t('item.pm_pistol.name'),
    );
    // Accuracy is already level 1, so the slot previews quality II.
    expect(
      root.querySelector('.upgrade-slot[data-stat="accuracy"] .upgrade-slot-icon')
        .getAttribute('src'),
    ).toBe('/assets/icons/upgrades/muzzle_2.png');
    // Melee is the only category with fewer slots; firearms still show the
    // slots they actually have.
    expect(root.querySelectorAll('.upgrade-slot')).toHaveLength(2);
  });

  it('shows a damage slot for melee weapons instead of accuracy', async () => {
    mockCraftLoad({ recipes: [CRAFT_AMMO], activeJob: null });
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        items: [
          {
            inventoryId: 9,
            itemId: 'hunting_knife',
            qty: 1,
            equippedSlot: 'weapon',
            condition: { current: 100, max: 100, base: 100, accuracy: 0, magazine: 0, range: 0, damage: 0 },
            upgradeOptions: [
              { stat: 'damage', level: 0, maxLevel: 3, price: 100, perLevel: 10, unit: 'percent' },
            ],
            item: {
              id: 'hunting_knife',
              nameKey: 'item.hunting_knife.name',
              type: 'weapon',
              weaponCategory: 'melee',
              icon: '🔪',
              iconImage: '/assets/icons/equipment/hunting_knife.png',
            },
          },
        ],
      },
    });
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    const upgradeTab = [...root.querySelectorAll('.craft-tab')].find(
      (btn) => btn.textContent === t('ui.craft.tab.upgrades'),
    );
    upgradeTab.click();
    await settle();

    const slots = [...root.querySelectorAll('.upgrade-slot')];
    expect(slots).toHaveLength(1);
    expect(slots[0].dataset.stat).toBe('damage');
    expect(slots[0].querySelector('.upgrade-slot-title').textContent).toBe(
      t('ui.inventory.upgrade.damage'),
    );
    expect(slots[0].querySelector('.upgrade-slot-part').textContent).toBe(
      t('ui.craft.upgrade.slot.damage'),
    );
    expect(slots[0].querySelector('.upgrade-slot-icon').getAttribute('src')).toBe(
      '/assets/icons/upgrades/melee_1.png',
    );
    expect(slots[0].querySelector('.upgrade-summary').textContent).toContain(
      t('ui.craft.upgrade.summary', {
        level: 0,
        max: 3,
        current: '+0%',
        next: '+10%',
      }),
    );
  });

  it('collects a finished job and refreshes the recipes', async () => {
    const ready = jobFixture({
      finishesAt: new Date(Date.now() - 1000).toISOString(),
      remainingMs: 0,
      ready: true,
    });
    mockCraftLoad({
      recipes: [{ ...CRAFT_AMMO, canCraft: false, error: 'job_in_progress' }],
      activeJob: ready,
    });
    api.claimCraft.mockResolvedValue({
      status: 200,
      data: {
        character: { ...CHARACTER, money: 1000, level: 2 },
        inventory: craftInventory().data.items,
        output: { itemId: 'ammo_light', qty: 2 },
      },
    });
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    // The post-claim reload has no active job.
    api.getCraft.mockResolvedValue({ status: 200, data: { recipes: [CRAFT_AMMO], activeJob: null } });
    const claimBtn = root.querySelector('.craft-job .craft-btn');
    expect(claimBtn.disabled).toBe(false);
    claimBtn.click();
    await settle();

    expect(api.claimCraft).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.craft-job')).toBeNull();
    expect(root.querySelector('.location-action-message').textContent).toBe(
      t('ui.craft.job.claimed', { name: t('item.ammo_light.name') }),
    );
  });
});

describe('workshop training tab', () => {
  it('lists the catalog and learns a recipe through the API', async () => {
    const training = [
      {
        recipeId: 'craft_ammo_light',
        nameKey: 'recipe.craft_ammo_light.name',
        descriptionKey: 'recipe.craft_ammo_light.desc',
        price: 25,
        requirements: { level: 2 },
        output: {
          itemId: 'ammo_light',
          qty: 2,
          nameKey: 'item.ammo_light.name',
          type: 'ammo',
        },
        known: false,
        canBuy: true,
      },
      {
        recipeId: 'craft_medkit',
        nameKey: 'recipe.craft_medkit.name',
        descriptionKey: 'recipe.craft_medkit.desc',
        price: 0,
        requirements: { level: 1 },
        output: {
          itemId: 'medkit',
          qty: 1,
          nameKey: 'item.medkit.name',
          type: 'consumable',
        },
        known: true,
        canBuy: false,
        error: 'already_known',
      },
    ];
    mockCraftLoad({ recipes: [], training, activeJob: null });
    api.trainRecipe.mockResolvedValue({
      status: 200,
      data: {
        character: { ...CHARACTER, money: 75 },
        recipeId: 'craft_ammo_light',
        knownRecipeIds: ['craft_ammo_light'],
      },
    });
    const onCharacterUpdated = vi.fn();
    const root = document.createElement('div');

    renderCraft(root, { onBack: vi.fn(), onCharacterUpdated });
    await settle();
    root.querySelector('.craft-tab-training').click();
    await settle();

    expect(root.querySelectorAll('.craft-training-row')).toHaveLength(2);
    // The five-column training row needs the full width; inside the two-column
    // recipe grid the title wrapped and the button left the row border.
    expect(root.querySelector('.craft-recipes').classList.contains('craft-training-list')).toBe(
      true,
    );
    expect(root.textContent).toContain(t('ui.craft.training.free'));
    expect(root.textContent).toContain(t('ui.craft.training.known'));
    const learnBtn = root.querySelector('.craft-training-btn');
    expect(learnBtn.disabled).toBe(false);
    learnBtn.click();
    await settle();

    expect(api.trainRecipe).toHaveBeenCalledWith('craft_ammo_light');
    expect(onCharacterUpdated).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.location-action-message').textContent).toBe(
      t('ui.craft.training.done', { name: t('recipe.craft_ammo_light.name') }),
    );
  });
});

describe('location arena entry', () => {
  const ZARYA = {
    id: 'zarya',
    nameKey: 'location.zarya.name',
    type: 'city',
    dangerLevel: 1,
    descriptionKey: 'location.zarya.desc',
    ambientKeys: [],
    npcIds: [],
    actors: [],
    connections: [],
    isCurrent: true,
    shopId: 'zarya_shop',
  };

  function mockLocationPage() {
    api.getLocation.mockResolvedValue({ status: 200, data: ZARYA });
    api.getWorld.mockResolvedValue({ status: 200, data: { current: 'zarya' } });
    api.getCharacter.mockResolvedValue({ status: 200, data: { character: CHARACTER } });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getDungeonCurrent.mockResolvedValue({ status: 404, data: null });
    api.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });
  }

  it('shows the radiation rate next to HP on a contaminated location', async () => {
    const MINE = {
      ...ZARYA,
      id: 'haunted_mine_west',
      nameKey: 'location.haunted_mine_west.name',
      type: 'mine',
      isCurrent: true,
      shopId: null,
      radiation: { min: 1, max: 2 },
    };
    api.getLocation.mockResolvedValue({ status: 200, data: MINE });
    api.getWorld.mockResolvedValue({ status: 200, data: { current: 'haunted_mine_west' } });
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: {
        character: {
          ...CHARACTER,
          location_id: 'haunted_mine_west',
          radiation: { range: { min: 1, max: 2 }, protection: 6, damage: 0 },
        },
      },
    });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getDungeonCurrent.mockResolvedValue({ status: 404, data: null });
    api.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });
    api.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [], active: [], completed: [] },
    });

    renderLocation(root, 'haunted_mine_west', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();

    const chip = root.querySelector('.location-radiation');
    expect(chip).toBeTruthy();
    expect(chip.textContent).toContain('1–2');
    expect(chip.getAttribute('title')).toContain(
      t('ui.character.radiation', { min: 1, max: 2, protection: 6 }),
    );
  });

  it('shows the repeatable Arena in Zarya without an active trial quest', async () => {
    mockLocationPage();
    const onArena = vi.fn();

    renderLocation(root, 'zarya', {
      onMap: vi.fn(),
      onCharacter: vi.fn(),
      onArena,
    });
    await settle();

    const arenaBtn = [...root.querySelectorAll('button')].find(
      (button) => button.textContent === t('ui.location.button.arena'),
    );
    expect(arenaBtn).toBeTruthy();
    const stage = root.querySelector('.location-stage');
    expect(stage?.firstElementChild).toBe(root.querySelector('.location-scene'));
    const strip = stage?.querySelector('.scene-command-strip');
    expect(strip).toBeTruthy();
    expect(arenaBtn.closest('.scene-command-strip')).toBe(strip);
    expect(arenaBtn.querySelector('.ui-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/city/arena.png',
    );
    expect(arenaBtn.querySelector('.ui-icon')?.classList.contains('city-action-icon')).toBe(true);
    expect(root.querySelector('.location-actions .arena-open-btn')).toBeNull();
    arenaBtn.click();
    expect(onArena).toHaveBeenCalledTimes(1);
  });

  it('does not open the daily city report popup on the city screen', async () => {
    mockLocationPage();
    api.getCityReport.mockResolvedValue({
      status: 200,
      data: { report: { nameKey: 'location.zarya.name', messageKey: 'ui.city.report.idle', prosperity: 50, crime: 10 } },
    });
    renderLocation(root, 'zarya', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();
    expect(api.getCityReport).not.toHaveBeenCalled();
    expect(document.querySelector('.city-report-overlay')).toBeNull();
  });

  it('guides a new character to the Location button and Koval', async () => {
    document.body.innerHTML = '<nav id="game-nav"><button type="button" class="game-nav-btn" data-nav="location"></button></nav><section id="root"></section>';
    const onboardingRoot = document.getElementById('root');
    const navButton = document.querySelector('#game-nav [data-nav="location"]');
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({
      status: 200,
      data: {
        available: [{ questId: 'wake_up', nameKey: 'quest.wake_up.name', status: 'available' }],
        active: [],
        completed: [],
      },
    });
    const onLocation = vi.fn();
    renderCharacter(onboardingRoot, { ...CHARACTER, level: 1, xp: 0 }, { onLocation });
    await settle();

    const callout = onboardingRoot.querySelector('.char-onboarding');
    expect(callout).toBeTruthy();
    expect(callout.hidden).toBe(false);
    expect(callout.textContent).toContain(t('ui.onboarding.go_location'));
    expect(callout.textContent).toContain(t('ui.onboarding.talk_koval'));
    expect(navButton.classList.contains('onboarding-target')).toBe(true);
    callout.querySelector('.onboarding-go-location').click();
    expect(onLocation).toHaveBeenCalledTimes(1);
  });

  it('hides the starter guide once wake_up is turned in', async () => {
    document.body.innerHTML = '<nav id="game-nav"><button type="button" class="game-nav-btn" data-nav="location"></button></nav><section id="root"></section>';
    const onboardingRoot = document.getElementById('root');
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [], active: [], completed: [{ questId: 'wake_up', status: 'turned_in' }] },
    });
    renderCharacter(onboardingRoot, { ...CHARACTER, level: 1, xp: 10 }, { onLocation: vi.fn() });
    await settle();
    expect(onboardingRoot.querySelector('.char-onboarding').hidden).toBe(true);
    expect(document.querySelector('#game-nav [data-nav="location"]').classList.contains('onboarding-target')).toBe(false);
  });

  it('highlights Koval on the Zarya scene for a new character', async () => {
    api.getLocation.mockResolvedValue({
      status: 200,
      data: {
        ...ZARYA,
        npcIds: ['koval', 'vera'],
      },
    });
    api.getWorld.mockResolvedValue({ status: 200, data: { current: 'zarya', locations: [] } });
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, level: 1, xp: 0 } },
    });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getDungeonCurrent.mockResolvedValue({ status: 404, data: null });
    api.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });
    api.getQuests.mockResolvedValue({
      status: 200,
      data: {
        available: [{ questId: 'wake_up', status: 'available' }],
        active: [],
        completed: [],
      },
    });
    renderLocation(root, 'zarya', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();
    const hint = root.querySelector('.location-onboarding');
    expect(hint).toBeTruthy();
    expect(hint.hidden).toBe(false);
    expect(hint.textContent).toContain(t('ui.onboarding.location_hint'));
    expect(root.querySelector('.scene-npc[data-npc-id="koval"]').classList.contains('onboarding-target')).toBe(true);
    expect(root.querySelector('.location-hotspot[data-target="koval"]').classList.contains('onboarding-target')).toBe(true);
  });


  it('equips an item dragged from the inventory onto its matching character slot', async () => {
    const jacket = {
      inventoryId: 9,
      qty: 1,
      equippedSlot: null,
      item: {
        id: 'leather_jacket',
        nameKey: 'item.leather_jacket.name',
        type: 'armor',
        slot: 'jacket',
        price: 80,
        weight: 3,
      },
    };
    api.getInventory.mockResolvedValue({
      status: 200,
      data: { equipped: {}, items: [jacket] },
    });
    api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
    api.equipItem.mockResolvedValue({
      status: 200,
      data: {
        equipped: { jacket: { inventoryId: 9 } },
        inventory: [{ ...jacket, equippedSlot: 'jacket' }],
      },
    });
    renderCharacter(root, CHARACTER, {});
    await settle();
    await settle();

    const card = root.querySelector('.inv-item[data-inventory-id="9"]');
    expect(card).toBeTruthy();
    expect(card.draggable).toBe(true);
    const icon = card.querySelector('img');
    if (icon) expect(icon.draggable).toBe(false);

    const data = {};
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData(kind, value) { data[kind] = value; },
      getData(kind) { return data[kind] ?? ''; },
    };
    const dragstart = new Event('dragstart', { bubbles: true, cancelable: true });
    Object.defineProperty(dragstart, 'dataTransfer', { value: dataTransfer });
    card.dispatchEvent(dragstart);
    expect(document.body.classList.contains('is-dragging-item')).toBe(true);
    const slot = root.querySelector('.char-doll-slot[data-slot="jacket"]');
    expect(slot).toBeTruthy();
    expect(slot.classList.contains('drag-compatible')).toBe(true);

    const dragover = new Event('dragover', { bubbles: true, cancelable: true });
    Object.defineProperty(dragover, 'dataTransfer', { value: dataTransfer });
    slot.dispatchEvent(dragover);
    expect(slot.classList.contains('drag-over')).toBe(true);

    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: dataTransfer });
    slot.dispatchEvent(drop);
    await settle();
    expect(api.equipItem).toHaveBeenCalledWith(9);
    expect(document.body.classList.contains('is-dragging-item')).toBe(false);
  });

  it('renders the NPC conversation window with colour-coded expandable quests and sounds', async () => {
    api.getLocation.mockResolvedValue({
      status: 200,
      data: { ...ZARYA, npcIds: ['koval'], npcPortraits: {} },
    });
    api.getWorld.mockResolvedValue({ status: 200, data: { current: 'zarya' } });
    api.getCharacter.mockResolvedValue({ status: 200, data: { character: CHARACTER } });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getDungeonCurrent.mockResolvedValue({ status: 404, data: null });
    api.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });
    const questData = {
      available: [
        {
          questId: 'side_job',
          nameKey: 'quest.wake_up.name',
          descriptionKey: 'quest.wake_up.desc',
          giverNpcId: 'koval',
          status: 'available',
          canStart: true,
          objectives: [
            {
              type: 'fetch',
              targetId: 'rope',
              count: 2,
              descriptionKey: 'quest.wake_up.obj',
              targetNameKey: 'item.rope.name',
              targetIconImage: '/assets/icons/loot/rope.png',
            },
          ],
          rewards: { xp: 10, money: 0, reputation: 0, items: [] },
        },
        {
          questId: 'strange_spores',
          nameKey: 'quest.arena_trial.name',
          descriptionKey: 'quest.arena_trial.desc',
          giverNpcId: 'koval',
          status: 'available',
          canStart: true,
          objectives: [],
          rewards: { xp: 20, money: 0, reputation: 0, items: [] },
        },
        {
          questId: 'locked_job',
          nameKey: 'quest.workshop_basics.name',
          descriptionKey: 'quest.workshop_basics.desc',
          giverNpcId: 'koval',
          status: 'available',
          canStart: false,
          reason: 'previous',
          previousQuests: ['strange_spores'],
          objectives: [],
          rewards: { xp: 0, money: 0, reputation: 0, items: [] },
        },
      ],
      active: [],
      completed: [
        {
          questId: 'done_job',
          nameKey: 'quest.rat_plague.name',
          descriptionKey: 'quest.rat_plague.desc',
          giverNpcId: 'koval',
          status: 'completed',
          objectives: [],
          rewards: { xp: 30, money: 10, reputation: 0, items: [] },
        },
      ],
    };
    api.getQuests.mockResolvedValue({ status: 200, data: questData });
    api.getNpc.mockResolvedValue({
      status: 200,
      data: {
        npc: {
          id: 'koval',
          nameKey: 'npc.koval.name',
          role: 'blacksmith',
          line: 'Труба сама себя не поднимет.',
          professionId: 'engineer',
          isProfessionMaster: true,
        },
      },
    });
    api.startQuest.mockResolvedValue({ status: 200, data: { quests: [] } });
    api.claimQuest.mockResolvedValue({
      status: 200,
      data: {
        character: { ...CHARACTER, xp: 130 },
        rewards: { xp: 30, money: 10, reputation: 0, items: [] },
      },
    });
    const acceptSpy = vi.spyOn(audio, 'playQuestAccept').mockImplementation(() => {});
    const completeSpy = vi.spyOn(audio, 'playQuestComplete').mockImplementation(() => {});

    renderLocation(root, 'zarya', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();
    root.querySelector('.scene-npc[data-npc-id="koval"]').click();
    await settle();

    const dialog = document.querySelector('.npc-dialog');
    expect(dialog).toBeTruthy();
    expect(dialog.querySelector('.npc-dialog-avatar .npc-dialog-portrait')).toBeTruthy();
    expect(dialog.querySelector('.npc-dialog-name').textContent).toBe(t('npc.koval.name'));
    expect(dialog.querySelector('.npc-dialog-role').textContent).toBe(t('ui.npc.role.blacksmith'));

    const cards = [...dialog.querySelectorAll('.npc-quest-card')];
    expect(cards).toHaveLength(4);
    const tone = (id) => dialog.querySelector(`.npc-quest-card[data-quest-id="${id}"]`).className;
    expect(tone('side_job')).toContain('tone-simple');
    expect(tone('strange_spores')).toContain('tone-story');
    expect(tone('locked_job')).toContain('tone-locked');
    expect(tone('done_job')).toContain('tone-ready');

    const sideToggle = dialog.querySelector('.npc-quest-card[data-quest-id="side_job"] .npc-quest-toggle');
    const sideBody = dialog.querySelector('.npc-quest-card[data-quest-id="side_job"] .npc-quest-body');
    expect(sideBody.hidden).toBe(true);
    sideToggle.click();
    expect(sideBody.hidden).toBe(false);
    expect(sideToggle.getAttribute('aria-expanded')).toBe('true');
    expect(sideBody.textContent).toContain(t('quest.wake_up.desc'));
    const itemIcon = sideBody.querySelector('.npc-quest-item-icon');
    expect(itemIcon).toBeTruthy();
    expect(itemIcon.getAttribute('title')).toContain(t('item.rope.name'));
    expect(itemIcon.dataset.tooltip).toContain(t('item.rope.name'));
    expect(sideBody.querySelector('.npc-quest-take').textContent).toBe(t('ui.quest.take'));
    sideBody.querySelector('.npc-quest-take').click();
    await settle();
    expect(api.startQuest).toHaveBeenCalledWith('side_job');
    expect(acceptSpy).toHaveBeenCalledTimes(1);

    const doneToggle = dialog.querySelector('.npc-quest-card[data-quest-id="done_job"] .npc-quest-toggle');
    doneToggle.click();
    const claimBtn = dialog.querySelector('.npc-quest-card[data-quest-id="done_job"] .npc-quest-claim');
    expect(claimBtn.textContent).toBe(t('ui.quest.claim'));
    claimBtn.click();
    await settle();
    expect(api.claimQuest).toHaveBeenCalledWith('done_job');
    expect(completeSpy).toHaveBeenCalledTimes(1);
    expect(claimBtn.classList.contains('npc-quest-action')).toBe(true);
    acceptSpy.mockRestore();
    completeSpy.mockRestore();
    document.querySelector('.npc-dialog-overlay')?.remove();
  });

  it('shows a static scene when a location has a background but no hotspots', async () => {
    const OLD_CROSSING = {
      ...ZARYA,
      id: 'old_crossing',
      nameKey: 'location.old_crossing.name',
      type: 'road',
      isCurrent: true,
      shopId: null,
    };
    api.getLocation.mockResolvedValue({ status: 200, data: OLD_CROSSING });
    api.getWorld.mockResolvedValue({ status: 200, data: { current: 'old_crossing' } });
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, location_id: 'old_crossing' } },
    });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getDungeonCurrent.mockResolvedValue({ status: 404, data: null });
    api.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });

    renderLocation(root, 'old_crossing', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();

    const scene = root.querySelector('.location-scene');
    expect(scene).toBeTruthy();
    expect(scene.querySelector('.location-scene-img')?.getAttribute('src')).toBe(
      '/assets/battle-bg/old_crossing.png',
    );
    expect(scene.querySelectorAll('.location-hotspot')).toHaveLength(0);
  });

  it('renders POI props directly on the location scene', async () => {
    const OLD_CROSSING = {
      ...ZARYA,
      id: 'old_crossing',
      nameKey: 'location.old_crossing.name',
      type: 'road',
      isCurrent: true,
      shopId: null,
      pois: [
        {
          id: 16,
          siteKey: 'ruin',
          titleKey: 'poi.site.ruin.title',
          descriptionKey: 'poi.site.ruin.desc',
        },
        {
          id: 17,
          siteKey: 'abandoned',
          titleKey: 'poi.site.abandoned.title',
          descriptionKey: 'poi.site.abandoned.desc',
        },
        {
          id: 18,
          siteKey: 'tracks',
          titleKey: 'poi.site.tracks.title',
          descriptionKey: 'poi.site.tracks.desc',
        },
      ],
    };
    api.getLocation.mockResolvedValue({ status: 200, data: OLD_CROSSING });
    api.getWorld.mockResolvedValue({ status: 200, data: { current: 'old_crossing' } });
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, location_id: 'old_crossing' } },
    });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getDungeonCurrent.mockResolvedValue({ status: 404, data: null });
    api.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });
    api.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [], active: [], completed: [] },
    });

    renderLocation(root, 'old_crossing', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();

    const props = [...root.querySelectorAll('.location-scene .scene-poi')];
    expect(props).toHaveLength(3);
    const ruin = props.find((node) => node.dataset.poiId === '16');
    expect(ruin).toBeTruthy();
    expect(ruin.getAttribute('aria-label')).toContain(t('poi.site.ruin.title'));
    expect(ruin.querySelector('.scene-poi-img')?.getAttribute('src')).toBe(
      '/assets/poi/ruin_breach.png',
    );
    expect(ruin.querySelector('.scene-poi-badge')?.textContent).toBe('🔍');
    const tracks = props.find((node) => node.dataset.poiId === '18');
    expect(tracks?.querySelector('.scene-poi-img')?.getAttribute('src')).toBe(
      '/assets/poi/footprints.png',
    );
    // The occupancy grid must give every prop its own horizontal cell; a 96px
    // prop in two adjacent slots used to overlap.
    const lefts = props.map((node) => Number.parseFloat(node.style.left)).sort((a, b) => a - b);
    for (let i = 1; i < lefts.length; i += 1) {
      expect(lefts[i] - lefts[i - 1]).toBeGreaterThanOrEqual(15);
    }
    expect(Number.parseFloat(ruin.style.top)).toBeGreaterThan(50);
    expect(root.querySelector('.location-poi')).toBeNull();

    api.searchPoi.mockResolvedValue({
      status: 200,
      data: {
        outcome: 'loot',
        loot: [{ nameKey: 'item.medkit.name', qty: 2 }],
        character: { ...CHARACTER, location_id: 'old_crossing' },
      },
    });
    ruin.click();
    await settle();
    const found = root.querySelector('.location-scene .scene-poi-found');
    expect(found).toBeTruthy();
    expect(found.textContent).toBe(
      t('ui.location.poi.found', { loot: `${t('item.medkit.name')} ×2` }),
    );
    // The result stays at the object; the action-panel footer is not used.
    expect(root.querySelector('.location-action-message')?.textContent).toBe('');
  });

  it('draws exit arrows from world coordinates', async () => {
    const CONNECTED = {
      ...ZARYA,
      connections: [
        { to: 'pepel', type: 'road', nameKey: 'location.pepel.name', locationType: 'city' },
        { to: 'old_crossing', type: 'road', nameKey: 'location.old_crossing.name', locationType: 'road' },
      ],
    };
    api.getLocation.mockResolvedValue({ status: 200, data: CONNECTED });
    api.getWorld.mockResolvedValue({
      status: 200,
      data: {
        current: 'zarya',
        locations: [
          { id: 'zarya', coords: { x: 0, y: 0 } },
          { id: 'pepel', coords: { x: 100, y: 100 } },
          { id: 'old_crossing', coords: { x: -100, y: 50 } },
        ],
      },
    });
    api.getCharacter.mockResolvedValue({ status: 200, data: { character: CHARACTER } });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getDungeonCurrent.mockResolvedValue({ status: 404, data: null });
    api.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });
    api.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [], active: [], completed: [] },
    });

    renderLocation(root, 'zarya', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();

    expect(root.querySelectorAll('.scene-exit')).toHaveLength(2);
    expect(root.querySelector('.scene-exit-SE')?.dataset.tooltip).toContain(
      t('location.pepel.name'),
    );
    expect(root.querySelector('.scene-exit-SW')?.dataset.tooltip).toContain(
      t('location.old_crossing.name'),
    );
    expect(root.querySelector('.scene-exit-SE')?.getAttribute('title')).toContain(
      t('location.pepel.name'),
    );
    expect(root.querySelector('.location-connections')).toBeNull();
  });

  it('shows the caravan intercept button on a road location', async () => {
    const ASH_ROAD = {
      ...ZARYA,
      id: 'ash_road',
      nameKey: 'location.ash_road.name',
      type: 'road',
      isCurrent: true,
      shopId: null,
      caravans: [
        {
          id: 7,
          itemId: 'nsv_utes',
          nameKey: 'item.nsv_utes.name',
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          guards: 3,
        },
      ],
    };
    api.getLocation.mockResolvedValue({ status: 200, data: ASH_ROAD });
    api.getWorld.mockResolvedValue({ status: 200, data: { current: 'ash_road' } });
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, location_id: 'ash_road' } },
    });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getDungeonCurrent.mockResolvedValue({ status: 404, data: null });
    api.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });

    renderLocation(root, 'ash_road', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();

    const button = root.querySelector('.caravan-open-btn');
    expect(button).toBeTruthy();
    expect(button.textContent).toBe(
      t('ui.location.button.caravan', { item: t('item.nsv_utes.name') }),
    );
    const scene = root.querySelector('.scene-activity.kind-caravan');
    expect(scene).toBeTruthy();
    expect(scene.querySelector('.scene-activity-stage.kind-caravan')).toBeTruthy();
    expect(scene.getAttribute('aria-label')).toContain(t('item.nsv_utes.name'));
  });

  it('builds the faction-call vignette from the generated atlas panel', () => {
    const stage = buildSceneActivityStage('faction', {
      seed: 12345,
      controllingFaction: 'soviet',
    });
    expect(stage.classList.contains('has-art')).toBe(true);
    expect(stage.querySelector('.scene-activity-art')?.getAttribute('src')).toBe(
      '/assets/scene/faction_call.png',
    );
  });

  it('keeps place metadata in the action menu, not on the painting', async () => {
    api.getLocation.mockResolvedValue({ status: 200, data: ZARYA });
    api.getWorld.mockResolvedValue({ status: 200, data: { current: 'zarya' } });
    api.getCharacter.mockResolvedValue({ status: 200, data: { character: CHARACTER } });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getDungeonCurrent.mockResolvedValue({ status: 404, data: null });
    api.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });

    renderLocation(root, 'zarya', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();

    const actions = root.querySelector('.location-actions');
    expect(actions.querySelector('.location-scene-info')).toBeTruthy();
    expect(actions.textContent).toContain(t('ui.location.type.city'));
    expect(actions.textContent).toContain(t('ui.location.danger', { level: 1 }));
    expect(root.querySelector('.location-scene .location-scene-info')).toBeNull();

    const about = actions.querySelector('.scene-lore-btn');
    expect(about).toBeTruthy();
    about.click();
    expect(root.querySelector('#location-scene-lore').hidden).toBe(false);
  });

  it('renders a solo activity as a scene vignette and joins it', async () => {
    api.getLocation.mockResolvedValue({
      status: 200,
      data: { ...ZARYA, id: 'ash_road', nameKey: 'location.ash_road.name', type: 'road', isCurrent: true, shopId: null },
    });
    api.getWorld.mockResolvedValue({ status: 200, data: { current: 'ash_road' } });
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, location_id: 'ash_road' } },
    });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getDungeonCurrent.mockResolvedValue({ status: 404, data: null });
    api.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });
    api.getActivities.mockResolvedValue({
      status: 200,
      data: {
        activities: [
          {
            id: 7,
            kind: 'solo_battle',
            scope: 'solo',
            locationId: 'ash_road',
            locationNameKey: 'location.ash_road.name',
            titleKey: 'activity.solo_stalker_ambush.title',
            descriptionKey: 'activity.solo_stalker_ambush.desc',
          },
        ],
      },
    });
    api.joinActivity.mockResolvedValue({
      status: 200,
      data: { battle: { id: 'battle-activity' } },
    });
    const onBattle = vi.fn();
    renderLocation(root, 'ash_road', { onMap: vi.fn(), onCharacter: vi.fn(), onBattle });
    await settle();

    const scene = root.querySelector('.scene-activity.kind-stalker');
    expect(scene).toBeTruthy();
    expect(scene.getAttribute('aria-label')).toContain(
      t('activity.solo_stalker_ambush.title'),
    );
    scene.click();
    await settle();
    expect(api.joinActivity).toHaveBeenCalledWith(7, 'ru');
    expect(onBattle).toHaveBeenCalledWith('battle-activity');
  });

  it('shows location NPCs as portrait buttons with a quest badge', async () => {
    api.getLocation.mockResolvedValue({
      status: 200,
      data: { ...ZARYA, npcIds: ['soviet_envoy'], npcPortraits: {} },
    });
    api.getWorld.mockResolvedValue({ status: 200, data: { current: 'zarya' } });
    api.getCharacter.mockResolvedValue({ status: 200, data: { character: CHARACTER } });
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getDungeonCurrent.mockResolvedValue({ status: 404, data: null });
    api.getDungeons.mockResolvedValue({ status: 200, data: { dungeons: [] } });
    api.getQuests.mockResolvedValue({
      status: 200,
      data: {
        available: [{ giverNpcId: 'soviet_envoy', canStart: true, status: 'available' }],
        active: [],
        completed: [],
      },
    });

    renderLocation(root, 'zarya', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();

    const button = [...root.querySelectorAll('.location-scene-npcs .scene-npc')].find(
      (entry) => entry.getAttribute('aria-label')?.includes(t('npc.soviet_envoy.name')),
    );
    expect(button).toBeTruthy();
    expect(button.getAttribute('aria-label')).toContain(t('ui.npc.role.envoy'));
    expect(button.querySelector('.scene-npc-flag').getAttribute('src')).toBe(
      '/assets/icons/factions/soviet.png',
    );
    expect(button.querySelector('.scene-npc-badge').textContent).toBe('?');
    expect(button.getAttribute('title')).toContain(t('npc.soviet_envoy.name'));
  });

  it('refreshes the enriched character after rest so city and character HP agree', async () => {
    mockLocationPage();
    const initial = {
      ...CHARACTER,
      hp_current: 60,
      hp_max: 80,
      hpBreakdown: { base: 65, equipment: 0, perk: 0, profession: 0, set: 10, food: 5, total: 80 },
    };
    const rawAfterRest = { ...CHARACTER, hp_current: 65, hp_max: 65 };
    const enrichedAfterRest = {
      ...initial,
      hp_current: 80,
      hp_max: 80,
    };
    api.getCharacter
      .mockResolvedValueOnce({ status: 200, data: { character: initial } })
      .mockResolvedValue({ status: 200, data: { character: enrichedAfterRest } });
    api.rest.mockResolvedValue({ status: 200, data: { character: rawAfterRest } });
    const onCharacterUpdated = vi.fn();
    renderLocation(root, 'zarya', {
      onMap: vi.fn(),
      onCharacter: vi.fn(),
      onCharacterUpdated,
    });
    await settle();
    expect(root.querySelector('.location-status .bar-label').textContent).toBe(
      t('ui.character.hp', { cur: 60, max: 80 }),
    );

    const restBtn = [...root.querySelectorAll('button')].find((button) =>
      button.textContent.includes(t('ui.location.button.rest')));
    expect(restBtn).toBeTruthy();
    restBtn.click();
    await settle();
    await settle();
    expect(api.rest).toHaveBeenCalledTimes(1);
    expect(api.getCharacter.mock.calls.length).toBeGreaterThanOrEqual(2);
    const last = onCharacterUpdated.mock.calls.at(-1)?.[0];
    expect(last.hp_max).toBe(80);
    expect(last.hp_current).toBe(80);
    expect(last.hpBreakdown.total).toBe(80);
    expect(root.querySelector('.location-status .bar-label').textContent).toBe(
      t('ui.character.hp', { cur: 80, max: 80 }),
    );
  });

  it('opens the change modal and calls the paid change endpoint', async () => {
    mockLocationPage();
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, profession: 'stalker', money: 1000 } },
    });
    api.getProfession.mockResolvedValue({
      status: 200,
      data: {
        current: 'stalker',
        level: 2,
        changeCost: 300,
        changeError: null,
        available: [
          {
            professionId: 'stalker',
            nameKey: 'profession.stalker.name',
            descriptionKey: 'profession.stalker.desc',
            effects: [{ type: 'hit_bonus_flat', value: 3 }],
            ability: {
              id: 'sneak',
              nameKey: 'ability.sneak.name',
              descriptionKey: 'ability.sneak.desc',
              iconImage: '/assets/icons/abilities/sneak.png',
              costAp: 4,
              costPsi: 0,
              cooldownRounds: 4,
            },
          },
          {
            professionId: 'medic',
            nameKey: 'profession.medic.name',
            descriptionKey: 'profession.medic.desc',
            effects: [{ type: 'max_hp_flat', value: 10 }],
            ability: {
              id: 'restore',
              nameKey: 'ability.restore.name',
              descriptionKey: 'ability.restore.desc',
              iconImage: '/assets/icons/abilities/restore.png',
              costAp: 6,
              costPsi: 0,
              cooldownRounds: 3,
            },
          },
          {
            professionId: 'engineer',
            nameKey: 'profession.engineer.name',
            descriptionKey: 'profession.engineer.desc',
            minLevel: 6,
            effects: [{ type: 'ap_flat', value: 2 }],
          },
        ],
      },
    });
    api.changeProfession.mockResolvedValue({
      status: 200,
      data: {
        character: { ...CHARACTER, profession: 'medic', money: 700 },
        cost: 300,
      },
    });
    const onCharacterUpdated = vi.fn();

    renderLocation(root, 'zarya', {
      onMap: vi.fn(),
      onCharacter: vi.fn(),
      onCharacterUpdated,
    });
    await settle();

    const changeBtn = root.querySelector('.profession-open-btn');
    expect(changeBtn).toBeTruthy();
    changeBtn.click();
    await settle();

    expect(document.body.textContent).toContain(t('ui.profession.change_title'));
    expect(document.body.textContent).toContain(
      t('ui.profession.warning_change', { cost: 300 }),
    );
    const currentBtn = document.querySelector('.profession-card.current .profession-choose-btn');
    expect(currentBtn.textContent).toBe(t('ui.profession.current_card'));
    expect(currentBtn.disabled).toBe(true);

    const medicCard = [...document.querySelectorAll('.profession-card')].find(
      (card) => card.textContent.includes(t('profession.medic.name')),
    );
    const abilityIcon = medicCard.querySelector('.profession-card-ability');
    expect(abilityIcon).toBeTruthy();
    expect(abilityIcon.querySelector('img').getAttribute('src')).toBe(
      '/assets/icons/abilities/restore.png',
    );
    expect(abilityIcon.title).toContain(t('ability.restore.name'));
    expect(abilityIcon.title).toContain(t('ability.restore.desc'));
    expect(abilityIcon.dataset.tooltip).toContain(t('ability.restore.name'));

    const engineerCard = [...document.querySelectorAll('.profession-card')].find(
      (card) => card.textContent.includes(t('profession.engineer.name')),
    );
    expect(engineerCard.querySelector('.profession-card-lock').textContent).toBe(
      t('ui.profession.unlock_level', { level: 6 }),
    );
    expect(engineerCard.querySelector('.profession-choose-btn').disabled).toBe(true);
    expect(engineerCard.querySelector('.profession-choose-btn').textContent).toBe(
      t('ui.profession.level_locked', { level: 6 }),
    );

    const switchBtn = [...document.querySelectorAll('.profession-choose-btn')].find(
      (button) => button.textContent === t('ui.profession.change_confirm'),
    );
    expect(switchBtn).toBeTruthy();
    switchBtn.click();
    await settle();

    expect(api.changeProfession).toHaveBeenCalledWith('medic');
    expect(onCharacterUpdated.mock.calls.at(-1)?.[0].profession).toBe('medic');
    expect(document.querySelector('.profession-overlay')).toBeNull();
  });

  it('lists the current character first and without an attack button', async () => {
    mockLocationPage();
    api.getLocation.mockResolvedValue({
      status: 200,
      data: {
        ...ZARYA,
        player: {
          id: 1,
          name: CHARACTER.name,
          factionId: 'soviet',
          factionNameKey: 'faction.soviet.name',
          icon: '☭',
          level: CHARACTER.level,
          hp: CHARACTER.hp_current,
          hpMax: CHARACTER.hp_max,
          profession: 'medic',
          isPlayer: true,
        },
        lanPlayers: [
          {
            id: 2,
            name: 'Лан-друг',
            factionId: 'soviet',
            factionNameKey: 'faction.soviet.name',
            icon: '☭',
            level: 4,
            hp: 90,
            hpMax: 90,
            profession: 'engineer',
            isLan: true,
            isPlayer: false,
          },
        ],
        actors: [
          {
            id: 55,
            nameKey: 'actor.name.1',
            factionId: 'usa',
            factionNameKey: 'faction.usa.name',
            icon: '🦅',
            level: 3,
            hp: 80,
            hpMax: 80,
            profession: 'mercenary',
            isPlayer: false,
          },
        ],
      },
    });

    renderLocation(root, 'zarya', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();

    const rows = [...document.querySelectorAll('.actor-row')];
    expect(rows).toHaveLength(3);
    expect(rows[0].classList.contains('actor-self')).toBe(true);
    expect(rows[0].textContent).toContain(CHARACTER.name);
    expect(rows[0].textContent).toContain(t('ui.location.players.you'));
    expect(rows[0].textContent).not.toContain(t('profession.medic.name'));
    expect(
      rows[0].querySelector('.nearby-profession-icon').getAttribute('src'),
    ).toBe('/assets/icons/professions/medic.png');
    expect(rows[0].querySelector('.actor-attack')).toBeNull();
    // LAN players are real characters: no attack button, but they are marked.
    expect(rows[1].textContent).toContain('Лан-друг');
    expect(rows[1].textContent).toContain(t('ui.location.players.lan'));
    expect(rows[1].textContent).not.toContain(t('profession.engineer.name'));
    expect(
      rows[1].querySelector('.nearby-profession-icon').getAttribute('src'),
    ).toBe('/assets/icons/professions/engineer.png');
    expect(rows[1].querySelector('.actor-attack')).toBeNull();
    // Stub NPC: profession is an icon only, weapon is never shown.
    expect(rows[2].textContent).not.toContain(t('profession.mercenary.name'));
    expect(
      rows[2].querySelector('.nearby-profession-icon').getAttribute('src'),
    ).toBe('/assets/icons/professions/mercenary.png');
    expect(rows[2].textContent).not.toContain(t('item.m1911a1.name'));
    expect(rows[2].querySelector('.actor-attack')).toBeTruthy();
    const attack = /** @type {HTMLButtonElement} */ (rows[2].querySelector('.actor-attack'));
    attack.click();
    const confirm = rows[2].querySelector('.nearby-confirm');
    expect(confirm?.classList.contains('hidden')).toBe(false);
    expect(attack.getAttribute('aria-expanded')).toBe('true');
    const confirmButtons = [...(confirm?.querySelectorAll('button') ?? [])];
    expect(confirmButtons.length).toBe(2);
    confirmButtons[0].click();
    expect(confirm?.classList.contains('hidden')).toBe(true);
    expect(attack.getAttribute('aria-expanded')).toBe('false');
  });

  it('marks humans green and advanced AI red in the nearby list', async () => {
    mockLocationPage();
    api.getLocation.mockResolvedValue({
      status: 200,
      data: {
        ...ZARYA,
        player: {
          id: 1,
          name: CHARACTER.name,
          factionId: 'soviet',
          factionNameKey: 'faction.soviet.name',
          icon: '☭',
          level: CHARACTER.level,
          hp: CHARACTER.hp_current,
          hpMax: CHARACTER.hp_max,
          profession: 'medic',
          isPlayer: true,
        },
        lanPlayers: [
          {
            id: 2,
            name: 'Лан-друг',
            factionId: 'soviet',
            factionNameKey: 'faction.soviet.name',
            icon: '☭',
            level: 4,
            hp: 90,
            hpMax: 90,
            profession: 'engineer',
            isLan: true,
            isPlayer: false,
          },
        ],
        agents: [
          {
            id: 'agent_12',
            nameKey: 'agent.12.name',
            factionId: 'europe',
            factionNameKey: 'faction.europe.name',
            icon: '★',
            level: 12,
            hp: 200,
            hpMax: 200,
            profession: 'killer',
            isPlayer: false,
            isLan: false,
            isAgent: true,
            advanced: true,
          },
          {
            id: 'agent_3',
            nameKey: 'agent.3.name',
            factionId: 'soviet',
            factionNameKey: 'faction.soviet.name',
            icon: '☭',
            level: 4,
            hp: 80,
            hpMax: 80,
            profession: 'producer',
            isPlayer: false,
            isLan: false,
            isAgent: true,
            advanced: false,
          },
        ],
        actors: [
          {
            id: 55,
            nameKey: 'actor.name.1',
            factionId: 'usa',
            factionNameKey: 'faction.usa.name',
            icon: '🦅',
            level: 3,
            hp: 80,
            hpMax: 80,
            profession: 'mercenary',
            isPlayer: false,
          },
        ],
      },
    });

    renderLocation(root, 'zarya', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();

    const dots = [...document.querySelectorAll('.nearby-row .nearby-dot')].map(
      (dot) => dot.className.replace('nearby-dot ', ''),
    );
    // self, LAN human → green; every simulated AI player → red (any level);
    // static NPC → grey.
    expect(dots).toEqual(['dot-online', 'dot-online', 'dot-advanced', 'dot-advanced', 'dot-npc']);
  });

  it('offers paid teleports and forwards the arrival to the shell', async () => {
    mockLocationPage();
    api.getTeleports.mockResolvedValue({
      status: 200,
      data: {
        routes: [
          {
            id: 'neutral_soviet',
            to: 'quiet_domes',
            nameKey: 'location.quiet_domes.name',
            factionId: 'soviet',
            fee: 20,
            canAfford: true,
          },
        ],
      },
    });
    api.teleport.mockResolvedValue({
      status: 200,
      data: {
        character: { ...CHARACTER, location_id: 'quiet_domes', money: 30 },
        toLocationId: 'quiet_domes',
        fee: 20,
      },
    });
    const onTraveled = vi.fn();
    renderLocation(root, 'zarya', {
      onMap: vi.fn(),
      onCharacter: vi.fn(),
      onTraveled,
    });
    await settle();
    const button = [...root.querySelectorAll('.location-actions .btn, .scene-command-strip .btn')].find((entry) =>
      entry.textContent.includes(t('ui.teleport.button')),
    );
    expect(button).toBeTruthy();
    button.click();
    const route = document.querySelector('.teleport-route');
    expect(route).toBeTruthy();
    // v1.96.1: destination name plus a faction territory and fee sub-line.
    expect(route.textContent).toContain(t('location.quiet_domes.name'));
    expect(route.textContent).toContain(t('faction.soviet.name'));
    expect(route.textContent).toContain('20');
    route.click();
    await settle();
    expect(api.teleport).toHaveBeenCalledWith('neutral_soviet');
    expect(onTraveled).toHaveBeenCalledWith(
      expect.objectContaining({ toLocationId: 'quiet_domes', fee: 20 }),
    );
  });

  it('auto-refreshes when a player walks into the location', async () => {
    const base = { ...ZARYA };
    await renderNearbyPanel(base, { refreshMs: 5 });
    expect(document.querySelector('.nearby-row')).toBeNull();
    expect(document.querySelector('.nearby-empty')).toBeTruthy();

    api.getLocation.mockResolvedValue({
      status: 200,
      data: {
        ...base,
        lanPlayers: [
          {
            id: 2,
            name: 'Лан-гость',
            factionId: 'soviet',
            factionNameKey: 'faction.soviet.name',
            icon: '☭',
            level: 4,
            hp: 90,
            hpMax: 90,
            profession: 'engineer',
            isLan: true,
            isPlayer: false,
          },
        ],
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 40));

    const row = document.querySelector('.nearby-row');
    expect(row?.textContent).toContain('Лан-гость');
    expect(row?.querySelector('.nearby-dot')?.className).toContain('dot-online');
  });

  it('puts faction reputation in the actor tooltip without HP', async () => {
    mockLocationPage();
    api.getFactionState.mockResolvedValue({
      status: 200,
      data: {
        membership: null,
        reputationMax: 100,
        factions: [{ id: 'usa', reputation: -15 }],
      },
    });
    api.getLocation.mockResolvedValue({
      status: 200,
      data: {
        ...ZARYA,
        actors: [
          {
            id: 55,
            nameKey: 'actor.name.1',
            factionId: 'usa',
            factionNameKey: 'faction.usa.name',
            icon: '🦅',
            level: 3,
            hp: 80,
            hpMax: 80,
            profession: 'mercenary',
            archetype: 'neutral',
            isPlayer: false,
          },
        ],
      },
    });

    renderLocation(root, 'zarya', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();

    const row = document.querySelector('.nearby-row');
    expect(row.dataset.tooltip).toContain(
      t('ui.location.players.reputation', { rep: -15 }),
    );
    expect(row.dataset.tooltip).not.toMatch(/\bHP\b|80\s*\/\s*80/);
    row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(document.querySelector('.nearby-tooltip.visible')).toBeTruthy();
  });

  it('collapses large actor lists behind a show-all button', async () => {
    mockLocationPage();
    const actors = Array.from({ length: 13 }, (_, index) => ({
      id: 100 + index,
      nameKey: 'actor.name.1',
      factionId: 'neutral',
      factionNameKey: 'ui.faction.neutral',
      icon: '•',
      level: 1,
      hp: 40,
      hpMax: 40,
      profession: 'scavenger',
      archetype: 'neutral',
      isPlayer: false,
    }));
    api.getLocation.mockResolvedValue({
      status: 200,
      data: { ...ZARYA, actors },
    });

    renderLocation(root, 'zarya', { onMap: vi.fn(), onCharacter: vi.fn() });
    await settle();

    expect(document.querySelectorAll('.nearby-row')).toHaveLength(12);
    const more = document.querySelector('.nearby-more');
    expect(more.textContent).toBe(t('ui.location.players.show_all', { n: 13 }));
    more.click();
    expect(document.querySelectorAll('.nearby-row')).toHaveLength(13);
  });

  it('offers help when a LAN player is fighting on the ally side', async () => {
    mockLocationPage();
    api.getLocation.mockResolvedValue({
      status: 200,
      data: {
        ...ZARYA,
        lanPlayers: [
          {
            id: 2,
            name: 'Лан-друг',
            factionId: 'soviet',
            factionNameKey: 'faction.soviet.name',
            icon: '☭',
            level: 4,
            hp: 90,
            hpMax: 90,
            profession: 'engineer',
            isLan: true,
            isPlayer: false,
          },
        ],
        activeBattles: [
          {
            id: 'battle-9',
            hostName: 'Лан-друг',
            canJoin: true,
            joined: false,
            participants: [
              { characterId: 2, name: 'Лан-друг', side: 'player', hp: 90, hpMax: 90 },
            ],
          },
        ],
      },
    });
    api.joinBattle.mockResolvedValue({
      status: 200,
      data: { state: { id: 'battle-9' } },
    });
    const onBattle = vi.fn();

    renderLocation(root, 'zarya', {
      onMap: vi.fn(),
      onCharacter: vi.fn(),
      onBattle,
    });
    await settle();

    const help = document.querySelector('.nearby-help');
    expect(help).toBeTruthy();
    expect(help.classList.contains('nearby-icon-btn')).toBe(true);
    expect(help.textContent).toBe('');
    expect(help.getAttribute('aria-label')).toBe(t('ui.location.players.help'));
    help.click();
    await settle();

    expect(api.joinBattle).toHaveBeenCalledWith('battle-9', 'ally', 'ru');
    expect(onBattle).toHaveBeenCalledWith('battle-9');
  });
});

describe('travel encounter', () => {
  it('puts the faction icon next to the name and confirms the attack', async () => {
    api.attackFactionNpc.mockResolvedValue({
      status: 201,
      data: { battleId: 'battle-1' },
    });
    const onAttack = vi.fn();
    const onPass = vi.fn();

    showTravelEncounter({
      factionId: 'soviet',
      factionNameKey: 'faction.soviet.name',
      icon: '?',
      npcId: 'soviet_patrol',
      nameKey: 'faction.soviet.npc.name',
      lineKey: 'faction.soviet.npc.line',
      mobId: 'soviet_patrol',
    }, { onAttack, onPass });

    const badge = document.querySelector('.encounter-faction');
    expect(badge).not.toBeNull();
    expect(badge.textContent).toBe('?');
    expect(document.querySelector('.encounter-name').textContent)
      .toBe(t('faction.soviet.npc.name'));

    badge.click();
    expect(document.querySelector('.encounter-confirm').classList.contains('hidden'))
      .toBe(false);
    document.querySelector('.encounter-confirm .btn-danger').click();
    await settle();

    expect(api.attackFactionNpc).toHaveBeenCalledWith('soviet_patrol', 'ru');
    expect(onAttack).toHaveBeenCalledWith('battle-1');
    expect(document.querySelector('.encounter-overlay')).toBeNull();
  });
});

describe('world activity rail', () => {
  it('renders a solo activity and joins its battle', async () => {
    api.getActivities.mockResolvedValue({
      status: 200,
      data: {
        activities: [
          {
            id: 7,
            kind: 'solo_battle',
            scope: 'solo',
            locationId: 'ash_road',
            locationNameKey: 'location.ash_road.name',
            titleKey: 'activity.solo_stalker_ambush.title',
            descriptionKey: 'activity.solo_stalker_ambush.desc',
            packSize: 2,
            createdAt: '2026-12-03T12:00:00.000Z',
            expiresAt: '2026-12-03T12:20:00.000Z',
          },
        ],
      },
    });
    api.joinActivity.mockResolvedValue({
      status: 200,
      data: { battle: { id: 'battle-activity' } },
    });
    const onBattle = vi.fn();
    resetRightRail();
    await renderWorldPanel({
      onBattle,
      onOpenFeed: vi.fn(),
    });
    expect(document.querySelector('.world-panel-title')?.textContent).toBe(
      t('ui.world.title'),
    );
    expect(document.body.textContent).toContain(
      t('activity.solo_stalker_ambush.title'),
    );
    document.querySelector('.world-activity-join').click();
    await settle();
    expect(api.joinActivity).toHaveBeenCalledWith(7, 'ru');
    expect(onBattle).toHaveBeenCalledWith('battle-activity');
    disposeWorldPanel();
    resetRightRail();
  });
});

describe('world chronicle', () => {
  it('renders live events, bosses and GM feed', async () => {
    api.getFeed.mockResolvedValue({
      status: 200,
      data: {
        now: '2026-12-03T12:00:00.000Z',
        world: [
          {
            event: {
              id: 'ash_front',
              nameKey: 'world.event.ash_front.name',
              descriptionKey: 'world.event.ash_front.desc',
              tone: 'danger',
            },
            windowEnd: '2026-12-03T12:30:00.000Z',
            locations: [{ id: 'coal_pit', nameKey: 'location.coal_pit.name' }],
          },
        ],
        bosses: [
          {
            dungeonId: 'coal_pit_mine',
            dungeonNameKey: 'dungeon.coal_mine.name',
            bossNameKey: 'dungeon.coal_mine.nest',
            spawnedAt: '2026-12-03T11:50:00.000Z',
          },
        ],
        battles: [
          {
            id: 'battle-1',
            locationId: 'zarya',
            locationNameKey: 'location.zarya.name',
            hostName: 'Тест',
            players: 2,
            mode: 'coop',
            createdAt: '2026-12-03T11:55:00.000Z',
          },
        ],
        events: [
          {
            id: 1,
            kind: 'mine_boss_killed',
            payload: {
              dungeonNameKey: 'dungeon.coal_mine.name',
              killer: 'Тест',
            },
            createdAt: '2026-12-03T11:59:00.000Z',
          },
        ],
      },
    });
    const onBack = vi.fn();
    await renderFeed(root, { onBack });
    disposeFeedScreen();
    expect(root.textContent).toContain(t('ui.feed.title'));
    expect(root.textContent).toContain(t('world.event.ash_front.name'));
    expect(root.textContent).toContain(t('dungeon.coal_mine.name'));
    expect(root.textContent).toContain(
      t('ui.feed.boss_killed', {
        mine: t('dungeon.coal_mine.name'),
        killer: 'Тест',
      }),
    );
    root.querySelector('.feed-header .btn-secondary').click();
    expect(onBack).toHaveBeenCalled();
  });
});

describe('mine map', () => {
  it('renders cells and starts a fight when walking into an uncleared cell', async () => {
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, location_id: 'coal_pit' } },
    });
    api.getDungeons.mockResolvedValue({
      status: 200,
      data: {
        dungeons: [
          {
            id: 'coal_pit_mine',
            nameKey: 'dungeon.coal_mine.name',
            descriptionKey: 'dungeon.coal_mine.desc',
            locationId: 'coal_pit',
            minLevel: 3,
            kind: 'mine',
            roomsCount: 2,
            bossNameKey: 'dungeon.coal_mine.nest',
            rooms: [
              {
                index: 0,
                type: 'safe',
                nameKey: 'dungeon.coal_mine.entrance',
                number: 900,
                depth: 0,
                neighbors: [1],
              },
              {
                index: 1,
                type: 'combat',
                nameKey: 'dungeon.coal_mine.gallery',
                depth: 1,
                neighbors: [0],
              },
            ],
          },
        ],
      },
    });
    api.getDungeonCurrent.mockResolvedValue({
      status: 200,
      data: {
        run: {
          id: 1,
          dungeonId: 'coal_pit_mine',
          currentRoom: 0,
          status: 'active',
          clearedRooms: [],
        },
        room: { type: 'safe', nameKey: 'dungeon.coal_mine.entrance' },
        activeBoss: {
          roomIndex: 1,
          roomNumber: 901,
          nameKey: 'dungeon.coal_mine.nest',
        },
      },
    });
    api.getDungeonBattle.mockResolvedValue({ status: 404, data: null });
    api.dungeonMove.mockResolvedValue({
      status: 200,
      data: {
        run: { id: 1, dungeonId: 'coal_pit_mine', currentRoom: 1, status: 'active' },
        room: { type: 'combat', nameKey: 'dungeon.coal_mine.gallery' },
        battle: { id: 'battle-mine' },
      },
    });
    const onBattle = vi.fn();

    await renderDungeon(root, { onBattle });
    expect(root.querySelectorAll('.dungeon-mine-cell')).toHaveLength(2);
    expect(root.textContent).toContain(t('ui.dungeon.room_number', { number: 900 }));
    expect(root.textContent).toContain(
      t('ui.dungeon.boss_alert', { name: t('dungeon.coal_mine.nest') }),
    );

    const cells = [...root.querySelectorAll('.dungeon-mine-cell')];
    cells[1].click();
    await settle();

    expect(api.dungeonMove).toHaveBeenCalledWith(1, 'ru');
    expect(onBattle).toHaveBeenCalledWith('battle-mine', 'coal_pit_mine');
  });
});


describe('bank partial stacks', () => {
  it('renders bank and inventory cell grids and passes the quantity to deposit', async () => {
    api.getBank.mockResolvedValue({
      status: 200,
      data: {
        bank: [
          {
            bankId: 7,
            itemId: 'medkit',
            qty: 3,
            quality: 'common',
            item: { id: 'medkit', nameKey: 'item.medkit.name', icon: '🩹' },
          },
        ],
        character: CHARACTER,
      },
    });
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        items: [
          {
            inventoryId: 42,
            itemId: 'scrap_metal',
            qty: 5,
            equippedSlot: null,
            quality: 'common',
            item: { id: 'scrap_metal', nameKey: 'item.scrap_metal.name', icon: '⚙️' },
          },
        ],
      },
    });
    api.depositBankItem.mockResolvedValue({ status: 400, data: { error: 'invalid_qty' } });
    renderBank(root, { onBack: vi.fn(), onCharacter: vi.fn() });
    await settle();

    const sections = [...root.querySelectorAll('.bank-section')];
    expect(sections).toHaveLength(2);
    expect(sections[0].querySelector('.bank-section-title').textContent).toBe(
      t('ui.bank.section.bank'),
    );
    expect(sections[1].querySelector('.bank-section-title').textContent).toBe(
      t('ui.bank.section.inventory'),
    );
    // Cells are the shared inventory cells, not a row list.
    const cell = sections[1].querySelector('.inv-item');
    expect(cell).toBeTruthy();
    expect(sections[1].querySelector('.bank-row')).toBeNull();
    // Nothing is selected yet: the detail panel shows the hint.
    expect(root.querySelector('.bank-hint')).toBeTruthy();

    cell.click();
    await settle();
    const input = root.querySelector('.bank-qty');
    expect(input).toBeTruthy();
    expect(input.value).toBe('5');
    input.value = '2';
    root.querySelector('.bank-action').click();
    await settle();
    expect(api.depositBankItem).toHaveBeenCalledWith(42, 2);

    // v0.41: double-click deposits one unit without opening the quantity field.
    cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await settle();
    expect(api.depositBankItem).toHaveBeenLastCalledWith(42, 1);

    // ...and the same gesture withdraws one unit from the bank grid.
    api.withdrawBankItem.mockResolvedValue({ status: 400, data: { error: 'invalid_qty' } });
    const bankCell = sections[0].querySelector('.inv-item');
    bankCell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await settle();
    expect(api.withdrawBankItem).toHaveBeenCalledWith(7, 1);
  });
});


describe('v0.70 food crafting UI and character buff bar', () => {
  it('renders food branch art, animated workers and cooking skill growth', async () => {
    const recipe = {
      ...CRAFT_AMMO,
      recipeId: 'cook_mushroom_stew',
      requirements: { level: 1, cooking: 1 },
      inputs: [
        { itemId: 'wild_mushroom', qty: 2 },
        { itemId: 'clean_water', qty: 1 },
        { itemId: 'wild_herbs', qty: 1 },
      ],
      output: { itemId: 'mushroom_stew', qty: 1 },
      craftTime: 0,
      canCraft: true,
    };
    mockCraftLoad({
      recipes: [recipe],
      activeJob: null,
      items: [
        {
          id: 'wild_mushroom',
          type: 'misc',
          tags: ['ingredient', 'food'],
          nameKey: 'item.wild_mushroom.name',
          descriptionKey: 'item.wild_mushroom.desc',
          icon: '🍄',
          iconImage: '/assets/icons/loot/wild_mushroom.png',
        },
        {
          id: 'clean_water',
          type: 'misc',
          tags: ['ingredient', 'food'],
          nameKey: 'item.clean_water.name',
          descriptionKey: 'item.clean_water.desc',
          icon: '🧴',
        },
        {
          id: 'wild_herbs',
          type: 'misc',
          tags: ['ingredient', 'food'],
          nameKey: 'item.wild_herbs.name',
          descriptionKey: 'item.wild_herbs.desc',
          icon: '🌿',
        },
        {
          id: 'mushroom_stew',
          type: 'consumable',
          tags: ['food'],
          nameKey: 'item.mushroom_stew.name',
          descriptionKey: 'item.mushroom_stew.desc',
          icon: '🍲',
          iconImage: '/assets/icons/loot/mushroom_stew.png',
          effect: {
            heal: 22,
            durationRounds: 3,
            buff: { apBonus: 2 },
            foodBuff: { stats: { end: 2 }, durationSeconds: 600 },
          },
        },
      ],
      cooking: {
        value: 4,
        uses: 1,
        cap: 20,
        percent: 20,
        level: 1,
        need: 2,
        maxed: false,
        nextRecipe: {
          recipeId: 'cook_herb_tea',
          nameKey: 'recipe.cook_herb_tea.name',
          requiredLevel: 2,
        },
        learnedRecipes: ['cook_mushroom_stew'],
      },
    });
    renderCraft(root, { onBack: vi.fn() });
    await settle();

    // Only the food branch exists here, and there is no universal "all" card.
    expect(root.querySelector('.craft-branch-card[data-branch="all"]')).toBeNull();
    const foodBranch = root.querySelector('.craft-branch-card[data-branch="food"]');
    expect(foodBranch).toBeTruthy();
    expect(foodBranch.classList.contains('active')).toBe(true);
    expect(foodBranch.querySelector('.craft-branch-card-icon').getAttribute('src')).toBe(
      '/assets/craft/branch_food.png',
    );

    const banner = root.querySelector('.craft-branch-banner');
    expect(banner.style.getPropertyValue('--branch-art')).toContain('branch_bg_kitchen.png');
    const workers = banner.querySelectorAll('.craft-branch-worker');
    expect(workers.length).toBeGreaterThan(0);
    expect(workers[0].getAttribute('src')).toBe('/assets/craft/workers/cook_1.png');
    expect(banner.querySelector('.craft-branch-banner-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/anim/cooking_0.png',
    );
    // The banner sits before the branch selector at the top of the list.
    expect(
      banner.compareDocumentPosition(root.querySelector('.craft-branches'))
      & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const panel = root.querySelector('.craft-cooking-panel');
    expect(panel).toBeTruthy();
    expect(panel.textContent).toContain(t('ui.craft.cooking.level', { level: 1 }));
    expect(panel.textContent).toContain(t('ui.craft.cooking.progress', { value: 4, cap: 20 }));
    expect(panel.textContent).toContain(t('recipe.cook_herb_tea.name'));

    // Expanding the dish shows its heal and timed stat buff.
    root.querySelector('.craft-card-summary').click();
    await settle();
    expect(root.textContent).toContain(t('ui.craft.req_cooking', { level: 1 }));
    expect(root.textContent).toContain(t('ui.craft.food_heal', { hp: 22 }));
    expect(root.textContent).toContain('Выносливость +2');
  });

  it('shows the active food buff with a live countdown on the character doll', async () => {
    api.getInventory.mockResolvedValue(inventoryResponse());
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { ...CHARACTER, activeBuffs: [] } },
    });
    renderCharacter(root, {
      ...CHARACTER,
      activeBuffs: [
        {
          kind: 'food',
          itemId: 'mushroom_stew',
          nameKey: 'item.mushroom_stew.name',
          iconImage: '/assets/icons/loot/mushroom_stew.png',
          stats: { end: 2 },
          hpFlat: 0,
          apFlat: 0,
          expiresAt: new Date(Date.now() + 65000).toISOString(),
          remainingSeconds: 65,
        },
      ],
    }, {});
    await settle();
    const buff = root.querySelector('.char-doll-buff');
    expect(buff).toBeTruthy();
    expect(buff.dataset.itemId).toBe('mushroom_stew');
    expect(buff.textContent).toContain(t('item.mushroom_stew.name'));
    expect(buff.textContent).toContain('Выносливость +2');
    expect(buff.querySelector('.char-doll-buff-time').textContent).toMatch(/1:0[45]/);
  });
});


describe('v0.72 outlaw chronicle and nearby markers', () => {
  it('flashes player and bot kill rows dark in the chronicle', async () => {
    api.getFeed.mockResolvedValue({
      status: 200,
      data: {
        now: '2026-12-15T10:00:00.000Z',
        world: [],
        bosses: [],
        caravans: [],
        battles: [],
        events: [
          {
            id: 22,
            kind: 'player_kill',
            payload: {
              killerId: 1,
              killerName: 'Тест',
              targetNameKey: 'mob.bandit_scout.name',
              locationId: 'ash_road',
              locationNameKey: 'location.ash_road.name',
            },
            createdAt: '2026-12-15T09:59:00.000Z',
          },
          {
            id: 21,
            kind: 'agent_kill',
            payload: {
              nameKey: 'agent.0.name',
              targetName: 'Странник',
              locationId: 'zarya',
              locationNameKey: 'location.zarya.name',
            },
            createdAt: '2026-12-15T09:58:00.000Z',
          },
        ],
      },
    });
    await renderFeed(root, { onBack: vi.fn() });
    disposeFeedScreen();
    const rows = [...root.querySelectorAll('.feed-row.tone-murder.feed-murder')];
    expect(rows).toHaveLength(2);
    expect(root.textContent).toContain(
      t('ui.feed.player_kill', {
        killer: 'Тест',
        target: t('mob.bandit_scout.name'),
        location: t('location.ash_road.name'),
      }),
    );
    expect(root.textContent).toContain(
      t('ui.feed.agent_kill', {
        name: t('agent.0.name'),
        target: 'Странник',
        location: t('location.zarya.name'),
      }),
    );
  });

  it('marks an outlaw AI bot dark in the nearby list and explains the free attack', async () => {
    const loc = {
      id: 'ash_road',
      nameKey: 'location.ash_road.name',
      type: 'road',
      dangerLevel: 10,
      connections: [],
      actors: [],
      lanPlayers: [],
      player: null,
      agents: [
        {
          id: 3,
          nameKey: 'agent.0.name',
          factionId: 'soviet',
          factionNameKey: 'faction.soviet.name',
          icon: '☭',
          archetype: 'killer',
          profession: 'mercenary',
          level: 5,
          hp: 50,
          hpMax: 50,
          isAgent: true,
          advanced: false,
          outlaw: true,
        },
      ],
      activeBattles: [],
      activeControllerId: null,
      controllingFaction: 'soviet',
    };
    await renderNearbyPanel(loc, { refreshMs: 0 });
    const row = document.querySelector('.nearby-row.actor-outlaw');
    expect(row).toBeTruthy();
    expect(row.textContent).not.toContain(t('ui.location.players.outlaw_short'));
    expect(row.querySelector('.actor-outlaw-label')).toBeNull();
    expect(row.dataset.tooltip).toContain(t('ui.location.players.outlaw'));
    disposeNearbyPanel();
  });
});
