# Current state

Updated: 2026-12-09
Branch: `master`
Last pushed commit: `f009a4e` (`feat(workshop): move recipe training into the workshop and stretch gear to 22 levels`).
Pending commit: none.

## Closed

- Equipment stretch v0.28: `item.level` is now the tier (1–8) and `item.requirements.level` the character gate. Armour is class-staggered (tier 8 = 20/21/22); the 39 imported sets were folded into tiers 6–8 as alternatives. Weapons use a per-category ladder (pistols end at 6, rifles run to 22). Recipes and scrolls follow the item gate; tiers 7–8 are offer/caravan stock; scroll drops now scale with mob level (3% ordinary / 20% golden / 30% boss). Art order for Gauss/RPG/energy weapons: `art_extraction/32-high-level-weapons.md`.
- Sources v0.27: every recipe has a learning source and every weapon/backpack/consumable is obtainable; the invariant is pinned by `tests/v027-content-sources.test.ts`. The seven backpack recipes joined the workshop catalog (78 offers), four legacy generic guns and two medical goods went to the common shop counter, and `psi_kit_perfect` got an L18 recipe granted by `psi_awakening`.
- Workshop v0.26: recipe learning moved from NPCs into the third workbench tab («Обучение», `data/training.json`, one catalog for every workshop, `POST /api/craft/train`). No recipe is `starter` any more: the tutorial chain hands out thread/rope/bandage/medkit/leather jacket/ammo/duffel, `workshop_backpack` teaches the canvas pack + duffel, the psi profession quest `psi_awakening` teaches both psi kits on turn-in. Quest choices are data-driven (`choice` + `startRecipes` + `rewards.recipes`): `workshop_weapon` replaces the four single-weapon quests with a pick of four, and the new `workshop_armor` gives the full level-1 set of the chosen class (light/medium/heavy). `craft_bandage` closes the cloth chain. Every city reports shop/bank/hospital/workshop/arena and the Arena works outside Zarya; the caravan stop is a trade post with `crafting` and `bank` flags (workshop + bank, no arena). Art order: `art_extraction/31-workshop-and-tabs.md` (workshop background + tab icons, not generated yet).
- Battle damage v0.25: on 32×16 fields the floating damage layer now spans the full map instead of the 840px viewport, so hit numbers are visible across the whole field. The roster stays visible and expanded, and melee AP is labelled as a strike.
- Battle UX/backpacks v0.25: the roster stays expanded and visible on short screens; melee AP is labelled as a strike; POI loot floats green over the searched prop. Spare backpacks are sellable/droppable, the last one is guarded by `last_backpack`, and unequipping a backpack counts the bag as one of five pockets (four content rows). The shop quotes backpacks at the equipment rate.
- Battle/professions v0.25: melee weapons label their AP cost as a strike (`weapon_card.melee`, `plan.melee`, inventory `ap_melee`). Engineer and Psionik carry `minLevel: 6`; the schema, choose/change entity paths and REST return `level`, and the profession modal shows a locked card note below level 6 without resetting existing characters. The character sheet renders a blue psi bar for Psionik/awakened characters.
- Location overlay/POI v0.25: POI props use a collision-checked 3-slot grid (74% band), the atlas is re-cut with magenta despill and ground-shadow neutralization, and site pools are terrain-specific (road/mine/ruins/waste/camp). `atlas_poi_props2` supplied `ruin_breach`, `footprints` and `anomaly_spot`; `ruin`/`tracks`/`anomaly` now show matching art. The map panel drops the description meta line and puts danger next to the action buttons. `atlas_poi_props1` supplies the caravan/faction/stalker vignettes in `client/assets/scene/`; they sit between the title and event chip, and caravan/solo join actions are wired. Place metadata (type/danger, faction, event, About) sits in the action menu, not on the painting; location-battle title is neutral and says when the viewer has not joined.
- Backpacks v0.23: hides process into thread/rope (`craft_thread` 1→2, `craft_rope` 2→1), all 126 armor recipes use the textile chain, and nine backpacks (duffel → named) grant inventory cells and carry weight. One stack is one cell; without a backpack only five pocket rows for gear/ammo/clothing/consumables, while `misc`/`recipe` need a backpack. Removing a backpack is blocked if materials would be stranded. Quality scales only `capacityKg`. The starter duffel comes from `wake_up` and is bound; `workshop_backpack` asks for a canvas pack. Cell checks cover shop, craft, quests, missions, contracts, caravans, bank, POI and dungeons; battle overflow is reported instead of silently deleted. Old saves receive an equipped duffel via `backpack_v023_migrated`. Art: `art_extraction/26-backpack-atlas.md`; thread/rope icons are temporary.
- Navigation v0.22: global `#game-nav` (Character/Location/Map/Quests) with active section, clickable nearby heading, 340 px rail reservation, duplicate buttons removed, quest→map focus, foreign locations show a route instead of a dead-end preview, tabs/filters/expanded recipe/scroll persist across screens, and browser history with an active-battle Back guard.
- Effective stats v0.21: `server/game/items/display.ts` serializes the effective weapon/armor instance (upgrades, quality, critical wear) alongside `baseItem`; inventory, bank, doll and battle card show `4 гекс. (+1)` in green and wear penalties in red. The equipped weapon includes perk range/damage. `battleHighlight` and `fireFlare` use `effectiveWeapon` + perk range, arms armor reaches `equipment.armor.arms`, PvP shots use target armour quality/set bonuses, carry capacity includes the set STR bonus. Set HP is battle-only: out-of-battle healing caps at persisted `hp_max`, and `sync.ts` clamps post-battle HP to it (v0.22 CHECK fix). Perk chains were verified to stay multiplicative as pinned by `v06-perk-balance`/`v06-ranks-psi`.
- Inventory drop v0.22: `POST /api/inventory/drop { inventoryId, qty? }` removes part or all of a stack immediately (no world pickup); equipped items and invalid quantities are rejected. The detail panel has a «Выбросить» button with a quantity field for stacks, and the reply updates weight/slots.
- Corpse cleanup v0.22: dead enemies leave the battle map and roster one round after their death is first rendered. The server still keeps dead participants for XP/loot/sync; only the client view is filtered.

- Quest UX v0.21: the quest log, right-rail tracker and NPC dialog share one taxonomy/comparator. Available quests sort by next chain step → takeable → local → category (prologue, story/workshop, faction, side) → level → chain step → name; active quests put the current location first and then the closest to completion. The API now exposes concrete requirements, giver location and `reputationFactionId`, so locked cards say “Нужен уровень N / Сначала выполните X / Только для фракции Y”. Explore quests auto-complete when accepted at their target, accepting a talk quest in the NPC dialog fires the talk hook immediately, filter buttons show exact counts, and the NPC dialog shows objectives/rewards and refreshes the tracker after a mutation.
- Battlefield v0.21: Arena stays 16×8, all other battles use 32×16 and scroll horizontally at natural token size; hexes are vertically squashed (`HEX_Y_SCALE = 0.8`), field cover is generated in validated clusters, and the right column shows weapon/character cards. The bottom quickbar has six slots (1–6) for weapon, medkit and abilities. Ammo selection is a real `selectAmmo` action with per-item pools and per-item settlement.
- Bank stacking v0.21: withdrawing or depositing stackable items now merges into the existing inventory/bank stack (including ammo loose rounds); weapons and armor remain separate instances.
- Set tooltips v0.21: inventory detail and paper-doll tooltips show 3/4/5-piece bonuses, and equipping/unequipping re-reads the character so `setBonuses`, stat breakdowns and HP/AP update immediately.
- UI theme v0.21: dark parchment scrollbars and a global `.game-tooltip` replacing native white title tooltips; set bonuses are green and item names use quality colors.
- Character sheet v0.21: the separate set-bonus line was removed from the stats panel (tooltips keep the details), and a primary «Текущая локация» button opens city/local services without going through the world map.
- Quest log v0.21: accepting a quest now feeds the grouped API payload to `splitQuestGroups`, so the accepted quest appears on the active tab instead of an empty «Нет квестов».
- Panel icons v0.21: `art_extraction/25-panel-icon-atlas.md` defines a 2048×2048 6×6 atlas of 36 themed navigation/service/battle/stat icons. The actual `import/23-ui-icon-atlas.png` sheet is cut into `import/panel_icons/` and copied to `client/assets/icons/ui/`; the `service_caravan` panel still carries a Qwen watermark. The icons are wired into topbar, character navigation, city services and the battle command bar.
- NPC flee v0.21: mobs never flee. The AI branch, `fleeAtHpPct`/`fleeApThreshold`/`coverAware` config and engine handling were removed; only the player can flee.
- Event ally v0.21: `solo_stalker_ambush` spawns a friendly `stalker_ally` on the player side; the AI targets the nearest side, and human bandits/marauders guarantee some ammo and clothing loot.
- Procedural POIs v0.21: non-city locations materialize 1–3 hidden points of interest; searching pays resources/ammo/medkits/tags or starts an ambush. A searched point respawns after 10 minutes (or the full set if all were searched). `location_pois`, `server/game/world/poi.ts`, `POST /api/pois/:id/search`, location `pois` and the location-screen section are live.
- Battle display fixes v0.21: wide-map floating damage labels use the full map width instead of the viewport; damage numbers are red.
- Battle roster v0.20: participants moved below the map (`map → roster → commands`), sorted by turn order, current actor highlighted with a ▶ marker; collapse toggle kept.
- Weapon SFX v0.19: CCO firearm/reload samples are trimmed into `client/assets/audio/sfx/weapons/`; `audio.js` preloads and maps category+tags to pistol/rifle/carbine/smg/sniper/shotgun/mg and three reload classes, with synth fallback. Credits in `docs/audio-credits.md`.
- Battle UI v0.18: full-width board, HUD (round/phase, AP pips, HP/psi bars, weapon), grouped command bar with AP badges, collapsible roster chips, bottom log drawer with filters, popover pickers and hover path-cost hints. The 320px side column was removed.
- Tactical plan queue v0.17: actions are collected client-side and executed in one `POST /api/battle/:id/actions` batch; `endTurn` must be last, partial failures return the state and index. Ground shots (`shoot` with `to`) and U/Delete plan editing are wired. No executed-turn rollback, matching TZ's planning semantics.
- Active abilities v0.16: 11 psi powers (area Supernova/Inferno, Viper bite poison, Distant cure, Barricade) and 6 profession actives, all behind level/profession/prerequisite gates. Hex targeting, ally healing, dynamic barricades, PsiKit items and out-of-battle psi regeneration are wired and tested.
- All six robot atlases are animated. All 30 ordinary mob atlases are cut into `client/assets/mobs/<id>/` (15 frames each) and wired through `client/js/battle/mob-sprites.js`: the 19 level 1–6 base mobs plus the 11 high-level sheets from `art_extraction/24-mob-animation-atlases.md`. Seven base sheets came as 2752×1536 landscape 4×4 grids, the rest are 2048 square; both use `cut-grid --cols 4 --rows 4`. The seven boss-tier sheets (`bandit_warlord`…`spore_god`) are in `client/assets/bosses/<id>/` (35 frames each) and registered in `boss-sprites.js`; `spriteId` fallbacks were removed from all eighteen high-level `data/mobs.json` entries.
- Player armor animation is wired through `playerSpriteDir(gender, armorClass)`.
- 15 music tracks are converted and the weighted shuffle player is active.
- Faction oath quests, quest-chain navigation and quest availability filters are implemented.
- The right rail is persistent across in-game menus.
- README and stale art notes were corrected.
- Profession bonuses are honest: Stalker dodge, Psionik psi power, Trader +15 HP, signed effect text.
- Inventory weight is real, shown in kg, and above 50% load it reduces battle AP.
- Character doll shows totals, greens buffed values and gives a 2 s-delayed breakdown tooltip.
- Scenario-master events no longer promise dead battles: faction call and hard job are real solo fights; caravan template removed until real caravans spawn; legacy fake rows expire on poll.
- Solo mine bosses now spawn lazily (one global boss, 90-minute interval) without the co-op lobby.
- Caravan intercept buttons appear on roads, not only in cities; caravan battles draw a truck and level-7+ escorts include a leader.
- New characters start with 1 perk point; Steel Skin and other perk armor now appear on the paper doll.
- Level-ups grant 5 free stat points; the sheet shows descriptions, free points and + buttons; item `statBonuses` feed the green breakdown.
- Bank deposits/withdrawals accept partial stack quantities and preserve ammo rounds.
- Quest objectives show target names and locations; explore quests no longer say only «доберитесь».
- Language buttons are limited to auth/character-select; stat spending now updates the shell's cached character.
- Armor sets use 3/4/5-piece tiers with per-set thematic stats; quality scales only AP/stat (+1, cap +2), while per-piece armor keeps its 1.00/1.15/1.30/1.50 multiplier.
- The workbench is compact: recipes are collapsed, armor is grouped by set, and hover shows the 3/4/5 bonus preview; craft stays inside the expanded card.
- Clicking a quest in the right rail opens the quest log on the owning tab, highlights the card and scrolls to it once.
- The skills panel now sits directly under the character dashboard instead of below the tall inventory, so it is visible without hunting.
- Out-of-battle regeneration is live: every online character heals `4 ? level` HP per minute, `last_regen_at` gates one tick per minute, and offline gaps pay nothing. The Restoration chain (×1.25/×1.5/×2) improves it; combat is unaffected.
- The world map is now the TZ 360×360 rectangle (`-179..180`), with connections as roads instead of grid adjacency; the map screen draws an SVG field with markers and coordinate corners.
- Level cap is 22; 1–10 keep the legacy XP curve, 11–21 use table thresholds, free stat points stop at 50, and the character sheet shows the next XP or the maximum level.
- High-level content reaches mobs 25: 18 new mobs, four zones (9–25), 39 armor sets (195 pieces) and 39 TZ weapons up to level 21. High-level icons/sprites reuse the existing paid assets under new ids.
- `rusty_key` is a 5–21 city: level 7–14 gear rotates in its shop, level 15+ is offer/caravan/boss loot. Armor-set quality drops now reach level 21.

## Next

1. Decide the five open questions in `docs/economy-plan.md` (NPC seed depth, player stock lifetime, front tokens, heat decay, faction weapon sources), then implement the economy slices.
2. Generate and cut the two assets of `art_extraction/32-high-level-weapons.md` (Gauss snipers, RPG/heavy, energy/plasma) — without them the energy branch has no models for character levels 6–16.
3. Generate and cut the two assets of `art_extraction/31-workshop-and-tabs.md` (workshop interior 1920×1080 + three tab icons) and wire them into `craft.js`/`style.css`.
4. Generate and cut the sheet from `art_extraction/30-textile-profession-icons.md` (thread + rope + `stalker`/`trader`/`scavenger` profession icons, one 4×2 sheet). After cutting: copy `thread`/`rope` into `client/assets/icons/loot/` and the three profession icons into `client/assets/icons/professions/`, then add those three entries to `PROFESSION_ICON_IMAGES`.
5. Give the new boss-tier mobs real abilities: their `special`/`phase` clips exist, but `data/mobs.json` still has empty `abilities` for them.
6. The five reserve species in doc 24 §5 (`rad_slug`, `tunnel_worm`, `scrap_drone`, `hive_matriarch`, `ghoul_stalker`) are not in the game data yet; add entries only when their mechanics exist.
7. Robot laser mechanic: telegraphed line, one-turn delay, 2–3 turn cooldown, short direct shot while cooling down.
8. Non-city interactive hotspots.
9. Client `strict` / JSDoc backlog.
10. Lint/CI and HTTPS git credentials.
11. Recalculate old saved characters after profession HP changes if needed.

## Known issues

- HTTPS push fails through the VS Code credential helper; SSH push works.
- An old load-test server may still run on `127.0.0.1:3101` with `/tmp/opencode/loadtest2.log`. It is separate from the game on `:3000`.
- `tsx watch` can die if it restarts while `data/quests.json` and `server/schemas/quests.ts` are temporarily inconsistent. Restart by touching `server/index.ts`.
- `npm run validate-data` prints 10 expected non-fatal `levelRange` warnings; do not “fix” them without a separate balance task.
- Set HP/AP and dodge live in the `GET /api/character` reply and the battle participant; they do not rewrite `characters.hp_max/ap_max`, so out-of-battle rest and regeneration still cap at the persisted maximum. Set dodge applies to mob attacks, not PvP shots.
- Online regeneration needs a live client poll: closing the tab or hiding it for more than two minutes stops the ticks, and battle time never pays regeneration.
- `README.md` is a high-level overview, not an exhaustive spec; executable code and tests win.
