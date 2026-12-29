# auth.js

Login/registration screen. The session is an HttpOnly cookie set by the server, so this module only renders the form and reports success.

- `renderAuth(root, options)` — builds tabs (`login`/`register`), a username/password form and error area; calls `options.onAuthenticated(data)` on 200/201 from `authLogin`/`authRegister` (`../api.js`). No session state is kept here.

Flow: submit → trim/validate non-empty (hint `ui.auth.hint.empty`) → API call → on error map `data.error` through `KNOWN_ERRORS` to `ui.auth.error.<code>` keys, otherwise generic `ui.error.data`. Submit is disabled while in flight; password field cleared on success.

Gotchas:
- `local_bootstrap_required`, `registration_closed`, `banned` etc. must stay in `KNOWN_ERRORS` and both i18n files — an unknown code silently degrades to the generic error.
- `autocomplete` switches between `current-password`/`new-password` with the active tab.
- Login max length 20, password 72 (server limits); focuses the login input on mount.
