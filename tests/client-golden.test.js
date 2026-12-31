// @vitest-environment jsdom
// v0.4: golden mob art chain and workbench sprite icons. The screens are
// framework-free, so the assertions are on rendered DOM nodes.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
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
    craftItem: vi.fn(),
    claimCraft: vi.fn(),
  };
});

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { mobIcon } from '../client/js/icons.js';
import { renderCraft } from '../client/js/screens/craft.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data', 'i18n', 'ru.json'), 'utf8'));

const CHARACTER = {
  name: 'Test Runner',
  level: 2,
  money: 50,
  location_id: 'zarya',
  hp_current: 40,
  hp_max: 65,
  ap_max: 21,
  profession: null,
  perk_points: 0,
  skills: [],
};

const RECIPE = {
  recipeId: 'craft_ammo_light',
  nameKey: 'recipe.craft_ammo_light.name',
  descriptionKey: 'recipe.craft_ammo_light.desc',
  requirements: { level: 2 },
  inputs: [
    { itemId: 'scrap_metal', qty: 2 },
    { itemId: 'chemicals', qty: 1 },
  ],
  output: { itemId: 'ammo_light', qty: 2 },
  craftTime: 0,
  canCraft: true,
};

let root = null;

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeAll(() => {
  setLang({ dict: RU, lang: 'ru' });
});

beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
});

afterEach(() => {
  root.remove();
  vi.clearAllMocks();
});

describe('mobIcon: golden chain', () => {
  it('prefers _golden, then _elite, then the base sprite', () => {
    const icon = mobIcon({ refId: 'pipe_rat', isGolden: true }, '?', 'mob-icon');
    expect(icon.tagName).toBe('IMG');
    expect(icon.getAttribute('src')).toBe('/assets/mobs/pipe_rat_golden.png');

    icon.dispatchEvent(new Event('error'));
    expect(icon.getAttribute('src')).toBe('/assets/mobs/pipe_rat_elite.png');

    icon.dispatchEvent(new Event('error'));
    expect(icon.getAttribute('src')).toBe('/assets/mobs/pipe_rat.png');
  });

  it('keeps the elite chain for elites and the plain sprite otherwise', () => {
    const elite = mobIcon({ refId: 'rat_elder', isElite: true }, '?', 'mob-icon');
    expect(elite.getAttribute('src')).toBe('/assets/mobs/rat_elder_elite.png');

    const plain = mobIcon({ refId: 'rat_elder' }, '?', 'mob-icon');
    expect(plain.getAttribute('src')).toBe('/assets/mobs/rat_elder.png');
  });
});

describe('craft screen: sprite icons', () => {
  it('renders real item sprites when the API ships item definitions', async () => {
    api.getCraft.mockResolvedValue({
      status: 200,
      data: {
        recipes: [RECIPE],
        activeJob: null,
        items: [
          { id: 'scrap_metal', nameKey: 'item.scrap_metal.name', icon: '⚙️', iconImage: '/assets/icons/loot/scrap_metal.png' },
          { id: 'chemicals', nameKey: 'item.chemicals.name', icon: '🧪' },
          { id: 'ammo_light', nameKey: 'item.ammo_light.name', icon: '🔸', iconImage: '/assets/icons/loot/ammo_light.png' },
        ],
      },
    });
    api.getCharacter.mockResolvedValue({ status: 200, data: { character: CHARACTER } });
    api.getInventory.mockResolvedValue({
      status: 200,
      data: { items: [{ inventoryId: 1, itemId: 'scrap_metal', qty: 2, qtyOwned: 2 }] },
    });
    api.getLocation.mockResolvedValue({ status: 200, data: { type: 'city' } });

    renderCraft(root, { onBack: vi.fn() });
    await settle();
    root.querySelector('.craft-card-summary').click();

    const inputIcons = [...root.querySelectorAll('.craft-input-icon')];
    expect(inputIcons).toHaveLength(2);
    // scrap_metal has iconImage → an <img>; chemicals has only an emoji.
    expect(inputIcons[0].tagName).toBe('IMG');
    expect(inputIcons[0].getAttribute('src')).toBe('/assets/icons/loot/scrap_metal.png');
    expect(inputIcons[1].tagName).toBe('SPAN');
    expect(inputIcons[1].textContent).toBe('🧪');

    // v0.74: the expanded blueprint previews the output as a pen sketch.
    const output = root.querySelector('.craft-output-icon');
    expect(output.tagName).toBe('IMG');
    expect(output.getAttribute('src')).toBe('/assets/icons/sketches/ammo_light.png');
    expect(t('recipe.craft_ammo_light.name')).toBeTruthy();
  });
});
