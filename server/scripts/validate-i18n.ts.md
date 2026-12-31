# validate-i18n.ts

CLI entry for `npm run validate-i18n`. Calls `loadI18n` from
server/i18n.ts over data/i18n/ and exits 0 printing the key counts
for ru and en; on missing/mismatched keys it exits 1 with the
errors. Guarantees ru/en key parity (identical key sets) — a
contract every user-facing string must keep.

v1.99.3: the validator also rejects Cyrillic values in en.json (key parity
alone misses untranslated strings). Fails with a sample of up to 20 offending
keys; ru.json is intentionally the Cyrillic source of truth.
