Pins the escape zone mechanic and event pack sizes.

- Escape: the direct flee action always fails; the leftmost column flags as the escape zone; two endTurns inside the zone end the battle as fled; leaving the zone resets the progress; a hex outside the zone never escapes.
- Event packs: sizes stay within 1..16, favor the 1-3 band and keep 16 rare.

Fixtures: pure engine (applyAction/inEscapeZone/ESCAPE_ROUNDS) with fs-loaded data/i18n in `beforeAll`; no DB. Pins the two-round escape invariant.
