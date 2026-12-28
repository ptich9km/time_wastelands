// v0.6: scenario-master activity generator. It is intentionally lazy: the
// panel polls GET /api/activities, and the generator materializes one solo
// activity at the player's location plus one server-wide activity when needed.

import type Database from 'better-sqlite3';
import type { Character } from '../entities/character';
import type { WorldFile, Location } from '../../schemas/world';
import type { ActivitiesFile, ActivityTemplate } from '../../schemas/activities';
import { rollEventPackSize } from './pack-size';
import {
  createActivity,
  expireActivities,
  listActiveActivities,
  type WorldActivity,
} from '../../db/activity-repo';
import { addFeedEvent } from '../../db/feed-repo';

const SOLO_COOLDOWN_MS = 60_000;

function weightedPick(
  templates: ActivityTemplate[],
  rng: () => number,
): ActivityTemplate {
  const total = templates.reduce((sum, template) => sum + template.weight, 0);
  let roll = rng() * total;
  for (const template of templates) {
    roll -= template.weight;
    if (roll < 0) return template;
  }
  return templates[templates.length - 1];
}

function locationEligible(
  location: Location,
  template: ActivityTemplate,
): boolean {
  if (
    template.locationTypes.length > 0 &&
    !template.locationTypes.includes(location.type)
  ) {
    return false;
  }
  return (
    location.dangerLevel >= template.minDanger &&
    location.dangerLevel <= template.maxDanger
  );
}

function activeSoloAt(
  activities: WorldActivity[],
  locationId: string,
): boolean {
  return activities.some(
    (activity) =>
      activity.scope === 'solo' && activity.locationId === locationId,
  );
}

function soloCooldownPassed(
  db: Database.Database,
  characterId: number,
  now: number,
): boolean {
  const row = db
    .prepare("SELECT value FROM meta WHERE key = ?")
    .get(`activity_solo_at:${characterId}`) as { value: string } | undefined;
  if (!row) return true;
  const last = Number(row.value);
  return !Number.isFinite(last) || now - last >= SOLO_COOLDOWN_MS;
}

function markSoloGenerated(
  db: Database.Database,
  characterId: number,
  now: number,
): void {
  db.prepare(
    "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)",
  ).run(`activity_solo_at:${characterId}`, String(now));
}

export function createActivityFromTemplate(
  db: Database.Database,
  template: ActivityTemplate,
  location: Location,
  now = Date.now(),
): WorldActivity {
  return materialize(db, template, location, now);
}

function materialize(
  db: Database.Database,
  template: ActivityTemplate,
  location: Location,
  now: number,
  rng: () => number = Math.random,
): WorldActivity {
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(
    now + template.durationMinutes * 60_000,
  ).toISOString();
  const activity = createActivity(db, {
    templateId: template.id,
    kind: template.kind,
    scope: template.scope,
    locationId: location.id,
    titleKey: template.titleKey,
    descriptionKey: template.descriptionKey,
    mobIds: template.kind === 'solo_battle' ? template.mobIds : [],
    // v1.89: solo battle events roll a weighted random pack (1-16) at
    // materialization, so the offer shows the real opponent count.
    packSize:
      template.kind === 'solo_battle' ? rollEventPackSize(rng) : template.packSize,
    createdAt,
    expiresAt,
  });
  addFeedEvent(db, 'activity_created', {
    activityId: activity.id,
    templateId: template.id,
    scope: template.scope,
    titleKey: template.titleKey,
    locationId: location.id,
    locationNameKey: location.nameKey,
  });
  return activity;
}

export interface EnsureActivitiesParams {
  db: Database.Database;
  character: Character;
  world: WorldFile;
  data: ActivitiesFile | undefined;
  now?: number;
  rng?: () => number;
}

/**
 * Expires old rows, then guarantees at most one solo activity at the current
 * location and at most one server-wide activity. A 60 s per-character cooldown
 * prevents a fresh solo event from appearing immediately after one is claimed.
 */
export function ensureWorldActivities(
  params: EnsureActivitiesParams,
): WorldActivity[] {
  const { db, character, world, data } = params;
  const now = params.now ?? Date.now();
  const rng = params.rng ?? Math.random;
  const nowIso = new Date(now).toISOString();
  // v0.8: early versions could emit these as informational server events
  // whose text promised a joinable battle or caravan. Expire them so the
  // corrected data replaces the lie on the next poll.
  db.prepare(
    `UPDATE world_activities SET status = 'expired', resolved_at = ?
     WHERE status = 'active'
       AND template_id IN ('server_faction_call', 'server_hard_task', 'server_caravan')`,
  ).run(nowIso);
  expireActivities(db, nowIso);
  const templates = data?.templates ?? [];
  if (templates.length === 0) return listActiveActivities(db, nowIso);
  let active = listActiveActivities(db, nowIso);

  const location = world.locations.find(
    (entry) => entry.id === character.location_id,
  );
  if (
    location &&
    !activeSoloAt(active, location.id) &&
    soloCooldownPassed(db, character.id, now)
  ) {
    const pool = templates.filter(
      (template) =>
        template.scope === 'solo' && locationEligible(location, template),
    );
    if (pool.length > 0) {
      const template = weightedPick(pool, rng);
      materialize(db, template, location, now, rng);
      markSoloGenerated(db, character.id, now);
      active = listActiveActivities(db, nowIso);
    }
  }

  const serverActive = active.filter((activity) => activity.scope === 'server');
  if (serverActive.length < 1) {
    const serverTemplates = templates.filter(
      (template) => template.scope === 'server',
    );
    const pools = serverTemplates
      .map((template) => ({
        template,
        locations: world.locations.filter((entry) =>
          locationEligible(entry, template),
        ),
      }))
      .filter((entry) => entry.locations.length > 0);
    if (pools.length > 0) {
      const template = weightedPick(
        pools.map((entry) => entry.template),
        rng,
      );
      const locations =
        pools.find((entry) => entry.template.id === template.id)?.locations ?? [];
      if (locations.length > 0) {
        const target = locations[Math.floor(rng() * locations.length)];
        materialize(db, template, target, now, rng);
      }
    }
  }

  return listActiveActivities(db, nowIso);
}
