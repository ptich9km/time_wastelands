// @vitest-environment jsdom
// v0.87: compact contract board (tabs, search, visible lock reason, two-step
// abandon confirmation).

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getContracts: vi.fn(),
  acceptContract: vi.fn(),
  claimContract: vi.fn(),
  abandonContract: vi.fn(),
}));

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { renderContracts } from '../client/js/screens/contracts.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data', 'i18n', 'ru.json'), 'utf8'));

const CONTRACTS = [
  {
    contractId: 'zarya_rats',
    status: 'available',
    nameKey: 'contract.zarya_rats.name',
    descriptionKey: 'contract.zarya_rats.desc',
    locationNameKey: 'location.zarya.name',
    locationId: 'zarya',
    progress: 0,
    qty: 3,
    canAccept: false,
    reason: 'level',
    minLevel: 5,
    rewards: { money: 100, xp: 50 },
  },
  {
    contractId: 'caravan_run',
    status: 'active',
    nameKey: 'contract.caravan_run.name',
    descriptionKey: 'contract.caravan_run.desc',
    locationNameKey: 'location.zarya.name',
    locationId: 'zarya',
    progress: 1,
    qty: 2,
    canClaim: false,
    rewards: { money: 200, items: [{ itemId: 'medkit', qty: 2 }] },
  },
];

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '<div id="root"></div>';
});

describe('v0.87 compact contracts board', () => {
  it('renders tabs, filters by status and shows visible lock reasons', async () => {
    api.getContracts.mockResolvedValue({
      status: 200,
      data: { character: { id: 1 }, locationId: 'zarya', contracts: CONTRACTS },
    });
    const root = document.getElementById('root');
    await renderContracts(root, {});
    await settle();

    expect(root.querySelector('.compact-window')).toBeTruthy();
    expect(root.querySelectorAll('.contract-card')).toHaveLength(2);
    expect(root.querySelectorAll('.contract-tab')).toHaveLength(4);
    expect(root.querySelector('.contract-reason').textContent).toBe(
      t('ui.contract.reason.level', {
        level: 5,
        location: t('location.zarya.name'),
        rank: 0,
        rep: 0,
      }),
    );

    const activeTab = [...root.querySelectorAll('.contract-tab')].find((btn) =>
      btn.textContent.startsWith(t('ui.contract.tab.active')));
    activeTab.click();
    expect(root.querySelectorAll('.contract-card')).toHaveLength(1);
    expect(root.textContent).toContain(t('contract.caravan_run.name'));

    const search = root.querySelector('.contract-search');
    search.value = 'нет-такого';
    search.dispatchEvent(new Event('input'));
    expect(root.querySelectorAll('.contract-card')).toHaveLength(0);
  });

  it('requires a second click to abandon an active contract', async () => {
    api.getContracts.mockResolvedValue({
      status: 200,
      data: { character: { id: 1 }, locationId: 'zarya', contracts: CONTRACTS },
    });
    api.abandonContract.mockResolvedValue({
      status: 200,
      data: { character: { id: 1 } },
    });
    const root = document.getElementById('root');
    await renderContracts(root, {});
    await settle();

    const abandon = root.querySelector('.contract-abandon');
    abandon.click();
    expect(api.abandonContract).not.toHaveBeenCalled();
    expect(abandon.textContent).toBe(t('ui.contract.button.abandon_confirm'));
    abandon.click();
    await settle();
    expect(api.abandonContract).toHaveBeenCalledWith('caravan_run');
  });
});


describe('v0.89-fix layout regressions', () => {
  it('pins the city card in the rail and keeps compact layout blocks', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
    expect(css).toMatch(/\.right-rail-nearby \{[\s\S]*?flex-direction: column;/);
    expect(css).toMatch(/\.city-rail-panel \{[\s\S]*?border-left: 3px solid var\(--accent\);/);
    expect(css).toMatch(/\.shop-import\[hidden\],[\s\S]*?\.shop-city\[hidden\] \{[\s\S]*?display: none !important;/);
    expect(css).toMatch(/\.mission-blueprint-row \{[\s\S]*?grid-template-columns: 32px minmax\(0, 1fr\);/);
    expect(css).toMatch(/\.mission-blueprint-row \.mission-blueprint-buy \{[\s\S]*?white-space: normal;/);
    expect(css).toMatch(/body \.mission-tab,[\s\S]*?border-image: none;/);
    expect(css).toMatch(/\.shop-wallet\.panel,[\s\S]*?\.city-report-box\.panel \{[\s\S]*?border-image: none;/);
    expect(css).toMatch(/\.contract-card \.location-meta\.contract-tags \{[\s\S]*?overflow: visible;/);
  });

  it('has i18n keys for blueprint purchase and NPC dialog close', async () => {
    const { readFileSync } = await import('node:fs');
    for (const lang of ['ru', 'en']) {
      const dict = JSON.parse(readFileSync(path.join(ROOT, `data/i18n/${lang}.json`), 'utf8'));
      expect(dict['ui.mission.blueprints.bought'], lang).toBeTruthy();
      expect(dict['ui.npc.button.close'], lang).toBeTruthy();
    }
  });
});
