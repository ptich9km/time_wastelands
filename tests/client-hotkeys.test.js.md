# client-hotkeys.test.js — companion

jsdom suite pinning v0.58 out-of-battle navigation hotkeys; the decision is a
pure function so guards stay testable without booting `main.js`.

- Mapping: `KeyI`/`KeyM` by physical code so a Russian layout works; fallback
  to the key value when `code` is missing.
- Guards: modifiers, repeats and already-handled events are ignored; typing,
  dialogs, tab lock and missing characters block; auth/select/battle screens
  never fire; unowned keys pass through.
- Editable targets: inputs, textareas, selects and contenteditable are
  editable; a focused input blocks the installed shortcut.
- Install/dispose: handler called once with default prevented, disposable.
- History keys: Backspace and Alt+Arrow count as navigation; browser default
  is cancelled while the game is active, inputs are left alone.

Gotchas: pure-function design is deliberate — keep decision logic out of
`main.js` boot code.
