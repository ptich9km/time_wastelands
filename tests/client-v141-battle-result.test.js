// @vitest-environment jsdom
// v1.41: large mission rewards must stay compact and keep the return button
// visible: duplicate loot is aggregated and the details panel scrolls.

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
}));
vi.mock('../client/js/audio.js', () => ({
  audio: { playVictory: vi.fn(), playDefeat: vi.fn() },
}));

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { showBattleResult } from '../client/js/screens/battle-result.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));
const CSS = readFileSync(path.join(ROOT, 'client/css/battle.css'), 'utf8');

describe('v1.41 compact battle result', () => {
  beforeAll(async () => {
    api.getDictionary.mockResolvedValue(RU);
    await setLang('ru');
  });

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('aggregates duplicate loot, uses a compact grid and keeps the return button outside the scroll area', () => {
    const items = [
      { id: 'medkit', nameKey: 'item.medkit.name', icon: '💊' },
      { id: 'canvas_pants', nameKey: 'item.canvas_pants.name', icon: '👖', type: 'armor' },
      { id: 'blueprint_psi_l6_acolyte_head', nameKey: 'item.blueprint_psi_l6_acolyte_head.name', icon: '📜' },
    ];
    const loot = [
      ...Array.from({ length: 5 }, () => ({ itemId: 'canvas_pants', qty: 1 })),
      ...Array.from({ length: 10 }, (_, index) => ({ itemId: index === 0 ? 'medkit' : 'old_coin', qty: 1 })),
      { itemId: 'medkit', qty: 2 },
      { itemId: 'blueprint_psi_l6_acolyte_head', qty: 1 },
    ];
    const container = document.createElement('div');
    document.body.append(container);
    showBattleResult(container, {
      result: 'victory',
      rewards: {
        xp: 100,
        loot,
        overflow: [{ itemId: 'canvas_pants', qty: 1 }],
      },
      items,
      returnKey: 'ui.mission.return',
    });
    const rows = [...container.querySelectorAll('.battle-result-loot-row')];
    expect(container.querySelector('.battle-result-loot-grid')).toBeTruthy();
    const pants = rows.find((row) => row.textContent.includes(t('item.canvas_pants.name')));
    expect(pants).toBeTruthy();
    expect(pants.textContent).toContain('×5');
    const medkit = rows.find((row) => row.textContent.includes(t('item.medkit.name')));
    expect(medkit.textContent).toContain('×3');
    expect(container.querySelector('.battle-result-return')).toBeTruthy();
    expect(container.querySelector('.battle-result-details')).toBeTruthy();
    const overflow = container.querySelector('.battle-result-overflow');
    expect(overflow).toBeTruthy();
    expect(overflow.textContent).toContain(t('ui.battle.result.overflow_title'));
    expect(overflow.textContent).toContain(`×1`);
    expect(CSS).toContain('max-height: calc(100dvh - 24px)');
    expect(CSS).toContain('overflow-y: auto');
    expect(CSS).toContain('.battle-result-loot-grid');
    expect(CSS).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
  });
});
