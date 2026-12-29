# server/i18n/index.ts

Purpose and role: server-side i18n. Loads `data/i18n/ru.json` and `en.json`,
validates them with `I18nFileSchema`, and exposes module-level dictionaries
for translation lookups.

## Exports

- `type Langs = { ru: I18nFile; en: I18nFile }`, `type Lang = 'ru' | 'en'`.
- `loadI18n(dataDir): Langs` — parses and Zod-validates both files, then
  throws when the ru/en key sets differ (lists missing keys in both
  directions). The error message is in Russian (server operator-facing).
- `setI18n(dicts)` — stores the dictionaries in module state; must be called
  before any lookup (server boot calls `loadI18n` then `setI18n`).
- `t(key, lang, params?): string` — returns the translation with `{name}`
  placeholders replaced; a missing key logs a warning and returns
  `[missing:<key>]` instead of throwing. Throws if dictionaries are unset.
- `getDictionary(lang): I18nFile` — raw dictionary access (same throw guard).
- `getLangs(): Lang[]` — copy of `['ru', 'en']`.

## Gotchas

- `t` is deliberately tolerant of missing keys (warn + placeholder), while
  key-set parity at load time is a hard failure — `npm run validate-i18n`
  pins the same invariant.
- Single global dictionary store: tests that load another dataset must call
  `setI18n` again.
