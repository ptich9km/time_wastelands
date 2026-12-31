// @vitest-environment jsdom
// v1.70: workshop armor plate schematic, lens variant slots and inventory
// plate lines.

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getDictionary: vi.fn(),
    getCraft: vi.fn(),
    getCharacter: vi.fn(),
    getInventory: vi.fn(),
  getBlueprints: vi.fn(async () => ({ status: 200, data: { recipes: [] } })),
    getLocation: vi.fn(),
    upgradeItem: vi.fn(),
    setArmorPlate: vi.fn(),
    repairItem: vi.fn(),
    equipItem: vi.fn(),
    unequipItem: vi.fn(),
    dropItem: vi.fn(),
    dismantleItem: vi.fn(),
    useItem: vi.fn(),
  };
});

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { renderCraft } from '../client/js/screens/craft.js';
import { renderInventory } from '../client/js/screens/inventory.js';
import { audio } from '../client/js/audio.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data', 'i18n', 'ru.json'), 'utf8'));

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
  document.body.innerHTML = '<section id="root"></section>';
});

const CHARACTER = {
  name: 'Тестер',
  level: 4,
  money: 1000,
  location_id: 'zarya',
};

function armorEntry(over = {}) {
  return {
    inventoryId: 21,
    itemId: 'drifter_vest',
    qty: 1,
    equippedSlot: null,
    condition: { current: 100, max: 100, base: 100, accuracy: 0, magazine: 0, range: 0 },
    armorPlates: [
      { slot: 0, material: null, zone: null, code: 0, physical: 0, energy: 0, radiation: 0, poisonResist: 0 },
      { slot: 1, material: null, zone: null, code: 0, physical: 0, energy: 0, radiation: 0, poisonResist: 0 },
      { slot: 2, material: null, zone: null, code: 0, physical: 0, energy: 0, radiation: 0, poisonResist: 0 },
    ],
    armorPlateCosts: [0, 1, 2].map((slot) => ({
      slot,
      price: 100 + slot * 20,
      resources: [{ itemId: 'scrap_metal', need: 1, have: 10 }],
      canUpgrade: true,
    })),
    item: {
      id: 'drifter_vest',
      nameKey: 'item.drifter_vest.name',
      descriptionKey: 'item.drifter_vest.desc',
      type: 'armor',
      slot: 'torso',
      icon: '🦺',
      iconImage: '/assets/icons/equipment/drifter_vest.png',
      price: 70,
      weight: 3,
      durability: 100,
      level: 1,
      rarity: 'common',
      requirements: { level: 1 },
      armor: { head: 0, torso: 14, arms: 4, legs: 0 },
      energyArmor: { head: 0, torso: 14, arms: 4, legs: 0 },
      radiationProtection: 2,
    },
    ...over,
  };
}

function mockCraft(entry) {
  api.getCraft.mockResolvedValue({
    status: 200,
    data: {
      recipes: [],
      activeJob: null,
      items: [],
      training: [],
      armorSets: { tiers: {}, sets: [] },
    },
  });
  api.getCharacter.mockResolvedValue({
    status: 200,
    data: { character: CHARACTER },
  });
  api.getInventory.mockResolvedValue({
    status: 200,
    data: { items: [entry] },
  });
  api.getLocation.mockResolvedValue({
    status: 200,
    data: { type: 'city' },
  });
}

describe('v1.70 armor plate workshop UI', () => {
  it('renders three plate slots and sends material + zone to the API', async () => {
    mockCraft(armorEntry());
    const updated = armorEntry({
      armorPlates: [
        { slot: 0, material: 'asbestos', zone: 'head', code: 1, physical: 8, energy: 0, radiation: 0, poisonResist: 0 },
        ...armorEntry().armorPlates.slice(1),
      ],
      item: {
        ...armorEntry().item,
        armor: { head: 8, torso: 14, arms: 4, legs: 0 },
      },
    });
    api.setArmorPlate.mockResolvedValue({
      status: 200,
      data: {
        character: { ...CHARACTER, money: 900 },
        inventory: [updated],
        price: 100,
        slot: 0,
        material: 'asbestos',
        zone: 'head',
      },
    });
    const root = document.getElementById('root');
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    const upgradeTab = [...root.querySelectorAll('.craft-tab')].find(
      (btn) => btn.textContent === t('ui.craft.tab.upgrades'),
    );
    upgradeTab.click();
    await settle();

    expect(root.querySelectorAll('.upgrade-weapon-pick')).toHaveLength(1);
    expect(root.querySelectorAll('.armor-plate-slot')).toHaveLength(3);
    const slot = root.querySelector('.armor-plate-slot[data-slot="0"]');
    const materialSelect = slot.querySelector('.plate-material-select');
    const zoneSelect = slot.querySelector('.plate-zone-select');
    expect([...materialSelect.options].map((option) => option.value)).toEqual([
      '',
      'asbestos',
      'titanium',
      'lead',
    ]);
    expect([...zoneSelect.options].map((option) => option.value)).toEqual([
      '',
      'head',
      'arms',
      'torso',
      'legs',
    ]);
    materialSelect.value = 'asbestos';
    materialSelect.dispatchEvent(new Event('change'));
    zoneSelect.value = 'head';
    zoneSelect.dispatchEvent(new Event('change'));
    expect(slot.querySelector('.armor-plate-cost').textContent).toContain('100');
    slot.querySelector('.plate-btn').click();
    await settle();
    expect(api.setArmorPlate).toHaveBeenCalledWith(21, 0, 'asbestos', 'head');
    expect(root.querySelector('.location-action-message').textContent).toContain(
      t('ui.armor_plate.saved', {
        slot: 1,
        material: t('ui.armor_plate.material.asbestos'),
        zone: t('ui.armor_plate.zone.head'),
      }),
    );
    // The refreshed response now shows the installed plate and its bonus.
    expect(
      root.querySelector('.armor-plate-slot[data-slot="0"] .armor-plate-icon').getAttribute('src'),
    ).toBe('/assets/icons/plates/asbestos.png');
    expect(root.textContent).toContain(t('ui.armor_plate.bonus.asbestos', { value: 8 }));
  });

  it('shows both laser lens variants and passes the chosen variant to upgradeItem', async () => {
    const laser = {
      inventoryId: 31,
      itemId: 'energy_pistol',
      qty: 1,
      condition: { current: 100, max: 100, base: 100, accuracy: 0, magazine: 0, range: 0, damage: 0 },
      upgradeOptions: [
        {
          stat: 'magazine', level: 0, maxLevel: 3, price: 200, perLevel: 1, unit: 'flat',
          titleKey: 'ui.inventory.upgrade.battery',
          partKey: 'ui.craft.upgrade.slot.battery',
          part: 'battery', order: 0,
        },
        {
          stat: 'range', level: 0, maxLevel: 3, price: 200, perLevel: 1, unit: 'flat',
          titleKey: 'ui.inventory.upgrade.range',
          partKey: 'ui.craft.upgrade.slot.range',
          part: 'scope', order: 1,
        },
        {
          stat: 'special', variant: 'damage', level: 0, maxLevel: 3, price: 200, perLevel: 10, unit: 'percent',
          titleKey: 'ui.inventory.upgrade.lens',
          partKey: 'ui.craft.upgrade.slot.lens_damage',
          part: 'lens', order: 2,
        },
        {
          stat: 'special', variant: 'range', level: 0, maxLevel: 3, price: 200, perLevel: 1, unit: 'flat',
          titleKey: 'ui.inventory.upgrade.lens',
          partKey: 'ui.craft.upgrade.slot.lens_range',
          part: 'lens', order: 2,
        },
      ],
      item: {
        id: 'energy_pistol',
        nameKey: 'item.energy_pistol.name',
        descriptionKey: 'item.energy_pistol.desc',
        type: 'weapon',
        weaponCategory: 'energy',
        tags: ['energy', 'laser'],
        icon: '🔫',
        iconImage: '/assets/icons/equipment/energy_pistol.png',
        price: 1400,
        requirements: { level: 8 },
      },
    };
    mockCraft(laser);
    api.upgradeItem.mockResolvedValue({
      status: 200,
      data: {
        character: { ...CHARACTER, money: 800 },
        inventory: [laser],
        price: 200,
        stat: 'special',
        variant: 'damage',
        level: 1,
      },
    });
    const root = document.getElementById('root');
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    const upgradeTab = [...root.querySelectorAll('.craft-tab')].find(
      (btn) => btn.textContent === t('ui.craft.tab.upgrades'),
    );
    upgradeTab.click();
    await settle();

    expect(root.querySelectorAll('.upgrade-slot')).toHaveLength(4);
    const damageSlot = root.querySelector(
      '.upgrade-slot[data-stat="special"][data-variant="damage"]',
    );
    const rangeSlot = root.querySelector(
      '.upgrade-slot[data-stat="special"][data-variant="range"]',
    );
    expect(damageSlot).toBeTruthy();
    expect(rangeSlot).toBeTruthy();
    expect(damageSlot.querySelector('.upgrade-slot-part').textContent).toBe(
      t('ui.craft.upgrade.slot.lens_damage'),
    );
    expect(rangeSlot.querySelector('.upgrade-slot-part').textContent).toBe(
      t('ui.craft.upgrade.slot.lens_range'),
    );
    expect(damageSlot.querySelector('.upgrade-slot-icon').getAttribute('src')).toBe(
      '/assets/icons/upgrades/lens_1.png',
    );
    damageSlot.querySelector('.upgrade-btn').click();
    await settle();
    expect(api.upgradeItem).toHaveBeenCalledWith(31, 'special', 'damage');
  });
});

describe('v1.70 armor plate inventory details', () => {
  it('lists installed plates in the item detail panel', async () => {
    const entry = armorEntry({
      armorPlates: [
        { slot: 0, material: 'asbestos', zone: 'head', code: 1, physical: 8, energy: 0, radiation: 0, poisonResist: 0 },
        { slot: 1, material: 'titanium', zone: 'arms', code: 6, physical: 0, energy: 8, radiation: 0, poisonResist: 0 },
        { slot: 2, material: 'lead', zone: 'torso', code: 11, physical: 0, energy: 0, radiation: 10, poisonResist: 1 },
      ],
    });
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: {
          weapon: null,
          head: null,
          torso: { inventoryId: 21 },
          jacket: null,
          legs: null,
          boots: null,
        },
        items: [entry],
        capacity: { usedSlots: 1, maxSlots: 20 },
        workshop: { available: true, canDismantle: true },
        armorSets: { tiers: {}, sets: [] },
      },
    });
    api.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: CHARACTER },
    });
    const root = document.getElementById('root');
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();
    const card = root.querySelector('.inv-item');
    expect(card).toBeTruthy();
    card.click();
    await settle();
    const detail = root.querySelector('.inv-detail');
    expect(detail.textContent).toContain(
      t('ui.inventory.plate.asbestos', { value: 8, zone: t('ui.armor_plate.zone.head') }),
    );
    expect(detail.textContent).toContain(
      t('ui.inventory.plate.titanium', { value: 8, zone: t('ui.armor_plate.zone.arms') }),
    );
    expect(detail.textContent).toContain(
      t('ui.inventory.plate.lead', {
        value: 10,
        poison: 1,
        zone: t('ui.armor_plate.zone.torso'),
      }),
    );
    expect(audio).toBeTruthy();
  });
});
