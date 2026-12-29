# agent-bounty.ts

Guild bounty hunters (v1.19): high host heat makes the Assassins' Guild post a contract; a named killer bot is dispatched to the character's location, attacks on sight and pays a reward when defeated.

## Exports
- `BOUNTY_GUILD_ID = 'assassins_guild'`, `BOUNTY_DURATION_MS = 2 h`; `AgentBountyRow` (status active/killed/expired/failed).
- `expireBounties(db, now)` — lazy expiry of overdue rows.
- `getActiveBounty(db, characterId, now)`, `getActiveBountyForAgent`, `isBountyHunterFor(agent, characterId)`.
- `issueGuildBountyIfNeeded(db, gameData, characterId, now, rng)` — checks heat against `BOUNTY_HEAT_THRESHOLD`, safe-zone rules and one-active-bounty constraint; spawns/teleports a killer agent and records a metric.
- `resolveBountyKilled(db, bounty, agentId)` — pays the reward, marks status, feed event.

## Gotchas
- Bounties never spawn in safe zones (`isSafeZoneLocation`).
