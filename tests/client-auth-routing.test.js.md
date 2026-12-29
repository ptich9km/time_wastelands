# client-auth-routing.test.js — companion

jsdom suite pinning account entry routing in `main.js`: a stored session with
a selected character resumes the game; selection opens only when no character
is active.

- Language buttons appear only on auth/select screens; global nav renders once
  without duplicating the active entry and wires the stat cache.
- Browser Back is blocked during an active battle, and a finished battle does
  not re-enter the Back stack.
- Reload resumes the selected character and the last stable screen; a session
  without a selection opens character selection; a single character resumes
  immediately after login; Play must be pressed on selection to load.
- A `?lobby=` invite link opens the lobby after loading the character.

Fixtures/gotchas: `vi.hoisted` mocks for api/health calls, jsdom history
manipulation; the Back-stack behavior is order-sensitive, so async screen
transitions must settle before assertions.
