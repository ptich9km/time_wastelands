// v0.5: generated stub players in every location.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  ACTOR_LEVEL_CAP,
  ACTOR_TICK_MS,
  ACTOR_XP_PER_LEVEL,
  NPC_WEAPON_DROP_CHANCE,
  actorToMob,
  ensureLocationActors,
  getLocationActors,
  isFarmLocation,
  markActorsDeadForBattle,
  progressLocationActors,
  refreshLocationActors,
  rollActorAmbush,
  actorAmbushGroup,
  rollActorHelpers,
} from '../server/game/entities/location-actor';
import { listPresentCharacters } from '../server/db/presence-repo';
import { registerAccount } from '../server/auth/accounts';
import { getFactionStates } from '../server/game/entities/faction';
import { getActiveBattleForCharacter } from '../server/db/battle-repo';
import { worldRoutes } from '../server/api/world';
import { actorRoutes } from '../server/api/actor';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  ensureLocationActors(db, gameData.world, {
    id: 1,
    name: 'Странник',
    level: 1,
    location_id: gameData.world.startLocationId,
  } as never, gameData.items.items);
});

afterEach(() => db.close());

describe('v0.5 location actors', () => {
  it('seeds a deterministic cast once and keeps factions mixed', () => {
    const zarya = getLocationActors(db, 'zarya');
    expect(zarya.length).toBeGreaterThanOrEqual(2);
    expect(new Set(zarya.map((actor) => actor.factionId)).size).toBeGreaterThan(1);

    const snapshot = zarya.map((actor) => `${actor.id}:${actor.factionId}:${actor.nameKey}`);
    ensureLocationActors(db, gameData.world, { id: 1, name: 'Странник' } as never);
    expect(getLocationActors(db, 'zarya').map(
      (actor) => `${actor.id}:${actor.factionId}:${actor.nameKey}`,
    )).toEqual(snapshot);
  });

  it('seeds random faction gear and drops the real weapon and armor', () => {
    db.prepare('DELETE FROM location_actors').run();
    ensureLocationActors(db, gameData.world, {
      id: 1,
      name: 'Странник',
      level: 1,
      location_id: gameData.world.startLocationId,
    } as never, gameData.items.items);
    const actor = getLocationActors(db, 'zarya')[0];
    expect(actor.equipment.weaponId).toBeTruthy();
    const mob = actorToMob(actor, gameData.items.items);
    // v1.99.8: the carried weapon drops only with NPC_WEAPON_DROP_CHANCE.
    const weaponEntry = mob.loot.guaranteed.find(
      (entry) => entry.itemId === actor.equipment.weaponId,
    );
    expect(weaponEntry).toBeTruthy();
    expect(weaponEntry?.chance).toBe(NPC_WEAPON_DROP_CHANCE);
    // Armor never drops from a dead actor (mirrors the player death rule).
    for (const armorId of Object.values(actor.equipment.armor)) {
      if (armorId) {
        expect(mob.loot.guaranteed.some((entry) => entry.itemId === armorId)).toBe(false);
      }
    }
  });

  it('caps actor gear and passes real armor into the mob', () => {
    for (const actor of getLocationActors(db, 'zarya')) {
      if (actor.equipment.weaponId) {
        const weapon = gameData.items.items.find((item) => item.id === actor.equipment.weaponId)!;
        expect(weapon.price, actor.equipment.weaponId).toBeLessThanOrEqual(200 + actor.level * 200);
        // v0.28: the character-level gate, not only the tier, must hold.
        expect(weapon.requirements.level ?? 1, actor.equipment.weaponId)
          .toBeLessThanOrEqual(actor.level);
      }
      for (const armorId of Object.values(actor.equipment.armor)) {
        if (!armorId) continue;
        const armor = gameData.items.items.find((item) => item.id === armorId)!;
        expect(armor.requirements.level ?? 1, armorId).toBeLessThanOrEqual(actor.level);
      }
      const mob = actorToMob(actor, gameData.items.items);
      // Armour no longer inflates HP: the engine gets the actual pieces.
      expect(mob.hp).toBe(actor.hp);
      expect(mob.equipment?.armor).toEqual({
        head: actor.equipment.armor.head,
        torso: actor.equipment.armor.torso,
        arms: actor.equipment.armor.arms,
        legs: actor.equipment.armor.legs,
      });
    }
  });

  it('carries the real burst count of the actor weapon', () => {
    const actor = getLocationActors(db, 'zarya')[0];
    const smg = gameData.items.items.find((item) => item.id === 'type64_smg')!;
    expect(smg.type).toBe('weapon');
    if (smg.type !== 'weapon') return;
    const mob = actorToMob(
      { ...actor, equipment: { ...actor.equipment, weaponId: smg.id } },
      gameData.items.items,
    );
    expect(mob.attack.burst).toBe(smg.burst);
  });

  it('repairs over-level cast gear once on the next ensure', () => {
    const actor = getLocationActors(db, 'zarya')[0];
    const overLevel = gameData.items.items.find(
      (item) =>
        item.type === 'weapon' &&
        (item.requirements.level ?? 1) > actor.level,
    );
    expect(overLevel).toBeTruthy();
    if (!overLevel) return;
    db.prepare('UPDATE location_actors SET equipment_json = ? WHERE id = ?').run(
      JSON.stringify({ ...actor.equipment, weaponId: overLevel.id }),
      actor.id,
    );
    ensureLocationActors(
      db,
      gameData.world,
      { id: 1, name: 'Странник', level: 1 } as never,
      gameData.items.items,
    );
    const fixed = getLocationActors(db, 'zarya').find((entry) => entry.id === actor.id)!;
    const weapon = gameData.items.items.find(
      (item) => item.id === fixed.equipment.weaponId,
    );
    expect(weapon!.requirements.level ?? 1).toBeLessThanOrEqual(fixed.level);
  });

  it('maps an actor to a battle mob with its own name', () => {
    const actor = getLocationActors(db, 'zarya')[0];
    const mob = actorToMob(actor);
    expect(mob.id).toBe(`actor_${actor.id}`);
    expect(mob.nameKey).toBe(actor.nameKey);
    expect(mob.tags).toContain(`faction:${actor.factionId}`);
  });

  it('lists actors on the location API and starts a fight on attack', async () => {
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(worldRoutes);
    await app.register(actorRoutes);

    updateCharacter(db, { id: 1, location_id: 'ash_road' });
    const account = registerAccount(db, 'locfriend', 'secret1');
    expect(account.ok).toBe(true);
    if (!account.ok) return;
    const friend = createCharacter(db, {
      name: 'Лан-друг',
      startLocationId: 'ash_road',
      accountId: account.account.id,
    });
    db.prepare(
      `INSERT INTO sessions (token, account_id, character_id, last_seen_at)
       VALUES (?, ?, ?, datetime('now'))`,
    ).run('loc-token', account.account.id, friend.id);

    const loc = await app.inject({ method: 'GET', url: '/api/location/ash_road' });
    expect(loc.statusCode).toBe(200);
    expect(loc.json().lanPlayers).toContainEqual(
      expect.objectContaining({ id: friend.id, name: 'Лан-друг', isLan: true }),
    );
    const actors = loc.json().actors;
    expect(actors.length).toBeGreaterThanOrEqual(1);
    expect(actors[0].icon).toBeTruthy();
    expect(actors[0].profession).toBeTruthy();
    expect(actors[0].weaponNameKey).toBeUndefined();
    expect(loc.json().player.weaponNameKey).toBeUndefined();
    // The current character is a separate, display-only row.
    expect(loc.json().player).toMatchObject({
      name: 'Странник',
      isPlayer: true,
      factionId: null,
      factionNameKey: 'ui.faction.neutral',
      level: 1,
    });

    const target = actors.find(
      (entry: { factionId: string }) => entry.factionId !== 'neutral',
    ) ?? actors[0];
    const attack = await app.inject({
      method: 'POST',
      url: `/api/actors/${target.id}/attack`,
      payload: {},
    });
    expect(attack.statusCode).toBe(201);
    const body = attack.json();
    expect(body.battleId).toEqual(expect.any(String));
    const battle = getActiveBattleForCharacter(db)!;
    expect(battle.participants.some((p) => p.refId === `actor_${target.id}`)).toBe(true);
    // v0.44: actor fights use the wide field, not the Arena board.
    expect(battle.map.width).toBe(32);
    expect(battle.map.height).toBe(16);
    if (target.factionId !== 'neutral') {
      expect(battle.context.factionVictimId).toBe(target.factionId);
      // Starting a fight must not cost reputation; victory settles it.
      expect(getFactionStates(db).find((f) => f.id === target.factionId)!.reputation)
        .toBe(0);
    } else {
      expect(battle.context.factionVictimId).toBeUndefined();
    }

    await app.close();
  });

  it('honors a configured total actor count', () => {
    db.prepare('DELETE FROM location_actors').run();
    ensureLocationActors(
      db,
      gameData.world,
      { id: 1, name: 'Странник' } as never,
      gameData.items.items,
      undefined,
      { total: 25, countMin: 1, countMax: 10, reseed: true },
    );
    const total = db
      .prepare('SELECT COUNT(*) AS count FROM location_actors WHERE character_id = 1')
      .get() as { count: number };
    expect(total.count).toBe(25);
  });

  it('seeds 1-10 people per location with 1-3 faction members', () => {
    for (const location of gameData.world.locations) {
      const actors = getLocationActors(db, location.id);
      expect(actors.length, location.id).toBeGreaterThanOrEqual(1);
      expect(actors.length, location.id).toBeLessThanOrEqual(10);
      const factionCount = actors.filter((actor) => actor.factionId !== 'neutral').length;
      expect(factionCount, location.id).toBeGreaterThanOrEqual(1);
      expect(factionCount, location.id).toBeLessThanOrEqual(3);
      for (const actor of actors) {
        expect(actor.profession, `${location.id}:${actor.id}`).toBeTruthy();
        expect(['neutral', 'faction', 'corsair']).toContain(actor.archetype);
      }
    }
  });

  it('gives stubs level-scaled clothes, ammo and medkits', () => {
    const actor = getLocationActors(db, 'zarya').find(
      (entry) => entry.equipment.weaponId && entry.equipment.armor.torso,
    );
    expect(actor).toBeTruthy();
    const mob = actorToMob(actor!, gameData.items.items);
    expect(mob.equipment?.armor?.torso).toBe(actor!.equipment.armor.torso);
    expect(mob.equipment?.armor?.arms).toBe(actor!.equipment.armor.arms);
    const ammo = mob.loot.guaranteed.find((entry) => entry.itemId.startsWith('ammo_'));
    const medkit = mob.loot.guaranteed.find((entry) => entry.itemId === 'medkit');
    expect(ammo?.qty?.[0]).toBe(1 + Math.floor(actor!.level / 5));
    expect(medkit?.qty?.[0]).toBe(1 + Math.floor(actor!.level / 7));
  });

  it('respawns a dead actor after its random timer', () => {
    const actor = getLocationActors(db, 'zarya')[0];
    markActorsDeadForBattle(db, 'victory', [`actor_${actor.id}`], () => 0);
    const dead = db
      .prepare('SELECT status, respawn_at FROM location_actors WHERE id = ?')
      .get(actor.id) as { status: string; respawn_at: string | null };
    expect(dead.status).toBe('dead');
    expect(dead.respawn_at).toBeTruthy();
    db.prepare("UPDATE location_actors SET respawn_at = datetime('now', '-1 minute') WHERE id = ?")
      .run(actor.id);
    refreshLocationActors(db, gameData.world, gameData.items.items, () => 0.5);
    const revived = getLocationActors(db, 'zarya').find((entry) => entry.id === actor.id);
    expect(revived).toBeTruthy();
    expect(revived?.respawnAt).toBeNull();
  });

  it('lets same-faction mates join the fight but never neutral ones', () => {
    const zarya = getLocationActors(db, 'zarya');
    const target = zarya.find(
      (actor) =>
        actor.factionId !== 'neutral' &&
        zarya.some((other) => other.id !== actor.id && other.factionId === actor.factionId),
    );
    expect(target).toBeTruthy();
    const helpers = rollActorHelpers(db, target!, () => 0);
    expect(helpers.length).toBe(1);
    expect(helpers[0].factionId).toBe(target!.factionId);

    const neutral = zarya.find((actor) => actor.factionId === 'neutral');
    expect(neutral).toBeTruthy();
    expect(rollActorHelpers(db, neutral!, () => 0)).toEqual([]);
  });

  it('prefers corsair ambushes in farm locations', () => {
    expect(isFarmLocation({ type: 'city', dangerLevel: 0 })).toBe(false);
    expect(isFarmLocation({ type: 'waste', dangerLevel: 30 })).toBe(true);
    const farm = gameData.world.locations.find((location) => location.id === 'ash_fields')!;
    let calls = 0;
    const sequence = [0.1, 0.1];
    const ambush = rollActorAmbush(db, farm, () => sequence[calls++] ?? 0.1);
    expect(ambush?.archetype).toBe('corsair');
  });

  // v1.81: the ambush level rule that already guarded world agents now covers
  // location actors too — a weaker loner (a neutral «Рысь» with nobody to bring)
  // must not jump a stronger player, while the same cast still ambushes a weaker
  // character and a weaker actor brings a mate.
  it('refuses a lone ambush from an actor weaker than the player', () => {
    const farm = gameData.world.locations.find((location) => location.id === 'ash_fields')!;
    const neutral = getLocationActors(db, farm.id).find((actor) => actor.factionId === 'neutral');
    expect(neutral).toBeTruthy();
    // Everyone in the location is weak, and neutral actors never have mates.
    db.prepare(
      "UPDATE location_actors SET level = 4, faction_id = 'neutral' WHERE location_id = ?",
    ).run(farm.id);

    // A much stronger player: no ambusher qualifies alone.
    expect(rollActorAmbush(db, farm, () => 0, 1, 99)).toBeNull();
    // A weaker player is still fair game for the same cast.
    expect(rollActorAmbush(db, farm, () => 0, 1, 3)).not.toBeNull();
    // The old call shape (no level) keeps the old behaviour.
    expect(rollActorAmbush(db, farm, () => 0, 1)).not.toBeNull();
  });

  it('brings a mate when a weaker actor is allowed to ambush', () => {
    const seeded = getLocationActors(db, 'zarya');
    expect(seeded.length).toBeGreaterThanOrEqual(2);
    const [first, second] = seeded;
    // Give the pair one faction so the ambusher has somebody to bring, and make
    // the ambusher weaker than the player.
    db.prepare("UPDATE location_actors SET faction_id = 'soviet', level = 3 WHERE id = ?").run(first!.id);
    db.prepare("UPDATE location_actors SET faction_id = 'soviet' WHERE id = ?").run(second!.id);
    const ambusher = getLocationActors(db, 'zarya').find((actor) => actor.id === first!.id)!;

    // The helper coin flip fails (rng → 1), yet a weaker ambusher must not end up
    // alone: the first same-faction mate is taken unconditionally.
    const group = actorAmbushGroup(db, ambusher, 7, () => 1);
    expect(group.map((actor) => actor.id)).toEqual([second!.id]);

    // Against a weaker player the flip still decides, so solo ambushes stay possible.
    expect(actorAmbushGroup(db, ambusher, 2, () => 1)).toHaveLength(0);
  });

  it('lists recently active LAN characters in the same location', () => {
    const account = registerAccount(db, 'lanfriend', 'secret1');
    expect(account.ok).toBe(true);
    if (!account.ok) return;
    const friend = createCharacter(db, {
      name: 'Лан-друг',
      startLocationId: 'zarya',
      accountId: account.account.id,
    });
    db.prepare(
      `INSERT INTO sessions (token, account_id, character_id, last_seen_at)
       VALUES (?, ?, ?, datetime('now'))`,
    ).run('lan-token', account.account.id, friend.id);
    const present = listPresentCharacters(db, 'zarya', 1);
    expect(present).toContainEqual(
      expect.objectContaining({ id: friend.id, name: 'Лан-друг' }),
    );
  });

  it('marks actor dead after a won battle', () => {
    const actor = getLocationActors(db, 'zarya')[0];
    markActorsDeadForBattle(db, 'victory', [`actor_${actor.id}`]);
    expect(getLocationActors(db, 'zarya').some((row) => row.id === actor.id)).toBe(false);
  });

  it('levels living location actors lazily with scaled gear and skips the dead', () => {
    const first = getLocationActors(db, 'zarya')[0]!;
    const dead = getLocationActors(db, 'zarya')[1]!;
    const now = Date.UTC(2026, 11, 29, 12, 0, 0);
    db.prepare("DELETE FROM meta WHERE key LIKE 'location_actors_tick_at:%'").run();
    // The first call initializes the lazy tick clock without granting XP.
    expect(progressLocationActors(db, gameData.items.items, now, () => 0)).toBe(0);
    expect(getLocationActors(db, 'zarya').find((a) => a.id === first.id)?.xp).toBe(0);

    markActorsDeadForBattle(db, 'victory', [`actor_${dead.id}`]);
    const beforeDeadXp = (
      db.prepare('SELECT xp FROM location_actors WHERE id = ?').get(dead.id) as { xp: number }
    ).xp;

    // Park the first actor just below its next level threshold so one tick levels it.
    const threshold = ACTOR_XP_PER_LEVEL * first.level;
    db.prepare('UPDATE location_actors SET xp = ? WHERE id = ?').run(threshold - 1, first.id);
    const leveled = progressLocationActors(
      db,
      gameData.items.items,
      now + ACTOR_TICK_MS,
      () => 0,
    );
    expect(leveled).toBe(1);

    const upgraded = getLocationActors(db, 'zarya').find((a) => a.id === first.id)!;
    expect(upgraded.level).toBe(first.level + 1);
    expect(upgraded.hp).toBe(40 + upgraded.level * 12);
    expect(upgraded.hpMax).toBe(upgraded.hp);
    expect(upgraded.equipment.weaponId ?? '').not.toBe('');
    const weapon = gameData.items.items.find((item) => item.id === upgraded.equipment.weaponId);
    if (weapon) {
      expect(weapon.requirements.level ?? 1).toBeLessThanOrEqual(upgraded.level);
    }
    const deadRow = getLocationActors(db, 'zarya').find((a) => a.id === dead.id);
    expect(deadRow).toBeUndefined();
    expect(
      (db.prepare('SELECT xp FROM location_actors WHERE id = ?').get(dead.id) as { xp: number }).xp,
    ).toBe(beforeDeadXp);

    // Same timestamp does not tick twice.
    expect(progressLocationActors(db, gameData.items.items, now + ACTOR_TICK_MS, () => 0)).toBe(0);
    // Cap stays at ACTOR_LEVEL_CAP.
    db.prepare('UPDATE location_actors SET level = ? WHERE id = ?').run(
      ACTOR_LEVEL_CAP,
      first.id,
    );
    expect(
      progressLocationActors(db, gameData.items.items, now + ACTOR_TICK_MS * 2, () => 0),
    ).toBe(0);
    expect(
      getLocationActors(db, 'zarya').find((a) => a.id === first.id)?.level,
    ).toBe(ACTOR_LEVEL_CAP);
  });
});
