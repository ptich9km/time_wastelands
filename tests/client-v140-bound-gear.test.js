// @vitest-environment jsdom
// v1.40: bound gear is shown with its owner in the inventory detail and hover
// card, and drop/salvage controls stay locked.

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getInventory: vi.fn(),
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

  it('shows the owner and disables drop/salvage for soulbound gear', async () => {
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
    expect(drop?.disabled).toBe(true);
    expect(dismantle?.disabled).toBe(true);
  });
});
