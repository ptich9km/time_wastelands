// v1.03 balance sprint: weapon matrix simulation on the real battle engine.
// Usage: npm run sim:balance   (SIM_BALANCE_W=25 fights per weapon cell)

import path from 'node:path';
import { loadGameData } from '../schemas/loader';
import { loadI18n, setI18n } from '../i18n';
import { openDb } from '../db';
import { addItem, equipItem } from '../db/inventory-repo';
import { updateCharacter } from '../db/character-repo';
import type { Item } from '../schemas/items';
import type { Mob } from '../schemas/mobs';
import { applyPerkBuild, makeFighter, simulate, LEGAL_PERK_BUILDS } from './sim';

const DATA_DIR = path.resolve('data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const items: Item[] = gameData.items.items;
const mobs: Mob[] = gameData.mobs.mobs;

/** Representative firearms and energy weapons, one or two per gate band. */
const MATRIX = [
  // light
  'bone_pistol', 'aps_pistol', 'desert_eagle', 'mk23',
  // medium
  'toz34', 'ak47', 'famas', 'aek971', 'a545',
  // heavy
  'mg42', 'pkm', 'kord', 'rpg32',
  // sniper
  'bone_sniper', 'mosin', 'gauss_scout', 'gauss_rifle', 'gauss_marksman',
  'gauss_magnum', 'gauss_annihilator', 'awm',
  // energy
  'energy_pistol', 'energy_rifle', 'plasma_repeater', 'plasma_pistol',
  'plasma_cannon', 'fusion_lance',
];

function expectedDamage(weapon: Item & { type: 'weapon' }): number {
  const avg = (weapon.damage.min + weapon.damage.max) / 2;
  const burst = weapon.burst ?? 1;
  const ap = weapon.apCost ?? 10;
  return (avg * burst) / ap;
}

function ammoFor(weapon: Item & { type: 'weapon' }): string | null {
  const ammo = items.find(
    (item) =>
      item.type === 'ammo' &&
      item.ammoType !== undefined &&
      item.ammoType === weapon.ammoType,
  );
  return ammo ? ammo.id : null;
}

function referenceMob(level: number): Mob {
  const scored = mobs
    .filter((mob) => !mob.tags.includes('boss_candidate') && !mob.tags.includes('elite_candidate'))
    .map((mob) => ({ mob, d: Math.abs(mob.level - level) }))
    .sort((a, b) => a.d - b.d || a.mob.hp - b.mob.hp);
  return scored[0].mob;
}

function main(): void {
  const battles = Math.max(1, Number(process.env.SIM_BALANCE_W ?? 25));
  console.log(`Баланс-матрица оружия (${battles} боёв на клетку, движок боя)\n`);
  console.log(
    'Оружие'.padEnd(22) +
      'кат.'.padEnd(8) +
      'гейт'.padEnd(6) +
      'u/AP'.padEnd(7) +
      'против'.padEnd(20) +
      'винрейт'.padEnd(9) +
      'раунды',
  );
  const rows: Array<{
    id: string;
    category: string;
    gate: number;
    epa: number;
    winrate: number;
    rounds: number;
  }> = [];

  for (const id of MATRIX) {
    const weapon = items.find((item) => item.id === id);
    if (!weapon || weapon.type !== 'weapon') {
      console.log(`${id}: не найдено`);
      continue;
    }
    const gate = weapon.requirements?.level ?? 1;
    const ammoId = ammoFor(weapon);
    const db = openDb(':memory:');
    let fighter = makeFighter(db, Math.max(1, Math.min(22, gate)));
    const req = weapon.requirements;
    if (req) {
      fighter = updateCharacter(db, {
        id: fighter.id,
        str: Math.max(fighter.str, req.str ?? 0),
        agi: Math.max(fighter.agi, req.agi ?? 0),
        per: Math.max(fighter.per, req.per ?? 0),
      })!;
    }
    const row = addItem(db, weapon.id, 1, null, [], true);
    const equipped = equipItem(db, fighter, row.id, { items: gameData.items });
    if (!equipped.ok) throw new Error(`${id}: equip failed: ${equipped.error}`);
    if (ammoId) addItem(db, ammoId, 12, null, [], false);
    // Perks available at this gate (sim.ts has legal builds up to level 8).
    const perkIds = LEGAL_PERK_BUILDS[gate] ?? [];
    const applied = applyPerkBuild(db, fighter, perkIds);
    const mob = referenceMob(gate);
    const result = simulate(db, applied.fighter, [mob.id], battles, applied.bonuses);
    db.close();
    const winrate = (result.wins / battles) * 100;
    const rounds =
      result.rounds.reduce((sum, value) => sum + value, 0) / Math.max(1, battles);
    rows.push({
      id,
      category: weapon.weaponCategory,
      gate,
      epa: expectedDamage(weapon),
      winrate,
      rounds,
    });
    console.log(
      id.padEnd(22) +
        weapon.weaponCategory.padEnd(8) +
        String(gate).padEnd(6) +
        expectedDamage(weapon).toFixed(1).padEnd(7) +
        mob.id.padEnd(20) +
        `${winrate.toFixed(0)}%`.padEnd(9) +
        rounds.toFixed(1),
    );
  }

  console.log('\n— сводка по категориям (средний винрейт / средние раунды) —');
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = groups.get(row.category) ?? [];
    list.push(row);
    groups.set(row.category, list);
  }
  for (const [category, list] of groups) {
    const winrate = list.reduce((s, r) => s + r.winrate, 0) / list.length;
    const rounds = list.reduce((s, r) => s + r.rounds, 0) / list.length;
    console.log(
      `${category.padEnd(8)} n=${list.length} винрейт ${winrate.toFixed(1)}% раунды ${rounds.toFixed(2)}`,
    );
  }
  // Relative check inside each gate band: a weapon that needs >1.6x the
  // median rounds is underperforming, <0.55x is dominating its tier.
  const byGate = new Map<number, typeof rows>();
  for (const row of rows) {
    const list = byGate.get(row.gate) ?? [];
    list.push(row);
    byGate.set(row.gate, list);
  }
  console.log('\n⚠️  Выбросы внутри гейта (раунды к медиане):');
  let flagged = 0;
  for (const [gate, list] of byGate) {
    if (list.length < 2) continue;
    const sorted = list.map((row) => row.rounds).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    for (const row of list) {
      if (row.rounds > median * 1.6) {
        console.log(`  ${row.id} (гейт ${gate}): ${row.rounds.toFixed(1)} раундов — слабее медианы ${median.toFixed(1)}`);
        flagged += 1;
      } else if (row.rounds < median * 0.55) {
        console.log(`  ${row.id} (гейт ${gate}): ${row.rounds.toFixed(1)} раундов — быстрее медианы ${median.toFixed(1)}`);
        flagged += 1;
      }
    }
  }
  if (flagged === 0) console.log('  выбросов нет');
}

main();
