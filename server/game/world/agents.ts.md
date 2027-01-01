# agents.ts

Persistent simulated players (v0.33): world entities that move, fight simulated battles (closed power formula, never the real engine), level up, die, respawn, trade through the same `player_stock`/lot paths as players and write the chronicle. The tick is lazy, driven from read paths.

## Exports (sampling)
- Constants: `AGENT_TICK_MS = 60 s`, `ADVANCED_LEVEL = 10`, `AGENT_LEVEL_CAP = 22`, `AGENT_RESPAWN_MS = 2 h`, lot markup band 1.0-1.3, `AGENT_MARKET_TTL_MS = 6 h`, faction patrol/citizen slot counts, `FACTION_PATROL_TOTAL = 64`.
- Lifecycle: `ensureAgents`, `ensureFactionPatrols`, `ensureAgentTick(db, gameData, now, rng, budget)` — movement, trades, chatter, deaths; `reviveAgentFull`; `wipeAgentIfCapped`.
- Deterministic identity: `seededAgentRole`, `seededAgentFaction`, `agentPower(level, gearTier, archetype)`, `agentCanOwnItem`, `canAgentAttackAgent`.
- Combat materialization: `agentToMob(agent, items)` (player stat system + munitions), `getAgentMobs`, `agentBattlePack`, `agentAmbushPackSize` (heat-scaled), `rollAgentAmbush`, `markAgentsDeadForBattle`. v1.99.8: the mob's guaranteed loot mirrors the player death rule — armor never drops, the weapon carries `chance: NPC_WEAPON_DROP_CHANCE` (imported from location-actor.ts), ammo/medkits/tags stay guaranteed.
- Economy: `pressureShopStock`, `postAgentOrder`, `variedLotPrice`/`agentLotPrice`, `pruneAgentMarket`, trade offers (`agentTradeOffers`, `agentTraderOffers`, `agentMinerOffers`, `ensureAgentTraderStock`, `agentOffersForMode`), chat emission (`emitAgentSaleChat`), `getLocationAgents`.

## Gotchas
- Agent trades honor `minimumShopBuyPrice` (no-arbitrage cap); gear sales go through `runWithCharacter` context so inventory paths work unchanged.
- Outlaws among agents are marked via `markAgentOutlaw` keeping the in-memory row in sync.
