// @vitest-environment jsdom
// v0.58: out-of-battle navigation hotkeys. The decision is a pure function so
// the guards (typing, dialog, tab lock, battle screens) stay testable without
// booting main.js.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HOTKEY_BLOCKED_SCREENS,
  hotkeyAction,
  installBrowserNavGuard,
  installNavigationHotkeys,
  isBrowserNavKey,
  isEditableTarget,
} from '../client/js/hotkeys.js';

const base = { screen: 'location', hasCharacter: true, tabLocked: false };

afterEach(() => {
  document.body.replaceChildren();
});

describe('hotkey mapping', () => {
  it('maps I and M by physical code, so a Russian layout works', () => {
    expect(hotkeyAction({ code: 'KeyI', key: 'ш' }, base)).toBe('inventory');
    expect(hotkeyAction({ code: 'KeyM', key: 'ь' }, base)).toBe('map');
  });

  it('falls back to the key value when code is missing', () => {
    expect(hotkeyAction({ key: 'I' }, base)).toBe('inventory');
    expect(hotkeyAction({ key: 'm' }, base)).toBe('map');
  });

  it('ignores modifiers, repeats and handled events', () => {
    expect(hotkeyAction({ code: 'KeyI', ctrlKey: true }, base)).toBeNull();
    expect(hotkeyAction({ code: 'KeyI', metaKey: true }, base)).toBeNull();
    expect(hotkeyAction({ code: 'KeyI', altKey: true }, base)).toBeNull();
    expect(hotkeyAction({ code: 'KeyI', repeat: true }, base)).toBeNull();
    expect(hotkeyAction({ code: 'KeyI', defaultPrevented: true }, base)).toBeNull();
  });

  it('ignores typing, dialogs, a locked tab and missing characters', () => {
    expect(hotkeyAction({ code: 'KeyI' }, { ...base, editable: true })).toBeNull();
    expect(hotkeyAction({ code: 'KeyI' }, { ...base, modalOpen: true })).toBeNull();
    expect(hotkeyAction({ code: 'KeyI' }, { ...base, tabLocked: true })).toBeNull();
    expect(hotkeyAction({ code: 'KeyI' }, { ...base, hasCharacter: false })).toBeNull();
  });

  it('never fires on auth, character select or battle screens', () => {
    for (const screen of HOTKEY_BLOCKED_SCREENS) {
      expect(hotkeyAction({ code: 'KeyM' }, { ...base, screen }), screen).toBeNull();
    }
  });

  it('ignores keys it does not own', () => {
    expect(hotkeyAction({ code: 'KeyQ', key: 'q' }, base)).toBeNull();
    expect(hotkeyAction({ key: 'Enter' }, base)).toBeNull();
  });
});

describe('editable target detection', () => {
  it('treats inputs, textareas, selects and contenteditable as editable', () => {
    for (const tag of ['input', 'textarea', 'select']) {
      const el = document.createElement(tag);
      expect(isEditableTarget(el), tag).toBe(true);
    }
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    expect(isEditableTarget(editable)).toBe(true);
    expect(isEditableTarget(document.createElement('button'))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe('installNavigationHotkeys', () => {  it('calls the handler once, prevents default and can be disposed', () => {
    const onHotkey = vi.fn();
    const dispose = installNavigationHotkeys({
      getContext: () => base,
      onHotkey,
    });

    const event = new KeyboardEvent('keydown', {
      key: 'm',
      code: 'KeyM',
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(event);
    expect(onHotkey).toHaveBeenCalledWith('map');
    expect(event.defaultPrevented).toBe(true);

    dispose();
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'm', code: 'KeyM', bubbles: true }),
    );
    expect(onHotkey).toHaveBeenCalledTimes(1);
  });

  it('reads the target so a focused input blocks the shortcut', () => {
    const onHotkey = vi.fn();
    const dispose = installNavigationHotkeys({
      getContext: (target) => ({ ...base, editable: isEditableTarget(target) }),
      onHotkey,
    });
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();

    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'i', code: 'KeyI', bubbles: true }),
    );
    expect(onHotkey).not.toHaveBeenCalled();
    dispose();
  });
});

describe('browser history keys', () => {
  it('recognises Backspace and Alt+Arrow as navigation', () => {
    expect(isBrowserNavKey({ key: 'Backspace' })).toBe(true);
    expect(isBrowserNavKey({ key: 'ArrowLeft', altKey: true })).toBe(true);
    expect(isBrowserNavKey({ key: 'ArrowRight', altKey: true })).toBe(true);
    expect(isBrowserNavKey({ key: 'Home', altKey: true })).toBe(true);
    expect(isBrowserNavKey({ key: 'BrowserBack' })).toBe(true);
    expect(isBrowserNavKey({ key: 'ArrowLeft' })).toBe(false);
    expect(isBrowserNavKey({ key: 'Home' })).toBe(false);
    expect(isBrowserNavKey({ key: 'Delete' })).toBe(false);
    expect(isBrowserNavKey({ key: 'Backspace', defaultPrevented: true })).toBe(false);
  });

  it('cancels the browser default while the game is active and leaves inputs alone', () => {
    const dispose = installBrowserNavGuard({
      isActive: (target) => !isEditableTarget(target),
    });

    const onPage = new KeyboardEvent('keydown', {
      key: 'Backspace',
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(onPage);
    expect(onPage.defaultPrevented).toBe(true);

    const input = document.createElement('input');
    document.body.append(input);
    const inField = new KeyboardEvent('keydown', {
      key: 'Backspace',
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(inField);
    expect(inField.defaultPrevented).toBe(false);

    const altLeft = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(altLeft);
    expect(altLeft.defaultPrevented).toBe(true);

    dispose();
    const afterDispose = new KeyboardEvent('keydown', {
      key: 'Backspace',
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(afterDispose);
    expect(afterDispose.defaultPrevented).toBe(false);
  });
});
