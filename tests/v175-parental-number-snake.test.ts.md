Pins the parental-control minigame set: number snake, word games, rewards.

- Number snake: fourth game in the rotation; deals a shuffled 1..10 permutation that is not already solved; both directions store as alternative answer keys; ascending and descending both verify, while wrong order, short rows and foreign-game answers reject; the anyOf wrapper never triggers for regular payloads.
- Word from picture: deals exactly the word's letters shuffled without decoys; verification is case-insensitive.
- Gate flow: ascending solves by sorting the dealt row; descending uses the same single-use pass contract; every difficulty key can issue number_snake from the store.
- Pyramid of examples: grade 1 builds a light 1/1/2 pyramid, grades 2+ use 1/2/4; wrong blank values reject.
- Connect the word: picture cards deal with a mapping that rebuilds real words; every grade has a 50+ word pool; the bank stays consistent (2-part splits, unique words).
- Rewards: a weapon gifts only in the 2% band, an armor part in the following 10% band, resources outside the bands.

Fixtures: port-0 Fastify (parental routes + guard), session cookies, :memory: DB, word-bank helpers, fs-loaded data/i18n.
