// v0.77: `tw> stop` used to hang while a browser had /ws/player open, because
// the upgraded socket kept the HTTP server alive. The player plugin now
// terminates its sockets in `preClose`. This test opens a real player socket
// and expects `app.close()` to finish without Ctrl+C.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import path from 'node:path';
import { WebSocket } from 'ws';
import { openDb } from '../server/db';
import { loadGameData, loadServerConfig } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { authRoutes, installCharacterContext } from '../server/api/auth';
import { charactersRoutes } from '../server/api/characters';
import { playerWebsocketPlugin } from '../server/ws/player';
import { fastifyOptions } from '../server/http-options';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const serverConfig = loadServerConfig(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

describe('v0.77 server shutdown', () => {
  it('closes with an open player websocket instead of waiting for Ctrl+C', async () => {
    const db = openDb(':memory:');
    const app = Fastify({ ...fastifyOptions(serverConfig), logger: false });
    app.decorate('db', db);
    app.decorate('gameData', gameData as never);
    installCharacterContext(app);
    await app.register(authRoutes);
    await app.register(charactersRoutes);
    await app.register(playerWebsocketPlugin);
    await app.listen({ port: 0, host: '127.0.0.1' });

    const address = app.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const register = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'closer', password: 'secret1' },
    });
    const cookie = String(register.headers['set-cookie']).split(';')[0];
    const created = await app.inject({
      method: 'POST',
      url: '/api/characters',
      headers: { cookie },
      payload: { name: 'Закрыватель' },
    });
    expect(created.statusCode, created.body).toBe(201);

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/player`, {
      headers: { cookie },
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('open timeout')), 3000);
        ws.on('open', () => {
          clearTimeout(timer);
          resolve();
        });
        ws.on('error', (error) => {
          clearTimeout(timer);
          reject(error);
        });
      });

      await expect(
        Promise.race([
          app.close(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('close timeout')), 3000),
          ),
        ]),
      ).resolves.toBeUndefined();
    } finally {
      ws.terminate();
      db.close();
    }
  });
});
