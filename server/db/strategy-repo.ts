// v0.46: persistence for the strategic (OOS) world layer. The local layer uses
// the existing actors/agents/battles; these rows are aggregates only.

import type Database from 'better-sqlite3';

export interface FactionStrategy {
  factionId: string;
  supplies: number;
  scrap: number;
  polymer: number;
  military: number;
  morale: number;
  updatedAt: string;
}

export interface LocationStrategy {
  locationId: string;
  controllerId: string | null;
  garrison: number;
  unrest: number;
  resourceKind: string | null;
  updatedAt: string;
}

export type RelationState = 'war' | 'peace' | 'alliance' | 'truce';

export interface FactionRelation {
  factionA: string;
  factionB: string;
  relation: number;
  state: RelationState;
  updatedAt: string;
}

interface FactionRow {
  faction_id: string;
  supplies: number;
  scrap: number;
  polymer: number;
  military: number;
  morale: number;
  updated_at: string;
}

interface LocationRow {
  location_id: string;
  controller_id: string | null;
  garrison: number;
  unrest: number;
  resource_kind: string | null;
  updated_at: string;
}

interface RelationRow {
  faction_a: string;
  faction_b: string;
  relation: number;
  state: RelationState;
  updated_at: string;
}

export function listFactionStrategies(db: Database.Database): FactionStrategy[] {
  const rows = db
    .prepare('SELECT * FROM faction_strategy ORDER BY faction_id')
    .all() as FactionRow[];
  return rows.map((row) => ({
    factionId: row.faction_id,
    supplies: row.supplies,
    scrap: row.scrap,
    polymer: row.polymer,
    military: row.military,
    morale: row.morale,
    updatedAt: row.updated_at,
  }));
}

export function getFactionStrategy(
  db: Database.Database,
  factionId: string,
): FactionStrategy | null {
  const row = db
    .prepare('SELECT * FROM faction_strategy WHERE faction_id = ?')
    .get(factionId) as FactionRow | undefined;
  if (!row) return null;
  return {
    factionId: row.faction_id,
    supplies: row.supplies,
    scrap: row.scrap,
    polymer: row.polymer,
    military: row.military,
    morale: row.morale,
    updatedAt: row.updated_at,
  };
}

export function saveFactionStrategy(
  db: Database.Database,
  state: FactionStrategy,
): void {
  db.prepare(
    `INSERT INTO faction_strategy
       (faction_id, supplies, scrap, polymer, military, morale, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(faction_id) DO UPDATE SET
       supplies = excluded.supplies,
       scrap = excluded.scrap,
       polymer = excluded.polymer,
       military = excluded.military,
       morale = excluded.morale,
       updated_at = excluded.updated_at`,
  ).run(
    state.factionId,
    Math.max(0, state.supplies),
    Math.max(0, state.scrap),
    Math.max(0, state.polymer),
    Math.max(0, state.military),
    Math.max(0, Math.min(100, state.morale)),
    state.updatedAt,
  );
}

export function listLocationStrategies(db: Database.Database): LocationStrategy[] {
  const rows = db
    .prepare('SELECT * FROM location_strategy ORDER BY location_id')
    .all() as LocationRow[];
  return rows.map((row) => ({
    locationId: row.location_id,
    controllerId: row.controller_id,
    garrison: row.garrison,
    unrest: row.unrest,
    resourceKind: row.resource_kind,
    updatedAt: row.updated_at,
  }));
}

export function getLocationStrategy(
  db: Database.Database,
  locationId: string,
): LocationStrategy | null {
  const row = db
    .prepare('SELECT * FROM location_strategy WHERE location_id = ?')
    .get(locationId) as LocationRow | undefined;
  if (!row) return null;
  return {
    locationId: row.location_id,
    controllerId: row.controller_id,
    garrison: row.garrison,
    unrest: row.unrest,
    resourceKind: row.resource_kind,
    updatedAt: row.updated_at,
  };
}

export function saveLocationStrategy(
  db: Database.Database,
  state: LocationStrategy,
): void {
  db.prepare(
    `INSERT INTO location_strategy
       (location_id, controller_id, garrison, unrest, resource_kind, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(location_id) DO UPDATE SET
       controller_id = excluded.controller_id,
       garrison = excluded.garrison,
       unrest = excluded.unrest,
       resource_kind = excluded.resource_kind,
       updated_at = excluded.updated_at`,
  ).run(
    state.locationId,
    state.controllerId,
    Math.max(0, state.garrison),
    Math.max(0, state.unrest),
    state.resourceKind,
    state.updatedAt,
  );
}

export function listRelations(db: Database.Database): FactionRelation[] {
  const rows = db
    .prepare('SELECT * FROM faction_relations ORDER BY faction_a, faction_b')
    .all() as RelationRow[];
  return rows.map((row) => ({
    factionA: row.faction_a,
    factionB: row.faction_b,
    relation: row.relation,
    state: row.state,
    updatedAt: row.updated_at,
  }));
}

export function getRelation(
  db: Database.Database,
  factionA: string,
  factionB: string,
): FactionRelation | null {
  const [a, b] = factionA < factionB ? [factionA, factionB] : [factionB, factionA];
  const row = db
    .prepare('SELECT * FROM faction_relations WHERE faction_a = ? AND faction_b = ?')
    .get(a, b) as RelationRow | undefined;
  if (!row) return null;
  return {
    factionA: row.faction_a,
    factionB: row.faction_b,
    relation: row.relation,
    state: row.state,
    updatedAt: row.updated_at,
  };
}

export function saveRelation(db: Database.Database, relation: FactionRelation): void {
  const [a, b] =
    relation.factionA < relation.factionB
      ? [relation.factionA, relation.factionB]
      : [relation.factionB, relation.factionA];
  db.prepare(
    `INSERT INTO faction_relations
       (faction_a, faction_b, relation, state, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(faction_a, faction_b) DO UPDATE SET
       relation = excluded.relation,
       state = excluded.state,
       updated_at = excluded.updated_at`,
  ).run(
    a,
    b,
    Math.max(-100, Math.min(100, relation.relation)),
    relation.state,
    relation.updatedAt,
  );
}
