Pins server.conf parsing and its overrides.

- Safe defaults are read from data/config/server.conf; nested objects deep-merge while arrays replace.
- Balance and spawn overrides apply onto a raw battle config; battle data loads with the tuning file; mine packs scale and respect the battlefield cap.
- Session/proxy settings: plain-HTTP cookies and no proxy trust by default; secure cookies and trustProxy opt-in from the file; the Secure flag is added only when asked; trustProxy and log level pass to Fastify.

Fixtures: fs-loaded config files; no DB or server. Also pins `clearedSessionCookie`/`sessionCookie` helpers.
