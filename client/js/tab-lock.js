// v0.3: one active game tab per browser.
//
// Web Locks is the primary mechanism: a tab holds the lock for its whole
// lifetime, other tabs queue and boot automatically when the owner closes.
// Browsers without Web Locks (or non-secure origins) fall back to a
// localStorage heartbeat with a stale timeout.

import { t } from './i18n.js';

const LOCK_NAME = 'time-wastelands-active-tab';
const STORAGE_KEY = 'tw.active-tab.v1';
const HEARTBEAT_MS = 2000;
const STALE_MS = 8000;
const RETRY_MS = 1000;
const OVERLAY_DELAY_MS = 250;

const TAB_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** @type {HTMLElement | null} */
let overlay = null;
/** @type {Promise<void> | null} */
let lockPromise = null;
/** @type {(() => void) | null} */
let resolveAcquire = null;
let owned = false;
/** @type {ReturnType<typeof setInterval> | null} */
let heartbeatTimer = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let overlayTimer = null;
/** @type {ReturnType<typeof setInterval> | null} */
let retryTimer = null;
/** @type {(() => Promise<void>) | null} */
let retryAttempt = null;
let needsReload = false;
/** @type {(() => void) | null} */
let onLostCallback = null;
/** @type {(() => void) | null} */
let onAcquiredCallback = null;

const storageAvailable = (() => {
  try {
    const key = '__tw_storage_probe__';
    localStorage.setItem(key, '1');
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
})();

function translateNow() {
  if (!overlay) return;
  for (const el of overlay.querySelectorAll('[data-i18n]')) {
    el.textContent = t(/** @type {HTMLElement} */ (el).dataset.i18n ?? '');
  }
}

function ensureOverlay() {
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.className = 'tab-lock-overlay';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  const box = document.createElement('div');
  box.className = 'tab-lock-box';

  const title = document.createElement('h2');
  title.className = 'tab-lock-title';
  title.dataset.i18n = 'ui.tab_lock.title';

  const text = document.createElement('p');
  text.className = 'tab-lock-text';
  text.dataset.i18n = 'ui.tab_lock.text';

  const hint = document.createElement('p');
  hint.className = 'tab-lock-hint';
  hint.dataset.i18n = 'ui.tab_lock.hint';

  box.append(title, text, hint);
  overlay.append(box);
  document.body.append(overlay);
  translateNow();
  return overlay;
}

function showOverlay() {
  ensureOverlay().hidden = false;
}

function hideOverlay() {
  if (overlay) overlay.hidden = true;
}

/** @returns {{ id: string, ts: number } | null} */
function readLock() {
  if (!storageAvailable) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.ts !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLock() {
  if (!storageAvailable) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ id: TAB_ID, ts: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

function clearLock() {
  if (!storageAvailable) return;
  try {
    const current = readLock();
    if (current && current.id === TAB_ID) localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage failures: the lock is best-effort in fallback mode.
  }
}

/** @param {{ id: string, ts: number } | null} lock */
function isFresh(lock) {
  if (!lock) return false;
  return Date.now() - lock.ts < STALE_MS;
}

/** @param {number} ms */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function acquired() {
  if (overlayTimer) {
    clearTimeout(overlayTimer);
    overlayTimer = null;
  }
  if (needsReload) {
    // The fallback lock was lost to another tab, so this tab's cached
    // character/battle is stale. Reload instead of resuming old state.
    needsReload = false;
    window.location.reload();
    return;
  }
  owned = true;
  hideOverlay();
  onAcquiredCallback?.();
  resolveAcquire?.();
}

function markLost() {
  if (!owned) return;
  owned = false;
  needsReload = true;
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  showOverlay();
  onLostCallback?.();
  startRetryLoop();
}

function startHeartbeat() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(() => {
    if (!owned) return;
    const current = readLock();
    if (current && current.id !== TAB_ID && isFresh(current)) {
      // Another tab owns the lock. This only happens after this tab was
      // suspended long enough for its heartbeat to go stale.
      markLost();
      return;
    }
    writeLock();
  }, HEARTBEAT_MS);
}

let trying = false;

async function tryTake() {
  if (trying) return false;
  trying = true;
  try {
    const current = readLock();
    if (current && current.id !== TAB_ID && isFresh(current)) return false;
    if (!writeLock()) return false;
    // Two tabs can race for a stale lock; the last writer wins.
    await sleep(60);
    return readLock()?.id === TAB_ID;
  } finally {
    trying = false;
  }
}

function startRetryLoop() {
  if (retryTimer || owned) return;
  retryAttempt = async () => {
    if (owned) return;
    if (await tryTake()) {
      if (retryTimer) {
        clearInterval(retryTimer);
        retryTimer = null;
      }
      acquired();
      startHeartbeat();
    }
  };
  void retryAttempt();
  retryTimer = setInterval(() => {
    void retryAttempt?.();
  }, RETRY_MS);
}

function acquireWithStorage() {
  if (!storageAvailable) {
    // No cross-tab primitive is available; do not brick the game.
    acquired();
    return;
  }
  startRetryLoop();
}

function acquireWithWebLocks() {
  navigator.locks
    .request(LOCK_NAME, { mode: 'exclusive' }, async () => {
      acquired();
      // Hold the lock for the lifetime of the tab. The promise never
      // resolves, so the next tab stays queued until this page unloads.
      await new Promise(() => {});
    })
    .catch((err) => {
      console.warn('[tab-lock] Web Locks failed, falling back to localStorage', err);
      acquireWithStorage();
    });
}

/**
 * @param {{ onLost?: () => void, onAcquired?: () => void }} [options]
 * @returns {Promise<void>}
 */
export function acquireTabLock(options = {}) {
  if (lockPromise) return lockPromise;
  onLostCallback = options.onLost ?? null;
  onAcquiredCallback = options.onAcquired ?? null;

  lockPromise = new Promise((resolve) => {
    resolveAcquire = resolve;
    overlayTimer = setTimeout(showOverlay, OVERLAY_DELAY_MS);
    if (
      typeof navigator !== 'undefined' &&
      'locks' in navigator &&
      navigator.locks
    ) {
      try {
        acquireWithWebLocks();
      } catch (err) {
        console.warn('[tab-lock] Web Locks unavailable, falling back', err);
        acquireWithStorage();
      }
    } else {
      acquireWithStorage();
    }
  });
  return lockPromise;
}

// Release the fallback lock on unload. Web Locks are released by the browser.
function release() {
  if (!owned) return;
  owned = false;
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (retryTimer) {
    clearInterval(retryTimer);
    retryTimer = null;
  }
  clearLock();
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', release);
  window.addEventListener('storage', (/** @type {StorageEvent} */ event) => {
    if (event.key !== STORAGE_KEY) return;
    if (owned) {
      const current = readLock();
      if (current && current.id !== TAB_ID && isFresh(current)) markLost();
    } else {
      void retryAttempt?.();
    }
  });
}
