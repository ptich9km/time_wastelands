// v0.96: PvP 60-second round timer and the server-wide player leaderboard
// (experience / kill rate / economy), including the AI-bot fallback.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import { runWithCharacter } from '../server/db/context';
import { createBattle, getBattle, updateBattleState } from '../server/db/battle-repo';
import { buildBattleState, buildPlayerParticipant } from '../server/game/battle/start';
import { expirePvpRound } from '../server/game/battle/service';
import {
  PVP_ROUND_SECONDS,
  isPvpBattle,
  isPvpDeadlineDue,
  stampPvpDeadline,
} from '../server/game/battle/pvp-timer';
import { syncAfterBattle } from '../server/game/battle/sync';
import { getPlayerStats, recordBattleStats } from '../server/db/player-stats-repo';
import { getLeaderboard } from '../server/game/world/leaderboard';
import { leaderboardRoutes } from '../server/api/leaderboard';
import { battleRoutes } from '../server/api/battle';
import {
  createSession,
  registerAccount,
  SESSION_COOKIE,
  setSessionCharacter,
} from '../server/auth/accounts';
import { installCharacterContext } from '../server/api/auth';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
});

afterEach(() => {
  db.close();
});

let accountSeq = 0;

function makeCharacter(name: string) {
  accountSeq += 1;
  const account = registerAccount(db, `user${accountSeq}`, 'secret1');
  if (!account.ok) throw new Error('account setup failed');
  return createCharacter(db, {
    name,
    startLocationId: 'ash_road',
    accountId: account.account.id,
    items: gameData.items.items,
    newGame: true,
  });
}

function makePvpState(hostId: number, guestId: number) {
  const host = getCharacter(db, hostId)!;
  const guest = getCharacter(db, guestId)!;
  const mob = gameData.mobs.mobs.find((entry) => entry.id === 'pipe_rat')!;
  const state = runWithCharacter(hostId, () =>
    buildBattleState(
      db,
      gameData.world,
      host,
      [mob],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    ),
  );
  const guestParticipant = runWithCharacter(guestId, () =>
    buildPlayerParticipant(db, guest, gameData.items.items, {
      id: `player_${guestId}`,
      side: 'enemy',
      hex: { q: 11, r: 4 },
    }),
  );
  state.participants.push(guestParticipant);
  const firstMob = state.turnOrder.findIndex((id) => {
    const entry = state.participants.find((p) => p.id === id);
    return entry?.kind === 'mob';
  });
  state.turnOrder.splice(firstMob < 0 ? state.turnOrder.length : firstMob, 0, guestParticipant.id);
  state.context.mode = 'pvp';
  state.context.hostCharacterId = hostId;
  return state;
}

describe('v0.96 PvP round timer', () => {
  it('detects PvP battles and keeps a 60-second deadline per round only', () => {
    const host = makeCharacter('Хост');
    const guest = makeCharacter('Гость');
    const pvp = makePvpState(host.id, guest.id);
    expect(isPvpBattle(pvp)).toBe(true);
    const stamped = stampPvpDeadline(null, pvp, 1_000_000);
    expect(stamped.roundDeadlineAt).toBe(
      new Date(1_000_000 + PVP_ROUND_SECONDS * 1000).toISOString(),
    );
    // Same-round actions preserve the deadline.
    const nextSameRound = { ...stamped, updatedAt: new Date(1_050_000).toISOString() };
    expect(stampPvpDeadline(stamped, nextSameRound, 1_050_000).roundDeadlineAt).toBe(
      stamped.roundDeadlineAt,
    );
    // A new round resets the deadline.
    const nextRound = { ...stamped, round: stamped.round + 1 };
    expect(stampPvpDeadline(stamped, nextRound, 1_050_000).roundDeadlineAt).toBe(
      new Date(1_050_000 + PVP_ROUND_SECONDS * 1000).toISOString(),
    );
    // Solo battle (only one side of players) never receives a deadline.
    const solo = { ...pvp, participants: pvp.participants.filter((p) => p.side !== 'enemy') };
    expect(isPvpBattle(solo)).toBe(false);
    expect(stampPvpDeadline(stamped, solo, 1_050_000).roundDeadlineAt).toBeUndefined();
    expect(isPvpDeadlineDue(stamped, 1_000_000 + PVP_ROUND_SECONDS * 1000 + 1)).toBe(true);
    expect(isPvpDeadlineDue(stamped, 1_000_000 + 10_000)).toBe(false);
  });

  it('expires an overdue PvP round through normal end-turn handling', () => {
    const host = makeCharacter('Хост Т');
    const guest = makeCharacter('Гость Т');
    const state = makePvpState(host.id, guest.id);
    const now = Date.now();
    const expiredState = stampPvpDeadline(null, state, now - (PVP_ROUND_SECONDS + 10) * 1000);
    expect(isPvpDeadlineDue(expiredState, now)).toBe(true);
    runWithCharacter(host.id, () => createBattle(db, expiredState));

    const actionStarted = Date.now();
    const result = expirePvpRound({
      db,
      gameData,
      state: expiredState,
      lang: 'ru',
      now,
      rng: () => 0.9,
    });
    const actionFinished = Date.now();
    expect(result.changed).toBe(true);
    expect(result.logEntries.some((entry) => entry.text.includes('Время раунда истекло'))).toBe(true);
    expect(result.state.round).toBe(expiredState.round + 1);
    expect(result.state.phase).toBe('player_turn');
    if (result.state.status === 'active') {
      const deadline = Date.parse(result.state.roundDeadlineAt ?? '');
      expect(deadline).toBeGreaterThan(now);
      expect(deadline).toBeGreaterThanOrEqual(actionStarted + PVP_ROUND_SECONDS * 1000);
      expect(deadline).toBeLessThanOrEqual(actionFinished + PVP_ROUND_SECONDS * 1000);
    }
    const saved = getBattle(db, state.id)!;
    expect(saved.round).toBe(result.state.round);
    expect(saved.roundDeadlineAt).toBe(result.state.roundDeadlineAt);
    // The timer does not fire twice once the new deadline is in the future.
    const again = expirePvpRound({ db, gameData, state: saved, lang: 'ru', now });
    expect(again.changed).toBe(false);
  });

  it('does not apply the timer to a solo battle and serves the timeout API', async () => {
    const host = makeCharacter('Соло');
    const mob = gameData.mobs.mobs.find((entry) => entry.id === 'pipe_rat')!;
    const state = runWithCharacter(host.id, () =>
      buildBattleState(
        db,
        gameData.world,
        host,
        [mob],
        'ru',
        gameData.items.items,
        [],
        gameData.battleConfig,
      ),
    );
    state.context.hostCharacterId = host.id;
    expect(stampPvpDeadline(null, state, Date.now()).roundDeadlineAt).toBeUndefined();
    runWithCharacter(host.id, () => createBattle(db, state));

    updateCharacter(db, { id: host.id, location_id: 'ash_road' });
    const app: FastifyInstance = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(battleRoutes);
    const res = await app.inject({
      method: 'POST',
      url: `/api/battle/${state.id}/timeout`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(false);
    expect(res.json().error).toBe('not_due');
    await app.close();

    const past = { ...state, roundDeadlineAt: new Date(Date.now() - 1000).toISOString() };
    updateBattleState(db, past);
    const expire = expirePvpRound({
      db,
      gameData,
      state: past,
      lang: 'ru',
      now: Date.now(),
    });
    expect(expire.changed).toBe(false);
  });
});

describe('v0.96 PvP timer API', () => {
  it('sets a deadline on enemy join and rejects late actions after timeout expiry', async () => {
    const hostAccount = registerAccount(db, 'pvp_host', 'secret1');
    const guestAccount = registerAccount(db, 'pvp_guest', 'secret2');
    if (!hostAccount.ok || !guestAccount.ok) throw new Error('account');
    const host = createCharacter(db, {
      name: 'Хост PvP',
      startLocationId: 'ash_road',
      accountId: hostAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const guest = createCharacter(db, {
      name: 'Гость PvP',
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
    const battle = runWithCharacter(host.id, () =>
      buildBattleState(
        db,
        gameData.world,
        host,
        [mob],
        'ru',
        gameData.items.items,
        [],
        gameData.battleConfig,
      ),
    );
    runWithCharacter(host.id, () => createBattle(db, battle));

    const app: FastifyInstance = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    installCharacterContext(app);
    await app.register(battleRoutes);
    const joined = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/join`,
      headers: { cookie: `${SESSION_COOKIE}=${guestToken}` },
      payload: { side: 'enemy', lang: 'ru' },
    });
    expect(joined.statusCode).toBe(200);
    const pvpState = joined.json().state;
    expect(pvpState.context.mode).toBe('pvp');
    expect(Date.parse(pvpState.roundDeadlineAt)).toBeGreaterThan(Date.now() + 50_000);

    const expired = {
      ...pvpState,
      roundDeadlineAt: new Date(Date.now() - 1000).toISOString(),
    };
    updateBattleState(db, expired);
    const late = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/action`,
      headers: { cookie: `${SESSION_COOKIE}=${hostToken}` },
      payload: { action: { type: 'endTurn' }, lang: 'ru' },
    });
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('round_timeout');
    const timedOut = late.json().state;
    expect(timedOut.round).toBe(pvpState.round + 1);
    expect(Date.parse(timedOut.roundDeadlineAt)).toBeGreaterThan(Date.now());
    expect(getBattle(db, battle.id)!.round).toBe(pvpState.round + 1);
    await app.close();
  });
});

describe('v0.96 leaderboard art', () => {
  it('ships 16 96x96 RGBA leaderboard/timer icons', () => {
    const dir = path.join(__dirname, '..', 'client/assets/icons/ui/leaderboard');
    const names = [
      'trophy',
      'experience',
      'kills',
      'economy',
      'timer',
      'pvp',
      'crown',
      'chart',
      'shield',
      'hourglass',
      'chest',
      'banner',
      'target',
      'resources',
      'gauntlet',
      'compass',
    ];
    for (const name of names) {
      const file = path.join(dir, `${name}.png`);
      expect(fs.existsSync(file), name).toBe(true);
      const png = fs.readFileSync(file);
      expect(png.subarray(1, 4).toString()).toBe('PNG');
      expect(png.readUInt32BE(16)).toBe(96);
      expect(png.readUInt32BE(20)).toBe(96);
      expect(png[25]).toBe(6);
    }
    expect(fs.existsSync(path.join(__dirname, '..', 'scripts/cut-leaderboard-art.py'))).toBe(true);
  });
});

describe('v0.96 leaderboard', () => {
  it('tracks kills, deaths, PvP and battle results from syncAfterBattle', () => {
    const host = makeCharacter('Победитель');
    const guest = makeCharacter('Противник');
    const mob = gameData.mobs.mobs.find((entry) => entry.id === 'pipe_rat')!;
    const state = runWithCharacter(host.id, () =>
      buildBattleState(
        db,
        gameData.world,
        host,
        [mob],
        'ru',
        gameData.items.items,
        [],
        gameData.battleConfig,
      ),
    );
    const guestParticipant = runWithCharacter(guest.id, () =>
      buildPlayerParticipant(db, guest, gameData.items.items, {
        id: `player_${guest.id}`,
        side: 'enemy',
        hex: { q: 11, r: 4 },
      }),
    );
    guestParticipant.hp = 0;
    state.participants.push(guestParticipant);
    state.context.mode = 'pvp';
    state.context.hostCharacterId = host.id;
    state.status = 'victory';
    state.result = 'victory';
    state.phase = 'finished';
    for (const entry of state.participants) {
      if (entry.kind === 'mob') entry.hp = 0;
    }
    runWithCharacter(host.id, () => createBattle(db, state));
    const sync = syncAfterBattle({
      db,
      state,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      config: gameData.battleConfig,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang: 'ru',
      rng: () => 0.9,
      perks: gameData.perks.perks,
      professions: gameData.professions.professions,
      quests: gameData.quests.quests,
      dungeons: gameData.dungeons.dungeons,
      missions: gameData.missions?.missions ?? [],
      militaryRanks: gameData.militaryRanks?.ranks ?? [],
      contracts: gameData.contracts?.contracts ?? [],
      armorSets: gameData.armorSets?.sets ?? [],
    });
    expect(sync.rewardsByCharacterId[String(host.id)]).toBeTruthy();
    const hostStats = getPlayerStats(db, host.id);
    expect(hostStats.kills).toBeGreaterThanOrEqual(2);
    expect(hostStats.pvpKills).toBeGreaterThanOrEqual(1);
    expect(hostStats.battlesWon).toBe(1);
    const guestStats = getPlayerStats(db, guest.id);
    expect(guestStats.pvpDeaths).toBe(1);
    expect(guestStats.deaths).toBe(1);
    expect(guestStats.battlesLost).toBe(1);
  });

  it('sorts entries by experience, kill rate and economy with ranks and viewer', () => {
    const a = makeCharacter('Альфа');
    const b = makeCharacter('Бета');
    const c = makeCharacter('Гамма');
    updateCharacter(db, { id: a.id, level: 5, xp: 100, money: 50 });
    updateCharacter(db, { id: b.id, level: 3, xp: 500, money: 2000 });
    updateCharacter(db, { id: c.id, level: 7, xp: 0, money: 10 });
    const bankRow = addItem(db, 'scrap_metal', 10);
    db.prepare('UPDATE inventory SET equipped_slot = NULL WHERE id = ?').run(bankRow.id);
    db.prepare(
      'INSERT INTO bank_items (character_id, item_id, qty) VALUES (?, ?, ?)',
    ).run(a.id, 'medkit', 2);
    recordBattleStats(db, a.id, {
      kills: 4,
      deaths: 1,
      pvpKills: 2,
      pvpDeaths: 1,
      battlesWon: 2,
      battlesLost: 1,
    });
    recordBattleStats(db, b.id, { kills: 1, deaths: 0, battlesWon: 1 });
    recordBattleStats(db, c.id, { kills: 2, deaths: 4, battlesWon: 1, battlesLost: 2 });

    const xpBoard = getLeaderboard(db, gameData, 'experience', b.id);
    expect(xpBoard.sort).toBe('experience');
    expect(xpBoard.entries.map((entry) => entry.characterId)).toEqual([c.id, a.id, b.id]);
    expect(xpBoard.entries[0].rank).toBe(1);
    expect(xpBoard.entries[0].points).toBe(xpBoard.entries[0].experience.totalXp);
    expect(xpBoard.me?.characterId).toBe(b.id);
    expect(xpBoard.me?.rank).toBe(3);

    const killBoard = getLeaderboard(db, gameData, 'kills', a.id);
    expect(killBoard.entries.map((entry) => entry.characterId)).toEqual([a.id, b.id, c.id]);
    expect(killBoard.entries[0].kills.killRate).toBe(4);
    expect(killBoard.entries[0].points).toBe(4);

    const econBoard = getLeaderboard(db, gameData, 'economy', a.id);
    const bEntry = econBoard.entries.find((entry) => entry.characterId === b.id)!;
    const aEntry = econBoard.entries.find((entry) => entry.characterId === a.id)!;
    expect(bEntry.rank).toBe(1);
    expect(bEntry.economy.wealth).toBeGreaterThan(aEntry.economy.wealth);
    expect(aEntry.economy.bankValue).toBe(60);
    expect(aEntry.economy.itemsValue).toBe(80);
  });

  it('shows improved AI bots when the server has no player characters', async () => {
    const board = getLeaderboard(db, gameData, 'experience', null);
    expect(board.entries.length).toBeGreaterThan(0);
    expect(board.entries.every((entry) => entry.isBot === true)).toBe(true);
    expect(board.entries[0].nameKey).toMatch(/^agent\./);
    expect(board.entries.every((entry) => typeof entry.experience.totalXp === 'number')).toBe(
      true,
    );
    expect(board.me).toBeNull();
    const kills = getLeaderboard(db, gameData, 'kills', null);
    expect(kills.entries.every((entry) => entry.isBot === true)).toBe(true);
    const economy = getLeaderboard(db, gameData, 'economy', null);
    expect(economy.entries.every((entry) => entry.economy.wealth >= 0)).toBe(true);

    const app: FastifyInstance = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(leaderboardRoutes);
    const res = await app.inject({ method: 'GET', url: '/api/leaderboard?sort=economy' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.sort).toBe('economy');
    expect(body.entries.length).toBeGreaterThan(0);
    expect(body.entries.every((entry: { isBot?: boolean }) => entry.isBot === true)).toBe(true);
    await app.close();
  });
});
