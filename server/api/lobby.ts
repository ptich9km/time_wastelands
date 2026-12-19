// v0.3-LANa1a: public read-only lobby listing for the LAN host. Deliberately
// hides player IPs — only names and counts leave the host.
// v1.20: GET /api/lobby/network exposes the host machine's LAN invite URLs so
// the lobby screen can build a one-click invite link for other PCs.

import type { FastifyInstance } from 'fastify';
import { networkInterfaces } from 'node:os';
import { isLoopbackAddress } from '../auth/locality';
import { activeCharacterId } from '../db/context';
import { getCharacter } from '../game/entities/character';
import { ensureLobbyStore, type Lobby, type LobbyStore } from '../ws/lobby';
import { isCharacterConnected, pushToCharacter } from '../ws/player';

/** Prefer home-LAN ranges when several adapters exist. */
function privateAddressRank(address: string): number {
  if (address.startsWith('192.168.')) return 0;
  if (address.startsWith('10.')) return 1;
  const match = /^172\.(\d+)\./.exec(address);
  if (match && Number(match[1]) >= 16 && Number(match[1]) <= 31) return 2;
  return 3;
}

/** Non-loopback IPv4 URLs of this machine for the given listening port. */
export function lanInviteUrls(port: number): string[] {
  if (!Number.isInteger(port) || port <= 0) return [];
  const addresses: string[] = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (!addresses.includes(entry.address)) addresses.push(entry.address);
    }
  }
  addresses.sort(
    (a, b) => privateAddressRank(a) - privateAddressRank(b) || a.localeCompare(b),
  );
  return addresses.map((address) => `http://${address}:${port}`);
}

/** True when the server listens beyond the loopback interface. */
export function isLanBound(address: string | null | undefined): boolean {
  if (!address) return false;
  if (address === '0.0.0.0' || address === '::') return true;
  return !isLoopbackAddress(address);
}

export async function lobbyRoutes(app: FastifyInstance): Promise<void> {
  const store = ensureLobbyStore(app);

  app.get('/api/lobby', async () => ({
    lobbies: store.list().map((lobby) => ({
      id: lobby.id,
      hostName: lobby.players.find((player) => player.isHost)?.name ?? '',
      playersCount: lobby.players.length,
      maxPlayers: lobby.maxPlayers,
      mode: lobby.mode,
      status: lobby.status,
      createdAt: lobby.createdAt,
    })),
  }));

  app.get('/api/lobby/network', async () => {
    const address = app.server.address();
    if (!address || typeof address === 'string') {
      return { lanEnabled: false, port: 0, urls: [] };
    }
    const lanEnabled = isLanBound(address.address);
    const urls = lanEnabled ? lanInviteUrls(address.port) : [];
    return { lanEnabled: lanEnabled && urls.length > 0, port: address.port, urls };
  });

  // v1.22: invite a real player from the "Players nearby" right-click menu.
  // The sender must be in an open waiting room; the target gets a push over
  // /ws/player and can accept/decline on any in-game screen.
  app.post<{ Body: unknown }>('/api/lobby/invite', async (req, reply) => {
    const body = (req.body ?? {}) as { characterId?: unknown };
    const rawTarget = body.characterId;
    const targetId =
      typeof rawTarget === 'number'
        ? rawTarget
        : typeof rawTarget === 'string' && rawTarget.trim() !== ''
          ? Number(rawTarget)
          : NaN;
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return reply.code(400).send({ error: 'invalid_target' });
    }
    if (!app.db) return reply.code(409).send({ error: 'not_in_lobby' });
    const senderId = activeCharacterId(app.db);
    if (!senderId) return reply.code(409).send({ error: 'not_in_lobby' });
    const lobby = findLobbyForCharacter(store, senderId);
    if (!lobby) return reply.code(409).send({ error: 'not_in_lobby' });
    if (lobby.status !== 'waiting') {
      return reply.code(409).send({ error: 'lobby_closed' });
    }
    if (senderId === targetId) {
      return reply.code(400).send({ error: 'invalid_target' });
    }
    if (lobby.players.size >= lobby.maxPlayers) {
      return reply.code(409).send({ error: 'full' });
    }
    if (findLobbyForCharacter(store, targetId)) {
      return reply.code(409).send({ error: 'target_in_lobby' });
    }
    const sender = getCharacter(app.db, senderId);
    const target = getCharacter(app.db, targetId);
    if (!sender) return reply.code(409).send({ error: 'not_in_lobby' });
    if (!target) return reply.code(404).send({ error: 'not_found' });
    if (!isCharacterConnected(targetId)) {
      return reply.code(409).send({ error: 'target_offline' });
    }
    const host = lobby.players.get(lobby.hostPlayerId);
    pushToCharacter(targetId, {
      type: 'lobby:invite',
      invite: {
        lobbyId: lobby.id,
        inviteCode: lobby.id.slice(0, 8),
        hostName: host?.name ?? sender.name,
        fromCharacterId: sender.id,
        fromName: sender.name,
        mode: lobby.mode,
        maxPlayers: lobby.maxPlayers,
        playersCount: lobby.players.size,
      },
    });
    return { ok: true };
  });
}

/** Waiting or in-game room that currently contains this character. */
function findLobbyForCharacter(store: LobbyStore, characterId: number): Lobby | undefined {
  for (const lobby of store.lobbies.values()) {
    for (const player of lobby.players.values()) {
      if (player.characterId === characterId) return lobby;
    }
  }
  return undefined;
}
