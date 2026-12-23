// v1.75: the fourth math mini-game "number snake" — ten cells with 1..10, the
// player drags them into ascending or descending order. Pins the generator
// contract (permutation, never pre-solved), both accepted directions and the
// end-to-end gate flow with the new game type.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import path from 'node:path';
import { openDb } from '../server/db';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { installCharacterContext } from '../server/api/auth';
import { parentalControlRoutes } from '../server/api/parental-control';
import { installParentalControlGuard } from '../server/game/parental-control/guard';
import { createCharacter } from '../server/game/entities/character';
import { createSession, registerAccount, setSessionCharacter } from '../server/auth/accounts';
import { issueChallenge, verifyChallenge } from '../server/game/parental-control/store';
import { grantParentalReward } from '../server/game/parental-control/reward';
import { addItem } from '../server/db/inventory-repo';
import {
  MATH_GAMES,
  GAME_TYPES,
  generateChallenge,
  verifyChallengeAnswer,
  defaultRng,
} from '../server/game/parental-control/generate';
import { WORD_BANK, CONNECT_EXTRA_WORDS, wordsForLength, connectWordsForLength } from '../server/game/parental-control/words';
import { DIFFICULTY_KEYS, difficultySpec } from '../server/game/parental-control/difficulty';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData: GameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const START = gameData.world.startLocationId;

/** Deterministic LCG so the shuffled board is stable across runs. */
function makeRng(seed = 987654321): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const ASC = Array.from({ length: 10 }, (_, i) => i + 1);
const DESC = [...ASC].reverse();

const isOrdered = (list: number[]): boolean =>
  list.every((value, i) => i === 0 || list[i - 1] < value);

describe('v1.75 number snake generation', () => {
  it('is the fourth math game in the rotation', () => {
    expect(MATH_GAMES).toContain('number_snake');
    expect(MATH_GAMES).toHaveLength(4);
    expect(GAME_TYPES).toHaveLength(7);
  });

  it('deals a shuffled permutation of 1..10 that is not already solved', () => {
    for (let i = 0; i < 30; i++) {
      const challenge = generateChallenge({ difficulty: '1_1', gameType: 'number_snake', rng: makeRng(i + 1) });
      expect(challenge.gameType).toBe('number_snake');
      const payload = challenge.payload as { type: string; tiles: number[]; prompt: string };
      expect(payload.type).toBe('number_snake');
      expect(payload.prompt).toBe('ui.pc.prompt.number_snake');
      expect([...payload.tiles].sort((a, b) => a - b)).toEqual(ASC);
      // A board handed out pre-solved (either way) would be a free win.
      expect(isOrdered(payload.tiles)).toBe(false);
      expect(isOrdered([...payload.tiles].reverse())).toBe(false);
      expect(challenge.signature.startsWith('number_snake:')).toBe(true);
    }
  });

  it('stores both directions as alternative answer keys', () => {
    const challenge = generateChallenge({ difficulty: '3_1', gameType: 'number_snake', rng: makeRng() });
    expect(challenge.answer).toEqual({ anyOf: [ASC, DESC] });
  });
});

describe('v1.75 number snake verification', () => {
  it('accepts the ascending and the descending arrangement', () => {
    expect(verifyChallengeAnswer({ anyOf: [ASC, DESC] }, ASC)).toBe(true);
    expect(verifyChallengeAnswer({ anyOf: [ASC, DESC] }, DESC)).toBe(true);
    // The client sends DOM strings; Number coercion keeps them valid.
    expect(verifyChallengeAnswer({ anyOf: [ASC, DESC] }, ASC.map(String))).toBe(true);
  });

  it('rejects a wrong order, a short row and a foreign game answer', () => {
    const scrambled = [2, 1, 3, 4, 5, 6, 7, 8, 9, 10].reverse();
    expect(verifyChallengeAnswer({ anyOf: [ASC, DESC] }, scrambled)).toBe(false);
    expect(verifyChallengeAnswer({ anyOf: [ASC, DESC] }, [1, 2, 3])).toBe(false);
    expect(verifyChallengeAnswer({ anyOf: [ASC, DESC] }, null)).toBe(false);
    // The wrapper must not loosen other games: plain arrays stay exact.
    expect(verifyChallengeAnswer([3, 7], [7, 3])).toBe(false);
  });

  it('the anyOf wrapper never triggers for regular payloads', () => {
    expect(verifyChallengeAnswer({ word: 'КОТ' }, { word: 'кот' })).toBe(true);
    expect(verifyChallengeAnswer({ word: 'КОТ' }, { word: 'топ' })).toBe(false);
  });
});

describe('v1.75 word from picture assembly', () => {
  it('deals exactly the word letters, shuffled, without decoys', () => {
    for (let i = 0; i < 30; i++) {
      const challenge = generateChallenge({ difficulty: '1_1', gameType: 'word_from_picture', rng: makeRng(500 + i) });
      expect(challenge.gameType).toBe('word_from_picture');
      const payload = challenge.payload as { type: string; letters: string[]; wordLength: number; options?: unknown };
      expect(payload.type).toBe('word_from_picture');
      expect(payload.options).toBeUndefined(); // the old choose-a-word quiz is gone
      const answer = challenge.answer as { word: string };
      expect(answer.word).toBeTruthy();
      // Same multiset as the word — no extra letters, none missing.
      expect([...payload.letters].sort()).toEqual([...answer.word].sort());
      expect(payload.letters).toHaveLength(payload.wordLength);
      // A board that already spells the word would be a free win (words are
      // 4+ letters here, so a non-solved deal always exists).
      expect(payload.letters.join('')).not.toBe(answer.word);
    }
  });

  it('accepts the assembled word case-insensitively', () => {
    const challenge = generateChallenge({ difficulty: '2_1', gameType: 'word_from_picture', rng: makeRng() });
    const answer = challenge.answer as { word: string };
    expect(verifyChallengeAnswer(answer, { word: answer.word })).toBe(true);
    expect(verifyChallengeAnswer(answer, { word: answer.word.toLowerCase() })).toBe(true);
    expect(verifyChallengeAnswer(answer, { word: `${answer.word}Х` })).toBe(false);
  });
});

describe('v1.75 number snake gate flow', () => {
  /** Account-mode app with the stubbed gated route from v1.73. */
  async function makeApp() {
    const db = openDb(':memory:');
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    const registered = registerAccount(db, 'snakeuser', 'snake-pass-123');
    if (!registered.ok) throw new Error('account registration failed');
    const character = createCharacter(db, {
      name: 'Змейкин',
      startLocationId: START,
      items: gameData.items.items,
      accountId: registered.account.id,
      newGame: true,
    });
    const cookie = createSession(db, registered.account.id);
    setSessionCharacter(db, cookie, character.id);
    installCharacterContext(app);
    await app.register(parentalControlRoutes);
    installParentalControlGuard(app);
    app.post('/api/faction/attack', async () => ({ ok: true, attacked: true }));
    await app.ready();
    return { db, app, cookie };
  }

  async function enableGate(app: Awaited<ReturnType<typeof makeApp>>['app'], cookie: string): Promise<void> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/parental-control/settings',
      cookies: { tw_sid: cookie },
      body: { enabled: true, difficulty: '1_1', newPin: '2468' },
    });
    expect(res.statusCode).toBe(200);
  }

  async function issueNumberSnake(app: Awaited<ReturnType<typeof makeApp>>['app'], cookie: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/parental-control/challenge',
      cookies: { tw_sid: cookie },
      body: { gameType: 'number_snake' },
    });
    expect(res.statusCode).toBe(200);
    return res.json() as { token: string; gameType: string; payload: { type: string; tiles: number[] } };
  }

  /** Drags the live board into one direction by answering with the sorted row. */
  async function answerNumberSnake(
    app: Awaited<ReturnType<typeof makeApp>>['app'],
    cookie: string,
    token: string,
    board: number[],
  ): Promise<{ statusCode: number; body: Record<string, unknown> }> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/parental-control/answer',
      cookies: { tw_sid: cookie },
      body: { token, answer: board },
    });
    return { statusCode: res.statusCode, body: res.json() };
  }

  it('solves ascending like a child would: sort the dealt row', async () => {
    const { app, cookie } = await makeApp();
    await enableGate(app, cookie);
    const challenge = await issueNumberSnake(app, cookie);
    expect(challenge.gameType).toBe('number_snake');
    expect(challenge.payload.type).toBe('number_snake');

    const wrong = await answerNumberSnake(app, cookie, challenge.token, challenge.payload.tiles);
    expect(wrong.statusCode).toBe(400);
    expect(wrong.body.error).toBe('wrong_answer');

    const solved = await answerNumberSnake(app, cookie, challenge.token, [...challenge.payload.tiles].sort((a, b) => a - b));
    expect(solved.statusCode).toBe(200);
    expect(solved.body.passToken).toBeTruthy();
  });

  it('solves descending through the same single-use pass contract', async () => {
    const { app, cookie } = await makeApp();
    await enableGate(app, cookie);
    const challenge = await issueNumberSnake(app, cookie);
    const solved = await answerNumberSnake(app, cookie, challenge.token, [...challenge.payload.tiles].sort((a, b) => b - a));
    expect(solved.statusCode).toBe(200);
    const passToken = solved.body.passToken as string;

    const blocked = await app.inject({ method: 'POST', url: '/api/faction/attack', cookies: { tw_sid: cookie }, body: {} });
    expect(blocked.statusCode).toBe(403);
    const opened = await app.inject({
      method: 'POST',
      url: '/api/faction/attack',
      cookies: { tw_sid: cookie },
      headers: { 'x-parental-pass': passToken },
      body: {},
    });
    expect(opened.statusCode).toBe(200);
    const replay = await app.inject({
      method: 'POST',
      url: '/api/faction/attack',
      cookies: { tw_sid: cookie },
      headers: { 'x-parental-pass': passToken },
      body: {},
    });
    expect(replay.statusCode).toBe(403);
  });

  it('issues number_snake from the store for every difficulty key', () => {
    const db = openDb(':memory:');
    for (const difficulty of ['1_1', '2_2', '5_2'] as const) {
      const challenge = issueChallenge(db, 1, 1, difficulty, 'number_snake', makeRng());
      expect(challenge.gameType).toBe('number_snake');
      expect(challenge.payload.type).toBe('number_snake');
    }
    // The default rng path works too (no seed, real entropy).
    const challenge = issueChallenge(db, 1, 1, '2_1', 'number_snake', defaultRng());
    const tiles = (challenge.payload as { tiles: number[] }).tiles;
    expect([...tiles].sort((a, b) => a - b)).toEqual(ASC);
    // The stored anyOf key itself is not a valid player answer.
    const row = db.prepare('SELECT answer_json FROM parental_control_challenges WHERE token = ?').get(challenge.token) as { answer_json: string };
    expect(verifyChallenge(db, 1, 1, challenge.token, JSON.parse(row.answer_json)).ok).toBe(false);
  });
});

describe('v1.75 pyramid of examples', () => {
  /** Rebuilds the hidden value so the example becomes correct. */
  const blankValue = (room: { left: number | null; op: '+' | '-'; right: number | null; result: number | null }): number => {
    if (room.left === null) return room.op === '+' ? (room.result as number) - (room.right as number) : (room.result as number) + (room.right as number);
    if (room.right === null) return room.op === '+' ? (room.result as number) - (room.left as number) : (room.left as number) - (room.result as number);
    return room.op === '+' ? (room.left as number) + (room.right as number) : (room.left as number) - (room.right as number);
  };

  it('builds grade 1 as a light 1/1/2 pyramid (4 examples), grades 2+ as 1/2/4', () => {
    for (let i = 0; i < 20; i++) {
      const challenge = generateChallenge({ difficulty: '1_1', gameType: 'pyramid', rng: makeRng(900 + i) });
      expect(challenge.gameType).toBe('pyramid');
      const payload = challenge.payload as {
        rows: Array<Array<{ left: number | null; op: '+' | '-'; right: number | null; result: number | null }>>;
      };
      expect(payload.rows.map((row) => row.length)).toEqual([1, 1, 2]);
      expect(payload.rows.flat()).toHaveLength(4);
      const blanks: number[] = [];
      for (const row of payload.rows) {
        for (const room of row) {
          const parts = [room.left, room.right, room.result];
          expect(parts.filter((value) => value === null)).toHaveLength(1);
          const full = {
            left: room.left ?? blankValue(room),
            right: room.right ?? blankValue(room),
            result: room.result ?? blankValue(room),
          };
          // The completed example must actually hold.
          const holds = room.op === '+'
            ? full.left + full.right === full.result
            : full.left - full.right === full.result;
          expect(holds).toBe(true);
          // Grade 1 bounds: everything inside 10, nothing negative.
          for (const value of [full.left, full.right, full.result]) {
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(10);
            expect(Number.isInteger(value)).toBe(true);
          }
          blanks.push(blankValue(room));
        }
      }
      expect(challenge.answer).toEqual(blanks);
      expect(verifyChallengeAnswer(challenge.answer, blanks)).toBe(true);
    }
  });

  it('keeps grades 2+ on the full 1/2/4 pyramid', () => {
    for (const difficulty of ['2_1', '3_1', '5_2'] as const) {
      const challenge = generateChallenge({ difficulty, gameType: 'pyramid', rng: makeRng(4242) });
      const payload = challenge.payload as { rows: Array<Array<unknown>> };
      expect(payload.rows.map((row) => row.length)).toEqual([1, 2, 4]);
    }
  });

  it('rejects a wrong blank value', () => {
    const challenge = generateChallenge({ difficulty: '2_1', gameType: 'pyramid', rng: makeRng() });
    const blanks = challenge.answer as number[];
    const wrong = [...blanks];
    wrong[0] = wrong[0] === 0 ? 1 : wrong[0] - 1;
    expect(verifyChallengeAnswer(challenge.answer, wrong)).toBe(false);
  });
});

describe('v1.75 connect the right word', () => {
  it('deals picture cards and a mapping that rebuilds real words', () => {
    for (let i = 0; i < 20; i++) {
      const challenge = generateChallenge({ difficulty: '1_1', gameType: 'connect_correct', rng: makeRng(700 + i) });
      expect(challenge.gameType).toBe('connect_correct');
      const payload = challenge.payload as {
        left: Array<{ text: string; pictureKey: string }>;
        right: string[];
        wordCount: number;
      };
      expect(payload.left).toHaveLength(payload.wordCount);
      expect(payload.right).toHaveLength(payload.wordCount);
      // Every left card carries its picture; right halves stay unique.
      for (const entry of payload.left) {
        expect(entry.text).toBeTruthy();
        expect(entry.pictureKey).toBeTruthy();
      }
      expect(new Set(payload.right).size).toBe(payload.wordCount);
      // answer[i] points at the right half that completes left[i] into a
      // real word from the bank.
      const answer = challenge.answer as number[];
      expect(new Set(answer).size).toBe(payload.wordCount);
      for (let leftIndex = 0; leftIndex < payload.wordCount; leftIndex += 1) {
        const first = payload.left[leftIndex].text;
        const second = payload.right[answer[leftIndex]];
        const whole = WORD_BANK.find((entry) => entry.split[0] === first && entry.split[1] === second);
        expect(whole, `${first}+${second} must be a bank word`).toBeTruthy();
      }
    }
  });
});

describe('v1.75 word pool size', () => {
  it('gives every grade a pool of 50+ words (picture and connect games)', () => {
    for (const key of DIFFICULTY_KEYS) {
      const spec = difficultySpec(key);
      const pool = wordsForLength(spec.wordLength[0], spec.wordLength[1]);
      const connectPool = connectWordsForLength(spec.wordLength[0], spec.wordLength[1]);
      expect(pool.length, `${key} picture pool (${spec.wordLength.join('..')})`).toBeGreaterThanOrEqual(50);
      expect(connectPool.length, `${key} connect pool`).toBeGreaterThanOrEqual(50);
    }
  });

  it('keeps the bank consistent: 2-part splits, unique words', () => {
    const seen = new Set<string>();
    for (const entry of [...WORD_BANK, ...CONNECT_EXTRA_WORDS]) {
      expect(entry.split, entry.word).toHaveLength(2);
      expect(entry.split.join('')).toBe(entry.word);
      expect(seen.has(entry.word), `duplicate word ${entry.word}`).toBe(false);
      seen.add(entry.word);
    }
  });
});

describe('v1.75 reward chances', () => {
  /** Rng with a scripted call sequence; the tail repeats the last value.
   * Call order inside grantParentalReward: 2 resource picks, 2 quantities,
   * the gear roll, then (only when a gift is due) the pool pick. */
  function seqRng(values: number[]): () => number {
    let index = 0;
    return () => {
      const value = values[Math.min(index, values.length - 1)];
      index += 1;
      return value;
    };
  }

  /** Solves with a scripted gear roll and reports what was gifted. */
  function giftFor(roll: number): { itemId: string | null; type: string | null } {
    const db = openDb(':memory:');
    createCharacter(db, {
      name: 'Награждённый',
      startLocationId: START,
      items: gameData.items.items,
      newGame: true,
    });
    equipBackpack(db);
    // 0.0 → scrap_metal, 0.2 → polymer, quantities 2+2; then the gear roll.
    const reward = grantParentalReward(db, gameData.items.items, 1, seqRng([0, 0.2, 0, 0.5, roll, 0]));
    const itemId = reward.item?.itemId ?? null;
    const type = itemId ? gameData.items.items.find((i) => i.id === itemId)?.type ?? null : null;
    // The gift must actually be written into the inventory.
    if (itemId) {
      const row = db.prepare('SELECT 1 FROM inventory WHERE item_id = ?').get(itemId);
      expect(row).toBeTruthy();
    }
    return { itemId, type };
  }

  /** A naked character cannot carry misc resources (pockets only take gear),
   * so every reward test character wears a duffel bag first. */
  function equipBackpack(db: ReturnType<typeof openDb>): void {
    addItem(db, 'duffel_bag', 1);
    db.prepare("UPDATE inventory SET equipped_slot = 'backpack' WHERE item_id = 'duffel_bag'").run();
  }

  it('gifts a weapon only in the 2% band', () => {
    expect(giftFor(0.005).type).toBe('weapon');
    expect(giftFor(0.0199).type).toBe('weapon');
  });

  it('gifts an armor part in the 10% band right after the weapon band', () => {
    expect(giftFor(0.02).type).toBe('armor');
    expect(giftFor(0.1199).type).toBe('armor');
  });

  it('pays resources only outside the gift bands', () => {
    const db = openDb(':memory:');
    createCharacter(db, {
      name: 'Без подарка',
      startLocationId: START,
      items: gameData.items.items,
      newGame: true,
    });
    equipBackpack(db);
    for (const roll of [0.125, 0.5, 0.999]) {
      const reward = grantParentalReward(db, gameData.items.items, 1, seqRng([0, 0.2, 0, 0.5, roll, 0]));
      expect(reward.item).toBeNull();
      expect(reward.resources).toHaveLength(2);
      expect(reward.overflow).toBe(false);
    }
    expect(giftFor(0.121).itemId).toBeNull();
  });
});
