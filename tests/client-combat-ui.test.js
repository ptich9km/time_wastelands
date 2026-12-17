// @vitest-environment jsdom
// v0.99: item cards expose pellets, damage family hints and ER/RR armor stats.

import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { setLang, t } from '../client/js/i18n.js';
import { itemStatsText, statBuffed, statDebuffed } from '../client/js/item-stats.js';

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
