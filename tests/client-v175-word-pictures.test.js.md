# client-v175-word-pictures.test.js — companion

Node-only suite pinning v1.75 word-bank pictures for the parental-gate tasks.

- Every word-bank picture key has a dedicated inline SVG drawing; unknown keys
  fall back to a neutral gift box, so a bank typo would silently show the
  wrong picture — this suite prevents that.
- Painted picture sprites ship on disk with the contracted sizes.

Gotchas: fs-based (`existsSync`/`readdirSync`); Windows path handling uses
`fileURLToPath` because `new URL(...).pathname` yields `/C:/...` there. Node
environment, no jsdom.
