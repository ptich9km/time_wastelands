# words.ts

Curated Russian word bank for the language mini-games (the data itself is Cyrillic; this doc is English-only).

## Exports
- `WordEntry { word, split: [first, second], pictureKey }` — a two-syllable split for the connect game and a picture key drawn client-side from SVG data, never baked emoji.
- `WORD_BANK` — several dozen common short words with splits and picture keys.
- `CONNECT_EXTRA_WORDS` — additional entries only used to build connect-pair distractors.
- `wordsForLength(min, max)` — bank entries filtered by word length.
- `connectWordsForLength(min, max)` — bank plus extras, for pair generation.

## Gotchas
- Words are sent inside the challenge payload — the UI never hardcodes answers or the bank.
