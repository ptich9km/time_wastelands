// v0.4: bundled portraits are 128x128 PNGs cut from the atlas. A player can
// replace one with a cropped photo from the creation screen; the browser sends
// it as a PNG data URL and the server only accepts exactly that shape.

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const DATA_URL_RE = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/;
const MAX_BYTES = 512 * 1024;

export function decodePortraitDataUrl(value: unknown): Buffer | null {
  if (typeof value !== 'string') return null;
  const match = DATA_URL_RE.exec(value);
  if (!match) return null;
  const bytes = Buffer.from(match[1], 'base64');
  if (bytes.length < 33 || bytes.length > MAX_BYTES) return null;
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (bytes.toString('ascii', 12, 16) !== 'IHDR') return null;
  if (bytes.readUInt32BE(16) !== 128 || bytes.readUInt32BE(20) !== 128) return null;
  return bytes;
}
