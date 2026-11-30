import { describe, expect, it } from 'vitest';
import {
  CROP_VIEW,
  centeredCrop,
  clampCropOffset,
  minCoverScale,
} from '../client/js/screens/portrait-crop.js';

describe('portrait crop math', () => {
  it('covers the square viewport without empty edges', () => {
    expect(minCoverScale(640, 480)).toBe(CROP_VIEW / 480);
    expect(minCoverScale(480, 640)).toBe(CROP_VIEW / 480);
  });

  it('centers a landscape image and clamps its offset to the viewport', () => {
    const state = centeredCrop(640, 480);
    expect(state.scale).toBeCloseTo(2 / 3);
    expect(state.x).toBeCloseTo((CROP_VIEW - 640 * (2 / 3)) / 2);
    expect(state.y).toBeCloseTo(0);
    const clamped = clampCropOffset(100, 100, state.scale, 640, 480);
    expect(clamped).toEqual({ x: 0, y: 0 });
    const left = clampCropOffset(-1000, -1000, state.scale, 640, 480);
    expect(left.x).toBeCloseTo(CROP_VIEW - 640 * (2 / 3));
    expect(left.y).toBe(0);
  });
});
