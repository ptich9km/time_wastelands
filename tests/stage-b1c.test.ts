// v0.2-B1c: perk content. 26 perks across three branches and four tiers,
// with prerequisite chains ending in one ultimate per branch. Data only:
// the framework itself is covered by stage-b1a*.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { getAvailablePerks, takePerk } from '../server/game/entities/perk';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n } from '../server/i18n';
import { PerksFileSchema, type Perk } from '../server/schemas/perks';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const RAW = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'perks.json'), 'utf8'));
const FILE = PerksFileSchema.parse(RAW);
const PERKS: Perk[] = FILE.perks;
const BRANCHES = ['combat', 'survival', 'social', 'military', 'psi'] as const;

describe('data/perks.json: structure', () => {
  it('валиден по PerksFileSchema', () => {
    expect(FILE.version).toBeTruthy();
    expect(PERKS.length).toBeGreaterThan(0);
    for (const perk of PERKS) {
      expect(perk.effects.length).toBeGreaterThanOrEqual(1);
      expect(perk.tier).toBeGreaterThanOrEqual(1);
      expect(perk.tier).toBeLessThanOrEqual(4);
    }
  });

  it('не меньше 20 перков, 5 веток, tier 1–4', () => {
    // v0.6: the Reborn port added ~25 more perks, so the old 20–30 cap is gone.
    expect(PERKS.length).toBeGreaterThanOrEqual(20);

    const branches = new Set(PERKS.map((p) => p.branch));
    expect([...branches].sort()).toEqual([...BRANCHES].sort());

    const tiers = new Set(PERKS.map((p) => p.tier));
    expect([...tiers].sort()).toEqual([1, 2, 3, 4]);
  });

  it('нет дубликатов id', () => {
    const ids = PERKS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('data/perks.json: chains', () => {
  it('цепочки рангов ссылаются на перк предыдущего tier', () => {
    // v0.6: standalone level-gated perks (e.g. snake_eater) may sit on tier 2+
    // without prerequisites; only explicit chains must climb the tiers.
    const chained = PERKS.filter((perk) => perk.requirements.previousPerks.length > 0);
    expect(chained.length).toBeGreaterThan(0);
    for (const perk of chained) {
      expect(perk.tier).toBeGreaterThan(1);
    }
  });

  it('previousPerks ссылаются на существующие перки более низкого tier', () => {
    const byId = new Map(PERKS.map((p) => [p.id, p]));
    for (const perk of PERKS) {
      for (const previousId of perk.requirements.previousPerks) {
        const previous = byId.get(previousId);
        expect(previous, `${perk.id} → ${previousId}`).toBeTruthy();
        expect(previous!.tier, `${perk.id} → ${previousId}`).toBeLessThan(perk.tier);
      }
    }
  });

  it('в каждой основной ветке есть ultimate tier 4 уровня 10+', () => {
    // v0.6: rank III perks (Aimed Shot/Psi) also sit on tier 4; the branch
    // ultimate is the level-10 one.
    for (const branch of BRANCHES.slice(0, 3)) {
      const ultimates = PERKS.filter(
        (p) => p.branch === branch && p.tier === 4 && p.requirements.level >= 10,
      );
      expect(ultimates.length, branch).toBeGreaterThanOrEqual(1);
      expect(ultimates[0].requirements.previousPerks.length).toBeGreaterThan(0);
    }
  });
});

describe('data/i18n: perk keys', () => {
  it('у каждого перка есть name и desc в RU и EN', () => {
    const i18n = loadI18n(DATA_DIR);
    for (const perk of PERKS) {
      for (const lang of ['ru', 'en'] as const) {
        expect(i18n[lang][perk.nameKey], `${lang} ${perk.nameKey}`).toBeTruthy();
        expect(i18n[lang][perk.descriptionKey], `${lang} ${perk.descriptionKey}`).toBeTruthy();
      }
    }
  });
});

describe('perk chains are playable within the 9 level-up points', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = openDb(':memory:');
    createCharacter(db, {
      name: 'Странник',
      startLocationId: loadGameData(DATA_DIR).world.startLocationId,
    });
    // Level 10 stats from data/level_table.json, with all 9 perk points.
    updateCharacter(db, {
      id: 1,
      level: 10,
      str: 30,
      agi: 12,
      int: 18,
      end: 42,
      per: 12,
      intel: 6,
      perk_points: 9,
      hp_max: 260,
      hp_current: 260,
      ap_max: 99,
    });
  });

  afterEach(() => db.close());

  function available() {
    return new Map(
      getAvailablePerks(db, getCharacter(db)!, PERKS).map((a) => [a.perk.id, a]),
    );
  }

  function take(perkId: string) {
    return takePerk(db, getCharacter(db)!, perkId, PERKS);
  }

  it('combat: tier 1 → 2 → 3 → ultimate; ultimate закрыт без tier 3', () => {
    const initial = available().get('angel_of_death')!;
    expect(initial.canTake).toBe(false);
    expect(initial.reason).toBe('previous');

    for (const id of ['sharp_eye', 'iron_grip', 'blade_master']) {
      expect(take(id), id).toEqual({ ok: true });
    }
    // One tier-3 path is not enough: the ultimate needs both.
    expect(available().get('angel_of_death')!.reason).toBe('previous');

    for (const id of ['quick_hands', 'duelist', 'executioner']) {
      expect(take(id), id).toEqual({ ok: true });
    }
    const ultimate = available().get('angel_of_death')!;
    expect(ultimate.canTake).toBe(true);
    expect(take('angel_of_death')).toEqual({ ok: true });
    expect(getCharacter(db)!.perk_points).toBe(2);
  });

  it('survival: ultimate требует обе tier-3 ветки', () => {
    for (const id of ['tough_skin', 'thick_hide', 'survivor']) {
      expect(take(id), id).toEqual({ ok: true });
    }
    expect(available().get('immortal')!.reason).toBe('previous');

    for (const id of ['fast_legs', 'evasion']) {
      expect(take(id), id).toEqual({ ok: true });
    }
    expect(available().get('immortal')!.canTake).toBe(true);
  });

  it('social: ultimate требует обе tier-3 ветки', () => {
    for (const id of ['silver_tongue', 'rich_man', 'magnate']) {
      expect(take(id), id).toEqual({ ok: true });
    }
    expect(available().get('wasteland_king')!.reason).toBe('previous');

    for (const id of ['trader', 'negotiator', 'fixer']) {
      expect(take(id), id).toEqual({ ok: true });
    }
    expect(available().get('wasteland_king')!.canTake).toBe(true);
    expect(take('wasteland_king')).toEqual({ ok: true });
  });
});
