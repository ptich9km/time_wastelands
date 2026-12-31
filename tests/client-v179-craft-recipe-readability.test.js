// @vitest-environment jsdom
// v1.79: an expanded recipe must be readable at a glance — the ingredient rows
// spell out how many are held versus how many are wanted, in a large face, and
// the card body stays compact instead of a full-width column of stretched rows.

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const mocks = vi.hoisted(() => ({
  getDictionary: vi.fn(),
  getCraft: vi.fn(),
  getCharacter: vi.fn(),
  getInventory: vi.fn(),
  getBlueprints: vi.fn(async () => ({ status: 200, data: { recipes: [] } })),
  getLocation: vi.fn(),
  craftItem: vi.fn(),
  claimCraft: vi.fn(),
  trainRecipe: vi.fn(),
  upgradeItem: vi.fn(),
  setArmorPlates: vi.fn(),
}));

vi.mock('../client/js/api.js', () => mocks);

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { renderCraft } from '../client/js/screens/craft.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n', 'ru.json'), 'utf8'));
const CSS = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** One ingredient in the backpack, one short. */
const RECIPE = {
  recipeId: 'craft_ammo_light',
  nameKey: 'recipe.craft_ammo_light.name',
  descriptionKey: 'recipe.craft_ammo_light.desc',
  requirements: { level: 1 },
  inputs: [
    { itemId: 'scrap_metal', qty: 2 },
    { itemId: 'chemicals', qty: 3 },
  ],
  output: { itemId: 'ammo_light', qty: 2 },
  craftTime: 0,
  canCraft: false,
};

function mockLoad() {
  api.getCraft.mockResolvedValue({
    status: 200,
    data: {
      recipes: [RECIPE],
      activeJob: null,
      armorSets: [],
      items: [
        {
          id: 'ammo_light',
          nameKey: 'item.ammo_light.name',
          type: 'ammo',
          icon: '📦',
          charges: 10,
          descriptionKey: 'item.ammo_light.desc',
        },
        { id: 'scrap_metal', nameKey: 'item.scrap_metal.name', type: 'misc', icon: '🔩' },
        { id: 'chemicals', nameKey: 'item.chemicals.name', type: 'misc', icon: '🧪' },
      ],
    },
  });
  api.getCharacter.mockResolvedValue({
    status: 200,
    data: { character: { id: 1, name: 'Лёша', level: 5, money: 1000, location_id: 'zarya' } },
  });
  api.getInventory.mockResolvedValue({
    status: 200,
    data: {
      items: [
        { inventoryId: 1, itemId: 'scrap_metal', qty: 5 },
        { inventoryId: 2, itemId: 'chemicals', qty: 1 },
      ],
    },
  });
  api.getLocation.mockResolvedValue({ status: 200, data: { type: 'city' } });
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  api.getDictionary.mockResolvedValue(RU);
  document.body.innerHTML = '<div id="root"></div>';
});

describe('v1.79 expanded recipe readability', () => {
  it('spells held versus wanted counts apart, with an enough marker', async () => {
    mockLoad();
    const root = document.getElementById('root');
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    root.querySelector('.craft-card-summary').click();
    await settle();

    const rows = [...root.querySelectorAll('.craft-input')];
    expect(rows).toHaveLength(2);

    expect(rows[0].classList.contains('ok')).toBe(true);
    expect(rows[0].querySelector('.craft-input-mark').textContent).toBe('✓');
    expect(rows[0].querySelector('.craft-input-have').textContent).toBe('5');
    expect(rows[0].querySelector('.craft-input-need').textContent).toBe('×2');

    expect(rows[1].classList.contains('missing')).toBe(true);
    expect(rows[1].querySelector('.craft-input-mark').textContent).toBe('✗');
    expect(rows[1].querySelector('.craft-input-have').textContent).toBe('1');
    expect(rows[1].querySelector('.craft-input-need').textContent).toBe('×3');
    expect(rows[1].textContent).toContain(t('item.chemicals.name'));
  });

  it('keeps the expanded body short: one section label, no output heading', async () => {
    mockLoad();
    const root = document.getElementById('root');
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    root.querySelector('.craft-card-summary').click();
    await settle();

    const labels = [...root.querySelectorAll('.craft-card.expanded .craft-section-label')];
    expect(labels).toHaveLength(1);
    expect(labels[0].textContent).toBe(t('ui.craft.inputs'));
    // The produced item names itself inside the notebook sheet.
    expect(root.querySelector('.craft-output-name')).not.toBeNull();
    expect(root.textContent).not.toContain(t('ui.craft.output'));
  });

  it('pins the large type and the compact ingredient cells in CSS', () => {
    const block = (selector) => {
      const start = CSS.indexOf(selector);
      expect(start, `missing ${selector}`).toBeGreaterThanOrEqual(0);
      return CSS.slice(start, CSS.indexOf('}', start) + 1);
    };
    expect(block('.craft-input-name {')).toContain('font-size: 17px');
    expect(block('.craft-input-progress {')).toContain('font-size: 19px');
    expect(block('.craft-input-icon {')).toContain('width: 32px');
    expect(block('.craft-summary-input {')).toContain('font-size: 13px');
    expect(block('.craft-card-desc {')).toContain('-webkit-line-clamp: 2');
    // Ingredient rows are bounded cells, not one stretched full-width column.
    expect(block('.craft-inputs {')).toContain(
      'grid-template-columns: repeat(auto-fill, minmax(250px, 340px));',
    );
    expect(block('.craft-input {')).toContain('min-height: 44px');
    expect(block('.craft-input-mark {')).toContain('border-radius: 50%');
  });
});
