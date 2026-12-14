// v0.73: art atlases 46-54 cut into runtime frames and wired into the client.
// Pins the runtime contract (sizes/names) and the hook points so a refactor
// cannot silently drop the painted art back to procedural fallbacks.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const read = (url) => fs.readFileSync(path.join(ROOT, url));

function pngSize(url) {
  const png = read(url);
  expect(png.subarray(1, 4).toString(), url).toBe('PNG');
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

const RUNTIME = [
  ['client/assets/cursors/pointer_default.png', 32],
  ['client/assets/cursors/pointer_blocked.png', 32],
  ...['wild_mushroom', 'wild_herbs', 'crate'].flatMap((key) => [
    [`client/assets/cursors/gather/${key}_far.png`, 32],
    [`client/assets/cursors/gather/${key}_blocked.png`, 32],
    ...Array.from({ length: 4 }, (_, i) => [`client/assets/cursors/gather/${key}_ready_${i}.png`, 32]),
  ]),
  ...['smith', 'cook', 'armorer', 'gunsmith'].flatMap((clip) =>
    Array.from({ length: 4 }, (_, i) => [`client/assets/craft/workers/${clip}_${i + 1}.png`, 128]),
  ),
  ...['wild_mushroom', 'wild_herbs', 'wasteland_berries', 'edible_roots', 'mutant_egg', 'fat_grubs',
    'clean_water', 'scrap_cache', 'salt_crust', 'wild_gourd', 'ember_fungus', 'spore_pod'].map(
    (id) => [`client/assets/forage/${id}.png`, 64],
  ),
  ...['wild_mushroom', 'wild_herbs', 'scrap_cache'].flatMap((key) =>
    Array.from({ length: 4 }, (_, i) => [`client/assets/forage/anim/${key}_ready_${i}.png`, 64]),
  ),
  ...['burn', 'poison', 'bleed', 'stun', 'smoke', 'flash', 'buff', 'stealth', 'arm_broken',
    'leg_broken', 'concussion', 'overheat'].map((id) => [`client/assets/icons/status/${id}.png`, 32]),
  ...['burn', 'poison', 'stun', 'buff'].flatMap((kind) =>
    Array.from({ length: 4 }, (_, i) => [`client/assets/fx/status/${kind}_${i}.png`, 64]),
  ),
  ...['pyrokinesis', 'cure', 'antidote', 'blinding_ray', 'psi_shield', 'psi_stun', 'supernova',
    'viper_bite', 'inferno', 'distant_cure', 'barricade', 'one_shot_one_death', 'sneak', 'trench',
    'restore', 'double_medkit', 'run'].map((id) => [`client/assets/icons/abilities/${id}.png`, 32]),
  ...['pyro', 'heal', 'shield', 'nova'].flatMap((school) =>
    Array.from({ length: 4 }, (_, i) => [`client/assets/fx/abilities/${school}_${i}.png`, 64]),
  ),
  ...['weapon_light', 'weapon_medium', 'weapon_heavy', 'weapon_sniper', 'weapon_melee', 'armor',
    'medicine', 'cooking'].map((id) => [`client/assets/icons/skills/skill_${id}.png`, 32]),
  ...['weapon', 'launcher', 'armor', 'ammo', 'backpack', 'food', 'items'].map(
    (id) => [`client/assets/craft/branch_${id}.png`, 32],
  ),
  ...['cooking', 'medicine', 'craft', 'psi'].flatMap((clip) =>
    Array.from({ length: 4 }, (_, i) => [`client/assets/icons/ui/anim/${clip}_${i}.png`, 32]),
  ),
  ...['impact', 'slash', 'explosion', 'acid'].flatMap((kind) =>
    Array.from({ length: 4 }, (_, i) => [`client/assets/fx/combat/${kind}_${i}.png`, 96]),
  ),
  ...['stat_str', 'stat_agi', 'stat_int', 'stat_end', 'stat_per', 'stat_intel', 'buff_food',
    'buff_hp', 'buff_ap', 'buff_psi', 'buff_regen', 'buff_exp'].map(
    (id) => [`client/assets/icons/buffs/${id}.png`, 32],
  ),
  ...['mushroom_stew', 'meat_stew', 'herb_tea', 'root_flatbread'].flatMap((id) =>
    Array.from({ length: 4 }, (_, i) => [`client/assets/fx/food/${id}_${i}.png`, 96]),
  ),
  ...['battle', 'caravan', 'boss', 'teleport', 'event', 'shop', 'workshop', 'bank', 'hospital',
    'arena', 'dungeon', 'quest'].map((id) => [`client/assets/icons/map/marker_${id}.png`, 32]),
  ...['battle_pulse', 'caravan_move', 'teleport_glow', 'boss_aura'].flatMap((clip) =>
    Array.from({ length: 4 }, (_, i) => [`client/assets/fx/map/${clip}_${i}.png`, 48]),
  ),
];

describe('v0.73 art integration', () => {
  it('ships every runtime frame with the contracted canvas', () => {
    for (const [url, size] of RUNTIME) {
      expect(fs.existsSync(path.join(ROOT, url)), url).toBe(true);
      expect(pngSize(url), url).toEqual([size, size]);
    }
    for (const id of ['workshop', 'forge', 'kitchen', 'armory']) {
      expect(pngSize(`client/assets/craft/branch_bg_${id}.png`)).toEqual([1600, 700]);
    }
  });

  it('gives every ability an iconImage that exists on disk', () => {
    const data = JSON.parse(read('data/abilities.json').toString('utf8'));
    for (const ability of data.abilities) {
      expect(ability.iconImage, ability.id).toBe(`/assets/icons/abilities/${ability.id}.png`);
      expect(fs.existsSync(path.join(ROOT, 'client', ability.iconImage)), ability.id).toBe(true);
    }
  });

  it('wires the new art into the client hooks', () => {
    const craft = read('client/js/screens/craft.js').toString('utf8');
    expect(craft).toContain('/assets/craft/workers/');
    expect(craft).toContain('/assets/icons/ui/anim/');
    expect(craft).not.toContain('playerFrameUrl');
    expect(craft).toContain('const workerFps = 3;');
    expect(craft).not.toContain("bottom: '13%'");
    const style = read('client/css/style.css').toString('utf8');
    expect(style).toContain('translateY(10px)');
    expect(style).toContain('.craft-job-bar-fill');
    const hex = read('client/js/battle/hex-render.js').toString('utf8');
    expect(hex).toContain('/assets/forage/');
    expect(hex).toContain('/assets/fx/status/');
    expect(hex).toContain('/assets/fx/combat');
    expect(hex).toContain('/assets/fx/abilities');
    const map = read('client/js/screens/map.js').toString('utf8');
    expect(map).toContain('/assets/icons/map/');
    expect(map).toContain('/assets/fx/map/');
    const battle = read('client/js/screens/battle-map.js').toString('utf8');
    expect(battle).toContain('/assets/icons/status/');
    expect(battle).toContain('ability.iconImage');
    expect(battle).toContain('ABILITY_CAST_SCHOOL');
    const character = read('client/js/screens/character.js').toString('utf8');
    expect(character).toContain('/assets/icons/skills/skill_');
    expect(character).toContain('/assets/icons/buffs/stat_');
    expect(character).toContain('/assets/fx/food/');
  });
});
