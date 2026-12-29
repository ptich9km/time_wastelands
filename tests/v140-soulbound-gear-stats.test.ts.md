Pins soulbound gear and effective stats in requirements.

- Binding: equipping binds the item and it stays bound after unequip and slot swap; trade, shop sale, dismantle and drop checks reject bound gear while the bank preserves binding; equipped rows in old saves bind during the boot migration.
- Effective stats: a PM equips when base AGI 4 plus the fox set reaches 5; shop canBuy and buyItem use total stats, not raw base stats; perk stat requirements also accept effective stats from gear.

Fixtures: :memory: DB, full inventory/trade/bank/perk helper set, fs-loaded data/i18n; no HTTP server.
