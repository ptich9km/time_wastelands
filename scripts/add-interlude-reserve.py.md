# add-interlude-reserve.py

Promotes three reserve interlude landscapes (from the over-delivered
`import/interlude_cards.png` sheet) into real cards: copies the source crops to
`client/assets/interludes/` and registers them in `data/interludes.json`. The
other four painted cells stay source-only (listed in `docs/art-reserve.md`).

- Inputs: `import/interlude_cards/` (human-owned, read-only).
- Outputs: `client/assets/interludes/*.png`, `data/interludes.json`.
- Idempotent: existing artIds and data entries are left untouched.
- The three cards map to situations the interlude engine already expresses:
  empty-road loot, a ruin cache, a junkyard trader.
- Never delete or move anything under `import/` — this script only reads it.
