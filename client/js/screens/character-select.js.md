# character-select.js

Character selection screen: card list, create entry (max 6 characters), delete with confirm, logout, and a discreet account-settings (parental control) entry.

- `renderCharacterSelect(root, options)` — options: `account`, `characters` (initial list), `onCharacterSelected(character, activeCharacterId)`, `onLogout`, `onCreate`, `onOpenSettings`, `onCharactersChanged(list)`.

Flow: Play → `selectCharacter(id)`; on 200 reports `data.character` and `data.activeCharacterId` to the router. Delete is two-click confirm on the button itself (`dataset.confirm`), then `deleteCharacter(id)` + `getCharacters()` refresh and `onCharactersChanged`. The create footer hides when the list reaches 6 (server cap mirrored client-side). Errors map through `KNOWN_ERRORS` (`not_found`) to `ui.select.error.*`, else `ui.error.data`.

Gotchas:
- Character rows are snake_case (`hp_current`, `hp_max`, `has_custom_portrait`) — server list shape, unlike most API payloads.
- Portraits come from `characterPortrait(entry, class)` in `icons.js` (custom upload or default).
- The settings button is deliberately unlabeled "⚙" with only a tooltip; main.js's PIN modal gates what it opens.
- The screen does not reload the list on Play failure — only shows the message.
