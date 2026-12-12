// v0.58: out-of-battle navigation hotkeys (I = inventory, M = map).
//
// Battle keys (W/A/D/X aim, tactical queue) live in battle-map.js and must not
// be duplicated here. This module owns the global shortcuts only, and it is
// deliberately dumb: the decision is a pure function so the routing rules are
// testable without booting main.js.

/** Physical keys are matched by code so a Russian layout still works. */
/** @type {Record<string, 'inventory' | 'map'>} */
const CODE_HOTKEYS = {
  KeyI: 'inventory',
  KeyM: 'map',
};

/** Fallback for synthetic events (tests, assistive tools) without `code`. */
/** @type {Record<string, 'inventory' | 'map'>} */
const KEY_HOTKEYS = {
  i: 'inventory',
  m: 'map',
};

/** Screens where a global shortcut would fight the screen's own keys. */
export const HOTKEY_BLOCKED_SCREENS = new Set([
  'auth',
  'select',
  'create',
  'battle-map',
  'battle-result',
]);

/**
 * @param {EventTarget | null | undefined} target
 * @returns {boolean} true when the key belongs to a text field
 */
export function isEditableTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable ||
    target.contentEditable === 'true' ||
    target.getAttribute('contenteditable') === 'true' ||
    target.getAttribute('contenteditable') === ''
  );
}

/**
 * @typedef {object} HotkeyKey
 * @property {string} [key]
 * @property {string} [code]
 * @property {boolean} [ctrlKey]
 * @property {boolean} [metaKey]
 * @property {boolean} [altKey]
 * @property {boolean} [repeat]
 * @property {boolean} [defaultPrevented]
 */

/**
 * @typedef {object} HotkeyContext
 * @property {string | null | undefined} [screen]
 * @property {boolean} [hasCharacter]
 * @property {boolean} [tabLocked]
 * @property {boolean} [modalOpen]
 * @property {boolean} [editable]
 */

/**
 * @param {HotkeyKey} event
 * @param {HotkeyContext} context
 * @returns {'inventory' | 'map' | null}
 */
export function hotkeyAction(event, context) {
  if (event.defaultPrevented || event.repeat) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (context.tabLocked || !context.hasCharacter) return null;
  if (context.editable || context.modalOpen) return null;
  const screen = String(context.screen ?? '');
  if (HOTKEY_BLOCKED_SCREENS.has(screen)) return null;
  const byCode = event.code ? CODE_HOTKEYS[event.code] : undefined;
  if (byCode) return byCode;
  const byKey = KEY_HOTKEYS[String(event.key ?? '').toLowerCase()];
  return byKey ?? null;
}

/**
 * Keys that the browser treats as history navigation. They are never useful
 * inside the game, and a stray Backspace / Alt+Arrow used to throw the player
 * back to whatever page they came from (usually the Yandex start page).
 * @param {{key?: string, altKey?: boolean, defaultPrevented?: boolean}} event
 * @returns {boolean}
 */
export function isBrowserNavKey(event) {
  if (event.defaultPrevented) return false;
  if (event.key === 'Backspace') return true;
  if (event.key === 'BrowserBack' || event.key === 'BrowserForward') return true;
  return Boolean(
    event.altKey &&
      (event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'Home'),
  );
}

/**
 * Blocks browser history navigation while the game owns the screen. Capture
 * phase so the default is cancelled before any screen handler runs; the event
 * still reaches them.
 * @param {{
 *   isActive: (target: EventTarget | null) => boolean,
 *   doc?: Document,
 * }} options
 * @returns {() => void}
 */
export function installBrowserNavGuard({ isActive, doc = document }) {
  /** @param {KeyboardEvent} event */
  const onKeyDown = (event) => {
    if (!isBrowserNavKey(event)) return;
    if (!isActive(event.target)) return;
    event.preventDefault();
  };
  doc.addEventListener('keydown', onKeyDown, true);
  return () => doc.removeEventListener('keydown', onKeyDown, true);
}

/**
 * Binds the global listener. Returns a disposer so a screen or a test can
 * remove it again.
 * @param {{
 *   getContext: (target: EventTarget | null) => HotkeyContext,
 *   onHotkey: (action: 'inventory' | 'map') => void,
 *   doc?: Document,
 * }} options
 * @returns {() => void}
 */
export function installNavigationHotkeys({ getContext, onHotkey, doc = document }) {
  /** @param {KeyboardEvent} event */
  const onKeyDown = (event) => {
    const action = hotkeyAction(event, getContext(event.target));
    if (!action) return;
    event.preventDefault();
    onHotkey(action);
  };
  doc.addEventListener('keydown', onKeyDown);
  return () => doc.removeEventListener('keydown', onKeyDown);
}
