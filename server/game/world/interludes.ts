// v0.61: interlude engine.
//
// An interlude is a short authored situation the world pushes into the
// player's session. The module is split in two halves on purpose:
//
//   * buildInterludeContext / conditionsMatch / pickInterlude are pure-ish and
//     testable without HTTP: they answer "may this card appear right now?".
//   * maybeOfferInterlude / applyInterludeChoice touch the database, because
//     an offer must be persisted and a choice must change the save.
//
// The client never decides anything: it renders the card and posts a choice id.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Location } from '../../schemas/world';
import type { Character } from '../entities/character';
import type {
  InterludeChoice,
  InterludeConditions,
  InterludeEffect,
  InterludeRequirement,
  InterludeTemplate,
  InterludesFile,
} from '../../schemas/interludes';
import type { Item } from '../../schemas/items';
import { getCharacter, updateCharacter } from '../../db/character-repo';
import {
  addItem,
  consumeItem,
  getInventory,
  removeItem,
} from '../../db/inventory-repo';
import { addReputation, getReputationMap } from '../../db/faction-repo';
import { addHeat, getHeat } from '../entities/faction-front';
import { getTerritorialFaction } from '../entities/faction';
import {
  getLocationStrategy,
  listLocationStrategies,
  saveLocationStrategy,
} from '../../db/strategy-repo';
import { getActiveBattleForParticipant } from '../../db/battle-repo';
import { effectiveLocationControl } from './control';
import { isSafeZoneLocation } from './safe-zone';
import { listCaravansAt } from '../economy/caravans';
import { getActiveRun } from '../entities/dungeon';
import { startQuest } from '../entities/quest';
import { grantCachePoi } from './poi';
import { canFitEntries } from '../items/capacity';
import {
  countOffersSince,
  createInterlude,
  lastOfferedAt,
  expireInterludes,
  getOpenInterlude,
  resolveInterlude,
  type PlayerEvent,
} from '../../db/interlude-repo';

/** Minimum gap between two cards for one character: 30 minutes. */
export const INTERLUDE_MIN_GAP_MS = 30 * 60 * 1000;
/** First card waits 30 minutes after a fresh character / login session starts. */
export const INTERLUDE_FIRST_DELAY_MS = 30 * 60 * 1000;
/** Hard cap per rolling hour; 30-minute spacing already limits it to two. */
export const INTERLUDE_MAX_PER_HOUR = 2;

export type InterludeContext = {
  now: number;
  location: Location;
  sectorId: string | null;
  safeZone: boolean;
  danger: number;
  controllerId: string | null;
  ownFactionId: string | null;
  /** Only territorial factions participate; guilds have no territory. */
  ownTerritorialFactionId: string | null;
  reputation: Record<string, number>;
  heat: number;
  carriedValue: number;
  /** Mine depth of the active run, or null outside a mine. */
  mineDepth: number | null;
  ownedLocations: Array<{ locationId: string; unrest: number }>;
  caravanPresent: boolean;
}

export interface InterludeChoiceView {
  id: string;
  labelKey: string;
  hintKey: string;
  available: boolean;
  reason: 'money' | 'level' | 'item' | 'reputation' | null;
}

export interface InterludeOfferView {
  id: number;
  templateId: string;
  titleKey: string;
  bodyKey: string;
  artId: string;
  createdAt: string;
  expiresAt: string;
  expiresInMs: number;
  choices: InterludeChoiceView[];
}

function itemMap(items: Item[]): Map<string, Item> {
  return new Map(items.map((item) => [item.id, item]));
}

function carriedValue(db: Database.Database, items: Item[]): number {
  const byId = itemMap(items);
  return getInventory(db).reduce((sum, row) => {
    if (row.equippedSlot !== null) return sum;
    const item = byId.get(row.itemId);
    return sum + (item?.price ?? 0) * row.qty;
  }, 0);
}

function mineDepthOf(db: Database.Database): number | null {
  const run = getActiveRun(db);
  if (!run) return null;
  // Mine cells are numbered 800-999 in 10x10 grids; the entrance is x00.
  const cell = run.currentRoom % 100;
  return cell >= 0 ? Math.floor(cell / 10) : null;
}

export function buildInterludeContext(params: {
  db: Database.Database;
  gameData: GameData;
  character: Character;
  now?: number;
}): InterludeContext {
  const { db, gameData, character } = params;
  const now = params.now ?? Date.now();
  const location =
    gameData.world.locations.find((entry) => entry.id === character.location_id) ??
    gameData.world.locations[0];
  const control = effectiveLocationControl(db, location);
  const sectorId = gameData.sectors?.assignments?.[location.id] ?? null;
  const ownTerritorial = character.faction_id
    ? getTerritorialFaction(character.faction_id)
    : null;
  const caravans = listCaravansAt(db, gameData, location.id, new Date(now));
  const ownedLocations = listLocationStrategies(db)
    .filter(
      (entry) =>
        ownTerritorial !== null && entry.controllerId === ownTerritorial.id,
    )
    .map((entry) => ({ locationId: entry.locationId, unrest: entry.unrest }));
  const heat = Object.values(getHeat(db, now)).reduce(
    (sum, value) => sum + value,
    0,
  );
  return {
    now,
    location,
    sectorId,
    safeZone: isSafeZoneLocation(gameData, location.id),
    danger: location.dangerLevel,
    controllerId: control.controllerId,
    ownFactionId: character.faction_id ?? null,
    ownTerritorialFactionId: ownTerritorial?.id ?? null,
    reputation: getReputationMap(db),
    heat,
    carriedValue: carriedValue(db, gameData.items.items),
    mineDepth: mineDepthOf(db),
    ownedLocations,
    caravanPresent: caravans.length > 0,
  };
}

/** Resolve a faction reference from the data file against the live state. */
export function resolveFactionRef(
  ref: string,
  context: InterludeContext,
): string | null {
  if (ref === 'controller') return context.controllerId;
  if (ref === 'own') return context.ownTerritorialFactionId;
  return ref;
}

export function conditionsMatch(
  conditions: InterludeConditions,
  context: InterludeContext,
): boolean {
  if (
    conditions.locationTypes.length > 0 &&
    !conditions.locationTypes.includes(context.location.type)
  ) {
    return false;
  }
  if (conditions.sectors.length > 0) {
    if (!context.sectorId || !conditions.sectors.includes(context.sectorId)) {
      return false;
    }
  }
  if (conditions.safeZone === 'yes' && !context.safeZone) return false;
  if (conditions.safeZone === 'no' && context.safeZone) return false;
  if (context.danger < conditions.minDanger) return false;
  if (context.danger > conditions.maxDanger) return false;
  if (conditions.controller !== 'any') {
    const foreign =
      context.controllerId !== null &&
      context.controllerId !== context.ownTerritorialFactionId;
    if (conditions.controller === 'own' && !foreign) return false;
    if (conditions.controller === 'foreign' && !foreign) return false;
    if (conditions.controller === 'neutral' && context.controllerId !== null) {
      return false;
    }
  }
  if (context.heat < conditions.minHeat) return false;
  if (context.carriedValue < conditions.minCarriedValue) return false;
  if (conditions.inMine && context.mineDepth === null) return false;
  if (
    conditions.minMineDepth > 0 &&
    (context.mineDepth === null || context.mineDepth < conditions.minMineDepth)
  ) {
    return false;
  }
  if (conditions.ownedLocation) {
    const eligible = context.ownedLocations.some(
      (entry) => entry.unrest >= conditions.ownedLocation!.minUnrest,
    );
    if (!eligible) return false;
  }
  if (conditions.nearCaravan && !context.caravanPresent) return false;
  if (conditions.minReputation) {
    const factionId = resolveFactionRef(
      conditions.minReputation.faction,
      context,
    );
    if (!factionId) return false;
    if ((context.reputation[factionId] ?? 0) < conditions.minReputation.min) {
      return false;
    }
  }
  return true;
}

/** Per-card cooldown, measured from the newest offer of that card. */
export function cooldownPassed(
  template: InterludeTemplate,
  lastAt: string | undefined,
  now: number,
): boolean {
  if (!lastAt) return true;
  const stamp = Date.parse(lastAt);
  if (!Number.isFinite(stamp)) return true;
  return now - stamp >= template.cooldownMinutes * 60 * 1000;
}

/**
 * Weighted pick over the cards that may appear. Pure: the caller supplies the
 * cooldown map, the clock and the RNG, so tests are deterministic.
 */
export function pickInterlude(
  templates: readonly InterludeTemplate[],
  context: InterludeContext,
  lastAt: Map<string, string>,
  now: number,
  rng: () => number,
): InterludeTemplate | null {
  const eligible = templates.filter(
    (template) =>
      conditionsMatch(template.conditions, context) &&
      cooldownPassed(template, lastAt.get(template.id), now),
  );
  if (eligible.length === 0) return null;
  const total = eligible.reduce((sum, template) => sum + template.weight, 0);
  let roll = rng() * total;
  for (const template of eligible) {
    roll -= template.weight;
    if (roll < 0) return template;
  }
  return eligible[eligible.length - 1] ?? null;
}

export function requirementStatus(
  requirement: InterludeRequirement,
  context: InterludeContext,
  character: Character,
  db: Database.Database,
): InterludeChoiceView['reason'] {
  if (requirement.money !== undefined && character.money < requirement.money) {
    return 'money';
  }
  if (requirement.level !== undefined && character.level < requirement.level) {
    return 'level';
  }
  if (requirement.itemId) {
    const row = getInventory(db).find(
      (entry) => entry.itemId === requirement.itemId && entry.qty > 0,
    );
    if (!row) return 'item';
  }
  if (requirement.reputation) {
    const factionId = resolveFactionRef(
      requirement.reputation.faction,
      context,
    );
    if (
      !factionId ||
      (context.reputation[factionId] ?? 0) < requirement.reputation.min
    ) {
      return 'reputation';
    }
  }
  return null;
}

function findTemplate(
  data: InterludesFile | undefined,
  templateId: string,
): InterludeTemplate | null {
  return data?.interludes.find((entry) => entry.id === templateId) ?? null;
}

/** The card as the client sees it, with per-choice availability. */
export function serializeInterlude(params: {
  db: Database.Database;
  gameData: GameData;
  character: Character;
  event: PlayerEvent;
  now?: number;
}): InterludeOfferView | null {
  const { db, gameData, character, event } = params;
  const template = findTemplate(gameData.interludes, event.templateId);
  if (!template) return null;
  const now = params.now ?? Date.now();
  const context = buildInterludeContext({ db, gameData, character, now });
  return {
    id: event.id,
    templateId: template.id,
    titleKey: template.titleKey,
    bodyKey: template.bodyKey,
    artId: template.artId,
    createdAt: event.createdAt,
    expiresAt: event.expiresAt,
    expiresInMs: Math.max(0, Date.parse(event.expiresAt) - now),
    choices: template.choices.map((choice) => {
      const reason = requirementStatus(
        choice.requires,
        context,
        character,
        db,
      );
      return {
        id: choice.id,
        labelKey: choice.labelKey,
        hintKey: choice.hintKey,
        available: reason === null,
        reason,
      };
    }),
  };
}

function pickOwnedLocationForOffer(
  template: InterludeTemplate,
  context: InterludeContext,
): string | null {
  if (!template.conditions.ownedLocation) return null;
  const minUnrest = template.conditions.ownedLocation.minUnrest;
  const eligible = context.ownedLocations
    .filter((entry) => entry.unrest >= minUnrest)
    .sort((a, b) => b.unrest - a.unrest);
  return eligible[0]?.locationId ?? null;
}

function parseDbTime(value: string): number {
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  return Date.parse(normalized);
}

export interface MaybeOfferOptions {
  db: Database.Database;
  gameData: GameData;
  character: Character;
  now?: number;
  rng?: () => number;
  /** Tests shorten the global gap; production keeps 30 minutes. */
  minGapMs?: number;
  /** `true` ignores the cooldowns and limits (admin/MCP only). */
  force?: boolean;
}

/**
 * Lazy offer generator. Called by the player socket tick and GET
 * /api/interludes/current. Returns the card that is now on screen, or null.
 */
export function maybeOfferInterlude(
  options: MaybeOfferOptions,
): PlayerEvent | null {
  const { db, gameData, character } = options;
  const now = options.now ?? Date.now();
  const rng = options.rng ?? Math.random;
  const nowIso = new Date(now).toISOString();
  const minGapMs = options.minGapMs ?? INTERLUDE_MIN_GAP_MS;

  if (!gameData.interludes) return null;
  // A battle owns the screen; a card must never interrupt it.
  if (getActiveBattleForParticipant(db, character.id)) return null;
  expireInterludes(db, character.id, nowIso);
  const open = getOpenInterlude(db, character.id, nowIso);
  if (open) return open;
  if (!options.force) {
    const hourAgo = new Date(now - 60 * 60 * 1000).toISOString();
    if (countOffersSince(db, character.id, hourAgo) >= INTERLUDE_MAX_PER_HOUR) {
      return null;
    }
    const last = db
      .prepare(
        'SELECT MAX(created_at) AS last_at FROM player_events WHERE character_id = ?',
      )
      .get(character.id) as { last_at: string | null };
    if (last.last_at) {
      const stamp = Date.parse(last.last_at);
      if (Number.isFinite(stamp) && now - stamp < minGapMs) return null;
    } else {
      // A brand-new character (and any save without a previous card) gets a
      // quiet grace period before the first random event; tests pass 0.
      const born = parseDbTime(character.created_at);
      if (Number.isFinite(born) && now - born < minGapMs) return null;
    }
  }

  const context = buildInterludeContext({ db, gameData, character, now });
  // A battlefield, a safe zone and a mission must never be interrupted by a
  // card. The safe zone is handled by template conditions instead, so the
  // smuggler can still knock in a city.
  const template = pickInterlude(
    gameData.interludes.interludes,
    context,
    lastOfferedAt(db, character.id),
    now,
    rng,
  );
  if (!template) return null;

  const ownedLocationId = pickOwnedLocationForOffer(template, context);
  if (template.conditions.ownedLocation && !ownedLocationId) return null;

  return createInterlude(db, {
    characterId: character.id,
    templateId: template.id,
    payload: {
      locationId: context.location.id,
      sectorId: context.sectorId,
      safeZone: context.safeZone,
      danger: context.danger,
      controllerId: context.controllerId,
      carriedValue: context.carriedValue,
      ownedLocationId,
    },
    createdAt: nowIso,
    expiresAt: new Date(now + template.expiresMinutes * 60 * 1000).toISOString(),
  });
}

export interface InterludeEffectReport {
  money: number;
  reputation: Array<{ factionId: string; amount: number }>;
  items: Array<{ itemId: string; qty: number }>;
  itemsSkipped: Array<{ itemId: string; qty: number }>;
  resourcesLost: number;
  poiGranted: boolean;
  locationLost: boolean;
  /** v0.65: the answer added a real quest to the journal. */
  questStarted: boolean;
}

export interface InterludeResolution {
  event: PlayerEvent;
  template: InterludeTemplate;
  choice: InterludeChoice;
  resultKey: string;
  report: InterludeEffectReport;
  battle: { mobIds: string[]; packSize: number } | null;
}

export type InterludeChoiceError =
  | 'not_found'
  | 'not_offered'
  | 'expired'
  | 'unknown_choice'
  | 'requirements'
  | 'battle_already_active'
  | 'inventory_full';

function emptyReport(): InterludeEffectReport {
  return {
    money: 0,
    reputation: [],
    items: [],
    itemsSkipped: [],
    resourcesLost: 0,
    poiGranted: false,
    locationLost: false,
    questStarted: false,
  };
}

function takeResources(
  db: Database.Database,
  items: Item[],
  percent: number,
): number {
  const byId = itemMap(items);
  const rows = getInventory(db).filter((row) => {
    if (row.equippedSlot !== null) return false;
    const item = byId.get(row.itemId);
    return Boolean(item?.tags?.includes('resource'));
  });
  let lost = 0;
  for (const row of rows) {
    const take = Math.floor((row.qty * percent) / 100);
    if (take > 0) {
      removeItem(db, row.id, take);
      lost += take;
    }
  }
  if (lost === 0 && rows.length > 0) {
    const largest = rows.sort((a, b) => b.qty - a.qty)[0];
    removeItem(db, largest.id, 1);
    lost = 1;
  }
  return lost;
}

function battleSpecForChoice(
  effect: InterludeEffect,
  context: InterludeContext,
): { mobIds: string[]; packSize: number } | null {
  if (!effect.battle) return null;
  const packSize = effect.battle.packSize;
  if (effect.battle.mobIds.length > 0) {
    return {
      mobIds: Array.from(
        { length: packSize },
        (_, index) => effect.battle!.mobIds[index % effect.battle!.mobIds.length],
      ),
      packSize,
    };
  }
  const factionId = effect.battle.patrolFaction
    ? resolveFactionRef(effect.battle.patrolFaction, context)
    : null;
  if (!factionId || !getTerritorialFaction(factionId)) return null;
  const mobId = `${factionId}_patrol`;
  // startBattle resolves patrol ids with a level of `character.level + 1`.
  return {
    mobIds: Array.from({ length: packSize }, () => mobId),
    packSize,
  };
}

/**
 * Applies the chosen answer. Runs inside the character's context so inventory
 * rows are unambiguous. Returns the battle spec instead of starting a battle:
 * the REST layer owns startBattle (gameData, lang, error mapping).
 */
export function applyInterludeChoice(params: {
  db: Database.Database;
  gameData: GameData;
  character: Character;
  event: PlayerEvent;
  choiceId: string;
  now?: number;
  /** Injected so tests can force or forbid the hidden chance rider. */
  rng?: () => number;
}): { ok: true; resolution: InterludeResolution } | { ok: false; error: InterludeChoiceError } {
  const { db, gameData, event, choiceId } = params;
  const rng = params.rng ?? Math.random;
  const now = params.now ?? Date.now();
  const nowIso = new Date(now).toISOString();
  const character = getCharacter(db, params.character.id);
  if (!character) return { ok: false, error: 'not_found' };
  const template = findTemplate(gameData.interludes, event.templateId);
  if (!template) return { ok: false, error: 'not_found' };
  const choice = template.choices.find((entry) => entry.id === choiceId);
  if (!choice) return { ok: false, error: 'unknown_choice' };
  if (event.characterId !== character.id) return { ok: false, error: 'not_found' };
  if (event.status !== 'offered') return { ok: false, error: 'not_offered' };
  if (Date.parse(event.expiresAt) <= now) {
    resolveInterlude(db, event.id, 'expired', null, nowIso);
    return { ok: false, error: 'expired' };
  }

  const context = buildInterludeContext({ db, gameData, character, now });
  if (requirementStatus(choice.requires, context, character, db) !== null) {
    return { ok: false, error: 'requirements' };
  }
  const battle = battleSpecForChoice(choice.effects, context);
  if (battle && getActiveBattleForParticipant(db, character.id)) {
    return { ok: false, error: 'battle_already_active' };
  }

  const report = emptyReport();
  const effect = choice.effects;

  if (effect.consumeItem) {
    consumeItem(db, effect.consumeItem, 1);
  }
  if (effect.money !== undefined && effect.money !== 0) {
    const next = Math.max(0, character.money + effect.money);
    updateCharacter(db, { id: character.id, money: next });
    report.money = next - character.money;
  }
  if (effect.resourcePercent !== undefined) {
    report.resourcesLost = takeResources(
      db,
      gameData.items.items,
      effect.resourcePercent,
    );
  }
  if (effect.reputation) {
    const factionId = resolveFactionRef(effect.reputation.faction, context);
    if (factionId) {
      addReputation(db, factionId, effect.reputation.amount);
      report.reputation.push({
        factionId,
        amount: effect.reputation.amount,
      });
    }
  }
  if (effect.heat) {
    const factionId = context.controllerId ?? context.ownTerritorialFactionId;
    if (factionId) addHeat(db, factionId, effect.heat);
  }
  if (effect.items.length > 0) {
    const fit = canFitEntries(db, effect.items, gameData.items.items);
    if (!fit.ok) {
      report.itemsSkipped = effect.items;
    } else {
      for (const entry of effect.items) {
        const item = gameData.items.items.find(
          (candidate) => candidate.id === entry.itemId,
        );
        const unique =
          item?.type === 'weapon' ||
          item?.type === 'armor' ||
          item?.type === 'backpack';
        addItem(db, entry.itemId, entry.qty, null, [], Boolean(unique));
        report.items.push(entry);
      }
    }
  }
  if (effect.openPoi) {
    grantCachePoi({
      db,
      character,
      location: context.location,
      loot: [
        { itemId: 'army_tag', qty: 2 },
        { itemId: 'medkit', qty: 1 },
        { itemId: 'ammo_light', qty: 1 },
      ],
      now,
    });
    report.poiGranted = true;
  }
  if (effect.loseOwnedLocation) {
    const locationId =
      (event.payload.ownedLocationId as string | undefined) ??
      context.location.id;
    const strategy = getLocationStrategy(db, locationId);
    if (strategy) {
      saveLocationStrategy(db, {
        ...strategy,
        controllerId: null,
        garrison: 0,
        unrest: Math.max(strategy.unrest, 30),
        updatedAt: nowIso,
      });
      report.locationLost = true;
    }
  }

  if (effect.startQuest) {
    const started = startQuest(db, character, effect.startQuest, gameData.quests.quests, {
      fromInterlude: true,
    });
    report.questStarted = started.ok;
  }

  // v1.72: a hidden rider on the answer. Pick one chance effect and apply its
  // plain fields; the roll is not surfaced to the player by design.
  let riderBattle: { mobIds: string[]; packSize: number } | null = null;
  if (effect.chance !== undefined && effect.chanceEffects.length > 0) {
    if (rng() * 100 < effect.chance) {
      const rider = effect.chanceEffects[0]!;
      if (rider.money) {
        const fresh = getCharacter(db, character.id);
        if (fresh) {
          updateCharacter(db, { id: fresh.id, money: Math.max(0, fresh.money + rider.money) });
        }
      }
      if (rider.items.length > 0) {
        const fit = canFitEntries(db, rider.items, gameData.items.items);
        if (fit.ok) {
          for (const entry of rider.items) {
            const item = gameData.items.items.find((c) => c.id === entry.itemId);
            const unique =
              item?.type === 'weapon' || item?.type === 'armor' || item?.type === 'backpack';
            addItem(db, entry.itemId, entry.qty, null, [], Boolean(unique));
            report.items.push(entry);
          }
        }
      }
      if (rider.reputation) {
        const factionId = resolveFactionRef(rider.reputation.faction, context);
        if (factionId) {
          addReputation(db, factionId, rider.reputation.amount);
          report.reputation.push({ factionId, amount: rider.reputation.amount });
        }
      }
      if (rider.heat) {
        const factionId = context.controllerId ?? context.ownTerritorialFactionId;
        if (factionId) addHeat(db, factionId, rider.heat);
      }
      riderBattle = battleSpecForChoice(rider, context);
    }
  }

  const resolved = resolveInterlude(
    db,
    event.id,
    'accepted',
    choiceId,
    nowIso,
  );
  if (!resolved) return { ok: false, error: 'not_offered' };
  return {
    ok: true,
    resolution: {
      event: resolved,
      template,
      choice,
      resultKey: `interlude.${template.id}.${choice.id}.result`,
      report,
      // v1.72: the hidden rider may turn the answer into a fight.
      battle: riderBattle ?? battle,
    },
  };
}

/** Declines the card without any consequence. Used by the close button. */
export function declineInterlude(params: {
  db: Database.Database;
  event: PlayerEvent;
  now?: number;
}): PlayerEvent | null {
  const nowIso = new Date(params.now ?? Date.now()).toISOString();
  return resolveInterlude(params.db, params.event.id, 'declined', null, nowIso);
}

export { getOpenInterlude };
