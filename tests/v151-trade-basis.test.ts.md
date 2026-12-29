Pins the v1.51 trade basis: every recipe and item has exactly one canonical source.

- NPC shops sell basic resources/ingredients only; the library covers every non-faction, non-lab 1-6 weapon and armor recipe; faction bases cover every faction weapon/armor as one-use blueprints.
- The office rotation excludes library/faction/lab scrolls and stays non-empty; the enlistment office store sells medicine, ammo, stimulants and AP/incendiary rounds.
- The Institute prices blueprints in circle tokens + reputation, never money; training no longer teaches weapon/armor/backpack recipes permanently.
- Library API: catalog listing plus scroll purchase for army tags in a city; standing in a city required, unknown scrolls rejected.
- Circle tokens: a circle contract pays tokens spent at the Institute; faction armor buys as a one-use base blueprint for tokens.

Fixtures: port-0 Fastify (library+contract routes), :memory: DB, reputation/tokens/membership helpers, fs-loaded data/i18n.
