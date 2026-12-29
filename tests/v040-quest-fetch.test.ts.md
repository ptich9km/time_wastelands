Pins fetch objectives that count what is currently held.

- A medkit-supply quest completes when the stack is held, even if the progress hook never fired; claiming works without reading the journal after pickup.
- A fetch quest does not complete while goods are missing, and readiness cancels when the goods are spent before hand-in.
- Every shipped fetch quest is covered by a held-stack check.

Fixtures: :memory: DB, inventory repos + quest logic, fs-loaded data; no HTTP server.
