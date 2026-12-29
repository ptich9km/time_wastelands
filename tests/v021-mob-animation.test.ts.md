Pins mob animation assets on disk (fs-loaded, no DB).

- Every ordinary mob has 15 runtime animation frames.
- The first idle frame doubles as the static icon and the variant icon source.
- Every mob id appears in the client sprite registry.

Gotcha: this suite reads `client/assets/` directly, so missing art fails the test, not the code.
