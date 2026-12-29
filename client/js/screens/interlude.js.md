# interlude.js

Interlude card overlay: the world pushes a situation, the player picks one of two/three answers, the server resolves it. Never blocks a battle — the server does not offer cards during a fight and main.js queues a late offer until the battle screen is left.

- `showInterlude(offer, options)` → returns the overlay element. Options: `onCharacter(character)`, `onBattle(battleId)`, `onClosed()`. `offer` carries `titleKey`, `bodyKey`, `artId`, `choices[{ id, labelKey, hintKey, available, reason }]`.

Flow: choice click → `chooseInterlude(offer.id, choice.id, getLang())` → result phase replaces the card body: `resultKey` text, effect report list (money, items, faction reputation, resources lost, POI/quest granted, location lost, overflow), battle notice. Continue removes the overlay and routes to `onBattle` if a battle was started, else `onClosed`. The Close button calls `declineInterlude(offer.id)` (fire-and-forget) before closing.

Gotchas:
- Locked choices are disabled with a reason suffix `ui.interlude.reason.<reason>`.
- `itemName`/`factionName` detect the i18n fallback marker `[missing:` and degrade to the raw id.
- Missing art (`/assets/interludes/<artId>.png`) swaps the card to `is-missing` styling; `busy` flag prevents double submission; per-choice error styling on failure.
