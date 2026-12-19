// @vitest-environment jsdom
// v1.20: LAN invite UI — deep-link auto-join, room code/link box and manual
// join by invite link or short code.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ws = vi.hoisted(() => ({
  online: false,
  sent: [],
  statusHandler: null,
  eventHandler: null,
  errorHandler: null,
}));

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getLobbies: vi.fn(),
  getLobbyNetwork: vi.fn(),
  inviteLobbyPlayer: vi.fn(),
}));

vi.mock('../client/js/lobby-ws.js', () => ({
  connectLobby: vi.fn(() => {
    ws.online = true;
    if (ws.statusHandler) ws.statusHandler({ online: true, state: 'online' });
  }),
  disconnectLobby: vi.fn(() => {
    ws.online = false;
  }),
  getStatus: vi.fn(() => ({ online: ws.online, state: ws.online ? 'online' : 'offline' })),
  onError: vi.fn((handler) => {
    ws.errorHandler = handler;
    return () => {};
  }),
  onEvent: vi.fn((handler) => {
    ws.eventHandler = handler;
    return () => {};
  }),
  onStatus: vi.fn((handler) => {
    ws.statusHandler = handler;
    return () => {};
  }),
  reconnectLobby: vi.fn(),
  sendMessage: vi.fn((message) => {
    ws.sent.push(message);
    return true;
  }),
}));

import * as api from '../client/js/api.js';
import { setLang } from '../client/js/i18n.js';
import {
  disposeLobbyScreen,
  hasLobbyRoom,
  inviteCodeOf,
  inviteLinkFor,
  inviteRefFromInput,
  renderLobby,
} from '../client/js/screens/lobby.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));

const LOBBY_ID = 'abcd1234-5678-4abc-9def-0123456789ab';
const ROOM = {
  id: LOBBY_ID,
  inviteCode: 'abcd1234',
  hostPlayerId: 'host-1',
  hostName: 'Host',
  players: [
    { playerId: 'host-1', name: 'Host', isHost: true, ready: false, characterId: 1 },
    { playerId: 'me-1', name: 'Tester', isHost: false, ready: false, characterId: 2 },
  ],
  maxPlayers: 5,
  mode: 'coop',
  status: 'waiting',
  createdAt: '2026-12-19T00:00:00.000Z',
  session: null,
};

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function resetDom() {
  document.body.innerHTML = '<div id="root"></div>';
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  ws.online = false;
  ws.sent = [];
  ws.statusHandler = null;
  ws.eventHandler = null;
  ws.errorHandler = null;
  window.history.replaceState(null, '', 'http://localhost:3000/');
  resetDom();
  api.getLobbies.mockResolvedValue({ status: 200, data: { lobbies: [] } });
  api.getLobbyNetwork.mockResolvedValue({
    status: 200,
    data: {
      lanEnabled: true,
      port: 3000,
      urls: ['http://192.168.1.50:3000'],
    },
  });
  api.inviteLobbyPlayer.mockResolvedValue({ status: 200, data: { ok: true } });
});

afterEach(() => {
  disposeLobbyScreen();
  resetDom();
});

describe('v1.20 LAN invite helpers', () => {
  it('extracts a lobby id from a pasted invite URL or accepts a raw code', () => {
    expect(inviteRefFromInput(`http://192.168.1.50:3000/?lobby=${LOBBY_ID}`)).toBe(LOBBY_ID);
    expect(inviteRefFromInput('  abcd1234  ')).toBe('abcd1234');
    expect(inviteRefFromInput('')).toBe('');
    expect(inviteCodeOf(LOBBY_ID)).toBe('ABCD1234');
    expect(
      inviteLinkFor(LOBBY_ID, { lanEnabled: true, urls: ['http://192.168.1.50:3000'] }),
    ).toBe(`http://192.168.1.50:3000/?lobby=${LOBBY_ID}`);
    expect(
      inviteLinkFor(LOBBY_ID, { lanEnabled: false, urls: ['http://192.168.1.50:3000'] }),
    ).toBe('');
  });
});

describe('v1.20 LAN invite UI', () => {
  it('auto-joins from a ?lobby= invite link and shows the copyable invite box', async () => {
    window.history.replaceState(null, '', `http://localhost:3000/?lobby=${LOBBY_ID}`);
    const root = document.getElementById('root');
    renderLobby(root, { character: { name: 'Tester' }, inviteId: LOBBY_ID });
    await settle();

    expect(ws.sent).toContainEqual({
      type: 'lobby:join',
      lobbyId: LOBBY_ID,
      name: 'Tester',
    });

    ws.eventHandler({ type: 'lobby:joined', lobby: ROOM, playerId: 'me-1' });
    await settle();

    expect(window.location.search).not.toContain('lobby=');
    expect(root.querySelector('.lobby-invite-code-value')?.textContent).toBe('ABCD1234');
    expect(root.querySelector('.lobby-invite-link')?.value).toBe(
      `http://192.168.1.50:3000/?lobby=${LOBBY_ID}`,
    );
    expect(root.querySelector('.lobby-invite-copy-link')).toBeTruthy();
    expect(root.querySelector('.lobby-invite-copy-code')).toBeTruthy();
    expect(root.querySelector('.lobby-invite-warning')).toBeNull();
  });

  it('joins a room from the invite link/code field on the lobby list', async () => {
    const root = document.getElementById('root');
    renderLobby(root, { character: { name: 'Tester' } });
    await settle();

    const form = root.querySelector('.lobby-invite-join');
    const input = root.querySelector('.lobby-invite-input');
    expect(form).toBeTruthy();
    expect(input).toBeTruthy();
    input.value = `http://192.168.1.50:3000/?lobby=${LOBBY_ID}`;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    expect(ws.sent).toContainEqual({
      type: 'lobby:join',
      lobbyId: LOBBY_ID,
      name: 'Tester',
    });
  });

  it('warns when the server is loopback-only and still offers the room code', async () => {
    api.getLobbyNetwork.mockResolvedValue({
      status: 200,
      data: { lanEnabled: false, port: 3000, urls: [] },
    });
    const root = document.getElementById('root');
    renderLobby(root, { character: { name: 'Tester' } });
    await settle();
    ws.eventHandler({ type: 'lobby:joined', lobby: ROOM, playerId: 'me-1' });
    await settle();

    const warning = root.querySelector('.lobby-invite-warning');
    expect(warning?.textContent).toContain('start-game.cmd -Lan');
    expect(root.querySelector('.lobby-invite-link')).toBeNull();
    expect(root.querySelector('.lobby-invite-code-value')?.textContent).toBe('ABCD1234');
  });

  it('auto-creates a room and invites the right-clicked nearby target', async () => {
    const root = document.getElementById('root');
    const hostOnlyRoom = { ...ROOM, players: [ROOM.players[0]] };
    renderLobby(root, {
      character: { name: 'Tester' },
      inviteTarget: { characterId: 2, name: 'Kid' },
    });
    await settle();

    expect(hasLobbyRoom()).toBe(false);
    expect(ws.sent).toContainEqual({
      type: 'lobby:create',
      name: 'Tester',
      maxPlayers: 5,
      mode: 'coop',
    });

    ws.eventHandler({ type: 'lobby:created', lobby: hostOnlyRoom });
    await settle();

    expect(hasLobbyRoom()).toBe(true);
    expect(api.inviteLobbyPlayer).toHaveBeenCalledWith(2);
    expect(root.querySelector('.lobby-invite-feedback')?.textContent).toContain('Kid');
  });
});
