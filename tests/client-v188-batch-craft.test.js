// @vitest-environment jsdom
// v1.88: batch controls. An instant recipe offers a unit field with a «max»
// shortcut so a 140-unit pile is crafted in one click; timed recipes and one-use
// blueprints keep producing exactly one thing, and a stacked item in the
// inventory card can be salvaged in bulk the same way.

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
  equipItem: vi.fn(),
  unequipItem: vi.fn(),
  repairItem: vi.fn(),
  dropItem: vi.fn(),
  discardBoundItem: vi.fn(),
  useItem: vi.fn(),
  dismantleItem: vi.fn(),
}));

vi.mock('../client/js/api.js', () => mocks);

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { renderCraft } from '../client/js/screens/craft.js';
import { renderInventory } from '../client/js/screens/inventory.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n', 'ru.json'), 'utf8'));
const CSS = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

const FIBER = {
  recipeId: 'craft_thread',
  nameKey: 'recipe.craft_thread.name',
  descriptionKey: 'recipe.craft_thread.desc',
  requirements: { level: 1 },
  inputs: [{ itemId: 'plant_fiber', qty: 1 }],
  output: { itemId: 'thread', qty: 2 },
  craftTime: 0,
  oneShot: false,
  maxBatch: 140,
  canCraft: true,
};

const ROPE = {
  ...FIBER,
  recipeId: 'craft_rope',
  nameKey: 'recipe.craft_rope.name',
  descriptionKey: 'recipe.craft_rope.desc',
  maxBatch: 1,
};
const ANTIDOTE = {
  ...FIBER,
  recipeId: 'craft_spore_antidote',
  nameKey: 'recipe.craft_spore_antidote.name',
  descriptionKey: 'recipe.craft_spore_antidote.desc',
  craftTime: 30,
  maxBatch: 20,
};
const SCROLL = {
  ...FIBER,
  recipeId: 'craft_leather',
  nameKey: 'recipe.craft_leather.name',
  descriptionKey: 'recipe.craft_leather.desc',
  oneShot: true,
};

function mockCraft(recipes) {
  api.getCraft.mockResolvedValue({
    status: 200,
    data: {
      recipes,
      activeJob: null,
      armorSets: [],
      items: [
        { id: 'thread', nameKey: 'item.thread.name', type: 'misc', icon: '🧵' },
        { id: 'plant_fiber', nameKey: 'item.plant_fiber.name', type: 'misc', icon: '🌿' },
      ],
    },
  });
  api.getCharacter.mockResolvedValue({
    status: 200,
    data: { character: { id: 1, name: 'Лёша', level: 5, money: 1000, location_id: 'zarya' } },
  });
  api.getInventory.mockResolvedValue({
    status: 200,
    data: { items: [{ inventoryId: 1, itemId: 'plant_fiber', qty: 140 }] },
  });
  api.getLocation.mockResolvedValue({ status: 200, data: { type: 'city' } });
}

function cardFor(recipeId) {
  return [...document.querySelectorAll('.craft-card')].find(
    (card) => card.querySelector('.craft-card-name')?.textContent === t(`recipe.${recipeId}.name`),
  );
}

async function expand(recipeId) {
  const card = cardFor(recipeId);
  card.querySelector('.craft-card-summary').click();
  await settle();
  return cardFor(recipeId);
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

describe('v1.88 workbench batch crafting', () => {
  it('offers a unit field and the material cap for an instant recipe', async () => {
    mockCraft([FIBER]);
    const root = document.getElementById('root');
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    const card = await expand('craft_thread');

    const field = card.querySelector('.craft-qty');
    expect(field, 'batch field is missing').not.toBeNull();
    expect(field.max).toBe('140');
    expect(field.value).toBe('1');
    expect(field.title).toBe(t('ui.craft.qty_hint', { n: 140 }));
    expect(card.querySelector('.craft-qty-label').textContent).toBe(t('ui.craft.qty_label'));
    expect(card.querySelector('.craft-qty-max').textContent).toBe(t('ui.craft.qty_max'));
    expect(card.querySelector('.craft-btn').textContent).toBe(t('ui.craft.button.craft'));
  });

  it('keeps the button caption fixed while typing and clamps absurd values', async () => {
    mockCraft([FIBER]);
    const root = document.getElementById('root');
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    const card = await expand('craft_thread');
    const field = card.querySelector('.craft-qty');
    const button = card.querySelector('.craft-btn');

    field.value = '25';
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
    // v1.99.3: the caption no longer carries "×N" (it made the button jump
    // in width after every craft); the input itself shows the batch.
    expect(button.textContent).toBe(t('ui.craft.button.craft'));
    expect(field.value).toBe('25');

    field.value = '99999';
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(field.value).toBe('140');
    expect(button.textContent).toBe(t('ui.craft.button.craft'));
  });

  it('«макс» fills the whole pile and one click sends the batch', async () => {
    mockCraft([FIBER]);
    const root = document.getElementById('root');
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    let card = await expand('craft_thread');
    card.querySelector('.craft-qty-max').click();
    await settle();

    card = cardFor('craft_thread');
    expect(card.querySelector('.craft-qty').value).toBe('140');
    api.craftItem.mockResolvedValue({
      status: 200,
      data: {
        mode: 'instant',
        crafted: 140,
        output: { itemId: 'thread', qty: 2 },
        character: { id: 1, name: 'Лёша', level: 5, money: 1000, location_id: 'zarya' },
        inventory: [{ inventoryId: 1, itemId: 'thread', qty: 280 }],
      },
    });
    card.querySelector('.craft-btn').click();
    await settle();

    expect(api.craftItem).toHaveBeenCalledWith('craft_thread', 140);
    // The report is total units produced, not the number of clicks saved.
    expect(document.querySelector('.craft-created')?.textContent).toBe(
      t('ui.craft.created', { name: t('item.thread.name'), qty: 280 }),
    );
  });

  it('hides the field for a timed job, a single-copy recipe and a blueprint', async () => {
    mockCraft([ROPE, ANTIDOTE, SCROLL]);
    const root = document.getElementById('root');
    renderCraft(root, { onBack: vi.fn() });
    await settle();

    for (const recipeId of ['craft_rope', 'craft_spore_antidote', 'craft_leather']) {
      const card = await expand(recipeId);
      expect(card.querySelector('.craft-qty'), recipeId).toBeNull();
      expect(card.querySelector('.craft-btn').textContent, recipeId).toBe(
        t('ui.craft.button.craft'),
      );
      card.querySelector('.craft-card-summary').click();
      await settle();
    }
  });

  it('still crafts a single unit when the field is left alone', async () => {
    mockCraft([FIBER]);
    const root = document.getElementById('root');
    renderCraft(root, { onBack: vi.fn() });
    await settle();
    const card = await expand('craft_thread');
    api.craftItem.mockResolvedValue({
      status: 200,
      data: { mode: 'instant', crafted: 1, output: { itemId: 'thread', qty: 2 }, inventory: [] },
    });
    card.querySelector('.craft-btn').click();
    await settle();

    expect(api.craftItem).toHaveBeenCalledWith('craft_thread', 1);
  });

  it('pins the batch controls in CSS', () => {
    const block = (selector) => {
      const start = CSS.indexOf(selector);
      expect(start, `missing ${selector}`).toBeGreaterThanOrEqual(0);
      return CSS.slice(start, CSS.indexOf('}', start) + 1);
    };
    expect(block('.craft-qty {')).toContain("font-family: 'JetBrains Mono'");
    expect(block('.craft-qty-box {')).toContain('align-items: center');
    expect(block('.inv-dismantle-box {')).toContain('display: inline-flex');
  });
});

describe('v1.88 bulk salvage in the item card', () => {
  const stack = {
    inventoryId: 31,
    itemId: 'medkit',
    qty: 7,
    equippedSlot: null,
    quality: 'common',
    item: {
      id: 'medkit',
      nameKey: 'item.medkit.name',
      descriptionKey: 'item.medkit.desc',
      type: 'consumable',
      price: 40,
      weight: 0.5,
      tags: [],
      effect: { heal: 40 },
    },
  };

  function mockInventory() {
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: {},
        items: [stack],
        workshop: { available: true, canDismantle: true, repairResources: [] },
        character: { money: 5000 },
        capacity: { usedCells: 1, maxCells: 18, usedWeight: 1, maxWeight: 40 },
      },
    });
  }

  it('gives a stack a quantity field with an «all» shortcut', async () => {
    mockInventory();
    const root = document.getElementById('root');
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const field = root.querySelector('.inv-dismantle-qty');
    expect(field, 'salvage field is missing').not.toBeNull();
    expect(field.max).toBe('7');
    // Destructive action: the field never starts with the whole pile.
    expect(field.value).toBe('1');

    root.querySelector('.inv-dismantle-max').click();
    expect(field.value).toBe('7');

    api.dismantleItem.mockResolvedValue({
      status: 200,
      data: {
        inventory: [],
        equipped: {},
        dismantled: { itemId: 'medkit', qty: 7 },
        yield: [{ itemId: 'thread', qty: 14, nameKey: 'item.thread.name' }],
      },
    });
    const button = [...root.querySelectorAll('.btn-icon-action')].find(
      (b) => b.getAttribute('aria-label') === t('ui.inventory.button.dismantle'),
    );
    button.click();
    await settle();
    expect(api.dismantleItem).toHaveBeenCalledWith(31, 7);
  });

  it('keeps a single item at one salvage click with no field', async () => {
    mockInventory();
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: {},
        items: [{ ...stack, qty: 1 }],
        workshop: { available: true, canDismantle: true, repairResources: [] },
        character: { money: 5000 },
      },
    });
    const root = document.getElementById('root');
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    expect(root.querySelector('.inv-dismantle-qty')).toBeNull();
    api.dismantleItem.mockResolvedValue({ status: 200, data: { inventory: [], yield: [] } });
    const button = [...root.querySelectorAll('.btn-icon-action')].find(
      (b) => b.getAttribute('aria-label') === t('ui.inventory.button.dismantle'),
    );
    button.click();
    await settle();
    expect(api.dismantleItem).toHaveBeenCalledWith(31, 1);
  });
});
