Pins parental controls: settings, challenge flow, rewards and legacy mode.

- Settings persist on the account and expose via status; changes sit behind a PIN with brute-force blocking; migrated enabled accounts attach a PIN on first change; every new character inherits the account-wide gate and difficulty.
- Challenge flow: a gated action blocks until a correct answer issues a single-use pass; the same unsolved task resumes across reload; tasks older than the resume window drop; wrong answers keep the challenge unsolved (retry); solved challenges never replay; no challenges while the gate is off; forged pass tokens are ignored.
- Store rules: a solved task pays 50 XP and can level the character up; recent task signatures do not repeat; the pass binds to the account and character.
- Legacy zero-account mode gates through the character flag with account sentinel 0.

Fixtures: port-0 Fastify (parental routes + guard), session cookies, :memory: DB, fs-loaded data/i18n.
