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
  type AgentRole,
  type WorldAgent,
} from '../../db/agent-repo';
import { npcEndForLevel, npcHpBonus } from '../entities/npc-stats';
import { NPC_WEAPON_DROP_CHANCE } from '../entities/location-actor';
import {
  emitAmbientBotChatter,
  emitBotTransitChat,
  newBotChatterBudget,
  type BotChatterBudget,
} from './bot-chatter';
import { bestOrder, insertLot, insertOrder, takeFromLot, takeFromOrder } from '../../db/shop-lot-repo';
import { addItem } from '../../db/inventory-repo';
import {
  addAgentItem,
  countAgentItems,
  getAgentItemQty,
  listAgentItems,
  takeAgentItem,
} from '../../db/agent-item-repo';
import { runWithCharacter } from '../../db/context';
import { addFeedEvent } from '../../db/feed-repo';
import { fanoutChat } from './chat-fanout';
import { markAgentOutlaw } from '../entities/outlaw';
import { getReputation } from '../../db/faction-repo';
import { getFactionStrategy, saveFactionStrategy } from '../../db/strategy-repo';
import { effectiveControllerId } from './control';
import { isEventOnlyItem } from '../economy/shop-offers';
import { minimumShopBuyPrice } from '../economy/shop';
import { getShopState, increaseInflation, restockIfNeeded, setShopStock } from '../../db/shop-repo';
import { t } from '../../i18n';
import { agentTradeMode, type AgentTradeMode } from './nearby-roles';
import {
  MINER_SELL_PRICE_MULT,
  isAmmoItem,
  isMedicineItem,
  isResourceItem,
  type NearbyTradeOffer,
} from './nearby-trade';
import { heatPackBonus } from './agent-heat';
import { deriveMobMunitions } from '../battle/mob-munitions';
import { MOB_LAUNCHER_MIN_LEVEL, pickLauncherForLevel } from '../battle/mob-munitions';
import { pruneMetricEvents, recordMetricEvent } from './agent-metrics';
import { expireBounties, isBountyHunterFor } from './agent-bounty';

export const AGENT_TICK_MS = 60_000;
// v0.34: an agent above this level counts as "advanced" — red dot in the nearby
// panel, trade offers, and a wipe at the level cap.
export const ADVANCED_LEVEL = 10;
// v0.45: levelUp already allows level 22; the old cap of 20 made 21-22 dead.
export const AGENT_LEVEL_CAP = 22;
  export const AGENT_COUNT = 125;
// v1.72: 64 faction patrol bots (4 factions x 4 groups x 4 bots). They guard
// faction territory, one group per location; the first group of every faction
// stays in its capital or one step away so it is always close enough to
// reinforce a city siege.
export const FACTION_PATROL_TOTAL = 64;
const FACTION_PATROL_GROUPS = 4;
const FACTION_PATROL_GROUP_SIZE = 4;
const FACTION_PATROL_IDS = ['soviet', 'usa', 'europe', 'china'];
const META_KEY = 'world_agents_tick_at';
const HOSTILE_REPUTATION = -20;
const AMBUSH_CHANCE = 0.35;
const AMBUSH_COOLDOWN_MS = 30 * 60 * 1000;
export const AGENT_RESPAWN_MS = 2 * 60 * 60 * 1000;
const KILLER_AGGRESSION_THRESHOLD = 50;
const AGENT_STOCK_LIMIT = 60;
export const AGENT_LOT_MARKUP = 1.15;
/** Producer shelf lots vary per seller/time between these multipliers. */
export const AGENT_LOT_PRICE_MIN_MULT = 1.0;
export const AGENT_LOT_PRICE_MAX_MULT = 1.3;
const AGENT_LOTS_PRICED_KEY = 'agent_lots_priced_v163';

function lotPriceUnit(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

/**
 * Deterministic price for one seller's lot. Different agents and ticks get
 * different asking prices so the shop shows a readable ladder instead of a
 * row of identical lots.
 */
export function variedLotPrice(
  basePrice: number,
  seed: string,
  minMult: number,
  maxMult: number,
): number {
  const unit = lotPriceUnit(seed);
  const multiplier = minMult + (maxMult - minMult) * unit;
  return Math.max(1, Math.round(basePrice * multiplier));
}

export function agentLotPrice(basePrice: number, seed: string): number {
  return variedLotPrice(
    basePrice,
    seed,
    AGENT_LOT_PRICE_MIN_MULT,
    AGENT_LOT_PRICE_MAX_MULT,
  );
}
const PRESSURE_SHOP_ITEMS = [
  'medkit',
  'bandage',
  'ammo_light',
  'ammo_medium',
  'scrap_metal',
  'polymer',
  'resin',
  'coal',
];
// v1.04perf: with hundreds of simulated traders the market would grow without
// bound (stale unfilled agent buy orders and old bot-sold lots). Agent-only
// rows older than this horizon are pruned on the world tick; player orders
// and player-sold lots are never touched.
export const AGENT_MARKET_TTL_MS = 6 * 60 * 60 * 1000;
const PRODUCTION_COST = [
  { itemId: 'scrap_metal', qty: 2 },
  { itemId: 'polymer', qty: 1 },
];
const FACTION_PRODUCTION_INPUTS = new Set([
  'scrap_metal',
  'polymer',
  'wood',
  'sulfur',
]);
const RESOURCE_IDS = ['scrap_metal', 'polymer', 'wood', 'sulfur'];
// v1.06: 250 simulated players used to flood the 500-row chronicle with every
// move/sale/kill. Each world tick now logs at most this many events per kind;
// direct calls outside the tick (battles, tests) keep logging every event.
export const AGENT_FEED_LIMITS: Record<string, number> = {
  agent_move: 4,
  agent_sale: 3,
  agent_kill: 3,
  agent_levelup: 2,
  agent_order: 2,
  agent_respawn: 3,
  agent_wipe: 2,
  agent_buy: 2,
};
type AgentFeedBudget = Record<string, number>;

function recordAgentFeed(
  db: Database.Database,
  budget: AgentFeedBudget | undefined,
  kind: string,
  payload: Record<string, unknown>,
): boolean {
  if (budget) {
    const limit = AGENT_FEED_LIMITS[kind] ?? 0;
    const used = budget[kind] ?? 0;
    if (used >= limit) return false;
    budget[kind] = used + 1;
  }
  addFeedEvent(db, kind, payload);
  return true;
}

// v1.90: bot chatter. A sale that made it into the chronicle is also shouted
// into the local chat of the agent's home city as a live template line. Bots
// never persist chat rows — only connected characters in that location hear
// them, rendered client-side from the i18n template.
export function emitAgentSaleChat(
  db: Database.Database,
  agent: { nameKey: string; homeId: string },
  item: { nameKey: string },
  qty: number,
  price: number,
): number {
  return fanoutChat(db, {
    id: null,
    channel: 'local',
    locationId: agent.homeId,
    fromCharacterId: null,
    fromNameKey: agent.nameKey,
    createdAt: new Date().toISOString(),
    bot: {
      template: 'chat.bot.agent_sale',
      params: { itemKey: item.nameKey, qty, price },
    },
  });
}

const NAME_KEYS = Array.from({ length: AGENT_COUNT }, (_, i) => `agent.${i}.name`);
const PROFESSIONS = ['scavenger', 'mercenary', 'stalker', 'medic', 'engineer', 'trader'];
// v1.18: 10 producers, 40 miners, 75 killers (the default cast of 125 bots).
// A market still needs sellers, the wastes need hunters, and the killer-heavy
// cast keeps the roads active while the smaller producer count protects the
// player economy.
const ARCHETYPES: AgentArchetype[] = [
  ...Array<AgentArchetype>(10).fill('producer'),
  ...Array<AgentArchetype>(40).fill('miner'),
  ...Array<AgentArchetype>(75).fill('killer'),
];

// v1.72: the cast is 10% faction loyalists and 90% civilians. A civilian has
// no faction and does not fight other civilians; the loyalist minority holds
// the faction towns (traders, veterans, guards). Twelve citizen slots plus the
// producer archetype make the 13 faction bots out of 125.
export const FACTION_CITIZEN_SLOTS = 13;

/**
 * Role for the i-th seeded bot. Producers are always faction traders because
 * they supply the faction shelf. The killer block (index 50..124) donates
 * three faction veterans. Everyone else is a civilian.
 */
export function seededAgentRole(index: number, archetype: AgentArchetype): AgentRole {
  if (archetype === 'producer') return 'trader';
  if (archetype === 'killer') {
    // Killer block starts at index 50 (10 producers + 40 miners). The first
    // three killers are faction veterans; everyone else is a civilian corsar.
    const killerSlot = index - KILLER_BLOCK_START;
    if (killerSlot >= 0 && killerSlot < FACTION_VETERAN_SLOTS) return 'veteran';
  }
  return 'civilian';
}

/** Index of the first killer archetype in the seeded cast. */
export const KILLER_BLOCK_START = 50;
/** Three faction killers out of the killer block. */
export const FACTION_VETERAN_SLOTS = 3;

/**
 * Faction bots keep a controller; civilians stay factionless. A faction citizen
 * whose home city is neutral (zarya) cannot belong to anyone, so it borrows the
 * nearest faction from the faction city ring instead of becoming a civilian:
 * the city itself stays neutral, the person is still a faction member working
 * there.
 */
export function seededAgentFaction(
  role: AgentRole,
  homeController: string | null | undefined,
  fallbackFactions: string[] = [],
): string | null {
  if (role === 'civilian' || role === 'patrol') return null;
  if (homeController) return homeController;
  return fallbackFactions[0] ?? null;
}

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

/**
 * v0.45: the item pool available to simulated players. They must not use GM
 * service goods, faction blueprint gear or event-only tiers; those are player
 * progression layers. Character-level requirements are enforced as well.
 */
export function agentCanOwnItem(agent: WorldAgent, item: Item): boolean {
  if (item.tags.includes('gm') || item.id.startsWith('gm_')) return false;
  if (item.tags.some((tag) => tag.startsWith('faction:'))) return false;
  if (isEventOnlyItem(item)) return false;
  const requirements = item.requirements as Record<string, number | string | undefined>;
  if (typeof requirements.level === 'number' && requirements.level > agent.level) {
    return false;
  }
  if (
    typeof requirements.profession === 'string' &&
    requirements.profession !== agent.profession
  ) {
    return false;
  }
  return true;
}

/** Faction members do not attack their own; neutrals may still fight neutrals. */
export function canAgentAttackAgent(attacker: WorldAgent, target: WorldAgent): boolean {
  if (attacker.id === target.id) return false;
  // v1.72: civilians are not at war with each other. They only turn on faction
  // bots and on the player; otherwise 90% neutral cast would fight itself.
  if (attacker.role === 'civilian' && target.role === 'civilian') return false;
  if (attacker.factionId !== null && target.factionId === attacker.factionId) {
    return false;
  }
  return true;
}

function seedAgentStock(
  db: Database.Database,
  agentId: number,
  archetype: AgentArchetype,
): void {
  // Everyone carries one medkit so a lost fight is not an automatic death
  // sentence. Producers start with a small crafting batch.
  addAgentItem(db, agentId, 'medkit', 1);
  if (archetype === 'producer') {
    addAgentItem(db, agentId, 'scrap_metal', 8);
    addAgentItem(db, agentId, 'polymer', 4);
    addAgentItem(db, agentId, 'sulfur', 2);
    addAgentItem(db, agentId, 'wood', 4);
    // v0.88: graded-material recipes also need leather, resin and coal.
    addAgentItem(db, agentId, 'leather', 2);
    addAgentItem(db, agentId, 'resin', 2);
    addAgentItem(db, agentId, 'coal', 2);
    // v0.95: producer traders also carry ammo and medicine for direct trade.
    addAgentItem(db, agentId, 'bandage', 2);
    addAgentItem(db, agentId, 'ammo_light', 3);
  }
  if (archetype === 'miner') {
    // v0.95: miners have resources to sell from the start and buy more.
    addAgentItem(db, agentId, 'scrap_metal', 4);
    addAgentItem(db, agentId, 'wood', 3);
    addAgentItem(db, agentId, 'polymer', 2);
    addAgentItem(db, agentId, 'sulfur', 1);
  }
}

function hasProductionInputs(db: Database.Database, agentId: number): boolean {
  return PRODUCTION_COST.every(
    (entry) => getAgentItemQty(db, agentId, entry.itemId) >= entry.qty,
  );
}

function factionInputAmount(
  state: ReturnType<typeof getFactionStrategy>,
  itemId: string,
): number {
  if (!state) return 0;
  if (itemId === 'scrap_metal') return state.scrap;
  if (itemId === 'polymer') return state.polymer;
  return 0;
}

function consumeFactionInput(
  db: Database.Database,
  state: NonNullable<ReturnType<typeof getFactionStrategy>>,
  itemId: string,
  qty: number,
): void {
  const next = {
    ...state,
    scrap: itemId === 'scrap_metal' ? Math.max(0, state.scrap - qty) : state.scrap,
    polymer: itemId === 'polymer' ? Math.max(0, state.polymer - qty) : state.polymer,
    updatedAt: new Date().toISOString(),
  };
  saveFactionStrategy(db, next);
}

/** Checks a recipe against agent stock + the local faction stockpile. */
function canCraftRecipe(
  db: Database.Database,
  agent: WorldAgent,
  inputs: Array<{ itemId: string; qty: number }>,
  factionState: ReturnType<typeof getFactionStrategy>,
): boolean {
  return inputs.every((input) => {
    const own = getAgentItemQty(db, agent.id, input.itemId);
    const communal = FACTION_PRODUCTION_INPUTS.has(input.itemId)
      ? factionInputAmount(factionState, input.itemId)
      : 0;
    return own + communal >= input.qty;
  });
}

function consumeRecipeInputs(
  db: Database.Database,
  agent: WorldAgent,
  inputs: Array<{ itemId: string; qty: number }>,
  factionState: ReturnType<typeof getFactionStrategy>,
): void {
  for (const input of inputs) {
    let remaining = input.qty;
    const own = getAgentItemQty(db, agent.id, input.itemId);
    const take = Math.min(own, remaining);
    if (take > 0) {
      takeAgentItem(db, agent.id, input.itemId, take);
      remaining -= take;
    }
    if (remaining > 0 && factionState && FACTION_PRODUCTION_INPUTS.has(input.itemId)) {
      const current = getFactionStrategy(db, factionState.factionId) ?? factionState;
      consumeFactionInput(db, current, input.itemId, remaining);
    }
  }
}

function ambushCooldownKey(agentId: number, characterId?: number): string {
  return `agent_ambush:${agentId}:${characterId ?? 0}`;
}

function ambushOnCooldown(
  db: Database.Database,
  agentId: number,
  characterId: number | undefined,
  now: number,
): boolean {
  const last = Number(metaGet(db, ambushCooldownKey(agentId, characterId)) ?? 0);
  return Number.isFinite(last) && last > 0 && now - last < AMBUSH_COOLDOWN_MS;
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

/**
 * v1.04perf/v1.51: prune stale simulated-market buy orders (refunding their
 * remaining escrow to the agent). Spawned lots — bot or player — are never
 * deleted on a timer: they remain until purchased.
 */
export function pruneAgentMarket(
  db: Database.Database,
  now: number,
): { orders: number; lots: number } {
  const cutoff = new Date(now - AGENT_MARKET_TTL_MS).toISOString();
  const staleOrders = db
    .prepare(
      `SELECT buyer_agent_id, remaining, price FROM shop_buy_orders
       WHERE buyer_agent_id IS NOT NULL AND created_at < ?`,
    )
    .all(cutoff) as { buyer_agent_id: number; remaining: number; price: number }[];
  const refunds = new Map<number, number>();
  for (const order of staleOrders) {
    const amount = order.remaining * order.price;
    if (amount <= 0) continue;
    refunds.set(order.buyer_agent_id, (refunds.get(order.buyer_agent_id) ?? 0) + amount);
  }
  const refundStmt = db.prepare('UPDATE world_agents SET wealth = wealth + ? WHERE id = ?');
  for (const [agentId, amount] of refunds) refundStmt.run(amount, agentId);
  const orders = db
    .prepare(
      'DELETE FROM shop_buy_orders WHERE buyer_agent_id IS NOT NULL AND created_at < ?',
    )
    .run(cutoff).changes;
  // v1.51: lots stay on the shelf until a player or a bot buys them. Only
  // unfilled agent buy orders expire and refund their escrow.
  return { orders, lots: 0 };
}

/**
 * Seeds the default cast and tops up older saves to AGENT_COUNT. Existing
 * agents keep their ids, gear, wealth and history; only missing name slots
 * are inserted. Levels follow the home city band.
 */
export function ensureAgents(
  db: Database.Database,
  gameData: GameData,
  rng: () => number = Math.random,
): void {
  // v1.06: count first; with the default cast present the hot path is one
  // cheap aggregate on a small table.
  const existing = db
    .prepare('SELECT COUNT(*) AS c FROM world_agents')
    .get() as { c: number } | undefined;
  const count = existing?.c ?? 0;
  if (count >= AGENT_COUNT) return;
  const usedRows = db.prepare('SELECT name_key FROM world_agents').all() as {
    name_key: string;
  }[];
  const used = new Set(usedRows.map((row) => row.name_key));
  const cities = gameData.world.locations.filter((location) => location.type === 'city');
  const homes = cities.length > 0 ? cities : gameData.world.locations.slice(0, 1);
  // Faction citizens in the neutral city borrow the first territorial faction
  // from the faction-city ring, so the 13-slot faction minority stays intact.
  const factionRing = cities
    .map((location) => location.controllingFaction)
    .filter((id): id is string => Boolean(id));
  const apply = db.transaction(() => {
    for (let i = 0; i < AGENT_COUNT; i += 1) {
      const nameKey = NAME_KEYS[i];
      if (used.has(nameKey)) continue;
      const home = homes[i % homes.length];
      const [min, max] = home.levelRange;
      // v1.49: the cast used to start almost entirely at levels 1-3. Now a
      // deterministic slice starts in mid/high bands (established players and
      // killers), so the world has visible progression instead of a flat start.
      const slot = (i * 7 + 3) % 20;
      let level: number;
      if (slot < 12) {
        level = Math.max(1, Math.min(22, min + Math.floor(rng() * Math.max(1, max - min + 1))));
      } else if (slot < 17) {
        level = 4 + Math.floor(rng() * 8);
      } else {
        level = 11 + Math.floor(rng() * 12);
      }
      level = Math.max(1, Math.min(22, level));
      const archetype = ARCHETYPES[i % ARCHETYPES.length];
      // v1.72: the old cast gave almost everyone the home city faction. Roles
      // now decide loyalty: only the 13 faction citizens belong to a faction,
      // everyone else is a neutral civilian (and civilians do not hunt each
      // other). The old outlaw/aggression split is gone with it.
      const role = seededAgentRole(i, archetype);
      const factionId = seededAgentFaction(role, home.controllingFaction, factionRing);
      const agentId = insertAgent(db, {
        nameKey,
        profession: PROFESSIONS[i % PROFESSIONS.length],
        archetype,
        role,
        level,
        xp: 0,
        hp: hpFor(level),
        hpMax: hpFor(level),
        locationId: home.id,
        homeId: home.id,
        factionId,
        wealth: level * 40,
        gearTier: Math.min(8, Math.max(1, Math.ceil(level / 3))),
        // Civilians are peaceful with each other, but a civilian killer is
        // still a corsair: it jumps the player once its aggression is high
        // enough (killed bots gain aggression), and guards stay defensive.
        aggression: archetype === 'killer' ? KILLER_AGGRESSION_THRESHOLD + 20 : role === 'guard' ? 30 : 5,
        stamina: 100,
        deadAt: null,
        respawnAt: null,
        lastTickAt: null,
        outlawUntil: null,
      });
      seedAgentStock(db, agentId, archetype);
    }
  });
  apply();
}

/**
 * v1.72: seeds the 64 faction patrol bots. Each faction owns four groups of
 * four bots. Group 0 sits in the faction capital, group 1 in a location one
 * step away, and the remaining groups guard neighbouring faction territory.
 * Patrol names reuse the agent name slots with a suffix so the i18n keys stay
 * bounded.
 */
export function ensureFactionPatrols(
  db: Database.Database,
  gameData: GameData,
  rng: () => number = Math.random,
): void {
  const existing = db
    .prepare("SELECT COUNT(*) AS c FROM world_agents WHERE role = 'patrol'")
    .get() as { c: number } | undefined;
  if ((existing?.c ?? 0) >= FACTION_PATROL_TOTAL) return;

  const byId = new Map(gameData.world.locations.map((loc) => [loc.id, loc]));
  const homesByFaction = new Map<string, string[]>();
  for (const factionId of FACTION_PATROL_IDS) {
    const base = gameData.world.locations.find((loc) => loc.factionBase === factionId);
    if (!base) continue;
    // Distance map from the capital; group g gets the g-th nearest location.
    const distance = new Map<string, number>([[base.id, 0]]);
    const queue: string[] = [base.id];
    while (queue.length > 0) {
      const id = queue.shift()!;
      const current = byId.get(id);
      if (!current) continue;
      for (const edge of current.connections) {
        if (distance.has(edge.to)) continue;
        distance.set(edge.to, (distance.get(id) ?? 0) + 1);
        queue.push(edge.to);
      }
    }
    const sorted = [...distance.entries()]
      .filter(([id]) => id === base.id || byId.get(id)?.controllingFaction === factionId)
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      .map(([id]) => id);
    homesByFaction.set(factionId, sorted.length > 0 ? sorted : [base.id]);
  }

  const usedRows = db
    .prepare("SELECT name_key FROM world_agents WHERE role = 'patrol'")
    .all() as { name_key: string }[];
  const used = new Set(usedRows.map((row) => row.name_key));
  const apply = db.transaction(() => {
    let slot = 0;
    for (const factionId of FACTION_PATROL_IDS) {
      const homes = homesByFaction.get(factionId) ?? [];
      for (let group = 0; group < FACTION_PATROL_GROUPS; group += 1) {
        const homeId = homes[group % homes.length];
        const home = byId.get(homeId);
        if (!home) continue;
        for (let member = 0; member < FACTION_PATROL_GROUP_SIZE; member += 1) {
          slot += 1;
          const nameKey = `agent.patrol_${slot}.name`;
          if (used.has(nameKey)) continue;
          const [min, max] = home.levelRange;
          // Patrol levels spread from the home band; the group leader (member
          // 0) is a little stronger so a group always has a captain.
          const base = Math.max(1, Math.min(22, Math.round((min + max) / 2)));
          const level = Math.max(
            1,
            Math.min(22, base + (member === 0 ? 2 : 0) + Math.floor(rng() * 3) - 1),
          );
          const agentId = insertAgent(db, {
            nameKey,
            profession: 'mercenary',
            archetype: 'killer',
            role: 'patrol',
            level,
            xp: 0,
            hp: hpFor(level),
            hpMax: hpFor(level),
            locationId: home.id,
            homeId: home.id,
            factionId,
            wealth: level * 40,
            gearTier: Math.min(8, Math.max(1, Math.ceil(level / 3))),
            aggression: 40,
            stamina: 100,
            deadAt: null,
            respawnAt: null,
            lastTickAt: null,
            outlawUntil: null,
          });
          seedAgentStock(db, agentId, 'killer');
        }
      }
    }
  });
  apply();
}

function grantAgentXp(
  db: Database.Database,
  agent: WorldAgent,
  amount: number,
  feed?: AgentFeedBudget,
): void {
  if (amount <= 0) return;
  agent.xp += amount;
  if (levelUp(agent)) {
    recordAgentFeed(db, feed, 'agent_levelup', {
      nameKey: agent.nameKey,
      level: agent.level,
      locationId: agent.locationId,
      locationNameKey: `location.${agent.locationId}.name`,
    });
  }
}

function levelUp(agent: WorldAgent): boolean {
  let leveled = false;
  // v1.49: faster per-zone progression so bots reach advanced tiers within a
  // play session instead of idling at their starting level for hours.
  while (agent.level < 22) {
    const threshold = 250 * agent.level;
    if (agent.xp < threshold) break;
    agent.xp -= threshold;
    agent.level += 1;
    agent.gearTier = Math.min(8, Math.max(1, Math.ceil(agent.level / 3)));
    agent.hpMax = hpFor(agent.level);
    agent.hp = agent.hpMax;
    leveled = true;
  }
  return leveled;
}

/**
 * v1.19: a defeated bot stays dead for AGENT_RESPAWN_MS (2 hours), then comes
 * back in its home city at full health without losing level, gear or wealth.
 */
export function reviveAgentFull(agent: WorldAgent): void {
  agent.deadAt = null;
  agent.respawnAt = null;
  agent.outlawUntil = null;
  agent.locationId = agent.homeId ?? agent.locationId;
  agent.hpMax = Math.max(1, agent.hpMax || hpFor(agent.level));
  agent.hp = agent.hpMax;
  agent.stamina = 100;
}

type ArmorZone = 'head' | 'torso' | 'arms' | 'legs';

export interface AgentArmorSelection {
  head: string | null;
  torso: string | null;
  arms: string | null;
  legs: string | null;
}

/**
 * v1.19: deterministic best-in-slot armor from the same allowed pool as the
 * weapon. Agents do not store equipped rows, so the battle definition derives
 * their protection from gearTier/level just like actorToMob does for stubs.
 */
export function agentArmor(agent: WorldAgent, items: Item[] = []): AgentArmorSelection {
  const candidates = items.filter(
    (item) =>
      item.type === 'armor' &&
      ((item as { level?: number }).level ?? 1) <= agent.gearTier &&
      agentCanOwnItem(agent, item),
  );
  const pick = (zone: ArmorZone): string | null => {
    let best: { id: string; value: number; level: number; price: number } | null = null;
    for (const item of candidates) {
      if (item.type !== 'armor') continue;
      const value = item.armor[zone] ?? 0;
      if (value <= 0) continue;
      const level = (item as { level?: number }).level ?? 1;
      if (
        !best ||
        value > best.value ||
        (value === best.value &&
          (level > best.level || (level === best.level && item.price < best.price)))
      ) {
        best = { id: item.id, value, level, price: item.price };
      }
    }
    return best?.id ?? null;
  };
  return {
    head: pick('head'),
    torso: pick('torso'),
    arms: pick('arms'),
    legs: pick('legs'),
  };
}

function sellProduced(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
  rng: () => number,
  feed?: AgentFeedBudget,
  now = Date.now(),
): boolean {
  const shop = gameData.shops.shops.find((entry) => entry.locationId === agent.homeId);
  if (!shop) return false;
  if (countAgentItems(db, agent.id) >= AGENT_STOCK_LIMIT) return false;
  const homeLocation = gameData.world.locations.find((entry) => entry.id === agent.homeId);
  const controllerId = homeLocation
    ? effectiveControllerId(db, homeLocation)
    : null;
  const factionState = controllerId ? getFactionStrategy(db, controllerId) : null;
  // The bot market is deliberately low/mid tier: high-tier gear must stay
  // player- and loot-driven, otherwise agents undercut the crafting loop.
  const tier = Math.min(4, agent.gearTier);
  const itemById = new Map(gameData.items.items.map((item) => [item.id, item]));
  const recipes = (gameData.recipes?.recipes ?? []).filter((recipe) => {
    const output = itemById.get(recipe.output.itemId);
    if (!output) return false;
    if (output.type !== 'weapon' && output.type !== 'armor' && output.type !== 'backpack') {
      return false;
    }
    if (((output as { level?: number }).level ?? 1) > tier) return false;
    if ((recipe.requirements?.level ?? 1) > agent.level) return false;
    if (
      recipe.requirements?.profession &&
      recipe.requirements.profession !== agent.profession
    ) {
      return false;
    }
    if (!agentCanOwnItem(agent, output)) return false;
    // v0.50: a producer can cover scrap/polymer from the local faction
    // stockpile; everything else must be in its own stock.
    return canCraftRecipe(db, agent, recipe.inputs, factionState);
  });
  let item: Item;
  let outputQty = 1;
  if (recipes.length > 0) {
    const recipe = recipes[Math.floor(rng() * recipes.length)] ?? recipes[0]!;
    consumeRecipeInputs(db, agent, recipe.inputs, factionState);
    item = itemById.get(recipe.output.itemId)!;
    outputQty = recipe.output.qty;
    addAgentItem(db, agent.id, item.id, outputQty);
  } else {
    // Fallback for old/small saves with no craftable recipe in range: the
    // original two-input batch, still consuming real goods.
    if (!hasProductionInputs(db, agent.id)) return false;
    const candidates = gameData.items.items.filter(
      (entry) =>
        (entry.type === 'weapon' || entry.type === 'armor' || entry.type === 'backpack') &&
        (entry as { level?: number }).level === tier &&
        agentCanOwnItem(agent, entry),
    );
    if (candidates.length === 0) return false;
    item = candidates[Math.floor(rng() * candidates.length)] ?? candidates[0]!;
    for (const entry of PRODUCTION_COST) {
      takeAgentItem(db, agent.id, entry.itemId, entry.qty);
    }
    outputQty = 2;
    addAgentItem(db, agent.id, item.id, outputQty);
  }
  // v0.34: a standing buy order wins; otherwise one unit goes on the shelf as
  // a priced lot. Any remaining output stays in stock for direct trade.
  const order = bestOrder(db, shop.id, item.id);
  takeAgentItem(db, agent.id, item.id, 1);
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
      price: agentLotPrice(
        item.price,
        `${agent.id}:${item.id}:${Math.floor(now / AGENT_TICK_MS)}`,
      ),
    });
    agent.wealth += Math.floor(item.price * 0.4);
  }
  if (
    recordAgentFeed(db, feed, 'agent_sale', {
      nameKey: agent.nameKey,
      itemId: item.id,
      itemNameKey: item.nameKey,
      locationId: agent.homeId,
      locationNameKey: `location.${agent.homeId}.name`,
    })
  ) {
    emitAgentSaleChat(db, agent, item, 1, item.price);
  }
  return true;
}

/**
 * v1.19: economic pressure — a producer buys one unit of NPC shop stock
 * (medicine, ammo or a crafting resource) and marks that shelf as scarcer.
 * Player-supplied stock is never touched.
 */
export function pressureShopStock(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
  rng: () => number,
  now: number = Date.now(),
  feed?: AgentFeedBudget,
): boolean {
  const shop = gameData.shops.shops.find((entry) => entry.locationId === agent.homeId);
  if (!shop) return false;
  restockIfNeeded(db, shop, now, rng);
  const rows = new Map(getShopState(db, shop.id).map((row) => [row.itemId, row]));
  const itemById = new Map(gameData.items.items.map((item) => [item.id, item]));
  const available: string[] = [];
  for (const itemId of PRESSURE_SHOP_ITEMS) {
    const item = itemById.get(itemId);
    if (!item || !agentCanOwnItem(agent, item)) continue;
    if (agent.wealth < item.price) continue;
    const row = rows.get(itemId);
    if (!row) continue;
    const npcStock = row.stock - row.playerStock;
    if (npcStock <= 0) continue;
    available.push(itemId);
  }
  if (available.length === 0) return false;
  const itemId = available[Math.floor(rng() * available.length)] ?? available[0]!;
  const item = itemById.get(itemId)!;
  const row = rows.get(itemId)!;
  const nextStock = Math.max(0, row.stock - 1);
  setShopStock(
    db,
    shop.id,
    itemId,
    nextStock,
    Math.min(row.playerStock, nextStock),
  );
  increaseInflation(db, shop.id, itemId, 1);
  addAgentItem(db, agent.id, itemId, 1);
  agent.wealth = Math.max(0, agent.wealth - item.price);
  recordMetricEvent(db, 'economic_pressure', now);
  recordAgentFeed(db, feed, 'agent_buy', {
    nameKey: agent.nameKey,
    itemId,
    itemNameKey: item.nameKey,
    locationId: agent.homeId,
    locationNameKey: `location.${agent.homeId}.name`,
  });
  return true;
}

function buyerRoll(agentId: number, lotId: number): number {
  const x = Math.imul(agentId + 17, 2654435761) ^ Math.imul(lotId + 31, 40503);
  return ((x >>> 0) % 1000) / 1000;
}

/** v0.34/v1.51: agents buy shelf lots (player/bot goods) into their stock. */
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
      `SELECT id, item_id, qty, price FROM shop_lots
       WHERE shop_id = ? ORDER BY price ASC, qty DESC, id ASC`,
    )
    .all(shop.id) as {
    id: number;
    item_id: string;
    qty: number;
    price: number;
  }[];

  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.item_id, (totals.get(row.item_id) ?? 0) + row.qty);

  let spent = 0;
  let bought = 0;
  for (const row of rows) {
    if (bought >= 3 || spent >= budget) break;
    const item = gameData.items.items.find((entry) => entry.id === row.item_id);
    if (!item) continue;
    // Never let bots absorb service/GM, faction or event goods.
    if (!agentCanOwnItem(agent, item)) continue;
    if (countAgentItems(db, agent.id) >= AGENT_STOCK_LIMIT) break;
    const total = totals.get(row.item_id) ?? 0;
    // v1.51: bots are a real demand side for shelf lots. Miners buy medicine,
    // ammo and tools; producers buy resources and consumables; killers buy
    // weapons, armor and combat supplies. They accept a modest markup so
    // player-made goods actually sell, but never overpay wildly.
    const tags = item.tags ?? [];
    const isResource = tags.includes('resource') || tags.includes('ingredient');
    const isGear = item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack';
    const isSupply = item.type === 'consumable' || item.type === 'ammo' || item.type === 'throwable';
    const wanted =
      (agent.archetype === 'producer' && (isResource || isSupply)) ||
      (agent.archetype === 'miner' && (isResource || item.type === 'consumable' || item.type === 'ammo')) ||
      (agent.archetype === 'killer' && (isGear || isSupply));
    if (!wanted) continue;
    const maxPrice = Math.ceil(item.price * (isGear ? 1.25 : 1.15));
    if (row.price > maxPrice) continue;
    const cheap = row.price <= Math.ceil(item.price * 0.8);
    const overfilled = total >= 5;
    if (!cheap && !overfilled && buyerRoll(agent.id, row.id) > 0.45) continue;
    if (spent + row.price > budget) continue;
    if (agent.wealth < row.price) break;

    takeFromLot(db, row.id, 1);
    agent.wealth -= row.price;
    // v0.45: bought goods become real stock instead of being liquidated.
    addAgentItem(db, agent.id, item.id, 1);
    spent += row.price;
    bought += 1;
    totals.set(row.item_id, Math.max(0, total - 1));
  }
  if (bought > 0) recordMetricEvent(db, 'economic_pressure');
  return bought > 0;
}

export function postAgentOrder(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
  rng: () => number,
  feed?: AgentFeedBudget,
): boolean {
  const shop = gameData.shops.shops.find((entry) => entry.locationId === agent.homeId);
  if (!shop) return false;
  const resources = ['scrap_metal', 'polymer', 'electronics', 'rare_crystal'];
  const itemId = resources[Math.floor(rng() * resources.length)] ?? resources[0];
  const item = gameData.items.items.find((entry) => entry.id === itemId);
  if (!item) return false;
  // Premium over base price, but never above the cheapest shop shelf: a bot
  // contract must not pay the player more than buying and reselling the item.
  const price = Math.min(
    Math.ceil(item.price * 1.5),
    Math.max(1, minimumShopBuyPrice(db, gameData, item)),
  );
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
  recordAgentFeed(db, feed, 'agent_order', {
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
  _now: number,
  rng: () => number,
  feed?: AgentFeedBudget,
): void {
  const mobIds = location.spawnTable.map((entry) => entry.mobId);
  const mob = gameData.mobs.mobs.find((entry) => mobIds.includes(entry.id));
  if (!mob) return;
  const mobPower = mob.level * 10 + 10;
  const p = agentPower(agent) / (agentPower(agent) + mobPower);
  const won = rng() < p;
  const gainedXp = won ? mob.level * 35 + 15 : Math.max(5, mob.level * 10);
  agent.xp += gainedXp;
  if (won) {
    agent.wealth += 10 + mob.level * 3;
    if (agent.archetype === 'killer') agent.aggression = Math.min(100, agent.aggression + 3);
  }
  if (agent.archetype === 'miner') {
    // v0.45/v1.49: mining is the explicit resource faucet for the bot economy,
    // and a miner still extracts something even when the local pack wins.
    if (countAgentItems(db, agent.id) < AGENT_STOCK_LIMIT) {
      const resource = RESOURCE_IDS[Math.floor(rng() * RESOURCE_IDS.length)] ?? RESOURCE_IDS[0];
      addAgentItem(db, agent.id, resource, won ? 1 + Math.floor(rng() * 2) : 1);
    }
  }
  if (levelUp(agent)) {
    recordAgentFeed(db, feed, 'agent_levelup', {
      nameKey: agent.nameKey,
      level: agent.level,
      locationId: agent.locationId,
      locationNameKey: `location.${agent.locationId}.name`,
    });
  }
}

/** BFS next step from `fromId` toward `toId`; null when unreachable/same. */
function nextStepToward(
  gameData: GameData,
  fromId: string,
  toId: string,
): string | null {
  if (fromId === toId) return null;
  const byId = new Map(gameData.world.locations.map((loc) => [loc.id, loc]));
  const queue: Array<{ id: string; first: string | null }> = [{ id: fromId, first: null }];
  const seen = new Set([fromId]);
  while (queue.length > 0) {
    const node = queue.shift()!;
    const location = byId.get(node.id);
    if (!location) continue;
    for (const edge of location.connections) {
      if (seen.has(edge.to)) continue;
      const first = node.first ?? edge.to;
      if (edge.to === toId) return first;
      seen.add(edge.to);
      queue.push({ id: edge.to, first });
    }
  }
  return null;
}

const minerWorkplaceCache = new WeakMap<GameData, Map<string, string>>();

/** Deterministic nearest mine for a miner's home city, so a crew gathers there. */
function minerWorkplaceId(agent: WorldAgent, gameData: GameData): string | null {
  const cache = minerWorkplaceCache.get(gameData) ?? new Map<string, string>();
  minerWorkplaceCache.set(gameData, cache);
  const cached = cache.get(agent.homeId);
  if (cached) return cached;
  const byId = new Map(gameData.world.locations.map((loc) => [loc.id, loc]));
  // v1.49: only mines with a real encounter table are workplaces; the old
  // nearest-mine rule sent 40 miners to empty rooms where simulateFight
  // returned immediately. Fall back to a spawnable location when no mine has
  // mobs (partial test fixtures).
  const mines = gameData.world.locations
    .filter((loc) => loc.type === 'mine' && (loc.spawnTable?.length ?? 0) > 0)
    .map((loc) => loc.id)
    .sort();
  const fallback = gameData.world.locations
    .filter((loc) => (loc.spawnTable?.length ?? 0) > 0)
    .map((loc) => loc.id)
    .sort();
  const workplaces = mines.length > 0 ? mines : fallback;
  if (workplaces.length === 0) return null;
  const queue: string[] = [agent.homeId];
  const distance = new Map<string, number>([[agent.homeId, 0]]);
  let best: { id: string; distance: number } | null = null;
  while (queue.length > 0) {
    const id = queue.shift()!;
    const currentDistance = distance.get(id) ?? 0;
    if (best && currentDistance > best.distance) break;
    const location = byId.get(id);
    if (!location) continue;
    if (workplaces.includes(id)) {
      if (
        !best ||
        currentDistance < best.distance ||
        (currentDistance === best.distance && id < best.id)
      ) {
        best = { id, distance: currentDistance };
      }
    }
    for (const edge of location.connections) {
      if (distance.has(edge.to)) continue;
      distance.set(edge.to, currentDistance + 1);
      queue.push(edge.to);
    }
  }
  if (!best) return null;
  cache.set(agent.homeId, best.id);
  return best.id;
}

/** Moves one step on the road graph; returns the new location id or null. */
function moveAgent(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
  rng: () => number,
  feed?: AgentFeedBudget,
): string | null {
  const current = gameData.world.locations.find((entry) => entry.id === agent.locationId);
  if (!current || current.connections.length === 0) return null;
  let destinationId: string | null = null;
  if (agent.archetype === 'miner' && current.type !== 'mine') {
    const workplace = minerWorkplaceId(agent, gameData);
    if (workplace && agent.locationId !== workplace) {
      destinationId = nextStepToward(gameData, agent.locationId, workplace);
    }
  }
  if (!destinationId) {
    // Non-miners must not walk into a mine: inside a mine the movement roll was
    // skipped entirely, so producers and killers that wandered in were trapped
    // there forever and the cities looked empty of simulated players.
    const destinations = current.connections.filter((edge) => {
      if (agent.archetype === 'miner') return true;
      const destination = gameData.world.locations.find((entry) => entry.id === edge.to);
      return Boolean(destination && destination.type !== 'mine');
    });
    if (destinations.length === 0) return null;
    const edge = destinations[Math.floor(rng() * destinations.length)];
    destinationId = edge?.to ?? null;
  }
  if (!destinationId) return null;
  agent.locationId = destinationId;
  agent.stamina = Math.max(0, agent.stamina - 15);
  recordAgentFeed(db, feed, 'agent_move', {
    nameKey: agent.nameKey,
    fromLocationId: current.id,
    fromLocationNameKey: `location.${current.id}.name`,
    locationId: destinationId,
    locationNameKey: `location.${destinationId}.name`,
  });
  return destinationId;
}

/** v0.45: a killer takes up to two real units from the victim's stock. */
function lootAgentStock(
  db: Database.Database,
  gameData: GameData,
  killer: WorldAgent,
  victim: WorldAgent,
  rng: () => number,
): void {
  const rows = listAgentItems(db, victim.id);
  if (rows.length === 0) return;
  for (let i = 0; i < 2; i += 1) {
    if (countAgentItems(db, killer.id) >= AGENT_STOCK_LIMIT) return;
    const row = rows[Math.floor(rng() * rows.length)];
    if (!row || row.qty <= 0) continue;
    const item = gameData.items.items.find((entry) => entry.id === row.itemId);
    if (!item || !agentCanOwnItem(killer, item)) continue;
    if (takeAgentItem(db, victim.id, row.itemId, 1) > 0) {
      addAgentItem(db, killer.id, row.itemId, 1);
    }
  }
}

/**
 * v1.51: a miner periodically sells one extracted resource unit to the home
 * city shop as a persistent lot (bought later by players or other bots).
 */
function sellMinedLot(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
  rng: () => number,
  feed?: AgentFeedBudget,
  now = Date.now(),
): boolean {
  const shop = gameData.shops.shops.find((entry) => entry.locationId === agent.homeId);
  if (!shop) return false;
  const rows = db
    .prepare(
      `SELECT item_id, qty FROM agent_items
       WHERE agent_id = ? AND qty > 0 ORDER BY item_id`,
    )
    .all(agent.id) as { item_id: string; qty: number }[];
  const candidates = rows.filter((row) => {
    const item = gameData.items.items.find((entry) => entry.id === row.item_id);
    if (!item) return false;
    const tags = item.tags ?? [];
    return tags.includes('resource') || tags.includes('ingredient');
  });
  if (candidates.length === 0) return false;
  const picked = candidates[Math.floor(rng() * candidates.length)] ?? candidates[0]!;
  const item = gameData.items.items.find((entry) => entry.id === picked.item_id);
  if (!item) return false;
  if (takeAgentItem(db, agent.id, item.id, 1) <= 0) return false;
  // Miners sell raw resources at a small markup so crafting stays profitable;
  // each seller asks a slightly different price.
  const price = variedLotPrice(
    item.price,
    `miner:${agent.id}:${item.id}:${Math.floor(now / AGENT_TICK_MS)}`,
    1,
    1.15,
  );
  insertLot(db, {
    shopId: shop.id,
    itemId: item.id,
    sellerId: -1,
    sellerName: agentDisplayName(agent.nameKey),
    qty: 1,
    price,
  });
  agent.wealth += Math.max(1, Math.floor(price * 0.4));
  if (
    recordAgentFeed(db, feed, 'agent_sale', {
      nameKey: agent.nameKey,
      itemId: item.id,
      itemNameKey: item.nameKey,
      locationId: agent.homeId,
      locationNameKey: `location.${agent.homeId}.name`,
    })
  ) {
    emitAgentSaleChat(db, agent, item, 1, price);
  }
  return true;
}

function tickAgent(
  db: Database.Database,
  gameData: GameData,
  agent: WorldAgent,
  now: number,
  rng: () => number,
  feed?: AgentFeedBudget,
  chat: BotChatterBudget = newBotChatterBudget(),
): void {
  if (agent.deadAt) {
    const respawnAt = agent.respawnAt
      ? Date.parse(agent.respawnAt)
      : Date.parse(agent.deadAt) + AGENT_RESPAWN_MS;
    if (Number.isFinite(respawnAt) && now < respawnAt) {
      return;
    }
    reviveAgentFull(agent);
    recordAgentFeed(db, feed, 'agent_respawn', {
      nameKey: agent.nameKey,
      locationId: agent.homeId,
      locationNameKey: `location.${agent.homeId}.name`,
    });
    saveAgent(db, agent);
    return;
  }
  // v1.04fix: every living bot is whole; older saves that stored wounded
  // agents are healed on the next tick.
  agent.hp = agent.hpMax;

  const location = gameData.world.locations.find((entry) => entry.id === agent.locationId);
  if (!location) return;
  const inCity = location.type === 'city';
  agent.stamina = Math.max(0, Math.min(100, agent.stamina + (inCity ? 25 : -12)));

  // v0.45: city rest and medkits keep a wounded agent from being farmed while
  // it stands at 5% HP forever.
  if (inCity && agent.hp < agent.hpMax) {
    agent.hp = Math.min(
      agent.hpMax,
      agent.hp + Math.max(1, Math.floor(agent.hpMax * 0.1)),
    );
  }
  if (
    agent.hp < Math.floor(agent.hpMax * 0.5) &&
    getAgentItemQty(db, agent.id, 'medkit') > 0
  ) {
    takeAgentItem(db, agent.id, 'medkit', 1);
    agent.hp = Math.min(
      agent.hpMax,
      agent.hp + Math.max(1, Math.floor(agent.hpMax * 0.3)),
    );
  }

  // A tired agent walks home instead of acting. Mines are workplaces: a miner
  // stays there even at zero stamina so the local attack target does not vanish.
  // Non-miners (including ones stranded in a mine by older builds) go home.
  if (
    agent.archetype !== 'miner' &&
    agent.stamina < 15 &&
    agent.locationId !== agent.homeId
  ) {
    agent.locationId = agent.homeId;
    agent.stamina = 40;
    recordAgentFeed(db, feed, 'agent_move', {
      nameKey: agent.nameKey,
      fromLocationId: location.id,
      fromLocationNameKey: `location.${location.id}.name`,
      locationId: agent.homeId,
      locationNameKey: `location.${agent.homeId}.name`,
    });
    saveAgent(db, agent);
    return;
  }

  // v1.49: miners without a workplace walk toward their mine immediately
  // instead of waiting for the random 20% wander roll.
  if (agent.archetype === 'miner' && location.type !== 'mine') {
    const workplace = minerWorkplaceId(agent, gameData);
    if (workplace && agent.locationId !== workplace) {
      moveAgent(db, gameData, agent, rng, feed);
      agent.lastTickAt = new Date(now).toISOString();
      saveAgent(db, agent);
      return;
    }
  }

  if (agent.archetype === 'producer' && inCity) {
    // v1.71: producers gain trade experience while working in the city, like
    // miners/killers gain combat XP. Sales are the main progression path.
    grantAgentXp(db, agent, 3, feed);
    // Not every minute: a producer restocks its counter now and then.
    if (rng() < 0.08) {
      if (sellProduced(db, gameData, agent, rng, feed, now)) {
        grantAgentXp(db, agent, 40 + Math.min(4, agent.gearTier) * 10, feed);
      }
    }
    // v1.19: producers also buy NPC stock (medicine, ammo, resources), creating
    // real scarcity on the player's shelf.
    else if (rng() < 0.12) {
      if (pressureShopStock(db, gameData, agent, rng, now, feed)) {
        grantAgentXp(db, agent, 12, feed);
      }
    }
    // v1.51: all producers buy shelf lots; advanced ones also post orders.
    // biome-ignore lint/suspicious/noDuplicateElseIf: each branch consumes a fresh rng() roll; the conditions are not equivalent.
    else if (rng() < 0.08) {
      if (buyCheapLots(db, gameData, agent)) grantAgentXp(db, agent, 10, feed);
    }
    // Advanced producers also buy resources through contracts.
    else if (isAdvancedAgent(agent) && rng() < 0.05) {
      if (postAgentOrder(db, gameData, agent, rng, feed)) grantAgentXp(db, agent, 15, feed);
    }
  } else if (agent.archetype === 'miner') {
    simulateFight(db, gameData, agent, location, now, rng, feed);
    if (rng() < 0.25) sellMinedLot(db, gameData, agent, rng, feed, now);
    if (inCity && rng() < 0.06) buyCheapLots(db, gameData, agent);
  } else if (agent.archetype === 'killer') {
    const victims = listAliveAgentsInLocation(db, agent.locationId).filter((entry) =>
      canAgentAttackAgent(agent, entry),
    );
    if (
      agent.aggression >= KILLER_AGGRESSION_THRESHOLD &&
      victims.length > 0 &&
      rng() < 0.5
    ) {
      const victim = victims[Math.floor(rng() * victims.length)];
      const total = agentPower(agent) + agentPower(victim);
      if (rng() < agentPower(agent) / total) {
        // v1.04fix: the skirmish is abstract (loot/wealth/xp/feed resolve),
        // but the victim is not wounded or killed and stays at full HP.
        lootAgentStock(db, gameData, agent, victim, rng);
        const stolen = Math.floor(victim.wealth * 0.3);
        victim.wealth -= stolen;
        // v0.72: defeating another simulated player marks the winner dark.
        markAgentOutlaw(db, agent, now);
        agent.xp += victim.level * 15;
        agent.wealth += stolen;
        agent.aggression = Math.min(100, agent.aggression + 5);
        recordAgentFeed(db, feed, 'agent_kill', {
          nameKey: agent.nameKey,
          targetNameKey: victim.nameKey,
          locationId: agent.locationId,
          locationNameKey: `location.${agent.locationId}.name`,
        });
        levelUp(agent);
      }
      victim.hp = victim.hpMax;
      agent.hp = agent.hpMax;
      saveAgent(db, victim);
    } else {
      simulateFight(db, gameData, agent, location, now, rng, feed);
    }
    if (inCity && rng() < 0.06) buyCheapLots(db, gameData, agent);
  }

  // Miners hold their workplace; in a mine the local cast is a stable target
  // instead of walking out between the panel render and the attack click.
  // Other archetypes may move out of a mine (and never into one via moveAgent).
  if ((location.type !== 'mine' || agent.archetype !== 'miner') && rng() < 0.2) {
    const oldLocationId = location.id;
    const movedTo = moveAgent(db, gameData, agent, rng, feed);
    // v1.92: the departure is heard in the old room, the arrival in the new
    // one — the EVE local presence churn, live-only.
    if (movedTo) {
      emitBotTransitChat(db, agent, oldLocationId, false, chat);
      emitBotTransitChat(db, agent, movedTo, true, chat);
    } else {
      emitBotTransitChat(db, agent, oldLocationId, false, chat);
    }
    // v1.19: killers travel in pairs/packs. When a killer moves, one ally from
    // the old location may follow to the same destination.
    if (movedTo && agent.archetype === 'killer' && rng() < 0.5) {
      const mate = listAliveAgentsInLocation(db, oldLocationId).find(
        (entry) => entry.id !== agent.id && entry.archetype === 'killer',
      );
      if (mate) {
        mate.locationId = movedTo;
        mate.stamina = Math.max(0, mate.stamina - 15);
        saveAgent(db, mate);
        emitBotTransitChat(db, mate, movedTo, true, chat);
        recordAgentFeed(db, feed, 'agent_move', {
          nameKey: mate.nameKey,
          fromLocationId: oldLocationId,
          fromLocationNameKey: `location.${oldLocationId}.name`,
          locationId: movedTo,
          locationNameKey: `location.${movedTo}.name`,
        });
      }
    }
  }
  if (wipeAgentIfCapped(agent)) {
    recordAgentFeed(db, feed, 'agent_wipe', {
      nameKey: agent.nameKey,
      locationId: agent.locationId,
      locationNameKey: `location.${agent.locationId}.name`,
    });
  }
  if (!agent.deadAt) agent.hp = agent.hpMax;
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
  // v1.04perf: the not-due path is the hot path of every world/feed/location
  // request. Check the tick timestamp before seeding/touching the agent rows.
  const last = Number(metaGet(db, META_KEY) ?? 0);
  if (Number.isFinite(last) && last > 0 && now - last < AGENT_TICK_MS) return;
  // The simulation owns a private PRNG: sharing Math.random with the battle
  // engine made travel/encounter tests non-deterministic.
  const random = rng ?? tickRng(now);
  ensureAgents(db, gameData, random);
  ensureFactionPatrols(db, gameData, random);
  const apply = db.transaction(() => {
    // Cleanup: older ticks could leak the service `gm_backpack` into a shop as
    // a producer lot. Service items are not part of the simulated economy.
    if (!metaGet(db, AGENT_LOTS_PRICED_KEY)) {
      // One-time normalization for old saves whose bot lots all shared one
      // base price: give each bot lot its own asking price.
      const legacyRows = db
        .prepare(
          "SELECT id, item_id, seller_name FROM shop_lots WHERE seller_id = -1",
        )
        .all() as { id: number; item_id: string; seller_name: string | null }[];
      const updatePrice = db.prepare('UPDATE shop_lots SET price = ? WHERE id = ?');
      for (const row of legacyRows) {
        const item = gameData.items.items.find((entry) => entry.id === row.item_id);
        if (!item) continue;
        const tags = item.tags ?? [];
        const isResource = tags.includes('resource') || tags.includes('ingredient');
        const seed = `legacy:${row.id}:${row.seller_name ?? ''}:${row.item_id}`;
        const nextPrice = isResource
          ? variedLotPrice(item.price, seed, 1, 1.15)
          : agentLotPrice(item.price, seed);
        updatePrice.run(nextPrice, row.id);
      }
      metaSet(db, AGENT_LOTS_PRICED_KEY, '1');
    }
    db.prepare("DELETE FROM shop_lots WHERE item_id = 'gm_backpack'").run();
    db.prepare(
      'DELETE FROM agent_items WHERE agent_id NOT IN (SELECT id FROM world_agents)',
    ).run();
    pruneAgentMarket(db, now);
    pruneMetricEvents(db, now);
    expireBounties(db, now);
    const feed: AgentFeedBudget = {};
    const chat = newBotChatterBudget();
    const awake = listAgents(db);
    for (const agent of awake) tickAgent(db, gameData, agent, now, random, feed, chat);
    // v1.92: ambient chatter shares the tick budget and references the
    // post-move locations; live-only, never persisted.
    emitAmbientBotChatter(
      db,
      awake.filter((agent) => !agent.deadAt),
      random,
      chat,
    );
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
  const candidates = items.filter(
    (item) =>
      item.type === 'weapon' &&
      ((item as { level?: number }).level ?? 1) <= agent.gearTier &&
      !item.tags.some((tag) => tag.startsWith('faction:') || tag === 'prehistoric') &&
      agentCanOwnItem(agent, item),
  );
  if (candidates.length === 0) return null;
  // v1.72: roughly a fifth of high-level fighters carry a launcher. The roll is
  // deterministic per agent so the same bot always shows the same gun.
  if (agent.level >= MOB_LAUNCHER_MIN_LEVEL) {
    const seed = (agent.id * 2654435761) >>> 0;
    const launcherChance = agent.role === 'patrol' ? 0.35 : 0.18;
    if ((seed % 1000) / 1000 < launcherChance) {
      const launcher = pickLauncherForLevel(items, agent.level, {
        factionId: null,
        maxStr: agentStatsFor(agent).str,
      });
      if (launcher) return launcher;
    }
  }
  // Deterministic best allowed weapon: prefer the highest tier, then damage.
  return [...candidates].sort((a, b) => {
    const tierA = (a as { level?: number }).level ?? 1;
    const tierB = (b as { level?: number }).level ?? 1;
    const damageA = a.type === 'weapon' ? a.damage.min + a.damage.max : 0;
    const damageB = b.type === 'weapon' ? b.damage.min + b.damage.max : 0;
    return tierB - tierA || damageB - damageA || a.id.localeCompare(b.id);
  })[0]!;
}

/** Shared agent stats block so weapon and mob builders stay in sync. */
function agentStatsFor(agent: WorldAgent): {
  str: number;
  agi: number;
  int: number;
  end: number;
  per: number;
  intel: number;
} {
  const role =
    agent.archetype === 'killer' ? 'brute' : agent.archetype === 'producer' ? 'fragile' : 'normal';
  return {
    str: 5 + Math.floor(agent.level / 2),
    agi: 4 + Math.floor(agent.level / 2),
    int: 3 + Math.floor(agent.level / 3),
    end: npcEndForLevel(agent.level, role),
    per: 4 + Math.floor(agent.level / 2),
    intel: 2 + Math.floor(agent.level / 3),
  };
}

/** Battle definition for an agent. The engine resolves mobs by `refId`. */
export function agentToMob(agent: WorldAgent, items: Item[] = []): Mob {
  const weapon = agentWeapon(agent, items);
  const armor = agentArmor(agent, items);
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
  // v1.72: a launcher fires rockets, so its guaranteed loot is the rocket
  // round it actually spent, not a light cartridge.
  const roundsPerPack = weapon && weapon.type === 'weapon' ? weapon.charges ?? 1 : 1;
  const ammoQty = (2 + Math.floor(agent.level / 4)) * roundsPerPack;
  const stats = agentStatsFor(agent);
  const medkitQty = 1 + Math.floor(agent.level / 7);
  const tag = agent.factionId ? `faction:${agent.factionId}` : 'neutral';
  const munitions = deriveMobMunitions({
    level: agent.level,
    tags: ['human', 'agent', `archetype:${agent.archetype}`, tag],
    weapon,
  });
  // v1.99.8: armor never drops from a dead NPC; the weapon drops with
  // NPC_WEAPON_DROP_CHANCE (mirrors the player death loss rule).
  const role =
    agent.archetype === 'killer'
      ? 'brute'
      : agent.archetype === 'producer'
        ? 'fragile'
        : 'normal';
  const end = npcEndForLevel(agent.level, role);
  const hp = Math.max(1, agent.hpMax || agent.hp || hpFor(agent.level));
  return {
    id: `agent_${agent.id}`,
    nameKey: agent.nameKey,
    descriptionKey: 'ui.agents.desc',
    level: agent.level,
    // v1.04fix: a wounded world agent used to enter battle with its current
    // HP as the battle maximum (a level 17 killer with 44/220 HP became a
    // 44 HP pushover). Battle participants always start at the agent's max HP.
    hp,
    hpBonus: npcHpBonus(hp, end),
    ai:
      agent.archetype === 'killer'
        ? 'aggressive'
        : agent.archetype === 'producer'
          ? 'coward'
          : 'skirmisher',
    abilities: [],
    ...(munitions ? { munitions } : {}),
    equipment: {
      weaponId: weapon?.id ?? null,
      armor,
    },
    stats,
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
          ? [{
              itemId: weapon.id,
              weight: 1,
              qty: [1, 1] as [number, number],
              chance: NPC_WEAPON_DROP_CHANCE,
            }]
          : []),
        { itemId: ammoId, weight: 1, qty: [ammoQty, ammoQty + 1] as [number, number] },
        { itemId: 'medkit', weight: 1, qty: [medkitQty, medkitQty] as [number, number] },
        // v1.99.8: a human bag carries some junk alongside the supplies.
        { itemId: 'bolt_pile', weight: 1, qty: [1, 3] as [number, number], chance: 0.35 },
      ],
      rare: [],
    },
    spawnLevelRange: [1, 50],
    tags: ['human', 'agent', `archetype:${agent.archetype}`, tag],
  };
}

/**
 * v0.45: what an advanced agent actually has in stock. The old version
 * generated four deterministic catalogue items and never depleted them, which
 * let a level-10 agent sell infinite faction/event gear. Now every offer is a
 * real `agent_items` row at double the base price.
 */
export function agentTradeOffers(
  db: Database.Database,
  agent: WorldAgent,
  items: Item[],
): { itemId: string; price: number; qty: number }[] {
  const offers: { itemId: string; price: number; qty: number }[] = [];
  for (const row of listAgentItems(db, agent.id)) {
    if (offers.length >= 4) break;
    const item = items.find((entry) => entry.id === row.itemId);
    if (!item) continue;
    if (item.type !== 'weapon' && item.type !== 'armor' && item.type !== 'consumable' && item.type !== 'ammo' && item.type !== 'backpack') {
      continue;
    }
    if (((item as { level?: number }).level ?? 1) > agent.gearTier) continue;
    if (!agentCanOwnItem(agent, item)) continue;
    offers.push({ itemId: item.id, price: item.price * 2, qty: row.qty });
  }
  return offers;
}

/** v0.95: trader stock is ammo and medicine only (no food dishes). */
export function agentTraderOffers(
  db: Database.Database,
  agent: WorldAgent,
  items: Item[],
): NearbyTradeOffer[] {
  const offers: NearbyTradeOffer[] = [];
  for (const row of listAgentItems(db, agent.id)) {
    if (offers.length >= 4) break;
    if (row.qty <= 0) continue;
    const item = items.find((entry) => entry.id === row.itemId);
    if (!item) continue;
    if (!isAmmoItem(item) && !isMedicineItem(item)) continue;
    if (((item as { level?: number }).level ?? 1) > agent.gearTier) continue;
    if (!agentCanOwnItem(agent, item)) continue;
    offers.push({ itemId: item.id, price: item.price * 2, qty: row.qty });
  }
  return offers;
}

/** v0.95: miners sell their mined resources at 80% of the base price. */
export function agentMinerOffers(
  db: Database.Database,
  agent: WorldAgent,
  items: Item[],
): NearbyTradeOffer[] {
  const offers: NearbyTradeOffer[] = [];
  for (const row of listAgentItems(db, agent.id)) {
    if (offers.length >= 4) break;
    if (row.qty <= 0) continue;
    const item = items.find((entry) => entry.id === row.itemId);
    if (!item || !isResourceItem(item)) continue;
    if (((item as { level?: number }).level ?? 1) > agent.gearTier) continue;
    if (!agentCanOwnItem(agent, item)) continue;
    offers.push({
      itemId: item.id,
      price: Math.max(1, Math.round(item.price * MINER_SELL_PRICE_MULT)),
      qty: row.qty,
    });
  }
  return offers;
}

/**
 * Old saves predate seeded trader kits. Top up a trader once so the nearby
 * trade button always has ammo and medicine to show.
 */
export function ensureAgentTraderStock(
  db: Database.Database,
  agent: WorldAgent,
  items: Item[],
): void {
  if (agentTradeMode(agent) !== 'trader') return;
  const key = `agent_trader_seeded:${agent.id}`;
  if (metaGet(db, key)) return;
  for (const itemId of ['medkit', 'bandage', 'ammo_light']) {
    const item = items.find((entry) => entry.id === itemId);
    if (!item || !agentCanOwnItem(agent, item)) continue;
    if (getAgentItemQty(db, agent.id, itemId) <= 0) {
      addAgentItem(db, agent.id, itemId, 1);
    }
  }
  metaSet(db, key, '1');
}

export function agentOffersForMode(
  db: Database.Database,
  agent: WorldAgent,
  items: Item[],
  mode: AgentTradeMode = agentTradeMode(agent) ?? 'generic',
): NearbyTradeOffer[] {
  if (mode === 'trader') {
    ensureAgentTraderStock(db, agent, items);
    return agentTraderOffers(db, agent, items);
  }
  if (mode === 'miner') return agentMinerOffers(db, agent, items);
  return agentTradeOffers(db, agent, items);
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

/**
 * v1.19: agents killed in a real battle stay dead for AGENT_RESPAWN_MS (2 h).
 * The world tick revives them only after respawn_at has passed.
 */
export function markAgentsDeadForBattle(
  db: Database.Database,
  state: BattleState,
  _rng: () => number = Math.random,
  now: number = Date.now(),
): void {
  for (const participant of state.participants) {
    if (!participant.refId?.startsWith('agent_') || participant.hp > 0) continue;
    const id = Number(participant.refId.slice('agent_'.length));
    const agent = getAgent(db, id);
    if (!agent) continue;
    if (agent.deadAt) continue;
    agent.deadAt = new Date(now).toISOString();
    agent.respawnAt = new Date(now + AGENT_RESPAWN_MS).toISOString();
    agent.hp = 0;
    addFeedEvent(db, 'agent_death', {
      nameKey: agent.nameKey,
      locationId: agent.locationId,
      locationNameKey: `location.${agent.locationId}.name`,
    });
    saveAgent(db, agent);
  }
}

/**
 * v1.19: same-location coordination. Miners at a mine defend each other as a
 * crew (up to 2 helpers); killers fight in packs (2 members, or 3 at high
 * host heat). The returned pack always starts with the selected leader.
 */
export function agentBattlePack(
  db: Database.Database,
  leader: WorldAgent,
  heat = 0,
): WorldAgent[] {
  const pack: WorldAgent[] = [leader];
  const mates = listAliveAgentsInLocation(db, leader.locationId).filter(
    (entry) => entry.id !== leader.id,
  );
  if (leader.role === 'patrol') {
    // A patrol group always fights whole: the leader plus every other living
    // patrol member from the same faction.
    pack.push(
      ...mates.filter(
        (entry) =>
          entry.role === 'patrol' && entry.factionId === leader.factionId,
      ),
    );
    return pack;
  }
  if (leader.archetype === 'miner') {
    pack.push(...mates.filter((entry) => entry.archetype === 'miner').slice(0, 2));
  } else if (leader.archetype === 'killer') {
    const maxTotal = Math.min(3, 2 + heatPackBonus(heat));
    pack.push(
      ...mates.filter((entry) => entry.archetype === 'killer').slice(0, maxTotal - 1),
    );
  }
  return pack;
}

/** Pack size used by the v1.72 ambush level rule (checks the leader only). */
export function agentAmbushPackSize(db: Database.Database, leader: WorldAgent): number {
  return agentBattlePack(db, leader, 0).length;
}

/**
 * A hostile killer may jump the player on arrival at a location. v1.19: guild
 * bounty hunters are always hostile and preferred.
 *
 * v1.72 level rule: a leader at or above the player's level may strike alone
 * (a lone corsar, killer or bandit is a real threat). A weaker leader only
 * attacks with a pack of at least two. The comparison uses the leader level,
 * not the average, so the captain decides. `characterLevel` is optional so
 * old call sites keep the old behaviour; production travel passes it.
 */
export function rollAgentAmbush(
  db: Database.Database,
  locationId: string,
  rng: () => number = Math.random,
  characterId?: number,
  chanceMultiplier = 1,
  characterLevel?: number,
): WorldAgent | null {
  const now = Date.now();
  const killers = listAliveAgentsInLocation(db, locationId).filter((agent) => {
    if (agent.archetype !== 'killer' && agent.role !== 'patrol') return false;
    const bountyHunter =
      characterId !== undefined && isBountyHunterFor(db, agent.id, characterId, now);
    const hostile =
      bountyHunter ||
      (agent.factionId === null
        ? agent.aggression >= KILLER_AGGRESSION_THRESHOLD
        : getReputation(db, agent.factionId) < HOSTILE_REPUTATION);
    return hostile && !ambushOnCooldown(db, agent.id, characterId, now);
  });
  if (killers.length === 0) return null;
  const chance = Math.min(0.95, AMBUSH_CHANCE * Math.max(1, chanceMultiplier));
  if (rng() >= chance) return null;
  const bountyHunters = characterId === undefined
    ? []
    : killers.filter((agent) => isBountyHunterFor(db, agent.id, characterId, now));
  const pool = bountyHunters.length > 0 ? bountyHunters : killers;
  // The level rule is only enforced when the caller knows the player level; a
  // weaker leader without a mate never starts the fight on its own.
  if (characterLevel !== undefined) {
    const eligible = pool.filter((leader) => {
      if (leader.level >= characterLevel) return true;
      return agentAmbushPackSize(db, leader) >= 2;
    });
    if (eligible.length === 0) return null;
    const picked = eligible[Math.floor(rng() * eligible.length)] ?? eligible[0]!;
    metaSet(db, ambushCooldownKey(picked.id, characterId), String(now));
    return picked;
  }
  const picked = pool[Math.floor(rng() * pool.length)] ?? pool[0];
  metaSet(db, ambushCooldownKey(picked.id, characterId), String(now));
  return picked;
}
