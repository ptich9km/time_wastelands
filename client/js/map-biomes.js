// v0.39: ground textures for the world map (art_extraction/37-map-biome-atlas.md).
//
// The atlas is cut into four seamless 512x512 tiles by
// `scripts/cut-map-biomes.py`; keep this list explicit so a missing file shows
// up as a test failure instead of a silent 404 on the map screen.
/** @type {Record<string, string>} */
export const BIOME_TILES = {
  grass: '/assets/textures/map/biome_grass.png',
  dirt: '/assets/textures/map/biome_dirt.png',
  desert: '/assets/textures/map/biome_desert.png',
  ash: '/assets/textures/map/biome_ash.png',
};

/** Biome names in the order the atlas ships them. */
export const BIOME_NAMES = Object.keys(BIOME_TILES);

/**
 * @param {string} biome
 * @returns {string | null}
 */
export function biomeTileUrl(biome) {
  return BIOME_TILES[biome] ?? null;
}
