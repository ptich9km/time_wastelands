# add-rocket-ammo.py

v0.37: introduces dedicated `ammo_rocket` so launchers stop sharing
`ammo_heavy` with machine guns. Adds the ammo item (inserted right after
`ammo_heavy` in `items.json`), retags every weapon with the `launcher` tag to
`ammoType: "rocket"`, seeds every shop with 3 rockets, and writes RU/EN keys.

- Outputs: `data/items.json`, `data/shops.json`, `data/i18n/{ru,en}.json`.
- Idempotent: the item is added once, only mismatched `ammoType` values are
  changed, shops already carrying rockets are skipped.
- One pack = one shot; a reload is required after firing (stated in the item
  description).
- The ammo item references `/assets/icons/loot/ammo_rocket.png`, which must be
  produced by the icon pipeline separately.
