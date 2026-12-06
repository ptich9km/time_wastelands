// v0.17: tactical plans are submitted as one batch and executed in order.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../server/db';
import { characterRoutes } from '../server/api/character';
import { battleRoutes } from '../server/api/battle';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { hexNeighbors } from '../server/game/battle/hex';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

describe('v0.17 tactical plan endpoint', () => {
  let app: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    app = Fastify();
    app.decorate('db', openDb(':memory:'));
    app.decorate('gameData', gameData as GameData);
    await app.register(characterRoutes);
    await app.register(battleRoutes);
    await app.listen({ port: 0 });
    const addr = app.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
    await post('/api/character', { name: 'Плановик' });
  });

  afterEach(async () => {
    await app.close();
    app.db.close();
  });

  const post = (url: string, payload: unknown = {}) =>
    fetch(`${baseUrl}${url}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

  async function startBattle(): Promise<string> {
    const res = await post('/api/battle/start', { mobIds: ['pipe_rat'] });
    expect(res.status).toBe(201);
    return (await res.json()).battleId as string;
  }

  const plan = (battleId: string, actions: unknown[]) =>
    post(`/api/battle/${battleId}/actions`, { actions, lang: 'ru' }).then(async (res) => ({
      status: res.status,
      body: await res.json(),
    }));

  it('executes a plan and resolves the enemy turn on endTurn', async () => {
    const battleId = await startBattle();
    const { status, body } = await plan(battleId, [{ type: 'endTurn' }]);
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.results).toHaveLength(1);
    expect(body.state.status).toBe('active');
    expect(body.state.round).toBe(2);
  });

  it('rejects endTurn in the middle of a plan', async () => {
    const battleId = await startBattle();
    const { status, body } = await plan(battleId, [
      { type: 'endTurn' },
      { type: 'aim' },
    ]);
    expect(status).toBe(400);
    expect(body.error).toBe('end_turn_not_last');
  });

  it('stops at the first invalid step and returns the partial state', async () => {
    const battleId = await startBattle();
    const { status, body } = await plan(battleId, [
      { type: 'aim' },
      { type: 'move', to: { q: -1, r: -1 } },
    ]);
    expect(status).toBe(400);
    expect(body.index).toBe(1);
    expect(body.state).toBeTruthy();
    expect(body.results).toHaveLength(1);
  });

  it('fires at an empty hex through the batch plan', async () => {
    const battleId = await startBattle();
    const battle = await fetch(`${baseUrl}/api/battle/${battleId}`).then((res) => res.json());
    const state = battle.state;
    const player = state.participants.find((p: { kind: string }) => p.kind === 'player');
    const occupied = new Set(
      state.participants.map((p: { hex: { q: number; r: number } }) => `${p.hex.q},${p.hex.r}`),
    );
    const blocked = new Set(
      state.map.obstacles.map((o: { hex: { q: number; r: number } }) => `${o.hex.q},${o.hex.r}`),
    );
    const target = hexNeighbors(player.hex).find((hex) => {
      const key = `${hex.q},${hex.r}`;
      return hex.q >= 0 && hex.r >= 0 &&
        hex.q < state.map.width && hex.r < state.map.height &&
        !occupied.has(key) && !blocked.has(key);
    });
    expect(target).toBeTruthy();
    const beforeCharges = player.weaponCharges;
    const { status, body } = await plan(battleId, [{ type: 'shoot', to: target }]);
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    const after = body.state.participants.find((p: { kind: string }) => p.kind === 'player');
    if (beforeCharges !== undefined) {
      expect(after.weaponCharges).toBe(beforeCharges - 1);
    }
  });
});
