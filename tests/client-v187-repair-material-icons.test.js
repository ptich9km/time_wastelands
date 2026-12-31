// @vitest-environment jsdom
// v1.87: the repair card must show WHAT it eats as pictures. A 280px detail panel
// turned three long material names into one unreadable wrapped sentence, so each
// requirement is now an icon chip with have/need, and a short stack disables the
// button instead of failing the click.

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const mocks = vi.hoisted(() => ({
  getDictionary: vi.fn(),
  getInventory: vi.fn(),
  getBlueprints: vi.fn(async () => ({ status: 200, data: { recipes: [] } })),
  getCharacter: vi.fn(),
  equipItem: vi.fn(),
  unequipItem: vi.fn(),
  repairItem: vi.fn(),
  dropItem: vi.fn(),
  discardBoundItem: vi.fn(),
  dismantleItem: vi.fn(),
  useItem: vi.fn(),
}));

vi.mock('../client/js/api.js', () => mocks);

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { renderInventory } from '../client/js/screens/inventory.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n', 'ru.json'), 'utf8'));
const CSS = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function entryWith(repairResources) {
  return {
    inventoryId: 41,
    itemId: 'ak74',
    qty: 1,
    equippedSlot: null,
    quality: 'common',
    condition: {
      current: 20, max: 90, base: 100, accuracy: 0, magazine: 0, range: 0, damage: 0,
    },
    repairResources,
    item: {
      id: 'ak74',
      nameKey: 'item.ak74.name',
      descriptionKey: 'item.ak74.desc',
      type: 'weapon',
      price: 1100,
      weight: 3.4,
      tags: ['weapon'],
    },
  };
}

function mockLoad(entry, money = 5000) {
  api.getInventory.mockResolvedValue({
    status: 200,
    data: {
      equipped: {},
      items: [entry],
      workshop: { available: true, canDismantle: true, repairResources: [] },
      character: { money },
    },
  });
}

const STEEL = {
  itemId: 'steel_ingot',
  nameKey: 'item.steel_ingot.name',
  icon: '🔩',
  iconImage: '/assets/icons/loot/steel_ingot.png',
};
const ALLOY = {
  itemId: 'heavy_alloy',
  nameKey: 'item.heavy_alloy.name',
  icon: '⚙',
  iconImage: '/assets/icons/loot/heavy_alloy.png',
};

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  api.getDictionary.mockResolvedValue(RU);
  document.body.innerHTML = '<div id="root"></div>';
});

describe('v1.87 repair material chips', () => {
  it('draws one picture chip per material with have/need and an icon', async () => {
    mockLoad(
      entryWith([
        { itemId: 'steel_ingot', qty: 3, have: 9, item: STEEL },
        { itemId: 'heavy_alloy', qty: 3, have: 4, item: ALLOY },
      ]),
    );
    const root = document.getElementById('root');
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const chips = [...root.querySelectorAll('.inv-repair-cost')];
    expect(chips).toHaveLength(2);
    expect(root.querySelector('.inv-repair-costs-title').textContent).toBe(
      t('ui.inventory.service.repair_materials'),
    );

    expect(chips[0].classList.contains('ok')).toBe(true);
    expect(chips[0].querySelector('.inv-repair-cost-count').textContent).toBe('9/3');
    expect(chips[0].querySelector('img.inv-repair-cost-icon')?.getAttribute('src')).toBe(
      '/assets/icons/loot/steel_ingot.png',
    );
    expect(chips[0].getAttribute('title')).toBe(`${t('item.steel_ingot.name')}: 9 / 3`);

    // Enough with a margin is still green; the verdict is have >= need.
    expect(chips[1].classList.contains('ok')).toBe(true);
    expect(chips[1].querySelector('.inv-repair-cost-count').textContent).toBe('4/3');
  });

  it('marks a short stack red and blocks the repair click', async () => {
    mockLoad(
      entryWith([
        { itemId: 'steel_ingot', qty: 3, have: 9, item: STEEL },
        { itemId: 'heavy_alloy', qty: 3, have: 1, item: ALLOY },
      ]),
    );
    const root = document.getElementById('root');
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const short = [...root.querySelectorAll('.inv-repair-cost')].find((chip) =>
      chip.classList.contains('missing'),
    );
    expect(short?.querySelector('.inv-repair-cost-count').textContent).toBe('1/3');
    expect(short?.getAttribute('title')).toBe(`${t('item.heavy_alloy.name')}: 1 / 3`);

    const repair = [...root.querySelectorAll('.clean-btn')].find(
      (button) => button.textContent === t('ui.inventory.button.repair'),
    );
    expect(repair, 'repair button is missing').toBeTruthy();
    expect(repair.disabled).toBe(true);
    expect(repair.title).toBe(t('ui.inventory.error.missing_repair_resources'));
    repair.click();
    await settle();
    expect(api.repairItem).not.toHaveBeenCalled();
  });

  it('lets the repair through when every material is present', async () => {
    mockLoad(entryWith([{ itemId: 'steel_ingot', qty: 3, have: 12, item: STEEL }]));
    api.repairItem.mockResolvedValue({
      status: 200,
      data: {
        inventory: [
          entryWith([{ itemId: 'steel_ingot', qty: 0, have: 9, item: STEEL }]),
        ],
        equipped: {},
        character: { money: 4900 },
      },
    });
    const root = document.getElementById('root');
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const repair = [...root.querySelectorAll('.clean-btn')].find(
      (button) => button.textContent === t('ui.inventory.button.repair'),
    );
    expect(repair.disabled).toBe(false);
    repair.click();
    await settle();
    expect(api.repairItem).toHaveBeenCalledWith(41);
  });

  it('draws no verdict when a legacy row has no have count', async () => {
    mockLoad(entryWith([{ itemId: 'steel_ingot', qty: 2, item: STEEL }]));
    const root = document.getElementById('root');
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const chip = root.querySelector('.inv-repair-cost');
    expect(chip.classList.contains('ok')).toBe(false);
    expect(chip.classList.contains('missing')).toBe(false);
    expect(chip.querySelector('.inv-repair-cost-count').textContent).toBe('×2');
    expect([...root.querySelectorAll('.clean-btn')].some((button) =>
      button.textContent === t('ui.inventory.button.repair') && !button.disabled,
    )).toBe(true);
  });

  it('keeps the chips and the disabled reason in CSS and dictionaries', () => {
    const block = (selector) => {
      const start = CSS.indexOf(selector);
      expect(start, `missing ${selector}`).toBeGreaterThanOrEqual(0);
      return CSS.slice(start, CSS.indexOf('}', start) + 1);
    };
    expect(block('.inv-repair-cost-icon {')).toContain('width: 22px');
    expect(block('.inv-repair-cost.missing {')).toContain('border-color: #5a2a2a');
    expect(block('.inv-repair-cost.ok {')).toContain('border-color: #3d5a34');
    expect(RU['ui.inventory.service.repair_materials']).toBeTruthy();
    expect(RU['ui.inventory.service.repair_resources']).toBeUndefined();
  });
});
