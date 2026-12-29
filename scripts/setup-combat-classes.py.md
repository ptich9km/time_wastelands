# setup-combat-classes.py

v0.99: makes weapon classes mechanically distinct, as an idempotent data pass:
- shotguns get `pellets: 8`;
- Gauss weapons move to the unique `rail` ammo (2mm EC item, stocked in shops);
- energy weapons are tagged `laser` or `plasma` (plasma = split damage family);
- armor gains per-zone `energyArmor` (ER) and explicit radiation protection;
- `apCost`/`reloadAp` normalized to `data/config/battle.json` category costs;
- legacy MGs gain `machine_gun` tag, improvised hand cannon loses it;
- robot mobs attack with energy, spore humanoids/mutants with radiation.

- Outputs: `data/items.json`, `data/shops.json`, `data/mobs.json`,
  `data/i18n/{ru,en}.json`; also draws the rail ammo icon into
  `client/assets/icons/loot/`.
- Idempotent: i18n via `setdefault`, tags/fields set to pinned values.
- New battle numbers belong in `battle.json`, not here — this script only
  aligns data with the config.
