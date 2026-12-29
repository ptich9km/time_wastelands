Pins mob animation atlases and faction armor skins (fs + battle data).

- The five new monsters ship 15 48x48 frames each, with Qwen originals kept in `import/`.
- Every faction x class armor skin ships a 30-frame 128x128 (5x6) atlas.
- Faction skins belong to patrols, not the player: characters.faction_id is never copied onto the player participant, while faction patrol mobs get their faction and armor class skin.

Fixtures: fs art checks plus buildBattleState under runWithCharacter on :memory: DB.
