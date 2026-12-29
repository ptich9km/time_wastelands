# client-expeditions.test.js — companion

jsdom suite pinning v0.63 expedition board rendering and the start/next
hand-off to the battle screen. The server owns the offers; the suite pins the
view.

- Board: offers render with modifiers and reward; starting a run opens the
  battle screen; an active run shows progress and continues.
- Gating/errors: a safe location explains why it has no offers; `run_active`
  gets a specific message instead of the generic data error.
- Cooldowns: a live countdown from `cooldownUntil` disables start buttons;
  a 429 response reads `availableAt` instead of showing a wrong "1 min"; the
  timer is stopped on screen dispose.

Gotchas: fake timers for the countdown, mocked API module, i18n loaded from
disk; the dispose-timer test prevents a leaked interval after navigation.
