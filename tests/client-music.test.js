// @vitest-environment jsdom
// v0.8: the global soundtrack has 15 OGG tracks. The current nine weigh 20,
// the original six weigh 10, and the weighted shuffle bag keeps every track.

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  MUSIC_CROSSFADE_SECONDS,
  MUSIC_STATE_KEY,
  MUSIC_TRACKS,
  MUSIC_TRACK_WEIGHTS,
  buildWeightedBag,
  readMusicState,
  writeMusicState,
  trackUrl,
} from '../client/js/music.js';

const ROOT = path.resolve(__dirname, '..');
const MUSIC_DIR = path.join(ROOT, 'client', 'assets', 'audio', 'music');

describe('v0.8 weighted soundtrack', () => {
  it('persists the current track, position and stable file name across reloads', () => {
    window.localStorage.removeItem(MUSIC_STATE_KEY);
    expect(readMusicState()).toBeNull();
    writeMusicState(3, 42.5);
    expect(readMusicState()).toMatchObject({
      index: 3,
      file: MUSIC_TRACKS[3],
      time: 42.5,
    });
    expect(JSON.parse(window.localStorage.getItem(MUSIC_STATE_KEY)).file).toBe(
      MUSIC_TRACKS[3],
    );
  });

  it('has fifteen committed OGG tracks', () => {
    expect(MUSIC_TRACKS).toHaveLength(15);
    for (const file of MUSIC_TRACKS) {
      const full = path.join(MUSIC_DIR, file);
      expect(fs.existsSync(full), file).toBe(true);
      expect(fs.statSync(full).size, file).toBeGreaterThan(100_000);
    }
  });

  it('weights current tracks 20 and legacy tracks 10 without starving them', () => {
    const current = MUSIC_TRACKS.filter((file) => MUSIC_TRACK_WEIGHTS[file] === 20);
    const legacy = MUSIC_TRACKS.filter((file) => MUSIC_TRACK_WEIGHTS[file] === 10);
    expect(current).toHaveLength(9);
    expect(legacy).toHaveLength(6);

    const bag = buildWeightedBag();
    expect(bag).toHaveLength(current.length * 2 + legacy.length);
    for (const index of bag) {
      const file = MUSIC_TRACKS[index];
      expect(MUSIC_TRACK_WEIGHTS[file]).toBeGreaterThanOrEqual(10);
    }
    for (const file of MUSIC_TRACKS) {
      const index = MUSIC_TRACKS.indexOf(file);
      const copies = bag.filter((entry) => entry === index).length;
      expect(copies, file).toBe(MUSIC_TRACK_WEIGHTS[file] === 20 ? 2 : 1);
    }
  });

  it('builds runtime URLs and a positive crossfade', () => {
    expect(trackUrl(0)).toBe(`/assets/audio/music/${MUSIC_TRACKS[0]}`);
    expect(MUSIC_CROSSFADE_SECONDS).toBeGreaterThan(0);
  });
});

describe('music toggle placement', () => {
  it('is reachable on the account, select and character-creation screens', () => {
    const html = fs.readFileSync(path.join(ROOT, 'client', 'index.html'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'client', 'css', 'style.css'), 'utf8');
    expect(html).toContain('id="auth-music-toggle"');
    expect(html.match(/music-btn/g) ?? []).toHaveLength(2);
    expect(css).toMatch(/body\[data-screen='create'\] \.topbar\s*\{[^}]*display:\s*flex/);
  });
});
