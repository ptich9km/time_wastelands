// Battle REST API — start, read, highlights, actions and stage 6a sync.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { battleHighlight } from '../game/battle/engine';
import { ActionSchema, BattlePlanSchema, type Action } from '../game/battle/actions';
import { getBattle, getActiveBattleForCharacter, getActiveBattleForParticipant, updateBattleState } from '../db/battle-repo';
import {
  abandonBattle,
  getBattleRewards,
  processBattleAction,
  startBattle,
} from '../game/battle/service';
import {
  closeBattleRoom,
  broadcastToRoom,
  runPvpTimeout,
  schedulePvpTimer,
} from '../ws/battle';
import { isBattleParticipant } from '../game/battle/access';
import type { BattleRewards } from '../game/battle/sync';
import type { BattleLogEntry, BattleState } from '../game/battle/state';
import { countAccounts } from '../auth/accounts';
import type { Lang } from '../i18n';
import { t } from '../i18n';
import { buildPlayerParticipant } from '../game/battle/start';
import { getCharacterProfessionBonuses } from '../game/entities/profession';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getActiveMissionRun } from '../game/entities/mission';
import { runWithCharacter } from '../db/context';
import { isSafeZoneLocation } from '../game/world/safe-zone';
import { isPvpDeadlineDue, stampPvpDeadline } from '../game/battle/pvp-timer';

// v0.5: the Arena is the only manual battle start. It is a repeatable training
// fight available in every city: the `arena_trial` quest is the first-time
// reward, not a gate. The player still needs an equipped weapon and the 30 s
// cooldown applies. Legacy (no-account) mode keeps the old dev route.
const ARENA_MOB_ID = 'pipe_rat';

function resolveLang(query: unknown, body?: unknown): Lang {
  const fromBody = (body as { lang?: unknown } | undefined)?.lang;
  const fromQuery = (query as { lang?: unknown } | undefined)?.lang;
  const lang = fromBody ?? fromQuery;
  return lang === 'en' ? 'en' : 'ru';
}

function expirePvpIfDue(
  app: FastifyInstance,
  state: BattleState,
  lang: Lang,
): BattleState {
  if (!isPvpDeadlineDue(state)) return state;
  const result = runPvpTimeout(app, state.id, lang);
  return result?.state ?? getBattle(app.db, state.id) ?? state;
}

export async function battleRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/battle/start',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) {
        return reply.status(404).send({ error: 'no_character' });
      }
      // An enlistment-office operation owns the character until it is finished
      // or aborted; do not let an Arena/legacy start open a second battle.
      if (getActiveMissionRun(app.db)) {
        return reply.status(400).send({ error: 'active_mission_run' });
      }
      const body = (req.body ?? {}) as { mobIds?: unknown; isElite?: unknown; isGolden?: unknown };
      const mobIds = Array.isArray(body.mobIds)
        ? body.mobIds.filter((m): m is string => typeof m === 'string')
        : [];
      // Stage 7: optional elite flags from rollEncounter; absent = all normal.
      const maxMobs = app.gameData.serverConfig?.load.maxMobs ?? 3;
      if (mobIds.length < 1 || mobIds.length > maxMobs) {
        return reply.status(400).send({ error: 'invalid_mob_ids' });
      }
      const isElite = Array.isArray(body.isElite) ? body.isElite.map(Boolean) : [];
      const isGolden = Array.isArray(body.isGolden) ? body.isGolden.map(Boolean) : [];

      // v0.5: account saves get the real Arena rules. The zero-account legacy
      // mode stays permissive so the pre-v0.4 test/dev fixtures keep working.
      const accountMode = countAccounts(app.db) > 0;
      if (accountMode) {
        if (
          mobIds.length !== 1 ||
          mobIds[0] !== ARENA_MOB_ID ||
          isElite.some(Boolean) ||
          isGolden.some(Boolean)
        ) {
          return reply.status(400).send({ error: 'invalid_arena_mob' });
        }
        // v0.26: every city has an arena; the training rat is the same
        // everywhere, so the fight stays safe for a level-1 character.
        const arenaLocation = app.gameData.world.locations.find(
          (loc) => loc.id === character.location_id,
        );
        if (!arenaLocation || arenaLocation.type !== 'city') {
          return reply.status(400).send({ error: 'not_in_arena' });
        }
        if (getActiveBattleForParticipant(app.db, character.id)) {
          return reply.status(409).send({ error: 'battle_already_active' });
        }
        const cooldownKey = `arena_last_start_at:${character.id}`;
        const lastStart = app.db
          .prepare('SELECT value FROM meta WHERE key = ?')
          .get(cooldownKey) as { value: string } | undefined;
        const elapsed = lastStart ? Date.now() - Date.parse(lastStart.value) : Infinity;
        const cooldownMs = (app.gameData.serverConfig?.load.arenaCooldownSeconds ?? 30) * 1000;
        if (cooldownMs > 0 && Number.isFinite(elapsed) && elapsed < cooldownMs) {
          return reply.status(400).send({ error: 'arena_cooldown' });
        }
      }

      const result = startBattle({
        db: app.db,
        gameData: app.gameData,
        character,
        mobIds,
        lang: resolveLang(req.query),
        isElite,
        // v0.4: dev endpoint parity with the elite flags.
        isGolden,
        requireWeapon: accountMode,
        mapSize: { width: 16, height: 8 },
      });
      if (!result.ok) {
        const status = result.error === 'battle_already_active' ? 409 : 400;
        return reply.status(status).send({ error: result.error });
      }
      if (accountMode) {
        app.db
          .prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)')
          .run(`arena_last_start_at:${character.id}`, new Date().toISOString());
      }
      return reply.status(201).send({ battleId: result.state.id, state: result.state });
    },
  );

  app.get<{ Params: { id: string } }>('/api/battle/active', async (_req, reply) => {
    const character = getCharacter(app.db);
    let state = character
      ? getActiveBattleForParticipant(app.db, character.id)
      : getActiveBattleForCharacter(app.db);
    if (!state) {
      return reply.status(404).send({ error: 'no_active_battle' });
    }
    if (state.status === 'active') state = expirePvpIfDue(app, state, 'ru');
    return { state };
  });

  app.get<{ Params: { id: string } }>('/api/battle/:id', async (req, reply) => {
    let state = getBattle(app.db, req.params.id);
    if (!state) {
      return reply.status(404).send({ error: 'battle_not_found' });
    }
    const character = getCharacter(app.db);
    const accountMode = countAccounts(app.db) > 0;
    if (accountMode && (!character || !isBattleParticipant(state, character.id))) {
      return reply.status(403).send({ error: 'forbidden_battle' });
    }
    if (state.status === 'active') state = expirePvpIfDue(app, state, resolveLang(req.query));
    if (state.status !== 'active') {
      return {
        state,
        rewards: getBattleRewards(app.db, state.id, character?.id),
      };
    }
    return { state };
  });

  // Stage 5d-fix: leaving the battle screen must not leave a dangling active
  // battle behind. This only closes the session — HP/XP/loot/inventory stay
  // untouched (the fight is simply abandoned, not won or lost).
  app.post<{
    Params: { id: string };
    Querystring: { lang?: string };
  }>('/api/battle/:id/abandon', async (req, reply) => {
    const state = getBattle(app.db, req.params.id);
    if (!state) {
      return reply.status(404).send({ error: 'battle_not_found' });
    }
    if (state.status !== 'active') {
      return reply.status(400).send({ error: 'battle_finished' });
    }
    const character = getCharacter(app.db);
    const accountMode = countAccounts(app.db) > 0;
    if (accountMode && (!character || !isBattleParticipant(state, character.id))) {
      return reply.status(403).send({ error: 'forbidden_battle' });
    }
    if (
      character &&
      state.context.hostCharacterId !== undefined &&
      character.id !== state.context.hostCharacterId
    ) {
      return reply.status(403).send({ error: 'not_host' });
    }

    const lang = resolveLang(req.query);
    // v1.31: a host leaving a co-op battle hands the host role to a living
    // ally instead of ending the fight for everyone; NPCs and the remaining
    // players continue. Solo battles still use the normal abandon flow.
    const hostParticipant =
      state.participants.find((entry) => entry.kind === 'player' && entry.id === 'player') ??
      state.participants.find(
        (entry) => entry.kind === 'player' && entry.refId === String(character?.id ?? 0),
      );
    const remainingAllies = state.participants.filter(
      (entry) =>
        entry.kind === 'player' &&
        entry.hp > 0 &&
        entry.id !== hostParticipant?.id &&
        (entry.side ?? 'player') !== 'enemy',
    );
    if (character && hostParticipant && remainingAllies.length > 0) {
      const previousTimer = {
        round: state.round,
        roundDeadlineAt: state.roundDeadlineAt,
      };
      const order = state.turnOrder;
      const replacement =
        remainingAllies.find((entry) => entry.id === state.currentActorId) ??
        [...remainingAllies].sort(
          (a, b) => order.indexOf(a.id) - order.indexOf(b.id),
        )[0]!;
      const replacementCharacterId = Number(replacement.refId);
      const now = new Date().toISOString();
      const logEntry: BattleLogEntry = {
        round: state.round,
        actor: 'system',
        type: 'info',
        text: t('battle.log.leave', lang, { name: character.name }),
        createdAt: now,
      };
      let nextState: BattleState = {
        ...state,
        participants: state.participants.filter(
          (entry) => entry.id !== hostParticipant.id,
        ),
        turnOrder: state.turnOrder.filter((id) => id !== hostParticipant.id),
        context: {
          ...state.context,
          ...(Number.isInteger(replacementCharacterId) && replacementCharacterId > 0
            ? { hostCharacterId: replacementCharacterId }
            : {}),
        },
        log: [...state.log, logEntry],
        updatedAt: now,
      };
      if (nextState.currentActorId === hostParticipant.id) {
        nextState = {
          ...nextState,
          currentActorId: replacement.id,
          phase: 'player_turn',
        };
      }
      nextState = stampPvpDeadline(previousTimer, nextState);
      updateBattleState(app.db, nextState);
      broadcastToRoom(state.id, {
        type: 'update',
        state: nextState,
        logEntries: [logEntry],
      });
      schedulePvpTimer(app, state.id, lang);
      return { ok: true, left: true, state: nextState };
    }

    const { state: newState, rewards, rewardsByCharacterId } = abandonBattle({
      db: app.db,
      gameData: app.gameData,
      state,
      lang,
    });
    closeBattleRoom(state.id, newState, rewardsByCharacterId);
    return { state: newState, rewards };
  });

  app.post<{
    Params: { id: string };
    Body: unknown;
    Querystring: { lang?: string };
  }>('/api/battle/:id/join', async (req, reply) => {
    let state = getBattle(app.db, req.params.id);
    if (!state) return reply.status(404).send({ error: 'battle_not_found' });
    if (state.status !== 'active') return reply.status(409).send({ error: 'battle_finished' });
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    if (getActiveMissionRun(app.db)) {
      return reply.status(400).send({ error: 'active_mission_run' });
    }
    if (character.location_id !== state.context.locationId) {
      return reply.status(400).send({ error: 'not_in_location' });
    }
    if (
      isSafeZoneLocation(app.gameData, state.context.locationId) &&
      // v1.72: a city siege is the sanctioned fight in a safe zone. A second
      // player may join either side while the city is under siege.
      state.context.siegeRunId === undefined
    ) {
      return reply.status(400).send({ error: 'safe_zone' });
    }
    const existing = state.participants.find(
      (participant) =>
        participant.kind === 'player' && participant.refId === String(character.id),
    );
    if (existing) return reply.status(409).send({ error: 'already_in_battle' });
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(409).send({ error: 'battle_already_active' });
    }
    const previousTimer = {
      round: state.round,
      roundDeadlineAt: state.roundDeadlineAt,
    };
    const body = (req.body ?? {}) as { side?: unknown; lang?: unknown };
    const side = body.side === 'enemy' ? 'enemy' : body.side === 'ally' ? 'ally' : null;
    if (!side) return reply.status(400).send({ error: 'invalid_side' });

    const occupied = new Set(
      state.participants
        .filter((participant) => participant.hp > 0)
        .map((participant) => `${participant.hex.q},${participant.hex.r}`),
    );
    const preferred = side === 'ally'
      ? [{ q: 3, r: 4 }, { q: 3, r: 3 }, { q: 3, r: 5 }, { q: 2, r: 4 }, { q: 4, r: 5 }]
      : [{ q: 11, r: 4 }, { q: 12, r: 4 }, { q: 11, r: 3 }, { q: 12, r: 3 }, { q: 10, r: 2 }];
    const blocked = new Set(
      state.map.obstacles
        .filter((obstacle) => obstacle.blocksMove)
        .map((obstacle) => `${obstacle.hex.q},${obstacle.hex.r}`),
    );
    let hex = preferred.find((entry) => !occupied.has(`${entry.q},${entry.r}`) && !blocked.has(`${entry.q},${entry.r}`));
    if (!hex) {
      for (let q = 0; q < state.map.width && !hex; q += 1) {
        for (let r = 0; r < state.map.height && !hex; r += 1) {
          if (!occupied.has(`${q},${r}`) && !blocked.has(`${q},${r}`)) hex = { q, r };
        }
      }
    }
    if (!hex) return reply.status(409).send({ error: 'battle_full' });

    const participant = buildPlayerParticipant(
      app.db,
      character,
      app.gameData.items.items,
      {
        id: `player_${character.id}`,
        side: side === 'ally' ? 'player' : 'enemy',
        hex,
        carryCapacityMult: getCharacterProfessionBonuses(
          app.db,
          app.gameData.professions.professions,
        ).carryCapacityMult,
        armorBonusFlat:
          getCharacterPerkBonuses(app.db, app.gameData.perks.perks).armorBonusFlat +
          getCharacterProfessionBonuses(
            app.db,
            app.gameData.professions.professions,
          ).armorBonusFlat,
        config: app.gameData.battleConfig,
      },
      app.gameData.armorSets,
    );
    // Until the battle socket opens the new participant is treated as offline;
    // a reconnect clears this timestamp in the battle WS handler.
    participant.disconnectedAt = new Date().toISOString();
    const firstMob = state.turnOrder.findIndex((id) => {
      const entry = state?.participants.find((p) => p.id === id);
      return entry?.kind === 'mob';
    });
    state.participants.push(participant);
    state.turnOrder.splice(firstMob < 0 ? state.turnOrder.length : firstMob, 0, participant.id);
    state.context.mode =
      side === 'enemy'
        ? 'pvp'
        : state.context.mode === 'pvp'
          ? 'pvp'
          : 'coop';
    const lang = resolveLang(req.query, body);
    const now = new Date().toISOString();
    const logEntry = {
      round: state.round,
      actor: 'system' as const,
      type: 'info' as const,
      text: t(
        side === 'ally' ? 'battle.log.join_ally' : 'battle.log.join_enemy',
        lang,
        { name: character.name },
      ),
      createdAt: now,
    };
    state.log.push(logEntry);
    state.updatedAt = now;
    state = stampPvpDeadline(previousTimer, state);
    updateBattleState(app.db, state);
    broadcastToRoom(state.id, { type: 'update', state, logEntries: [logEntry] });
    schedulePvpTimer(app, state.id, lang);
    return { ok: true, state };
  });

  app.post<{
    Params: { id: string };
    Querystring: { lang?: string };
  }>('/api/battle/:id/leave', async (req, reply) => {
    let state = getBattle(app.db, req.params.id);
    if (!state) return reply.status(404).send({ error: 'battle_not_found' });
    if (state.status !== 'active') return reply.status(409).send({ error: 'battle_finished' });
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const participant = state.participants.find(
      (entry) => entry.kind === 'player' && entry.refId === String(character.id),
    );
    if (!participant) return reply.status(404).send({ error: 'not_in_battle' });
    if (
      participant.id === 'player' ||
      (state.context.hostCharacterId !== undefined &&
        character.id === state.context.hostCharacterId)
    ) {
      return reply.status(400).send({ error: 'host_must_abandon' });
    }
    const previousTimer = {
      round: state.round,
      roundDeadlineAt: state.roundDeadlineAt,
    };

    state.participants = state.participants.filter((entry) => entry.id !== participant.id);
    state.turnOrder = state.turnOrder.filter((id) => id !== participant.id);
    if (state.currentActorId === participant.id) {
      const next = state.participants.find(
        (entry) => entry.kind === 'player' && entry.hp > 0,
      );
      state.currentActorId = next?.id ?? 'player';
      state.phase = 'player_turn';
    }
    const lang = resolveLang(req.query);
    const now = new Date().toISOString();
    const logEntry = {
      round: state.round,
      actor: 'system' as const,
      type: 'info' as const,
      text: t('battle.log.leave', lang, { name: character.name }),
      createdAt: now,
    };
    state.log.push(logEntry);
    state.updatedAt = now;
    state = stampPvpDeadline(previousTimer, state);
    updateBattleState(app.db, state);
    broadcastToRoom(state.id, { type: 'update', state, logEntries: [logEntry] });
    schedulePvpTimer(app, state.id, lang);
    return { ok: true, state };
  });

  app.post<{
    Params: { id: string };
    Querystring: { lang?: string };
  }>('/api/battle/:id/timeout', async (req, reply) => {
    const state = getBattle(app.db, req.params.id);
    if (!state) return reply.status(404).send({ error: 'battle_not_found' });
    if (state.status !== 'active') {
      return reply.status(409).send({ error: 'battle_finished' });
    }
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    if (countAccounts(app.db) > 0 && !isBattleParticipant(state, character.id)) {
      return reply.status(403).send({ error: 'forbidden_battle' });
    }
    const lang = resolveLang(req.query);
    if (!isPvpDeadlineDue(state)) {
      return reply.status(200).send({ ok: false, error: 'not_due', state });
    }
    const result = runPvpTimeout(app, state.id, lang);
    if (!result) {
      return reply.status(200).send({ ok: false, error: 'not_due', state });
    }
    return reply.status(200).send({
      ok: true,
      state: result.state,
      logEntries: result.logEntries,
    });
  });

  app.post<{
    Params: { id: string };
    Body: unknown;
    Querystring: { lang?: string };
  }>('/api/battle/:id/skip', async (req, reply) => {
    const state = getBattle(app.db, req.params.id);
    if (!state) return reply.status(404).send({ error: 'battle_not_found' });
    if (state.status !== 'active') return reply.status(409).send({ error: 'battle_finished' });
    const host = getCharacter(app.db);
    if (!host) return reply.status(404).send({ error: 'no_character' });
    const hostParticipant = state.participants.find(
      (entry) => entry.kind === 'player' && entry.refId === String(host.id),
    );
    if (!hostParticipant || hostParticipant.id !== 'player') {
      return reply.status(403).send({ error: 'not_host' });
    }
    const body = (req.body ?? {}) as { participantId?: unknown; actorId?: unknown };
    const requested =
      typeof body.participantId === 'string'
        ? body.participantId
        : typeof body.actorId === 'string'
          ? body.actorId
          : '';
    if (!requested) return reply.status(400).send({ error: 'invalid_target' });
    const target = state.participants.find(
      (entry) => entry.kind === 'player' && entry.id === requested,
    );
    if (!target || target.id === hostParticipant.id) {
      return reply.status(400).send({ error: 'invalid_target' });
    }
    if (state.currentActorId !== target.id) {
      return reply.status(400).send({ error: 'not_current_actor' });
    }
    if (!target.disconnectedAt) {
      return reply.status(400).send({ error: 'not_disconnected' });
    }
    const elapsed = Date.now() - Date.parse(target.disconnectedAt);
    const skipMs = (app.gameData.serverConfig?.load.disconnectedSkipSeconds ?? 30) * 1000;
    if (!Number.isFinite(elapsed) || elapsed < skipMs) {
      return reply.status(400).send({ error: 'skip_too_early' });
    }
    const characterId = Number(target.refId);
    if (!Number.isInteger(characterId) || characterId <= 0) {
      return reply.status(400).send({ error: 'invalid_target' });
    }

    const lang = resolveLang(req.query);
    const outcome = runWithCharacter(characterId, () =>
      processBattleAction({
        db: app.db,
        gameData: app.gameData,
        state,
        action: { type: 'endTurn' },
        lang,
      }),
    );
    if (!outcome.ok) {
      return reply.status(400).send({ error: outcome.error });
    }
    broadcastToRoom(state.id, {
      type: 'update',
      state: outcome.state,
      logEntries: outcome.logEntries,
    });
    if (outcome.state.status !== 'active') {
      closeBattleRoom(state.id, outcome.state, outcome.rewardsByCharacterId);
    }
    return {
      ok: true,
      state: outcome.state,
      logEntries: outcome.logEntries,
      rewards: outcome.rewardsByCharacterId?.[String(host.id)],
    };
  });

  app.get<{
    Params: { id: string };
    Querystring: { action?: string; itemId?: string };
  }>('/api/battle/:id/highlight', async (req, reply) => {
    const state = getBattle(app.db, req.params.id);
    if (!state) {
      return reply.status(404).send({ error: 'battle_not_found' });
    }
    const raw = req.query.action;
    const action =
      raw === 'shoot' || raw === 'throw' || raw === 'flare' ? raw : 'move';
    const character = getCharacter(app.db);
    const accountMode = countAccounts(app.db) > 0;
    if (accountMode && (!character || !isBattleParticipant(state, character.id))) {
      return reply.status(403).send({ error: 'forbidden_battle' });
    }
    const actor = character
      ? state.participants.find(
          (participant) =>
            participant.kind === 'player' && participant.refId === String(character.id),
        )
      : undefined;
    const result = battleHighlight({
      state,
      action,
      config: app.gameData.battleConfig,
      items: app.gameData.items.items,
      itemId: req.query.itemId,
      actorId: actor?.id,
      playerBonuses: getCharacterPerkBonuses(
        app.db,
        app.gameData.perks?.perks ?? [],
      ),
    });
    return result;
  });

  app.post<{
    Params: { id: string };
    Body: unknown;
    Querystring: { lang?: string };
  }>('/api/battle/:id/actions', async (req, reply) => {
    const state = getBattle(app.db, req.params.id);
    if (!state) return reply.status(404).send({ error: 'battle_not_found' });
    if (state.status !== 'active') {
      return reply.status(409).send({ ok: false, error: 'battle_finished' });
    }
    if (state.phase === 'enemy_turn') {
      return reply.status(400).send({ ok: false, error: 'not_your_turn' });
    }
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    if (countAccounts(app.db) > 0 && !isBattleParticipant(state, character.id)) {
      return reply.status(403).send({ error: 'forbidden_battle' });
    }
    if (isPvpDeadlineDue(state)) {
      const expired = runPvpTimeout(app, state.id, resolveLang(req.query, req.body));
      return reply.status(409).send({
        ok: false,
        error: 'round_timeout',
        state: expired?.state ?? getBattle(app.db, state.id) ?? state,
      });
    }

    const body = (req.body ?? {}) as { actions?: unknown; lang?: unknown };
    const parsed = BattlePlanSchema.safeParse({ actions: body.actions });
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ ok: false, error: 'invalid_action', issues: parsed.error.issues });
    }
    const actions: Action[] = parsed.data.actions;
    const lang = resolveLang(req.query, body);
    // Ending the turn resolves the enemy turn immediately, so nothing may be
    // planned after it. The client keeps the button last; this is the guard.
    const endTurnIndex = actions.findIndex((action) => action.type === 'endTurn');
    if (endTurnIndex !== -1 && endTurnIndex !== actions.length - 1) {
      return reply.status(400).send({ ok: false, error: 'end_turn_not_last' });
    }

    let current = state;
    const results: Array<{ index: number; type: string }> = [];
    const logEntries: BattleLogEntry[] = [];
    let rewards: BattleRewards | undefined;
    let rewardsByCharacterId: Record<string, BattleRewards> | undefined;

    for (let index = 0; index < actions.length; index += 1) {
      const action = actions[index];
      const result = processBattleAction({
        db: app.db,
        gameData: app.gameData,
        state: current,
        action,
        lang,
      });
      if (!result.ok) {
        // Keep the partial state: the plan stops at the first invalid step and
        // the client shows what actually happened before the error.
        return reply.status(400).send({
          ok: false,
          index,
          error: result.error,
          message: result.message,
          state: current,
          results,
          logEntries,
        });
      }
      current = result.state;
      logEntries.push(...result.logEntries);
      results.push({ index, type: action.type });
      rewards = result.rewards;
      rewardsByCharacterId = result.rewardsByCharacterId;
      if (current.status !== 'active') break;
    }

    if (current.status !== 'active') {
      closeBattleRoom(current.id, current, rewardsByCharacterId);
    } else {
      broadcastToRoom(current.id, {
        type: 'update',
        state: current,
        logEntries,
      });
      schedulePvpTimer(app, current.id, lang);
    }
    return {
      ok: true,
      state: current,
      results,
      logEntries,
      rewards,
    };
  });

  app.post<{
    Params: { id: string };
    Body: unknown;
    Querystring: { lang?: string };
  }>('/api/battle/:id/action', async (req, reply) => {
    const state = getBattle(app.db, req.params.id);
    if (!state) {
      return reply.status(404).send({ error: 'battle_not_found' });
    }
    if (state.status !== 'active') {
      return reply.status(409).send({ ok: false, error: 'battle_finished' });
    }
    if (state.phase === 'enemy_turn') {
      return reply.status(400).send({ ok: false, error: 'not_your_turn' });
    }
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    if (countAccounts(app.db) > 0 && !isBattleParticipant(state, character.id)) {
      return reply.status(403).send({ error: 'forbidden_battle' });
    }
    if (isPvpDeadlineDue(state)) {
      const expired = runPvpTimeout(app, state.id, resolveLang(req.query, req.body));
      return reply.status(409).send({
        ok: false,
        error: 'round_timeout',
        state: expired?.state ?? getBattle(app.db, state.id) ?? state,
      });
    }

    const body = (req.body ?? {}) as { action?: unknown; lang?: unknown };
    const parsed = ActionSchema.safeParse(body.action);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ ok: false, error: 'invalid_action', issues: parsed.error.issues });
    }
    const action: Action = parsed.data;
    const lang = resolveLang(req.query, body);

    const result = processBattleAction({
      db: app.db,
      gameData: app.gameData,
      state,
      action,
      lang,
    });
    if (!result.ok) {
      const status = result.error === 'battle_finished' ? 409 : 400;
      return reply.status(status).send({ ok: false, error: result.error, message: result.message });
    }

    if (result.state.status !== 'active') {
      closeBattleRoom(state.id, result.state, result.rewards);
    } else {
      schedulePvpTimer(app, state.id, lang);
    }
    return { ok: true, state: result.state, logEntries: result.logEntries, rewards: result.rewards };
  });
}
