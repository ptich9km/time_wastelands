# hotkeys.js

Out-of-battle global shortcuts and browser-navigation guard. Battle keys live in battle-map.js and are never duplicated here.

Exports:
- `HOTKEY_BLOCKED_SCREENS` — screens (auth, select, create, battle-map, battle-result) where shortcuts are suppressed.
- `isEditableTarget(target)` — true for text fields/contenteditable.
- `hotkeyAction(event, context)` — pure decision: `KeyI` → inventory, `KeyM` → map; matched by `event.code` so a Russian layout works, with `key` fallback for synthetic events; ignores modifier combos, repeats and editable targets.
- `isBrowserNavKey(event)` — Backspace/Alt+Arrow detection.
- `installBrowserNavGuard({ isActive, doc })` — blocks accidental page-navigation keys while a character is active.
- `installNavigationHotkeys({ getContext, onHotkey, doc })` — global keydown listener calling `hotkeyAction`.

Deliberately dumb: routing decisions are pure functions so tests cover them without booting main.js.
