// Generates the browser favicon set from one vector geometry.
// No image libraries: the PNG encoder below uses only Node built-ins.
//
//   .tools/node/bin/node scripts/gen-favicon.mjs
//
// Outputs: client/favicon.svg, client/favicon-32.png, client/favicon-180.png.
// The icon is a radiation trefoil on a rusty gear plate, matching the game's
// dark/amber UI palette. Keep the geometry in this file as the single source.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'client');

const COLORS = {
  bg: [0x17, 0x13, 0x10],
  border: [0x4a, 0x36, 0x26],
  panel: [0x24, 0x1c, 0x16],
  gear: [0x6b, 0x4a, 0x2f],
  dark: [0x0f, 0x0c, 0x0a],
  accent: [0xc9, 0xa2, 0x27],
};

const SIZE = 256;
const CX = SIZE / 2;
const CY = SIZE / 2;
const WEDGE = { inner: 30, outer: 72, half: 28, centers: [90, 210, 330] };
const RING = { outer: 86, inner: 80 };
const PLATE = { radius: 48, inset: 8, innerRadius: 42 };
const GEAR = { teeth: 8, width: 22, height: 34, radius: 92 };

function inRoundedRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.max(x0 + r, Math.min(x, x1 - r));
  const cy = Math.max(y0 + r, Math.min(y, y1 - r));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function inRotatedRect(x, y, cx, cy, w, h, angle) {
  const c = Math.cos(-angle);
  const s = Math.sin(-angle);
  const dx = x - cx;
  const dy = y - cy;
  const rx = dx * c - dy * s;
  const ry = dx * s + dy * c;
  return Math.abs(rx) <= w / 2 && Math.abs(ry) <= h / 2;
}

function angularDistance(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function render(size) {
  const ss = 4;
  const w = size * ss;
  const scale = w / SIZE;
  const pixels = new Uint8Array(w * w * 4);

  const put = (x, y, color) => {
    const i = (y * w + x) * 4;
    pixels[i] = color[0];
    pixels[i + 1] = color[1];
    pixels[i + 2] = color[2];
    pixels[i + 3] = 255;
  };

  for (let y = 0; y < w; y++) {
    for (let x = 0; x < w; x++) {
      const px = x / scale;
      const py = y / scale;

      // Rounded plate: border ring, then the dark interior.
      if (!inRoundedRect(px, py, 4, 4, 252, 252, PLATE.radius)) {
        put(x, y, COLORS.bg);
        continue;
      }
      if (!inRoundedRect(px, py, 4 + PLATE.inset, 4 + PLATE.inset, 252 - PLATE.inset, 252 - PLATE.inset, PLATE.innerRadius)) {
        put(x, y, COLORS.border);
        continue;
      }
      put(x, y, COLORS.bg);

      // Gear teeth behind the ring.
      let onGear = false;
      for (let i = 0; i < GEAR.teeth; i++) {
        const angle = (i * 360) / GEAR.teeth;
        const rad = (angle * Math.PI) / 180;
        const tx = CX + Math.cos(rad) * GEAR.radius;
        const ty = CY + Math.sin(rad) * GEAR.radius;
        if (inRotatedRect(px, py, tx, ty, GEAR.width, GEAR.height, rad)) {
          onGear = true;
          break;
        }
      }
      if (onGear) {
        put(x, y, COLORS.gear);
        continue;
      }

      // Ring around the trefoil.
      const dx = px - CX;
      const dy = py - CY;
      const radius = Math.hypot(dx, dy);
      if (radius <= RING.outer && radius > RING.inner) {
        put(x, y, COLORS.gear);
        continue;
      }
      if (radius <= RING.inner) {
        put(x, y, COLORS.panel);
      } else {
        continue;
      }

      // Dark disk behind the trefoil keeps the wedges readable at 16 px.
      if (radius <= WEDGE.outer + 2) {
        put(x, y, COLORS.dark);
      }

      if (radius >= WEDGE.inner && radius <= WEDGE.outer) {
        const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
        if (WEDGE.centers.some((center) => angularDistance(angle, center) <= WEDGE.half)) {
          put(x, y, COLORS.accent);
        }
      }

      // Center hub.
      if (radius <= 14) put(x, y, COLORS.dark);
      if (radius <= 6) put(x, y, COLORS.accent);
    }
  }

  // Box-filter downsample.
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const i = ((y * ss + sy) * w + (x * ss + sx)) * 4;
          r += pixels[i];
          g += pixels[i + 1];
          b += pixels[i + 2];
        }
      }
      const n = ss * ss;
      const o = (y * size + x) * 4;
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
      out[o + 3] = 255;
    }
  }
  return out;
}

// --- Minimal PNG encoder (RGBA, 8 bit) -------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function encodePng(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- SVG -------------------------------------------------------------------

function polar(angle, radius) {
  const rad = (angle * Math.PI) / 180;
  return [CX + Math.cos(rad) * radius, CY + Math.sin(rad) * radius];
}

function wedgePath(center) {
  const a1 = center - WEDGE.half;
  const a2 = center + WEDGE.half;
  const [ox1, oy1] = polar(a1, WEDGE.outer);
  const [ox2, oy2] = polar(a2, WEDGE.outer);
  const [ix2, iy2] = polar(a2, WEDGE.inner);
  const [ix1, iy1] = polar(a1, WEDGE.inner);
  return [
    `M ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `A ${WEDGE.outer} ${WEDGE.outer} 0 0 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)}`,
    `L ${ix2.toFixed(2)} ${iy2.toFixed(2)}`,
    `A ${WEDGE.inner} ${WEDGE.inner} 0 0 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function svg() {
  const teeth = Array.from({ length: GEAR.teeth }, (_, i) => {
    const angle = (i * 360) / GEAR.teeth;
    return `    <rect x="${CX - GEAR.width / 2}" y="${CY - GEAR.radius - GEAR.height / 2}" width="${GEAR.width}" height="${GEAR.height}" rx="4" transform="rotate(${angle} ${CX} ${CY})"/>`;
  }).join('\n');
  const wedges = WEDGE.centers.map((center) => `    <path d="${wedgePath(center)}"/>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="Пустошь: Ржавый Предел">
  <rect width="${SIZE}" height="${SIZE}" rx="${PLATE.radius}" fill="#171310"/>
  <rect x="4" y="4" width="248" height="248" rx="${PLATE.radius}" fill="none" stroke="#4a3626" stroke-width="${PLATE.inset}"/>
  <g fill="#6b4a2f">
${teeth}
  </g>
  <circle cx="${CX}" cy="${CY}" r="${RING.outer}" fill="#6b4a2f"/>
  <circle cx="${CX}" cy="${CY}" r="${RING.inner}" fill="#241c16"/>
  <circle cx="${CX}" cy="${CY}" r="${WEDGE.outer + 2}" fill="#0f0c0a"/>
  <g fill="#c9a227">
${wedges}
  </g>
  <circle cx="${CX}" cy="${CY}" r="14" fill="#0f0c0a"/>
  <circle cx="${CX}" cy="${CY}" r="6" fill="#c9a227"/>
</svg>
`;
}

// --- Main ------------------------------------------------------------------

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'favicon.svg'), svg());
for (const size of [32, 180]) {
  fs.writeFileSync(path.join(OUT, `favicon-${size}.png`), encodePng(size, render(size)));
  console.log(`wrote client/favicon-${size}.png`);
}
console.log('wrote client/favicon.svg');
