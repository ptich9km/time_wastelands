Pins the army-tag loot log line, UI palette and README content.

- `battle.log.loot_army_tag` appears in the log when a tag really drops, with the {mob} substitution present in ru and en.
- The tag tooltip exists in both dictionaries and is used in the UI; CSS defines the final palette.
- README ships the final title, disclaimer and three launch commands.

Fixtures: fs-loaded data/i18n plus fs checks on CSS and README; :memory: DB only for the loot drop. No HTTP server.
