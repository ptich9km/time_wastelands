// v1.73: parental-control gate — server-authoritative mini-game challenge,
// single-use pass consumption on gated routes, rewards, anti-repeat and the
// legacy zero-account fallback.

import { describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { installCharacterContext } from '../server/api/auth';
import { parentalControlRoutes } from '../server/api/parental-control';
import { installParentalControlGuard } from '../server/game/parental-control/guard';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { createSession, registerAccount, setSessionCharacter } from '../server/auth/accounts';
import { issueChallenge, verifyChallenge, isPassValid, consumePass, resetPinAttempts } from '../server/game/parental-control/store';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData: GameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const START = gameData.world.startLocationId;

interface TestApp {
  app: FastifyInstance;
  db: Database.Database;
  cookie: string;
  characterId: number;
}

/** Account-mode app with a stubbed gated route (the /api/faction/attack shape). */
async function makeApp(): Promise<TestApp> {
  const db = openDb(':memory:');
  const app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);

  const registered = registerAccount(db, 'gateuser', 'gate-pass-123');
  if (!registered.ok) throw new Error('account registration failed');
  const account = registered.account;
  const character = createCharacter(db, {
    name: 'Воротила',
    startLocationId: START,
    items: gameData.items.items,
    accountId: account.id,
    newGame: true,
  });
  const token = createSession(db, account.id);
  setSessionCharacter(db, token, character.id);

  installCharacterContext(app);
  await app.register(parentalControlRoutes);
  installParentalControlGuard(app);

  // Stubbed gated route: the guard pattern for /api/faction/attack is enough.
  app.post('/api/faction/attack', async () => ({ ok: true, attacked: true }));

  await app.ready();
  // The session token is created directly; no auth routes are registered here.
  return { app, db, cookie: token, characterId: character.id };
}

const GATE_PIN = '1357';

async function enableGate(app: FastifyInstance, cookie: string, difficulty = '1_1'): Promise<void> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/parental-control/settings',
    cookies: { tw_sid: cookie },
    body: { enabled: true, difficulty, newPin: GATE_PIN },
  });
  if (res.statusCode !== 200) throw new Error(`enable failed: ${res.statusCode} ${res.body}`);
}

interface Challenge {
  token: string;
  gameType: string;
  difficulty: string;
  payload: { type: string; prompt?: string } & Record<string, unknown>;
}

async function issue(app: FastifyInstance, cookie: string): Promise<Challenge> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/parental-control/challenge',
    cookies: { tw_sid: cookie },
    body: {},
  });
  expect(res.statusCode).toBe(200);
  return res.json() as Challenge;
}

async function answer(
  app: FastifyInstance,
  cookie: string,
  token: string,
  answerValue: unknown,
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/parental-control/answer',
    cookies: { tw_sid: cookie },
    body: { token, answer: answerValue },
  });
  return { statusCode: res.statusCode, body: res.json() };
}

/** Converts a stored answer key into what a player would actually submit
 * (number snake stores { anyOf: [asc, desc] }, the kid drags one of them). */
function playerAnswerFor(key: unknown): unknown {
  if (key && typeof key === 'object' && Array.isArray((key as { anyOf?: unknown[] }).anyOf)) {
    return (key as { anyOf: unknown[] }).anyOf[0];
  }
  return key;
}

describe('v1.73 parental-control settings', () => {
  it('stores settings on the account and exposes them via status', async () => {
    const { app, cookie } = await makeApp();
    // Enabling without a PIN is rejected: the parent must set one so the
    // child cannot disable the gate afterwards.
    const noPin = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { enabled: true, difficulty: '3_2' },
    });
    expect(noPin.statusCode).toBe(400);
    expect(noPin.json().error).toBe('pc_pin_required');

    const on = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { enabled: true, difficulty: '3_2', newPin: GATE_PIN },
    });
    expect(on.statusCode).toBe(200);
    expect(on.json()).toEqual({ parental_control: 1, difficulty_level: '3_2' });

    const status = await app.inject({
      method: 'GET',
      url: '/api/parental-control/status',
      cookies: { tw_sid: cookie },
    });
    expect(status.json()).toEqual({
      parental_control: 1,
      difficulty_level: '3_2',
      pinSet: true,
      pending: false,
      pass: null,
    });

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { difficulty: '9_9' },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error).toBe('invalid_difficulty');
  });

  it('protects settings changes behind the PIN and blocks brute force', async () => {
    const { app, db, cookie } = await makeApp();
    await enableGate(app, cookie, '2_1');

    // Difficulty change without the PIN is rejected; the wrong PIN as well.
    const noPin = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { difficulty: '4_1' },
    });
    expect(noPin.statusCode).toBe(400);
    expect(noPin.json().error).toBe('pc_pin_required');

    const wrongPin = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { difficulty: '4_1', pin: '0000' },
    });
    expect(wrongPin.statusCode).toBe(400);
    expect(wrongPin.json().error).toBe('pc_pin_invalid');
    const stillOld = await app.inject({
      method: 'GET',
      url: '/api/parental-control/status',
      cookies: { tw_sid: cookie },
    });
    expect(stillOld.json().difficulty_level).toBe('2_1');

    // verify-pin mirrors the same rules without changing any setting.
    const verifyWrong = await app.inject({
      method: 'POST',
      url: '/api/parental-control/verify-pin',
      cookies: { tw_sid: cookie },
      body: { pin: '9999' },
    });
    expect(verifyWrong.statusCode).toBe(400);
    expect(verifyWrong.json().error).toBe('pc_pin_invalid');
    const verifyOk = await app.inject({
      method: 'POST',
      url: '/api/parental-control/verify-pin',
      cookies: { tw_sid: cookie },
      body: { pin: GATE_PIN },
    });
    expect(verifyOk.statusCode).toBe(200);

    // Disabling requires the PIN too, and works with it.
    const disableNoPin = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { enabled: false },
    });
    expect(disableNoPin.statusCode).toBe(400);
    expect(disableNoPin.json().error).toBe('pc_pin_required');
    const disable = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { enabled: false, pin: GATE_PIN },
    });
    expect(disable.statusCode).toBe(200);
    expect(disable.json().parental_control).toBe(0);
    // The PIN stays on the account so re-enabling can reuse it.
    const status = await app.inject({
      method: 'GET',
      url: '/api/parental-control/status',
      cookies: { tw_sid: cookie },
    });
    expect(status.json().pinSet).toBe(true);

    // Once a PIN exists, any settings change requires it — even while the
    // gate is off, so the code cannot be probed around.
    const freeDifficulty = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { difficulty: '4_1' },
    });
    expect(freeDifficulty.statusCode).toBe(400);
    expect(freeDifficulty.json().error).toBe('pc_pin_required');
    const withPinDifficulty = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { difficulty: '4_1', pin: GATE_PIN },
    });
    expect(withPinDifficulty.statusCode).toBe(200);
    expect(withPinDifficulty.json().difficulty_level).toBe('4_1');

    // Attempt limiter: 8 failures lock the verify endpoint briefly.
    for (let i = 0; i < 8; i += 1) {
      const fail = await app.inject({
        method: 'POST',
        url: '/api/parental-control/verify-pin',
        cookies: { tw_sid: cookie },
        body: { pin: '0000' },
      });
      expect(fail.statusCode).toBe(400);
    }
    const locked = await app.inject({
      method: 'POST',
      url: '/api/parental-control/verify-pin',
      cookies: { tw_sid: cookie },
      body: { pin: GATE_PIN },
    });
    expect(locked.statusCode).toBe(429);
    expect(locked.json().error).toBe('pc_pin_locked');
    const gateAccount = db.prepare('SELECT id FROM accounts').get() as { id: number };
    resetPinAttempts(gateAccount.id);
  });

  it('forces migrated enabled accounts to attach a PIN on first change', async () => {
    const { app, db, cookie } = await makeApp();
    // Simulate the one-time v1.73 migration: control on, no PIN yet.
    db.prepare('UPDATE accounts SET parental_control = 1, difficulty_level = ?').run('2_2');

    // Disabling without attaching a PIN is rejected — the child could else
    // turn the gate off before the parent ever sets a code.
    const deny = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { enabled: false },
    });
    expect(deny.statusCode).toBe(400);
    expect(deny.json().error).toBe('pc_pin_required');

    // Lowering difficulty while the gate is on also demands a PIN.
    const difficulty = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { difficulty: '1_1' },
    });
    expect(difficulty.statusCode).toBe(400);
    expect(difficulty.json().error).toBe('pc_pin_required');

    // Attaching a PIN on the first change unlocks both.
    const attach = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { difficulty: '1_1', newPin: GATE_PIN },
    });
    expect(attach.statusCode).toBe(200);
    expect(attach.json().difficulty_level).toBe('1_1');
    const disable = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { enabled: false, pin: GATE_PIN },
    });
    expect(disable.statusCode).toBe(200);
    expect(disable.json().parental_control).toBe(0);
  });

  it('gives every new character the account-wide gate and difficulty', async () => {
    const { app, db, cookie, characterId } = await makeApp();
    await enableGate(app, cookie, '3_1');
    const accountRow = db.prepare('SELECT id, parental_control, difficulty_level FROM accounts').get() as {
      id: number;
      parental_control: number;
      difficulty_level: string;
    };
    const second = createCharacter(db, {
      name: 'Наследник',
      startLocationId: START,
      items: gameData.items.items,
      accountId: accountRow.id,
      newGame: true,
    });    expect(second.parental_control).toBe(1);
    expect(second.difficulty_level).toBe('3_1');
    // The existing character row follows the account setting as well.
    const first = db.prepare('SELECT parental_control, difficulty_level FROM characters WHERE id = ?').get(characterId) as {
      parental_control: number;
      difficulty_level: string;
    };
    expect(first.parental_control).toBe(1);
    expect(first.difficulty_level).toBe('3_1');
  });
});

describe('v1.73 gated route challenge flow', () => {
  it('blocks a gated action until a correct answer issues a single-use pass', async () => {
    const { app, cookie } = await makeApp();

    // Gate off by default: the action passes, then enabling the gate blocks it.
    const open = await app.inject({
      method: 'POST',
      url: '/api/faction/attack',
      cookies: { tw_sid: cookie },
      body: {},
    });
    expect(open.statusCode).toBe(200);

    await enableGate(app, cookie, '1_1');
    const blocked = await app.inject({
      method: 'POST',
      url: '/api/faction/attack',
      cookies: { tw_sid: cookie },
      body: {},
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().error).toBe('parental_control_required');

    const challenge = await issue(app, cookie);
    expect(challenge.token).toBeTruthy();
    expect(challenge.gameType).toBeTruthy();
    expect(challenge.payload.prompt).toMatch(/^ui\.pc\.prompt\./);

    // Wrong answers never issue a pass.
    const wrong = await answer(app, cookie, challenge.token, null);
    expect(wrong.statusCode).toBe(400);
    expect(wrong.body.error).toBe('wrong_answer');

    // The correct answer must be computed against the stored key: ask the
    // store directly for it, mirroring what a diligent kid would produce.
    const row = (app.db as Database.Database)
      .prepare('SELECT answer_json FROM parental_control_challenges WHERE token = ?')
      .get(challenge.token) as { answer_json: string };
    const correct = playerAnswerFor(JSON.parse(row.answer_json));

    const solved = await answer(app, cookie, challenge.token, correct);
    expect(solved.statusCode).toBe(200);
    expect(solved.body.ok).toBe(true);
    expect(solved.body.passToken).toBeTruthy();
    // A naked level-1 character has no backpack: resources overflow, gear fits.
    const reward = solved.body.reward as { overflow: boolean; item: unknown } | undefined;
    expect(reward).toBeTruthy();
    expect(typeof reward?.overflow).toBe('boolean');

    const passToken = solved.body.passToken as string;

    // Retry with the pass succeeds and the pass is consumed exactly once.
    const first = await app.inject({
      method: 'POST',
      url: '/api/faction/attack',
      cookies: { tw_sid: cookie },
      headers: { 'x-parental-pass': passToken },
      body: {},
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().attacked).toBe(true);

    const second = await app.inject({
      method: 'POST',
      url: '/api/faction/attack',
      cookies: { tw_sid: cookie },
      headers: { 'x-parental-pass': passToken },
      body: {},
    });
    expect(second.statusCode).toBe(403);
    expect(second.json().error).toBe('parental_control_required');
  });

  // v1.80: F5 used to destroy the overlay together with the only copy of the
  // task, so a reload was a way to skip homework (and to reroll for an easier
  // puzzle). An issued challenge now survives the reload until it is answered.
  it('resumes the same unsolved task across a reload', async () => {
    const { app, db, cookie } = await makeApp();
    await enableGate(app, cookie, '1_1');

    const first = await issue(app, cookie);
    const again = await issue(app, cookie);
    expect(again.token).toBe(first.token);
    expect(again.payload).toEqual(first.payload);

    const before = await app.inject({
      method: 'GET',
      url: '/api/parental-control/status',
      cookies: { tw_sid: cookie },
    });
    expect(before.json().pending).toBe(true);
    expect(before.json().pass).toBeNull();

    const row = db
      .prepare('SELECT answer_json FROM parental_control_challenges WHERE token = ?')
      .get(first.token) as { answer_json: string };
    const solved = await answer(app, cookie, first.token, playerAnswerFor(JSON.parse(row.answer_json)));
    expect(solved.statusCode).toBe(200);
    const passToken = solved.body.passToken as string;

    const after = await app.inject({
      method: 'GET',
      url: '/api/parental-control/status',
      cookies: { tw_sid: cookie },
    });
    // The earned, unspent pass is handed back so a reload cannot waste the work.
    expect(after.json().pending).toBe(false);
    expect(after.json().pass).toBe(passToken);

    // A new obligation mints a fresh task once the old one is answered.
    const next = await issue(app, cookie);
    expect(next.token).not.toBe(first.token);
  });

  it('drops an unsolved task older than the resume window', async () => {
    const { app, cookie } = await makeApp();
    await enableGate(app, cookie, '1_1');
    const first = await issue(app, cookie);
    (app.db as Database.Database)
      .prepare('UPDATE parental_control_challenges SET created_at = ? WHERE token = ?')
      .run(new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), first.token);

    const status = await app.inject({
      method: 'GET',
      url: '/api/parental-control/status',
      cookies: { tw_sid: cookie },
    });
    expect(status.json().pending).toBe(false);

    const next = await issue(app, cookie);
    expect(next.token).not.toBe(first.token);
  });

  it('keeps the challenge unsolved after a wrong answer (retry works)', async () => {
    const { app, cookie } = await makeApp();
    await enableGate(app, cookie);
    const challenge = await issue(app, cookie);
    const row = (app.db as Database.Database)
      .prepare('SELECT answer_json FROM parental_control_challenges WHERE token = ?')
      .get(challenge.token) as { answer_json: string };
    const correct = playerAnswerFor(JSON.parse(row.answer_json));

    const wrong = await answer(app, cookie, challenge.token, null);
    expect(wrong.statusCode).toBe(400);
    const solved = await answer(app, cookie, challenge.token, correct);
    expect(solved.statusCode).toBe(200);
  });

  it('rejects a solved challenge replay', async () => {
    const { app, cookie } = await makeApp();
    await enableGate(app, cookie);
    const challenge = await issue(app, cookie);
    const row = (app.db as Database.Database)
      .prepare('SELECT answer_json FROM parental_control_challenges WHERE token = ?')
      .get(challenge.token) as { answer_json: string };
    const correct = playerAnswerFor(JSON.parse(row.answer_json));
    await answer(app, cookie, challenge.token, correct);
    const replay = await answer(app, cookie, challenge.token, correct);
    expect(replay.statusCode).toBe(400);
  });

  it('does not issue challenges while the gate is off', async () => {
    const { app, cookie } = await makeApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/parental-control/challenge',
      cookies: { tw_sid: cookie },
      body: {},
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('parental_control_disabled');
  });

  it('ignores a forged pass token', async () => {
    const { app, cookie } = await makeApp();
    await enableGate(app, cookie);
    const res = await app.inject({
      method: 'POST',
      url: '/api/faction/attack',
      cookies: { tw_sid: cookie },
      headers: { 'x-parental-pass': 'forged-token' },
      body: {},
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('v1.73 store rules', () => {
  // v1.85: a solved mini-game is schoolwork, so besides the supply gift it pays
  // experience through the same level-up rules as a battle victory.
  it('pays 50 experience for a solved task', async () => {
    const { app, db, cookie } = await makeApp();
    await enableGate(app, cookie, '1_1');
    const before = getCharacter(db)!;
    const challenge = await issue(app, cookie);
    const row = db
      .prepare('SELECT answer_json FROM parental_control_challenges WHERE token = ?')
      .get(challenge.token) as { answer_json: string };

    const solved = await answer(app, cookie, challenge.token, playerAnswerFor(JSON.parse(row.answer_json)));
    expect(solved.statusCode).toBe(200);
    expect(solved.body.experience).toMatchObject({ xp: 50, levelUp: false });

    const after = getCharacter(db)!;
    expect(after.xp).toBe(before.xp + 50);
    // No level-up means no free points either.
    expect(after.level).toBe(before.level);
    expect(after.perk_points).toBe(before.perk_points);
    expect(after.stat_points).toBe(before.stat_points);
  });

  it('levels the character up when a solved task crosses the threshold', async () => {
    const { app, db, cookie } = await makeApp();
    await enableGate(app, cookie, '1_1');
    // One step below the level-2 cost: the 50 XP of a task must tip it over.
    const needSecond = 600;
    updateCharacter(db, { id: getCharacter(db)!.id, xp: needSecond - 10 });
    const before = getCharacter(db)!;
    const challenge = await issue(app, cookie);
    const row = db
      .prepare('SELECT answer_json FROM parental_control_challenges WHERE token = ?')
      .get(challenge.token) as { answer_json: string };

    const solved = await answer(app, cookie, challenge.token, playerAnswerFor(JSON.parse(row.answer_json)));
    expect(solved.body.experience).toMatchObject({ xp: 50, levelUp: true, newLevel: 2 });

    const after = getCharacter(db)!;
    expect(after.level).toBe(2);
    expect(after.xp).toBe(40); // 590 + 50 - 600
    // The signature growth: 6 free stat points and the table's perk increment.
    expect(after.stat_points).toBeGreaterThan(before.stat_points);
    expect(after.perk_points).toBeGreaterThanOrEqual(before.perk_points);
  });

  it('avoids repeating recent task signatures', () => {
    const db = openDb(':memory:');
    // Deterministic rng: without the anti-repeat filter both calls would
    // generate the identical task.
    let seed = 12345;
    const rng = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const first = issueChallenge(db, 1, 1, '2_1', undefined, rng);
    const second = issueChallenge(db, 1, 1, '2_1', undefined, rng);
    // Same rng seed twice: only the recent-signature filter can differ them.
    expect(JSON.stringify(first.payload)).not.toBe(JSON.stringify(second.payload));
  });

  it('binds the pass to the account and character', () => {
    const db = openDb(':memory:');
    const challenge = issueChallenge(db, 7, 3, '1_1');
    const row = db
      .prepare('SELECT answer_json FROM parental_control_challenges WHERE token = ?')
      .get(challenge.token) as { answer_json: string };
    const correct = playerAnswerFor(JSON.parse(row.answer_json));
    const wrongAccount = verifyChallenge(db, 8, 3, challenge.token, correct);
    expect(wrongAccount.ok).toBe(false);
    const wrongCharacter = verifyChallenge(db, 7, 4, challenge.token, correct);
    expect(wrongCharacter.ok).toBe(false);
    const right = verifyChallenge(db, 7, 3, challenge.token, correct);
    expect(right.ok).toBe(true);
    expect(right.passToken).toBeTruthy();
    expect(isPassValid(db, 7, 3, right.passToken!)).toBe(true);
    expect(isPassValid(db, 7, 4, right.passToken!)).toBe(false);
    consumePass(db, right.passToken!);
    expect(isPassValid(db, 7, 3, right.passToken!)).toBe(false);
  });
});

describe('v1.73 legacy zero-account mode', () => {
  it('gates through the character flag and issues passes with the account sentinel 0', async () => {
    const db = openDb(':memory:');
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);

    const character = createCharacter(db, {
      name: 'Одинокий',
      startLocationId: START,
      items: gameData.items.items,
      newGame: true,
    });
    db.prepare('UPDATE characters SET parental_control = 1, difficulty_level = ? WHERE id = ?').run('2_1', character.id);

    installCharacterContext(app);
    await app.register(parentalControlRoutes);
    installParentalControlGuard(app);
    app.post('/api/faction/attack', async () => ({ ok: true, attacked: true }));
    await app.ready();

    const blocked = await app.inject({ method: 'POST', url: '/api/faction/attack', body: {} });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().error).toBe('parental_control_required');

    const status = await app.inject({ method: 'GET', url: '/api/parental-control/status' });
    expect(status.json()).toEqual({
      parental_control: 1,
      difficulty_level: '2_1',
      pinSet: false,
      pending: false,
      pass: null,
    });

    const issued = await app.inject({ method: 'POST', url: '/api/parental-control/challenge', body: {} });
    expect(issued.statusCode).toBe(200);
    const challenge = issued.json() as Challenge;
    const row = db
      .prepare('SELECT answer_json FROM parental_control_challenges WHERE token = ?')
      .get(challenge.token) as { answer_json: string };
    const solved = await app.inject({
      method: 'POST',
      url: '/api/parental-control/answer',
      body: { token: challenge.token, answer: playerAnswerFor(JSON.parse(row.answer_json)) },
    });
    expect(solved.statusCode).toBe(200);
    const passToken = solved.json().passToken as string;

    const allowed = await app.inject({
      method: 'POST',
      url: '/api/faction/attack',
      headers: { 'x-parental-pass': passToken },
      body: {},
    });
    expect(allowed.statusCode).toBe(200);
  });
});
