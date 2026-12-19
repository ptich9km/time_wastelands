// @vitest-environment jsdom
// v1.22: right-click on a real LAN player in "Players nearby" opens the party
// invite menu.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getFactionState: vi.fn(),
  getLocation: vi.fn(),
  attackLocationActor: vi.fn(),
  attackWorldAgent: vi.fn(),
  joinBattle: vi.fn(),
  getAgentTrade: vi.fn(),
  buyAgentTrade: vi.fn(),
  sellAgentTrade: vi.fn(),
  getActorTrade: vi.fn(),
  buyActorTrade: vi.fn(),
  sellActorTrade: vi.fn(),
  setHomeCity: vi.fn(),
  patrolCity: vi.fn(),
}));

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import {
  disposeNearbyPanel,
  renderNearbyPanel,
} from '../client/js/screens/nearby-panel.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function loc() {
  return {
    id: 'zarya',
    nameKey: 'location.zarya.name',
    type: 'city',
    dangerLevel: 0,
    player: { id: 1, name: 'Parent', isPlayer: true, isLan: false, level: 3, hp: 50, hpMax: 50 },
    lanPlayers: [
      { id: 2, name: 'Kid', isPlayer: false, isLan: true, level: 2, hp: 40, hpMax: 40 },
    ],
    agents: [],
    actors: [
      {
        id: 55,
        nameKey: 'actor.name.1',
        factionId: 'neutral',
        factionNameKey: 'ui.faction.neutral',
        icon: '?',
        archetype: 'neutral',
        profession: 'trader',
        level: 4,
        hp: 60,
        hpMax: 60,
        isPlayer: false,
      },
    ],
    activeBattles: [],
    activeControllerId: null,
    controllingFaction: null,
  };
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '';
  api.getFactionState.mockResolvedValue({ status: 200, data: { factions: [] } });
});

afterEach(() => {
  disposeNearbyPanel();
  document.body.innerHTML = '';
});

describe('v1.22 nearby right-click party invite', () => {
  it('opens an invite menu on a LAN player and calls onInvitePlayer', async () => {
    const onInvitePlayer = vi.fn().mockResolvedValue({ ok: true, message: 'Приглашение отправлено: Kid' });
    await renderNearbyPanel(loc(), { refreshMs: 0, onInvitePlayer });

    const row = [...document.querySelectorAll('.nearby-row')].find((entry) =>
      entry.textContent?.includes('Kid'),
    );
    expect(row).toBeTruthy();
    expect(row.getAttribute('data-tooltip')).toContain(t('ui.location.players.invite_hint'));

    const menuEvent = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 100,
      clientY: 100,
    });
    row.dispatchEvent(menuEvent);
    expect(menuEvent.defaultPrevented).toBe(true);
    const menu = document.querySelector('.nearby-context-menu');
    expect(menu).toBeTruthy();
    const inviteBtn = menu.querySelector('.nearby-context-invite');
    expect(inviteBtn?.textContent).toBe(t('ui.location.players.invite_party'));

    inviteBtn.click();
    await settle();
    expect(onInvitePlayer).toHaveBeenCalledWith(expect.objectContaining({ id: 2, name: 'Kid' }));
    expect(document.querySelector('.nearby-context-menu')).toBeNull();
    expect(document.querySelector('.nearby-error')?.textContent).toContain('Kid');
  });

  it('does not open the invite menu on AI/NPC rows', async () => {
    const onInvitePlayer = vi.fn();
    await renderNearbyPanel(loc(), { refreshMs: 0, onInvitePlayer });
    const actorRow = [...document.querySelectorAll('.nearby-row')].find(
      (entry) => !entry.classList.contains('actor-lan-row') && !entry.classList.contains('actor-self'),
    );
    expect(actorRow).toBeTruthy();
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    actorRow.dispatchEvent(event);
    expect(document.querySelector('.nearby-context-menu')).toBeNull();
  });

  it('also offers trade in the right-click menu', async () => {
    const onTradePlayer = vi.fn().mockResolvedValue({ ok: true, message: 'Offer sent' });
    await renderNearbyPanel(loc(), { refreshMs: 0, onTradePlayer });
    const row = [...document.querySelectorAll('.nearby-row')].find((entry) =>
      entry.textContent?.includes('Kid'),
    );
    row.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 80 }),
    );
    const tradeBtn = document.querySelector('.nearby-context-trade');
    expect(tradeBtn?.textContent).toBe(t('ui.location.players.trade_offer'));
    tradeBtn.click();
    await settle();
    expect(onTradePlayer).toHaveBeenCalledWith(expect.objectContaining({ id: 2, name: 'Kid' }));
    expect(document.querySelector('.nearby-error')?.textContent).toBe('Offer sent');
  });
});
