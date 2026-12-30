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
  it('fills the viewport and scales the map by height relative to the 8-row Arena', () => {
    expect(CSS).toContain('body:has(.battle-screen) .screen {');
    expect(CSS).toContain('height: 100dvh;');
    expect(CSS).toContain('body:has(.battle-screen) .battle-map-view {');
    expect(CSS).toMatch(
      /body:has\(\.battle-screen\) \.battle-map-view \{[\s\S]*?width: auto !important;[\s\S]*?height: calc\(100% \* var\(--map-height-ratio, 1\)\) !important;/,
    );
    expect(CSS).toContain('overflow-x: scroll;');
    expect(CSS).toContain('overflow-y: auto;');
    expect(RENDER).toContain("--map-height-ratio");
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

  it('shows the error as an overlay so rejected clicks cannot resize the board', () => {
    expect(CSS).toContain('body:has(.battle-screen) .battle-error {');
    expect(CSS).toMatch(
      /body:has\(\.battle-screen\) \.battle-error \{[\s\S]*?position: absolute;[\s\S]*?bottom: calc\(100% \+ 8px\);/,
    );
    expect(CSS).toMatch(
      /body:has\(\.battle-screen\) \.battle-error\[hidden\] \{[\s\S]*?display: none;/,
    );
  });

  it('tweens animated monsters along a fresh route', () => {
    expect(RENDER).toContain('function animateMobPath(');
    expect(RENDER).toContain('animateMobPath(g, movePath, hexSize, PLAYER_MOVE_MS);');
  });
});

describe('v0.85 no field shake and no in-flow overlay resizes', () => {
  it('keeps the impact flash but never translates the map', () => {
    const source = fs.readFileSync(
      path.join(ROOT, 'client/js/screens/battle-map.js'),
      'utf8',
    );
    expect(source).not.toContain('cameraKick');
    expect(source).not.toContain('data-shake');
    expect(source).toContain('impactFlash();');
  });

  it('positions the battle banner and tactical plan as overlays', () => {
    expect(CSS).toMatch(
      /body:has\(\.battle-screen\) \.battle-banner \{[\s\S]*?position: absolute;/,
    );
    expect(CSS).toMatch(
      /body:has\(\.battle-screen\) \.battle-plan \{[\s\S]*?position: absolute;/,
    );
    expect(CSS).toMatch(
      /body:has\(\.battle-screen\) \.battle-plan\[hidden\] \{[\s\S]*?display: none;/,
    );
  });

  it('keeps button widths stable and preserves the tactical icon/label', () => {
    const source = fs.readFileSync(
      path.join(ROOT, 'client/js/screens/battle-map.js'),
      'utf8',
    );
    expect(CSS).toMatch(
      /body:has\(\.battle-screen\) \.battle-btn-cost \{[\s\S]*?min-width: 26px;/,
    );
    // v1.97: the dock labels carry the tactical label span now.
    expect(source).toContain('battle-btn-label');
    expect(source).not.toContain('btn.textContent = ui.tactical');
    expect(source).toContain('await Promise.all([loadWeaponBurst(), loadAbilities()]);');
  });
});
