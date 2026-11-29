// v0.3-LANa1a: public read-only lobby listing for the LAN host. Deliberately
// hides player IPs — only names and counts leave the host.

import type { FastifyInstance } from 'fastify';
import { ensureLobbyStore } from '../ws/lobby';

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
}
