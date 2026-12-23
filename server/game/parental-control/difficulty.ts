// Educational difficulty ladder for parental control (grades 1-5, two semesters).
// Every mini-game reads its numeric/word bounds from here; grade 1 semester 1
// starts with addition/subtraction inside 10 and easy 4-letter words, while
// grade 5 semester 2 reaches four-digit mixed arithmetic and long words.

export const GRADE_MIN = 1;
export const GRADE_MAX = 5;
export const SEMESTER_MIN = 1;
export const SEMESTER_MAX = 2;

export type DifficultyKey =
  | '1_1' | '1_2'
  | '2_1' | '2_2'
  | '3_1' | '3_2'
  | '4_1' | '4_2'
  | '5_1' | '5_2';

export type MathOp = '+' | '-' | 'cmp' | '*' | '/';

export interface DifficultySpec {
  grade: number;
  semester: number;
  key: DifficultyKey;
  labelRu: string;
  labelEn: string;
  /** Upper bound for addition/subtraction operands and comparisons. */
  maxNumber: number;
  /** Addition sum ceiling (keeps grade 1 inside 10). */
  maxSum: number;
  ops: MathOp[];
  /** Multiplication table cap (used when '*' is enabled). */
  multiplyMax: number;
  /** Exact divisor cap (used when '/' is enabled, result <= multiplyMax). */
  divideResultMax: number;
  wordLength: [number, number];
  uglyErrors: [number, number];
  connectPairs: [number, number];
}

const SPECS: Record<DifficultyKey, DifficultySpec> = {
  '1_1': {
    grade: 1, semester: 1, key: '1_1',
    labelRu: '1 класс, 1 полугодие', labelEn: 'Grade 1, Semester 1',
    maxNumber: 10, maxSum: 10, ops: ['+', '-'], multiplyMax: 0, divideResultMax: 0,
    wordLength: [4, 4], uglyErrors: [1, 1], connectPairs: [3, 3],
  },
  '1_2': {
    grade: 1, semester: 2, key: '1_2',
    labelRu: '1 класс, 2 полугодие', labelEn: 'Grade 1, Semester 2',
    maxNumber: 10, maxSum: 10, ops: ['+', '-', 'cmp'], multiplyMax: 0, divideResultMax: 0,
    wordLength: [4, 5], uglyErrors: [1, 2], connectPairs: [3, 3],
  },
  '2_1': {
    grade: 2, semester: 1, key: '2_1',
    labelRu: '2 класс, 1 полугодие', labelEn: 'Grade 2, Semester 1',
    maxNumber: 20, maxSum: 20, ops: ['+', '-', 'cmp'], multiplyMax: 0, divideResultMax: 0,
    wordLength: [5, 7], uglyErrors: [1, 2], connectPairs: [3, 4],
  },
  '2_2': {
    grade: 2, semester: 2, key: '2_2',
    labelRu: '2 класс, 2 полугодие', labelEn: 'Grade 2, Semester 2',
    maxNumber: 100, maxSum: 100, ops: ['+', '-', 'cmp'], multiplyMax: 0, divideResultMax: 0,
    wordLength: [5, 8], uglyErrors: [2, 2], connectPairs: [4, 4],
  },
  '3_1': {
    grade: 3, semester: 1, key: '3_1',
    labelRu: '3 класс, 1 полугодие', labelEn: 'Grade 3, Semester 1',
    maxNumber: 100, maxSum: 100, ops: ['+', '-', 'cmp', '*'], multiplyMax: 9, divideResultMax: 0,
    wordLength: [6, 9], uglyErrors: [2, 2], connectPairs: [4, 4],
  },
  '3_2': {
    grade: 3, semester: 2, key: '3_2',
    labelRu: '3 класс, 2 полугодие', labelEn: 'Grade 3, Semester 2',
    maxNumber: 1000, maxSum: 1000, ops: ['+', '-', 'cmp', '*', '/'], multiplyMax: 12, divideResultMax: 9,
    wordLength: [7, 10], uglyErrors: [2, 3], connectPairs: [4, 5],
  },
  '4_1': {
    grade: 4, semester: 1, key: '4_1',
    labelRu: '4 класс, 1 полугодие', labelEn: 'Grade 4, Semester 1',
    maxNumber: 1000, maxSum: 1000, ops: ['+', '-', 'cmp', '*', '/'], multiplyMax: 20, divideResultMax: 12,
    wordLength: [8, 11], uglyErrors: [2, 3], connectPairs: [5, 5],
  },
  '4_2': {
    grade: 4, semester: 2, key: '4_2',
    labelRu: '4 класс, 2 полугодие', labelEn: 'Grade 4, Semester 2',
    maxNumber: 10000, maxSum: 10000, ops: ['+', '-', 'cmp', '*', '/'], multiplyMax: 25, divideResultMax: 15,
    wordLength: [8, 12], uglyErrors: [3, 3], connectPairs: [5, 5],
  },
  '5_1': {
    grade: 5, semester: 1, key: '5_1',
    labelRu: '5 класс, 1 полугодие', labelEn: 'Grade 5, Semester 1',
    maxNumber: 10000, maxSum: 10000, ops: ['+', '-', 'cmp', '*', '/'], multiplyMax: 30, divideResultMax: 20,
    wordLength: [9, 13], uglyErrors: [3, 3], connectPairs: [5, 6],
  },
  '5_2': {
    grade: 5, semester: 2, key: '5_2',
    labelRu: '5 класс, 2 полугодие', labelEn: 'Grade 5, Semester 2',
    maxNumber: 10000, maxSum: 10000, ops: ['+', '-', 'cmp', '*', '/'], multiplyMax: 40, divideResultMax: 25,
    wordLength: [10, 14], uglyErrors: [3, 4], connectPairs: [6, 6],
  },
};

export const DIFFICULTY_KEYS = Object.keys(SPECS) as DifficultyKey[];

export const DEFAULT_DIFFICULTY: DifficultyKey = '1_1';

export function parseDifficulty(value: unknown): DifficultyKey {
  if (typeof value !== 'string') return DEFAULT_DIFFICULTY;
  return value in SPECS ? (value as DifficultyKey) : DEFAULT_DIFFICULTY;
}

export function isValidDifficulty(value: unknown): value is DifficultyKey {
  return typeof value === 'string' && value in SPECS;
}

export function difficultySpec(value: unknown): DifficultySpec {
  return SPECS[parseDifficulty(value)];
}

export function difficultyLabel(value: unknown, lang: 'ru' | 'en' = 'ru'): string {
  const spec = difficultySpec(value);
  return lang === 'en' ? spec.labelEn : spec.labelRu;
}
