# server/api/agents.ts

## Purpose
Player-initiated attack on a simulated world agent (v0.33) and advanced-agent
trading (v0.34 / v0.95).

## Exports
- `agentRoutes(app: FastifyInstance)` — registers:
  - `GET /api/agents/metrics` — pressure telemetry for the chronicle.
  - `POST /api/agents/:id/attack` — pack size scales with the character's heat
    (`agentBattlePack(db, agent, heat)`); outlaws (v0.72) can be attacked with
    no faction penalty; otherwise `context.factionVictimId` is set. Reports an
    active bounty flag if the agent is a bounty target.
  - `GET /api/agents/:id/trade` — trader stock is ensured lazily; miners list
    sellable resources.
  - `POST /api/agents/:id/trade/buy` — atomic: `takeAgentItem`, pay, add item,
    agent wealth grows by the price; losing the stock race is 409.
  - `POST /api/agents/:id/trade/sell` — miners buy resource stacks.

## Gotchas
- `agent_moved` (400) carries the agent's actual location — the client can
  offer travel. Dead agents are 404 (`deadAt` check everywhere).
