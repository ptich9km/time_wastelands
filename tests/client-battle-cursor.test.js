// v0.71: dynamic gathering cursor for battlefield resources.

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  GATHER_CURSOR_KEYS,
  gatherCursorCss,
  gatherCursorKey,
  gatherCursorPreloadUrls,
  gatherCursorState,
  gatherCursorUrl,
} from '../client/js/battle/gather-cursor.js';

describe('gather cursor state', () => {
  it('switches between far, blocked and animated ready states', () => {
    const base = { hovered: true, ready: true, mode: 'idle', distance: 1, ap: 10, cost: 2 };
    expect(gatherCursorState(base)).toBe('ready');
    expect(gatherCursorState({ ...base, distance: 3 })).toBe('far');
    expect(gatherCursorState({ ...base, ap: 1 })).toBe('blocked');
    expect(gatherCursorState({ ...base, hovered: false })).toBeNull();
    expect(gatherCursorState({ ...base, mode: 'shoot' })).toBeNull();
    expect(gatherCursorState({ ...base, ready: false })).toBeNull();
  });

  it('picks item-specific art and cycles the four ready frames', () => {
    expect(gatherCursorKey('wild_mushroom')).toBe('wild_mushroom');
    expect(gatherCursorKey('wild_herbs')).toBe('wild_herbs');
    expect(gatherCursorKey('crate')).toBe('crate');
    expect(gatherCursorKey('wood')).toBe('wood');
    expect(gatherCursorKey('unknown_food')).toBe('wild_mushroom');
    expect(gatherCursorUrl('wild_herbs', 'far')).toBe(
      '/assets/cursors/gather/wild_herbs_far.png',
    );
    expect(gatherCursorUrl('wood', 'ready', 0)).toContain('wood_ready_0.png');
    expect(gatherCursorUrl('crate', 'blocked')).toBe(
      '/assets/cursors/gather/crate_blocked.png',
    );
    expect(gatherCursorUrl('wild_mushroom', 'ready', 0)).toContain('wild_mushroom_ready_0.png');
    expect(gatherCursorUrl('wild_mushroom', 'ready', 3)).toContain('wild_mushroom_ready_3.png');
    expect(gatherCursorUrl('wild_mushroom', 'ready', 4)).toContain('wild_mushroom_ready_0.png');
    expect(gatherCursorCss('wild_mushroom', 'ready', 1)).toContain("2 2, pointer");
  });

  it('ships every runtime cursor frame as a 32x32 PNG', () => {
    const dir = path.resolve(__dirname, '..', 'client', 'assets', 'cursors', 'gather');
    const urls = gatherCursorPreloadUrls();
    expect(urls).toHaveLength(GATHER_CURSOR_KEYS.length * 6);
    for (const url of urls) {
      const file = path.join(dir, path.basename(url));
      expect(fs.existsSync(file), file).toBe(true);
      const bytes = fs.readFileSync(file);
      // PNG IHDR width/height at offsets 16..24.
      expect(bytes.readUInt32BE(16), file).toBe(32);
      expect(bytes.readUInt32BE(20), file).toBe(32);
    }
  });

  it('wires the dynamic cursor into the battle stylesheet', () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, '..', 'client', 'css', 'style.css'),
      'utf8',
    );
    expect(css).toContain('.battle-map-shell[data-gather-cursor] .battle-map-svg');
    expect(css).toContain('cursor: var(--gather-cursor, pointer)');
  });
});
