// v1.24: shared two-sided trade window — live trade:update pushes to both,
// selection sync, dual confirm and atomic swap.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import WebSocket from 'ws';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { createCharacter } from '../server/game/entities/character';
import {
  createSession,
  registerAccount,
  SESSION_COOKIE,
  setSessionCharacter,
} from '../server/auth/accounts';
import { installCharacterContext } from '../server/api/auth';
import { tradeRoutes } from '../server/api/trade';
import { playerWebsocketPlugin } from '../server/ws/player';
import { runWithCharacter } from '../server/db/context';
import { addItem, getInventory, setItemRounds } from '../server/db/inventory-repo';
import { getCharacter } from '../server/db/character-repo';
import { clearTradeSessions } from '../server/game/world/player-trade';
import { ammoRoundCount, splitAmmoRounds } from '../server/game/items/ammo';
import { migrateDuplicateStacks } from '../server/game/items/migrate-stacks';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

function cookie(token: string): string {
  return `${SESSION_COOKIE}=${token}`;
}

function waitOpen(ws: WebSocket): Promise<void> {
  if (ws.readyState === WebSocket.OPEN) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
}

/** One side of the trade session as broadcast in `trade:update`. */
interface TradeSideView {
  items: Array<{ itemId: string; qty?: number; nameKey?: string }>;
  money?: number;
  ready: boolean;
}

/** Shapes of the trade pushes this test waits for. */
interface TradeWsMessage {
  type: string;
  session?: { id: string; sides: TradeSideView[] };
  result?: { status: string; byName?: string };
}

function waitMessage(
  ws: WebSocket,
  type: string,
  predicate: (message: TradeWsMessage) => boolean = () => true,
  timeoutMs = 3000,
): Promise<TradeWsMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${type} message`)), timeoutMs);
    const onMessage = (raw: WebSocket.RawData) => {
      const message = JSON.parse(raw.toString()) as TradeWsMessage;
      if (message?.type !== type || !predicate(message)) return;
      clearTimeout(timer);
      ws.off('message', onMessage);
      resolve(message);
    };
    ws.on('message', onMessage);
  });
}

describe('v1.24 shared player trade window', () => {
  let db: Database.Database;
  let app: FastifyInstance;
  let baseUrl: string;
  let wsUrl: string;
  const sockets: WebSocket[] = [];

  beforeEach(async () => {
    clearTradeSessions();
    db = openDb(':memory:');
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as never);
    installCharacterContext(app);
    await app.register(tradeRoutes);
    await app.register(playerWebsocketPlugin);
    await app.listen({ port: 0, host: '127.0.0.1' });
    const addr = app.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsUrl = `ws://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    for (const ws of sockets) ws.terminate();
    sockets.length = 0;
    clearTradeSessions();
    await app.close();
    db.close();
  });

  async function makePlayer(login: string, name: string, money: number) {
    const account = registerAccount(db, login, 'secret1');
    if (!account.ok) throw new Error('account failed');
    const character = createCharacter(db, {
      name,
      startLocationId: gameData.world.startLocationId,
      accountId: account.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const token = createSession(db, account.account.id);
    setSessionCharacter(db, token, character.id);
    runWithCharacter(character.id, () => {
      addItem(db, 'duffel_bag', 1, 'backpack', [], true);
      addItem(db, 'medkit', 5);
      addItem(db, 'scrap_metal', 10);
    });
    db.prepare('UPDATE characters SET money = ? WHERE id = ?').run(money, character.id);
    return { character: getCharacter(db, character.id)!, token };
  }

  async function openPlayerSocket(token: string): Promise<WebSocket> {
    const ws = new WebSocket(`${wsUrl}/ws/player`, {
      headers: { cookie: cookie(token) },
    });
    sockets.push(ws);
    const hello = waitMessage(ws, 'hello');
    await waitOpen(ws);
    await hello;
    return ws;
  }

  function rowByItem(characterId: number, itemId: string) {
    return runWithCharacter(characterId, () => getInventory(db)).find(
      (row) => row.itemId === itemId,
    )!;
  }

  function rowsByItem(characterId: number, itemId: string) {
    return runWithCharacter(characterId, () => getInventory(db)).filter(
      (row) => row.itemId === itemId,
    );
  }

  function totalByItem(characterId: number, itemId: string): number {
    return rowsByItem(characterId, itemId).reduce((sum, row) => sum + row.qty, 0);
  }

  async function post(pathname: string, token: string, body?: unknown) {
    return fetch(`${baseUrl}${pathname}`, {
      method: 'POST',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        cookie: cookie(token),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  it('pushes live updates to both players and swaps after both confirm', async () => {
    const host = await makePlayer('host', 'Хозяин', 100);
    const guest = await makePlayer('guest', 'Гость', 50);
    const hostWs = await openPlayerSocket(host.token);
    const guestWs = await openPlayerSocket(guest.token);

    const hostMedkit = rowByItem(host.character.id, 'medkit');
    const guestScrap = rowByItem(guest.character.id, 'scrap_metal');

    const openPush = waitMessage(guestWs, 'trade:update');
    const openRes = await post('/api/trade/open', host.token, {
      toCharacterId: guest.character.id,
    });
    expect(openRes.status).toBe(200);
    const opened = (await openRes.json()) as { session: { id: string } };
    const tradeId = opened.session!.id;
    const guestOpened = await openPush;
    expect(guestOpened.session!.id).toBe(tradeId);
    expect(guestOpened.session!.sides).toHaveLength(2);

    // Host puts 2 medkits + 30 tags on the table; guest sees the live update.
    const guestSeesHost = waitMessage(
      guestWs,
      'trade:update',
      (m) => m.session!.sides[0].items.length === 1,
    );
    const hostSel = await post(`/api/trade/${tradeId}/selection`, host.token, {
      items: [{ inventoryId: hostMedkit.id, qty: 2 }],
      money: 30,
    });
    expect(hostSel.status).toBe(200);
    const seenHost = await guestSeesHost;
    expect(seenHost.session!.sides[0]).toMatchObject({ money: 30, ready: false });
    expect(seenHost.session!.sides[0].items[0]).toMatchObject({
      itemId: 'medkit',
      qty: 2,
      nameKey: 'item.medkit.name',
    });

    // Guest answers with 4 scrap + 10 tags; host sees the live update.
    const hostSeesGuest = waitMessage(
      hostWs,
      'trade:update',
      (m) => m.session!.sides[1].items.length === 1,
    );
    const guestSel = await post(`/api/trade/${tradeId}/selection`, guest.token, {
      items: [{ inventoryId: guestScrap.id, qty: 4 }],
      money: 10,
    });
    expect(guestSel.status).toBe(200);
    const seenGuest = await hostSeesGuest;
    expect(seenGuest.session!.sides[1]).toMatchObject({ money: 10, ready: false });
    expect(seenGuest.session!.sides[1].items[0]).toMatchObject({
      itemId: 'scrap_metal',
      qty: 4,
    });

    // Host confirms first: guest sees the ready badge; trade is not executed.
    const guestSeesReady = waitMessage(
      guestWs,
      'trade:update',
      (m) => m.session!.sides[0].ready === true,
    );
    expect((await post(`/api/trade/${tradeId}/confirm`, host.token)).status).toBe(200);
    const readyView = await guestSeesReady;
    expect(readyView.session!.sides[0].ready).toBe(true);
    expect(readyView.session!.sides[1].ready).toBe(false);
    expect(totalByItem(host.character.id, 'medkit')).toBe(5);

    // Guest confirms: both get trade:result accepted and the swap happens.
    const hostResult = waitMessage(hostWs, 'trade:result');
    const guestResult = waitMessage(guestWs, 'trade:result');
    expect((await post(`/api/trade/${tradeId}/confirm`, guest.token)).status).toBe(200);
    expect((await hostResult).result).toMatchObject({ status: 'accepted', byName: 'Гость' });
    expect((await guestResult).result).toMatchObject({ status: 'accepted' });

    expect(totalByItem(host.character.id, 'medkit')).toBe(3);
    expect(totalByItem(host.character.id, 'scrap_metal')).toBe(14);
    expect(totalByItem(guest.character.id, 'medkit')).toBe(7);
    expect(totalByItem(guest.character.id, 'scrap_metal')).toBe(6);
    // Stackable goods must merge into the receiver's existing stack, not add a duplicate row.
    expect(rowsByItem(guest.character.id, 'medkit')).toHaveLength(1);
    expect(rowsByItem(guest.character.id, 'scrap_metal')).toHaveLength(1);
    expect(rowsByItem(host.character.id, 'medkit')).toHaveLength(1);
    expect(rowsByItem(host.character.id, 'scrap_metal')).toHaveLength(1);
    expect(getCharacter(db, host.character.id)!.money).toBe(80);
    expect(getCharacter(db, guest.character.id)!.money).toBe(70);
  });

  it('merges transferred ammo into one stack and preserves loose rounds', async () => {
    const host = await makePlayer('host_ammo', 'Хозяин', 100);
    const guest = await makePlayer('guest_ammo', 'Гость', 50);
    const ammoDef = gameData.items.items.find((item) => item.id === 'ammo_light')!;
    const perPack = ammoDef.type === 'ammo' ? ammoDef.charges : 10;
    runWithCharacter(host.character.id, () => {
      const row = addItem(db, 'ammo_light', 3);
      setItemRounds(db, row.id, 3, 4);
    });
    runWithCharacter(guest.character.id, () => {
      const row = addItem(db, 'ammo_light', 2);
      setItemRounds(db, row.id, 2, 5);
    });
    await openPlayerSocket(host.token);
    await openPlayerSocket(guest.token);
    const hostAmmo = rowsByItem(host.character.id, 'ammo_light')[0];
    expect(hostAmmo).toMatchObject({ qty: 3, rounds: 4 });

    const openRes = await post('/api/trade/open', host.token, {
      toCharacterId: guest.character.id,
    });
    const tradeId = ((await openRes.json()) as { session: { id: string } }).session!.id;
    // Give 2 full packs out of a 3-pack stack (last pack has 4 loose rounds);
    // the source keeps its partial last pack, the receiver merges the rounds.
    await post(`/api/trade/${tradeId}/selection`, host.token, {
      items: [{ inventoryId: hostAmmo.id, qty: 2 }],
      money: 0,
    });
    expect((await post(`/api/trade/${tradeId}/confirm`, host.token)).status).toBe(200);
    expect((await post(`/api/trade/${tradeId}/confirm`, guest.token)).status).toBe(200);

    const hostAfter = rowsByItem(host.character.id, 'ammo_light');
    expect(hostAfter).toHaveLength(1);
    expect(hostAfter[0]).toMatchObject({ qty: 1, rounds: 4 });

    const guestAfter = rowsByItem(guest.character.id, 'ammo_light');
    expect(guestAfter).toHaveLength(1);
    const total =
      ammoRoundCount({ qty: 2, rounds: 5 }, perPack) + 2 * perPack;
    expect(guestAfter[0]).toMatchObject(splitAmmoRounds(total, perPack));
  });

  it('folds legacy duplicate stack rows during the boot migration', async () => {
    const host = await makePlayer('legacy_stacks', 'Наследник', 0);
    db.prepare(
      `INSERT INTO inventory (character_id, item_id, qty, equipped_slot, quality)
       VALUES (?, 'medkit', 2, NULL, 'common')`,
    ).run(host.character.id);
    expect(rowsByItem(host.character.id, 'medkit')).toHaveLength(2);

    expect(migrateDuplicateStacks(db, gameData.items.items)).toBe(1);
    const rows = rowsByItem(host.character.id, 'medkit');
    expect(rows).toHaveLength(1);
    expect(rows[0].qty).toBe(7);
  });

  it('resets confirmations on selection change, declines, and rejects bad openings', async () => {
    const host = await makePlayer('host2', 'Хозяин', 100);
    const guest = await makePlayer('guest2', 'Гость', 50);
    const hostWs = await openPlayerSocket(host.token);
    const guestWs = await openPlayerSocket(guest.token);
    const hostMedkit = rowByItem(host.character.id, 'medkit');
    const hostBackpack = rowByItem(host.character.id, 'duffel_bag');

    const opened = await post('/api/trade/open', host.token, {
      toCharacterId: guest.character.id,
    });
    const tradeId = ((await opened.json()) as { session: { id: string } }).session!.id;

    // Already trading blocks a second trade for either player.
    const again = await post('/api/trade/open', guest.token, {
      toCharacterId: host.character.id,
    });
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ error: 'already_trading' });

    // Equipped backpack cannot be put into the window.
    const equipped = await post(`/api/trade/${tradeId}/selection`, host.token, {
      items: [{ inventoryId: hostBackpack.id, qty: 1 }],
      money: 0,
    });
    expect(equipped.status).toBe(400);
    expect(await equipped.json()).toMatchObject({ error: 'invalid_items' });

    // Host confirms, then changes the selection: ready resets for both.
    await post(`/api/trade/${tradeId}/selection`, host.token, {
      items: [{ inventoryId: hostMedkit.id, qty: 1 }],
      money: 0,
    });
    await post(`/api/trade/${tradeId}/confirm`, host.token);
    const resetPush = waitMessage(
      guestWs,
      'trade:update',
      (m) => m.session!.sides[0].items[0]?.qty === 2 && m.session!.sides[0].ready === false,
    );
    await post(`/api/trade/${tradeId}/selection`, host.token, {
      items: [{ inventoryId: hostMedkit.id, qty: 2 }],
      money: 0,
    });
    expect((await resetPush).session!.sides[0].ready).toBe(false);

    // Guest declines: both get trade:result declined and nothing moves.
    const declinePush = waitMessage(hostWs, 'trade:result');
    expect((await post(`/api/trade/${tradeId}/decline`, guest.token)).status).toBe(200);
    expect((await declinePush).result).toMatchObject({ status: 'declined', byName: 'Гость' });
    expect(totalByItem(host.character.id, 'medkit')).toBe(5);

    // Offline target.
    guestWs.close();
    await new Promise<void>((resolve) => guestWs.once('close', () => resolve()));
    const offline = await post('/api/trade/open', host.token, {
      toCharacterId: guest.character.id,
    });
    expect(offline.status).toBe(409);
    expect(await offline.json()).toMatchObject({ error: 'target_offline' });
  });
});
