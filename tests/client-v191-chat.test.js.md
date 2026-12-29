# client-v191-chat.test.js — companion

jsdom suite pinning the docked nearby chat screen (the in-game label is the
Russian word for "surroundings" shown in the UI).

- Channel tabs; human rows and bot rows (bot text renders from an i18n
  template, a linked player name is a button).
- The send loop posts to the chat API and appends the row; the send button is a flat inline SVG without the `.btn` frame or PNG asset.
- The log scroll container jumps to the latest row on live updates.
- Layout: the 340x250 block and compact 11px chat typography are pinned in
  CSS; the standalone chat screen and its topbar button are gone.

Gotchas: mocked API, i18n from disk; bot messages must come from i18n
templates, not raw server strings — removing either is caught here.
