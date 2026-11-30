# Repository notes

## Source of truth
- `README.md` stops at stage 5d-fix and is stale for battle (still mentions polling and a removed test button). `specs/spec-10b.txt` is the last spec file in the repo; the v0.2 perk work (B1a/B1b) has no spec file, so executable code and tests are the contract. Executable code wins over prose.
- No bundler: `client/` is served as static ES modules by `server/index.ts`. `npm run build` runs `tsc` (server/tests) and `tsc -p client/tsconfig.json` (JSDoc + `checkJs`); no JS is emitted.
- No lint, formatter, CI, pre-commit, or `opencode.json` config exists here.

## Commands
```bash
npm i
npm run validate-data
npm run validate-i18n
npx tsc --noEmit          # server + tests only
npm run typecheck:client  # client JS via JSDoc + checkJs
npm run build             # both typechecks
npm test                  # vitest run, all suites
npx vitest run tests/stage6a.test.ts
npx vitest run server/game/battle/__tests__/engine.test.ts
npx vitest run tests/client-screens.test.js tests/client-hex-parity.test.js
find client/js -name '*.js' -exec node --check {} \;
```
- Tests are self-contained: Fastify listens on port 0 and DBs are in-memory; no running server or seeded DB needed.
- Node version matters: `better-sqlite3` in `node_modules` is built for Node 22 (`NODE_MODULE_VERSION` 127). Running tests/dev under the system Node 26 (147) fails with a module ABI error, not a code error. Verified working invocation: `npm exec --yes --package=node@22 -- node node_modules/vitest/vitest.mjs run` (same `--package=node@22 -- node ...` trick works for `typescript/bin/tsc` and `tsx`).
- `npm run sim` runs 10k battle simulations; its balance warnings are informational, not test failures.
- Human launchers: `start-game.cmd` (Windows, wrapper for `scripts/start-game.ps1`) and `start-game.sh` / `start-game.desktop` (Linux). They find or download Node 22 into `.tools/node` (gitignored), install deps / rebuild `better-sqlite3` when the ABI does not match, start `tsx watch server/index.ts`, open `http://localhost:3000`, and print Russian messages. Windows switches: `-NoBrowser` / `-NoWatch`; Linux switches: `--no-browser` / `--no-watch`. Do not replace them with `npm run dev` in docs — `npm run dev` still requires Node 22 in `PATH`.
- Root `tsconfig.json` includes only `server` and `tests`; `client/tsconfig.json` typechecks `client/js/**/*.js` with `allowJs` + `checkJs` (no emit). Client `strict` is intentionally off until the JSDoc backlog is annotated; DOM-property and signature errors are still caught. `tests/client-*.test.js` are JS and outside tsc, but Vitest runs them.
- `jsdom` is a devDependency for DOM tests. `tests/client-screens.test.js` opts in with `// @vitest-environment jsdom`; plain node tests stay in the default environment. `tests/client-hex-parity.test.js` compares `client/js/battle/hex.js` with server `hex.ts` / `los.ts` / `formulas.ts` — keep it green when touching either side.

## Data and i18n
- `data/*.json` and `data/config/battle.json` are Zod-validated at server startup; invalid data exits the process.
- `data/i18n/ru.json` and `en.json` must have identical key sets. Add every new user-facing string to both.
- Server calls `setI18n()` at boot; the client caches its dictionary and refreshes it only on `setLang()` (startup or language switch). After editing i18n/data, restart `npm run dev` and hard-reload the browser.
- `npm run validate-data` currently prints two expected non-fatal `institute_9` `levelRange` warnings; do not “fix” them unless asked.

## Art generation (user rule)
- Everything supplied by the human for the game (original assets, generated atlases, reference images) lives **only** in `import/`. Do not copy it into the repo root, `client/assets/`, or docs. `client/assets/` holds only extracted runtime sprites produced from `import/`; keep that boundary clean so the repo does not become a junk drawer.
- When asking an image model for art here, always request a game sprite sheet / atlas, never an illustration or poster. Explicitly forbid small and narrow elements (chains, wires, thin barrels, thin branches, micro bolts); require chunky silhouettes that survive 32×32 / 48×48 / 128×128.
- Kimi atlases: 2048×2048 PNG, flat magenta `#FF00FF` chroma key, fixed grid, no text/labels/shadows/grid lines. Transparent PNG is produced by cutting the keyed background with `art_extraction/tools/sprite_tools.py`, not by trusting model alpha.
- Prompt set and data-to-panel mapping: `art_extraction/05-kimi-atlas-prompts.md`. Battle art v0.4 (player animation, wide location/dungeon backgrounds, clickable hotspot notes) is `art_extraction/06-battle-art-prompts.md`. Pipeline and failure cases: `art_extraction/01-pipeline.md` — `04-toolbox.md`. No art-generation skill is installed in this repo.
- Section 10 of `05-kimi-atlas-prompts.md` is the 8-character portrait atlas (4 female + 4 male, 4×2 grid, 128×128 cut). Runtime sprites live in `client/assets/portraits/`; IDs are mirrored in `client/js/portraits.js` and `server/game/entities/character.ts` (`tests/client-portraits.test.js` keeps them in sync). `characters.portrait` is chosen on the creation screen, filtered by gender, and shown on the selection/character screens; old rows migrate to a gender-appropriate default.

## Runtime and DB
- `server/index.ts` is the real entry: load data/i18n → open DB → register REST + WS routes → serve `client/` statically on fixed port 3000.
- Only one character exists (`id = 1`) in `game.db` (WAL mode). Tests use `:memory:`.
- `openDb()` applies explicit migrations for `battle_sessions.synced_at` and `rewards_json`; `CREATE TABLE IF NOT EXISTS` alone will not add columns to old DBs.

## Battle wiring
- REST: `/api/battle/start`, `/api/battle/:id/action`, `/api/battle/:id/abandon`, `/api/battle/:id/highlight`. WS: `/ws/battle/:id?lang=ru|en` emits `state`, `update`, `end`.
- Post-battle HP/XP/loot/ammo sync is server-side in `server/game/battle/sync.ts`; do not duplicate it in the client.
- Stage 6b work is client-only except i18n keys. Do not rewrite WS, sync, or engine for UI/polish tasks.
- Client router is `client/js/main.js` (create / character / map / location / inventory / battle-map) and keeps the `?battle=<id>` deep link.
- v0.3 single-tab lock: `client/js/tab-lock.js` is awaited in `init()` before any game API call. Web Locks is primary; a localStorage heartbeat (2s beat, 8s stale) is the fallback. `renderCurrent()` is gated by `tabLocked`, so a blocked tab never renders screens. The overlay uses `ui.tab_lock.*` keys. Do not move `loadCharacter()` / `getHealth()` before `acquireTabLock()`.
- `client/index.html` loads `style.css` then `battle.css`, then `main.js` as a module.
- Battle animations/sounds are derived from WS state diffs in `detectEffects()` (`client/js/screens/battle-map.js`). No HP/log delta means no effect by design. The result overlay is deliberately delayed ~900 ms so the hit/death animation and HP-bar transition remain visible.
- Battle attack UX: clicking a live mob while idle enters shoot mode and opens the zone picker; after a successful strike the picker stays attached to the same living target while AP >= 8, so another zone click repeats the attack. The toolbar button is labelled «Атака»/`ui.battle.button.shoot` (the internal action is still `shoot`). The engine's melee AP cost comes from `battle.json` `apCosts.shootMelee`, not `items.json` `apCost`.
- v0.4 battlefield size: `start.ts` uses `16×8` (`MAP_WIDTH` / `MAP_HEIGHT`), not the old 10×10. It gives the SVG a ~2.5:1 viewBox close to the TimeZero 1004×400 battle window. The battle screen widens the page shell via `body:has(.battle-screen)` in `battle.css`; `hexSize` alone does not change rendered size because the SVG scales to its container.
- `client/js/battle/hex.js` is a manual port of server `hex.ts` / `los.ts`; keep both in sync when touching movement or LOS.
- v0.3 AI: `decideMobAction` moves a ranged mob one hex away (`findRetreatStep`) when `distance < weaponRange` and `ap >= move + attack`. The step must keep LOS and stay inside weapon range; otherwise the mob shoots. Do not remove the AP gate — without it mobs kite forever and melee players never get a turn.
- v0.3 consumables: `effect.buff = { apBonus }` + `durationRounds`. `useItem` immediately adds AP and pushes an effect with id = item id (re-use refreshes). `runEnemyTurn` starts each round with `apMax + effectNumber(effects, 'apBonus')`; the effect ticks down at round end. The client item filter must include `effect.buff` (and use `cure.length`, because `[]` is truthy).
- The character screen still has the dev-only “Начать тестовый бой” button (`startTestBattle()`), despite comments claiming it was removed in stage 6.
- Out-of-battle healing is outside the battle stack: `POST /api/character/rest`, `/api/character/heal`, `POST /api/inventory/use` (`specs/spec-06b-fix.txt`). `characters.last_rest_at` also needs the explicit migration in `openDb()` for old DBs.

## Stage 7 (spawn / encounters)
- `server/game/world/spawn.ts` (`rollEncounter`) needs `mobs` passed in — the spec signature omits it, but the level/tags/elite checks are impossible without it.
- `POST /api/travel` returns `battle: BattleState | null`; on encounter the battle is created before `location_id` updates, and an active battle yields 409 `battle_already_active`.
- Elite mobs: `Participant.isElite` carries boosted HP, but the engine looks mobs up by `refId`, so `service.ts` (`mobsForEngine`) feeds elite-adjusted definitions to `applyAction`/`runEnemyTurn` — the engine itself is untouched. Rare-loot bonus in `sync.ts` is gated on `participant.isElite`.
- `markRespawn` stores ISO timestamps; older `world_state.respawn_at` rows use SQLite `datetime('now')` — parse both as UTC (see `parseDbTime` in spawn.ts / location.js).
- `MOB_SPAWNS` in `battle/start.ts` covers 5 mobs (pack encounters); `POST /api/battle/start` still caps manual starts at 3.
- Test gotcha: a constant `Math.random` mock hangs `rollObstacles` (same hex forever) — use a cycling mock; `tests/stage3.test.ts` pins `0.999` to keep travel tests encounter-free.

## Stage 8 (economy / shops / NPCs)
- `data/shops.json` + `data/npcs.json` are Zod-validated and cross-validated in `loader.ts` (shopId/npcId refs, shop location must be `city`, stock itemIds, all NPC/shop i18n keys).
- `shop_state` table: stock/inflation/trend per shop item; `restockIfNeeded` resets it every 15 real minutes (one game day) and picks one random trend item. Rows written before stage 8 use SQLite `datetime('now')` — parse as UTC.
- `getSellPrice` uses `Math.floor`, not the spec's `round` — the acceptance example sells rat_pelt (base 15) for 7.
- Shop/NPC logic lives in `server/game/economy/{shop,npc}.ts`; REST in `server/api/{shop,npc}.ts`. Buying requires the character to stand in the shop's city; begging requires money < 20 AND hp < 30% (checked before the 24h `meta.last_beggar_at` cooldown).
- `GET /api/location/:id` now returns `shopId`/`npcIds`; the shop screen is `client/js/screens/shop.js` (route `'shop'` in main.js), NPC dialog is a modal in `location.js`.
- v0.3: `data/npcs.json` has `training: [{ recipeId, price }]`; Koval teaches the 20 non-starter recipes. Loader validates the recipe IDs, duplicate entries and that a trainer stands in a city. `GET /api/npc/:id` appends `training` with `known/canBuy/error`; `POST /api/npc/:npcId/train { recipeId }` requires the character to be in the NPC's location and returns `{ character, recipeId, knownRecipeIds }`.

## Stage 8-fix (army tags currency lore)
- UI currency is «Армейские жетоны» / «Army tags» — i18n values only; `characters.money`, shop API and prices are untouched. `item.old_coin` strings stay as they are (an item, not currency).
- `army_tag` is a misc ITEM (price 1, tag `currency`), not code-level money. Note: selling it yields `floor(1×0.5) = 0` — kept as spec'd (price 1).
- Mob loot: `loot.guaranteed` is an ARRAY of entries (v0.3), so a mob can carry several guaranteed drops. Humans (rust_digger, both bandits, bandit_shooter) still carry army_tag as a rare entry with `weight 100` (= always); animals 30–50%, spores 10–20%. `collectLoot` iterates the array, and `battle.log.loot_army_tag` is wired in `sync.ts`.

## Stage 9 (progression / weapon skills)
- `data/level_table.json` is the actual TimeZero-Rebirth table (v2.0) with cumulative `perkPoints` (0..9); `superRefine` enforces `apMax = 15+2×end`, `hpMax = 50+5×end`.
- `applyLevelUp` REPLACES `perk_points` with `row.perkPoints` (cumulative, not `+=`); `sync.ts` persists it via `updateCharacter`.
- `characters.perk_points` is added by an explicit migration in `openDb()`; `weapon_skills (character_id, weapon_category, skill, hits)` lives in `schema.sql`. Perk points are display-only until v0.2.
- `server/game/entities/weapon-skill.ts`: skill +1 per 10 successful player attacks (`hits` counter), clamp 0–100. Spec text also says "max skill = character.level" but its own acceptance tests clamp at 100 — the code follows the tests (cap 100).
- Engine stays pure: `applyAction` returns `weaponCategoryHit` on a player hit/crit and accepts `weaponSkillBonus` (0–10, additive in `hitChance`); `service.ts` reads the skill from DB, passes the bonus, and calls `incrementWeaponSkill` after a hit. Mob shots never touch skills.
- `GET /api/character` returns `character` with `perk_points` and `weaponSkills: [{weaponCategory, skill, hits}]` (lazy zeros for pre-stage-9 characters).

## Stage 10a (balance)
- `battle.json`: `per.rangeBonusPerPoint = 10` (effectiveRange used by both hit curve and sniper plateau), `armor.diminishingAfter = 50` / `diminishingFactor = 0.5` (80 → 65), `healLimit.startMult = 1.2`.
- v0.4 hit chance: `zoneMods` always apply, including point blank. Point blank sets the base ratio to 1 instead of returning a hard 100, so torso is clamped to 95 and head/arms/legs are 60/90/80. `PER >= AGI` no longer bypasses the zone penalty; `zoneModsIfPerAboveAgi` was removed from `battle.json` and `HitConfigSchema`.
- `buildBattleState` takes an optional final `BattleConfig` arg; production routes pass `app.gameData.battleConfig`, tests without it load config from `data/`. Heal cap is `floor(hpMax × startMult)`, regen `floor(hpMax × regenPerRoundMult)`.
- `server/scripts/sim.ts` is a full engine simulation (`applyAction` + `runEnemyTurn`, move/shoot/endTurn) with 1000 fights per scenario by default; `SIM_BATTLES` and `SIM_DUNGEONS` override. v0.3 made it level-aware: `makeFighter(db, level)` takes stats/HP/AP/perk points from `level_table`, `LEGAL_PERK_BUILDS` contains only legal builds, and `simulateDungeon` runs rooms back to back without healing. The player policy uses BFS (`stepTowardRange`) because the old greedy step stalled behind walls (200-round fights). Observed (200 fights, after ranged retreat): 1v1 100%, 1v3 ~39%, marauder ~98%, rust_hulk 0%; dungeon runs at `minLevel` 100%. Perks barely move winrate in easy fights but matter at the threshold (~L2 vs 4 rats 1→54%, ~L7 vs 16 marauders 3.5→74%). `tests/v03-sim.test.ts` pins build legality and the level base.

## Stage 10b (polish)
- README.md is the final version (fan-made disclaimer, 3-command launch, stage-10 balance notes).
- `sync.ts` logs `battle.log.loot_army_tag` (with `{mob}`) when `army_tag` is actually in rewards; key exists in both RU/EN dictionaries.
- `specs/spec-10b.txt` is truncated mid-sentence after "3 команды до игры:" — implemented the remaining listed tasks from its title/README context; no literal 30-minute manual session was possible, replaced by HTTP smoke + full test suite.

## v0.2-B1a (perk data, DB, formulas, API)
- `data/perks.json`: 6 perks, 3 branches (`combat`/`survival`/`social`), tiers 1–2. Validated by `server/schemas/perks.ts`: `previousPerks` must exist, sit on a lower tier, and the graph must be acyclic.
- DB: `characters.perk_points` (explicit `openDb()` migration for old DBs, like the other added columns) and `character_perks (character_id, perk_id)` in `schema.sql`.
- `server/game/entities/perk.ts`: `getAvailablePerks` reports ONE reason with priority `taken` → `previous` → `level` → `stats` → `no_points`. `takePerk` validates and writes in a single transaction, then re-applies `recalcDerivedStats` so flat HP/AP perks land in `characters.hp_max/ap_max/hp_current` (battle and UI read the same row).
- `server/api/perks.ts`: `GET /api/perks` → `{ available[], takenIds, perkPoints }`; `POST /api/perks/take { perkId }` → 200 `{ character, perks, takenIds, perkPoints }` or 400 `{ error: not_found | taken | requirements | no_points }`. 404 `no_character` when the DB has no character.
- Perk points from level-ups are cumulative (`applyLevelUp` replaces `perk_points` with the table row, not `+=`). `data/level_table.json` (version `2.0`) carries `perkPoints`.

## v0.2-B1b (perk UI)
- `client/js/screens/perks.js` + route `'perks'` in `main.js`; entry button on the character screen (`ui.character.button.perks`).
- Renders three columns sorted by `tier`, then `nameKey`. Branch icons are emoji (`⚔️ 🛡️ 💬`) — no PNG. Cards show name, tier, description, requirements, status and a take button; the button and card tooltip carry the server `reason`.
- Requirements are displayed from the additive `requirements` field in the `GET /api/perks` reply (added in B1b to `serializePerks`). Keep it if you touch that serializer.
- After a successful take the screen rebuilds from the POST reply and `main.js` refreshes the cached `character` via `onCharacterUpdated` (so `perk_points`/`hp_max` are not stale on the character screen).
- i18n: B1a keys stay `ui.perk.branch.*` / `ui.perk.reason.*`; B1b added only `ui.perks.*` (title, statuses, buttons, requirements, errors, `tier`) and reuses `ui.character.perk_points` for the header. Do not duplicate branch/reason strings into `ui.perks.*`.
- UI tests exist since v0.3: `tests/client-screens.test.js` (jsdom) covers character/perks/shop/craft rendering, the trainer block and the click → API → re-render loop with a mocked `api.js`. `tests/stage-b1a*.test.ts` still cover the perk server only and must stay green.

## v0.3 crafting (recipes_known + craft_jobs)
- `data/recipes.json` version `1.2`: `starter` marks recipes known from the first workbench visit (currently medkit + leather jacket), `craftTime` is seconds (`0` = instant, advanced recipes 20–240).
- `ensureStarterRecipes()` seeds starter rows once and writes `meta.recipes_seeded_v03`; call it from `GET/POST /api/craft` paths (`craft()` also calls it). `canCraft` now checks `recipes_known` and an active job before ingredients.
- `GET /api/craft` returns ONLY learned recipes plus `activeJob`; `POST /api/craft` returns `{ mode: 'instant', output }` or `{ mode: 'job', job }`; `POST /api/craft/claim` returns `not_ready` with `remainingMs` until `finishes_at`.
- `craft_jobs` keeps one unclaimed job per character via `idx_craft_jobs_active` (partial unique index); claim marks `claimed_at` and keeps history. `server/db/craft-repo.ts` owns the SQL.
- Client workbench uses `recipe.recipeId` (the API field), not `recipe.id`; it shows only learned recipes, a live job timer and a claim button. Training rows live in `renderNpcTraining()` in `location.js`.
- Tests: `tests/v03-craft-jobs.test.ts` (entity + REST), plus craft/trainer cases in `tests/client-screens.test.js`.

## v0.4 accounts (auth, up to 6 characters per account)
- `accounts` (login COLLATE NOCASE unique, scrypt `password_hash` + `salt`) and `sessions` (token, account_id, selected `character_id`) live in `schema.sql`; the session cookie is `tw_sid` (HttpOnly, SameSite=Lax, 30 days). No cookie dependency: `parseCookies` in `server/auth/accounts.ts`.
- `characters.account_id` is nullable. While the DB has **zero accounts** the server runs in legacy mode: `/api/*` needs no cookie and the oldest character is active (this keeps the whole test suite and pre-v0.4 saves working). The first registered account adopts all orphan characters.
- Request-scoped character: `installCharacterContext(app)` adds an `onRequest` auth hook plus an `onRoute` wrapper that runs each handler inside `runWithCharacter(...)` (AsyncLocalStorage, `server/db/context.ts`). Repositories call `activeCharacterId(db)`: inside a request it is the session's character (0 when none is selected), outside a request it falls back to the oldest character.
- Guard: `/api/auth/*`, `/api/i18n/*` and `/health` are public; every other `/api/*` and `/ws/*` answers 401 `unauthorized` without a valid session once an account exists.
- Character endpoints: `GET /api/characters`, `POST /api/characters`, `POST /api/characters/:id/select`, `DELETE /api/characters/:id` (deletes child rows explicitly — foreign keys are off). Limit 6 (`character_limit`), duplicate names per account (`name_taken`). Legacy `POST /api/character` still answers `character_exists` outside accounts.
- Migration: pre-v0.4 tables carry `CHECK (id = 1)` / `CHECK (character_id = 1)`, which SQLite cannot drop. `openDb()` rebuilds them from their own DDL with the constraint stripped and re-applies `schema.sql` for indexes; the `characters.account_id` index is created after the ALTER, not in `schema.sql`.
- Client: `screens/auth.js` (login/register) and `screens/character-select.js` (list/create/delete) with routes `auth` / `select` in `main.js`; the character screen has a "Персонажи" button back to the list. i18n: `ui.auth.*`, `ui.select.*`, `ui.character.button.characters`.
- `GAME_DB=<path>` overrides the SQLite file and `PORT=<n>` the listen port (used by smoke runs without touching the live save).
- Character creation (v0.4): `POST /api/characters { name, gender, stats }`; `stats` is optional and defaults to the reference build 3/3/3/3/0/0. Rules live in `server/game/entities/character.ts`: `CREATION_POINTS = 12`, `CREATION_MIN` (1 for str/agi/int/end, 0 for per/intel), `CREATION_MAX = 8` per stat, integers only; errors `invalid_stats` / `invalid_gender`. `hp_max = 50 + 5×end`, `ap_max = 15 + 2×end` at creation. `characters.gender` is `'male' | 'female'`, cosmetic only (explicit ALTER in `openDb` for old DBs).
- `applyLevelUp` (formulas.ts) ADDS the `level_table` growth of the target level to the character's current stats instead of replacing them, so a custom creation allocation survives. With the reference build the result equals the table row (stage5b/stage9 tests pin this). The level-2→3 stage9 test had to be fixed because it fed level-1 stats into a level-2 character.
- Client creation screen: `client/js/screens/character-create.js` (route `create` in `main.js`, entry button on the character-select screen). It mirrors the server rules for the UI only; the server re-validates. `tests/v04-character-create.test.ts` and `tests/client-auth.test.js` cover both sides.
- Account entry always opens `select` in `client/js/main.js`, including login/register with exactly one character and page reload. `loadCharacter()` runs only when the user presses Play or when `?battle=<id>` restores a battle. `tests/client-auth-routing.test.js` pins this; no character is auto-created on registration.
- Custom player portrait: the creation screen offers the 8 preset sprites plus a photo upload opening `client/js/screens/portrait-crop.js` (drag/zoom square crop, output 128×128 PNG data URL). `POST /api/characters` accepts `customPortrait`; `server/game/entities/portrait-image.ts` validates the PNG signature and IHDR size (max 512 KB), and `character_portraits` stores the BLOB. `GET /api/characters/:id/portrait` serves it only to the owning account and `has_custom_portrait` rides on `GET /api/characters` / `GET /api/character`. Player photos stay in the DB, never in `import/` or `client/assets/`.

## v0.5 item condition, ammo and arsenal
- `inventory` rows now carry `durability`, `durability_max`, `upgrade_accuracy`, `upgrade_magazine`, `upgrade_range`; `openDb()` has explicit migrations for old saves. Weapons/armor are inserted with `addItem(..., unique=true)` (starter/shop/loot/craft do this) so two copies cannot share one condition.
- `server/game/items/condition.ts` is the single source for rating: `conditionRatio` uses `current / base` (not `max`), `effectiveWeapon` applies critical damage/spread/range penalties and upgrade bonuses, `repairedMaxDurability` lowers the permanent max by `battle.json itemCondition.repairMaxLoss` and floors it at `repairFloorRatio`. Ten repairs leave it at 10% (critical), not 0.
- Battle state carries `weaponCondition`, `armorCondition`, `ammoReserve`, `ammoTotal`, `weaponShots`, `weaponHits`, `armorHits`. The engine uses effective weapon stats and jams at `criticalJamChance`; wear is applied to inventory rows in `sync.ts`.
- Honest ammo: `start.ts` loads the magazine from loose rounds of the matching `ammoType`; `ammoReserve` is the spare pool. `reload` moves rounds from the reserve, not from thin air, and `sync.ts` settles the spent rounds against inventory packs. Manual fixture states without `ammoReserve` keep legacy behavior.
- City services: `POST /api/inventory/repair` and `POST /api/inventory/upgrade` (accuracy/magazine/range). The inventory screen shows condition/upgrades and exposes the buttons only when `workshop.available` is true; the server re-checks city and money.
- 36 new weapons were added to `data/items.json` and distributed across the four existing shops; RU/EN keys mirror them. The art prompt is `art_extraction/07-ussr-rf-firearms-atlas.md` (one 6×6 atlas; `iconImage` is intentionally not set until the PNGs exist).
- `repair_discount` from the engineer profession is now consumed by the repair endpoint.
- UI textures: cropped runtime copies live in `client/assets/textures/ui/`; `client/css/ui-textures.css` loads after `style.css`/`battle.css` and applies `border-image` to panels, headers, buttons, slots, dialogs and result cards. The original generated 512×512 files stay in `client/assets/textures/`; do not wire those directly because their transparent margins break `border-image-slice`.
- Battlefield terrain is procedural and client-only: `client/js/battle/terrain.js` derives a palette from `location.type` / `location.id` / `art.ground`, seeds per-hex variation and a repeating grain pattern from `state.id`, and `hex-render.js` draws those under/over the SVG hexes. No server terrain data or image assets are involved; `world.json` `art` fields are now consumed by the battle screen.

## v0.4 golden mobs (loot variant + art)
- Golden mobs are a rare loot variant of **any** mob, rolled in `rollEncounter` **before** the elite roll and mutually exclusive with it (golden wins). `spawn.golden` lives in `data/config/battle.json`, not in 24 `mobs.json` entries; `spawnConfigGolden()` supplies `DEFAULT_SPAWN_GOLDEN` for hand-built configs (tests).
- Flags: `Participant.isGolden` (battle state) alongside `isElite`; both are plumbed through `service.ts` → `start.ts` (appended last arg) → `api/world.ts`. Dungeon rooms never roll golden (fixed rooms already have guaranteed loot).
- Loot (`sync.ts`): golden uses `golden.rareChanceBonus` instead of the elite bonus and rolls `golden.bonusLoot` independently; `battle.log.loot_golden` is written once per defeated golden mob.
- Fix: `elite.xpMult` used to be a dead config field (elites only gained XP via boosted HP). `battleVictoryXp` now multiplies per participant by elite `xpMult` or golden `xpMult` and rounds.
- Art: golden sprites are **not** generated by Kimi — `art_extraction/tools/gold_variant.py` builds `<mob>_golden.png` from the base sprite (luma-stretched gold ramp + 1 px rim), so the silhouette is identical. `--preset elite` writes a red `<mob>_elite.png` as a fallback when an atlas elite panel drifts. Re-run it after importing new base sprites.
- Client chain: `_golden → _elite → base` in `icons.js` / `hex-render.js`; the battle list marks golden rows with `✦` and `.golden`, `map.js` shows `ui.travel.encounter_golden`.
- Elite configs were missing for `bandit_brute`, `spore_hound`, `spore_priest` although they carry the `elite_candidate` tag; added (`tests/v04-golden.test.ts` pins the tag↔config invariant).
- `GET /api/craft` now also returns `items` (id/nameKey/icon/iconImage) for the visible recipes; the workbench used to hardcode emoji and never rendered sprites.
- Atlas prompts 8 (10 new mobs + 6 elites) and 9 (20 craft item icons) are in `art_extraction/05-kimi-atlas-prompts.md`; canvas and grid rules are unchanged.

## Repo state
- This is a git repository (branch `master`, remote `origin` → github.com/ptich9km/time_wastelands). `.gitignore`: `import/`, `node_modules/`, `game.db*`. Commit only when the user explicitly asks; commit messages in English.
- `import/` holds original-game assets and is ignored; do not add or commit it.
