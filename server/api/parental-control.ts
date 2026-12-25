import type { FastifyInstance, FastifyRequest } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { grantParentalReward, grantParentalExperience } from '../game/parental-control/reward';
import { activeCharacterId } from '../db/context';
import {
  getSettings,
  setSettings,
  issueChallenge,
  verifyChallenge,
  findPendingChallenge,
  findUnusedPass,
  isPassValid,
  consumePass,
  hasAccountPin,
  setAccountPin,
  verifyAccountPin,
  isValidPinFormat,
  pinLockedFor,
  recordPinFailure,
} from '../game/parental-control/store';
import { isValidDifficulty } from '../game/parental-control/difficulty';
import type { GameType } from '../game/parental-control/generate';

export async function parentalControlRoutes(app: FastifyInstance): Promise<void> {
  const resolveIds = (req: FastifyRequest) => {
    const accountId = req.account?.id ?? null;
    const characterId = req.characterId ?? activeCharacterId(app.db) ?? null;
    return { accountId, characterId };
  };

  app.get('/api/parental-control/status', async (req) => {
    const { accountId, characterId } = resolveIds(req);
    const settings = getSettings(app.db, accountId, characterId);
    // v1.80: the client asks this on boot so a task handed out before a reload
    // (or an earned, unspent pass) is not lost with the page.
    const effectiveAccountId = accountId ?? 0;
    const cid = characterId ?? 0;
    return {
      parental_control: settings.enabled ? 1 : 0,
      difficulty_level: settings.difficulty,
      // v1.74: the settings are PIN-protected once the parent has set one.
      pinSet: accountId ? hasAccountPin(app.db, accountId) : false,
      pending: settings.enabled && characterId
        ? findPendingChallenge(app.db, effectiveAccountId, cid) !== null
        : false,
      pass: settings.enabled && characterId
        ? findUnusedPass(app.db, effectiveAccountId, cid)
        : null,
    };
  });

  // v1.74: PIN check for opening the settings screen. No side effects besides
  // the attempt limiter; the settings screen reuses the entered PIN for saves.
  app.post('/api/parental-control/verify-pin', async (req, reply) => {
    const { accountId } = resolveIds(req);
    if (!accountId) return { ok: true }; // legacy zero-account mode has no PIN
    const body = (req.body ?? {}) as { pin?: unknown };
    if (typeof body.pin !== 'string' || body.pin.length === 0) {
      return reply.status(400).send({ error: 'pc_pin_required' });
    }
    if (pinLockedFor(accountId)) return reply.status(429).send({ error: 'pc_pin_locked' });
    if (!verifyAccountPin(app.db, accountId, body.pin)) {
      recordPinFailure(accountId);
      return reply.status(400).send({ error: 'pc_pin_invalid' });
    }
    return { ok: true };
  });

  // v1.74 PIN rules (account mode):
  // - any effective change while control is on requires the PIN;
  // - enabling from scratch requires setting a new PIN (the parent does this);
  // - accounts migrated with control already on attach a PIN on first change;
  // - the PIN also unlocks rotating to a new PIN (newPin with a valid pin).
  app.post('/api/parental-control/settings', async (req, reply) => {
    const { accountId, characterId } = resolveIds(req);
    const body = (req.body ?? {}) as {
      enabled?: boolean;
      parental_control?: number;
      difficulty?: string;
      difficulty_level?: string;
      pin?: unknown;
      newPin?: unknown;
    };
    const patch: { enabled?: boolean; difficulty?: string } = {};
    if (body.enabled !== undefined) patch.enabled = Boolean(body.enabled);
    if (body.parental_control !== undefined) patch.enabled = body.parental_control === 1;
    if (body.difficulty !== undefined) patch.difficulty = body.difficulty;
    if (body.difficulty_level !== undefined) patch.difficulty = body.difficulty_level;
    if (patch.difficulty !== undefined && !isValidDifficulty(patch.difficulty)) {
      return reply.status(400).send({ error: 'invalid_difficulty' });
    }
    if (typeof body.newPin !== 'undefined' && body.newPin !== null && !isValidPinFormat(body.newPin)) {
      return reply.status(400).send({ error: 'invalid_pin' });
    }

    if (accountId) {
      const current = getSettings(app.db, accountId, null);
      const pinSet = hasAccountPin(app.db, accountId);
      const enabledChange = patch.enabled !== undefined && patch.enabled !== current.enabled;
      const difficultyChange = patch.difficulty !== undefined && patch.difficulty !== current.difficulty;
      const rotatePin = isValidPinFormat(body.newPin);
      const effectiveChange = enabledChange || difficultyChange;

      if (effectiveChange || rotatePin) {
        if (pinSet) {
          if (typeof body.pin !== 'string' || body.pin.length === 0) {
            return reply.status(400).send({ error: 'pc_pin_required' });
          }
          if (pinLockedFor(accountId)) return reply.status(429).send({ error: 'pc_pin_locked' });
          if (!verifyAccountPin(app.db, accountId, body.pin)) {
            recordPinFailure(accountId);
            return reply.status(400).send({ error: 'pc_pin_invalid' });
          }
          if (rotatePin) setAccountPin(app.db, accountId, body.newPin as string);
        } else if (enabledChange || (difficultyChange && current.enabled)) {
          // No PIN yet: enabling or changing settings while the gate is on
          // must attach one, otherwise the first person to touch the settings
          // (the child) could disable or trivialize the gate.
          if (!isValidPinFormat(body.newPin)) {
            return reply.status(400).send({ error: 'pc_pin_required' });
          }
          setAccountPin(app.db, accountId, body.newPin);
        }
      }
    }

    const settings = setSettings(app.db, accountId, characterId, patch);
    return { parental_control: settings.enabled ? 1 : 0, difficulty_level: settings.difficulty };
  });

  // v1.74: the legacy /api/character/parental-control* routes are gone —
  // they duplicated these paths (Fastify FST_ERR_DUPLICATED_ROUTE) and
  // bypassed the account-level PIN protection.

  app.post('/api/parental-control/challenge', async (req, reply) => {
    const { accountId, characterId } = resolveIds(req);
    // Legacy zero-account mode uses the account sentinel 0 (matches the guard).
    const effectiveAccountId = accountId ?? 0;
    if (!characterId) return reply.status(400).send({ error: 'no_character' });
    const settings = getSettings(app.db, accountId, characterId);
    if (!settings.enabled) return reply.status(400).send({ error: 'parental_control_disabled' });
    const body = (req.body ?? {}) as { gameType?: string; game_type?: string };
    const gameType = (body.gameType ?? body.game_type) as GameType | undefined;
    // v1.80: a task that was handed out and never answered stays the same
    // across a reload — otherwise F5 would both erase the obligation and let a
    // child reroll until an easy task appears.
    const pending = findPendingChallenge(app.db, effectiveAccountId, characterId);
    if (pending) return pending;
    const challenge = issueChallenge(app.db, effectiveAccountId, characterId, settings.difficulty, gameType);
    return { token: challenge.token, gameType: challenge.gameType, difficulty: challenge.difficulty, payload: challenge.payload };
  });

  app.post('/api/parental-control/answer', async (req, reply) => {
    const { accountId, characterId } = resolveIds(req);
    const effectiveAccountId = accountId ?? 0;
    if (!characterId) return reply.status(400).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { token: string; answer: unknown };
    if (!body.token) return reply.status(400).send({ error: 'missing_token' });
    const result = verifyChallenge(app.db, effectiveAccountId, characterId, body.token, body.answer);
    if (!result.ok) return reply.status(400).send({ error: 'wrong_answer' });
    const character = getCharacter(app.db);
    const reward = grantParentalReward(app.db, app.gameData.items.items, character?.level ?? 1);
    // v1.85: solving a task is schoolwork, so it pays experience as well.
    const experience = character
      ? grantParentalExperience({
          db: app.db,
          character,
          levelTable: app.gameData.levelTable,
          config: app.gameData.battleConfig,
          perks: app.gameData.perks?.perks ?? [],
          professions: app.gameData.professions?.professions ?? [],
        })
      : { xp: 0, levelUp: false, newLevel: null, moneyConverted: 0 };
    return { ok: true, passToken: result.passToken, reward, experience };
  });

  // Consume a pass via header check is handled by guard; expose explicit consume.
  app.post('/api/parental-control/consume', async (req, reply) => {
    const { accountId, characterId } = resolveIds(req);
    const effectiveAccountId = accountId ?? 0;
    const body = (req.body ?? {}) as { passToken?: string; pass_token?: string };
    const token = body.passToken ?? body.pass_token ?? (req.headers['x-parental-pass'] as string);
    if (!token) return reply.status(400).send({ error: 'missing_pass' });
    if (!isPassValid(app.db, effectiveAccountId, characterId ?? 0, token)) return reply.status(400).send({ error: 'invalid_pass' });
    consumePass(app.db, token);
    return { ok: true };
  });
}