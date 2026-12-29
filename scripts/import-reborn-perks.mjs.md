# import-reborn-perks.mjs

One-off importer for the TimeZero Reborn perk table: parses
`import/temp/perks.xml` (one `<O/>` row per perk RANK; a 5-rank perk is 5 rows
sharing `name`) and writes a structured JSON export to `import/reborn_perks.json`
(stays in gitignored, human-supplied `import/`).

- Keeps every raw attribute per rank; parses only self-describing parts:
  requirements (`level`, `pve_points`, `rank_points`, `money`, `pro!`/`pro^`
  profession whitelist/blacklist, `morph!`), costs and UI sections.
- Effects stay as opaque raw ids (`s2`, `shot`, `type`) — deliberately not
  decoded; the output is a reference table, not live game data.
- Usage: `node scripts/import-reborn-perks.mjs [source] [output]` (defaults as
  above); stamps `generatedAt`.
- Pure conversion, no `data/` or client writes.
