// v0.39: map biome tiles (art 37) and shared location backdrops (art 38).
//
// The map field used to be flat biome fills; it now paints seamless ground
// textures. The mine families keep the repo at 13 wide backdrops instead of 33
// copies, so the family table has to stay in sync with data/world.json.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BIOME_TILES } from '../client/js/map-biomes.js';
import {
  BATTLE_BACKGROUNDS,
  LOCATION_BACKDROP_FAMILY,
  backdropKey,
  battleBackgroundUrl,
  mapThumbUrl,
} from '../client/js/battle/backgrounds.js';

const ROOT = path.resolve(__dirname, '..');
const CLIENT = path.join(ROOT, 'client');
const world = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/world.json'), 'utf8'));
const locations = new Map(world.locations.map((location) => [location.id, location]));

function pngHeader(file) {
  const png = fs.readFileSync(file);
  expect(png.subarray(1, 4).toString(), file).toBe('PNG');
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    colorType: png[25],
  };
}

/** Decodes a non-interlaced 8-bit RGB/RGBA PNG (the two formats we ship). */
function decodePng(file) {
  const png = fs.readFileSync(file);
  const header = pngHeader(file);
  const channels = header.colorType === 6 ? 4 : 3;
  let offset = 8;
  const idat = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString('ascii');
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IDAT') idat.push(data);
    if (type === 'IEND') break;
    offset += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = header.width * channels + 1;
  const pixels = Buffer.alloc(header.width * header.height * channels);
  for (let y = 0; y < header.height; y += 1) {
    const filter = raw[y * stride];
    for (let x = 0; x < header.width * channels; x += 1) {
      const i = y * stride + 1 + x;
      const left = x >= channels ? pixels[y * header.width * channels + x - channels] : 0;
      const up = y > 0 ? pixels[(y - 1) * header.width * channels + x] : 0;
      const upLeft =
        y > 0 && x >= channels
          ? pixels[(y - 1) * header.width * channels + x - channels]
          : 0;
      let value = raw[i];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        value += pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      pixels[y * header.width * channels + x] = value & 0xff;
    }
  }
  return { ...header, channels, pixels };
}

/** Mean absolute difference between two pixel columns/rows of a tile. */
function axisDiff(image, pick) {
  let total = 0;
  const { width, height, channels, pixels } = image;
  const at = (x, y) => {
    const base = (y * width + x) * channels;
    return (pixels[base] + pixels[base + 1] + pixels[base + 2]) / 3;
  };
  if (pick === 'x') {
    for (let y = 0; y < height; y += 1) {
      total += Math.abs(at(0, y) - at(width - 1, y));
    }
    return total / height;
  }
  for (let x = 0; x < width; x += 1) {
    total += Math.abs(at(x, 0) - at(x, height - 1));
  }
  return total / width;
}

describe('v0.39 map biome tiles', () => {
  it('ships four seamless 512x512 RGB tiles', () => {
    expect(Object.keys(BIOME_TILES)).toEqual(['grass', 'dirt', 'desert', 'ash']);
    for (const [biome, url] of Object.entries(BIOME_TILES)) {
      const file = path.join(CLIENT, url.replace(/^\//, ''));
      expect(fs.existsSync(file), url).toBe(true);
      // colorType 2 = RGB: the map tints and overlays on top, no alpha needed.
      expect(pngHeader(file), biome).toEqual({ width: 512, height: 512, colorType: 2 });
    }
  });

  it('keeps the tile edges in the same range as interior pixels', () => {
    // A hard seam at the wrap reads as a grid over the whole map. The bounds are
    // loose because the seam is measured against the texture's own grain; a
    // raw, non-tiled panel fails by a wide margin.
    for (const [biome, url] of Object.entries(BIOME_TILES)) {
      const image = decodePng(path.join(CLIENT, url.replace(/^\//, '')));
      const innerX = (() => {
        let total = 0;
        for (let y = 0; y < image.height; y += 1) {
          const base = (y * image.width) * image.channels;
          const next = base + image.channels;
          total += Math.abs(image.pixels[base] - image.pixels[next]);
        }
        return total / image.height;
      })();
      expect(axisDiff(image, 'x'), `${biome} x seam`).toBeLessThan(innerX * 3 + 8);
      expect(axisDiff(image, 'y'), `${biome} y seam`).toBeLessThan(innerX * 3 + 8);
    }
  });
});

describe('v0.39 shared location backdrops', () => {
  it('ships every family backdrop at the 2048x820 frame size', () => {
    for (const key of BATTLE_BACKGROUNDS) {
      const file = path.join(CLIENT, 'assets/battle-bg', `${key}.png`);
      expect(fs.existsSync(file), key).toBe(true);
      const header = pngHeader(file);
      // Older frames are 816 tall, the art-38 family frames are 820.
      expect(header.width, key).toBe(2048);
      expect([816, 820], key).toContain(header.height);
    }
  });

  it('maps only real mine locations to existing families', () => {
    for (const [mineId, family] of Object.entries(LOCATION_BACKDROP_FAMILY)) {
      const location = locations.get(mineId);
      expect(location, `${mineId} is not a world location`).toBeTruthy();
      expect(location.type, mineId).toBe('mine');
      expect(BATTLE_BACKGROUNDS.has(family), `${mineId} -> ${family}`).toBe(true);
    }
  });

  it('gives every mine a backdrop without duplicating the art', () => {
    const mines = world.locations.filter((location) => location.type === 'mine');
    expect(mines.length).toBeGreaterThan(30);
    for (const mine of mines) {
      const key = backdropKey(mine.id);
      expect(key, mine.id).toBeTruthy();
      expect(battleBackgroundUrl(mine.id), mine.id).toBe(`/assets/battle-bg/${key}.png`);
      const thumb = mapThumbUrl(mine.id);
      expect(fs.existsSync(path.join(CLIENT, thumb.replace(/^\//, ''))), thumb).toBe(true);
    }
  });

  it('keeps every backdrop and thumbnail in sync', () => {
    for (const key of BATTLE_BACKGROUNDS) {
      const thumb = path.join(CLIENT, 'assets/map-thumbs', `${key}.jpg`);
      expect(fs.existsSync(thumb), thumb).toBe(true);
    }
    // Zones keep their own id and need no family entry.
    for (const zone of ['dead_facility', 'obsidian_quarry', 'sunken_city', 'hell_gate']) {
      expect(backdropKey(zone)).toBe(zone);
      expect(LOCATION_BACKDROP_FAMILY[zone]).toBeUndefined();
    }
    expect(backdropKey('no_such_place')).toBeNull();
  });
});
