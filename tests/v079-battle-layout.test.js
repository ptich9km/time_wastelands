// v0.79: the battle board fills the viewport height, scales the map to the
// available height (horizontal scrolling remains) and keeps the command groups
// compact so the page does not grow a vertical scrollbar.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const CSS = fs.readFileSync(path.join(ROOT, 'client/css/battle.css'), 'utf8');
const RENDER = fs.readFileSync(
  path.join(ROOT, 'client/js/battle/hex-render.js'),
  'utf8',
);

describe('v0.79 battle viewport layout', () => {
  it('fills the viewport and scales the map by height', () => {
    expect(CSS).toContain('body:has(.battle-screen) .screen {');
    expect(CSS).toContain('height: 100dvh;');
    expect(CSS).toContain('body:has(.battle-screen) .battle-map-view {');
    expect(CSS).toMatch(
      /body:has\(\.battle-screen\) \.battle-map-view \{[\s\S]*?width: auto !important;[\s\S]*?height: 100% !important;/,
    );
    expect(CSS).toContain('overflow-x: auto;');
    expect(CSS).toContain('body:has(.battle-screen) {');
    expect(CSS).toContain('overflow: hidden;');
  });

  it('keeps the four command groups in one row on short/wide screens', () => {
    expect(CSS).toMatch(
      /@media \(max-height: 1180px\) \{[\s\S]*?\.battle-buttons \{[\s\S]*?flex-direction: row;[\s\S]*?flex-wrap: nowrap;/,
    );
    expect(CSS).toContain('flex: 1 1 calc(50% - 6px);');
    expect(RENDER).toContain("class: 'battle-decal-layer'");
  });
});

describe('v0.80 hover stability', () => {
  it('does not redraw the battle board when the pointer leaves a hex', () => {
    const source = fs.readFileSync(
      path.join(ROOT, 'client/js/screens/battle-map.js'),
      'utf8',
    );
    expect(source).not.toContain(
      'if (!hex) {\n            clearGatherCursor();\n            redraw();',
    );
    expect(source).toContain("hintEl.textContent = '';");
  });
});


describe('v0.80 hover stability details', () => {
  it('reserves a fixed hint line so hover hints cannot resize the board', () => {
    expect(CSS).toContain('body:has(.battle-screen) .battle-hint:empty {');
    expect(CSS).toMatch(
      /body:has\(\.battle-screen\) \.battle-hint:empty \{[\s\S]*?display: block;[\s\S]*?height: 1\.3em;/,
    );
  });

  it('ignores the mouseout that fires while moving to a neighbouring hex', () => {
    expect(RENDER).toContain('if (related?.dataset?.hex) return;');
  });

  it('tweens animated monsters along a fresh route', () => {
    expect(RENDER).toContain('function animateMobPath(');
    expect(RENDER).toContain('animateMobPath(g, movePath, hexSize, PLAYER_MOVE_MS);');
  });
});
