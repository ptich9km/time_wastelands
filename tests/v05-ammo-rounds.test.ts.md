Pins the ammo-rounds model (packs vs loose rounds).

- Conversions: packs split to rounds and back without losing a partial pack; crafted packs merge behind a partial pack; magazines load from partially spent packs.
- Battle: the best AP/energy ammo bonuses apply to the battle state; leftover rounds are written back after the fight; settlement handles every caliber and keeps a later same-caliber pickup (ordering invariant at the top of sync); weapon switching uses the live pool, not full inventory.
- A single opened pack stays visible instead of being deleted; basic ammo crafts instantly into the inventory.

Fixtures: :memory: DB, engine + ammo settlement, craft for the ammo recipe; no HTTP server.
