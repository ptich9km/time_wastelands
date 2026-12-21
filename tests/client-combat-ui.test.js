// @vitest-environment jsdom
// v0.99: item cards expose pellets, damage family hints and ER/RR armor stats.

import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { setLang, t } from '../client/js/i18n.js';
import { armorStatsHtml, itemStatsText, statBuffed, statDebuffed } from '../client/js/item-stats.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));
const items = new Map(
  JSON.parse(readFileSync(path.join(ROOT, 'data/items.json'), 'utf8')).items.map((item) => [item.id, item]),
);

beforeAll(async () => {
  document.body.innerHTML = '<div></div>';
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => RU,
  });
  await setLang('ru');
});

describe('v0.99 combat item tooltips', () => {
  it('shows pellets and laser/plasma/Gauss hints', () => {
    const shotgun = itemStatsText(items.get('combat_shotgun'));
    expect(shotgun).toContain(t('ui.item.pellets', { n: 8 }));
    expect(itemStatsText(items.get('plasma_carbine'))).toContain(t('ui.item.ammo_effect.plasma'));
    expect(itemStatsText(items.get('energy_rifle'))).toContain(t('ui.item.ammo_effect.laser'));
    expect(itemStatsText(items.get('gauss_scout'))).toContain(t('ui.item.ammo_effect.gauss'));
  });

  it('shows separate physical, energy and radiation armor values', () => {
    const vest = items.get('drifter_vest');
    const text = itemStatsText(vest);
    expect(text).toContain(t('ui.item.armor_coverage', vest.armor));
    expect(text).toContain(t('ui.item.energy_armor'));
    expect(text).toContain(t('ui.item.radiation_armor', { n: vest.radiationProtection }));
    expect(
      statBuffed({ ...vest, radiationProtection: vest.radiationProtection + 3 }, vest),
    ).toBe(true);
    expect(
      statDebuffed({ ...vest, radiationProtection: Math.max(0, vest.radiationProtection - 1) }, vest),
    ).toBe(true);
  });
});


describe('v1.59 compact armor protection block', () => {
  it('renders icon rows with white physical, blue energy and green radiation values', () => {
    const vest = items.get('drifter_vest');
    const host = document.createElement('div');
    host.innerHTML = armorStatsHtml(vest);
    const block = host.querySelector('.armor-stat-block');
    expect(block).not.toBeNull();
    expect(block.getAttribute('aria-label')).toBe(t('ui.item.armor_stats'));
    expect(host.querySelectorAll('.armor-stat-row')).toHaveLength(3);
    expect(host.querySelector('.armor-stat-row--physical')).not.toBeNull();
    expect(host.querySelector('.armor-stat-row--energy')).not.toBeNull();
    expect(host.querySelector('.armor-stat-row--radiation')).not.toBeNull();
    for (const kind of ['physical', 'energy']) {
      expect(
        [...host.querySelectorAll(`.armor-stat-row--${kind} .armor-stat-value`)].map(
          (node) => node.textContent,
        ),
      ).toEqual([
        String(vest.armor.head),
        String(vest.armor.torso),
        String(vest.armor.arms),
        String(vest.armor.legs),
      ]);
    }
    expect(host.querySelector('.armor-stat-row--radiation .armor-stat-value').textContent).toBe(
      `${vest.radiationProtection}%`,
    );
    expect(host.innerHTML).toContain('/assets/icons/ui/stats/head.png');
    expect(host.innerHTML).toContain('/assets/icons/ui/stats/physical.png');
    expect(host.innerHTML).toContain('/assets/icons/ui/stats/energy.png');
    expect(host.innerHTML).toContain('/assets/icons/ui/stats/radiation.png');
    expect(host.querySelector('.armor-stat-value--physical')).not.toBeNull();
    expect(host.querySelector('.armor-stat-value--energy')).not.toBeNull();
    expect(host.querySelector('.armor-stat-value--radiation')).not.toBeNull();
  });

  it('ships seven 32x32 RGBA icons and the type colors in CSS', () => {
    const keys = ['head', 'torso', 'arms', 'legs', 'physical', 'energy', 'radiation'];
    for (const key of keys) {
      const png = readFileSync(path.join(ROOT, 'client/assets/icons/ui/stats', `${key}.png`));
      expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
      expect(png.readUInt32BE(16)).toBe(32);
      expect(png.readUInt32BE(20)).toBe(32);
      expect(png[25]).toBe(6);
    }
    const css = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
    expect(css).toMatch(/\.armor-stat-value--physical \{\s*color: #ffffff;/);
    expect(css).toMatch(/\.armor-stat-value--energy \{\s*color: #5cb8ff;/);
    expect(css).toMatch(/\.armor-stat-value--radiation \{\s*color: #6fe083;/);
    const craft = readFileSync(path.join(ROOT, 'client/js/screens/craft.js'), 'utf8');
    expect(craft).toContain('armorStatsHtml(item)');
    const inventory = readFileSync(path.join(ROOT, 'client/js/screens/inventory.js'), 'utf8');
    expect(inventory).toContain('armorStatsHtml(item, baseItem)');
    const character = readFileSync(path.join(ROOT, 'client/js/screens/character.js'), 'utf8');
    expect(character).toContain('armorStatsHtml(entry.item, entry.baseItem)');
  });
});
