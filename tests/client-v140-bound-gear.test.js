// @vitest-environment jsdom
// v1.40: bound gear is shown with its owner in the inventory detail and hover
// card. v1.78: a personal piece stays repairable while worn and still droppable;
// only salvage (handing the item's material value to somebody else) stays
// locked. A worn instance stays out of the backpack grid so it cannot read as a
// second copy of itself.

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getInventory: vi.fn(),
  getBlueprints: vi.fn(async () => ({ status: 200, data: { recipes: [] } })),
  equipItem: vi.fn(),
  unequipItem: vi.fn(),
  repairItem: vi.fn(),
  dropItem: vi.fn(),
  dismantleItem: vi.fn(),
  useItem: vi.fn(),
}));

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { renderInventory } from '../client/js/screens/inventory.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('bound item display', () => {
  let root;

  beforeAll(async () => {
    api.getDictionary.mockResolvedValue(RU);
    await setLang('ru');
  });

  beforeEach(() => {
    vi.clearAllMocks();
    api.getDictionary.mockResolvedValue(RU);
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.append(root);
  });

  it('shows the owner, keeps drop open and locks salvage for soulbound gear', async () => {
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: {},
        items: [
          {
            inventoryId: 12,
            itemId: 'leather_jacket',
            qty: 1,
            equippedSlot: null,
            boundTo: 'Леша',
            quality: 'common',
            item: {
              id: 'leather_jacket',
              nameKey: 'item.leather_jacket.name',
              descriptionKey: 'item.leather_jacket.desc',
              type: 'armor',
              price: 50,
              weight: 2,
              tags: ['armor'],
            },
          },
        ],
      },
    });
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const boundText = t('ui.inventory.detail.bound_to', { name: 'Леша' });
    expect(root.querySelector('.inv-detail-bound')?.textContent).toBe(boundText);
    expect(root.querySelector('.inv-item')?.dataset.itemTooltip).toContain(boundText);
    const buttons = [...root.querySelectorAll('button')];
    const drop = buttons.find((button) => button.classList.contains('btn-icon-action')
      && button.getAttribute('aria-label') === t('ui.inventory.button.drop'));
    const dismantle = buttons.find((button) =>
      button.getAttribute('aria-label') === t('ui.inventory.button.dismantle'));
    expect(drop?.disabled).toBe(false);
    expect(dismantle?.disabled).toBe(true);
    expect(dismantle?.title).toBe(t('ui.inventory.error.bound'));
  });

  it('offers repair for a soulbound piece — being personal never blocks fixing it', async () => {
    const spare = {
      inventoryId: 21,
      itemId: 'leather_jacket',
      qty: 1,
      equippedSlot: null,
      boundTo: 'Леша',
      quality: 'common',
      condition: {
        current: 10, max: 90, base: 100, accuracy: 0, magazine: 0, range: 0, damage: 0,
      },
      item: {
        id: 'leather_jacket',
        nameKey: 'item.leather_jacket.name',
        descriptionKey: 'item.leather_jacket.desc',
        type: 'armor',
        slot: 'jacket',
        price: 50,
        weight: 2,
        tags: ['armor'],
      },
    };
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: {},
        items: [spare],
        workshop: { available: true, canDismantle: true, repairResources: [] },
        character: { money: 5000 },
      },
    });
    api.repairItem.mockResolvedValue({
      status: 200,
      data: {
        inventory: [{ ...spare, condition: { ...spare.condition, current: 90 } }],
        equipped: {},
        character: { money: 4900 },
      },
    });
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    const repair = [...root.querySelectorAll('.clean-btn')].find(
      (button) => button.textContent === t('ui.inventory.button.repair'),
    );
    expect(repair, root.querySelector('.inv-detail')?.textContent).toBeTruthy();
    expect(repair.disabled).toBe(false);
    repair.click();
    await settle();
    expect(api.repairItem).toHaveBeenCalledWith(21);
  });

  it('never duplicates a worn soulbound row into the backpack grid', async () => {
    const worn = {
      inventoryId: 22,
      itemId: 'leather_jacket',
      qty: 1,
      equippedSlot: 'jacket',
      boundTo: 'Леша',
      quality: 'common',
      condition: {
        current: 10, max: 90, base: 100, accuracy: 0, magazine: 0, range: 0, damage: 0,
      },
      item: {
        id: 'leather_jacket',
        nameKey: 'item.leather_jacket.name',
        descriptionKey: 'item.leather_jacket.desc',
        type: 'armor',
        slot: 'jacket',
        price: 50,
        weight: 2,
        tags: ['armor'],
      },
    };
    api.getInventory.mockResolvedValue({
      status: 200,
      data: {
        equipped: { jacket: { inventoryId: 22, itemId: 'leather_jacket', quality: 'common' } },
        items: [worn],
        workshop: { available: true, canDismantle: true, repairResources: [] },
        character: { money: 5000 },
      },
    });
    renderInventory(root, { onCharacter: vi.fn() });
    await settle();

    // One instance: it shows in the equipment slot, not again as a bag card.
    expect(root.querySelector('.inv-item[data-inventory-id="22"]')).toBeNull();
    expect(root.querySelector('.equip-slot[data-slot="jacket"]')).not.toBeNull();
  });
});
