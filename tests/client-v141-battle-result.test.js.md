# client-v141-battle-result.test.js — companion

jsdom suite pinning v1.41 the compact battle-result panel for large mission
rewards.

- Duplicate loot is aggregated into single rows; the details panel scrolls;
  the return button stays visible outside the scroll area.

Gotchas: mocked API with a large synthetic reward list, i18n from disk;
single-test file guarding the layout contract.
