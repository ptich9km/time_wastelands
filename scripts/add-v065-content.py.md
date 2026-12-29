# add-v065-content.py

v0.65 content pass: adds two office contracts for the empty level 4-6 band
(`pepel_sweep` USA, `caravan_convoy_guard` China), one kill-the-opposing-patrol
quest per faction (4 factions), and the `radio_deal` follow-up quest promised
by the `radio_voice` interlude.

- Outputs: `data/missions.json`, `data/quests.json`, `data/i18n/{ru,en}.json`.
- Idempotent: missions and quests are only appended when their id is missing;
  i18n keys use `setdefault`, so existing translations are preserved.
- Faction quests are given by `<faction>_quartermaster` NPCs, require level 4
  and pay reputation + ammo.
- Room compositions are static (authored mob lists), unlike the generated
  `level_*` missions from `add-level-missions.mjs`.
