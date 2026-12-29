# difficulty.ts

Educational difficulty ladder for parental control: grades 1-5, two semesters each (10 keys). Every mini-game reads its numeric/word bounds from here — grade 1 semester 1 is addition/subtraction within 10 and 3-4 letter words; grade 5 semester 2 is four-digit mixed arithmetic and long words.

## Exports
- `GRADE_MIN/MAX`, `SEMESTER_MIN/MAX`, `DifficultyKey` ('1_1'..'5_2'), `MathOp` ('+'|'-'|'cmp'|'*'|'/').
- `DifficultySpec` — maxNumber, maxSum (sum ceiling), ops, multiplyMax (table cap), divideResultMax (exact divisor cap), wordLength range, uglyErrors and connectPairs counts, ru/en labels.
- `DIFFICULTY_KEYS`, `DEFAULT_DIFFICULTY = '1_1'`, `parseDifficulty(value)` (fallback default), `isValidDifficulty`, `difficultySpec(value)`, `difficultyLabel(value, lang)`.

## Gotchas
- `*` and `/` only become available when their caps are > 0 — generators filter via this rule, never hardcode.
