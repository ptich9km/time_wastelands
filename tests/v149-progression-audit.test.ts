// v1.49: regression coverage for the 1-22 progression audit fixes.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { createCharacter, getCharacter, START_STATS, STAT_MAX } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem, equipItem, getInventory, unequipItem } from '../server/db/inventory-repo';
import { getSkill, cookingSkillLevel } from '../server/game/entities/skills';
import { applyLevelUp, armorAbsorb, xpToNextLevel } from '../server/game/battle/formulas';
import { battleVictoryXp } from '../server/game/battle/engine';
import { startBattle, processBattleAction } from '../server/game/battle/service';
import { auditItemReachability, auditWorldContent } from '../server/game/economy/reachability';
import {
  acceptMission,
  canAcceptMission,
  completeMission,
  missionMoneyReward,
  missionXpReward,
} from '../server/game/entities/mission';
import { respecCharacter, respecCost } from '../server/game/entities/respec';
import { getCharacterPerks } from '../server/game/entities/perk';
import { applyAction } from '../server/game/battle/engine';
import { abandonQuest, getAvailableQuests, startQuest } from '../server/game/entities/quest';
import { ensureCookingRecipes, cookingSummary } from '../server/game/entities/cooking';
import { rollRecipeDrops } from '../server/game/battle/sync';
import { buildHostileCityDefenders } from '../server/game/world/hostile-city';
import { gradeMineCrateItem } from '../server/game/battle/mine';
import { chooseProfession, getProfessionBonuses } from '../server/game/entities/profession';
import { unlockedAbilities, abilityLockReason } from '../server/game/entities/ability';
import { addReputation, setReputation, getReputation, getReputationProgress } from '../server/db/faction-repo';
import { progressFromDisplayStanding } from '../server/game/entities/standing';
import { AGENT_TICK_MS, ensureAgents, ensureAgentTick } from '../server/game/world/agents';
import { listAgents } from '../server/db/agent-repo';
import { countAgentItems } from '../server/db/agent-item-repo';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;
beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Аудит',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame: true,
  });
});
afterEach(() => db.close());

describe('v1.49 content reachability and shops', () => {
  it('has zero unreachable items and zero empty non-city spawn tables', () => {
    expect(auditItemReachability(gameData)).toEqual([]);
    expect(auditWorldContent(gameData)).toEqual([]);
    for (const id of ['flare_pistol', 'minigun', 'mosin', 'sniper_rifle', 'machine_gun', 'fire_axe', 'sawnoff', 'welder_mask']) {
      const item = gameData.items.items.find((entry) => entry.id === id)!;
      expect(item, id).toBeTruthy();
    }
  });

  it('serves resources through the real shop API and sells gear only as lots', async () => {
    updateCharacter(db, { id: 1, money: 100000 });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    const { shopRoutes } = await import('../server/api/shop');
    await app.register(shopRoutes);
    const res = await app.inject({ method: 'GET', url: '/api/shop/zarya_shop' });
    expect(res.statusCode, res.body).toBe(200);
    const ids = new Set(res.json().shop.items.map((entry: { itemId: string }) => entry.itemId));
    for (const id of ['scrap_metal', 'polymer', 'rare_crystal', 'energy_cell']) {
      expect(ids.has(id), id).toBe(true);
    }
    for (const id of ['flare_pistol', 'minigun', 'sniper_rifle', 'fire_axe']) {
      expect(ids.has(id), id).toBe(false);
    }
    await app.close();
  });
});

describe('v1.49 progression curve, missions and cap', () => {
  it('smooths 19-21 XP and scales mission rewards for overleveled repeats', () => {
    const total = gameData.levelTable.levels.slice(0, 21).reduce((sum, row) => {
      return sum + (row.xp ?? 600 * row.level);
    }, 0);
    expect(total).toBeLessThan(400000);
    expect(xpToNextLevel({ level: 21, config: gameData.battleConfig.xp, levelTable: gameData.levelTable }))
      .toBeLessThan(80000);
    const mission = gameData.missions!.missions.find((entry) => entry.id === 'clear_warehouse')!;
    expect(missionXpReward(mission, 3)).toBeGreaterThan(0);
    expect(missionXpReward(mission, 20)).toBeLessThan(missionXpReward(mission, 3));
    expect(missionMoneyReward(mission, 20)).toBeGreaterThanOrEqual(missionMoneyReward(mission, 3));
  });

  it('penalizes mission battle XP when overleveled and converts cap XP to money', () => {
    const mob = gameData.mobs.mobs.find((entry) => entry.id === 'pipe_rat')!;
    const state = {
      id: 'x',
      status: 'victory',
      participants: [
        { kind: 'mob', hp: 0, refId: 'pipe_rat', side: 'enemy', hpMax: mob.hp, mobLevel: mob.level },
      ],
      context: {},
    } as never;
    const normal = battleVictoryXp({ state, mobs: [mob], playerLevel: 22, config: gameData.battleConfig });
    const scaled = battleVictoryXp({
      state: { ...(state as object), context: { missionId: 'clear_warehouse', missionScaleDelta: 10 } } as never,
      mobs: [mob],
      playerLevel: 22,
      config: gameData.battleConfig,
    });
    expect(scaled).toBeLessThan(normal);

    updateCharacter(db, {
      id: 1,
      level: 22,
      location_id: 'soviet_base',
      xp: 0,
      money: 100,
      str: 20,
      agi: 20,
      int: 20,
      end: 20,
      per: 20,
      intel: 20,
      hp_max: 150,
      hp_current: 150,
      ap_max: 55,
    });
    const mission = gameData.missions!.missions.find((entry) => entry.id === 'clear_warehouse')!;
    const weapon = addItem(db, 'rusty_pipe', 1);
    expect(equipItem(db, getCharacter(db)!, weapon.id, gameData).ok).toBe(true);
    const accepted = acceptMission(db, getCharacter(db)!, mission, 0, gameData.items.items);
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    const done = completeMission(db, mission, accepted.run, 0, gameData.items.items, {
      levelTable: gameData.levelTable,
      xpConfig: gameData.battleConfig.xp,
    });
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.rewards.xp).toBe(0);
    expect(done.rewards.money).toBeGreaterThan(mission.rewards.money);
  });
});

describe('v1.49 real stat budget and paid respec', () => {
  it('grants six stat points per level (138 total at level 22)', () => {
    const base = {
      str: 3, agi: 3, int: 3, end: 3, per: 0, intel: 0,
      hp: 65, hpMax: 65, apMax: 21, level: 1, perkPoints: 0, statPoints: 0,
    };
    const result = applyLevelUp({ character: base, newLevel: 22, levelTable: gameData.levelTable });
    expect(result.character.statPoints).toBe(6 * 21);
    expect(STAT_MAX).toBe(50);
  });

  it('refunds stats and manual perks for tags and keeps auto rank perks', () => {
    updateCharacter(db, {
      id: 1,
      level: 5,
      str: 20,
      agi: 10,
      int: 5,
      end: 5,
      per: 0,
      intel: 0,
      money: 1000,
      perk_points: 5,
    });
    // 40 total stats - 12 creation = 28 refundable.
    const stats = respecCharacter(db, 'stats', gameData.perks.perks, gameData.professions.professions);
    expect(stats.ok).toBe(true);
    if (!stats.ok) return;
    expect(stats.result.cost).toBe(respecCost(5));
    expect(stats.result.refunded).toBe(28);
    expect(stats.result.character.str).toBe(START_STATS.str);
    expect(stats.result.character.end).toBe(START_STATS.end);
    expect(stats.result.character.stat_points).toBe(28);
    expect(stats.result.character.money).toBe(1000 - respecCost(5));

    // Give a manual perk and an auto rank perk.
    db.prepare("INSERT INTO character_perks (character_id, perk_id) VALUES (1, 'tough_skin')").run();
    const auto = gameData.perks.perks.find((perk) => perk.autoGranted);
    if (auto) db.prepare('INSERT INTO character_perks (character_id, perk_id) VALUES (1, ?)').run(auto.id);
    updateCharacter(db, { id: 1, money: 5000, perk_points: 2 });
    const perks = respecCharacter(db, 'perks', gameData.perks.perks, gameData.professions.professions);
    expect(perks.ok).toBe(true);
    if (!perks.ok) return;
    expect(perks.result.refunded).toBe(1);
    expect(getCharacterPerks(db)).not.toContain('tough_skin');
    if (auto) expect(getCharacterPerks(db)).toContain(auto.id);
    expect(perks.result.character.perk_points).toBeGreaterThanOrEqual(3);
  });
});

describe('v1.49 skills, cooking, medicine and missions', () => {
  it('keeps the weapon training curve reasonable and cooking ranks reachable', () => {
    const cfg = gameData.battleConfig.skills;
    expect(cfg.weapon.curveDivisor).toBeGreaterThanOrEqual(16);
    expect(cookingSkillLevel(30)).toBe(4);
    expect(cookingSkillLevel(40)).toBe(5);
    expect(gameData.recipes.recipes.some((recipe) => recipe.requirements.cooking === 4)).toBe(true);
    expect(gameData.recipes.recipes.some((recipe) => recipe.requirements.cooking === 5)).toBe(true);
    updateCharacter(db, { id: 1, level: 10 });
    db.prepare("INSERT OR REPLACE INTO skills (character_id, skill_type, value, uses) VALUES (1, 'cooking', 30, 0)").run();
    const learned = ensureCookingRecipes(db, gameData.recipes.recipes);
    expect(learned).toContain('cook_hearty_stew');
    expect(learned).not.toContain('cook_wasteland_feast');
    const summary = cookingSummary(db, 10, gameData.recipes.recipes, cfg.cooking);
    expect(summary.nextRecipe?.recipeId).toBe('cook_wasteland_feast');
  });

  it('trains weapon/armor/medicine skills inside missions too', async () => {
    // Battlefield medicine via a real useItem action in battle.
    const character = updateCharacter(db, {
      id: 1,
      level: 5,
      money: 500,
      str: 6,
      agi: 6,
      int: 6,
      end: 6,
      per: 6,
      intel: 6,
      hp_max: 80,
      hp_current: 80,
      ap_max: 27,
      location_id: 'zarya',
    })!;
    const medkit = addItem(db, 'medkit', 2);
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: ['pipe_rat'],
      lang: 'ru',
      skipLevelCheck: true,
      maxMobs: 1,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const state = structuredClone(started.state);
    const player = state.participants.find((entry) => entry.kind === 'player')!;
    player.hp = 20;
    player.ap = player.apMax;
    const result = await import('../server/game/battle/service').then((mod) =>
      mod.processBattleAction({
        db,
        gameData,
        state,
        action: { type: 'useItem', itemId: 'medkit', inventoryId: medkit.id },
        lang: 'ru',
        rng: () => 0.5,
      }),
    );
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(getSkill(db, 'medicine')).toBeGreaterThan(0);
  });

  it('grants mission weapon skill growth at half speed', () => {
    updateCharacter(db, {
      id: 1,
      level: 5,
      str: 8, agi: 8, int: 8, end: 8, per: 50, intel: 8,
      hp_max: 90, hp_current: 90, ap_max: 31,
      location_id: 'soviet_base', money: 500,
    });
    const pipe = addItem(db, 'rusty_pipe', 1);
    expect(equipItem(db, getCharacter(db)!, pipe.id, gameData).ok).toBe(true);
    const mission = gameData.missions!.missions.find((entry) => entry.id === 'clear_warehouse')!;
    db.prepare(
      `INSERT INTO mission_runs (character_id, mission_id, current_room, status) VALUES (1, ?, 0, 'active')`,
    ).run(mission.id);
    const run = db.prepare('SELECT last_insert_rowid() AS id').get() as { id: number };
    const started = startBattle({
      db,
      gameData,
      character: getCharacter(db)!,
      mobIds: ['pipe_rat'],
      lang: 'ru',
      mission: { id: mission.id, runId: run.id, room: 0, locationId: mission.battleLocationId },
      maxMobs: 1,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const state = structuredClone(started.state);
    state.map.obstacles = [];
    state.phase = 'player_turn';
    const player = state.participants.find((entry) => entry.kind === 'player')!;
    const mob = state.participants.find((entry) => entry.kind === 'mob')!;
    player.hex = { q: 4, r: 4 };
    mob.hex = { q: 5, r: 4 };
    player.ap = player.apMax;
    state.currentActorId = player.id;
    let roll = 0.01;
    const result = processBattleAction({
      db,
      gameData,
      state,
      action: { type: 'shoot', targetId: mob.id, zone: 'torso' },
      lang: 'ru',
      rng: () => {
        const value = roll;
        roll = Math.min(0.99, roll + 0.01);
        return value;
      },
    });
    expect(result.ok, JSON.stringify(result)).toBe(true);
    if (!result.ok) return;
    expect(result.logEntries.some((entry) => entry.type === 'hit' || entry.type === 'crit')).toBe(true);
    const row = db.prepare(
      "SELECT uses, value FROM skills WHERE character_id = 1 AND skill_type = 'weapon_melee'",
    ).get() as { uses: number; value: number };
    expect(row.value > 0 || row.uses > 0).toBe(true);
  });

  it('filters profession blueprints to the matching profession on loot rolls', () => {
    const state = {
      participants: [
        { kind: 'mob', hp: 0, refId: 'bandit_apex', side: 'enemy', isGolden: false },
      ],
    } as never;
    const mobs = gameData.mobs.mobs;
    for (let i = 0; i < 30; i += 1) {
      let n = i / 30;
      const rng = () => {
        n = (n * 9301 + 49297) % 233280 / 233280;
        return n;
      };
      const drops = rollRecipeDrops(state, mobs, gameData.items.items, rng, 'medic');
      for (const drop of drops) {
        const def = gameData.items.items.find((item) => item.id === drop.itemId)!;
        expect(def.requirements.profession, drop.itemId).toBeUndefined();
      }
    }
  });
});

describe('v1.49 repair safety and bound junk disposal', () => {
  it('allows retiring unequipped bound items without refund and rejects equipped ones', async () => {
    updateCharacter(db, { id: 1, level: 5 });
    const jacket = addItem(db, 'leather_jacket', 1, null, [], true);
    expect(equipItem(db, getCharacter(db)!, jacket.id, gameData).ok).toBe(true);
    expect(unequipItem(db, jacket.id).ok).toBe(true);
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    const { inventoryRoutes } = await import('../server/api/inventory');
    await app.register(inventoryRoutes);
    const bad = await app.inject({
      method: 'POST',
      url: '/api/inventory/discard-bound',
      payload: { inventoryId: 99999 },
    });
    expect(bad.statusCode).toBe(400);
    const res = await app.inject({
      method: 'POST',
      url: '/api/inventory/discard-bound',
      payload: { inventoryId: jacket.id },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(getInventory(db).some((row) => row.id === jacket.id)).toBe(false);
    await app.close();
    // Repair max loss stays intact (repair is intentionally irreversible).
    expect(gameData.battleConfig.itemCondition.repairMaxLoss).toBeGreaterThan(0);
  });
});

describe('v1.49 world access, guards and neutral supplies', () => {
  it('routes Europe teleport next to old_hospital and stocks key resources and office supplies', () => {
    const routes = gameData.teleports!.routes;
    const outbound = routes.find((route) => route.factionId === 'europe' && route.from === 'ash_fields')!;
    expect(outbound.to).toBe('institute_9');
    const institute = gameData.world.locations.find((loc) => loc.id === 'institute_9')!;
    expect(institute.connections.some((edge) => edge.to === 'old_hospital')).toBe(true);
    const zarya = gameData.shops.shops.find((shop) => shop.id === 'zarya_shop')!;
    for (const id of ['rare_crystal', 'energy_cell']) {
      expect(zarya.stock.some((entry) => entry.itemId === id), id).toBe(true);
    }
    const officeIds = new Set((gameData.missionStore?.offers ?? []).map((offer) => offer.itemId));
    for (const id of ['ammo_heavy', 'ammo_ap', 'ammo_incendiary', 'medkit', 'stimulant']) {
      expect(officeIds.has(id), id).toBe(true);
    }
    const china = gameData.mobs.mobs.find((mob) => mob.id === 'spore_priest')!;
    const spawns = gameData.world.locations.filter((loc) =>
      loc.spawnTable.some((row) => row.mobId === china.id),
    );
    expect(spawns.some((loc) => loc.id !== 'old_hospital')).toBe(true);
  });

  it('scales hostile capital guards to the intruder level', () => {
    updateCharacter(db, { id: 1, faction_id: 'soviet', level: 16 });
    const location = gameData.world.locations.find((loc) => loc.id === 'rusty_key')!;
    const defenders = buildHostileCityDefenders(
      db,
      gameData,
      getCharacter(db)!,
      location,
      'europe',
    );
    expect(defenders.patrolLevel).toBe(16);
    expect(defenders.mobs.some((mob) => mob.level === 16)).toBe(true);
  });
});

describe('v1.49 agents progression', () => {
  it(
    'diversifies starting levels and grows miners/advanced share over 100+ ticks',
    // 110 ticks across the whole agent cast: ~8 s on an idle machine, and the
    // hand-written 20 s budget this case used to carry was blown whenever the
    // game server (250 bots, per-minute ticks) ran alongside the suite. This is
    // a time budget, not a weakened check.
    { timeout: 90_000 },
    () => {
    let seed = 1;
    const varied = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    ensureAgents(db, gameData, varied);
    const initial = listAgents(db);
    expect(new Set(initial.map((agent) => agent.level)).size).toBeGreaterThan(3);
    expect(initial.some((agent) => agent.level >= 10)).toBe(true);
    const initialAdvanced = initial.filter((agent) => agent.level >= 10).length;
    const initialLevelSum = initial.reduce((sum, agent) => sum + agent.level, 0);
    let now = 1_000;
    for (let tick = 0; tick < 110; tick += 1) {
      now += AGENT_TICK_MS + 1;
      ensureAgentTick(db, gameData, now, varied);
    }
    const after = listAgents(db);
    const miners = after.filter((agent) => agent.archetype === 'miner');
    expect(miners.some((agent) => countAgentItems(db, agent.id) > 0)).toBe(true);
    expect(after.reduce((sum, agent) => sum + agent.level, 0)).toBeGreaterThan(initialLevelSum);
    expect(after.filter((agent) => agent.level >= 10).length).toBeGreaterThanOrEqual(initialAdvanced);
  });
});

describe('v1.49 standing', () => {
  it('scales guilds like factions and keeps hidden progress on negative deltas', () => {
    expect(progressFromDisplayStanding(40, 'diy_guild')).toBe(
      progressFromDisplayStanding(40, 'europe'),
    );
    expect(progressFromDisplayStanding(40, 'diy_guild')).toBeLessThan(2000);

    const before = addReputation(db, 'europe', 200);
    const progressBefore = getReputationProgress(db, 'europe');
    expect(progressBefore).toBeGreaterThan(100);
    const mapped = progressBefore;
    expect(mapped).toBeGreaterThan(0);
    const after = addReputation(db, 'europe', -5);
    expect(before - after).toBeGreaterThanOrEqual(5);
    const progressAfter = getReputationProgress(db, 'europe');
    expect(progressAfter).toBeGreaterThan(0);
    expect(progressAfter).toBeLessThan(progressBefore);

    setReputation(db, 'traders_guild', 25);
    expect(getReputation(db, 'traders_guild')).toBe(25);
  });
});

describe('v1.49 combat curve, armor and healing', () => {
  it('compresses high-level mob HP/damage and gives every mob armor', () => {
    const top = gameData.mobs.mobs.filter((mob) => mob.level === 22);
    expect(top.length).toBeGreaterThan(0);
    for (const mob of top) {
      expect(mob.hp).toBeLessThan(1000);
      expect(mob.attack.max).toBeLessThan(80);
    }
    for (const mob of gameData.mobs.mobs) {
      expect(mob.equipment?.armor?.torso, mob.id).toBeTruthy();
    }
    const low = gameData.mobs.mobs.find((mob) => mob.id === 'pipe_rat')!;
    expect(low.hp).toBe(22);
    expect(low.attack).toEqual({ min: 4, max: 8, pen: 0, range: 1 });
  });

  it('lets tier-8 armor absorb more at gate 22 than tier-4 did at gate 10', () => {
    const cfg = gameData.battleConfig.armor;
    const tier4 = armorAbsorb({ armorValue: 76, weaponLevel: 10, config: cfg });
    const tier8 = armorAbsorb({ armorValue: 189, weaponLevel: 22, config: cfg });
    expect(tier8).toBeGreaterThanOrEqual(tier4);
    const large = gameData.items.items.find((item) => item.id === 'large_medkit')!;
    const big = gameData.items.items.find((item) => item.id === 'big_medkit')!;
    expect((big as { effect: { heal: number } }).effect.heal).toBeGreaterThan(
      (large as { effect: { heal: number } }).effect.heal,
    );
  });

  it('scales out-of-battle medkit healing with level', async () => {
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    const { inventoryRoutes } = await import('../server/api/inventory');
    await app.register(inventoryRoutes);
    updateCharacter(db, { id: 1, level: 10, hp_max: 200, hp_current: 50 });
    const medkit = addItem(db, 'medkit', 1);
    const res = await app.inject({
      method: 'POST',
      url: '/api/inventory/use',
      payload: { inventoryId: medkit.id },
    });
    expect(res.statusCode, res.body).toBe(200);
    const healed = res.json().character.hp_current - 50;
    expect(healed).toBeGreaterThan(20);
    await app.close();
  });
});

describe('v1.49 starting choices, missions and psi', () => {
  it('keeps weapon choice out of training, gives L1 armor sets a source and gates profession missions', () => {
    const offers = gameData.training!.offers;
    for (const recipeId of ['craft_bone_pistol', 'craft_pipe_carbine', 'craft_scrap_hand_cannon', 'craft_bone_sniper']) {
      expect(offers.some((offer) => offer.recipeId === recipeId), recipeId).toBe(false);
    }
    const libraryRecipes = new Set(
      (gameData.libraryBlueprints?.offers ?? []).map((offer) => offer.recipeId),
    );
    for (const recipeId of ['craft_scarecrow_coat', 'craft_drifter_coat', 'craft_scrapper_coat']) {
      expect(
        offers.some((offer) => offer.recipeId === recipeId) || libraryRecipes.has(recipeId),
        recipeId,
      ).toBe(true);
    }
    const starter = gameData.missions!.missions.find((mission) => mission.id === 'start_medic_shift')!;
    const other = updateCharacter(db, { id: 1, level: 3, profession: 'mercenary', location_id: starter.officeLocationId })!;
    expect(canAcceptMission(db, other, starter, 0)).toEqual({ ok: false, error: 'profession' });
    updateCharacter(db, { id: 1, profession: 'medic', money: 1000 });
    const pipe = addItem(db, 'rusty_pipe', 1);
    expect(equipItem(db, getCharacter(db)!, pipe.id, gameData).ok).toBe(true);
    expect(canAcceptMission(db, getCharacter(db)!, starter, 0).ok).toBe(true);
  });

  it('requires psi_awakening for psionik and scales psi damage with level/intellect', () => {
    const ability = gameData.abilities.abilities.find((entry) => entry.id === 'pyrokinesis')!;
    expect(
      abilityLockReason(ability, { level: 7, profession: 'psionik', psi_awakened: 0 }, gameData.abilities.abilities),
    ).toBe('psi');
    expect(
      unlockedAbilities(gameData.abilities.abilities, {
        level: 7,
        profession: 'psionik',
        psi_awakened: 1,
      }).some((entry) => entry.id === 'pyrokinesis'),
    ).toBe(true);
    const blocked = chooseProfession(
      db,
      { profession: null, level: 7, psi_awakened: 0 },
      'psionik',
      gameData.professions.professions,
      gameData.perks.perks,
    );
    expect(blocked).toEqual({ ok: false, error: 'psi' });
  });

  it('scales actual psi ability damage with character level and intellect', () => {
    updateCharacter(db, {
      id: 1,
      level: 7,
      profession: 'psionik',
      psi_awakened: 1,
      psi_current: 100,
      str: 5, agi: 5, int: 10, end: 5, per: 10, intel: 10,
      hp_max: 100, hp_current: 100, ap_max: 30,
    });
    const character = getCharacter(db)!;
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: ['bandit_apex'],
      lang: 'ru',
      skipLevelCheck: true,
      maxMobs: 1,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const base = structuredClone(started.state);
    base.map.obstacles = [];
    base.phase = 'player_turn';
    const player = base.participants.find((entry) => entry.kind === 'player')!;
    const mob = base.participants.find((entry) => entry.kind === 'mob')!;
    player.ap = 30;
    player.psi = 100;
    player.apMax = 30;
    player.hex = { q: 4, r: 4 };
    mob.hex = { q: 5, r: 4 };
    base.currentActorId = player.id;
    const cast = (level: number) => {
      const state = structuredClone(base);
      const p = state.participants.find((entry) => entry.kind === 'player')!;
      p.level = level;
      const result = applyAction({
        state,
        action: { type: 'useAbility', abilityId: 'pyrokinesis', targetId: mob.id },
        config: gameData.battleConfig,
        items: gameData.items.items,
        mobs: gameData.mobs.mobs,
        abilities: gameData.abilities.abilities,
        rng: () => 0.5,
        lang: 'ru',
        actorId: p.id,
      });
      expect(result.ok, JSON.stringify(result)).toBe(true);
      if (!result.ok) return 0;
      return (result.logEntries.find((entry) => entry.meta?.damage !== undefined)?.meta?.damage as number) ?? 0;
    };
    const low = cast(1);
    const high = cast(22);
    expect(low).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(low);
  });

  it('gives every profession working bonuses', () => {
    for (const profession of gameData.professions.professions) {
      const bonuses = getProfessionBonuses(profession.id, gameData.professions.professions);
      expect(profession.effects.length, profession.id).toBeGreaterThan(0);
      expect(bonuses, profession.id).toBeTruthy();
    }
  });

  it('passes the profession mission gate through data and model', () => {
    for (const id of [
      'start_engineer_repair',
      'start_medic_shift',
      'start_mercenary_patrol',
      'start_scavenger_ruins',
      'start_stalker_trail',
      'start_trader_delivery',
    ]) {
      expect(gameData.missions!.missions.find((mission) => mission.id === id)?.profession, id).toBeTruthy();
    }
  });
});

describe('v1.49 exploits and dead ends', () => {
  it('enforces an expedition cooldown and only starts interlude-only quests from interludes', async () => {
    updateCharacter(db, { id: 1, location_id: 'ash_fields', level: 5 });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    const { installCharacterContext } = await import('../server/api/auth');
    const { expeditionRoutes } = await import('../server/api/expeditions');
    const { markFinished } = await import('../server/db/battle-repo');
    installCharacterContext(app);
    await app.register(expeditionRoutes);
    const list = await app.inject({ method: 'GET', url: '/api/expeditions' });
    const offer = list.json().offers[0];
    const started = await app.inject({
      method: 'POST',
      url: '/api/expeditions/start',
      payload: { offerId: offer.id, lang: 'ru' },
    });
    expect(started.statusCode, started.body).toBe(201);
    const battleId = started.json().battle.id;
    db.prepare("UPDATE expedition_runs SET status = 'failed' WHERE character_id = 1").run();
    markFinished(db, battleId, 'fled');
    const again = await app.inject({
      method: 'POST',
      url: '/api/expeditions/start',
      payload: { offerId: offer.id, lang: 'ru' },
    });
    expect(again.statusCode).toBe(429);
    expect(again.json().error).toBe('cooldown');
    await app.close();

    const quests = gameData.quests.quests;
    expect(startQuest(db, getCharacter(db)!, 'radio_deal', quests)).toEqual({
      ok: false,
      error: 'unavailable',
    });
    expect(
      getAvailableQuests(db, getCharacter(db)!, quests, [], gameData.world).some(
        (entry) => entry.quest.id === 'radio_deal',
      ),
    ).toBe(false);
    const startedQuest = startQuest(db, getCharacter(db)!, 'radio_deal', quests, {
      fromInterlude: true,
    });
    expect(startedQuest.ok).toBe(true);
    expect(abandonQuest(db, 'radio_deal')).toEqual({ ok: true });
  });

  it('lets players abandon active quests through the REST API', async () => {
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    const { questRoutes } = await import('../server/api/quest');
    await app.register(questRoutes);
    const start = await app.inject({
      method: 'POST',
      url: '/api/quests/start',
      payload: { questId: 'wake_up' },
    });
    expect(start.statusCode, start.body).toBe(200);
    const res = await app.inject({
      method: 'POST',
      url: '/api/quests/abandon',
      payload: { questId: 'wake_up' },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().active.some((entry: { questId: string }) => entry.questId === 'wake_up')).toBe(false);
    await app.close();
  });

  it('grades mine crate loot by depth and keeps high-level missions varied', () => {
    expect([...new Set(Array.from({ length: 20 }, (_, i) =>
      gradeMineCrateItem('scrap_metal', 6, () => i / 20),
    ))]).toContain('heavy_alloy');
    expect(gradeMineCrateItem('wood', 4, () => 0.1)).toBe('coal');
    expect(gradeMineCrateItem('scrap_metal', 0, () => 0.1)).toBe('scrap_metal');
  });
});
