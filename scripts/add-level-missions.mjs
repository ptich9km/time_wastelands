// v1.37: adds 66 randomized enlistment-office missions (3 per character level
// 1-22). Each generated mission has a hidden random NPC composition and count:
// its stored room mobIds are valid placeholders, while battle start picks the
// live roster from the level pool per mission run. Existing 20 authored
// missions stay untouched; the script is idempotent for `level_*` ids.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const readJson = (p) => JSON.parse(readFileSync(path.join(ROOT, p), 'utf8'));
const writeJson = (p, data) => writeFileSync(path.join(ROOT, p), `${JSON.stringify(data, null, 2)}\n`);

const missionsFile = readJson('data/missions.json');
const mobs = readJson('data/mobs.json').mobs;
const items = readJson('data/items.json').items;
const ru = readJson('data/i18n/ru.json');
const en = readJson('data/i18n/en.json');
const itemById = new Map(items.map((item) => [item.id, item]));
const mobsByLevel = new Map();
for (const mob of mobs) {
  const list = mobsByLevel.get(mob.level) ?? [];
  list.push(mob.id);
  mobsByLevel.set(mob.level, list);
}

const OFFICES = [
  { id: 'soviet_base', faction: 'soviet', battles: ['pine_forest', 'pine_guard'] },
  { id: 'pepel', faction: 'usa', battles: ['south_road'] },
  { id: 'rusty_key', faction: 'europe', battles: ['institute_9', 'old_hospital'] },
  { id: 'caravan_stop', faction: 'china', battles: ['rotten_hollow', 'burned_mine', 'old_desert_mine'] },
  { id: 'zarya', faction: 'soviet', battles: ['ash_road'] },
];

const ADJ_RU = [
  'Тихое', 'Железное', 'Пепельное', 'Ржавое', 'Дикое', 'Мёртвое',
  'Северное', 'Южное', 'Забытое', 'Гулкое', 'Тёмное',
];
const NOUN_RU = ['Болото', 'Убежище', 'Кольцо', 'Пламя', 'Эхо', 'Знамя'];
const ADJ_EN = [
  'Quiet', 'Iron', 'Ashen', 'Rusted', 'Wild', 'Dead',
  'Northern', 'Southern', 'Forgotten', 'Echoing', 'Dark',
];
const NOUN_EN = ['Marsh', 'Shelter', 'Ring', 'Flame', 'Echo', 'Banner'];
const ROOM_RU = ['Передовой рубеж', 'Тёмный проход', 'Засада у воды', 'Старый заслон', 'Дымный двор', 'Последняя преграда'];
const ROOM_EN = ['Forward line', 'Dark passage', 'Waterside ambush', 'Old barrier', 'Smoky yard', 'Final obstacle'];

const KIT_POOLS = {
  low: ['bandage', 'medkit', 'ammo_light'],
  mid: ['medkit', 'bandage', 'ammo_light', 'ammo_medium'],
  high: ['medkit', 'stimpack', 'ammo_medium', 'ammo_heavy', 'ammo_energy'],
  top: ['big_medkit', 'stimpack', 'ammo_heavy', 'ammo_energy', 'ammo_rail'],
};
const REWARD_POOLS = {
  low: ['bandage', 'medkit', 'ammo_light'],
  mid: ['medkit', 'bandage', 'ammo_light', 'ammo_medium', 'ammo_heavy'],
  high: ['medkit', 'stimpack', 'ammo_medium', 'ammo_heavy', 'ammo_energy', 'ammo_rail'],
  top: ['big_medkit', 'stimpack', 'ammo_heavy', 'ammo_energy', 'ammo_rail', 'ammo_ap'],
};

function poolFor(level) {
  if (level <= 3) return { kit: KIT_POOLS.low, reward: REWARD_POOLS.low };
  if (level <= 6) return { kit: KIT_POOLS.mid, reward: REWARD_POOLS.mid };
  if (level <= 12) return { kit: KIT_POOLS.high, reward: REWARD_POOLS.high };
  return { kit: KIT_POOLS.top, reward: REWARD_POOLS.top };
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(0x66c0ffee);
const pick = (list) => list[Math.floor(rng() * list.length)];
const pickExisting = (list) => {
  const valid = list.filter((id) => itemById.has(id));
  if (valid.length === 0) throw new Error(`no valid items in ${list.join(',')}`);
  return valid[Math.floor(rng() * valid.length)];
};

const generated = [];
const ruAdd = {};
const enAdd = {};

for (let level = 1; level <= 22; level += 1) {
  const pool = mobsByLevel.get(level) ?? [];
  if (pool.length === 0) throw new Error(`no mobs at level ${level}`);
  for (let slot = 0; slot < 3; slot += 1) {
    const index = (level - 1) * 3 + slot;
    const office = OFFICES[(index + level - 1) % OFFICES.length];
    const battleLocationId = pick(office.battles);
    const id = `level_${String(level).padStart(2, '0')}_${slot + 1}`;
    const nameKey = `mission.${id}.name`;
    const descriptionKey = `mission.${id}.desc`;
    const roomCount = 2 + Math.floor(rng() * 3);
    const objectiveRoll = rng();
    const objectiveType = objectiveRoll < 0.6
      ? 'eliminate'
      : objectiveRoll < 0.82
        ? 'assassinate'
        : 'survive';
    const objective = objectiveType === 'eliminate'
      ? undefined
      : objectiveType === 'assassinate'
        ? { type: 'assassinate', targetMobId: pick(pool) }
        : { type: 'survive', rounds: 2 + Math.floor(rng() * 4) };

    const rooms = [];
    for (let roomIndex = 0; roomIndex < roomCount; roomIndex += 1) {
      const roomKey = `mission.${id}.room.${roomIndex + 1}`;
      const count = 1 + Math.floor(rng() * Math.min(5, 1 + Math.ceil(level / 4)));
      const mobIds = Array.from({ length: count }, () => pick(pool));
      if (
        objectiveType === 'assassinate' &&
        roomIndex === roomCount - 1 &&
        objective?.targetMobId
      ) {
        mobIds[0] = objective.targetMobId;
      }
      rooms.push({ nameKey: roomKey, mobIds });
      ruAdd[roomKey] = `${ROOM_RU[(level + slot + roomIndex) % ROOM_RU.length]} · ур. ${level}`;
      enAdd[roomKey] = `${ROOM_EN[(level + slot + roomIndex) % ROOM_EN.length]} · lv. ${level}`;
    }

    const itemPool = poolFor(level);
    const kit = [];
    const kitFirst = pickExisting(itemPool.kit);
    kit.push({ itemId: kitFirst, qty: 1 + (level >= 7 && rng() < 0.45 ? 1 : 0) });
    if (level >= 13 && rng() < 0.6) {
      const second = pickExisting(itemPool.kit.filter((entry) => entry !== kitFirst));
      kit.push({ itemId: second, qty: 1 });
    }
    const kitValue = kit.reduce(
      (sum, entry) => sum + (itemById.get(entry.itemId)?.price ?? 0) * entry.qty,
      0,
    );
    const fee = Math.max(
      20 + level * 15 + slot * 5,
      Math.ceil(kitValue / 10) * 10 + 10,
    );
    const rewardItems = [];
    const rewardCount = 1 + Math.floor(rng() * 2);
    const usedReward = new Set();
    for (let r = 0; r < rewardCount; r += 1) {
      const candidates = itemPool.reward.filter((entry) => !usedReward.has(entry));
      if (candidates.length === 0) break;
      const itemId = pickExisting(candidates);
      usedReward.add(itemId);
      rewardItems.push({ itemId, qty: 1 + Math.floor(rng() * (level >= 7 ? 3 : 2)) });
    }

    const adjIndex = Math.floor(index / NOUN_RU.length);
    const nounIndex = index % NOUN_RU.length;
    const codenameRu = `${ADJ_RU[adjIndex]} ${NOUN_RU[nounIndex]}`;
    const codenameEn = `${ADJ_EN[adjIndex]} ${NOUN_EN[nounIndex]}`;
    const officeRu = ru[`location.${office.id}.name`] ?? office.id;
    const officeEn = en[`location.${office.id}.name`] ?? office.id;
    const battleRu = ru[`location.${battleLocationId}.name`] ?? battleLocationId;
    const battleEn = en[`location.${battleLocationId}.name`] ?? battleLocationId;
    const objectiveRu = objectiveType === 'eliminate'
      ? `Зачистить район «${battleRu}» от враждебных НПЦ`
      : objectiveType === 'assassinate'
        ? `Устранить командира противника в районе «${battleRu}»`
        : `Удержать позицию у «${battleRu}» ${objective.rounds} раунда(ов)`;
    const objectiveEn = objectiveType === 'eliminate'
      ? `Clear the ${battleEn} area of hostile NPCs`
      : objectiveType === 'assassinate'
        ? `Eliminate the enemy commander in the ${battleEn} area`
        : `Hold the position at ${battleEn} for ${objective.rounds} round(s)`;
    ruAdd[nameKey] = `Операция «${codenameRu}»`;
    enAdd[nameKey] = `Operation "${codenameEn}"`;
    ruAdd[descriptionKey] =
      `Военкомат «${officeRu}»: ${objectiveRu}. Состав и численность противника каждый раз случайны — действуйте по обстановке.`;
    enAdd[descriptionKey] =
      `${officeEn} enlistment office: ${objectiveEn}. Enemy NPCs and their count are randomized every run — adapt on the spot.`;

    const minRank = level <= 3 ? 0 : level <= 6 ? 2 : level <= 12 ? 3 : 4;
    generated.push({
      id,
      nameKey,
      descriptionKey,
      officeLocationId: office.id,
      battleLocationId,
      factionId: office.faction,
      minLevel: level,
      maxLevel: level,
      minRank,
      randomized: true,
      fee,
      kit,
      rooms,
      ...(objective ? { objective } : {}),
      rewards: {
        money: Math.round(fee * 7 + level * level * 7 + rng() * 80),
        reputation: Math.max(2, Math.round(2 + level * 0.5 + rng() * 2)),
        perkPoints: 0,
        items: rewardItems,
        tokens: Math.max(4, Math.round(level * 1.5 + rng() * 3)),
      },
    });
  }
}

const legacy = missionsFile.missions.filter((mission) => !mission.id.startsWith('level_'));
missionsFile.version = '1.3';
missionsFile.missions = [...legacy, ...generated];

for (const key of Object.keys(ru)) {
  if (key.startsWith('mission.level_')) delete ru[key];
}
for (const key of Object.keys(en)) {
  if (key.startsWith('mission.level_')) delete en[key];
}
Object.assign(ru, ruAdd);
Object.assign(en, enAdd);

writeJson('data/missions.json', missionsFile);
writeJson('data/i18n/ru.json', ru);
writeJson('data/i18n/en.json', en);
console.log(`generated ${generated.length} level missions; total ${missionsFile.missions.length}`);
