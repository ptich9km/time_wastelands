# service.ts

Stage 6a: shared battle flow for REST and WebSocket — keeping the action+sync
sequence here prevents the transports from diverging. This is the DB boundary:
it reads skills/perks/professions/config from the DB and passes numbers into the
pure engine; the engine itself never touches the DB.

- `startBattle(params)` → `StartBattleResult` (or `StartBattleError`) — builds
  state via `start.ts` (mob scaling for mines/missions, patrol/agent/location
  actors), persists the session, applies respawn marks.
- `processBattleAction(params)` → `ProcessActionResult` — validates actor,
  calls `applyAction`/`runEnemyTurn` with numbers read from the DB
  (`incrementSkill` on the `weaponCategoryHit` side channel — **skills do not
  grow in mission battles**, `context.missionId` gates it), grants crate/forage
  loot to the opener, spawns mission waves via `waves.ts`, checks PvP deadlines,
  persists the updated state.
- `expirePvpRound(params)` — force-resolves an overdue PvP round deadline.
- `abandonBattle(params)` — host aborts the session.
- `getBattleRewards(db, ...)` / `battleExists(...)` — read helpers.

Access control: battle reads/subscribes go through `access.ts`; per-viewer
rewards are stored in `battle_sessions.rewards_json`
(`{ hostCharacterId, byCharacterId }`). Post-battle settlement is delegated to
`sync.ts` — nothing here writes HP/XP/loot directly.

v1.98: startBattle passes perkBonuses.carryCapacityMult (multiplied with the
profession's) into buildBattleState and perkBonuses.weaponApDiscount as the
new apCosts discount parameter; applyAction gets the full playerBonuses so
the engine applies heal/AP-cost perks itself.
