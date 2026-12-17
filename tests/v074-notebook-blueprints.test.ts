// v0.74: recipe scrolls are squared-notebook pages with a ballpoint-pen sketch
// of the item the recipe produces, not shared fantasy parchment icons. The
// expanded craft card shows the same sketch on the same paper background.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');

type Item = { id: string; type?: string; recipeId?: string; iconImage?: string };
type Recipe = { id: string; output: { itemId: string; qty: number } };

const items: Item[] = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'data/items.json'), 'utf8'),
).items;
const recipes: Recipe[] = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'data/recipes.json'), 'utf8'),
).recipes;

function pngSize(file: string): { width: number; height: number } {
  const png = fs.readFileSync(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

describe('v0.74 notebook blueprint art', () => {
  it('ships a 96x96 pen sketch for every recipe output', () => {
    const outputs = new Set(recipes.map((recipe) => recipe.output.itemId));
    expect(outputs.size).toBe(411);
    for (const itemId of outputs) {
      const file = path.join(ROOT, 'client/assets/icons/sketches', `${itemId}.png`);
      expect(fs.existsSync(file), itemId).toBe(true);
      expect(pngSize(file), itemId).toEqual({ width: 96, height: 96 });
    }
  });

  it('gives every one-use scroll its own paper page matching the output item', () => {
    const recipeById = new Map(recipes.map((recipe) => [recipe.id, recipe]));
    const scrolls = items.filter((item) => item.type === 'recipe');
    expect(scrolls).toHaveLength(288);
    const icons = new Set<string>();
    for (const scroll of scrolls) {
      const recipe = recipeById.get(scroll.recipeId ?? '');
      expect(recipe, scroll.id).toBeTruthy();
      const outputId = recipe!.output.itemId;
      const expected = `/assets/icons/loot/scroll_${outputId}.png`;
      expect(scroll.iconImage, scroll.id).toBe(expected);
      icons.add(expected);
      const file = path.join(ROOT, 'client', expected);
      expect(fs.existsSync(file), scroll.id).toBe(true);
      expect(pngSize(file), scroll.id).toEqual({ width: 96, height: 96 });
    }
    expect(icons.size).toBe(scrolls.length);
    for (const old of ['uncommon', 'rare', 'epic', 'blueprint']) {
      expect(
        fs.existsSync(path.join(ROOT, 'client/assets/icons/loot', `scroll_${old}.png`)),
        `old shared scroll_${old}.png should be gone`,
      ).toBe(false);
    }
  });

  it('ships the notebook paper tile and wires the sketch into expanded blueprints', () => {
    const paper = path.join(ROOT, 'client/assets/craft/notebook_paper.png');
    expect(fs.existsSync(paper)).toBe(true);
    expect(pngSize(paper)).toEqual({ width: 256, height: 256 });
    const css = fs.readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
    expect(css).toContain("/assets/craft/notebook_paper.png");
    expect(css).toContain('.craft-output-sketch');
    const craft = fs.readFileSync(path.join(ROOT, 'client/js/screens/craft.js'), 'utf8');
    expect(craft).toContain('/assets/icons/sketches/');
    expect(craft).toContain('outputSketchIcon');
    const script = path.join(ROOT, 'scripts/gen-notebook-blueprints.py');
    expect(fs.existsSync(script)).toBe(true);
  });
});
