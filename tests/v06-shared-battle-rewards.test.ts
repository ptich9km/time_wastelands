// v0.6-LAN: a joined character receives their own XP and loot after a victory.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { registerAccount } from '../server/auth/accounts';
import { createBattle } from '../server/db/battle-repo';
import { runWithCharacter } from '../server/db/context';
import { buildBattleState, buildPlayerParticipant } from '../server/game/battle/start';
import { syncAfterBattle } from '../server/game/battle/sync';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { loadGameData } from '../server/schemas/loader';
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

describe('v0.6-LAN joined rewards', () => {
  it('awards XP and loot to the host and every joined ally', () => {
    const hostAccount = registerAccount(db, 'host', 'secret1');
    const guestAccount = registerAccount(db, 'guest', 'secret2');
    if (!hostAccount.ok || !guestAccount.ok) throw new Error('account');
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
    // Production characters receive the starter duffel from wake_up.
    runWithCharacter(host.id, () => addItem(db, 'duffel_bag', 1, 'backpack'));
    runWithCharacter(guest.id, () => addItem(db, 'duffel_bag', 1, 'backpack'));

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
    const participant = runWithCharacter(guest.id, () =>
      buildPlayerParticipant(db, guest, gameData.items.items, {
        id: `player_${guest.id}`,
        side: 'player',
        hex: { q: 3, r: 4 },
      }),
    );
    state.participants.push(participant);
    state.turnOrder.splice(1, 0, participant.id);
    state.status = 'victory';
    state.result = 'victory';
    state.phase = 'finished';
    for (const entry of state.participants) {
      if (entry.kind === 'mob') entry.hp = 0;
      // v1.84: both characters attacked in this fight, so both earn experience.
      // Experience is no longer granted for merely standing in the arena.
      if (entry.kind === 'player') {
        entry.weaponShots = 1;
        entry.weaponHits = 1;
      }
    }
    runWithCharacter(host.id, () => createBattle(db, state));

    const params = {
      db,
      state,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      config: gameData.battleConfig,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang: 'ru' as const,
      rng: () => 0,
      perks: gameData.perks.perks,
      professions: gameData.professions.professions,
      quests: gameData.quests.quests,
      dungeons: gameData.dungeons.dungeons,
    };
    const hostResult = runWithCharacter(host.id, () => syncAfterBattle(params));
    expect(Object.keys(hostResult.rewardsByCharacterId).sort()).toEqual(
      [String(host.id), String(guest.id)].sort(),
    );
    expect(hostResult.rewards.xp).toBeGreaterThan(0);
    expect(hostResult.rewardsByCharacterId[String(guest.id)].xp).toBeGreaterThan(0);
    expect(runWithCharacter(host.id, () => getCharacter(db, host.id)!).xp).toBeGreaterThan(0);
    expect(runWithCharacter(guest.id, () => getCharacter(db, guest.id)!).xp).toBeGreaterThan(0);

    const guestResult = runWithCharacter(guest.id, () => syncAfterBattle(params));
    expect(guestResult.rewards).toEqual(hostResult.rewardsByCharacterId[String(guest.id)]);
    expect(guestResult.logEntries).toHaveLength(0);
  });

  it('runs the host outcome in host context when a joined ally ends the battle', () => {
    const hostAccount = registerAccount(db, 'host2', 'secret1');
    const guestAccount = registerAccount(db, 'guest2', 'secret2');
    if (!hostAccount.ok || !guestAccount.ok) throw new Error('account');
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
    // Production characters receive the starter duffel from wake_up.
    runWithCharacter(host.id, () => addItem(db, 'duffel_bag', 1, 'backpack'));
    runWithCharacter(guest.id, () => addItem(db, 'duffel_bag', 1, 'backpack'));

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
    const participant = runWithCharacter(guest.id, () =>
      buildPlayerParticipant(db, guest, gameData.items.items, {
        id: `player_${guest.id}`,
        side: 'player',
        hex: { q: 3, r: 4 },
      }),
    );
    state.participants.push(participant);
    state.turnOrder.splice(1, 0, participant.id);
    state.status = 'victory';
    state.result = 'victory';
    state.phase = 'finished';
    for (const entry of state.participants) {
      if (entry.kind === 'mob') entry.hp = 0;
      // v1.84: both characters attacked in this fight, so both earn experience.
      // Experience is no longer granted for merely standing in the arena.
      if (entry.kind === 'player') {
        entry.weaponShots = 1;
        entry.weaponHits = 1;
      }
    }
    runWithCharacter(host.id, () => createBattle(db, state));

    const params = {
      db,
      state,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      config: gameData.battleConfig,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang: 'ru' as const,
      rng: () => 0,
      perks: gameData.perks.perks,
      professions: gameData.professions.professions,
      quests: gameData.quests.quests,
      dungeons: gameData.dungeons.dungeons,
    };

    // The ally is the caller. The host pipeline must still write to the host.
    const guestResult = runWithCharacter(guest.id, () => syncAfterBattle(params));
    expect(guestResult.rewards).toEqual(
      guestResult.rewardsByCharacterId[String(guest.id)],
    );
    expect(runWithCharacter(host.id, () => getCharacter(db, host.id)!).xp).toBeGreaterThan(0);
    expect(runWithCharacter(guest.id, () => getCharacter(db, guest.id)!).xp).toBeGreaterThan(0);

    const hostPelt = runWithCharacter(host.id, () =>
      getInventory(db).find((entry) => entry.itemId === 'rat_pelt')?.qty ?? 0,
    );
    const guestPelt = runWithCharacter(guest.id, () =>
      getInventory(db).find((entry) => entry.itemId === 'rat_pelt')?.qty ?? 0,
    );
    expect(hostPelt).toBe(1);
    expect(guestPelt).toBe(1);
  });

  // v1.84: experience must be earned by fighting. An ally who spent the whole
  // battle standing next to the host no longer levels up from the host's kills,
  // while their loot and ammo settlement stay as before.
  it('gives no XP to a passive joined ally', () => {
    const hostAccount = registerAccount(db, 'host2', 'secret1');
    const guestAccount = registerAccount(db, 'guest2', 'secret2');
    if (!hostAccount.ok || !guestAccount.ok) throw new Error('account');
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
    runWithCharacter(host.id, () => addItem(db, 'duffel_bag', 1, 'backpack'));
    runWithCharacter(guest.id, () => addItem(db, 'duffel_bag', 1, 'backpack'));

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
    const participant = runWithCharacter(guest.id, () =>
      buildPlayerParticipant(db, guest, gameData.items.items, {
        id: `player_${guest.id}`,
        side: 'player',
        hex: { q: 3, r: 4 },
      }),
    );
    state.participants.push(participant);
    state.turnOrder.splice(1, 0, participant.id);
    for (const entry of state.participants) {
      if (entry.kind === 'mob') entry.hp = 0;
    }
    // Only the host swung a weapon.
    const hostParticipant = state.participants.find((entry) => entry.id === 'player')!;
    hostParticipant.weaponShots = 2;
    hostParticipant.weaponHits = 1;
    state.status = 'victory';
    state.result = 'victory';
    state.phase = 'finished';
    runWithCharacter(host.id, () => createBattle(db, state));

    const result = runWithCharacter(host.id, () =>
      syncAfterBattle({
        db,
        state,
        items: gameData.items.items,
        mobs: gameData.mobs.mobs,
        config: gameData.battleConfig,
        levelTable: gameData.levelTable,
        world: gameData.world,
        lang: 'ru' as const,
        rng: () => 0,
        perks: gameData.perks.perks,
        professions: gameData.professions.professions,
        quests: gameData.quests.quests,
        dungeons: gameData.dungeons.dungeons,
      }),
    );

    expect(result.rewards.xp).toBeGreaterThan(0);
    const guestRewards = result.rewardsByCharacterId[String(guest.id)]!;
    expect(guestRewards.xp).toBe(0);
    expect(guestRewards.levelUp).toBe(false);
    expect(runWithCharacter(guest.id, () => getCharacter(db, guest.id)!).xp).toBe(0);
    // Loot is still shared: the passive ally was present for the fight.
    expect(guestRewards.loot.length).toBeGreaterThan(0);
  });
});
