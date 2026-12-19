// v0.6-LAN: REST integration for joining a battle in the same location and
// acting on your own participant turn.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { createBattle, getActiveBattleInLocation, getBattle, updateBattleState } from '../server/db/battle-repo';
import { installCharacterContext } from '../server/api/auth';
import { battleRoutes } from '../server/api/battle';
import { createSession, registerAccount, SESSION_COOKIE, setSessionCharacter } from '../server/auth/accounts';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { buildBattleState } from '../server/game/battle/start';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData as GameData);
  installCharacterContext(app);
  await app.register(battleRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

function cookie(token: string): string {
  return `${SESSION_COOKIE}=${token}`;
}

describe('v0.6-LAN shared battle API', () => {
  it('joins an active fight in the same location and passes turns between players', async () => {
    const hostAccount = registerAccount(db, 'host', 'secret1');
    const guestAccount = registerAccount(db, 'guest', 'secret2');
    expect(hostAccount.ok).toBe(true);
    expect(guestAccount.ok).toBe(true);
    if (!hostAccount.ok || !guestAccount.ok) return;

    const host = createCharacter(db, {
      name: 'Хост',
      startLocationId: 'ash_road',
      accountId: hostAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const guest = createCharacter(db, {
      name: 'Гость',
      startLocationId: 'ash_road',
      accountId: guestAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });

    const hostToken = createSession(db, hostAccount.account.id);
    setSessionCharacter(db, hostToken, host.id);
    const guestToken = createSession(db, guestAccount.account.id);
    setSessionCharacter(db, guestToken, guest.id);

    const rootMob = gameData.mobs.mobs.find((mob) => mob.id === 'pipe_rat')!;
    const battle = buildBattleState(
      db,
      gameData.world,
      host,
      [rootMob],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    createBattle(db, battle);

    expect(getActiveBattleInLocation(db, 'ash_road')?.id).toBe(battle.id);

    const joined = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/join`,
      headers: { cookie: cookie(guestToken) },
      payload: { side: 'ally', lang: 'ru' },
    });
    expect(joined.statusCode).toBe(200);
    const joinedState = joined.json().state;
    expect(joinedState.participants).toHaveLength(3);
    expect(joinedState.context.mode).toBe('coop');
    expect(joinedState.turnOrder).toEqual(['player', 'player_2', 'mob_1']);

    const hostEnd = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/action`,
      headers: { cookie: cookie(hostToken) },
      payload: { action: { type: 'endTurn' }, lang: 'ru' },
    });
    expect(hostEnd.statusCode).toBe(200);
    expect(hostEnd.json().state.currentActorId).toBe('player_2');
    expect(hostEnd.json().state.phase).toBe('player_turn');

    const guestEnd = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/action`,
      headers: { cookie: cookie(guestToken) },
      payload: { action: { type: 'endTurn' }, lang: 'ru' },
    });
    expect(guestEnd.statusCode).toBe(200);
    expect(guestEnd.json().state.currentActorId).toBe('player');
    expect(guestEnd.json().state.phase).toBe('player_turn');
    expect(guestEnd.json().state.round).toBe(2);

    const left = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/leave`,
      headers: { cookie: cookie(guestToken) },
    });
    expect(left.statusCode).toBe(200);
    expect(left.json().state.participants).toHaveLength(2);
    expect(left.json().state.turnOrder).toEqual(['player', 'mob_1']);
  });


  it('lets the host skip a disconnected player only after the timeout', async () => {
    const hostAccount = registerAccount(db, 'host2', 'secret1');
    const guestAccount = registerAccount(db, 'guest2', 'secret2');
    if (!hostAccount.ok || !guestAccount.ok) throw new Error('account');
    const host = createCharacter(db, {
      name: 'Хост2',
      startLocationId: 'ash_road',
      accountId: hostAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const guest = createCharacter(db, {
      name: 'Гость2',
      startLocationId: 'ash_road',
      accountId: guestAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const hostToken = createSession(db, hostAccount.account.id);
    setSessionCharacter(db, hostToken, host.id);
    const guestToken = createSession(db, guestAccount.account.id);
    setSessionCharacter(db, guestToken, guest.id);

    const mob = gameData.mobs.mobs.find((entry) => entry.id === 'pipe_rat')!;
    const battle = buildBattleState(
      db,
      gameData.world,
      host,
      [mob],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    createBattle(db, battle);

    const joined = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/join`,
      headers: { cookie: cookie(guestToken) },
      payload: { side: 'ally', lang: 'ru' },
    });
    expect(joined.statusCode).toBe(200);

    const hostEnd = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/action`,
      headers: { cookie: cookie(hostToken) },
      payload: { action: { type: 'endTurn' }, lang: 'ru' },
    });
    expect(hostEnd.json().state.currentActorId).toBe('player_2');

    const tooEarly = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/skip`,
      headers: { cookie: cookie(hostToken) },
      payload: { participantId: 'player_2', lang: 'ru' },
    });
    expect(tooEarly.statusCode).toBe(400);
    expect(tooEarly.json().error).toBe('skip_too_early');

    const saved = getBattle(db, battle.id)!;
    saved.participants.find((entry) => entry.id === 'player_2')!.disconnectedAt =
      new Date(Date.now() - 60_000).toISOString();
    updateBattleState(db, saved);

    const skipped = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/skip`,
      headers: { cookie: cookie(hostToken) },
      payload: { participantId: 'player_2', lang: 'ru' },
    });
    expect(skipped.statusCode).toBe(200);
    expect(skipped.json().state.currentActorId).toBe('player');
    expect(skipped.json().state.phase).toBe('player_turn');
    expect(skipped.json().state.round).toBe(2);
  });

  it('hands the host role to a living ally when the host leaves a co-op fight', async () => {
    const hostAccount = registerAccount(db, 'host_leave', 'secret1');
    const guestAccount = registerAccount(db, 'guest_leave', 'secret2');
    if (!hostAccount.ok || !guestAccount.ok) throw new Error('account');
    const host = createCharacter(db, {
      name: 'Хост-уходящий',
      startLocationId: 'ash_road',
      accountId: hostAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const guest = createCharacter(db, {
      name: 'Гость-наследник',
      startLocationId: 'ash_road',
      accountId: guestAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const hostToken = createSession(db, hostAccount.account.id);
    setSessionCharacter(db, hostToken, host.id);
    const guestToken = createSession(db, guestAccount.account.id);
    setSessionCharacter(db, guestToken, guest.id);

    const mob = gameData.mobs.mobs.find((entry) => entry.id === 'pipe_rat')!;
    const battle = buildBattleState(
      db,
      gameData.world,
      host,
      [mob],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    createBattle(db, battle);
    const joined = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/join`,
      headers: { cookie: cookie(guestToken) },
      payload: { side: 'ally', lang: 'ru' },
    });
    expect(joined.statusCode).toBe(200);

    const abandoned = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/abandon`,
      headers: { cookie: cookie(hostToken) },
    });
    expect(abandoned.statusCode).toBe(200);
    const leftState = abandoned.json().state;
    expect(abandoned.json().left).toBe(true);
    expect(leftState.status).toBe('active');
    expect(leftState.context.hostCharacterId).toBe(guest.id);
    expect(leftState.currentActorId).toBe('player_2');
    expect(leftState.phase).toBe('player_turn');
    expect(leftState.turnOrder).toEqual(['player_2', 'mob_1']);
    expect(leftState.participants.map((p: { id: string }) => p.id)).not.toContain('player');
    const saved = getBattle(db, battle.id)!;
    expect(saved.status).toBe('active');
    expect(saved.context.hostCharacterId).toBe(guest.id);

    // The new host cannot use the guest-only leave endpoint; finishing alone
    // still ends the battle through abandon.
    const leaveAsHost = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/leave`,
      headers: { cookie: cookie(guestToken) },
    });
    expect(leaveAsHost.statusCode).toBe(400);
    expect(leaveAsHost.json().error).toBe('host_must_abandon');

    const guestEnds = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/action`,
      headers: { cookie: cookie(guestToken) },
      payload: { action: { type: 'endTurn' }, lang: 'ru' },
    });
    expect(guestEnds.statusCode).toBe(200);
    expect(guestEnds.json().state.status).toBe('active');

    const finalAbandon = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/abandon`,
      headers: { cookie: cookie(guestToken) },
    });
    expect(finalAbandon.statusCode).toBe(200);
    expect(finalAbandon.json().state.status).toBe('fled');
    expect(getBattle(db, battle.id)!.status).toBe('fled');
  });
});
