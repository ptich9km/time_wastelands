// @vitest-environment jsdom
// v0.97: top-nav faction/lobby entries, compact faction/lobby windows, the
// unified three-department shop and the embedded Perks tab.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getCharacter: vi.fn(),
  getInventory: vi.fn(),
  getBlueprints: vi.fn(async () => ({ status: 200, data: { recipes: [] } })),
  getQuests: vi.fn(),
  unequipItem: vi.fn(),
  equipItem: vi.fn(),
  dropItem: vi.fn(),
  getShop: vi.fn(),
  getShopOrders: vi.fn(),
  getShopLots: vi.fn(),
  buyItem: vi.fn(),
  sellItem: vi.fn(),
  createShopOrder: vi.fn(),
  cancelShopOrder: vi.fn(),
  getFactionState: vi.fn(),
  getLabState: vi.fn(),
  buyLabBlueprint: vi.fn(),
  getLibraryState: vi.fn(),
  buyLibraryBlueprint: vi.fn(),
  joinFaction: vi.fn(),
  leaveFaction: vi.fn(),
  buyFactionBlueprint: vi.fn(),
  getMissions: vi.fn(),
  missionAccept: vi.fn(),
  missionNext: vi.fn(),
  missionExit: vi.fn(),
  missionStoreBuy: vi.fn(),
  missionBlueprintBuy: vi.fn(),
  getPerks: vi.fn(),
  takePerk: vi.fn(),
}));

vi.mock('../client/js/lobby-ws.js', () => ({
  connectLobby: vi.fn(),
  disconnectLobby: vi.fn(),
  getStatus: vi.fn(() => ({ online: false, state: 'idle' })),
  onError: vi.fn(() => () => {}),
  onEvent: vi.fn(() => () => {}),
  onStatus: vi.fn(() => () => {}),
  reconnectLobby: vi.fn(),
  sendMessage: vi.fn(() => false),
}));

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { renderCharacter } from '../client/js/screens/character.js';
import { renderFaction } from '../client/js/screens/faction.js';
import { renderLobby } from '../client/js/screens/lobby.js';
import { renderPerks } from '../client/js/screens/perks.js';
import { renderShop } from '../client/js/screens/shop.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));
const EN = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/en.json'), 'utf8'));
const CSS = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
const HTML = readFileSync(path.join(ROOT, 'client/index.html'), 'utf8');

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function pngHeader(file) {
  const png = readFileSync(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    colorType: png[25],
  };
}

const CHARACTER = {
  id: 1,
  name: 'Tester',
  level: 4,
  xp: 0,
  money: 100,
  location_id: 'zarya',
  hp_current: 50,
  hp_max: 70,
  ap_max: 21,
  str: 3,
  agi: 3,
  int: 3,
  end: 3,
  per: 1,
  intel: 1,
  profession: null,
  perk_points: 2,
  stat_points: 0,
  skills: [],
};

const FACTION_STATE = {
  membership: null,
  available: [
    {
      id: 'soviet',
      kind: 'territorial',
      nameKey: 'faction.soviet.name',
      icon: '☭',
      allyId: 'china',
      baseLocationId: 'soviet_base',
    },
    {
      id: 'usa',
      kind: 'territorial',
      nameKey: 'faction.usa.name',
      icon: '🦅',
      allyId: 'europe',
      baseLocationId: 'pepel',
    },
  ],
  factions: [
    { id: 'soviet', nameKey: 'faction.soviet.name', icon: '☭', reputation: 25 },
    { id: 'usa', nameKey: 'faction.usa.name', icon: '🦅', reputation: 0 },
  ],
  frontTokens: { soviet: 5, usa: 0 },
  heat: { soviet: 1, usa: 0 },
  blueprints: [
    {
      factionId: 'soviet',
      itemId: 'recipe_ak47',
      weaponId: 'ak47',
      weaponNameKey: 'item.ak47.name',
      nameKey: 'item.recipe_ak47.name',
      type: 'weapon',
      weaponCategory: 'medium',
      tier: 3,
      requiredLevel: 13,
      requirements: { level: 13, str: 7 },
      materials: [
        { itemId: 'electronics', qty: 1, nameKey: 'item.electronics.name' },
        { itemId: 'polymer', qty: 2, nameKey: 'item.polymer.name' },
        { itemId: 'steel_ingot', qty: 7, nameKey: 'item.steel_ingot.name' },
      ],
      tokenPrice: 3,
      reputation: 10,
      ownedTokens: 5,
      standing: 25,
      canBuy: true,
      damage: { min: 11, max: 18 },
      burst: 2,
      range: 6,
      apCost: 10,
      iconImage: '/assets/icons/loot/scroll_ak47.png',
      weaponIconImage: '/assets/icons/equipment/ak47.png',
      tags: ['firearm', 'faction:soviet'],
    },
  ],
};

const SHOP = {
  id: 'zarya_shop',
  nameKey: 'shop.zarya.name',
  locationId: 'soviet_base',
  items: [
    {
      itemId: 'medkit',
      nameKey: 'item.medkit.name',
      type: 'consumable',
      price: 30,
      stock: 5,
      rarity: 'common',
      requirements: {},
      icon: '💊',
    },
  ],
};

const MISSIONS = {
  officeLocationId: 'zarya',
  missions: [],
  tokens: 5,
  money: 100,
  military: {
    rank: { rank: 1, nameKey: 'military.rank.private' },
    totalMissions: 2,
    next: null,
  },
  store: [
    {
      id: 'store_medkit',
      itemId: 'medkit',
      qty: 2,
      price: 3,
      nameKey: 'item.medkit.name',
      iconImage: '/assets/icons/loot/medkit.png',
    },
  ],
  blueprints: [
    {
      id: 9,
      itemId: 'recipe_bp_x',
      nameKey: 'item.recipe_ak47.name',
      tier: 3,
      requiredLevel: 11,
      materials: [
        { itemId: 'electronics', qty: 2, nameKey: 'item.electronics.name' },
        { itemId: 'steel_ingot', qty: 6, nameKey: 'item.steel_ingot.name' },
      ],
      output: {
        itemId: 'ghillie_hood',
        nameKey: 'item.ghillie_hood.name',
        type: 'armor',
        armor: { head: 10, torso: 0, arms: 0, legs: 0 },
        armorLevel: 5,
        requirements: { level: 11 },
        requiredLevel: 11,
      },
      priceMoney: 120,
      priceTokens: 6,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      iconImage: '/assets/icons/loot/scroll_bp_x.png',
    },
  ],
};

const LAB_STATE = {
  money: 5000,
  guilds: [
    {
      id: 'diy_guild',
      kind: 'guild',
      nameKey: 'faction.diy_guild.name',
      icon: '🛠',
      reputation: 25,
    },
    {
      id: 'free_stalkers',
      kind: 'guild',
      nameKey: 'faction.free_stalkers.name',
      icon: '🧭',
      reputation: 15,
    },
  ],
  blueprints: [
    {
      itemId: 'recipe_plasma_carbine',
      recipeId: 'craft_plasma_carbine',
      weaponId: 'plasma_carbine',
      tier: 3,
      tokenPrice: 8,
      guildId: 'diy_guild',
      guildNameKey: 'faction.diy_guild.name',
      guildIcon: '🛠',
      reputation: 15,
      series: 'plasma',
      nameKey: 'item.recipe_plasma_carbine.name',
      weaponNameKey: 'item.plasma_carbine.name',
      type: 'weapon',
      weaponCategory: 'energy',
      requiredLevel: 11,
      requirements: { level: 11, str: 6 },
      materials: [
        { itemId: 'energy_cell', qty: 1, nameKey: 'item.energy_cell.name' },
        { itemId: 'electronics', qty: 2, nameKey: 'item.electronics.name' },
      ],
      standing: 25,
      canBuy: true,
      damage: { min: 15, max: 23 },
      burst: 2,
      range: 4,
      apCost: 9,
      iconImage: '/assets/icons/loot/scroll_plasma_carbine.png',
      weaponIconImage: '/assets/icons/equipment/plasma_carbine.png',
      tags: ['energy', 'firearm', 'neon'],
    },
    {
      itemId: 'recipe_gauss_scout',
      recipeId: 'craft_gauss_scout',
      weaponId: 'gauss_scout',
      tier: 3,
      tokenPrice: 8,
      guildId: 'free_stalkers',
      guildNameKey: 'faction.free_stalkers.name',
      guildIcon: '🧭',
      reputation: 20,
      series: 'gauss',
      nameKey: 'item.recipe_gauss_scout.name',
      weaponNameKey: 'item.gauss_scout.name',
      type: 'weapon',
      weaponCategory: 'sniper',
      requiredLevel: 9,
      requirements: { level: 9, str: 6 },
      materials: [
        { itemId: 'rare_crystal', qty: 1, nameKey: 'item.rare_crystal.name' },
        { itemId: 'steel_ingot', qty: 4, nameKey: 'item.steel_ingot.name' },
      ],
      standing: 15,
      canBuy: false,
      reason: 'reputation',
      damage: { min: 22, max: 32 },
      burst: 1,
      range: 8,
      apCost: 12,
      iconImage: '/assets/icons/loot/scroll_gauss_scout.png',
      weaponIconImage: '/assets/icons/equipment/gauss_scout.png',
      tags: ['firearm', 'gauss', 'heavy'],
    },
    {
      itemId: 'recipe_energy_pistol',
      recipeId: 'craft_energy_pistol',
      weaponId: 'energy_pistol',
      tier: 2,
      tokenPrice: 2,
      guildId: 'diy_guild',
      guildNameKey: 'faction.diy_guild.name',
      guildIcon: '🛠',
      reputation: 10,
      series: 'energy',
      nameKey: 'item.recipe_energy_pistol.name',
      weaponNameKey: 'item.energy_pistol.name',
      type: 'weapon',
      weaponCategory: 'energy',
      requiredLevel: 8,
      requirements: { level: 8, str: 3 },
      materials: [
        { itemId: 'energy_cell', qty: 1, nameKey: 'item.energy_cell.name' },
        { itemId: 'electronics', qty: 1, nameKey: 'item.electronics.name' },
      ],
      standing: 25,
      canBuy: true,
      damage: { min: 9, max: 15 },
      burst: 1,
      range: 3,
      apCost: 8,
      iconImage: '/assets/icons/loot/scroll_energy_pistol.png',
      weaponIconImage: '/assets/icons/equipment/energy_pistol.png',
      tags: ['energy', 'firearm', 'neon'],
    },
  ],
};

const PERKS = [
  {
    perkId: 'tough_skin',
    nameKey: 'perk.tough_skin.name',
    descriptionKey: 'perk.tough_skin.desc',
    branch: 'survival',
    tier: 1,
    effects: [{ type: 'max_hp_flat', value: 10 }],
    requirements: { level: 1 },
    isTaken: false,
    canTake: true,
  },
  {
    perkId: 'quick_hands',
    nameKey: 'perk.quick_hands.name',
    descriptionKey: 'perk.quick_hands.desc',
    branch: 'combat',
    tier: 1,
    effects: [{ type: 'hit_bonus_flat', value: 5 }],
    requirements: { level: 1 },
    isTaken: false,
    canTake: true,
  },
];

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  api.getDictionary.mockResolvedValue(RU);
  api.getCharacter.mockResolvedValue({ status: 200, data: { character: { ...CHARACTER } } });
  api.getInventory.mockResolvedValue({
    status: 200,
    data: {
      equipped: { weapon: null, head: null, torso: null, jacket: null, legs: null, boots: null },
      items: [],
    },
  });
  api.getQuests.mockResolvedValue({ status: 200, data: { active: [] } });
  api.getFactionState.mockResolvedValue({ status: 200, data: FACTION_STATE });
  api.getPerks.mockResolvedValue({
    status: 200,
    data: { available: PERKS, takenIds: [], perkPoints: 2 },
  });
  api.getShop.mockResolvedValue({ status: 200, data: { shop: SHOP } });
  api.getShopOrders.mockResolvedValue({ status: 200, data: { orders: [] } });
  api.getShopLots.mockResolvedValue({ status: 200, data: { lots: [] } });
  api.getMissions.mockResolvedValue({ status: 200, data: MISSIONS });
  api.getLabState.mockResolvedValue({ status: 200, data: LAB_STATE });
  api.getLibraryState.mockResolvedValue({
    status: 200,
    data: { money: 100, blueprints: [] },
  });
  document.body.innerHTML = '<div id="root"></div>';
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('v0.97 top navigation and perks tab', () => {
  it('puts Faction and Lobby in the top nav and ships their icons', () => {
    expect(HTML).toContain('data-nav="faction"');
    expect(HTML).toContain('data-nav="lobby"');
    expect(HTML).toContain('data-icon="faction"');
    expect(HTML).toContain('data-icon="lobby"');
    expect(CSS).toMatch(/\.game-nav-icon\[data-icon='faction'\]/);
    expect(CSS).toMatch(/\.game-nav-icon\[data-icon='lobby'\]/);
    // v1.95: the duplicate chronicle button is gone from the top bar.
    expect(HTML).not.toContain('feed-toggle');
    expect(CSS).not.toContain('#feed-toggle');
  });

  it('embeds the compact perks tree into the character tab', async () => {
    const root = document.getElementById('root');
    renderCharacter(root, CHARACTER, {});
    await settle();
    expect(root.querySelector('[data-char-tab="perks"]')).toBeTruthy();
    root.querySelector('[data-char-tab="perks"]').click();
    await settle();
    await settle();

    expect(api.getPerks).toHaveBeenCalledTimes(1);
    const panel = root.querySelector('[data-tab-panel="perks"]');
    expect(panel.querySelector('.perks-embedded')).toBeTruthy();
    expect(panel.querySelector('.perks-toolbar')).toBeTruthy();
    expect(panel.querySelector('.perks-header')).toBeNull();
    expect(panel.querySelector('.perks-title-art')?.getAttribute('src')).toBe(
      '/assets/icons/ui/compact/perks_header.png',
    );
    expect(panel.querySelector('.perk-tab-icon')?.getAttribute('src')).toContain(
      '/assets/icons/ui/compact/branch_',
    );
    expect(panel.querySelector('.perk-tab')?.getAttribute('title')).toContain(
      t('ui.perk.branch_hint.combat'),
    );
  });

  it('renders standalone perks with the compact header art and branch tooltips', async () => {
    const root = document.getElementById('root');
    renderPerks(root, { onBack: vi.fn() });
    await settle();
    expect(root.querySelector('.perks-header .perks-title-art')).toBeTruthy();
    expect(root.querySelectorAll('.perk-tab-icon')).toHaveLength(5);
    expect(root.querySelector('.perk-tab[data-branch="psi"]').title).toContain(
      t('ui.perk.branch_hint.psi'),
    );
  });
});

describe('v0.97 compact faction and lobby windows', () => {
  it('renders the compact faction header and points blueprint purchases to the shop', async () => {
    const root = document.getElementById('root');
    renderFaction(root, { onBack: vi.fn() });
    await settle();

    expect(root.querySelector('.faction-title-art')?.getAttribute('src')).toBe(
      '/assets/icons/ui/compact/faction_header.png',
    );
    expect(root.querySelector('.faction-shop-hint')?.textContent).toContain(
      t('ui.faction.blueprints_in_shop'),
    );
    expect(root.querySelector('.faction-shop-hint-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/compact/office_blueprint.png',
    );
    // The blueprint browser lives only in the shop now.
    expect(root.querySelector('.faction-blueprints')).toBeNull();
    expect(root.querySelector('.faction-neutral')).toBeTruthy();
    expect(root.querySelectorAll('.faction-card')).toHaveLength(2);
  });

  it('renders a compact lobby with a subtitle, header icon and tooltips', () => {
    const root = document.getElementById('root');
    renderLobby(root, { character: { name: 'Tester' }, onBack: vi.fn() });
    expect(root.querySelector('.lobby-heading')).toBeTruthy();
    expect(root.querySelector('.lobby-title-art')?.getAttribute('src')).toContain(
      '/assets/icons/ui/compact/lobby_header.png',
    );
    expect(root.querySelector('.lobby-subtitle')?.textContent).toBe(t('ui.lobby.subtitle'));
    expect(root.querySelector('.lobby-subtitle')?.getAttribute('title')).toBe(
      t('ui.lobby.subtitle'),
    );
    expect(root.querySelector('.lobby-connection')?.getAttribute('title')).toBe(
      t('ui.lobby.hint.connection'),
    );
    expect(root.querySelector('.lobby-create-btn')?.getAttribute('title')).toBe(
      t('ui.lobby.hint.create'),
    );
  });
});

describe('v0.97 unified shop departments', () => {
  it('switches between regular, faction and office stock and buys from each', async () => {
    const root = document.getElementById('root');
    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();

    const depts = [...root.querySelectorAll('.shop-dept-btn')];
    expect(depts.map((btn) => btn.dataset.dept)).toEqual(['regular', 'library', 'faction', 'office', 'lab']);
    expect(depts[0].textContent).toContain(t('ui.shop.dept.regular'));
    expect(depts[1].textContent).toContain(t('ui.shop.dept.library'));
    expect(depts[2].textContent).toContain(t('ui.shop.dept.faction'));
    expect(depts[3].textContent).toContain(t('ui.shop.dept.office'));
    expect(depts[4].textContent).toContain(t('ui.shop.dept.lab'));
    expect(root.querySelector('.shop-dept-panel')).toBeNull();
    expect(root.textContent).toContain(t('item.medkit.name'));

    // Faction department: blueprints paid in front tokens, same table rows.
    root.querySelector('.shop-dept-btn[data-dept="faction"]').click();
    await settle();
    const factionPanel = root.querySelector('.shop-dept-faction');
    expect(factionPanel).toBeTruthy();
    const factionRow = factionPanel.querySelector('.shop-offer-row[data-offer-kind="faction-blueprint"]');
    expect(factionRow).toBeTruthy();
    // Blueprints show the notebook page with the item sketch, not the weapon icon.
    expect(factionRow.querySelector('.shop-icon')?.getAttribute('src')).toBe(
      '/assets/icons/loot/scroll_ak47.png',
    );
    expect(factionRow.querySelector('.shop-icon')?.getAttribute('src')).not.toBe(
      '/assets/icons/equipment/ak47.png',
    );
    // Reputation is met (25 >= 10), so the requirement is green.
    const req = factionRow.querySelector('.shop-requirements');
    expect(req?.classList.contains('met')).toBe(true);
    expect(req?.classList.contains('unmet')).toBe(false);
    expect(req.querySelector('.shop-cost--reputation .shop-currency-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/leaderboard/shield.png',
    );
    expect(req.querySelector('.shop-cost--reputation .shop-cost-amount')?.textContent).toBe('10');
    const factionPrice = factionRow.querySelector('.shop-price');
    expect(factionPrice.querySelector('.shop-cost--front .shop-currency-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/compact/faction_tokens.png',
    );
    expect(factionPrice.querySelector('.shop-cost--front .shop-cost-amount')?.textContent).toBe('3');
    expect(factionRow.querySelector('.shop-icon')?.getAttribute('src')).toBeTruthy();
    const factionTitle = factionRow.getAttribute('title');
    expect(factionTitle).toContain(t('item.ak47.name'));
    expect(factionTitle).toContain(t('ui.item.damage', { min: 11, max: 18 }));
    expect(factionTitle).toContain(`${t('ui.stat.level')}: 13`);
    expect(factionTitle).toContain(t('ui.weapon_category.medium'));
    expect(factionTitle).toContain(t('ui.faction.blueprints.materials'));
    expect(factionTitle).toContain(`${t('item.electronics.name')} ×1`);
    expect(factionTitle).toContain(`${t('item.steel_ingot.name')} ×7`);
    expect(factionTitle).not.toContain(t('ui.faction.blueprints.price_balance', {
      n: 3,
      have: 5,
    }));
    expect(factionTitle).not.toContain(t('ui.faction.blueprints.rep_balance', {
      n: 10,
      have: 25,
    }));
    expect(factionRow.querySelector('.shop-offer-badge')?.textContent).toContain(
      t('ui.item.level', { level: 13 }),
    );
    expect(factionPanel.querySelector('.shop-group-title')).toBeTruthy();

    api.buyFactionBlueprint.mockResolvedValue({
      status: 200,
      data: {
        frontTokens: { soviet: 2, usa: 0 },
        blueprints: [{ ...FACTION_STATE.blueprints[0], ownedTokens: 2, canBuy: false, reason: 'front_tokens' }],
        character: { ...CHARACTER, money: 100 },
      },
    });
    factionRow.querySelector('.faction-blueprint-buy').click();
    await settle();
    expect(api.buyFactionBlueprint).toHaveBeenCalledWith('recipe_ak47');
    expect(root.querySelector('.shop-message').textContent).toBe(
      t('ui.faction.blueprints.bought', { name: t('item.ak47.name') }),
    );

    // Office department: operation store + one-use office blueprints.
    root.querySelector('.shop-dept-btn[data-dept="office"]').click();
    await settle();
    const office = root.querySelector('.shop-dept-office');
    expect(office).toBeTruthy();
    expect(office.querySelector('.shop-office-tokens').textContent).toContain('5');
    expect(office.querySelector('.shop-office-money')).toBeNull();
    const storeRow = office.querySelector('.shop-offer-row[data-offer-kind="office-store"]');
    const blueRow = office.querySelector('.shop-offer-row[data-offer-kind="office-blueprint"]');
    expect(storeRow).toBeTruthy();
    expect(blueRow).toBeTruthy();
    const officeTitle = blueRow.getAttribute('title');
    expect(officeTitle).toContain(t('item.recipe_ak47.name'));
    expect(officeTitle).toContain(t('ui.item.level', { level: 11 }));
    expect(officeTitle).toContain(t('ui.faction.blueprints.materials'));
    expect(officeTitle).toContain(`${t('item.electronics.name')} ×2`);
    expect(officeTitle).not.toContain(
      t('ui.mission.blueprints.price_line', { money: 120, tokens: 6 }),
    );
    expect(blueRow.querySelector('.shop-offer-badge')?.textContent).toContain(
      t('ui.item.level', { level: 11 }),
    );
    const bluePrice = blueRow.querySelector('.shop-price');
    expect(bluePrice.querySelector('.shop-cost--money .shop-cost-amount')?.textContent).toBe('120');
    expect(bluePrice.querySelector('.shop-cost--operation .shop-cost-amount')?.textContent).toBe('6');
    expect(bluePrice.querySelector('.shop-cost--operation .shop-currency-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/leaderboard/banner.png',
    );
    expect(storeRow.querySelector('.shop-price .shop-cost--operation .shop-cost-amount')?.textContent).toBe('3');

    api.missionStoreBuy.mockResolvedValue({
      status: 200,
      data: { tokens: 2, character: { ...CHARACTER, money: 100 } },
    });
    storeRow.querySelector('.mission-store-buy').click();
    await settle();
    expect(api.missionStoreBuy).toHaveBeenCalledWith('store_medkit');

    // After the store purchase the blueprint row is still shown but locked by
    // the low token balance; the same table shell is used for both sections.
    const refreshedOffice = root.querySelector('.shop-dept-office');
    const blueBuy = refreshedOffice.querySelector('.mission-blueprint-buy');
    expect(blueBuy.disabled).toBe(true);
    expect(blueBuy.title).toBeTruthy();
  });

  it('shows only the local faction blueprints in a faction base city', async () => {
    const root = document.getElementById('root');
    const cityFactions = [
      { id: 'soviet', kind: 'territorial', nameKey: 'faction.soviet.name', baseLocationId: 'soviet_base' },
      { id: 'europe', kind: 'territorial', nameKey: 'faction.europe.name', baseLocationId: 'rusty_key' },
    ];
    api.getFactionState.mockResolvedValue({
      status: 200,
      data: {
        ...FACTION_STATE,
        available: cityFactions,
        blueprints: [
          FACTION_STATE.blueprints[0],
          {
            ...FACTION_STATE.blueprints[0],
            factionId: 'europe',
            itemId: 'recipe_awp',
            weaponId: 'awp',
            weaponNameKey: 'item.awp.name',
            nameKey: 'item.recipe_awp.name',
            tier: 4,
            tokenPrice: 5,
          },
        ],
      },
    });
    api.getShop.mockResolvedValue({
      status: 200,
      data: {
        shop: {
          ...SHOP,
          id: 'rusty_key_shop',
          nameKey: 'shop.rusty_key.name',
          locationId: 'rusty_key',
        },
      },
    });
    renderShop(root, 'rusty_key_shop', { onBack: vi.fn() });
    await settle();
    root.querySelector('.shop-dept-btn[data-dept="faction"]').click();
    await settle();
    const rows = [...root.querySelectorAll('.shop-offer-row[data-offer-kind="faction-blueprint"]')];
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain(t('item.awp.name'));
    expect(root.textContent).not.toContain(t('item.ak47.name'));
    expect(root.querySelector('.shop-group-meta').textContent).toBe(t('faction.europe.name'));

    // The neutral city has no faction base, so it sells no faction blueprints.
    api.getFactionState.mockResolvedValue({
      status: 200,
      data: {
        ...FACTION_STATE,
        available: cityFactions,
      },
    });
    api.getShop.mockResolvedValue({
      status: 200,
      data: { shop: { ...SHOP, locationId: 'zarya' } },
    });
    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();
    root.querySelector('.shop-dept-btn[data-dept="faction"]').click();
    await settle();
    expect(root.querySelectorAll('.shop-offer-row[data-offer-kind="faction-blueprint"]')).toHaveLength(0);
    expect(root.querySelector('.shop-dept-faction .shop-empty')?.textContent).toBe(
      t('ui.shop.faction.no_base'),
    );
  });

  it('groups faction blueprints by weapon category, sorts by level and colors reputation individually', async () => {
    const root = document.getElementById('root');
    const base = FACTION_STATE.blueprints[0];
    const offers = [
      { ...base, itemId: 'recipe_ak74', tier: 6, requiredLevel: 16, weaponCategory: 'medium', weaponNameKey: 'item.ak74.name', standing: 17, reputation: 20, canBuy: false, reason: 'reputation' },
      { ...base, itemId: 'recipe_svd', tier: 5, requiredLevel: 14, weaponCategory: 'sniper', weaponNameKey: 'item.svd.name', standing: 17, reputation: 20, canBuy: false, reason: 'reputation' },
      { ...base, itemId: 'recipe_pm_pistol', tier: 3, requiredLevel: 3, weaponCategory: 'light', weaponNameKey: 'item.pm_pistol.name', standing: 17, reputation: 10, canBuy: false, reason: 'front_tokens' },
      { ...base, itemId: 'recipe_ak47', tier: 3, requiredLevel: 13, weaponCategory: 'medium', weaponNameKey: 'item.ak47.name', standing: 17, reputation: 10, canBuy: false, reason: 'front_tokens' },
      { ...base, itemId: 'recipe_rpg18', tier: 3, requiredLevel: 10, weaponCategory: 'heavy', weaponNameKey: 'item.rpg18.name', standing: 17, reputation: 0, canBuy: true },
    ];
    api.getFactionState.mockResolvedValue({
      status: 200,
      data: {
        ...FACTION_STATE,
        blueprints: offers,
        factions: [{ id: 'soviet', nameKey: 'faction.soviet.name', icon: '☭', reputation: 17 }],
      },
    });
    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();
    root.querySelector('.shop-dept-btn[data-dept="faction"]').click();
    await settle();

    const categories = [...root.querySelectorAll('.shop-blueprint-category')];
    expect(categories.map((node) => node.dataset.category)).toEqual([
      'light', 'medium', 'heavy', 'sniper',
    ]);
    expect(categories.map((node) => node.textContent)).toEqual([
      t('ui.weapon_category.light'),
      t('ui.weapon_category.medium'),
      t('ui.weapon_category.heavy'),
      t('ui.weapon_category.sniper'),
    ]);

    const rows = [...root.querySelectorAll('.shop-offer-row[data-offer-kind="faction-blueprint"]')];
    expect(rows).toHaveLength(5);
    expect(rows.map((row) => row.querySelector('.shop-name')?.textContent)).toEqual([
      expect.stringContaining(t('item.pm_pistol.name')),
      expect.stringContaining(t('item.ak47.name')),
      expect.stringContaining(t('item.ak74.name')),
      expect.stringContaining(t('item.rpg18.name')),
      expect.stringContaining(t('item.svd.name')),
    ]);
    // Reputation 10: met (green) even though tokens are missing.
    expect(rows[0].querySelector('.shop-requirements')?.classList.contains('met')).toBe(true);
    expect(rows[0].querySelector('.shop-lock-reason')?.textContent).toBe(
      t('ui.faction.blueprints.error.front_tokens'),
    );
    expect(rows[1].querySelector('.shop-requirements')?.classList.contains('met')).toBe(true);
    // Reputation 20: unmet (red) at 17 standing.
    expect(rows[2].querySelector('.shop-requirements')?.classList.contains('unmet')).toBe(true);
    expect(rows[2].querySelector('.shop-lock-reason')?.textContent).toBe(
      t('ui.faction.blueprints.error.reputation'),
    );
  });

  it('keeps regular sell/orders tabs and hides the shared toolbar on orders', async () => {
    const root = document.getElementById('root');
    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();
    root.querySelectorAll('.shop-tab')[1].click();
    expect(root.querySelector('.shop-hint').textContent).toBe(t('ui.shop.hint.sell'));
    expect(root.querySelector('.shop-dept-filter').hidden).toBe(true);
    root.querySelectorAll('.shop-tab')[2].click();
    await settle();
    expect(root.querySelector('.shop-toolbar').hidden).toBe(true);
    expect(root.querySelector('.shop-hint').hidden).toBe(true);
    expect(root.querySelector('.shop-orders').classList.contains('panel')).toBe(false);
    expect(root.querySelectorAll('.shop-order-search')).toHaveLength(1);
    root.querySelectorAll('.shop-tab')[0].click();
    expect(root.querySelector('.shop-dept-filter').hidden).toBe(false);
    expect(root.querySelector('.shop-toolbar').hidden).toBe(false);
  });
});

describe('v0.98 Integral lab shop department', () => {
  it('lists only lab blueprints grouped by energy/plasma/gauss and buys for tags + circle rep', async () => {
    const root = document.getElementById('root');
    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();
    root.querySelector('.shop-dept-btn[data-dept="lab"]').click();
    await settle();

    const panel = root.querySelector('.shop-dept-lab');
    expect(panel).toBeTruthy();
    expect(root.querySelector('.shop-hint').textContent).toBe(t('ui.lab.hint'));
    const headings = [...panel.querySelectorAll('.shop-blueprint-category')];
    expect(headings.map((node) => node.dataset.series)).toEqual(['energy', 'plasma', 'gauss']);
    expect(headings.map((node) => node.textContent)).toEqual([
      t('ui.lab.series.energy'),
      t('ui.lab.series.plasma'),
      t('ui.lab.series.gauss'),
    ]);
    const rows = [...panel.querySelectorAll('.shop-offer-row[data-offer-kind="lab-blueprint"]')];
    expect(rows).toHaveLength(3);
    expect(rows[0].querySelector('.shop-icon')?.getAttribute('src')).toBe(
      '/assets/icons/loot/scroll_energy_pistol.png',
    );
    const labPrice = rows[0].querySelector('.shop-price');
    expect(labPrice.querySelector('.shop-cost--front .shop-currency-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/compact/faction_tokens.png',
    );
    expect(labPrice.querySelector('.shop-cost--front .shop-cost-amount')?.textContent).toBe('2');
    expect(labPrice.querySelector('.shop-cost--front')?.getAttribute('title')).toBe(
      t('ui.lab.price_tokens', { n: 2 }),
    );
    expect(rows[0].querySelector('.shop-requirements')?.classList.contains('met')).toBe(true);
    // Gauss scout needs 20 free-stalker rep; 15 is shown red.
    const scoutRow = rows.find((row) => row.textContent?.includes(t('item.gauss_scout.name')));
    expect(scoutRow.querySelector('.shop-requirements')?.classList.contains('unmet')).toBe(true);
    expect(scoutRow.querySelector('.shop-lock-reason')?.textContent).toBe(
      t('ui.lab.error.reputation'),
    );
    const scoutTitle = scoutRow.getAttribute('title');
    expect(scoutTitle).toContain(t('ui.item.damage', { min: 22, max: 32 }));
    expect(scoutTitle).toContain(`${t('ui.stat.level')}: 9`);
    expect(scoutTitle).toContain(t('ui.lab.tooltip_guild', {
      guild: t('faction.free_stalkers.name'),
      need: 20,
      have: 15,
    }));
    expect(scoutTitle).toContain(t('ui.faction.blueprints.materials'));
    expect(scoutTitle).toContain(`${t('item.rare_crystal.name')} ×1`);

    api.buyLabBlueprint.mockResolvedValue({
      status: 200,
      data: {
        itemId: 'recipe_energy_pistol',
        money: 4300,
        tokens: { diy_guild: 0, free_stalkers: 0 },
        character: { ...CHARACTER, money: 4300 },
        guilds: LAB_STATE.guilds,
        blueprints: LAB_STATE.blueprints,
      },
    });
    rows[0].querySelector('.lab-blueprint-buy').click();
    await settle();
    expect(api.buyLabBlueprint).toHaveBeenCalledWith('recipe_energy_pistol');
    expect(root.querySelector('.shop-message').textContent).toBe(
      t('ui.lab.bought', { name: t('item.energy_pistol.name') }),
    );
  });
});

describe('v1.51 city library shop department', () => {
  it('lists level 1-6 weapon/armor blueprints and buys one for army tags', async () => {
    const libraryOffer = {
      itemId: 'recipe_scarecrow_coat',
      recipeId: 'craft_scarecrow_coat',
      outputId: 'scarecrow_coat',
      tier: 1,
      price: 30,
      nameKey: 'item.recipe_scarecrow_coat.name',
      outputNameKey: 'item.scarecrow_coat.name',
      type: 'armor',
      requiredLevel: 1,
      requirements: { level: 1 },
      armor: { head: 0, torso: 3, arms: 0, legs: 0 },
      armorLevel: 1,
      slot: 'jacket',
      materials: [],
      iconImage: '/assets/icons/loot/scroll_scarecrow_coat.png',
      canBuy: true,
    };
    api.getLibraryState.mockResolvedValueOnce({
      status: 200,
      data: { money: 100, blueprints: [libraryOffer] },
    });
    const root = document.getElementById('root');
    renderShop(root, 'zarya_shop', { onBack: vi.fn() });
    await settle();
    root.querySelector('.shop-dept-btn[data-dept="library"]').click();
    await settle();
    const panel = root.querySelector('.shop-dept-library');
    expect(panel).toBeTruthy();
    const rows = [...panel.querySelectorAll('.shop-offer-row[data-offer-kind="library-blueprint"]')];
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain(t('item.scarecrow_coat.name'));
    const libraryPrice = rows[0].querySelector('.shop-price');
    expect(libraryPrice.querySelector('.shop-cost--money .shop-currency-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/stat_money.png',
    );
    expect(libraryPrice.querySelector('.shop-cost--money .shop-cost-amount')?.textContent).toBe('30');
    expect(rows[0].querySelector('.shop-icon')?.getAttribute('src')).toBe(
      '/assets/icons/loot/scroll_scarecrow_coat.png',
    );
    api.buyLibraryBlueprint.mockResolvedValue({
      status: 200,
      data: {
        itemId: 'recipe_scarecrow_coat',
        money: 70,
        character: { ...CHARACTER, money: 70 },
        blueprints: [{ ...libraryOffer, canBuy: false, reason: 'not_enough_money' }],
      },
    });
    rows[0].querySelector('.library-blueprint-buy').click();
    await settle();
    expect(api.buyLibraryBlueprint).toHaveBeenCalledWith('recipe_scarecrow_coat');
    expect(root.querySelector('.shop-message').textContent).toBe(
      t('ui.library.bought', { name: t('item.scarecrow_coat.name') }),
    );
  });
});

describe('v0.97 compact UI art and styles', () => {
  it('ships 15 compact 32x32 RGBA icons and the cut script/doc', () => {
    const dir = path.join(ROOT, 'client/assets/icons/ui/compact');
    const names = [
      'shop_regular',
      'shop_faction',
      'shop_office',
      'faction_header',
      'lobby_header',
      'perks_header',
      'branch_combat',
      'branch_survival',
      'branch_social',
      'branch_military',
      'branch_psi',
      'wallet',
      'office_store',
      'office_blueprint',
      'faction_tokens',
    ];
    expect(readdirSync(dir).filter((name) => name.endsWith('.png')).sort()).toEqual(
      names.map((name) => `${name}.png`).sort(),
    );
    for (const name of names) {
      const file = path.join(dir, `${name}.png`);
      expect(existsSync(file), name).toBe(true);
      expect(pngHeader(file), name).toEqual({ width: 32, height: 32, colorType: 6 });
      expect(readFileSync(file).length, name).toBeGreaterThan(500);
    }
    expect(existsSync(path.join(ROOT, 'scripts/cut-compact-ui-art.py'))).toBe(true);
    expect(existsSync(path.join(ROOT, 'art_extraction/60-compact-ui-icons.md'))).toBe(true);
  });

  it('pins the rail-preserving compact windows, unified shop table and i18n keys', () => {
    expect(CSS).toMatch(/body:has\(\.quests-screen\) \.right-rail,[\s\S]*?display: flex;/);
    expect(CSS).toMatch(/body:has\(\.faction-screen\) \.right-rail,[\s\S]*?display: flex;/);
    expect(CSS).not.toContain('body:has(.quests-screen) .right-rail,\nbody:has(.contracts-screen) .right-rail {\n  display: none;\n}');
    expect(CSS).not.toContain('body:has(.leaderboard-screen) .right-rail {\n  display: none;\n}');
    expect(CSS).toMatch(/\.shop-department-tabs \{[\s\S]*?display: flex;/);
    expect(CSS).toMatch(/\.shop-content \{[\s\S]*?height: 56vh;/);
    expect(CSS).toMatch(/\.shop-group-title \{[\s\S]*?display: flex;/);
    expect(CSS).toMatch(/body \.shop-screen \.shop-table \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
    expect(CSS).toMatch(/body \.shop-screen \.shop-table \.shop-row \{[\s\S]*?grid-template-columns: 48px minmax\(0, 1fr\) auto;/);
    expect(CSS).toMatch(/\.shop-currency-icon \{[\s\S]*?width: 18px;/);
    expect(CSS).toMatch(/\.shop-requirements\.met \{[\s\S]*?color: #7fbf7a;/);
    expect(CSS).toMatch(/\.shop-requirements\.unmet \{[\s\S]*?color: #d46a5a;/);
    expect(CSS).toMatch(/\.shop-blueprint-category \{[\s\S]*?border-top: 1px solid/);
    expect(CSS).toMatch(/\.perks-embedded \{[\s\S]*?margin-top: 0;/);
    for (const key of [
      'ui.nav.faction',
      'ui.nav.lobby',
      'ui.character.tab.perks',
      'ui.shop.dept.regular',
      'ui.shop.dept.faction',
      'ui.shop.dept.office',
      'ui.shop.dept.lab',
      'ui.lab.series.energy',
      'ui.lab.series.plasma',
      'ui.lab.series.gauss',
      'ui.lab.hint',
      'ui.lobby.subtitle',
      'ui.lobby.hint.room',
      'ui.perk.branch_hint.combat',
      'ui.perks.points_hint',
    ]) {
      expect(RU[key], `ru ${key}`).toBeTruthy();
      expect(EN[key], `en ${key}`).toBeTruthy();
    }
  });
});
