Pins the army_tag currency item and its loot guarantees plus related NPC/i18n data.

- army_tag exists as a misc item priced so selling yields exactly one tag.
- Every mob drops tags: humans always their own (weight 100), animals 30-50% rare, spores 10-20% rare.
- i18n lore keys exist in ru/en and old shell-currency strings are gone; old_coin stays a plain item.
- NPC dialog lines for koval/molchun exist.

Fixtures: pure data/fs suite via the schema loader and i18n loader; no DB. Pins the currency migration invariants.
