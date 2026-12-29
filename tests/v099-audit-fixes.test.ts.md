Pins a batch of audit fixes across economy, trade and battle display.

- Office blueprint prices derive from the output gear's tier, not the level-less scroll item; the mission API exposes pellets, tags and armor resistances in the blueprint payload.
- Loot/dismantle: faction and lab scrolls never drop from regular battles; dismantle yields vendor-value materials so a crafted gun cannot be resold for profit.
- Market guards: miner and AI buy orders cap at the cheapest shelf price; a partially consumed lot survives; an event offer is not marked sold when a cheaper lot was taken; a partial ammo pack never becomes full via orders/lots; condition, upgrades and quality survive every transfer.
- Battle/display: radiation_immunity counts in battle resistance; energy armor scales by quality/condition like physical armor; radiation protection scales with quality in battle, character sheet and display; faction quest weapon rewards stay inside the quest level band.

Fixtures: port-0 Fastify + repos on :memory: DB, runWithCharacter, fs-loaded data/i18n.
