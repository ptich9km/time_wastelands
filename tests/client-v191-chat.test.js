// @vitest-environment jsdom
// v1.92: the docked "Окружение" chat — channel tabs, human and bot rows
// (bot text renders from the i18n template, a linked player name is a
// button), the send loop and the 340x250 block pinned in CSS. The standalone
// chat screen and its topbar button are gone.

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const mocks = vi.hoisted(() => ({ chatHandler: null }));

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getChat: vi.fn(),
  sendChat: vi.fn(),
}));

// The real module opens a socket; the dock only needs the handler hook.
vi.mock('../client/js/player-events.js', () => ({
  onChat: vi.fn((handler) => {
    mocks.chatHandler = handler;
    return () => {};
  }),
}));

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import {
  ensureNearbyChat,
  disposeNearbyChat,
} from '../client/js/screens/nearby-chat.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));
const CSS = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function human(overrides = {}) {
  return {
    id: 1,
    channel: 'local',
    locationId: 'zarya',
    factionId: null,
    fromCharacterId: 7,
    fromName: 'Альфа',
    body: 'Привет, пустошь!',
    createdAt: '2026-12-28T10:00:00.000Z',
    bot: null,
    link: null,
    ...overrides,
  };
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.chatHandler = null;
  disposeNearbyChat();
  document.body.innerHTML = '';
});

describe('v1.92 docked nearby chat', () => {
  it('mounts two channel tabs and renders history rows', async () => {
    api.getChat.mockResolvedValue({
      status: 200,
      data: {
        messages: [
          human(),
          human({
            id: 2,
            bot: {
              template: 'chat.bot.agent_sale',
              params: { itemKey: 'item.scrap_metal.name', qty: 2, price: 12 },
            },
            fromNameKey: 'agent.0.name',
            fromCharacterId: null,
          }),
        ],
      },
    });
    const dock = ensureNearbyChat('zarya');
    document.body.append(dock);
    await settle();

    expect(dock.querySelectorAll('.chat-tab')).toHaveLength(2);
    const rows = [...dock.querySelectorAll('.chat-row')];
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('.chat-row-body').textContent).toContain('Привет, пустошь!');
    expect(rows[1].classList.contains('chat-bot')).toBe(true);
    expect(rows[1].querySelector('.chat-row-body').textContent).toContain('Кусок металла');
    expect(api.getChat).toHaveBeenCalledWith('local');
  });

  it('renders a linked player name as a button and reports the click', async () => {
    api.getChat.mockResolvedValue({
      status: 200,
      data: { messages: [] },
    });
    const dock = ensureNearbyChat('zarya');
    document.body.append(dock);
    await settle();

    const linkClick = new Promise((resolve) =>
      document.addEventListener('nearby-chat-link', resolve, { once: true }),
    );
    mocks.chatHandler(
      human({
        id: 3,
        bot: { template: 'chat.bot.threat', params: { player: 'Альфа' } },
        fromNameKey: 'agent.5.name',
        fromCharacterId: null,
        link: { characterId: 7, name: 'Альфа' },
      }),
    );

    const row = dock.querySelectorAll('.chat-row')[0];
    expect(row.classList.contains('chat-bot')).toBe(true);
    const link = row.querySelector('.chat-link');
    expect(link).toBeTruthy();
    expect(link.textContent).toBe('Альфа');
    expect(link.dataset.characterId).toBe('7');
    link.click();
    const event = await linkClick;
    expect(event.detail.characterId).toBe(7);
  });

  it('marks transit lines and filters pushes from other locations', async () => {
    api.getChat.mockResolvedValue({ status: 200, data: { messages: [] } });
    const dock = ensureNearbyChat('ash_road');
    dock.dataset.locationId = 'ash_road';
    document.body.append(dock);
    await settle();

    mocks.chatHandler(
      human({
        id: 4,
        locationId: 'ash_road',
        bot: { template: 'chat.bot.arrive', params: {} },
        fromNameKey: 'agent.2.name',
        fromCharacterId: null,
      }),
    );
    mocks.chatHandler(human({ id: 5, locationId: 'zarya' }));

    const rows = [...dock.querySelectorAll('.chat-row')];
    expect(rows).toHaveLength(1);
    expect(rows[0].classList.contains('chat-transit')).toBe(true);
    expect(rows[0].textContent).toContain(t('agent.2.name'));
  });

  it('scrolls the log container to the latest message on live updates', async () => {
    api.getChat.mockResolvedValue({ status: 200, data: { messages: [] } });
    const dock = ensureNearbyChat('zarya');
    dock.dataset.locationId = 'zarya';
    document.body.append(dock);
    await settle();

    const log = /** @type {HTMLElement} */ (dock.querySelector('.nearby-chat-log'));
    Object.defineProperty(log, 'scrollHeight', { value: 640, configurable: true });
    mocks.chatHandler(human({ id: 12, body: 'Свежая строка' }));
    expect(log.querySelectorAll('.chat-row')).toHaveLength(1);
    expect(log.scrollTop).toBe(640);
  });

  it('pins the compact chat typography', () => {
    expect(CSS).toMatch(/\.nearby-chat \{[\s\S]*?font-size: 11px;/);
    expect(CSS).toMatch(/\.chat-row-body \{[^}]*font-size: 11px;/);
    expect(CSS).toMatch(/\.chat-row-time \{[^}]*font-size: 10px;/);
    expect(CSS).toMatch(/\.chat-form \.chat-input \{[^}]*font-size: 11px;/);
  });

  it('sends through the REST API and appends the reply', async () => {
    api.getChat.mockResolvedValue({ status: 200, data: { messages: [] } });
    api.sendChat.mockResolvedValue({
      status: 200,
      data: { message: human({ id: 9, body: 'Тест' }) },
    });
    const dock = ensureNearbyChat('zarya');
    document.body.append(dock);
    await settle();

    const send = dock.querySelector('.chat-send');
    expect(send.classList.contains('btn')).toBe(false);
    expect(send.querySelector('img')).toBeNull();
    expect(send.querySelector('svg.chat-send-icon')).toBeTruthy();

    const input = /** @type {HTMLInputElement} */ (dock.querySelector('.chat-input'));
    input.value = 'Тест';
    /** @type {HTMLFormElement} */ (dock.querySelector('.chat-form'))
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();

    expect(api.sendChat).toHaveBeenCalledWith('local', 'Тест');
    const rows = [...dock.querySelectorAll('.chat-row')];
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Тест');
  });

  it('pins the 250px-tall chat block that fits the 300px rail and hides the old screen styles', async () => {
    // The rail is 300px wide: the dock must not be wider than its container.
    expect(CSS).toMatch(/\.nearby-chat \{[\s\S]*?width: 100%;[\s\S]*?height: 250px;/);
    expect(CSS).toMatch(/\.chat-send-icon \{/);
    expect(CSS).toMatch(/\.chat-form \.chat-send \{[\s\S]*?border: 0;[\s\S]*?background: transparent;/);
    expect(CSS).toMatch(/\.chat-link \{/);
    expect(CSS).toMatch(/\.nearby-row\.chat-link-flash \{/);
    expect(CSS).not.toContain('.chat-screen');
  });
});
