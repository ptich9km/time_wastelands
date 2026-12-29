# validate-data.ts

CLI entry for `npm run validate-data`. Calls
`loadGameData(path.resolve('data'))` — the full parse +
crossValidate pipeline from server/schemas/loader.ts — and exits
0 on success, 1 with the collected validation errors.

Known benign output: ~16 non-fatal `levelRange` warnings are
expected and must not be "fixed" (see repo AGENTS notes). Any hard
failure here means the server would also refuse to boot.
