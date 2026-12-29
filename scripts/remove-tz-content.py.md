# remove-tz-content.py

Removes the generated `tz_*` content (39 variant armor sets, 39 variant
weapons, their recipes, scrolls, shop stock rows, i18n keys and runtime icons
`client/assets/icons/equipment/tz_*.png`). Removed by user request on
10.12.2026 — the sets duplicated core content from the old 9-21 stretch.

- Outputs: `data/items.json`, `data/recipes.json`, `data/armor-sets.json`,
  `data/shops.json`, `data/i18n/{ru,en}.json`, plus icon deletion.
- Source art in `import/` is human-owned and never touched.
- Idempotent: running on already-clean data is a no-op.
- Do NOT recreate the tz_* generators or the retier machinery afterwards —
  that content is permanently retired (repo invariant).
- This removal script itself stays so the cleanup remains reproducible.
