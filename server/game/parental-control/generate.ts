// Server-authoritative puzzle generator for the six educational mini-games.
// A challenge payload contains everything the client needs to render the task;
// the answer key never leaves the server. Difficulty (grade + semester) controls
// arithmetic bounds and word length; recent signatures are avoided so tasks do
// not repeat frequently.

import { randomInt } from 'node:crypto';
import { difficultySpec, type DifficultyKey, type DifficultySpec, type MathOp } from './difficulty';
import { WORD_BANK, connectWordsForLength, wordsForLength } from './words';

export const MATH_GAMES = ['snake', 'number_snake', 'pyramid', 'house'] as const;
export const RUSSIAN_GAMES = ['word_from_picture', 'ugly_word', 'connect_correct'] as const;
export const GAME_TYPES = [...MATH_GAMES, ...RUSSIAN_GAMES] as const;
export type GameType = (typeof GAME_TYPES)[number];

export type Rng = () => number;

export function defaultRng(): Rng {
  return () => randomInt(0, 0x100000000) / 0x100000000;
}

function randInt(rng: Rng, min: number, max: number): number {
  if (max < min) return min;
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)];
}

function shuffle<T>(rng: Rng, list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function uniqueNumbers(values: number[]): boolean {
  return new Set(values).size === values.length;
}

function allowedOps(spec: DifficultySpec): MathOp[] {
  return spec.ops.filter((op) =>
    op === '*' ? spec.multiplyMax > 0 : op === '/' ? spec.divideResultMax > 0 : true,
  );
}

interface SnakeTask {
  type: 'snake';
  titleKey: string;
  start: number;
  steps: Array<{ op: MathOp; operand: number; result: number }>;
  tiles: number[];
  prompt: string;
}
interface NumberSnakeTask {
  type: 'number_snake';
  titleKey: string;
  /** Shuffled 1..10; the player drags them into ascending or descending order. */
  tiles: number[];
  prompt: string;
}
/** One example of the pyramid: `left op right = result` with exactly one
 * blank — an addend, a subtrahend or the answer. */
interface PyramidRoom {
  left: number | null;
  op: '+' | '-';
  right: number | null;
  result: number | null;
}
interface PyramidTask {
  type: 'pyramid';
  titleKey: string;
  /** Rows of examples: 1 / 2 / 4 (grade 1: 1 / 1 / 2) — the pyramid layout. */
  rows: PyramidRoom[][];
  prompt: string;
}
interface HouseTask {
  type: 'house';
  titleKey: string;
  rooms: Array<{ left: number; right: number; op: '+' | '-' | '>' | '<' | '*' | '/' }>;
  prompt: string;
}
interface WordPictureTask {
  type: 'word_from_picture';
  titleKey: string;
  pictureKey: string;
  wordLength: number;
  /** Exactly the word's own letters, shuffled; no decoy letters. */
  letters: string[];
  prompt: string;
}
interface UglyWordTask {
  type: 'ugly_word';
  titleKey: string;
  pictureKey: string;
  wordLength: number;
  broken: string;
  letters: string[];
  prompt: string;
}
interface ConnectTask {
  type: 'connect_correct';
  titleKey: string;
  /** First halves with the word picture; the player drags `right` onto them. */
  left: Array<{ text: string; pictureKey: string }>;
  right: string[];
  wordCount: number;
  prompt: string;
}

export type ChallengePayload =
  | SnakeTask
  | NumberSnakeTask
  | PyramidTask
  | HouseTask
  | WordPictureTask
  | UglyWordTask
  | ConnectTask;

export interface GeneratedChallenge {
  gameType: GameType;
  difficulty: DifficultyKey;
  payload: ChallengePayload;
  signature: string;
  answer: unknown;
}

function generateSnake(rng: Rng, spec: DifficultySpec): GeneratedChallenge {
  const ops = allowedOps(spec).filter((op) => op !== 'cmp');
  const stepCount = spec.grade <= 1 ? 3 : 4;
  const ceiling = spec.maxNumber * 4 + 100;
  for (let attempt = 0; attempt < 80; attempt++) {
    const start = randInt(rng, 1, Math.max(1, Math.min(spec.maxNumber, 9)));
    let current = start;
    const steps: SnakeTask['steps'] = [];
    const results: number[] = [];
    let valid = true;
    for (let i = 0; i < stepCount; i++) {
      let op = pick(rng, ops.length ? ops : (['+'] as MathOp[]));
      let operand = 0;
      let result = current;
      if (op === '+') {
        operand = randInt(rng, 1, Math.max(1, Math.min(spec.maxSum - current, 12)));
        result = current + operand;
      } else if (op === '-') {
        operand = randInt(rng, 0, Math.max(0, Math.min(current, spec.maxNumber)));
        result = current - operand;
      } else if (op === '*') {
        operand = randInt(rng, 2, Math.max(2, Math.min(spec.multiplyMax, 4)));
        result = current * operand;
      } else if (op === '/') {
        const divisors: number[] = [];
        for (let d = 2; d <= Math.min(9, current); d++) if (current % d === 0) divisors.push(d);
        if (!divisors.length) {
          op = '+'; // eslint-disable-line no-param-reassign
          operand = randInt(rng, 1, Math.max(1, Math.min(spec.maxSum - current, 12)));
          result = current + operand;
        } else {
          operand = pick(rng, divisors);
          result = current / operand;
        }
      }
      if (!Number.isInteger(result) || result < 0 || result > ceiling) {
        valid = false;
        break;
      }
      steps.push({ op, operand, result });
      results.push(result);
      current = result;
    }
    if (!valid || steps.length !== stepCount || !uniqueNumbers(results)) continue;
    return {
      gameType: 'snake',
      difficulty: spec.key,
      payload: {
        type: 'snake',
        titleKey: 'ui.pc.game.snake',
        start,
        steps,
        tiles: shuffle(rng, results),
        prompt: 'ui.pc.prompt.snake',
      },
      signature: `snake:${start}:${steps.map((s) => `${s.op}${s.operand}=${s.result}`).join(',')}`,
      answer: results,
    };
  }
  // Fallback: pure additions.
  const results: number[] = [];
  const steps: SnakeTask['steps'] = [];
  let current = 1;
  for (let i = 0; i < 3; i++) {
    const operand = randInt(rng, 1, Math.max(1, Math.floor(spec.maxSum / 4)));
    current += operand;
    steps.push({ op: '+', operand, result: current });
    results.push(current);
  }
  return {
    gameType: 'snake',
    difficulty: spec.key,
    payload: { type: 'snake', titleKey: 'ui.pc.game.snake', start: 1, steps, tiles: shuffle(rng, results), prompt: 'ui.pc.prompt.snake' },
    signature: `snake:${results.join(',')}`,
    answer: results,
  };
}

function generateNumberSnake(rng: Rng, spec: DifficultySpec): GeneratedChallenge {
  // The v1.75 assignment: ten cells with the numbers 1..10, the player drags
  // them into a snake that reads 1-10 or 10-1. Numbers stay identical across
  // grades, so only the starting shuffle varies.
  const values = Array.from({ length: 10 }, (_, i) => i + 1);
  const isOrdered = (list: number[]): boolean =>
    list.every((value, i) => i === 0 || list[i - 1] < value);
  let tiles = shuffle(rng, values);
  for (let attempt = 0; attempt < 20 && (isOrdered(tiles) || isOrdered([...tiles].reverse())); attempt++) {
    tiles = shuffle(rng, values); // never hand out a board that is already solved
  }
  return {
    gameType: 'number_snake',
    difficulty: spec.key,
    payload: {
      type: 'number_snake',
      titleKey: 'ui.pc.game.number_snake',
      tiles,
      prompt: 'ui.pc.prompt.number_snake',
    },
    signature: `number_snake:${tiles.join(',')}`,
    answer: { anyOf: [values, [...values].reverse()] },
  };
}

function generatePyramid(rng: Rng, spec: DifficultySpec): GeneratedChallenge {
  // The v1.75 assignment: a pyramid of examples — one on the top row, two in
  // the middle, four at the bottom. Grade 1 keeps a lighter 4-example shape
  // (1 / 1 / 2). Every example misses exactly one value (an addend, a
  // subtrahend or the answer); the kid fills every blank.
  const op: '+' | '-' = spec.grade >= 3 && rng() < 0.35 ? '-' : '+';
  const layout = spec.grade === 1 ? [1, 1, 2] : [1, 2, 4];
  const rows: PyramidRoom[][] = layout.map((count) =>
    Array.from({ length: count }, () => {
      let left: number;
      let right: number;
      let result: number;
      if (op === '+') {
        left = randInt(rng, 0, spec.maxSum);
        right = randInt(rng, 0, spec.maxSum - left);
        result = left + right;
      } else {
        left = randInt(rng, 1, Math.max(1, spec.maxNumber));
        right = randInt(rng, 0, left);
        result = left - right;
      }
      const blank = pick(rng, ['left', 'right', 'result'] as const);
      return {
        left: blank === 'left' ? null : left,
        op,
        right: blank === 'right' ? null : right,
        result: blank === 'result' ? null : result,
      };
    }),
  );
  // Row-major flat answer key: exactly the seven blank values, computed from
  // the two visible numbers (`??` would return a visible value, not the blank).
  const blankValue = (room: PyramidRoom): number => {
    if (room.left === null) return room.op === '+' ? (room.result as number) - (room.right as number) : (room.result as number) + (room.right as number);
    if (room.right === null) return room.op === '+' ? (room.result as number) - (room.left as number) : (room.left as number) - (room.result as number);
    return room.op === '+' ? (room.left as number) + (room.right as number) : (room.left as number) - (room.right as number);
  };
  const answer = rows.flat().map(blankValue);
  return {
    gameType: 'pyramid',
    difficulty: spec.key,
    payload: { type: 'pyramid', titleKey: 'ui.pc.game.pyramid', rows, prompt: 'ui.pc.prompt.pyramid' },
    signature: `pyramid:${op}:${rows.flat().map((room) => `${room.left ?? '?'}${room.op}${room.right ?? '?'}=${room.result ?? '?'}`).join('|')}`,
    answer,
  };
}

function generateHouse(rng: Rng, spec: DifficultySpec): GeneratedChallenge {
  const ops = allowedOps(spec).filter((op) => op !== 'cmp' || true);
  const count = spec.grade >= 4 ? 3 : 2;
  const ceiling = Math.max(2, Math.floor(spec.maxNumber / 2));
  const rooms: HouseTask['rooms'] = [];
  const answers: Array<number | string> = [];
  for (let i = 0; i < count; i++) {
    const opPool = ops.length ? ops : ['+'];
    const op = pick(rng, opPool);
    if (op === 'cmp') {
      const left = randInt(rng, 0, spec.maxNumber);
      let right = randInt(rng, 0, spec.maxNumber);
      if (right === left) right = (right + 1) % (spec.maxNumber + 1);
      rooms.push({ left, right, op: left > right ? '>' : '<' });
      answers.push(left > right ? '>' : '<');
    } else if (op === '*') {
      const left = randInt(rng, 2, Math.max(2, Math.min(spec.multiplyMax, 9)));
      const right = randInt(rng, 2, Math.max(2, Math.min(spec.multiplyMax, 9)));
      rooms.push({ left, right, op: '*' });
      answers.push(left * right);
    } else if (op === '/') {
      const right = randInt(rng, 2, Math.max(2, Math.min(spec.divideResultMax, 9)));
      const result = randInt(rng, 1, Math.max(1, spec.divideResultMax));
      rooms.push({ left: right * result, right, op: '/' });
      answers.push(result);
    } else if (op === '-') {
      const left = randInt(rng, 1, ceiling);
      const right = randInt(rng, 0, left);
      rooms.push({ left, right, op: '-' });
      answers.push(left - right);
    } else {
      const left = randInt(rng, 0, ceiling);
      const right = randInt(rng, 0, ceiling - left);
      rooms.push({ left, right, op: '+' });
      answers.push(left + right);
    }
  }
  return {
    gameType: 'house',
    difficulty: spec.key,
    payload: { type: 'house', titleKey: 'ui.pc.game.house', rooms, prompt: 'ui.pc.prompt.house' },
    signature: `house:${rooms.map((r) => `${r.left}${r.op}${r.right}`).join('|')}`,
    answer: answers,
  };
}

function generateWordFromPicture(rng: Rng, spec: DifficultySpec): GeneratedChallenge {
  const pool = wordsForLength(spec.wordLength[0], spec.wordLength[1]);
  const entry = pick(rng, pool.length ? pool : WORD_BANK);
  const chars = [...entry.word];
  // The v1.75 design: only the word's own letters are dealt (no decoys),
  // shuffled; a board that already spells the word would be a free win.
  let letters = shuffle(rng, chars);
  for (let attempt = 0; attempt < 20 && letters.join('') === entry.word; attempt++) {
    letters = shuffle(rng, chars);
  }
  return {
    gameType: 'word_from_picture',
    difficulty: spec.key,
    payload: { type: 'word_from_picture', titleKey: 'ui.pc.game.word_from_picture', pictureKey: entry.pictureKey, wordLength: entry.word.length, letters, prompt: 'ui.pc.prompt.word_from_picture' },
    signature: `word_from_picture:${entry.word}`,
    answer: { word: entry.word },
  };
}

function generateUglyWord(rng: Rng, spec: DifficultySpec): GeneratedChallenge {
  const pool = wordsForLength(spec.wordLength[0], spec.wordLength[1]);
  const entry = pick(rng, pool.length ? pool : WORD_BANK);
  const chars = [...entry.word];
  const extra = Math.min(spec.uglyErrors[0], 2);
  const alphabet = 'АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЭЮЯ';
  const brokenChars = chars.map((ch, i) => (i < extra ? pick(rng, [...alphabet]) : ch));
  const broken = shuffle(rng, brokenChars).join('');
  const decoyCount = spec.grade >= 4 ? 2 : 1;
  const letters = shuffle(rng, [...chars, ...Array.from({ length: decoyCount }, () => pick(rng, [...alphabet]))]);
  return {
    gameType: 'ugly_word',
    difficulty: spec.key,
    payload: { type: 'ugly_word', titleKey: 'ui.pc.game.ugly_word', pictureKey: entry.pictureKey, wordLength: entry.word.length, broken, letters, prompt: 'ui.pc.prompt.ugly_word' },
    signature: `ugly_word:${entry.word}`,
    answer: { word: entry.word },
  };
}

function generateConnectCorrect(rng: Rng, spec: DifficultySpec): GeneratedChallenge {
  const pool = connectWordsForLength(spec.wordLength[0], spec.wordLength[1]);
  const count = Math.min(randInt(rng, spec.connectPairs[0], spec.connectPairs[1]), pool.length, 6);
  for (let attempt = 0; attempt < 40; attempt++) {
    const entries = shuffle(rng, pool).slice(0, count);
    const left = entries.map((entry) => ({ text: entry.split[0], pictureKey: entry.pictureKey }));
    const rightParts = entries.map((entry) => entry.split[1]);
    const rightOrder = shuffle(rng, rightParts.map((part, index) => ({ part, index })));
    const right = rightOrder.map((entry) => entry.part);
    if (!uniqueNumbers(left.map((s) => s.text.length)) || new Set(right).size !== right.length) continue;
    // answer[i] = index in `right` whose part belongs to left[i]
    const answer = entries.map((_, i) => rightOrder.findIndex((entry) => entry.index === i));
    return {
      gameType: 'connect_correct',
      difficulty: spec.key,
      payload: { type: 'connect_correct', titleKey: 'ui.pc.game.connect_correct', left, right, wordCount: count, prompt: 'ui.pc.prompt.connect_correct' },
      signature: `connect_correct:${entries.map((e) => e.word).join(',')}`,
      answer,
    };
  }
  const entries = shuffle(rng, pool).slice(0, 3);
  const rightOrder = shuffle(rng, entries.map((_, index) => index));
  const right = rightOrder.map((i) => entries[i].split[1]);
  const answer = entries.map((_, i) => rightOrder.indexOf(i));
  return {
    gameType: 'connect_correct',
    difficulty: spec.key,
    payload: { type: 'connect_correct', titleKey: 'ui.pc.game.connect_correct', left: entries.map((entry) => ({ text: entry.split[0], pictureKey: entry.pictureKey })), right, wordCount: 3, prompt: 'ui.pc.prompt.connect_correct' },
    signature: `connect_correct:${entries.map((e) => e.word).join(',')}`,
    answer,
  };
}

export function generateChallenge(options: {
  difficulty: DifficultyKey | string;
  gameType?: GameType;
  recentSignatures?: string[];
  rng?: Rng;
}): GeneratedChallenge {
  const rng = options.rng ?? defaultRng();
  const spec = difficultySpec(options.difficulty);
  const recent = new Set(options.recentSignatures ?? []);
  const types = options.gameType ? [options.gameType] : shuffle(rng, GAME_TYPES);
  const seen = new Set<string>();
  for (let round = 0; round < 4; round++) {
    for (const gameType of types) {
      const challenge = generateForType(rng, spec, gameType);
      if (!recent.has(challenge.signature) && !seen.has(challenge.signature)) {
        return challenge;
      }
      seen.add(challenge.signature);
    }
  }
  return generateForType(rng, spec, options.gameType ?? pick(rng, GAME_TYPES));
}

function generateForType(rng: Rng, spec: DifficultySpec, gameType: GameType): GeneratedChallenge {
  switch (gameType) {
    case 'snake': return generateSnake(rng, spec);
    case 'number_snake': return generateNumberSnake(rng, spec);
    case 'pyramid': return generatePyramid(rng, spec);
    case 'house': return generateHouse(rng, spec);
    case 'word_from_picture': return generateWordFromPicture(rng, spec);
    case 'ugly_word': return generateUglyWord(rng, spec);
    case 'connect_correct': return generateConnectCorrect(rng, spec);
  }
}

export function verifyChallengeAnswer(expected: unknown, answer: unknown): boolean {
  // Alternative answer keys (number_snake accepts 1..10 and 10..1).
  if (expected && typeof expected === 'object' && Array.isArray((expected as Record<string, unknown>).anyOf)) {
    return ((expected as Record<string, unknown>).anyOf as unknown[])
      .some((candidate) => verifyChallengeAnswer(candidate, answer));
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(answer) || answer.length !== expected.length) return false;
    return expected.every((value, i) => {
      if (typeof value === 'number') return Number(answer[i]) === value && Number.isFinite(Number(answer[i]));
      if (typeof value === 'string') return String(answer[i]).trim().toUpperCase() === value.toUpperCase();
      return String(answer[i]) === String(value);
    });
  }
  if (expected && typeof expected === 'object') {
    if (!answer || typeof answer !== 'object') return false;
    const e = expected as Record<string, unknown>;
    const a = answer as Record<string, unknown>;
    return Object.keys(e).every((key) => {
      if (typeof e[key] === 'string') {
        return typeof a[key] === 'string' && (a[key] as string).trim().toUpperCase() === (e[key] as string).toUpperCase();
      }
      return String(a[key]) === String(e[key]);
    });
  }
  return expected === answer;
}