// v0.33: persistent simulated players.
//
// Agents are world entities, not per-character stubs: they move between
// locations, fight simulated battles, level up, die, respawn, sell gear to
// shops (through the same `player_stock` path as the player) and write to the
// chronicle. The tick is lazy (called from read paths) and never runs a real
// battle engine: power is a closed formula.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Item } from '../../schemas/items';
import type { Mob } from '../../schemas/mobs';
import type { BattleState } from '../battle/state';
import type { Location } from '../../schemas/world';
import {
  getAgent,
  insertAgent,
  listAgents,
  listAliveAgentsInLocation,
  saveAgent,
  type AgentArchetype,
  type WorldAgent,
} from '../../db/agent-repo';
import { bestOrder, insertLot, insertOrder, takeFromLot, takeFromOrder } from '../../db/shop-lot-repo';
import { addItem } from '../../db/inventory-repo';
import { runWithCharacter } from '../../db/context';
import { addFeedEvent } from '../../db/feed-repo';
import { getReputation } from '../../db/faction-repo';
import { t } from '../../i18n';

export const AGENT_TICK_MS = 60_000;
// v0.34: an agent above this level counts as "advanced" — red dot in the nearby
// panel, trade offers, and a wipe at the level cap.
export const ADVANCED_LEVEL = 10;
export const AGENT_LEVEL_CAP = 20;
export const AGENT_COUNT = 16;
const META_KEY = 'world_agents_tick_at';
const DEATH_MIN_MS = 60 * 60 * 1000;
const DEATH_MAX_MS = 6 * 60 * 60 * 1000;
const HOSTILE_REPUTATION = -20;
const AMBUSH_CHANCE = 0.35;

const NAME_KEYS = Array.from({ length: AGENT_COUNT }, (_, i) => `agent.${i}.name`);
const PROFESSIONS = ['scavenger', 'mercenary', 'stalker', 'medic', 'engineer', 'trader'];
// 6 producers, 5 miners, 5 killers: a market needs sellers, the wastes need
// hunters, and a few killers keep the roads honest.
const ARCHETYPES: AgentArchetype[] = [
  'producer', 'producer', 'producer', 'producer', 'producer', 'producer',
  'miner', 'miner', 'miner', 'miner', 'miner',
  'killer', 'killer', 'killer', 'killer', 'killer',
];

/** Mulberry32: the world tick must not consume the shared battle RNG. */
function tickRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function agentDisplayName(nameKey: string): string {
  try {
    return t(nameKey, 'ru');
  } catch {
    return nameKey;
  }
}

function hpFor(level: number): number {
  return 40 + level * 10;
}

export function isAdvancedAgent(agent: Pick<WorldAgent, 'level'>): boolean {
  return agent.level >= ADVANCED_LEVEL;
}

export function agentPower(agent: Pick<WorldAgent, 'level' | 'gearTier' | 'archetype'>): number {
  return agent.level * 10 + agent.gearTier * 8 + (agent.archetype === 'killer' ? 12 : 0);
}

function metaGet(db: Database.Database, key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

function metaSet(db: Database.Database, key: string, value: string): void {
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, value);
}

/** Seeds the world cast once. Levels follow the home city band. */
export function ensureAgents(
  db: Database.Database,
  gameData: GameData,
  rng: () => number = Math.random,
): void {
  if (listAgents(db).length > 0) return;
  const cities = gameData.world.locations.filter((location) => location.type === 'city');
  const homes = cities.length > 0 ? cities : gameData.world.locations.slice(0, 1);
  const apply = db.transaction(() => {
    for (let i = 0; i < AGENT_COUNT; i += 1) {
      const home = homes[i % homes.length];
      const [min, max] = home.levelRange;
      const level = Math.max(1, Math.min(22, min + Math.floor(rng() * Math.max(1, max - min + 1))));
      const archetype = ARCHETYPES[i % ARCHETYPES.length];
      insertAgent(db, {
        nameKey: NAME_KEYS[i],
        profession: PROFESSIONS[i % PROFESSIONS.length],
        archetype,
        level,
        xp: 0,
        hp: hpFor(level),
        hpMax: hpFor(level),
        locationId: home.id,
        homeId: home.id,
        factionId: home.controllingFaction ?? null,
        wealth: level * 40,
        gearTier: Math.min(8, Math.max(1, Math.ceil(level / 3))),
        aggression: archetype === 'killer' ? 40 : 5,
        stamina: 100,
        deadAt: null,
        respawnAt: null,
        lastTickAt: null,
      });
    }
  });
  apply();
}

function levelUp(agent: WorldAgent): boolean {
  let leveled = false;
  while (agent.level < 22 && agent.xp >= 600 * agent.level) {
    agent.xp -= 600 * agent.level;
    agent.level += 1;
    agent.gearTier = Math.min(8, Math.max(1, Math.ceil(agent.level / 3)));
    agent.hpMax = hpFor(agent.level);
    agent.hp = agent.hpMax;
    leveled = true;
  }
  return leveled;
}

function killAgent(agent: WorldAgent, now: number, rng: () => number): void {
  agent.deadAt = new Date(now).toISOString();
  agent.respawnAt = new Date(
    now + DEATH_MIN_MS + Math.floor(rng() * (DEATH_MAX_MS - DEATH_MIN_MS)),
  ).toISOString();
  agent.hp = 0;
  agent.wealth = Math.floor(agent.wealth / 2);
  agent.level = Math.max(1, agent.level - 1);
  agent.gearTier = Math.max(1, agent.gearTier - 1);
}

function respawnAgent(agent: WorldAgent): void {
  agent.deadAt = null;
  agent.respawnAt = null;
  agent.locationId = agent.homeId;
  agent.hp = hpFor(agent.level);
  agent.hpMax = agent.hp;
  agent.stamina = 100;
  agent.aggression = Math.max(0, agent.aggression - 20);
}

function sellProduced(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
  rng: () => number,
): boolean {
  const shop = gameData.shops.shops.find((entry) => entry.locationId === agent.homeId);
  if (!shop) return false;
  // The bot market is deliberately low/mid tier: high-tier gear must stay
  // player- and loot-driven, otherwise agents undercut the crafting loop.
  const tier = Math.min(4, agent.gearTier);
  const candidates = gameData.items.items.filter(
    (item) =>
      (item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack') &&
      (item as { level?: number }).level === tier &&
      // Service/GM goods must never enter the simulated market.
      !item.tags?.includes('gm') &&
      !item.id.startsWith('gm_'),
  );
  if (candidates.length === 0) return false;
  const item = candidates[Math.floor(rng() * candidates.length)] ?? candidates[0];
  // v0.34: a standing buy order wins; otherwise the goods go on the shelf as a
  // priced lot. AI buyers are abstract, character buyers get the row.
  const order = bestOrder(db, shop.id, item.id);
  if (order) {
    if (order.buyerCharacterId !== null) {
      runWithCharacter(order.buyerCharacterId, () => {
        addItem(db, item.id, 1, null, [], item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack');
      });
    }
    takeFromOrder(db, order.id, 1);
    agent.wealth += order.price;
  } else {
    insertLot(db, {
      shopId: shop.id,
      itemId: item.id,
      sellerId: -1,
      sellerName: agentDisplayName(agent.nameKey),
      qty: 1,
      price: item.price,
    });
    agent.wealth += Math.floor(item.price * 0.4);
  }
  addFeedEvent(db, 'agent_sale', {
    nameKey: agent.nameKey,
    itemId: item.id,
    itemNameKey: item.nameKey,
    locationId: agent.homeId,
    locationNameKey: `location.${agent.homeId}.name`,
  });
  return true;
}

/** v0.34: an advanced producer posts a buy contract for a crafting resource. */
function buyCheapLots(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
): boolean {
  const shop = gameData.shops.shops.find((entry) => entry.locationId === agent.locationId);
  if (!shop) return false;
  // Budget-limited: keep a reserve and never clear the whole shelf in one tick.
  const budget = Math.min(200, Math.floor(agent.wealth * 0.1));
  if (budget < 10) return false;

  const rows = db
    .prepare(
      `SELECT id, item_id, qty, price, seller_agent_id FROM shop_lots
       WHERE shop_id = ? ORDER BY price ASC, qty DESC, id ASC`,
    )
    .all(shop.id) as {
    id: number;
    item_id: string;
    qty: number;
    price: number;
    seller_agent_id: number | null;
  }[];

  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.item_id, (totals.get(row.item_id) ?? 0) + row.qty);

  let spent = 0;
  let bought = 0;
  for (const row of rows) {
    if (bought >= 3 || spent >= budget) break;
    if (row.seller_agent_id === agent.id) continue;
    const item = gameData.items.items.find((entry) => entry.id === row.item_id);
    if (!item) continue;
    // Never let bots absorb service/GM goods, even if a save listed one.
    if (item.tags?.includes('gm') || item.id.startsWith('gm_')) continue;
    const total = totals.get(row.item_id) ?? 0;
    const cheap = row.price <= Math.ceil(item.price * 0.7);
    const overfilled = total >= 5;
    if (!cheap && !overfilled) continue;
    if (spent + row.price > budget) continue;
    if (agent.wealth < row.price) break;

    takeFromLot(db, row.id, 1);
    agent.wealth -= row.price;
    // Convert the bought lot to bot currency immediately (liquidation), so the
    // lot leaves circulation instead of being re-listed.
    agent.wealth += Math.max(1, Math.floor(item.price * 0.5));
    spent += row.price;
    bought += 1;
    totals.set(row.item_id, Math.max(0, total - 1));
  }
  return bought > 0;
}

export function postAgentOrder(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
  rng: () => number,
): boolean {
  const shop = gameData.shops.shops.find((entry) => entry.locationId === agent.homeId);
  if (!shop) return false;
  const resources = ['scrap_metal', 'polymer', 'electronics', 'rare_crystal'];
  const itemId = resources[Math.floor(rng() * resources.length)] ?? resources[0];
  const item = gameData.items.items.find((entry) => entry.id === itemId);
  if (!item) return false;
  const price = Math.ceil(item.price * 1.5);
  const qty = 2;
  if (agent.wealth < price * qty) return false;
  insertOrder(db, {
    shopId: shop.id,
    itemId,
    buyerCharacterId: null,
    buyerAgentId: agent.id,
    qty,
    remaining: qty,
    price,
  });
  agent.wealth -= price * qty;
  addFeedEvent(db, 'agent_order', {
    nameKey: agent.nameKey,
    itemId,
    itemNameKey: item.nameKey,
    price,
    qty,
    locationId: agent.homeId,
    locationNameKey: `location.${agent.homeId}.name`,
  });
  return true;
}

function simulateFight(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
  location: Location,
  now: number,
  rng: () => number,
): void {
  const mobIds = location.spawnTable.map((entry) => entry.mobId);
  const mob = gameData.mobs.mobs.find((entry) => mobIds.includes(entry.id));
  if (!mob) return;
  const mobPower = mob.level * 10 + 10;
  const p = agentPower(agent) / (agentPower(agent) + mobPower);
  if (rng() < p) {
    agent.xp += mob.level * 20;
    agent.wealth += 10 + mob.level * 3;
    if (agent.archetype === 'killer') agent.aggression = Math.min(100, agent.aggression + 3);
    if (levelUp(agent)) {
      addFeedEvent(db, 'agent_levelup', {
        nameKey: agent.nameKey,
        level: agent.level,
        locationId: agent.locationId,
        locationNameKey: `location.${agent.locationId}.name`,
      });
    }
    return;
  }
  agent.hp -= Math.max(5, Math.floor(agent.hp * 0.45));
  if (agent.hp <= 0) {
    killAgent(agent, now, rng);
    addFeedEvent(db, 'agent_death', {
      nameKey: agent.nameKey,
      locationId: agent.locationId,
      locationNameKey: `location.${agent.locationId}.name`,
    });
  }
}

function moveAgent(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
  rng: () => number,
): void {
  const current = gameData.world.locations.find((entry) => entry.id === agent.locationId);
  if (!current || current.connections.length === 0) return;
  const edge = current.connections[Math.floor(rng() * current.connections.length)];
  if (!edge) return;
  agent.locationId = edge.to;
  agent.stamina = Math.max(0, agent.stamina - 15);
  addFeedEvent(db, 'agent_move', {
    nameKey: agent.nameKey,
    fromLocationId: current.id,
    fromLocationNameKey: `location.${current.id}.name`,
    locationId: edge.to,
    locationNameKey: `location.${edge.to}.name`,
  });
}

function tickAgent(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
  now: number,
  rng: () => number,
): void {
  if (agent.deadAt) {
    if (agent.respawnAt && Date.parse(agent.respawnAt) <= now) {
      respawnAgent(agent);
      addFeedEvent(db, 'agent_respawn', {
        nameKey: agent.nameKey,
        locationId: agent.homeId,
        locationNameKey: `location.${agent.homeId}.name`,
      });
      saveAgent(db, agent);
    }
    return;
  }

  const location = gameData.world.locations.find((entry) => entry.id === agent.locationId);
  if (!location) return;
  const inCity = location.type === 'city';
  agent.stamina = Math.max(0, Math.min(100, agent.stamina + (inCity ? 25 : -12)));

  // A tired agent walks home instead of acting.
  if (agent.stamina < 15 && agent.locationId !== agent.homeId) {
    agent.locationId = agent.homeId;
    agent.stamina = 40;
    addFeedEvent(db, 'agent_move', {
      nameKey: agent.nameKey,
      fromLocationId: location.id,
      fromLocationNameKey: `location.${location.id}.name`,
      locationId: agent.homeId,
      locationNameKey: `location.${agent.homeId}.name`,
    });
    saveAgent(db, agent);
    return;
  }

  if (agent.archetype === 'producer' && inCity) {
    // Not every minute: a producer restocks its counter now and then.
    if (rng() < 0.08) sellProduced(db, gameData, agent, rng);
    // Advanced producers clean up cheap/overfilled lots and liquidate them.
    else if (isAdvancedAgent(agent) && rng() < 0.08) {
      buyCheapLots(db, gameData, agent);
    }
    // Advanced producers also buy resources through contracts.
    else if (isAdvancedAgent(agent) && rng() < 0.05) {
      postAgentOrder(db, gameData, agent, rng);
    }
  } else if (agent.archetype === 'miner') {
    simulateFight(db, gameData, agent, location, now, rng);
  } else if (agent.archetype === 'killer') {
    const victims = listAliveAgentsInLocation(db, agent.locationId).filter(
      (entry) => entry.id !== agent.id,
    );
    if (victims.length > 0 && rng() < 0.5) {
      const victim = victims[Math.floor(rng() * victims.length)];
      const total = agentPower(agent) + agentPower(victim);
      if (rng() < agentPower(agent) / total) {
        victim.hp -= Math.max(5, Math.floor(victim.hp * 0.6));
        if (victim.hp <= 0) killAgent(victim, now, rng);
        agent.xp += victim.level * 15;
        agent.wealth += Math.floor(victim.wealth * 0.3);
        agent.aggression = Math.min(100, agent.aggression + 5);
        addFeedEvent(db, 'agent_kill', {
          nameKey: agent.nameKey,
          targetNameKey: victim.nameKey,
          locationId: agent.locationId,
          locationNameKey: `location.${agent.locationId}.name`,
        });
        levelUp(agent);
      } else {
        agent.hp -= Math.max(5, Math.floor(agent.hp * 0.5));
        if (agent.hp <= 0) {
          killAgent(agent, now, rng);
          addFeedEvent(db, 'agent_death', {
            nameKey: agent.nameKey,
            locationId: agent.locationId,
            locationNameKey: `location.${agent.locationId}.name`,
          });
        }
      }
      saveAgent(db, victim);
    } else {
      simulateFight(db, gameData, agent, location, now, rng);
    }
  }

  if (rng() < 0.2) moveAgent(db, gameData, agent, rng);
  if (wipeAgentIfCapped(agent)) {
    addFeedEvent(db, 'agent_wipe', {
      nameKey: agent.nameKey,
      locationId: agent.locationId,
      locationNameKey: `location.${agent.locationId}.name`,
    });
  }
  agent.lastTickAt = new Date(now).toISOString();
  saveAgent(db, agent);
}

/** Lazy world tick: at most once per minute, no background timers. */
export function ensureAgentTick(
  db: Database.Database,
  gameData: GameData,
  now = Date.now(),
  rng?: () => number,
): void {
  // The simulation owns a private PRNG: sharing Math.random with the battle
  // engine made travel/encounter tests non-deterministic.
  const random = rng ?? tickRng(now);
  ensureAgents(db, gameData, random);
  const last = Number(metaGet(db, META_KEY) ?? 0);
  if (Number.isFinite(last) && last > 0 && now - last < AGENT_TICK_MS) return;
  const apply = db.transaction(() => {
    // Cleanup: older ticks could leak the service `gm_backpack` into a shop as
    // a producer lot. Service items are not part of the simulated economy.
    db.prepare("DELETE FROM shop_lots WHERE item_id = 'gm_backpack'").run();
    for (const agent of listAgents(db)) tickAgent(db, gameData, agent, now, random);
    metaSet(db, META_KEY, String(now));
  });
  apply();
}

export function getLocationAgents(
  db: Database.Database,
  locationId: string,
): WorldAgent[] {
  return listAliveAgentsInLocation(db, locationId);
}

function agentWeapon(agent: WorldAgent, items: Item[]): Item | null {
  return (
    items.find(
      (item) =>
        item.type === 'weapon' &&
        (item as { level?: number }).level === agent.gearTier &&
        !item.tags.some((tag) => tag.startsWith('faction:') || tag === 'prehistoric'),
    ) ?? null
  );
}

/** Battle definition for an agent. The engine resolves mobs by `refId`. */
export function agentToMob(agent: WorldAgent, items: Item[] = []): Mob {
  const weapon = agentWeapon(agent, items);
  const weaponDamage =
    weapon && weapon.type === 'weapon'
      ? weapon.damage
      : { min: 5 + agent.level * 2, max: 9 + agent.level * 3 };
  const weaponRange = weapon && weapon.type === 'weapon' ? weapon.range : 5;
  const weaponPen =
    weapon && weapon.type === 'weapon' ? weapon.pen : Math.min(60, 10 + agent.level * 2);
  const ammoId =
    weapon && weapon.type === 'weapon' && weapon.ammoType
      ? `ammo_${weapon.ammoType}`
      : 'ammo_light';
  const ammoQty = 2 + Math.floor(agent.level / 4);
  const tag = agent.factionId ? `faction:${agent.factionId}` : 'neutral';
  return {
    id: `agent_${agent.id}`,
    nameKey: agent.nameKey,
    descriptionKey: 'ui.agents.desc',
    level: agent.level,
    hp: Math.max(1, agent.hp),
    ai:
      agent.archetype === 'killer'
        ? 'aggressive'
        : agent.archetype === 'producer'
          ? 'coward'
          : 'skirmisher',
    abilities: [],
    equipment: {
      weaponId: weapon?.id ?? null,
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    stats: {
      str: 5 + Math.floor(agent.level / 2),
      agi: 4 + Math.floor(agent.level / 2),
      int: 3 + Math.floor(agent.level / 3),
      end: 4 + Math.floor(agent.level / 2),
      per: 4 + Math.floor(agent.level / 2),
      intel: 2 + Math.floor(agent.level / 3),
    },
    attack: {
      min: weaponDamage.min,
      max: weaponDamage.max,
      pen: weaponPen,
      range: weaponRange,
    },
    moveAp: 4,
    attackAp: 10,
    xp: 0,
    loot: {
      guaranteed: [
        {
          itemId: 'army_tag',
          weight: 1,
          qty: [
            1 + Math.floor(agent.level / 3),
            2 + Math.floor(agent.level / 3),
          ] as [number, number],
        },
        ...(weapon
          ? [{ itemId: weapon.id, weight: 1, qty: [1, 1] as [number, number] }]
          : []),
        { itemId: ammoId, weight: 1, qty: [ammoQty, ammoQty + 1] as [number, number] },
        { itemId: 'medkit', weight: 1, qty: [1, 1] as [number, number] },
      ],
      rare: [],
    },
    spawnLevelRange: [1, 50],
    tags: ['human', 'agent', `archetype:${agent.archetype}`, tag],
  };
}

/**
 * v0.34: what an advanced agent offers for trade. Deterministic per agent id,
 * four items of its tier or below at double the base price.
 */
export function agentTradeOffers(
  agent: WorldAgent,
  items: Item[],
): { itemId: string; price: number }[] {
  const pool = items.filter(
    (item) =>
      (item.type === 'weapon' ||
        item.type === 'armor' ||
        item.type === 'consumable' ||
        item.type === 'ammo') &&
      ((item as { level?: number }).level ?? 1) <= agent.gearTier,
  );
  if (pool.length === 0) return [];
  const random = tickRng(agent.id * 7919 + 17);
  const picked = new Map<string, number>();
  let guard = 0;
  while (picked.size < 4 && guard < 40) {
    guard += 1;
    const item = pool[Math.floor(random() * pool.length)];
    if (!item || picked.has(item.id)) continue;
    picked.set(item.id, item.price * 2);
  }
  return [...picked].map(([itemId, price]) => ({ itemId, price }));
}

/** The level cap: an agent that reaches it is wiped back to level 1. */
export function wipeAgentIfCapped(agent: WorldAgent): boolean {
  if (agent.level < AGENT_LEVEL_CAP) return false;
  agent.level = 1;
  agent.xp = 0;
  agent.gearTier = 1;
  agent.wealth = 0;
  agent.aggression = 5;
  agent.hp = hpFor(1);
  agent.hpMax = hpFor(1);
  agent.stamina = 100;
  return true;
}

/** Every alive agent, for the engine's mob lookup and loot resolution. */
export function getAgentMobs(db: Database.Database, items: Item[]): Mob[] {
  return listAgents(db)
    .filter((agent) => !agent.deadAt)
    .map((agent) => agentToMob(agent, items));
}

/** Marks agents killed in a real battle; the world tick revives them later. */
export function markAgentsDeadForBattle(
  db: Database.Database,
  state: BattleState,
  rng: () => number = Math.random,
): void {
  const now = Date.now();
  for (const participant of state.participants) {
    if (!participant.refId?.startsWith('agent_') || participant.hp > 0) continue;
    const id = Number(participant.refId.slice('agent_'.length));
    const agent = getAgent(db, id);
    if (!agent || agent.deadAt) continue;
    killAgent(agent, now, rng);
    addFeedEvent(db, 'agent_death', {
      nameKey: agent.nameKey,
      locationId: agent.locationId,
      locationNameKey: `location.${agent.locationId}.name`,
    });
    saveAgent(db, agent);
  }
}

/** A hostile killer may jump the player on arrival at a location. */
export function rollAgentAmbush(
  db: Database.Database,
  locationId: string,
  rng: () => number = Math.random,
): WorldAgent | null {
  const killers = listAliveAgentsInLocation(db, locationId).filter(
    (agent) =>
      agent.archetype === 'killer' &&
      agent.factionId !== null &&
      getReputation(db, agent.factionId) < HOSTILE_REPUTATION,
  );
  if (killers.length === 0) return null;
  if (rng() >= AMBUSH_CHANCE) return null;
  return killers[Math.floor(rng() * killers.length)] ?? killers[0];
}
