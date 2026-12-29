# client-city-rail.test.js.md

jsdom/vitest suite pinning the right rail layout for the city card
(`client/js/screens/city-panel.js` + `nearby-panel.js`/`right-rail.js`).
Loads real client modules over the network APIs stubbed via `api.js`.

## Covered behavior (v0.90 city rail card)

- Docked chat is the first block in the rail; the city card follows
  immediately after.
- The city card is absent from the rail outside cities.
- City meters, goods and nearby rows use native-size art icons.
- "Settle" settles the home city in place from the city card (robot dialog
  context); patrol starts from the card; patrol errors show in the card when
  there is no crime.
- City panel rendering stays out of the main location action grid.
- The robot dialog city header uses the atlas robot icon.

## Gotchas

- `cityLoc()` builds fake location payloads — keep them aligned with the
  server API shape when the API changes.
- Async module imports need the `settle()` helper before assertions.
