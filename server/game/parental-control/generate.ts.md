# generate.ts

Server-authoritative puzzle generator for the six educational mini-games. A challenge payload carries everything needed to render the task; the answer key never leaves the server.

## Exports
- `MATH_GAMES` (snake, number_snake, pyramid, house), `RUSSIAN_GAMES` (word_from_picture, ugly_word, connect_correct), `GAME_TYPES`, `GameType`.
- `Rng`, `defaultRng()` — crypto-backed random.
- `ChallengePayload` — discriminated union of task shapes (snake steps, shuffled ordering tiles, pyramid rows with exactly one blank per example, house comparisons, picture word, syllable split, connect pairs).
- `generateChallenge(options)` — builds a payload from the difficulty spec; avoids recently issued signatures so tasks do not repeat frequently.
- `verifyChallengeAnswer(expected, answer)` — server-side check (numbers compared numerically, strings normalized).

## Gotchas
- Difficulty drives arithmetic bounds and word length via `difficulty.ts` and the word bank in `words.ts`.
- Verification is server-only: never trust a client-side score.
