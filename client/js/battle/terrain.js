// v0.5: deterministic procedural battlefield terrain.
// No server state is involved: the battle id seeds the hex variation and the
// location's type/art colors choose the palette.

/**
 * @typedef {object} TerrainPalette
 * @property {string} kind
 * @property {string} base
 * @property {string[]} variants
 * @property {string} accent
 * @property {string} dark
 */

/** @type {Record<string, TerrainPalette>} */
const TYPE_PALETTES = {
  city: {
    kind: 'dust',
    base: '#2b251f',
    variants: ['#302820', '#352c23', '#28221c', '#3a3026'],
    accent: '#59452f',
    dark: '#1b1713',
  },
  road: {
    kind: 'dust',
    base: '#2c2a26',
    variants: ['#33302b', '#292723', '#38342e', '#25231f'],
    accent: '#554b3e',
    dark: '#1b1916',
  },
  waste: {
    kind: 'ash',
    base: '#292826',
    variants: ['#302e2b', '#252422', '#35322e', '#2b2926'],
    accent: '#4c4942',
    dark: '#181716',
  },
  ruins: {
    kind: 'concrete',
    base: '#2d2c29',
    variants: ['#34322f', '#282724', '#393632', '#302e2b'],
    accent: '#514e48',
    dark: '#1b1a18',
  },
  camp: {
    kind: 'dirt',
    base: '#2b2820',
    variants: ['#332e24', '#29251e', '#382f24', '#302a21'],
    accent: '#5b4a33',
    dark: '#1a1712',
  },
  mine: {
    kind: 'mine',
    base: '#171513',
    variants: ['#1e1a17', '#121110', '#24201b', '#1a1714'],
    accent: '#4a382a',
    dark: '#090807',
  },
};

/** @type {TerrainPalette} */
const FOREST_PALETTE = {
  kind: 'grass',
  base: '#293128',
  variants: ['#303a2d', '#252d24', '#35402f', '#2c3528'],
  accent: '#5b7044',
  dark: '#171c16',
};

/** @type {TerrainPalette} */
const DEAD_FOREST_PALETTE = {
  kind: 'dead_grass',
  base: '#2d2b27',
  variants: ['#34312c', '#282622', '#39352f', '#302d28'],
  accent: '#595044',
  dark: '#191816',
};

/** @type {TerrainPalette} */
const SPORE_PALETTE = {
  kind: 'spore',
  base: '#293126',
  variants: ['#303a2c', '#242c21', '#35402e', '#2c3527'],
  accent: '#3a5a3a',
  dark: '#161d15',
};

/**
 * @param {unknown} value
 * @returns {number}
 */
function hashString(value) {
  let h = 2166136261;
  const text = String(value ?? '');
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * @param {number} seed
 * @returns {() => number}
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {string} color
 * @returns {{ r: number, g: number, b: number }}
 */
function hexToRgb(color) {
  const value = String(color ?? '').replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(value)) return { r: 42, g: 36, b: 32 };
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

/**
 * @param {{ r: number, g: number, b: number }} rgb
 * @returns {string}
 */
function toHex({ r, g, b }) {
  /** @param {number} v */
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g)
    .toString(16)
    .padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

/**
 * @param {{ id?: string, type?: string, art?: { ground?: string, weather?: string } } | null | undefined} location
 * @returns {TerrainPalette}
 */
export function terrainPalette(location) {
  const id = String(location?.id ?? '');
  const type = String(location?.type ?? 'waste');
  const art = location?.art ?? {};
  const ground = /^#[0-9a-f]{6}$/i.test(String(art.ground ?? '')) ? art.ground : null;

  if (id === 'pine_forest' || id === 'pine_guard' || id === 'hunter_camp') {
    return ground ? { ...FOREST_PALETTE, base: ground } : FOREST_PALETTE;
  }
  if (id === 'dead_forest') return DEAD_FOREST_PALETTE;
  if (id === 'rotten_hollow' || art.weather === 'spore_mist') {
    return SPORE_PALETTE;
  }
  const palette = TYPE_PALETTES[type] ?? TYPE_PALETTES.waste;
  return ground ? { ...palette, base: ground } : palette;
}

/**
 * @param {TerrainPalette} palette
 * @param {string | number} seed
 * @param {number} q
 * @param {number} r
 * @returns {string}
 */
export function colorForHex(palette, seed, q, r) {
  // v1.99: seamless ground. The color follows a low-frequency spatial wave,
  // so adjacent hexes get near-identical tones and no hex grid reads through;
  // the old per-hex random pick made every cell edge visible.
  const phase = ((hashString(String(seed)) % 997) / 997) * Math.PI * 2;
  const wave =
    Math.sin(q * 0.45 + r * 0.8 + phase) +
    Math.sin(q * 0.21 - r * 0.34 + phase * 1.7);
  const t = (wave + 2) / 4; // smooth 0..1 over space
  // Interpolate between the two neighbouring palette tones so even the variant
  // boundary blends instead of stepping.
  const pos = t * (palette.variants.length - 1);
  const i = Math.floor(pos);
  const frac = pos - i;
  const a = palette.variants[i];
  const b = palette.variants[Math.min(i + 1, palette.variants.length - 1)];
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return toHex({
    r: Math.round(ca.r + (cb.r - ca.r) * frac + (t - 0.5) * 8),
    g: Math.round(ca.g + (cb.g - ca.g) * frac + (t - 0.5) * 8),
    b: Math.round(ca.b + (cb.b - ca.b) * frac + (t - 0.5) * 8),
  });
}

/** Returns small SVG marks for a 48x48 repeating terrain pattern. */
/**
 * @param {TerrainPalette} palette
 * @param {string | number} seed
 * @returns {any[]}
 */
export function makePatternMarks(palette, seed) {
  const random = mulberry32(hashString(`${seed}:marks`));
  const marks = [];
  const count =
    palette.kind === 'grass' || palette.kind === 'dead_grass'
      ? 14
      : palette.kind === 'spore'
        ? 10
        : palette.kind === 'mine'
          ? 8
          : 12;
  for (let i = 0; i < count; i++) {
    const x = 2 + random() * 44;
    const y = 2 + random() * 44;
    const dot = random() > (palette.kind === 'grass' ? 0.42 : 0.7);
    if (dot) {
      marks.push({ type: 'dot', x, y, r: 0.7 + random() * 1.1 });
    } else {
      const length = 2 + random() * 5;
      const angle = random() * Math.PI;
      marks.push({
        type: 'line',
        x,
        y,
        x2: x + Math.cos(angle) * length,
        y2: y + Math.sin(angle) * length,
      });
    }
  }
  return marks;
}
