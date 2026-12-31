// @vitest-environment jsdom
// v1.24: shared two-sided trade window — live updates, my side bottom, other
// side top.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getInventory: vi.fn(),
  getBlueprints: vi.fn(async () => ({ status: 200, data: { recipes: [] } })),
  openTrade: vi.fn(),
  updateTradeSelection: vi.fn(),
  confirmTrade: vi.fn(),
  declineTrade: vi.fn(),
}));

import * as api from '../client/js/api.js';
import { setLang } from '../client/js/i18n.js';
import {
  closeTradeWindow,
  openTradeCompose,
  openTradeWindow,
  tradeErrorText,
} from '../client/js/screens/player-trade.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));

const TRADE_ID = 'trade-1';
const EMPTY_SESSION = {
  id: TRADE_ID,
  sides: [
    { characterId: 1, name: 'Parent', items: [], money: 0, ready: false },
    { characterId: 2, name: 'Kid', items: [], money: 0, ready: false },
  ],
  expiresAt: new Date(Date.now() + 300_000).toISOString(),
};

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '';
  api.getInventory.mockResolvedValue({
    status: 200,
    data: {
      items: [
        {
          inventoryId: 11,
          itemId: 'medkit',
          qty: 5,
          equippedSlot: null,
          item: { nameKey: 'item.medkit.name', iconImage: '/assets/icons/loot/medkit.png' },
        },
        {
          inventoryId: 12,
          itemId: 'pipe_carbine',
          qty: 1,
          equippedSlot: 'weapon',
          item: { nameKey: 'item.pipe_carbine.name' },
        },
      ],
      character: { money: 100 },
    },
  });
  api.openTrade.mockResolvedValue({ status: 200, data: { ok: true, session: EMPTY_SESSION } });
  api.updateTradeSelection.mockResolvedValue({ status: 200, data: { ok: true, session: EMPTY_SESSION } });
  api.confirmTrade.mockResolvedValue({ status: 200, data: { ok: true } });
  api.declineTrade.mockResolvedValue({ status: 200, data: { ok: true } });
});

afterEach(() => {
  closeTradeWindow();
  document.body.innerHTML = '';
});

describe('v1.24 shared trade window', () => {
  it('opens the shared window for both and sends every selection change', async () => {
    const resultPromise = openTradeCompose({ id: 2, name: 'Kid' }, 1);
    await settle();
    await settle();
    expect(await resultPromise).toEqual({ ok: true });
    expect(api.openTrade).toHaveBeenCalledWith(2);

    const card = document.querySelector('.trade-shared-card');
    expect(card).toBeTruthy();
    expect(card.querySelector('.trade-modal-title')?.textContent).toContain('Kid');
    expect(card.querySelector('.trade-other-section')?.textContent).toContain(
      RU['ui.trade.nothing_offered'],
    );
    const rows = card.querySelectorAll('.trade-my-section .trade-item-row');
    expect(rows).toHaveLength(1); // equipped weapon is filtered out
    expect(rows[0].textContent).toContain(RU['item.medkit.name']);

    const check = rows[0].querySelector('.trade-item-check');
    const qty = rows[0].querySelector('.trade-item-qty');
    expect(qty.disabled).toBe(true);
    check.checked = true;
    check.dispatchEvent(new Event('change'));
    await settle();
    expect(api.updateTradeSelection).toHaveBeenCalledWith(
      TRADE_ID,
      [{ inventoryId: 11, qty: 5 }],
      0,
    );
  });

  it('re-renders the shared window when the other side changes items or money', async () => {
    await openTradeWindow(EMPTY_SESSION, 1);
    await settle();
    await settle();

    const updated = {
      ...EMPTY_SESSION,
      sides: [
        {
          characterId: 1,
          name: 'Parent',
          items: [
            { inventoryId: 11, itemId: 'medkit', qty: 2, nameKey: 'item.medkit.name' },
          ],
          money: 0,
          ready: false,
        },
        {
          characterId: 2,
          name: 'Kid',
          items: [
            { inventoryId: 21, itemId: 'scrap_metal', qty: 3, nameKey: 'item.scrap_metal.name' },
          ],
          money: 5,
          ready: true,
        },
      ],
    };
    await openTradeWindow(updated, 1);

    const card = document.querySelector('.trade-shared-card');
    const other = card.querySelector('.trade-other-section');
    expect(other.textContent).toContain(RU['item.scrap_metal.name']);
    expect(other.textContent).toContain('×3');
    expect(other.querySelector('.trade-given-money')?.textContent).toContain('5');
    expect(other.querySelector('.trade-ready-badge')?.textContent).toBe(RU['ui.trade.ready']);

    const myRows = card.querySelectorAll('.trade-my-section .trade-item-row');
    expect(myRows[0].querySelector('.trade-item-check').checked).toBe(true);
    expect(myRows[0].querySelector('.trade-item-qty').value).toBe('2');

    card.querySelector('.trade-confirm-btn').click();
    await settle();
    expect(api.confirmTrade).toHaveBeenCalledWith(TRADE_ID);
  });

  it('cancels the shared trade from the window', async () => {
    await openTradeWindow(EMPTY_SESSION, 1);
    await settle();
    document.querySelector('.trade-cancel-btn').click();
    await settle();
    expect(api.declineTrade).toHaveBeenCalledWith(TRADE_ID);
    expect(document.querySelector('.trade-modal-overlay')).toBeNull();
  });

  it('maps server trade errors to localized text', () => {
    expect(tradeErrorText('already_trading')).toBe(RU['ui.trade.error.already_trading']);
    expect(tradeErrorText('unknown_code')).toBe(RU['ui.error.data']);
  });
});
