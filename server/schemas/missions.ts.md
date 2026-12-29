# missions.ts

Zod schemas for data/missions.json (v0.6): enlistment-office
missions — short chains of battle "rooms" fought at a drop
location, with an entry fee and a payoff (perk points only on the
first completion; skills never grow in mission battles).

Exports:
- `MissionRewardSchema` — money/xp/tokens/reputation, perkPoints
  (first clear only), items.
- `MissionRoomSchema` — i18n name + 1..5 mobIds.
- `MissionObjectiveSchema` — eliminate (default), assassinate
  (requires targetMobId) or survive (requires rounds 1-30).
- `MissionSchema` — office location, battle location, faction,
  level band, minRank, optional `randomized` (v1.37 hidden roster
  per run), optional profession gate, fee, issued `kit`, 1..7
  rooms, rewards; maxLevel >= minLevel.
- `MissionsFileSchema` — unique ids.
- `createMissionsFileSchema(refs)` — loader variant: office must
  be a city, battle location/mobs/kit/reward items must exist,
  assassinate target must appear in some room.
- Types `Mission`, `MissionsFile`, `MissionRefs`, etc.
