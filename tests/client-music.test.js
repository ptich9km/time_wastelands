// v0.5: the global soundtrack is a fixed loopable playlist; every OGG must be
// present in the committed runtime folder.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  MUSIC_CROSSFADE_SECONDS,
  MUSIC_TRACKS,
  nextTrackIndex,
  trackUrl,
} from '../client/js/music.js';

const ROOT = path.resolve(__dirname, '..');
const MUSIC_DIR = path.join(ROOT, 'client', 'assets', 'audio', 'music');

describe('v0.5 soundtrack', () => {
  it('has six committed OGG tracks', () => {
    expect(MUSIC_TRACKS).toHaveLength(6);
    for (const file of MUSIC_TRACKS) {
      const full = path.join(MUSIC_DIR, file);
      expect(fs.existsSync(full), file).toBe(true);
      expect(fs.statSync(full).size, file).toBeGreaterThan(100_000);
    }
  });

  it('loops the playlist and uses the runtime URL', () => {
    expect(nextTrackIndex(MUSIC_TRACKS.length - 1)).toBe(0);
    expect(nextTrackIndex(0)).toBe(1);
    expect(trackUrl(0)).toBe(`/assets/audio/music/${MUSIC_TRACKS[0]}`);
    expect(MUSIC_CROSSFADE_SECONDS).toBeGreaterThan(0);
  });
});
