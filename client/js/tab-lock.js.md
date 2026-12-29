# tab-lock.js

One active game tab per browser (v0.3). Primary mechanism: Web Locks — the tab holds `time-wastelands-active-tab` for its lifetime; other tabs queue and boot automatically when the owner closes. Fallback for browsers without Web Locks or non-secure origins: localStorage heartbeat (`tw.active-tab.v1`) with a stale timeout (2 s beat, 8 s stale).

Exports:
- `acquireTabLock(options)` — resolves when the lock is held; `options.onLost` / `onAcquired` / retry wiring handled internally.

Behavior: a losing tab shows a blocking overlay (translated via `t()` and re-translated on language change) and retries every second; if it loses the lock mid-session it flags a reload. Storage availability is probed once at module load. main.js gates the whole app behind this.
