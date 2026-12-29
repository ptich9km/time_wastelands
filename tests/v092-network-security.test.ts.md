Pins network locality and account-mode security.

- Locality helpers: loopback addresses/hosts recognized; `req.ip` (proxy-aware) preferred over the raw socket address.
- Fail-closed auth: zero-account legacy mode is localhost-only; remote bootstrap of the first account is rejected while local bootstrap works; registration closed means refused; per-IP registration throttling; console account commands (list, password reset, kick, ban) run against the local DB.
- Battle access: only participants may read or act on an account-mode battle; a non-participant's battle websocket is closed.
- The test API (MCP_TEST_API) is allowed on loopback or with an explicit remote override only.

Fixtures: port-0 Fastify with auth + battle routes + WS plugin, real `ws` clients, :memory: DB, fs-loaded data.
