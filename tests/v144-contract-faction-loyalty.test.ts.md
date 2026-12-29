Pins contract faction loyalty filtering.

- A territorial faction contract never points at a hostile city; enemy employers and hostile destinations hide for a Soviet character.
- The USA/Europe bloc sees its own routes and not Soviet/Chinese ones; neutral characters see every local contract.
- Assassination contracts against an allied faction are blocked too; accepting a hidden hostile contract through the API is rejected.

Fixtures: :memory: DB, guild membership + reputation + contract helpers, fs-loaded data/i18n; no HTTP server.
