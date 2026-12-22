// Stage 2: character REST API. Only `name` is accepted from the client — stats are fixed server-side.

import type { FastifyInstance } from 'fastify';
import {
  START_STATS,
  calcApMax,
  calcHpMax,
  createCharacter,
  getCharacter,
  recalcDerivedStats,
  STAT_MAX,
  type StatKey,
} from '../game/entities/character';
import { listCharacters, updateCharacter } from '../db/character-repo';
import { getSkillsView, getAllSkills } from '../game/entities/skills';
import { getActiveRun } from '../game/entities/dungeon';
import { getActiveMissionRun } from '../game/entities/mission';
import { getCharacterProfessionBonuses } from '../game/entities/profession';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { psiMaxFor } from '../game/entities/psi';
import { syncMilitaryRanks } from '../game/entities/military';
import { getArmorSetBonuses, resolveArmorClass } from '../game/entities/armor-set';
import { getProfessionRankView } from '../game/entities/profession-rank';
import { getEquipped } from '../db/inventory-repo';
import { getActiveBattleForParticipant } from '../db/battle-repo';
import { getCharacterStatsView } from '../game/entities/character-stats';
import { applyOnlineRegen } from '../game/entities/regeneration';
import {
  collectTerritoryIncome,
  takeTerritoryNotice,
} from '../game/world/territory';
import { getRadiationProtection } from '../game/entities/radiation';
import { xpToNextLevel } from '../game/battle/formulas';
import { respecCharacter, respecCost, type RespecMode } from '../game/entities/respec';

const REST_COOLDOWN_MS = 5 * 60 * 1000;

function isCity(app: FastifyInstance, locationId: string): boolean {
  return app.gameData.world.locations.some((loc) => loc.id === locationId && loc.type === 'city');
}

function cooldownRemainingSec(lastRestAt: string | null, now: number): number {
  if (!lastRestAt) return 0;
  const elapsed = now - Date.parse(lastRestAt);
  if (!Number.isFinite(elapsed) || elapsed >= REST_COOLDOWN_MS) return 0;
  return Math.ceil((REST_COOLDOWN_MS - elapsed) / 1000);
}

export async function characterRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/character', async (_req, reply) => {
    const military = syncMilitaryRanks(
      app.db,
      app.gameData.militaryRanks?.ranks ?? [],
    );
    const stored = getCharacter(app.db);
    if (!stored) {
      return reply.status(404).send({ error: 'no_character' });
    }
    // v0.10: the online client polls this endpoint once a minute; the tick is
    // gated server-side, so a poll storm cannot stack healing.
    // v0.11: the same pulse applies that location's radiation damage.
    const location = app.gameData.world.locations.find(
      (loc) => loc.id === stored.location_id,
    );
    const radiationProtection = getRadiationProtection(
      app.db,
      app.gameData.items?.items ?? [],
      app.gameData.perks?.perks ?? [],
    );
    const setBonuses = getArmorSetBonuses(
      app.db,
      app.gameData.armorSets,
    );
    const regenResult = applyOnlineRegen(
      app.db,
      stored,
      app.gameData.perks?.perks ?? [],
      Date.now(),
      {
        radiation: location?.radiation,
        radiationProtection,
        psiMaxFlat: setBonuses.psiMaxFlat,
      },
    );
    // v0.62: captured locations pay lazily while the faction holds them.
    const territoryResult = collectTerritoryIncome({
      db: app.db,
      character: regenResult.character,
      world: app.gameData.world,
    });
    const character = territoryResult.character;
    // v0.2-B3: all 7 skills ride along with the character payload.
    // v0.5-fix: with the battle config loaded each row also carries its
    // resolved level and effect; partial fixtures get the raw rows.
    const battle = app.gameData.battleConfig;
    const professionBonuses = getCharacterProfessionBonuses(
      app.db,
      app.gameData.professions?.professions ?? [],
    );
    const perkBonuses = getCharacterPerkBonuses(
      app.db,
      app.gameData.perks?.perks ?? [],
    );
    // v0.70: active cooked-food buff (one at a time, real-time expiry).
    const statsView = getCharacterStatsView(
      app.db,
      character,
      app.gameData,
      Date.now(),
    );
    const { gear, foodBuff, stats, statBreakdown } = statsView;
    const hpDelta = calcHpMax(stats.end) - calcHpMax(character.end);
    const apDelta = calcApMax(stats.end) - calcApMax(character.end);
    const hpBase = calcHpMax(character.end);
    const apBase = calcApMax(character.end);
    const hpEquipment = calcHpMax(character.end + gear.end) - hpBase;
    const apEquipment = calcApMax(character.end + gear.end) - apBase;
    const hpSet = calcHpMax(character.end + gear.end + (setBonuses.stats.end ?? 0)) -
      calcHpMax(character.end + gear.end);
    const apSet = calcApMax(character.end + gear.end + (setBonuses.stats.end ?? 0)) -
      calcApMax(character.end + gear.end);
    const hpFood = calcHpMax(stats.end) -
      calcHpMax(character.end + gear.end + (setBonuses.stats.end ?? 0));
    const apFood = calcApMax(stats.end) -
      calcApMax(character.end + gear.end + (setBonuses.stats.end ?? 0));
    const hpProfession = professionBonuses.maxHpFlat;
    const apProfession = professionBonuses.apFlat;
    // v0.9: 3/4/5-piece tiers add flat HP/AP on top of the END-derived delta;
    // v0.70 food adds its own END-derived and flat components.
    const hpTotal = character.hp_max + hpDelta + setBonuses.hpFlat + foodBuff.hpFlat;
    const apTotal = character.ap_max + apDelta + setBonuses.apFlat + foodBuff.apFlat;
    const levelTable = app.gameData.levelTable;
    const maxLevel = levelTable
      ? Math.max(...levelTable.levels.map((row) => row.level))
      : 10;
    const xpNext = character.level < maxLevel && battle
      ? xpToNextLevel({
          level: character.level,
          config: battle.xp,
          levelTable,
        })
      : null;
    return {
      character: {
        ...character,
        ...stats,
        xpNext,
        maxLevel,
        hp_max: character.hp_max + hpDelta + setBonuses.hpFlat + foodBuff.hpFlat,
        hp_current: Math.min(
          character.hp_current + Math.max(0, hpDelta + setBonuses.hpFlat + foodBuff.hpFlat),
          character.hp_max + hpDelta + setBonuses.hpFlat + foodBuff.hpFlat,
        ),
        ap_max: character.ap_max + apDelta + setBonuses.apFlat + foodBuff.apFlat,
        psi_max: psiMaxFor(character, setBonuses.psiMaxFlat),
        setBonuses,
        statBreakdown,
        hpBreakdown: {
          base: hpBase,
          equipment: hpEquipment,
          perk: character.hp_max - hpBase - hpProfession,
          profession: hpProfession,
          set: hpSet + setBonuses.hpFlat,
          food: hpFood + foodBuff.hpFlat,
          total: hpTotal,
        },
        apBreakdown: {
          base: apBase,
          equipment: apEquipment,
          perk: character.ap_max - apBase - apProfession,
          profession: apProfession,
          set: apSet + setBonuses.apFlat,
          food: apFood + foodBuff.apFlat,
          total: apTotal,
        },
        professionBonuses: {
          armorBonusFlat: professionBonuses.armorBonusFlat,
          carryCapacityMult: professionBonuses.carryCapacityMult,
          healMult: professionBonuses.healMult,
          damageMult: professionBonuses.damageMult,
          hitBonusFlat: professionBonuses.hitBonusFlat,
          apFlat: professionBonuses.apFlat,
          maxHpFlat: professionBonuses.maxHpFlat,
          psiDamageMult: professionBonuses.psiDamageMult,
        },
        armorBreakdown: {
          setFlat: setBonuses.armorFlat ?? 0,
          perkFlat: perkBonuses.armorBonusFlat,
          professionFlat: professionBonuses.armorBonusFlat,
          totalFlat:
            (setBonuses.armorFlat ?? 0) +
            perkBonuses.armorBonusFlat +
            professionBonuses.armorBonusFlat,
        },
        armorClass:
          resolveArmorClass(
            getEquipped(app.db),
            app.gameData.items?.items ?? [],
            setBonuses,
          ) ?? undefined,
        territory: {
          ...territoryResult.view,
          notice: takeTerritoryNotice(app.db, character.id),
        },
        regen: {
          perMinute: regenResult.perMinute,
          multiplier: regenResult.multiplier,
          psiRestored: regenResult.psiRestored,
          psiPerMinute: regenResult.psiPerMinute,
          lastAt: character.last_regen_at,
        },
        parental_control: character.parental_control ?? 0,
        difficulty_level: character.difficulty_level,
        radiation: {
          range: regenResult.radiationRange ?? null,
          protection: regenResult.radiationProtection,
          damage: regenResult.radiationDamage,
        },
        military,
        respecCost: respecCost(character.level),
        ...(character.profession
          ? {
              professionRank: getProfessionRankView(
                app.db,
                character.profession,
                app.gameData.professionRanks,
              ),
            }
          : {}),
        skills: battle
          ? getSkillsView(app.db, character.level, battle.skills)
          : getAllSkills(app.db),
        // v0.70: active timed effects for the doll info bar. Omitted when none
        // so old character payload contracts stay unchanged.
        ...(foodBuff.active ? { activeBuffs: [foodBuff.active] } : {}),
      },
    };
  });

  app.post<{ Body: unknown }>('/api/character', async (req, reply) => {
    const body = (req.body ?? {}) as {
      name?: unknown;
      gender?: unknown;
      stats?: unknown;
      portrait?: unknown;
      customPortrait?: unknown;
      newGame?: unknown;
    };
    const accountId = req.account?.id ?? null;
    // Legacy mode keeps the single-slot rule the stage-2 tests pin.
    if (accountId === null && listCharacters(app.db, null).length > 0) {
      return reply.status(409).send({ error: 'character_exists' });
    }
    // Stats, gender and portrait are validated server-side; unknown fields are ignored.
    try {
      const character = createCharacter(app.db, {
        name: body.name,
        startLocationId: app.gameData.world.startLocationId,
        items: app.gameData.items?.items ?? [],
        accountId,
        gender: body.gender,
        stats: body.stats,
        portrait: body.portrait,
        customPortrait: body.customPortrait,
        // Legacy route: keep the old API contract for existing callers and
        // tests; the web client opts into the naked start explicitly.
        newGame: body.newGame === true,
      });
      return reply.status(201).send({ character });
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'invalid_name') {
        return reply.status(400).send({ error: 'invalid_name' });
      }
      if (
        msg === 'invalid_gender' ||
        msg === 'invalid_stats' ||
        msg === 'invalid_portrait' ||
        msg === 'invalid_portrait_image'
      ) {
        return reply.status(400).send({ error: msg });
      }
      if (msg === 'character_exists') {
        return reply.status(409).send({ error: 'character_exists' });
      }
      if (msg === 'character_limit') {
        return reply.status(409).send({ error: 'character_limit' });
      }
      throw err;
    }
  });

  // Out-of-battle recovery (stage 06b-fix). Both actions require a city.
  app.post<{ Body: unknown }>('/api/character/stats', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(400).send({ error: 'active_battle' });
    }
    const body = (req.body ?? {}) as { stat?: unknown; amount?: unknown };
    const stat = typeof body.stat === 'string' ? body.stat : '';
    if (!(stat in START_STATS)) return reply.status(400).send({ error: 'invalid_stat' });
    const amount = body.amount === undefined ? 1 : Number(body.amount);
    if (!Number.isInteger(amount) || amount < 1) {
      return reply.status(400).send({ error: 'invalid_amount' });
    }
    if (character.stat_points < amount) {
      return reply.status(400).send({ error: 'no_stat_points' });
    }
    const key = stat as StatKey;
    if (character[key] + amount > STAT_MAX) {
      return reply.status(400).send({ error: 'stat_cap' });
    }
    const next = { ...character, [key]: character[key] + amount, stat_points: character.stat_points - amount };
    const perkBonuses = getCharacterPerkBonuses(app.db, app.gameData.perks?.perks ?? []);
    const professionBonuses = getCharacterProfessionBonuses(
      app.db,
      app.gameData.professions?.professions ?? [],
    );
    const derived = recalcDerivedStats(next, perkBonuses, professionBonuses);
    const updated = updateCharacter(app.db, {
      id: character.id,
      [key]: next[key],
      stat_points: next.stat_points,
      hp_max: derived.hp_max,
      ap_max: derived.ap_max,
      hp_current: derived.hp_current,
    });
    return { character: updated };
  });

  app.post<{ Body: unknown }>('/api/character/respec', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(400).send({ error: 'active_battle' });
    }
    const body = (req.body ?? {}) as { mode?: unknown };
    const mode = body.mode === 'stats' || body.mode === 'perks' ? (body.mode as RespecMode) : null;
    if (!mode) return reply.status(400).send({ error: 'invalid_mode' });
    const result = respecCharacter(
      app.db,
      mode,
      app.gameData.perks?.perks ?? [],
      app.gameData.professions?.professions ?? [],
    );
    if (!result.ok) return reply.status(400).send({ error: result.error });
    return {
      character: result.result.character,
      cost: result.result.cost,
      refunded: result.result.refunded,
      respecCost: respecCost(character.level),
    };
  });

  app.post('/api/character/rest', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    // v0.2-C2b-fix: recovery is not available inside a dungeon run; a medkit
    // from the inventory still is (POST /api/inventory/use).
    if (getActiveRun(app.db)) {
      return reply.status(400).send({ error: 'active_dungeon_run' });
    }
    if (getActiveMissionRun(app.db)) {
      return reply.status(400).send({ error: 'active_mission_run' });
    }
    if (!isCity(app, character.location_id)) {
      return reply.status(400).send({ error: 'not_in_city' });
    }
    const now = Date.now();
    const remainingSec = cooldownRemainingSec(character.last_rest_at, now);
    if (remainingSec > 0) {
      return reply.status(400).send({ error: 'rest_cooldown', remainingSec });
    }
    // v0.22 fix: set/gear HP is a battle buffer. The persisted hp_max is the
    // DB ceiling, so out-of-battle healing must never write above it.
    const hpMax = character.hp_max;
    if (character.hp_current >= hpMax) {
      return reply.status(400).send({ error: 'full_hp' });
    }
    // v0.3: the medic's heal_mult boosts every healing source, rest included.
    const healMult = getCharacterProfessionBonuses(
      app.db,
      app.gameData.professions?.professions ?? [],
    ).healMult;
    const restored = Math.floor(hpMax * 0.3 * healMult);
    const updated = updateCharacter(app.db, {
      id: character.id,
      hp_current: Math.min(hpMax, character.hp_current + restored),
      last_rest_at: new Date(now).toISOString(),
    });
    return { character: updated };
  });

  app.post('/api/character/heal', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    if (getActiveRun(app.db)) {
      return reply.status(400).send({ error: 'active_dungeon_run' });
    }
    if (getActiveMissionRun(app.db)) {
      return reply.status(400).send({ error: 'active_mission_run' });
    }
    if (!isCity(app, character.location_id)) {
      return reply.status(400).send({ error: 'not_in_city' });
    }
    // v0.22 fix: see /rest above; set/gear HP is battle-only.
    const hpMax = character.hp_max;
    if (character.hp_current >= hpMax) {
      return reply.status(400).send({ error: 'full_hp' });
    }
    const cost = Math.max(5, hpMax - character.hp_current);
    if (character.money < cost) {
      return reply.status(400).send({ error: 'not_enough_money', cost, have: character.money });
    }
    const updated = updateCharacter(app.db, {
      id: character.id,
      hp_current: hpMax,
      money: character.money - cost,
    });
    return { character: updated, cost };
  });

  // v1.x: parental control toggle and difficulty selection
  app.post('/api/character/parental-control', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { parental_control?: number; difficulty_level?: string };
    const { parental_control, difficulty_level } = body;
    if (parental_control !== undefined && typeof parental_control === 'number' && [0, 1].includes(parental_control)) {
      const updated = updateCharacter(app.db, {
        id: character.id,
        parental_control,
      });
      return { character: { ...updated, parental_control } };
    }
    if (difficulty_level !== undefined && typeof difficulty_level === 'string') {
      const updated = updateCharacter(app.db, {
        id: character.id,
        difficulty_level,
      });
      return { character: { ...updated, difficulty_level } };
    }
    return reply.status(400).send({ error: 'invalid_parameters' });
  });

  app.post('/api/character/parental-control/status', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    return {
      parental_control: character.parental_control ?? 0,
      difficulty_level: character.difficulty_level,
    };
  });
}
